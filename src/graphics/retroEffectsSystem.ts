import * as THREE from 'three';
import {
  computeNupSlotOffset,
  DEFAULT_BOBS_CUSTOM_PATH,
  getBandEnergy,
  MAX_NUP_INSTANCES,
  resolveGlenzMorphShapes,
  resolveInstanceBands,
  type AudioBandAssignment,
  type AudioMetrics,
  type BoingBallStyle,
  type CopperBarStyle,
  type GlenzShape,
  type PaletteConfig,
  type PlasmaFieldStyle,
  type VectorBobsPattern,
} from '../types/visualizer';
import type { CityPathGuide } from './cityFlythroughSystem';

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _basePos = new THREE.Vector3();
const _cityPos = new THREE.Vector3();
const _cityFwd = new THREE.Vector3();
const _cityRight = new THREE.Vector3();
const _cityUp = new THREE.Vector3();
const _cityBasis = new THREE.Matrix4();
const _primaryCol = new THREE.Color();
const _accentCol = new THREE.Color();
const _tmpCol = new THREE.Color();
const _dummyObj = new THREE.Object3D();

export interface BoingBallParams {
  enabled: boolean;
  style?: BoingBallStyle;
  scale?: number;
  bounceHeight?: number;
  speed?: number;
  spin?: number;
  floorGrid?: boolean;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  beatSync?: boolean;
  beatPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface CopperBarsParams {
  enabled: boolean;
  style?: CopperBarStyle;
  count?: number;
  speed?: number;
  spread?: number;
  thickness?: number;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface VectorBobsParams {
  enabled: boolean;
  pattern?: VectorBobsPattern;
  customPath?: [number, number][];
  showPathLine?: boolean;
  count?: number;
  scale?: number;
  speed?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface PlasmaFieldParams {
  enabled: boolean;
  style?: PlasmaFieldStyle;
  scale?: number;
  size?: number;
  speed?: number;
  complexity?: number;
  distance?: number;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface GlenzVectorsParams {
  enabled: boolean;
  shape?: GlenzShape;
  morphShapes?: GlenzShape[];
  morphSpeed?: number;
  count?: number;
  bands?: AudioBandAssignment[];
  spread?: number;
  scale?: number;
  spin?: number;
  opacity?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  triggerPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface RetroEffectsUpdateParams {
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  previewDistance?: number;
  cityGuide?: CityPathGuide;
  boingBall: BoingBallParams;
  copperBars: CopperBarsParams;
  vectorBobs: VectorBobsParams;
  plasmaField: PlasmaFieldParams;
  glenzVectors: GlenzVectorsParams;
}

export interface RetroEffectsSystem {
  root: THREE.Group;
  layerGroups: {
    boingBall: THREE.Group;
    copperBars: THREE.Group;
    vectorBobs: THREE.Group;
    plasmaField: THREE.Group;
    glenzVectors: THREE.Group;
  };
  update: (params: RetroEffectsUpdateParams) => void;
  dispose: () => void;
}

function createBoingCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cols = 16;
    const rows = 8;
    const cw = canvas.width / cols;
    const ch = canvas.height / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isRed = (r + c) % 2 === 0;
        // Encode checker mask in R & G channels so material shader/vertex colors can tint dynamically
        ctx.fillStyle = isRed ? '#ff1e27' : '#f8fafc';
        ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCopperGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, 'rgba(15, 23, 42, 0.0)');
    grad.addColorStop(0.18, 'rgba(180, 83, 9, 0.85)');
    grad.addColorStop(0.42, 'rgba(251, 191, 36, 0.98)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.58, 'rgba(251, 191, 36, 0.98)');
    grad.addColorStop(0.82, 'rgba(180, 83, 9, 0.85)');
    grad.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRetroEffectsSystem(scene: THREE.Scene): RetroEffectsSystem {
  const root = new THREE.Group();
  scene.add(root);

  // =========================================================================
  // 1. 3D Amiga Boing Ball
  // =========================================================================
  const boingGroup = new THREE.Group();
  boingGroup.visible = false;
  root.add(boingGroup);

  const boingTex = createBoingCheckerTexture();
  const boingGeo = new THREE.SphereGeometry(2.35, 32, 16);
  // Classic 16-degree tilt of the Amiga Boing Ball
  const boingSolidMat = new THREE.MeshStandardMaterial({
    map: boingTex,
    roughness: 0.16,
    metalness: 0.48,
    emissive: new THREE.Color(0xff1e27),
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.98,
  });
  const boingWireMat = new THREE.MeshBasicMaterial({
    color: 0xff2a44,
    wireframe: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const boingMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(boingGeo, boingSolidMat);
  boingMesh.rotation.z = THREE.MathUtils.degToRad(-16);
  boingGroup.add(boingMesh);

  // Classic purple/cyan Amiga background/floor grid
  const boingGridHelper = new THREE.GridHelper(16, 16, 0xa855f7, 0x7e22ce);
  boingGridHelper.position.set(0, -3.4, 0);
  const gridMat = boingGridHelper.material as THREE.LineBasicMaterial;
  gridMat.transparent = true;
  gridMat.opacity = 0.55;
  gridMat.blending = THREE.AdditiveBlending;
  gridMat.depthWrite = false;
  boingGroup.add(boingGridHelper);

  // Reactive drop shadow disc on the floor
  const shadowGeo = new THREE.CircleGeometry(2.2, 32);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, -3.38, 0);
  boingGroup.add(shadowMesh);

  // =========================================================================
  // 2. Raster Copper Bars
  // =========================================================================
  const copperGroup = new THREE.Group();
  copperGroup.visible = false;
  root.add(copperGroup);

  const MAX_COPPER_BARS = 18;
  const copperTex = createCopperGradientTexture();
  const copperBarGeo = new THREE.PlaneGeometry(34, 0.85);
  const copperBars: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < MAX_COPPER_BARS; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: copperTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(copperBarGeo, mat);
    copperGroup.add(mesh);
    copperBars.push({ mesh, mat });
  }

  // =========================================================================
  // 3. Unlimited Vector Bobs (Instanced Spheres + Specular Highlight)
  // =========================================================================
  const bobsGroup = new THREE.Group();
  bobsGroup.visible = false;
  root.add(bobsGroup);

  const MAX_BOBS = 80;
  const bobGeo = new THREE.SphereGeometry(0.44, 20, 14);
  const bobMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.72,
    emissive: new THREE.Color(0x00f0ff),
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.95,
  });
  const bobsInstanced = new THREE.InstancedMesh(bobGeo, bobMat, MAX_BOBS);
  bobsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX_BOBS; i++) {
    bobsInstanced.setColorAt(i, new THREE.Color(0xffffff));
  }
  bobsGroup.add(bobsInstanced);

  const MAX_PATH_GUIDE_PTS = 96;
  const bobsPathPositions = new Float32Array(MAX_PATH_GUIDE_PTS * 3);
  const bobsPathGeo = new THREE.BufferGeometry();
  bobsPathGeo.setAttribute('position', new THREE.BufferAttribute(bobsPathPositions, 3));
  const bobsPathMat = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bobsPathLine = new THREE.Line(bobsPathGeo, bobsPathMat);
  bobsPathLine.visible = false;
  bobsGroup.add(bobsPathLine);

  // =========================================================================
  // 4. Rotozoomer / Plasma Wall (Custom Shader Plane)
  // =========================================================================
  const plasmaGroup = new THREE.Group();
  plasmaGroup.visible = false;
  root.add(plasmaGroup);

  const plasmaGeo = new THREE.PlaneGeometry(42, 26, 24, 16);
  const plasmaMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uStyle: { value: 0 },
      uScale: { value: 1.0 },
      uComplexity: { value: 1.0 },
      uOpacity: { value: 0.85 },
      uEdgeFade: { value: 1.0 },
      uPrimary: { value: new THREE.Color(0x00f0ff) },
      uAccent: { value: new THREE.Color(0xff007f) },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uBass;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.z += sin(pos.x * 0.25 + uTime * 2.2) * cos(pos.y * 0.25 + uTime * 1.7) * (0.6 + uBass * 1.8);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uBass;
      uniform float uMid;
      uniform float uHigh;
      uniform int uStyle;
      uniform float uScale;
      uniform float uComplexity;
      uniform float uOpacity;
      uniform float uEdgeFade;
      uniform vec3 uPrimary;
      uniform vec3 uAccent;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0 * (2.6 / max(0.25, uScale));
        float t = uTime;
        float v = 0.0;

        if (uStyle == 1) {
          // Amiga Rotozoomer checker + plasma modulation
          float ang = t * 0.65 + sin(t * 0.4) * 0.8;
          float zoom = 1.6 + 0.95 * sin(t * 0.85) - uBass * 0.55;
          mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 rp = rot * p * zoom * uComplexity;
          vec2 cell = floor(rp * 2.2);
          float chk = mod(cell.x + cell.y, 2.0);
          vec2 f = fract(rp * 2.2) - 0.5;
          float bevel = smoothstep(0.48, 0.35, max(abs(f.x), abs(f.y)));
          v = mix(0.15, 0.95, chk) * bevel + 0.25 * sin(rp.x * 2.0 + t * 3.0);
        } else if (uStyle == 2) {
          // Kaleidoscope mirror plasma
          float r = length(p);
          float a = atan(p.y, p.x);
          float sides = floor(5.0 + uComplexity * 3.0);
          float tau = 6.2831853;
          a = mod(a, tau / sides);
          a = abs(a - tau / (sides * 2.0));
          vec2 kp = vec2(cos(a), sin(a)) * r * (1.8 + uComplexity);
          v = sin(kp.x * 3.2 + t * 2.4) + cos(kp.y * 3.2 - t * 1.9) + sin(r * 5.0 - t * 3.5);
          v = 0.5 + 0.5 * sin(v * 1.8 + uBass * 2.5);
        } else if (uStyle == 3) {
          // Warp Acid interference
          vec2 q = p * uComplexity;
          q += vec2(sin(q.y * 2.2 + t * 2.0), cos(q.x * 2.2 - t * 1.8)) * (0.45 + uBass * 0.6);
          v = 0.5 + 0.5 * sin(length(q) * 6.0 - t * 4.0 + sin(q.x * 4.0) * 2.0);
        } else {
          // Classic Amiga Sine Plasma
          vec2 q = p * (1.5 + uComplexity * 0.9);
          float v1 = sin(q.x * 2.4 + t * 2.1);
          float v2 = sin(q.y * 2.1 + t * 1.7);
          float v3 = sin((q.x + q.y) * 1.8 + t * 2.6);
          float v4 = sin(length(q + vec2(sin(t), cos(t * 0.8))) * 3.1 - t * 3.2);
          v = 0.5 + 0.5 * sin((v1 + v2 + v3 + v4) * 1.35 + uBass * 2.2);
        }

        vec3 col = mix(uPrimary, uAccent, clamp(v, 0.0, 1.0));
        float ridge = pow(max(0.0, sin(v * 6.28318 + t * 2.0)), 4.0);
        col += vec3(0.9, 0.95, 1.0) * ridge * (0.35 + uHigh * 0.65);

        // Soft radial vignette when sized smaller; smoothly eases out at full viewport size
        float rawFade = smoothstep(1.45, 0.45, length((vUv - 0.5) * 2.0));
        float edgeFade = mix(1.0, rawFade, uEdgeFade);
        gl_FragColor = vec4(col, uOpacity * edgeFade);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMat);
  plasmaGroup.add(plasmaMesh);

  // =========================================================================
  // 5. Glenz Vectors (Translucent Additive Polyhedra + Inner Wireframe)
  // =========================================================================
  const glenzGroup = new THREE.Group();
  glenzGroup.visible = false;
  root.add(glenzGroup);

  const glenzGeos: Record<GlenzShape, THREE.BufferGeometry> = {
    diamond: new THREE.OctahedronGeometry(2.3, 0),
    icosa: new THREE.IcosahedronGeometry(2.3, 0),
    dodeca: new THREE.DodecahedronGeometry(2.2, 0),
    torus: new THREE.TorusGeometry(1.75, 0.72, 12, 24),
    star: new THREE.OctahedronGeometry(2.4, 1),
  };

  // Shared morphable crystal geometry + precomputed target buffers for each GlenzShape
  const glenzMorphGeo = new THREE.IcosahedronGeometry(1, 2);
  const morphBasePos = glenzMorphGeo.attributes.position as THREE.BufferAttribute;
  const morphVertexCount = morphBasePos.count;

  const extractPolyPlanes = (geo: THREE.BufferGeometry): { nx: number; ny: number; nz: number; d: number }[] => {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
    const pos = nonIndexed.attributes.position;
    const planes: { nx: number; ny: number; nz: number; d: number }[] = [];
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const cb = new THREE.Vector3();
    const ab = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      vA.fromBufferAttribute(pos, i);
      vB.fromBufferAttribute(pos, i + 1);
      vC.fromBufferAttribute(pos, i + 2);
      cb.subVectors(vC, vB);
      ab.subVectors(vA, vB);
      cb.cross(ab).normalize();
      let d = cb.dot(vA);
      if (d < 0) {
        cb.negate();
        d = -d;
      }
      if (d > 1e-4) {
        planes.push({ nx: cb.x, ny: cb.y, nz: cb.z, d });
      }
    }
    if (nonIndexed !== geo) nonIndexed.dispose();
    return planes;
  };

  const polyPlanes: Record<'diamond' | 'icosa' | 'dodeca', { nx: number; ny: number; nz: number; d: number }[]> = {
    diamond: extractPolyPlanes(glenzGeos.diamond),
    icosa: extractPolyPlanes(glenzGeos.icosa),
    dodeca: extractPolyPlanes(glenzGeos.dodeca),
  };

  const starSpikeDirs: [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0.57735, 0.57735, 0.57735],
    [-0.57735, 0.57735, 0.57735],
    [0.57735, -0.57735, 0.57735],
    [-0.57735, -0.57735, 0.57735],
    [0.57735, 0.57735, -0.57735],
    [-0.57735, 0.57735, -0.57735],
    [0.57735, -0.57735, -0.57735],
    [-0.57735, -0.57735, -0.57735],
  ];

  const buildMorphTargetPositions = (targetShape: GlenzShape): Float32Array => {
    const out = new Float32Array(morphVertexCount * 3);
    for (let i = 0; i < morphVertexCount; i++) {
      const bx = morphBasePos.getX(i);
      const by = morphBasePos.getY(i);
      const bz = morphBasePos.getZ(i);
      const len = Math.hypot(bx, by, bz) || 1;
      const dx = bx / len;
      const dy = by / len;
      const dz = bz / len;

      if (targetShape === 'diamond' || targetShape === 'icosa' || targetShape === 'dodeca') {
        const planes = polyPlanes[targetShape];
        let minR = 10;
        for (let p = 0; p < planes.length; p++) {
          const pl = planes[p];
          const dot = pl.nx * dx + pl.ny * dy + pl.nz * dz;
          if (dot > 1e-4) {
            const r = pl.d / dot;
            if (r < minR) minR = r;
          }
        }
        out[i * 3] = dx * minR;
        out[i * 3 + 1] = dy * minR;
        out[i * 3 + 2] = dz * minR;
      } else if (targetShape === 'star') {
        let maxAlign = 0;
        for (let s = 0; s < starSpikeDirs.length; s++) {
          const sd = starSpikeDirs[s];
          const dot = dx * sd[0] + dy * sd[1] + dz * sd[2];
          if (dot > maxAlign) maxAlign = dot;
        }
        const spike = Math.pow(Math.max(0, (maxAlign - 0.72) / 0.28), 1.35);
        const r = 1.45 + spike * 1.35;
        out[i * 3] = dx * r;
        out[i * 3 + 1] = dy * r;
        out[i * 3 + 2] = dz * r;
      } else {
        // Torus mapping from spherical coordinates
        const theta = Math.atan2(dy, dx);
        const rho = Math.hypot(dx, dy);
        const psi = Math.atan2(dz, rho - 0.58);
        const majorR = 1.75;
        const tubeR = 0.72;
        const ringR = majorR + tubeR * Math.cos(psi);
        out[i * 3] = ringR * Math.cos(theta);
        out[i * 3 + 1] = ringR * Math.sin(theta);
        out[i * 3 + 2] = tubeR * Math.sin(psi);
      }
    }
    return out;
  };

  const glenzMorphTargets: Record<GlenzShape, Float32Array> = {
    diamond: buildMorphTargetPositions('diamond'),
    icosa: buildMorphTargetPositions('icosa'),
    dodeca: buildMorphTargetPositions('dodeca'),
    torus: buildMorphTargetPositions('torus'),
    star: buildMorphTargetPositions('star'),
  };

  const MAX_GLENZ = MAX_NUP_INSTANCES;
  const glenzNodes: {
    holder: THREE.Group;
    outerMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    innerMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    wireMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  }[] = [];

  for (let i = 0; i < MAX_GLENZ; i++) {
    const holder = new THREE.Group();
    const outerMat = new THREE.MeshPhysicalMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.25,
      transmission: 0.55,
      transparent: true,
      opacity: 0.52,
      flatShading: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xff007f,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(glenzGeos.diamond, outerMat);
    const innerMesh = new THREE.Mesh(glenzGeos.diamond, innerMat);
    innerMesh.scale.setScalar(0.68);
    const wireMesh = new THREE.Mesh(glenzGeos.diamond, wireMat);
    wireMesh.scale.setScalar(1.01);

    holder.add(innerMesh);
    holder.add(outerMesh);
    holder.add(wireMesh);
    glenzGroup.add(holder);
    glenzNodes.push({ holder, outerMesh, innerMesh, wireMesh });
  }

  let boingBouncePhase = 0;
  let boingSpinAngle = 0;
  let glenzSpinKick = 0;

  const placeInFrontOfCamera = (
    target: THREE.Object3D,
    camera: THREE.Camera,
    dist: number,
    previewDistance?: number,
  ) => {
    if (previewDistance !== undefined) {
      target.position.set(0, 0, -previewDistance);
      target.quaternion.identity();
    } else {
      camera.getWorldDirection(_camFwd);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      _camUp.crossVectors(_camRight, _camFwd).normalize();
      target.position.copy(camera.position).addScaledVector(_camFwd, dist);
      target.quaternion.copy(camera.quaternion);
    }
  };

  const update = (params: RetroEffectsUpdateParams) => {
    const {
      camera,
      delta,
      elapsed,
      metrics,
      reducedMotion,
      palette,
      previewDistance,
      boingBall,
      copperBars: copperCfg,
      vectorBobs,
      plasmaField,
      glenzVectors,
      cityGuide,
    } = params;

    const placeOnCityCorridor = (
      target: THREE.Object3D,
      aheadDist: number,
      pinToStreet = false,
      streetHeightOffset = 0,
    ): boolean => {
      if (!cityGuide?.active || previewDistance !== undefined) return false;
      if (
        !cityGuide.sampleAhead(
          aheadDist,
          0,
          0,
          _cityPos,
          _cityFwd,
          _cityRight,
          _cityUp,
        )
      ) {
        return false;
      }
      if (pinToStreet) {
        _cityPos.y = cityGuide.groundY + streetHeightOffset;
      }
      target.position.copy(_cityPos);
      _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
      target.quaternion.setFromRotationMatrix(_cityBasis);
      return true;
    };

    // -----------------------------------------------------------------------
    // 1. Update 3D Boing Ball
    // -----------------------------------------------------------------------
    if (boingBall.enabled && (boingBall.intensity ?? 1) > 0.01) {
      boingGroup.visible = true;
      const intensity = boingBall.intensity ?? 1.0;
      const reactivity = boingBall.reactivity ?? 1.0;
      const style = boingBall.style ?? 'classic';
      const scale = boingBall.scale ?? 1.0;
      const bounceHeight = boingBall.bounceHeight ?? 1.0;
      const speed = boingBall.speed ?? 1.0;
      const spin = boingBall.spin ?? 1.0;
      const showGrid = boingBall.floorGrid ?? true;

      const onCityStreet = placeOnCityCorridor(boingGroup, 16, true, 3.45);
      if (!onCityStreet) {
        placeInFrontOfCamera(boingGroup, camera, 14, previewDistance);
      }

      const boingMetrics = boingBall.metrics ?? metrics;
      const boingBeatPulse = boingBall.beatSync ? Math.max(0, boingBall.beatPulse ?? 0) : 0;
      const motionMult = reducedMotion ? 0.25 : 1.0;
      boingBouncePhase += delta * (2.6 + boingMetrics.bassEnergy * 1.4 * reactivity) * speed * motionMult;
      boingSpinAngle += delta * 2.4 * spin * motionMult;

      // Parabolic abs(sin) bounce + horizontal ping-pong (beat-synced mode adds crisp beat-locked bounce)
      const bounceSin = boingBall.beatSync
        ? Math.min(1.15, Math.abs(Math.sin(boingBouncePhase)) * 0.35 + boingBeatPulse * 0.92)
        : Math.abs(Math.sin(boingBouncePhase));
      const yOffset =
        -1.6 +
        bounceSin * (onCityStreet ? 5.2 : 3.1) * bounceHeight +
        boingMetrics.bassEnergy * 0.65 * reactivity;
      const lateralAmp = onCityStreet
        ? Math.min(8.5, Math.max(2.6, (cityGuide?.avenueHalfWidth ?? 14) * 0.45))
        : 2.8;
      const xOffset = Math.sin(boingBouncePhase * 0.45) * lateralAmp * motionMult;

      // Squash & stretch at bottom impact
      const impactSquash = bounceSin < 0.14 ? 1 + (0.14 - bounceSin) * 1.1 : 1;
      boingMesh.position.set(xOffset, yOffset, 0);
      boingMesh.scale.set(
        scale * impactSquash,
        scale / Math.sqrt(impactSquash),
        scale * impactSquash,
      );
      boingMesh.rotation.y = boingSpinAngle;

      if (style === 'wireframe') {
        boingMesh.material = boingWireMat;
        boingWireMat.color.set(boingBall.primaryColor ?? '#ff2a44');
        boingWireMat.opacity = Math.min(1, 0.9 * intensity);
      } else {
        boingMesh.material = boingSolidMat;
        const isChrome = style === 'chrome';
        boingSolidMat.roughness = isChrome ? 0.06 : 0.18;
        boingSolidMat.metalness = isChrome ? 0.94 : 0.45;
        if (style === 'palette' || boingBall.primaryColor) {
          _primaryCol.set(boingBall.primaryColor ?? palette.tunnelHex);
          boingSolidMat.color.copy(_primaryCol);
          boingSolidMat.emissive.set(boingBall.accentColor ?? palette.accentHex);
        } else {
          boingSolidMat.color.setHex(0xffffff);
          boingSolidMat.emissive.setHex(0xff1e27);
        }
        boingSolidMat.emissiveIntensity = (0.28 + boingMetrics.bassEnergy * 0.55 * reactivity) * intensity;
        boingSolidMat.opacity = Math.min(1, 0.98 * intensity);
      }

      boingGridHelper.visible = showGrid;
      shadowMesh.visible = showGrid;
      if (showGrid) {
        shadowMesh.position.x = xOffset;
        const shadowScale = Math.max(0.35, 1.15 - (yOffset + 1.6) * 0.16) * scale;
        shadowMesh.scale.setScalar(shadowScale);
        shadowMat.opacity = Math.min(0.6, 0.42 * intensity);
        gridMat.opacity = Math.min(0.75, (0.38 + boingMetrics.midEnergy * 0.35 * reactivity) * intensity);
      }

      const ro = boingBall.renderOrder ?? 64;
      const dt = boingBall.depthTest ?? true;
      boingMesh.renderOrder = ro;
      boingGridHelper.renderOrder = ro - 0.2;
      shadowMesh.renderOrder = ro - 0.1;
      boingSolidMat.depthTest = dt;
      boingWireMat.depthTest = dt;
    } else {
      boingGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 2. Update Raster Copper Bars
    // -----------------------------------------------------------------------
    if (copperCfg.enabled && (copperCfg.intensity ?? 1) > 0.01) {
      copperGroup.visible = true;
      const intensity = copperCfg.intensity ?? 1.0;
      const reactivity = copperCfg.reactivity ?? 1.0;
      const style = copperCfg.style ?? 'classic';
      const count = Math.max(3, Math.min(MAX_COPPER_BARS, Math.round(copperCfg.count ?? 9)));
      const speed = copperCfg.speed ?? 1.0;
      const spread = copperCfg.spread ?? 1.0;
      const thickness = copperCfg.thickness ?? 1.0;

      placeInFrontOfCamera(copperGroup, camera, 15, previewDistance);

      _primaryCol.setHex(palette.tunnelHex);
      _accentCol.setHex(palette.accentHex);

      const copperMetrics = copperCfg.metrics ?? metrics;
      const t = reducedMotion ? 0 : elapsed * speed;
      const ro = copperCfg.renderOrder ?? 55;
      const dt = copperCfg.depthTest ?? true;

      for (let i = 0; i < MAX_COPPER_BARS; i++) {
        const bar = copperBars[i];
        if (i >= count) {
          bar.mesh.visible = false;
          continue;
        }
        bar.mesh.visible = true;
        const norm = i / Math.max(1, count - 1);
        const phase = i * 0.42;
        const yWave =
          Math.sin(t * 2.2 + phase) * 3.8 * spread +
          Math.cos(t * 1.15 - phase * 0.7) * 1.4 * spread;
        const zDepth = style === 'horizon' ? -i * 1.25 : Math.cos(t * 2.2 + phase) * 1.6;
        bar.mesh.position.set(0, yWave, zDepth);

        const audioBoost = 1 + copperMetrics.bassEnergy * 0.65 * reactivity * Math.sin(norm * Math.PI);
        bar.mesh.scale.set(1.2, thickness * audioBoost, 1);

        if (style === 'classic') {
          _tmpCol.setHSL((norm * 0.22 + elapsed * 0.06) % 1, 0.92, 0.58);
        } else if (style === 'chrome') {
          const l = 0.55 + 0.35 * Math.sin(i * 0.9 + t * 2);
          _tmpCol.setRGB(l * 0.85, l * 0.95, l);
        } else {
          _tmpCol.copy(_primaryCol).lerp(_accentCol, norm);
        }
        bar.mat.color.copy(_tmpCol);
        bar.mat.opacity = Math.min(1, (0.68 + copperMetrics.midEnergy * 0.28 * reactivity) * intensity);
        bar.mat.depthTest = dt;
        bar.mesh.renderOrder = ro + i * 0.02;
      }
    } else {
      copperGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 3. Update Unlimited Vector Bobs
    // -----------------------------------------------------------------------
    if (vectorBobs.enabled && (vectorBobs.intensity ?? 1) > 0.01) {
      bobsGroup.visible = true;
      const intensity = vectorBobs.intensity ?? 1.0;
      const reactivity = vectorBobs.reactivity ?? 1.0;
      const pattern = vectorBobs.pattern ?? 'lissajous';
      const count = Math.max(8, Math.min(MAX_BOBS, Math.round(vectorBobs.count ?? 32)));
      const scale = vectorBobs.scale ?? 1.0;
      const speed = vectorBobs.speed ?? 1.0;

      if (!placeOnCityCorridor(bobsGroup, 15)) {
        placeInFrontOfCamera(bobsGroup, camera, 14, previewDistance);
      }

      _primaryCol.set(vectorBobs.primaryColor ?? palette.tunnelHex);
      _accentCol.set(vectorBobs.accentColor ?? palette.accentHex);

      const bobsMetrics = vectorBobs.metrics ?? metrics;
      bobsInstanced.count = count;
      const t = (reducedMotion ? 0.5 : elapsed) * speed;
      const pulse = 1 + bobsMetrics.bassEnergy * 0.42 * reactivity;

      const rawCustomPts =
        vectorBobs.customPath && vectorBobs.customPath.length >= 2
          ? vectorBobs.customPath
          : DEFAULT_BOBS_CUSTOM_PATH;

      // Precompute cumulative arc lengths when using customPath
      let pathCumLengths: number[] | null = null;
      let pathTotalLength = 0;
      if (pattern === 'customPath') {
        pathCumLengths = [0];
        for (let k = 1; k < rawCustomPts.length; k++) {
          const dx = (rawCustomPts[k][0] - rawCustomPts[k - 1][0]) * 6.2;
          const dy = (rawCustomPts[k][1] - rawCustomPts[k - 1][1]) * 4.0;
          pathTotalLength += Math.hypot(dx, dy);
          pathCumLengths.push(pathTotalLength);
        }
      }

      const sampleCustomPath = (normProgress: number) => {
        if (!pathCumLengths || pathTotalLength <= 1e-4) {
          return {
            x: rawCustomPts[0][0] * 6.2 * scale,
            y: rawCustomPts[0][1] * 4.0 * scale,
            z: 0,
          };
        }
        const targetDist = normProgress * pathTotalLength;
        let segIdx = 0;
        while (segIdx < pathCumLengths.length - 2 && pathCumLengths[segIdx + 1] < targetDist) {
          segIdx++;
        }
        const segStart = pathCumLengths[segIdx];
        const segLen = Math.max(1e-5, pathCumLengths[segIdx + 1] - segStart);
        const localT = Math.max(0, Math.min(1, (targetDist - segStart) / segLen));
        const p0 = rawCustomPts[segIdx];
        const p1 = rawCustomPts[segIdx + 1];
        const px = (p0[0] + (p1[0] - p0[0]) * localT) * 6.2 * scale;
        const py = (p0[1] + (p1[1] - p0[1]) * localT) * 4.0 * scale;
        const pz =
          Math.sin(normProgress * Math.PI * 2 + t * 1.4) *
          (0.85 + bobsMetrics.midEnergy * 0.9 * reactivity) *
          scale;
        return { x: px, y: py, z: pz };
      };

      for (let i = 0; i < count; i++) {
        const u = i / count;
        const a = u * Math.PI * 2 + t * 1.4;
        let x = 0;
        let y = 0;
        let z = 0;

        if (pattern === 'customPath') {
          const travel = ((u + t * 0.24) % 1 + 1) % 1;
          const pt = sampleCustomPath(travel);
          x = pt.x;
          y = pt.y;
          z = pt.z;
        } else if (pattern === 'helix') {
          const strand = i % 2 === 0 ? 1 : -1;
          x = Math.cos(a * 2) * 3.6 * strand * scale;
          y = (u - 0.5) * 9.5 * scale;
          z = Math.sin(a * 2) * 2.6 * strand * scale;
        } else if (pattern === 'torusKnot') {
          const p = 2;
          const q = 3;
          const r = (2.4 + 0.95 * Math.cos(q * a)) * scale;
          x = r * Math.cos(p * a);
          y = r * Math.sin(p * a);
          z = 1.6 * Math.sin(q * a) * scale;
        } else if (pattern === 'sphere') {
          const phi = Math.acos(1 - 2 * u);
          const theta = i * 2.39996 + t * 1.2;
          const rad = (3.4 + 0.6 * Math.sin(t * 3 + i * 0.4)) * scale * pulse;
          x = Math.sin(phi) * Math.cos(theta) * rad;
          y = Math.cos(phi) * rad;
          z = Math.sin(phi) * Math.sin(theta) * rad;
        } else {
          // Classic Amiga Lissajous 3D snake
          x = Math.sin(a * 3 + t * 0.9) * 4.4 * scale;
          y = Math.cos(a * 2 - t * 1.1) * 3.1 * scale;
          z = Math.sin(a * 4 + t * 0.7) * 2.6 * scale;
        }

        const bobSize = (0.65 + 0.55 * Math.sin(u * Math.PI)) * scale * pulse;
        _dummyObj.position.set(x, y, z);
        _dummyObj.scale.setScalar(bobSize);
        _dummyObj.updateMatrix();
        bobsInstanced.setMatrixAt(i, _dummyObj.matrix);

        _tmpCol.copy(_primaryCol).lerp(_accentCol, u);
        bobsInstanced.setColorAt(i, _tmpCol);
      }

      if (pattern === 'customPath' && (vectorBobs.showPathLine ?? true)) {
        bobsPathLine.visible = true;
        const guideCount = Math.min(MAX_PATH_GUIDE_PTS, Math.max(24, rawCustomPts.length * 2));
        for (let g = 0; g < guideCount; g++) {
          const gt = g / (guideCount - 1);
          const gpt = sampleCustomPath(gt);
          bobsPathPositions[g * 3] = gpt.x;
          bobsPathPositions[g * 3 + 1] = gpt.y;
          bobsPathPositions[g * 3 + 2] = gpt.z;
        }
        bobsPathGeo.setDrawRange(0, guideCount);
        (bobsPathGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        bobsPathMat.color.copy(_primaryCol).lerp(_accentCol, 0.5);
        bobsPathMat.opacity = Math.min(0.75, (0.35 + bobsMetrics.bassEnergy * 0.35 * reactivity) * intensity);
        bobsPathMat.depthTest = vectorBobs.depthTest ?? true;
        bobsPathLine.renderOrder = (vectorBobs.renderOrder ?? 63) - 0.05;
      } else {
        bobsPathLine.visible = false;
      }

      bobsInstanced.instanceMatrix.needsUpdate = true;
      if (bobsInstanced.instanceColor) bobsInstanced.instanceColor.needsUpdate = true;

      bobMat.emissive.copy(_primaryCol).lerp(_accentCol, 0.5);
      bobMat.emissiveIntensity = (0.45 + bobsMetrics.highEnergy * 0.7 * reactivity) * intensity;
      bobMat.opacity = Math.min(1, 0.96 * intensity);
      bobMat.depthTest = vectorBobs.depthTest ?? true;
      bobsInstanced.renderOrder = vectorBobs.renderOrder ?? 63;
    } else {
      bobsGroup.visible = false;
      bobsPathLine.visible = false;
    }

    // -----------------------------------------------------------------------
    // 4. Update Rotozoomer / Plasma Wall
    // -----------------------------------------------------------------------
    if (plasmaField.enabled && (plasmaField.intensity ?? 1) > 0.01) {
      plasmaGroup.visible = true;
      const intensity = plasmaField.intensity ?? 1.0;
      const reactivity = plasmaField.reactivity ?? 1.0;
      const style = plasmaField.style ?? 'sine';
      const distMult = plasmaField.distance ?? 1.0;
      const wallSize = THREE.MathUtils.clamp(plasmaField.size ?? 0.8, 0.15, 1.0);

      placeInFrontOfCamera(
        plasmaGroup,
        camera,
        24 * distMult,
        previewDistance !== undefined ? previewDistance * 1.45 : undefined,
      );

      // Scale plasma plane relative to the camera's visible viewport frustum at actual distance
      const actualDist = Math.max(0.5, camera.position.distanceTo(plasmaGroup.position));
      let fullHeight = 30;
      let fullWidth = 53;
      if (camera instanceof THREE.PerspectiveCamera) {
        const vFovRad = THREE.MathUtils.degToRad(camera.fov);
        fullHeight = 2 * Math.tan(vFovRad / 2) * actualDist;
        fullWidth = fullHeight * Math.max(0.1, camera.aspect);
      }
      const fullViewportOverscan = THREE.MathUtils.smoothstep(wallSize, 0.86, 1.0) * 0.14;
      const targetWidth = fullWidth * (wallSize + fullViewportOverscan);
      const targetHeight = fullHeight * (wallSize + fullViewportOverscan);
      plasmaMesh.scale.set(
        targetWidth / 42,
        targetHeight / 26,
        Math.max(0.25, wallSize),
      );

      const plasmaMetrics = plasmaField.metrics ?? metrics;
      plasmaMat.uniforms.uTime.value = (reducedMotion ? 0.5 : elapsed) * (plasmaField.speed ?? 1.0);
      plasmaMat.uniforms.uBass.value = plasmaMetrics.bassEnergy * reactivity;
      plasmaMat.uniforms.uMid.value = plasmaMetrics.midEnergy * reactivity;
      plasmaMat.uniforms.uHigh.value = plasmaMetrics.highEnergy * reactivity;
      plasmaMat.uniforms.uStyle.value =
        style === 'rotozoom' ? 1 : style === 'kaleido' ? 2 : style === 'acid' ? 3 : 0;
      plasmaMat.uniforms.uScale.value = plasmaField.scale ?? 1.0;
      plasmaMat.uniforms.uComplexity.value = plasmaField.complexity ?? 1.0;
      plasmaMat.uniforms.uOpacity.value = Math.min(0.95, 0.78 * intensity);
      plasmaMat.uniforms.uEdgeFade.value = 1.0 - THREE.MathUtils.smoothstep(wallSize, 0.78, 0.99);
      plasmaMat.uniforms.uPrimary.value.setHex(palette.tunnelHex);
      plasmaMat.uniforms.uAccent.value.setHex(palette.accentHex);

      plasmaMat.depthTest = plasmaField.depthTest ?? true;
      plasmaMesh.renderOrder = plasmaField.renderOrder ?? 32;
    } else {
      plasmaGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 5. Update Glenz Vectors
    // -----------------------------------------------------------------------
    if (glenzVectors.enabled && (glenzVectors.intensity ?? 1) > 0.01) {
      glenzGroup.visible = true;
      const intensity = glenzVectors.intensity ?? 1.0;
      const reactivity = glenzVectors.reactivity ?? 1.0;
      const count = Math.max(1, Math.min(MAX_GLENZ, Math.round(glenzVectors.count ?? 1)));
      const scale = glenzVectors.scale ?? 1.0;
      const spin = glenzVectors.spin ?? 1.0;
      const baseOpacity = glenzVectors.opacity ?? 0.65;

      if (!placeOnCityCorridor(glenzGroup, 14.5)) {
        placeInFrontOfCamera(glenzGroup, camera, 13, previewDistance);
      }

      _primaryCol.set(glenzVectors.primaryColor ?? palette.tunnelHex);
      _accentCol.set(glenzVectors.accentColor ?? palette.accentHex);

      const activeShapes = resolveGlenzMorphShapes(
        glenzVectors.shape,
        glenzVectors.morphShapes,
      );
      const isMorphing = activeShapes.length >= 2;
      const morphSpeed = glenzVectors.morphSpeed ?? 1.0;
      const triggerPulse = Math.max(0, Math.min(1.5, glenzVectors.triggerPulse ?? 0));
      if (!reducedMotion && triggerPulse > 0.001) {
        glenzSpinKick += delta * triggerPulse * 5.2;
      }

      let targetGeo: THREE.BufferGeometry;
      if (isMorphing || triggerPulse > 0.001) {
        const posArr = morphBasePos.array as Float32Array;
        const starBuf = glenzMorphTargets.star;
        if (isMorphing) {
          const cyclePos =
            (reducedMotion ? 0.35 : elapsed * morphSpeed * 0.55) % activeShapes.length;
          const idxA = Math.floor(cyclePos) % activeShapes.length;
          const idxB = (idxA + 1) % activeShapes.length;
          const rawT = cyclePos - Math.floor(cyclePos);
          // Smooth hold slightly at each crystal shape then glide to the next
          const clampedT = Math.max(0, Math.min(1, (rawT - 0.12) / 0.76));
          const smoothT = clampedT * clampedT * (3 - 2 * clampedT);

          const bufA = glenzMorphTargets[activeShapes[idxA]] ?? glenzMorphTargets.diamond;
          const bufB = glenzMorphTargets[activeShapes[idxB]] ?? glenzMorphTargets.icosa;
          for (let k = 0; k < posArr.length; k++) {
            const baseV = bufA[k] + (bufB[k] - bufA[k]) * smoothT;
            if (triggerPulse > 0.001) {
              const starV = starBuf[k] * 1.38;
              posArr[k] = baseV + (starV - baseV) * Math.min(1, triggerPulse * 0.85);
            } else {
              posArr[k] = baseV;
            }
          }
        } else {
          const singleShape = activeShapes[0] ?? 'diamond';
          const baseBuf = glenzMorphTargets[singleShape] ?? glenzMorphTargets.diamond;
          const spikeBlend = Math.min(1, triggerPulse * 0.9);
          for (let k = 0; k < posArr.length; k++) {
            const baseV = baseBuf[k];
            const starV = starBuf[k] * (singleShape === 'star' ? 1.55 : 1.38);
            posArr[k] = baseV + (starV - baseV) * spikeBlend;
          }
        }
        morphBasePos.needsUpdate = true;
        targetGeo = glenzMorphGeo;
      } else {
        const singleShape = activeShapes[0] ?? 'diamond';
        targetGeo = glenzGeos[singleShape] ?? glenzGeos.diamond;
      }

      const t = (reducedMotion ? 0.2 : elapsed) * spin + glenzSpinKick;
      const activeBands = resolveInstanceBands(count, glenzVectors.bands);
      const spread = glenzVectors.spread ?? 1.0;
      const spreadX = (previewDistance !== undefined ? 2.95 : 3.45) * scale * spread;
      const spreadY = (previewDistance !== undefined ? 2.2 : 2.6) * scale * spread;
      const ro = glenzVectors.renderOrder ?? 64;
      const dt = glenzVectors.depthTest ?? true;

      for (let i = 0; i < MAX_GLENZ; i++) {
        const node = glenzNodes[i];
        if (i >= count) {
          node.holder.visible = false;
          continue;
        }
        node.holder.visible = true;
        if (node.outerMesh.geometry !== targetGeo) {
          node.outerMesh.geometry = targetGeo;
          node.innerMesh.geometry = targetGeo;
          node.wireMesh.geometry = targetGeo;
        }

        const glenzMetrics = glenzVectors.metrics ?? metrics;
        const slotBand = activeBands[i];
        const bandEnergy = getBandEnergy(glenzMetrics, slotBand);
        const slot = computeNupSlotOffset(i, count, spreadX, spreadY);
        const beatScale = 1 + bandEnergy * 0.36 * reactivity + triggerPulse * 0.52;

        if (count === 1) {
          node.holder.position.set(0, 0, 0);
          node.holder.scale.setScalar(scale * beatScale);
        } else {
          const floatY = reducedMotion ? 0 : Math.sin(t * 0.9 + i * 1.35) * 0.22;
          const floatZ = reducedMotion ? 0 : Math.cos(t * 0.7 + i * 1.1) * 0.35;
          node.holder.position.set(
            slot.x * (1 + triggerPulse * 0.14),
            slot.y * (1 + triggerPulse * 0.14) + floatY,
            floatZ,
          );
          node.holder.scale.setScalar(scale * slot.scaleFactor * beatScale);
        }

        const bandSpinOffset = bandEnergy * 0.35 * reactivity;
        node.holder.rotation.set(
          t * (0.9 + i * 0.15) + bandSpinOffset,
          t * (1.25 - i * 0.1) + bandSpinOffset * 0.8,
          t * 0.6,
        );

        node.outerMesh.material.color.copy(_primaryCol);
        node.outerMesh.material.emissive.copy(_primaryCol);
        node.outerMesh.material.emissiveIntensity =
          0.3 + bandEnergy * 0.55 * reactivity + triggerPulse * 1.25;
        node.outerMesh.material.opacity = Math.min(
          0.98,
          (baseOpacity + bandEnergy * 0.16 * reactivity + triggerPulse * 0.25) * intensity,
        );
        node.outerMesh.material.depthTest = dt;

        const innerBandEnergy =
          slotBand === 'all' ? glenzMetrics.midEnergy : bandEnergy;
        node.innerMesh.material.color.copy(_accentCol);
        node.innerMesh.material.opacity = Math.min(
          0.95,
          (baseOpacity * 0.62 + innerBandEnergy * 0.42 * reactivity + triggerPulse * 0.45) *
            intensity,
        );
        node.innerMesh.material.depthTest = dt;

        const wireBandEnergy =
          slotBand === 'all' ? glenzMetrics.highEnergy : bandEnergy;
        node.wireMesh.material.color.copy(_primaryCol).lerp(_accentCol, 0.5);
        node.wireMesh.material.opacity = Math.min(
          1,
          (0.45 + wireBandEnergy * 0.55 * reactivity + triggerPulse * 0.55) * intensity,
        );
        node.wireMesh.material.depthTest = dt;

        node.innerMesh.renderOrder = ro + i * 0.01;
        node.outerMesh.renderOrder = ro + 0.05 + i * 0.01;
        node.wireMesh.renderOrder = ro + 0.1 + i * 0.01;
      }
    } else {
      glenzGroup.visible = false;
    }
  };

  const dispose = () => {
    scene.remove(root);
    boingTex.dispose();
    boingGeo.dispose();
    boingSolidMat.dispose();
    boingWireMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    gridMat.dispose();
    boingGridHelper.geometry.dispose();

    copperTex.dispose();
    copperBarGeo.dispose();
    copperBars.forEach((b) => b.mat.dispose());

    bobGeo.dispose();
    bobMat.dispose();
    bobsInstanced.dispose();
    bobsPathGeo.dispose();
    bobsPathMat.dispose();

    plasmaGeo.dispose();
    plasmaMat.dispose();

    Object.values(glenzGeos).forEach((g) => g.dispose());
    glenzMorphGeo.dispose();
    glenzNodes.forEach((n) => {
      n.outerMesh.material.dispose();
      n.innerMesh.material.dispose();
      n.wireMesh.material.dispose();
    });
  };

  return {
    root,
    layerGroups: {
      boingBall: boingGroup,
      copperBars: copperGroup,
      vectorBobs: bobsGroup,
      plasmaField: plasmaGroup,
      glenzVectors: glenzGroup,
    },
    update,
    dispose,
  };
}
