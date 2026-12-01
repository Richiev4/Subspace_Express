import * as THREE from 'three';
import {
  resolveMotionAngles,
  type AudioMetrics,
  type FaceTextureMirrorMode,
  type PaletteConfig,
  type Plane3dStyle,
} from '../types/visualizer';

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tiltQuat = new THREE.Quaternion();
const _primaryColor = new THREE.Color();
const _accentColor = new THREE.Color();
const _sampleLocalPos = new THREE.Vector3();
const _sampleNormal = new THREE.Vector3();
const _sampleFwd = new THREE.Vector3();
const _sampleRight = new THREE.Vector3();
const _floorWorldQuat = new THREE.Quaternion();

export interface Plane3dGroundGuide {
  active: boolean;
  mirror: boolean;
  elevation: number;
  sampleSurface: (
    aheadDist: number,
    lateralOffset: number,
    outPos: THREE.Vector3,
    outForward: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
  ) => boolean;
}

export const PLANE_3D_STYLE_OPTIONS: { id: Plane3dStyle; label: string }[] = [
  { id: 'grid', label: 'Neon Grid' },
  { id: 'terrain', label: 'Wave Mesh' },
  { id: 'horizon', label: 'Scan Ocean' },
  { id: 'dots', label: 'Node Matrix' },
  { id: 'solid', label: 'Solid' },
  { id: 'textured', label: 'Textured' },
];

export interface Plane3dUpdateParams {
  enabled: boolean;
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  style?: Plane3dStyle;
  mirror?: boolean;
  elevation?: number;
  tilt?: number;
  speed?: number;
  reverse?: boolean;
  distance?: number;
  directionYaw?: number;
  directionPitch?: number;
  gridScale?: number;
  waveAmp?: number;
  waveFreq?: number;
  fillOpacity?: number;
  primaryColor?: string;
  accentColor?: string;
  textureUrl?: string;
  textureMirror?: FaceTextureMirrorMode;
  intensity?: number;
  reactivity?: number;
  renderOrder?: number;
  depthTest?: boolean;
  /** Optional preview offset when rendered inside ClipMiniPreview */
  previewPitchRad?: number;
}

export interface Plane3dSystem {
  group: THREE.Group;
  update: (params: Plane3dUpdateParams) => void;
  getPlaneGuide: () => Plane3dGroundGuide;
  dispose: () => void;
}

const planeTextureCache = new Map<string, THREE.Texture>();
let fallbackWhiteTexture: THREE.DataTexture | null = null;

function getFallbackTexture(): THREE.DataTexture {
  if (!fallbackWhiteTexture) {
    const data = new Uint8Array([255, 255, 255, 255]);
    fallbackWhiteTexture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallbackWhiteTexture.colorSpace = THREE.SRGBColorSpace;
    fallbackWhiteTexture.needsUpdate = true;
  }
  return fallbackWhiteTexture;
}

function getPlaneGraphicTexture(
  dataUrl: string,
  mirrorMode: FaceTextureMirrorMode = 'none',
): THREE.Texture {
  const cacheKey = `${mirrorMode}|${dataUrl}`;
  const existing = planeTextureCache.get(cacheKey);
  if (existing) return existing;

  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS =
    mirrorMode === 'mirrorX' || mirrorMode === 'mirrorXY'
      ? THREE.MirroredRepeatWrapping
      : THREE.RepeatWrapping;
  tex.wrapT =
    mirrorMode === 'mirrorY' || mirrorMode === 'mirrorXY'
      ? THREE.MirroredRepeatWrapping
      : THREE.RepeatWrapping;
  img.onload = () => {
    tex.needsUpdate = true;
  };
  img.src = dataUrl;
  planeTextureCache.set(cacheKey, tex);
  return tex;
}

/**
 * Reads a user-selected image file and downscales it to a bounded DataURL
 * so plane textures stay responsive and serialize cleanly in project JSON files.
 */
export function readPlaneImageAsDataUrl(file: File, maxSize = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const w = img.naturalWidth || maxSize;
        const h = img.naturalHeight || maxSize;
        const scale = Math.min(1, maxSize / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const hasAlpha =
          file.type === 'image/png' ||
          file.type === 'image/webp' ||
          file.type === 'image/svg+xml';
        resolve(canvas.toDataURL(hasAlpha ? 'image/png' : 'image/jpeg', 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const PLANE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uScroll;
  uniform float uGridScale;
  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uBass;
  uniform float uMid;
  uniform float uHigh;
  uniform float uReactivity;

  varying vec2 vWorldXZ;
  varying float vElevation;
  varying float vDist;
  varying vec3 vShadeNormal;

  float waveHeight(vec2 xz) {
    float freq = 0.085 * uWaveFreq;
    float w1 = sin(xz.x * freq * 1.35 + uTime * 1.45) * cos(xz.y * freq * 1.15 + uTime * 0.9);
    float w2 = sin((xz.x + xz.y) * freq * 2.1 - uTime * 2.1) * 0.55;
    float w3 = cos((xz.x - xz.y) * freq * 3.1 + uTime * 1.7) * 0.3;
    float corridor = smoothstep(2.0, 24.0, abs(xz.x));
    float audioLift = 0.55 + (uBass * 1.65 + uMid * 0.85 + uHigh * 0.4) * uReactivity;
    return (w1 + w2 + w3) * uWaveAmp * audioLift * (0.35 + 0.65 * corridor);
  }

  void main() {
    vec3 pos = position;
    vec2 scrolledXZ = pos.xz + uScroll;
    float h = waveHeight(scrolledXZ);
    float eps = 0.85;
    float hx = waveHeight(scrolledXZ + vec2(eps, 0.0));
    float hz = waveHeight(scrolledXZ + vec2(0.0, eps));
    vShadeNormal = normalize(vec3(h - hx, eps, h - hz));

    // Gentle horizon curve downward far away for classic 3D planet/plane horizon feel
    float dist = length(pos.xz);
    pos.y += h - (dist * dist) * 0.00028;

    vWorldXZ = scrolledXZ * uGridScale;
    vElevation = h;
    vDist = dist;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const PLANE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStyle;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform float uOpacity;
  uniform float uFillOpacity;
  uniform float uHorizonScale;
  uniform float uBass;
  uniform float uHigh;
  uniform float uReactivity;
  uniform sampler2D uTexture;
  uniform float uHasTexture;

  varying vec2 vWorldXZ;
  varying float vElevation;
  varying float vDist;
  varying vec3 vShadeNormal;

  float gridLine(vec2 coord, float scale, float lineWidth) {
    vec2 c = coord * scale;
    vec2 cell = abs(fract(c - 0.5) - 0.5);
    float d = min(cell.x, cell.y);
    return 1.0 - smoothstep(lineWidth * 0.35, lineWidth, d);
  }

  void main() {
    float horizonNear = 42.0 * uHorizonScale;
    float horizonFar = 155.0 * uHorizonScale;
    float horizonFade = 1.0 - smoothstep(horizonNear, horizonFar, vDist);
    if (horizonFade <= 0.002) discard;

    float cellScale = 0.22;
    float aaWidth = clamp(0.028 + vDist * 0.00095, 0.028, 0.24);
    float crest = clamp(abs(vElevation) * 0.22, 0.0, 1.0);
    vec3 lineCol = mix(uPrimaryColor, uAccentColor, crest * 0.85);
    vec3 lightDir = normalize(vec3(0.35, 0.85, 0.45));
    float diffuse = max(0.22, dot(normalize(vShadeNormal), lightDir));

    vec3 outRgb = vec3(0.0);
    float outAlpha = 0.0;

    if (uStyle < 0.5) {
      // 0: Neon Grid
      float major = gridLine(vWorldXZ, cellScale, aaWidth * 1.1);
      float minor = gridLine(vWorldXZ, cellScale * 2.0, aaWidth * 0.9) * 0.28;
      float lineMask = clamp(major + minor, 0.0, 1.0);
      float glow = clamp(major * 1.15 + minor, 0.0, 1.0);
      vec3 surfCol = mix(uPrimaryColor, uAccentColor, 0.25) * (0.08 + crest * 0.16);
      outRgb = mix(surfCol, lineCol * (1.15 + uBass * 0.45 * uReactivity), glow);
      outAlpha = max(uFillOpacity * 0.72, lineMask * 0.95);
    } else if (uStyle < 1.5) {
      // 1: Wave Mesh / Terrain Contour
      float wire = gridLine(vWorldXZ, cellScale * 1.5, aaWidth * 1.15);
      float contour = 1.0 - smoothstep(0.04, 0.14, abs(fract(vElevation * 0.65) - 0.5));
      float peakGlow = smoothstep(0.35, 1.0, crest);
      vec3 ridgeCol = mix(uPrimaryColor, uAccentColor, smoothstep(0.15, 0.9, crest));
      outRgb = ridgeCol * (0.35 + wire * 0.95 + contour * 0.45 + peakGlow * 0.65);
      outAlpha = clamp(uFillOpacity * 0.6 + wire * 0.85 + contour * 0.35, 0.0, 1.0);
    } else if (uStyle < 2.5) {
      // 2: Scan Ocean
      float rails = gridLine(vec2(vWorldXZ.x, 0.0), cellScale, aaWidth * 1.05);
      float scanWave = 0.5 + 0.5 * sin(vWorldXZ.y * 1.15 - uTime * 3.8);
      float scanBand = pow(scanWave, 5.0);
      float shimmer = pow(0.5 + 0.5 * sin(vWorldXZ.x * 0.7 + vWorldXZ.y * 0.9 + uTime * 2.4), 3.0) * 0.35;
      vec3 oceanBase = mix(uPrimaryColor, uAccentColor, scanBand * 0.75 + crest * 0.4);
      outRgb = oceanBase * (0.28 + rails * 0.8 + scanBand * (0.85 + uHigh * 0.55 * uReactivity) + shimmer);
      outAlpha = clamp(uFillOpacity * 0.75 + rails * 0.65 + scanBand * 0.75, 0.0, 1.0);
    } else if (uStyle < 3.5) {
      // 3: Node Matrix Dots
      vec2 c = vWorldXZ * (cellScale * 1.45);
      vec2 f = fract(c) - 0.5;
      float r = length(f);
      float dotRadius = 0.11 + crest * 0.09 + uBass * 0.05 * uReactivity;
      float dotMask = 1.0 - smoothstep(dotRadius * 0.45, dotRadius + aaWidth * 0.45, r);
      float halo = (1.0 - smoothstep(dotRadius, dotRadius + 0.24, r)) * 0.32;
      outRgb = lineCol * (dotMask * 1.4 + halo);
      outAlpha = clamp(uFillOpacity * 0.35 + dotMask * 0.98 + halo, 0.0, 1.0);
    } else if (uStyle < 4.5) {
      // 4: Solid Shaded Surface
      vec3 baseCol = mix(uPrimaryColor * 0.42, uAccentColor, crest * 0.82);
      float spec = pow(max(0.0, dot(normalize(vShadeNormal), normalize(vec3(0.1, 0.9, 0.35)))), 10.0);
      outRgb = baseCol * (0.45 + diffuse * 0.85) + uAccentColor * (spec * 0.45 + uBass * 0.25 * uReactivity * crest);
      outAlpha = clamp(0.65 + uFillOpacity * 0.4, 0.0, 1.0);
    } else {
      // 5: Textured Graphic Surface
      vec2 texUv = vWorldXZ * 0.045;
      if (uHasTexture > 0.5) {
        vec4 texSample = texture2D(uTexture, texUv);
        float shade = 0.62 + diffuse * 0.58 + uBass * 0.18 * uReactivity * crest;
        outRgb = texSample.rgb * shade;
        outAlpha = texSample.a * clamp(0.65 + uFillOpacity * 0.4, 0.0, 1.0);
      } else {
        vec2 checker = floor(texUv * 2.0);
        float parity = mod(checker.x + checker.y, 2.0);
        vec3 fallbackCol = mix(uPrimaryColor * 0.55, uAccentColor * 0.85, parity);
        outRgb = fallbackCol * (0.55 + diffuse * 0.65);
        outAlpha = clamp(0.6 + uFillOpacity * 0.4, 0.0, 1.0);
      }
    }

    // Horizon rim glow boost
    float rimMid = 110.0 * uHorizonScale;
    float rimGlow = smoothstep(32.0 * uHorizonScale, rimMid, vDist) * (1.0 - smoothstep(rimMid, 160.0 * uHorizonScale, vDist));
    outRgb += mix(uPrimaryColor, uAccentColor, 0.5) * rimGlow * (0.22 + uBass * 0.25 * uReactivity);

    gl_FragColor = vec4(outRgb, outAlpha * horizonFade * uOpacity);
  }
`;

export function createPlane3dSystem(scene: THREE.Scene): Plane3dSystem {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const geometry = new THREE.PlaneGeometry(240, 260, 108, 108);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -90);

  const fallbackTex = getFallbackTexture();
  const scrollVec = new THREE.Vector2(0, 0);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScroll: { value: scrollVec },
      uGridScale: { value: 1.0 },
      uWaveAmp: { value: 1.0 },
      uWaveFreq: { value: 1.0 },
      uHorizonScale: { value: 1.0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uReactivity: { value: 1.0 },
      uStyle: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
      uAccentColor: { value: new THREE.Color(0xff007f) },
      uOpacity: { value: 0.9 },
      uFillOpacity: { value: 0.35 },
      uTexture: { value: fallbackTex },
      uHasTexture: { value: 0.0 },
    },
    vertexShader: PLANE_VERTEX_SHADER,
    fragmentShader: PLANE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  const floorMesh = new THREE.Mesh(geometry, material);
  floorMesh.frustumCulled = false;
  floorMesh.position.set(0, -7.5, 0);
  group.add(floorMesh);

  const ceilingMesh = new THREE.Mesh(geometry, material);
  ceilingMesh.frustumCulled = false;
  ceilingMesh.position.set(0, 7.5, 0);
  ceilingMesh.rotation.z = Math.PI;
  ceilingMesh.visible = false;
  group.add(ceilingMesh);

  let scrollX = 0;
  let scrollZ = 0;
  let activeTime = 0;
  let activeWaveAmp = 1.0;
  let activeWaveFreq = 1.0;
  let activeBass = 0;
  let activeMid = 0;
  let activeHigh = 0;
  let activeReactivity = 1.0;

  const evalWaveHeight = (xzX: number, xzZ: number): number => {
    const freq = 0.085 * activeWaveFreq;
    const w1 =
      Math.sin(xzX * freq * 1.35 + activeTime * 1.45) *
      Math.cos(xzZ * freq * 1.15 + activeTime * 0.9);
    const w2 = Math.sin((xzX + xzZ) * freq * 2.1 - activeTime * 2.1) * 0.55;
    const w3 = Math.cos((xzX - xzZ) * freq * 3.1 + activeTime * 1.7) * 0.3;
    const tCorr = Math.max(0, Math.min(1, (Math.abs(xzX) - 2.0) / 22.0));
    const corridor = tCorr * tCorr * (3 - 2 * tCorr);
    const audioLift =
      0.55 + (activeBass * 1.65 + activeMid * 0.85 + activeHigh * 0.4) * activeReactivity;
    return (w1 + w2 + w3) * activeWaveAmp * audioLift * (0.35 + 0.65 * corridor);
  };

  const evalLocalSurfaceY = (localX: number, localZ: number): number => {
    const h = evalWaveHeight(localX + scrollX, localZ + scrollZ);
    const distSq = localX * localX + localZ * localZ;
    return h - distSq * 0.00028;
  };

  const planeGuide: Plane3dGroundGuide = {
    active: false,
    mirror: false,
    elevation: 7.5,
    sampleSurface(
      aheadDist: number,
      lateralOffset: number,
      outPos: THREE.Vector3,
      outForward: THREE.Vector3,
      outRight: THREE.Vector3,
      outUp: THREE.Vector3,
    ): boolean {
      if (!this.active) return false;
      const clampedX = Math.max(-95, Math.min(95, lateralOffset));
      const localZ = Math.max(-200, Math.min(30, -aheadDist - floorMesh.position.z));
      const y0 = evalLocalSurfaceY(clampedX, localZ);
      const eps = 0.85;
      const yx = evalLocalSurfaceY(clampedX + eps, localZ);
      const yz = evalLocalSurfaceY(clampedX, localZ + eps);

      _sampleLocalPos.set(clampedX, y0, localZ);
      outPos.copy(_sampleLocalPos).applyMatrix4(floorMesh.matrixWorld);

      floorMesh.getWorldQuaternion(_floorWorldQuat);
      _sampleNormal.set(y0 - yx, eps, y0 - yz).normalize();
      _sampleFwd.set(0, 0, -1);
      _sampleRight.crossVectors(_sampleFwd, _sampleNormal).normalize();
      _sampleFwd.crossVectors(_sampleNormal, _sampleRight).normalize();

      outUp.copy(_sampleNormal).applyQuaternion(_floorWorldQuat).normalize();
      outRight.copy(_sampleRight).applyQuaternion(_floorWorldQuat).normalize();
      outForward.copy(_sampleFwd).applyQuaternion(_floorWorldQuat).normalize();
      return true;
    },
  };

  return {
    group,

    getPlaneGuide() {
      return planeGuide;
    },

    update(params) {
      group.visible = params.enabled;
      planeGuide.active = params.enabled;
      if (!params.enabled) return;

      const intensity = params.intensity ?? 1.0;
      const reactivity = params.reactivity ?? 1.0;
      const elevation = params.elevation ?? 7.5;
      const tiltDeg = params.tilt ?? 0;
      const speed = params.speed ?? 1.0;
      const distance = Math.max(0.3, Math.min(2.5, params.distance ?? 1.0));
      const { yaw, pitch } = resolveMotionAngles(
        params.directionYaw,
        params.directionPitch,
        params.reverse,
      );
      const yawRad = THREE.MathUtils.degToRad(yaw);
      const pitchRad = THREE.MathUtils.degToRad(pitch);

      const gridScale = params.gridScale ?? 1.0;
      const waveAmp = params.waveAmp ?? 1.0;
      const waveFreq = params.waveFreq ?? 1.0;
      const fillOpacity = params.fillOpacity ?? 0.35;
      const mirror = Boolean(params.mirror);

      const styleIndex =
        params.style === 'terrain'
          ? 1
          : params.style === 'horizon'
            ? 2
            : params.style === 'dots'
              ? 3
              : params.style === 'solid'
                ? 4
                : params.style === 'textured'
                  ? 5
                  : 0;

      if (!params.reducedMotion) {
        const audioBoost = 1.0 + params.metrics.bassEnergy * 1.15 * reactivity;
        const step = params.delta * 26 * speed * audioBoost;
        // Yaw=0 -> scroll forward (+Z toward viewer), Yaw=180 -> scroll away (-Z), Yaw=±90 -> lateral X
        scrollX = (scrollX - Math.sin(yawRad) * step) % 10000;
        scrollZ = (scrollZ + Math.cos(yawRad) * step) % 10000;
      }
      scrollVec.set(scrollX, scrollZ);

      if (params.primaryColor) {
        _primaryColor.set(params.primaryColor);
      } else {
        _primaryColor.setHex(params.palette.tunnelHex);
      }

      if (params.accentColor) {
        _accentColor.set(params.accentColor);
      } else {
        _accentColor.setHex(params.palette.accentHex);
      }

      if (params.style === 'textured' && params.textureUrl) {
        material.uniforms.uTexture.value = getPlaneGraphicTexture(
          params.textureUrl,
          params.textureMirror ?? 'none',
        );
        material.uniforms.uHasTexture.value = 1.0;
      } else {
        material.uniforms.uTexture.value = fallbackTex;
        material.uniforms.uHasTexture.value = 0.0;
      }

      material.uniforms.uTime.value = params.reducedMotion ? 0 : params.elapsed;
      material.uniforms.uGridScale.value = gridScale;
      material.uniforms.uWaveAmp.value = params.reducedMotion ? waveAmp * 0.25 : waveAmp;
      material.uniforms.uWaveFreq.value = waveFreq;
      material.uniforms.uHorizonScale.value = Math.max(0.55, distance);
      material.uniforms.uBass.value = params.metrics.bassEnergy;
      material.uniforms.uMid.value = params.metrics.midEnergy;
      material.uniforms.uHigh.value = params.metrics.highEnergy;
      material.uniforms.uReactivity.value = reactivity;
      material.uniforms.uStyle.value = styleIndex;
      material.uniforms.uPrimaryColor.value.copy(_primaryColor);
      material.uniforms.uAccentColor.value.copy(_accentColor);
      material.uniforms.uOpacity.value = Math.max(0, Math.min(1, 0.92 * intensity));
      material.uniforms.uFillOpacity.value = Math.max(0, Math.min(1, fillOpacity));

      if (params.depthTest !== undefined) {
        material.depthTest = params.depthTest;
      }
      if (params.renderOrder !== undefined) {
        floorMesh.renderOrder = params.renderOrder;
        ceilingMesh.renderOrder = params.renderOrder;
      }

      const cosP = Math.cos(pitchRad);
      const absSinP = Math.abs(Math.sin(pitchRad));
      const distZ = -(distance - 1.0) * 32;
      const distY = elevation * distance;

      floorMesh.position.set(0, -distY * cosP, -distY * absSinP + distZ);
      floorMesh.rotation.set(pitchRad, 0, 0);

      ceilingMesh.visible = mirror;
      ceilingMesh.position.set(0, distY * cosP, -distY * absSinP + distZ);
      ceilingMesh.rotation.set(pitchRad, 0, Math.PI);

      // Anchor plane orientation smoothly to the active camera basis
      params.camera.getWorldDirection(_camFwd).normalize();
      _camRight.set(1, 0, 0).applyQuaternion(params.camera.quaternion).normalize();
      _camUp.crossVectors(_camRight, _camFwd).normalize();
      _basisMat.makeBasis(_camRight, _camUp, _camFwd.clone().negate());
      group.position.copy(params.camera.position);
      group.quaternion.setFromRotationMatrix(_basisMat);

      activeTime = params.reducedMotion ? 0 : params.elapsed;
      activeWaveAmp = params.reducedMotion ? waveAmp * 0.25 : waveAmp;
      activeWaveFreq = waveFreq;
      activeBass = params.metrics.bassEnergy;
      activeMid = params.metrics.midEnergy;
      activeHigh = params.metrics.highEnergy;
      activeReactivity = reactivity;
      planeGuide.mirror = mirror;
      planeGuide.elevation = elevation * distance;

      const previewPitch = params.previewPitchRad ?? 0;
      const rollRad = THREE.MathUtils.degToRad(tiltDeg);
      if (Math.abs(previewPitch) > 1e-4 || Math.abs(rollRad) > 1e-4) {
        _euler.set(previewPitch, 0, rollRad, 'YXZ');
        _tiltQuat.setFromEuler(_euler);
        group.quaternion.multiply(_tiltQuat);
      }

      group.updateMatrixWorld(true);
    },

    dispose() {
      scene.remove(group);
      geometry.dispose();
      material.dispose();
    },
  };
}
