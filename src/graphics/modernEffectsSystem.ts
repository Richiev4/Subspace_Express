import * as THREE from 'three';
import {
  computeNupSlotOffset,
  getBandEnergy,
  MAX_NUP_INSTANCES,
  resolveInstanceBands,
  type AudioBandAssignment,
  type AudioMetrics,
  type FractalCoreStyle,
  type LaserDirection,
  type LaserLayout,
  type PaletteConfig,
  type ParticleSwarmStyle,
  type TeslaArcLayout,
} from '../types/visualizer';
import type { CityPathGuide } from './cityFlythroughSystem';
import type { RobotDjStageGuide } from './robotDjSystem';

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _cityPos = new THREE.Vector3();
const _cityFwd = new THREE.Vector3();
const _cityRight = new THREE.Vector3();
const _cityUp = new THREE.Vector3();
const _cityBasis = new THREE.Matrix4();
const _spirePoints = Array.from({ length: 16 }, () => new THREE.Vector3());
const _localEnd = new THREE.Vector3();
const _djLeftSpk = new THREE.Vector3();
const _djRightSpk = new THREE.Vector3();
const _djLeftHand = new THREE.Vector3();
const _djRightHand = new THREE.Vector3();
const _djHead = new THREE.Vector3();
const _djLeftDeck = new THREE.Vector3();
const _djRightDeck = new THREE.Vector3();
const _primaryCol = new THREE.Color();
const _accentCol = new THREE.Color();
const _tmpCol = new THREE.Color();

export const CrtGlitchShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uScanlines: { value: 1.0 },
    uGlitch: { value: 0.0 },
    uCurvature: { value: 0.8 },
    uRgbShift: { value: 1.0 },
    uIntensity: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uScanlines;
    uniform float uGlitch;
    uniform float uCurvature;
    uniform float uRgbShift;
    uniform float uIntensity;
    varying vec2 vUv;

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv * 2.0 - 1.0;

      // Subtle CRT barrel curvature
      float bend = 0.065 * uCurvature * uIntensity;
      centered *= 1.0 + bend * dot(centered, centered);
      uv = centered * 0.5 + 0.5;

      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.01, 0.01, 0.02, 1.0);
        return;
      }

      // Horizontal datamosh / beat slice offset
      float sliceY = floor(uv.y * 28.0);
      float sliceNoise = hash11(sliceY + floor(uTime * 18.0));
      float sliceShift = step(0.82 - min(0.45, uGlitch * 0.25), sliceNoise) * (sliceNoise - 0.5) * 0.045 * uGlitch * uIntensity;
      uv.x = clamp(uv.x + sliceShift, 0.0, 1.0);

      // Chromatic RGB split
      float shift = (0.0022 * uRgbShift + abs(sliceShift) * 0.35) * uIntensity;
      float r = texture2D(tDiffuse, vec2(clamp(uv.x + shift, 0.0, 1.0), uv.y)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, vec2(clamp(uv.x - shift, 0.0, 1.0), uv.y)).b;
      vec3 col = vec3(r, g, b);

      // CRT scanlines + phosphor grille
      float scan = sin(uv.y * 820.0) * 0.5 + 0.5;
      float scanMask = mix(1.0, 0.78 + 0.22 * scan, clamp(uScanlines * 0.65 * uIntensity, 0.0, 1.0));
      col *= scanMask;

      // Corner CRT vignette
      float vig = smoothstep(1.38, 0.72, length(centered));
      col *= mix(1.0, vig, 0.45 * uIntensity);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface LaserBeamsParams {
  enabled: boolean;
  layout?: LaserLayout;
  direction?: LaserDirection;
  count?: number;
  nupCount?: number;
  bands?: AudioBandAssignment[];
  nupSpread?: number;
  speed?: number;
  spread?: number;
  distance?: number;
  posX?: number;
  posY?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface FractalCoreParams {
  enabled: boolean;
  style?: FractalCoreStyle;
  count?: number;
  bands?: AudioBandAssignment[];
  spread?: number;
  scale?: number;
  morph?: number;
  spin?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  triggerPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface ParticleSwarmParams {
  enabled: boolean;
  style?: ParticleSwarmStyle;
  density?: number;
  speed?: number;
  spread?: number;
  size?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  enterProgress?: number;
  exitProgress?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface TeslaArcsParams {
  enabled: boolean;
  layout?: TeslaArcLayout;
  count?: number;
  jitter?: number;
  speed?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface ModernEffectsUpdateParams {
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  previewDistance?: number;
  cityGuide?: CityPathGuide;
  robotDjGuide?: RobotDjStageGuide;
  laserBeams: LaserBeamsParams;
  fractalCore: FractalCoreParams;
  particleSwarm: ParticleSwarmParams;
  teslaArcs: TeslaArcsParams;
}

export interface ModernEffectsSystem {
  root: THREE.Group;
  layerGroups: {
    laserBeams: THREE.Group;
    fractalCore: THREE.Group;
    particleSwarm: THREE.Group;
    teslaArcs: THREE.Group;
  };
  update: (params: ModernEffectsUpdateParams) => void;
  dispose: () => void;
}

export function createModernEffectsSystem(scene: THREE.Scene): ModernEffectsSystem {
  const root = new THREE.Group();
  scene.add(root);

  // =========================================================================
  // 1. Volumetric Laser Beams (N-up capable)
  // =========================================================================
  const laserGroup = new THREE.Group();
  laserGroup.visible = false;
  root.add(laserGroup);

  const MAX_LASERS = 24;
  // Cylinder cone anchored at origin extending 28 units forward
  const beamGeo = new THREE.CylinderGeometry(0.03, 0.36, 28, 10, 1, true);
  beamGeo.translate(0, 14, 0);
  beamGeo.rotateX(Math.PI / 2);

  interface LaserRig {
    holder: THREE.Group;
    beams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[];
  }

  const laserRigs: (LaserRig | null)[] = Array.from(
    { length: MAX_NUP_INSTANCES },
    () => null,
  );

  const createLaserRig = (): LaserRig => {
    const holder = new THREE.Group();
    const beams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
    for (let i = 0; i < MAX_LASERS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      holder.add(mesh);
      beams.push({ mesh, mat });
    }
    holder.visible = false;
    laserGroup.add(holder);
    return { holder, beams };
  };

  laserRigs[0] = createLaserRig();

  // =========================================================================
  // 2. 3D Raymarched / Shader Fractal Core (N-up capable)
  // =========================================================================
  const fractalGroup = new THREE.Group();
  fractalGroup.visible = false;
  root.add(fractalGroup);
  let fractalSpinKick = 0;

  const fractalGeo = new THREE.IcosahedronGeometry(2.55, 5);
  let fractalNupGeo: THREE.IcosahedronGeometry | null = null;

  const fractalVertexShader = `
      varying vec3 vNormalDir;
      varying float vFold;
      uniform float uTime;
      uniform float uBass;
      uniform float uMid;
      uniform float uMorph;
      uniform float uPulse;
      uniform int uStyle;

      void main() {
        vec3 n = normalize(position);
        float t = uTime;
        float fold = 0.0;

        if (uStyle == 1) {
          // Julia Fold
          vec3 z = n * (1.8 + uMorph * 0.8);
          for (int i = 0; i < 4; i++) {
            z = abs(z) / clamp(dot(z, z), 0.35, 1.4) - vec3(0.65 + 0.2 * sin(t + float(i)));
          }
          fold = clamp(length(z) * 0.28, 0.0, 1.3);
        } else if (uStyle == 2) {
          // Gyroid Matrix
          vec3 g = n * (3.4 + uMorph * 1.8) + vec3(t * 0.9, -t * 0.7, t * 0.5);
          float gyr = abs( dot(sin(g), cos(g.yzx)) );
          fold = pow(clamp(gyr * 0.55, 0.0, 1.2), 1.6);
        } else if (uStyle == 3) {
          // Organic Metaballs
          float b1 = sin(n.x * 4.0 + t * 2.4) * cos(n.y * 4.0 - t * 1.9);
          float b2 = sin(n.z * 5.0 + t * 2.1) * cos(n.x * 3.0 + t * 1.5);
          fold = smoothstep(-0.4, 0.8, (b1 + b2) * 0.5) * uMorph;
        } else {
          // Mandelbulb spherical harmonic fold
          float r = 1.0;
          float theta = acos(clamp(n.y, -1.0, 1.0)) * (3.0 + uMorph * 2.5) + t * 1.4;
          float phi = atan(n.z, n.x) * (4.0 + uMorph * 2.0) - t * 1.1;
          fold = pow(abs(sin(theta) * cos(phi)), 1.45) * (0.75 + uBass * 0.65);
        }

        float disp = (fold * 1.15 + uBass * 0.45) * (0.65 + 0.35 * uMorph);
        float pulseSpike = uPulse * (0.75 + pow(clamp(fold, 0.0, 1.3), 1.35) * 1.35);
        vec3 displaced = n * (2.2 + disp + pulseSpike);
        vNormalDir = normalize(normalMatrix * n);
        vFold = clamp(fold + uPulse * 0.45, 0.0, 1.25);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `;

  const fractalFragmentShader = `
      varying vec3 vNormalDir;
      varying float vFold;
      uniform float uHigh;
      uniform float uPulse;
      uniform float uOpacity;
      uniform vec3 uPrimary;
      uniform vec3 uAccent;

      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalDir), vec3(0.0, 0.0, 1.0))), 2.2);
        vec3 col = mix(uPrimary, uAccent, clamp(vFold * 0.85 + fresnel * 0.45, 0.0, 1.0));
        col += vec3(0.85, 0.95, 1.0) * pow(clamp(vFold, 0.0, 1.2), 3.0) * (0.4 + uHigh * 0.7 + uPulse * 1.1);
        col += mix(uAccent, vec3(1.0), 0.5) * fresnel * uPulse * 0.85;
        gl_FragColor = vec4(col, uOpacity);
      }
    `;

  interface FractalNode {
    holder: THREE.Group;
    mat: THREE.ShaderMaterial;
    wireMat: THREE.MeshBasicMaterial;
    mesh: THREE.Mesh;
    wireMesh: THREE.Mesh;
  }

  const fractalNodes: (FractalNode | null)[] = Array.from(
    { length: MAX_NUP_INSTANCES },
    () => null,
  );

  const createFractalNode = (isPrimary: boolean): FractalNode => {
    const holder = new THREE.Group();
    const geo = isPrimary
      ? fractalGeo
      : (fractalNupGeo ?? (fractalNupGeo = new THREE.IcosahedronGeometry(2.55, 4)));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uMorph: { value: 1.0 },
        uPulse: { value: 0 },
        uStyle: { value: 0 },
        uOpacity: { value: 0.95 },
        uPrimary: { value: new THREE.Color(0x00f0ff) },
        uAccent: { value: new THREE.Color(0xff007f) },
      },
      vertexShader: fractalVertexShader,
      fragmentShader: fractalFragmentShader,
      transparent: true,
      depthWrite: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    holder.add(mesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wireMesh = new THREE.Mesh(geo, wireMat);
    wireMesh.scale.setScalar(1.02);
    holder.add(wireMesh);

    holder.visible = false;
    fractalGroup.add(holder);
    return { holder, mat, wireMat, mesh, wireMesh };
  };

  fractalNodes[0] = createFractalNode(true);

  // =========================================================================
  // 3. GPU Curl-Noise Particle Swarm
  // =========================================================================
  const swarmGroup = new THREE.Group();
  swarmGroup.visible = false;
  root.add(swarmGroup);

  const MAX_SWARM_PARTICLES = 900;
  const swarmGeo = new THREE.BufferGeometry();
  const swarmPositions = new Float32Array(MAX_SWARM_PARTICLES * 3);
  const swarmColors = new Float32Array(MAX_SWARM_PARTICLES * 3);
  const swarmSeeds = new Float32Array(MAX_SWARM_PARTICLES * 3);
  const swarmEntryDirs = new Float32Array(MAX_SWARM_PARTICLES * 4);
  const swarmExplodeDirs = new Float32Array(MAX_SWARM_PARTICLES * 4);

  for (let i = 0; i < MAX_SWARM_PARTICLES; i++) {
    const i3 = i * 3;
    const i4 = i * 4;
    swarmSeeds[i3] = Math.random() * Math.PI * 2;
    swarmSeeds[i3 + 1] = Math.random() * 2 - 1;
    swarmSeeds[i3 + 2] = 0.25 + Math.random() * 0.75;
    swarmColors[i3] = 1;
    swarmColors[i3 + 1] = 1;
    swarmColors[i3 + 2] = 1;

    const entryAng = Math.random() * Math.PI * 2;
    const entryMag = 1.2 + Math.random() * 0.9;
    swarmEntryDirs[i4] = Math.cos(entryAng) * entryMag;
    swarmEntryDirs[i4 + 1] = Math.sin(entryAng) * entryMag;
    swarmEntryDirs[i4 + 2] = (Math.random() - 0.5) * 10;
    swarmEntryDirs[i4 + 3] = Math.random() * 0.32;

    const explodeAng = Math.random() * Math.PI * 2;
    swarmExplodeDirs[i4] = Math.cos(explodeAng);
    swarmExplodeDirs[i4 + 1] = Math.sin(explodeAng);
    swarmExplodeDirs[i4 + 2] = (Math.random() - 0.35) * 16;
    swarmExplodeDirs[i4 + 3] = Math.random() * 0.2;
  }

  const swarmPosAttr = new THREE.BufferAttribute(swarmPositions, 3);
  const swarmColAttr = new THREE.BufferAttribute(swarmColors, 3);
  swarmGeo.setAttribute('position', swarmPosAttr);
  swarmGeo.setAttribute('color', swarmColAttr);

  const swarmMat = new THREE.PointsMaterial({
    size: 0.28,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const swarmPoints = new THREE.Points(swarmGeo, swarmMat);
  swarmPoints.frustumCulled = false;
  swarmGroup.add(swarmPoints);

  // =========================================================================
  // 4. Audio-Reactive Tesla Lightning Arcs
  // =========================================================================
  const teslaGroup = new THREE.Group();
  teslaGroup.visible = false;
  root.add(teslaGroup);

  const MAX_TESLA_ARCS = 16;
  const SEGMENTS_PER_ARC = 18;
  const teslaGeo = new THREE.BufferGeometry();
  const teslaVertCount = MAX_TESLA_ARCS * SEGMENTS_PER_ARC * 2;
  const teslaPositions = new Float32Array(teslaVertCount * 3);
  const teslaColors = new Float32Array(teslaVertCount * 3);
  const teslaPosAttr = new THREE.BufferAttribute(teslaPositions, 3);
  const teslaColAttr = new THREE.BufferAttribute(teslaColors, 3);
  teslaGeo.setAttribute('position', teslaPosAttr);
  teslaGeo.setAttribute('color', teslaColAttr);

  const teslaMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const teslaLines = new THREE.LineSegments(teslaGeo, teslaMat);
  teslaGroup.add(teslaLines);

  const placeInFrontOfCamera = (
    target: THREE.Object3D,
    camera: THREE.Camera,
    dist: number,
    previewDistance?: number,
    posX = 0,
    posY = 0,
  ) => {
    const persp = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(persp.fov || 62);
    const tanHalfFov = Math.tan(fovRad * 0.5);
    const aspect = persp.aspect || 1.6;

    if (previewDistance !== undefined) {
      const halfH = previewDistance * tanHalfFov;
      const halfW = halfH * aspect;
      target.position.set(
        posX * halfW * 1.15,
        posY * halfH * 1.25,
        -previewDistance,
      );
      target.quaternion.identity();
    } else {
      const halfH = dist * tanHalfFov;
      const halfW = halfH * aspect;
      camera.getWorldDirection(_camFwd);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      _camUp.crossVectors(_camRight, _camFwd).normalize();
      target.position
        .copy(camera.position)
        .addScaledVector(_camFwd, dist)
        .addScaledVector(_camRight, posX * halfW * 1.15)
        .addScaledVector(_camUp, posY * halfH * 1.25);
      target.quaternion.copy(camera.quaternion);
    }
  };

  const update = (params: ModernEffectsUpdateParams) => {
    const {
      camera,
      delta,
      elapsed,
      metrics,
      reducedMotion,
      palette,
      previewDistance,
      laserBeams,
      fractalCore,
      particleSwarm,
      teslaArcs,
      cityGuide,
      robotDjGuide,
    } = params;

    const placeOnCityCorridor = (
      target: THREE.Object3D,
      aheadDist: number,
      posX = 0,
      posY = 0,
    ): boolean => {
      if (!cityGuide?.active || previewDistance !== undefined) return false;
      const lat = posX * Math.max(2.5, cityGuide.avenueHalfWidth * 0.45);
      const vert = posY * 6.0;
      if (
        !cityGuide.sampleAhead(
          aheadDist,
          lat,
          vert,
          _cityPos,
          _cityFwd,
          _cityRight,
          _cityUp,
        )
      ) {
        return false;
      }
      target.position.copy(_cityPos);
      _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
      target.quaternion.setFromRotationMatrix(_cityBasis);
      return true;
    };

    // -----------------------------------------------------------------------
    // 1. Update Volumetric Laser Beams
    // -----------------------------------------------------------------------
    if (laserBeams.enabled && (laserBeams.intensity ?? 1) > 0.01) {
      laserGroup.visible = true;
      const intensity = laserBeams.intensity ?? 1.0;
      const reactivity = laserBeams.reactivity ?? 1.0;
      const layout = laserBeams.layout ?? 'fan';
      const direction = laserBeams.direction ?? 'outwards';
      const count = Math.max(4, Math.min(MAX_LASERS, Math.round(laserBeams.count ?? 12)));
      const nupCount = Math.max(
        1,
        Math.min(MAX_NUP_INSTANCES, Math.round(laserBeams.nupCount ?? 1)),
      );
      const activeBands = resolveInstanceBands(nupCount, laserBeams.bands);
      const nupSpread = laserBeams.nupSpread ?? 1.0;
      const speed = laserBeams.speed ?? 1.0;
      const spread = laserBeams.spread ?? 1.0;
      const distance = laserBeams.distance ?? 1.0;
      const posX = laserBeams.posX ?? 0;
      const posY = laserBeams.posY ?? 0;

      const onRobotDjStage = Boolean(robotDjGuide?.active);
      if (onRobotDjStage && robotDjGuide) {
        laserGroup.position.copy(robotDjGuide.stagePosition);
        laserGroup.quaternion.copy(robotDjGuide.stageQuaternion);
        laserGroup.scale.setScalar(robotDjGuide.stageScale);
      } else {
        laserGroup.scale.setScalar(1);
        if (!placeOnCityCorridor(laserGroup, 22 * distance, posX, posY)) {
          placeInFrontOfCamera(
            laserGroup,
            camera,
            24 * distance,
            previewDistance !== undefined ? previewDistance * 1.4 * distance : undefined,
            posX,
            posY,
          );
        }
      }

      _primaryCol.set(laserBeams.primaryColor ?? palette.tunnelHex);
      _accentCol.set(laserBeams.accentColor ?? palette.accentHex);

      const t = (reducedMotion ? 0.3 : elapsed) * speed;
      const ro = laserBeams.renderOrder ?? 58;
      const dt = onRobotDjStage ? true : (laserBeams.depthTest ?? true);
      const gridSpreadX = (previewDistance !== undefined ? 6.2 : 8.5) * nupSpread;
      const gridSpreadY = (previewDistance !== undefined ? 4.2 : 5.4) * nupSpread;
      const effectiveNupCount = onRobotDjStage ? 1 : nupCount;

      for (let rIdx = 0; rIdx < MAX_NUP_INSTANCES; rIdx++) {
        if (rIdx >= effectiveNupCount) {
          const unusedRig = laserRigs[rIdx];
          if (unusedRig) unusedRig.holder.visible = false;
          continue;
        }
        let rig = laserRigs[rIdx];
        if (!rig) {
          rig = createLaserRig();
          laserRigs[rIdx] = rig;
        }
        rig.holder.visible = true;

        const laserMetrics = laserBeams.metrics ?? metrics;
        const slotBand = activeBands[rIdx];
        const bandEnergy = getBandEnergy(laserMetrics, slotBand);
        if (onRobotDjStage) {
          rig.holder.position.set(posX * 0.8, posY * 0.6, 0);
          rig.holder.scale.setScalar(1);
        } else {
          const slot = computeNupSlotOffset(rIdx, nupCount, gridSpreadX, gridSpreadY);
          rig.holder.position.set(slot.x, slot.y, 0);
          rig.holder.scale.setScalar(nupCount === 1 ? 1.0 : slot.scaleFactor);
        }

        const audioSweep =
          (slotBand === 'all' ? laserMetrics.midEnergy : bandEnergy) * 0.55 * reactivity;
        const pulseWidthEnergy = slotBand === 'all' ? laserMetrics.highEnergy : bandEnergy;
        const opacityEnergy =
          slotBand === 'all'
            ? laserMetrics.bassEnergy * 0.35 + laserMetrics.highEnergy * 0.35
            : bandEnergy * 0.78;
        const rigPhase = rIdx * 0.85;

        for (let i = 0; i < MAX_LASERS; i++) {
          const beam = rig.beams[i];
          if (i >= count) {
            beam.mesh.visible = false;
            continue;
          }
          beam.mesh.visible = true;
          const norm = i / Math.max(1, count - 1) - 0.5;
          const angle = (i / count) * Math.PI * 2;
          const waveA = Math.sin(t * 2.2 + i * 0.45 + rigPhase);
          const waveB = Math.cos(t * 1.6 + i * 0.35 - rigPhase * 0.7);

          if (onRobotDjStage) {
            // Stage-mounted volumetric concert lasers interacting physically with the Robot DJ rig
            const showSpk = robotDjGuide?.showStage !== false;
            const spkX = showSpk ? 1.46 : 1.05;
            const spkY = showSpk ? 1.58 : 1.05;

            if (layout === 'crown') {
              // Overhead truss halo directly above the Robot DJ fanning down & around the booth
              const haloR = 0.55 * spread;
              const aRot = angle + t * 0.55;
              beam.mesh.position.set(Math.cos(aRot) * haloR, 2.38, -0.05 + Math.sin(aRot) * haloR);
              const conePitch =
                direction === 'up'
                  ? -Math.PI * 0.35 + waveA * 0.22
                  : Math.PI * 0.26 + waveA * 0.2 + audioSweep * 0.24;
              beam.mesh.rotation.set(conePitch, aRot + Math.PI * 0.5, waveB * 0.15);
            } else if (layout === 'tunnel') {
              // Dais perimeter ring firing vertical/conical laser cage straight up around the Robot DJ
              const daisR = (showSpk ? 2.02 : 1.55) * Math.min(1.35, Math.max(0.65, spread));
              const aRot = angle + t * 0.35;
              beam.mesh.position.set(Math.cos(aRot) * daisR, 0.05, Math.sin(aRot) * daisR);
              const leanIn = direction === 'inwards' ? 0.22 : -0.14;
              beam.mesh.rotation.set(
                -Math.PI * 0.5 + leanIn + waveA * 0.16 + audioSweep * 0.18,
                aRot,
                Math.sin(aRot) * 0.15,
              );
            } else if (layout === 'cross') {
              // Flanking speaker tops firing crisscrossing laser beams directly across the Robot DJ & decks
              const side = i % 2 === 0 ? -1 : 1;
              const slotT = ((Math.floor(i / 2) / Math.max(1, Math.ceil(count / 2) - 1)) - 0.5);
              beam.mesh.position.set(side * spkX, spkY + slotT * 0.14, 0.16);
              const pitchBias = direction === 'down' ? 0.32 : direction === 'up' ? -0.52 : -0.22;
              beam.mesh.rotation.set(
                pitchBias + waveA * 0.32 + slotT * 0.38 * spread,
                -side * (0.72 + waveB * 0.34 + audioSweep * 0.25),
                0,
              );
            } else {
              // 'fan': Booth back rail + speaker tops sweeping upward & outward past the Robot DJ's silhouette
              const onSpeaker = showSpk && (i === 0 || i === count - 1);
              if (onSpeaker) {
                const side = i === 0 ? -1 : 1;
                beam.mesh.position.set(side * spkX, spkY, 0.16);
              } else {
                beam.mesh.position.set(norm * 1.95 * Math.min(1.4, spread), 0.96, 0.02);
              }
              const yawDir =
                direction === 'inwards'
                  ? Math.PI
                  : direction === 'left'
                    ? -Math.PI * 0.45
                    : direction === 'right'
                      ? Math.PI * 0.45
                      : 0;
              const pitchBase =
                direction === 'down'
                  ? 0.28
                  : direction === 'up'
                    ? -Math.PI * 0.44
                    : -0.34;
              beam.mesh.rotation.set(
                pitchBase + Math.sin(t * 2.4 + Math.abs(norm) * 4.2) * 0.28 - audioSweep * 0.22,
                yawDir - norm * 1.05 * spread + waveB * 0.22,
                0,
              );
            }

            const pulseWidth = 0.24 + pulseWidthEnergy * 0.34 * reactivity;
            beam.mesh.scale.set(pulseWidth, pulseWidth, 0.58);
          } else {
            if (direction === 'up' || direction === 'down') {
              const sign = direction === 'up' ? 1 : -1;
              const baseRotX = direction === 'up' ? -Math.PI * 0.42 : Math.PI * 0.42;
              const originY = direction === 'up' ? -7.5 : 7.5;
              if (layout === 'crown') {
                beam.mesh.position.set(0, originY * 0.6, -2);
              } else if (layout === 'tunnel') {
                const rad = 4.5 * spread;
                beam.mesh.position.set(Math.cos(angle) * rad, originY + Math.sin(angle) * 1.8, -4);
              } else if (layout === 'cross') {
                const side = i % 2 === 0 ? -1 : 1;
                beam.mesh.position.set(side * 6.0 * spread, originY + norm * 3.0, -2);
              } else {
                beam.mesh.position.set(norm * 12.0 * spread, originY, -2);
              }
              const splayZ =
                layout === 'cross'
                  ? (i % 2 === 0 ? -1 : 1) * (0.38 * spread + waveB * 0.16)
                  : -sign * norm * 0.65 * spread + waveB * 0.16;
              beam.mesh.rotation.set(
                baseRotX + waveA * 0.22 + sign * audioSweep * 0.25,
                waveB * 0.2,
                splayZ,
              );
            } else if (direction === 'left' || direction === 'right') {
              const sign = direction === 'right' ? 1 : -1;
              const baseRotY = direction === 'right' ? Math.PI * 0.42 : -Math.PI * 0.42;
              const originX = direction === 'right' ? -10.5 : 10.5;
              if (layout === 'crown') {
                beam.mesh.position.set(originX * 0.6, 0, -2);
              } else if (layout === 'tunnel') {
                const rad = 4.5 * spread;
                beam.mesh.position.set(originX + Math.cos(angle) * 1.8, Math.sin(angle) * rad, -4);
              } else if (layout === 'cross') {
                const side = i % 2 === 0 ? -1 : 1;
                beam.mesh.position.set(originX + norm * 3.0, side * 5.0 * spread, -2);
              } else {
                beam.mesh.position.set(originX, norm * 8.5 * spread, -2);
              }
              const splayX =
                layout === 'cross'
                  ? (i % 2 === 0 ? 1 : -1) * (0.35 * spread + waveA * 0.16)
                  : -norm * 0.55 * spread + waveA * 0.18;
              beam.mesh.rotation.set(
                splayX,
                baseRotY + waveB * 0.22 + sign * audioSweep * 0.25,
                0,
              );
            } else {
              // 'outwards' (towards camera / viewer) or 'inwards' (into tunnel depth)
              const inSign = direction === 'inwards' ? -1 : 1;
              const baseYaw = direction === 'inwards' ? Math.PI : 0;
              const zAnchor = direction === 'inwards' ? 8 : -4;

              if (layout === 'crown') {
                beam.mesh.position.set(0, 0, zAnchor);
                const tilt = 0.25 + 0.18 * Math.sin(t * 2.2 + i * 0.5 + rigPhase) + audioSweep * 0.3;
                beam.mesh.rotation.set(
                  inSign * Math.sin(angle + t * 0.8 + rigPhase) * tilt * spread,
                  baseYaw + inSign * Math.cos(angle + t * 0.8 + rigPhase) * tilt * spread,
                  angle,
                );
              } else if (layout === 'tunnel') {
                const rad = 5.4 * spread;
                beam.mesh.position.set(
                  Math.cos(angle) * rad,
                  Math.sin(angle) * rad,
                  direction === 'inwards' ? 8 : -6,
                );
                const converge = direction === 'inwards' ? 0.22 * spread : 0;
                beam.mesh.rotation.set(
                  inSign * (-Math.sin(angle) * (0.18 * Math.sin(t * 2 + i + rigPhase) + converge)),
                  baseYaw +
                    inSign * (Math.cos(angle) * (0.18 * Math.sin(t * 2 + i + rigPhase) - converge)),
                  angle + t * 0.4,
                );
              } else if (layout === 'cross') {
                const side = i % 2 === 0 ? -1 : 1;
                beam.mesh.position.set(side * 6.5 * spread, norm * 5.0, zAnchor);
                beam.mesh.rotation.set(
                  inSign * Math.sin(t * 1.9 + i * 0.4 + rigPhase) * 0.28,
                  baseYaw - inSign * side * (0.32 + Math.cos(t * 1.5 + i * 0.3 + rigPhase) * 0.18),
                  0,
                );
              } else {
                // Club Fan from horizon
                beam.mesh.position.set(norm * 10.0 * spread, -4.2, zAnchor);
                beam.mesh.rotation.set(
                  inSign *
                    (0.22 +
                      Math.sin(t * 2.4 + Math.abs(norm) * 4 + rigPhase) * 0.24 +
                      audioSweep * 0.25),
                  baseYaw +
                    inSign *
                      (-norm * 0.65 * spread + Math.cos(t * 1.6 + i * 0.3 + rigPhase) * 0.14),
                  0,
                );
              }
            }

            const pulseWidth = 0.75 + pulseWidthEnergy * 1.25 * reactivity;
            beam.mesh.scale.set(pulseWidth, pulseWidth, 1);
          }

          _tmpCol.copy(i % 2 === 0 ? _primaryCol : _accentCol);
          beam.mat.color.copy(_tmpCol);
          beam.mat.opacity = Math.min(
            0.95,
            (0.32 + opacityEnergy * reactivity) * intensity,
          );
          beam.mat.depthTest = dt;
          beam.mesh.renderOrder = ro + rIdx * 0.02 + i * 0.001;
        }
      }
    } else {
      laserGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 2. Update 3D Raymarched / Shader Fractal Core
    // -----------------------------------------------------------------------
    if (fractalCore.enabled && (fractalCore.intensity ?? 1) > 0.01) {
      fractalGroup.visible = true;
      const intensity = fractalCore.intensity ?? 1.0;
      const reactivity = fractalCore.reactivity ?? 1.0;
      const style = fractalCore.style ?? 'mandelbulb';
      const count = Math.max(1, Math.min(MAX_NUP_INSTANCES, Math.round(fractalCore.count ?? 1)));
      const activeBands = resolveInstanceBands(count, fractalCore.bands);
      const scale = fractalCore.scale ?? 1.0;
      const morph = fractalCore.morph ?? 1.0;
      const spin = fractalCore.spin ?? 1.0;

      if (!placeOnCityCorridor(fractalGroup, 14.5)) {
        placeInFrontOfCamera(fractalGroup, camera, 13.5, previewDistance);
      }
      fractalGroup.scale.setScalar(1);

      _primaryCol.set(fractalCore.primaryColor ?? palette.tunnelHex);
      _accentCol.set(fractalCore.accentColor ?? palette.accentHex);

      const triggerPulse = Math.max(0, Math.min(1.5, fractalCore.triggerPulse ?? 0));
      if (!reducedMotion && triggerPulse > 0.001) {
        fractalSpinKick += delta * triggerPulse * 4.5;
      }

      const t = (reducedMotion ? 0.2 : elapsed) * spin + fractalSpinKick;
      const styleIdx =
        style === 'julia' ? 1 : style === 'gyroid' ? 2 : style === 'metaballs' ? 3 : 0;
      const spread = fractalCore.spread ?? 1.0;
      const spreadX = (previewDistance !== undefined ? 3.2 : 3.7) * scale * spread;
      const spreadY = (previewDistance !== undefined ? 2.4 : 2.8) * scale * spread;
      const ro = fractalCore.renderOrder ?? 65;
      const dt = fractalCore.depthTest ?? true;

      for (let i = 0; i < MAX_NUP_INSTANCES; i++) {
        if (i >= count) {
          const unused = fractalNodes[i];
          if (unused) unused.holder.visible = false;
          continue;
        }
        let node = fractalNodes[i];
        if (!node) {
          node = createFractalNode(i === 0);
          fractalNodes[i] = node;
        }
        node.holder.visible = true;

        const fractalMetrics = fractalCore.metrics ?? metrics;
        const slotBand = activeBands[i];
        const bandEnergy = getBandEnergy(fractalMetrics, slotBand);
        const slot = computeNupSlotOffset(i, count, spreadX, spreadY);

        node.holder.position.set(slot.x, slot.y, 0);
        node.holder.rotation.set(
          t * (0.55 + i * 0.07),
          t * (0.85 - i * 0.05),
          t * 0.35 + i * 0.4,
        );
        node.holder.scale.setScalar(
          scale * slot.scaleFactor * (1 + bandEnergy * 0.26 * reactivity + triggerPulse * 0.38),
        );

        const driveBass =
          slotBand === 'all' ? fractalMetrics.bassEnergy * reactivity : bandEnergy * reactivity;
        const driveMid =
          slotBand === 'all' ? fractalMetrics.midEnergy * reactivity : bandEnergy * reactivity;
        const driveHigh =
          slotBand === 'all' ? fractalMetrics.highEnergy * reactivity : bandEnergy * reactivity;

        node.mat.uniforms.uTime.value = t * 1.4 + i * 0.9;
        node.mat.uniforms.uBass.value = driveBass + triggerPulse * 0.65;
        node.mat.uniforms.uMid.value = driveMid;
        node.mat.uniforms.uHigh.value = driveHigh + triggerPulse * 0.5;
        node.mat.uniforms.uMorph.value = morph + triggerPulse * 0.7;
        node.mat.uniforms.uPulse.value = triggerPulse;
        node.mat.uniforms.uStyle.value = styleIdx;
        node.mat.uniforms.uOpacity.value = Math.min(1, (0.94 + triggerPulse * 0.06) * intensity);
        node.mat.uniforms.uPrimary.value.copy(_primaryCol);
        node.mat.uniforms.uAccent.value.copy(_accentCol);

        node.wireMat.color.copy(_accentCol);
        node.wireMat.opacity = Math.min(
          0.92,
          (0.18 + driveHigh * 0.38 + triggerPulse * 0.55) * intensity,
        );

        node.mesh.renderOrder = ro + i * 0.01;
        node.wireMesh.renderOrder = ro + 0.05 + i * 0.01;
        node.mat.depthTest = dt;
        node.wireMat.depthTest = dt;
      }
    } else {
      fractalGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 3. Update Curl-Noise Particle Swarm
    // -----------------------------------------------------------------------
    if (particleSwarm.enabled && (particleSwarm.intensity ?? 1) > 0.01) {
      swarmGroup.visible = true;
      const intensity = particleSwarm.intensity ?? 1.0;
      const reactivity = particleSwarm.reactivity ?? 1.0;
      const style = particleSwarm.style ?? 'vortex';
      const density = particleSwarm.density ?? 1.0;
      const speed = particleSwarm.speed ?? 1.0;
      const spread = particleSwarm.spread ?? 1.0;
      const size = particleSwarm.size ?? 1.0;

      const swarmOnDj = Boolean(robotDjGuide?.active);
      if (swarmOnDj && robotDjGuide) {
        swarmGroup.position.copy(robotDjGuide.boothCenterWorld);
        swarmGroup.quaternion.copy(robotDjGuide.stageQuaternion);
        swarmGroup.scale.setScalar(robotDjGuide.stageScale * 0.36);
      } else {
        swarmGroup.scale.setScalar(1);
        if (!placeOnCityCorridor(swarmGroup, 16)) {
          placeInFrontOfCamera(swarmGroup, camera, 15, previewDistance);
        }
      }

      _primaryCol.set(particleSwarm.primaryColor ?? palette.tunnelHex);
      _accentCol.set(particleSwarm.accentColor ?? palette.accentHex);

      const activeCount = Math.max(
        60,
        Math.min(MAX_SWARM_PARTICLES, Math.round(MAX_SWARM_PARTICLES * Math.min(1, density / 1.5))),
      );
      swarmGeo.setDrawRange(0, activeCount);

      const swarmMetrics = particleSwarm.metrics ?? metrics;
      const t = (reducedMotion ? 0.3 : elapsed) * speed;
      const burst = 1 + swarmMetrics.bassEnergy * 0.55 * reactivity;
      const enterProgress = Math.max(0, Math.min(1, particleSwarm.enterProgress ?? 1));
      const exitProgress = Math.max(0, Math.min(1, particleSwarm.exitProgress ?? 0));
      const isEntering = enterProgress < 0.999;
      const isExploding = exitProgress > 0.001;

      let offscreenX = 32;
      let offscreenY = 20;
      if (isEntering || isExploding) {
        if (camera instanceof THREE.PerspectiveCamera) {
          const dist = previewDistance !== undefined ? previewDistance : 16;
          const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * (dist + 6);
          const halfW = halfH * Math.max(1, camera.aspect);
          offscreenX = Math.max(24, halfW * 1.45);
          offscreenY = Math.max(16, halfH * 1.45);
        }
      }

      for (let i = 0; i < activeCount; i++) {
        const i3 = i * 3;
        const i4 = i * 4;
        const seedA = swarmSeeds[i3];
        const seedB = swarmSeeds[i3 + 1];
        const seedC = swarmSeeds[i3 + 2];

        let x = 0;
        let y = 0;
        let z = 0;

        if (style === 'curl') {
          const p = seedA + t * 0.85 * seedC;
          x = (Math.sin(p * 1.7 + seedB * 3) + Math.cos(p * 0.9 - seedB * 2)) * 4.2 * spread * burst;
          y = (Math.cos(p * 1.3 - seedA) + Math.sin(p * 2.1 + seedB)) * 2.9 * spread * burst;
          z = Math.sin(p * 1.5 + seedC * 4) * 3.8 * spread;
        } else if (style === 'fountain') {
          const cycle = (t * 0.75 * seedC + seedA / (Math.PI * 2)) % 1;
          const rad = cycle * 7.2 * spread * burst;
          const ang = seedA * 3 + t * 0.6;
          x = Math.cos(ang) * rad;
          y = (Math.sin(cycle * Math.PI) * 4.2 - cycle * 3.5) * spread;
          z = Math.sin(ang) * rad;
        } else if (style === 'galaxy') {
          const arm = (i % 3) * ((Math.PI * 2) / 3);
          const rad = (0.6 + seedC * 6.4) * spread * burst;
          const ang = arm + seedC * 4.5 - t * (1.4 / (0.4 + seedC));
          x = Math.cos(ang) * rad;
          y = seedB * (1.2 - seedC * 0.8) * spread;
          z = Math.sin(ang) * rad * 0.65;
        } else {
          // Vortex
          const rad = (1.1 + seedC * 4.8) * spread * burst;
          const ang = seedA + t * (1.2 + (1 - seedC) * 1.6);
          x = Math.cos(ang) * rad;
          y = Math.sin(ang) * rad * 0.78;
          z = (seedB * 5.5 + Math.sin(t * 2 + seedA) * 1.2) * spread;
        }

        if (isEntering) {
          const stagger = swarmEntryDirs[i4 + 3] * 0.5;
          const u = Math.max(0, Math.min(1, (enterProgress - stagger) / (1 - stagger)));
          const inv = 1 - u;
          const easeRem = inv * inv * inv;
          const startX = swarmEntryDirs[i4] * offscreenX;
          const startY = swarmEntryDirs[i4 + 1] * offscreenY;
          const startZ = swarmEntryDirs[i4 + 2];
          const swirl = easeRem * (1 - easeRem) * 4.0;
          x = x + (startX - x) * easeRem - swarmEntryDirs[i4 + 1] * swirl;
          y = y + (startY - y) * easeRem + swarmEntryDirs[i4] * swirl;
          z = z + (startZ - z) * easeRem;
        }

        if (isExploding) {
          const exStagger = swarmExplodeDirs[i4 + 3] * 0.5;
          const e = Math.max(0, Math.min(1, (exitProgress - exStagger) / (1 - exStagger)));
          const explodeEase = 0.25 * e + 0.75 * e * e;
          const rLen = Math.hypot(x, y);
          const rx = rLen > 0.01 ? x / rLen : swarmExplodeDirs[i4];
          const ry = rLen > 0.01 ? y / rLen : swarmExplodeDirs[i4 + 1];
          let dx = rx * 0.65 + swarmExplodeDirs[i4] * 0.35;
          let dy = ry * 0.65 + swarmExplodeDirs[i4 + 1] * 0.35;
          const dLen = Math.hypot(dx, dy) || 1;
          dx /= dLen;
          dy /= dLen;
          const blastSpeed = 1.3 + swarmExplodeDirs[i4 + 3] * 3.5;
          x += dx * offscreenX * blastSpeed * explodeEase;
          y += dy * offscreenY * blastSpeed * explodeEase;
          z += swarmExplodeDirs[i4 + 2] * explodeEase;
        }

        swarmPositions[i3] = x;
        swarmPositions[i3 + 1] = y;
        swarmPositions[i3 + 2] = z;

        _tmpCol.copy(_primaryCol).lerp(_accentCol, seedC);
        swarmColors[i3] = _tmpCol.r;
        swarmColors[i3 + 1] = _tmpCol.g;
        swarmColors[i3 + 2] = _tmpCol.b;
      }

      swarmPosAttr.needsUpdate = true;
      swarmColAttr.needsUpdate = true;

      swarmMat.size =
        (0.18 + swarmMetrics.highEnergy * 0.16 * reactivity) * size * (swarmOnDj ? 0.55 : 1);
      swarmMat.opacity = Math.min(1, (0.72 + swarmMetrics.midEnergy * 0.25 * reactivity) * intensity);
      swarmMat.depthTest = swarmOnDj ? true : (particleSwarm.depthTest ?? true);
      swarmPoints.renderOrder = particleSwarm.renderOrder ?? 61;
    } else {
      swarmGroup.visible = false;
    }

    // -----------------------------------------------------------------------
    // 4. Update Audio-Reactive Tesla Lightning Arcs
    // -----------------------------------------------------------------------
    if (teslaArcs.enabled && (teslaArcs.intensity ?? 1) > 0.01) {
      teslaGroup.visible = true;
      const intensity = teslaArcs.intensity ?? 1.0;
      const reactivity = teslaArcs.reactivity ?? 1.0;
      const layout = teslaArcs.layout ?? 'radial';
      const count = Math.max(2, Math.min(MAX_TESLA_ARCS, Math.round(teslaArcs.count ?? 8)));
      const jitter = teslaArcs.jitter ?? 1.0;
      const speed = teslaArcs.speed ?? 1.0;

      const teslaOnDj = Boolean(robotDjGuide?.active);
      let onCity = false;
      if (teslaOnDj && robotDjGuide) {
        teslaGroup.position.copy(robotDjGuide.stagePosition);
        teslaGroup.quaternion.copy(robotDjGuide.stageQuaternion);
        teslaGroup.scale.setScalar(robotDjGuide.stageScale);
        teslaGroup.updateMatrixWorld(true);
        _djLeftSpk.copy(robotDjGuide.leftSpeakerTopWorld);
        teslaGroup.worldToLocal(_djLeftSpk);
        _djRightSpk.copy(robotDjGuide.rightSpeakerTopWorld);
        teslaGroup.worldToLocal(_djRightSpk);
        _djLeftHand.copy(robotDjGuide.leftHandWorld);
        teslaGroup.worldToLocal(_djLeftHand);
        _djRightHand.copy(robotDjGuide.rightHandWorld);
        teslaGroup.worldToLocal(_djRightHand);
        _djHead.copy(robotDjGuide.headWorld);
        teslaGroup.worldToLocal(_djHead);
        _djLeftDeck.copy(robotDjGuide.leftDeckWorld);
        teslaGroup.worldToLocal(_djLeftDeck);
        _djRightDeck.copy(robotDjGuide.rightDeckWorld);
        teslaGroup.worldToLocal(_djRightDeck);
      } else {
        teslaGroup.scale.setScalar(1);
        onCity = placeOnCityCorridor(teslaGroup, 16);
        if (!onCity) {
          placeInFrontOfCamera(teslaGroup, camera, 13.5, previewDistance);
        } else {
          teslaGroup.updateMatrixWorld();
        }
      }
      const spireCount =
        !teslaOnDj && onCity && cityGuide
          ? cityGuide.sampleNearbySpires(18, Math.min(count, _spirePoints.length), _spirePoints)
          : 0;

      _primaryCol.set(teslaArcs.primaryColor ?? palette.tunnelHex);
      _accentCol.set(teslaArcs.accentColor ?? palette.accentHex);

      const activeVerts = count * SEGMENTS_PER_ARC * 2;
      teslaGeo.setDrawRange(0, activeVerts);

      const teslaMetrics = teslaArcs.metrics ?? metrics;
      const t = (reducedMotion ? 0.5 : elapsed) * speed * 14.0;
      const snapAmp =
        (0.35 + (teslaMetrics.highEnergy * 0.85 + teslaMetrics.bassEnergy * 0.55) * reactivity) *
        jitter *
        (teslaOnDj ? 0.24 : 1);

      let ptr = 0;
      for (let a = 0; a < count; a++) {
        const baseAng = (a / count) * Math.PI * 2 + elapsed * 0.35 * speed;
        const nextAng = ((a + 1) / count) * Math.PI * 2 + elapsed * 0.35 * speed;

        let sx = 0, sy = 0, sz = 0;
        let ex = 0, ey = 0, ez = 0;

        if (teslaOnDj) {
          if (layout === 'cage') {
            const r = 2.02;
            sx = Math.cos(baseAng) * r;
            sy = 0.08;
            sz = Math.sin(baseAng) * r;
            ex = Math.cos(nextAng) * (r * 0.72);
            ey = 2.15;
            ez = Math.sin(nextAng) * (r * 0.72);
          } else if (layout === 'storm') {
            const target =
              a % 3 === 0 ? _djHead : a % 3 === 1 ? _djLeftSpk : _djRightSpk;
            sx = target.x + Math.sin(baseAng * 2.1) * 0.9;
            sy = 3.1;
            sz = target.z + Math.cos(baseAng * 1.7) * 0.9;
            ex = target.x;
            ey = target.y;
            ez = target.z;
          } else if (layout === 'beam') {
            const slot = a % 3;
            if (slot === 0) {
              sx = _djLeftSpk.x; sy = _djLeftSpk.y; sz = _djLeftSpk.z;
              ex = _djLeftHand.x; ey = _djLeftHand.y; ez = _djLeftHand.z;
            } else if (slot === 1) {
              sx = _djLeftHand.x; sy = _djLeftHand.y; sz = _djLeftHand.z;
              ex = _djRightHand.x; ey = _djRightHand.y; ez = _djRightHand.z;
            } else {
              sx = _djRightHand.x; sy = _djRightHand.y; sz = _djRightHand.z;
              ex = _djRightSpk.x; ey = _djRightSpk.y; ez = _djRightSpk.z;
            }
          } else {
            // 'radial': Live high-voltage arcs snapping between speakers, robot hands, vinyl decks, and headphones
            const slot = a % 6;
            if (slot === 0) {
              sx = _djLeftSpk.x; sy = _djLeftSpk.y; sz = _djLeftSpk.z;
              ex = _djLeftHand.x; ey = _djLeftHand.y; ez = _djLeftHand.z;
            } else if (slot === 1) {
              sx = _djRightSpk.x; sy = _djRightSpk.y; sz = _djRightSpk.z;
              ex = _djRightHand.x; ey = _djRightHand.y; ez = _djRightHand.z;
            } else if (slot === 2) {
              sx = _djLeftHand.x; sy = _djLeftHand.y; sz = _djLeftHand.z;
              ex = _djLeftDeck.x; ey = _djLeftDeck.y; ez = _djLeftDeck.z;
            } else if (slot === 3) {
              sx = _djRightHand.x; sy = _djRightHand.y; sz = _djRightHand.z;
              ex = _djRightDeck.x; ey = _djRightDeck.y; ez = _djRightDeck.z;
            } else if (slot === 4) {
              sx = _djLeftSpk.x; sy = _djLeftSpk.y; sz = _djLeftSpk.z;
              ex = _djHead.x; ey = _djHead.y + 0.12; ez = _djHead.z;
            } else {
              sx = _djRightSpk.x; sy = _djRightSpk.y; sz = _djRightSpk.z;
              ex = _djHead.x; ey = _djHead.y + 0.12; ez = _djHead.z;
            }
          }
        } else if (spireCount > 0) {
          // Snap lightning arcs directly from the flying core out to passing skyscraper spires
          sx = Math.cos(baseAng) * 0.8;
          sy = Math.sin(baseAng) * 0.8;
          sz = 0;
          _localEnd.copy(_spirePoints[a % spireCount]);
          teslaGroup.worldToLocal(_localEnd);
          ex = _localEnd.x;
          ey = _localEnd.y;
          ez = _localEnd.z;
        } else if (layout === 'cage') {
          const r = 5.4;
          sx = Math.cos(baseAng) * r;
          sy = Math.sin(baseAng) * r;
          sz = -2;
          ex = Math.cos(nextAng) * r;
          ey = Math.sin(nextAng) * r;
          ez = 2;
        } else if (layout === 'storm') {
          sx = Math.cos(baseAng * 1.7) * 6.2;
          sy = 4.2;
          sz = Math.sin(baseAng) * 2.5;
          ex = Math.cos(baseAng * 1.7 + 0.5) * 5.2;
          ey = -4.2;
          ez = -Math.sin(baseAng) * 2.5;
        } else if (layout === 'beam') {
          const side = a % 2 === 0 ? -1 : 1;
          sx = side * 6.2;
          sy = ((a / count) - 0.5) * 4.5;
          sz = 0;
          ex = 0;
          ey = 0;
          ez = 0;
        } else {
          // Radial from core outward
          const r = 5.6;
          sx = 0;
          sy = 0;
          sz = 0;
          ex = Math.cos(baseAng) * r;
          ey = Math.sin(baseAng) * r;
          ez = Math.sin(baseAng * 2) * 1.8;
        }

        let prevX = sx;
        let prevY = sy;
        let prevZ = sz;

        for (let s = 1; s <= SEGMENTS_PER_ARC; s++) {
          const u = s / SEGMENTS_PER_ARC;
          const env = Math.sin(u * Math.PI);
          const nSeed = a * 31.7 + s * 7.3 + Math.floor(t);
          const jx = Math.sin(nSeed * 12.9898) * snapAmp * env;
          const jy = Math.cos(nSeed * 78.233) * snapAmp * env;
          const jz = Math.sin(nSeed * 37.719) * snapAmp * env;

          const curX = THREE.MathUtils.lerp(sx, ex, u) + jx;
          const curY = THREE.MathUtils.lerp(sy, ey, u) + jy;
          const curZ = THREE.MathUtils.lerp(sz, ez, u) + jz;

          const p3 = ptr * 3;
          teslaPositions[p3] = prevX;
          teslaPositions[p3 + 1] = prevY;
          teslaPositions[p3 + 2] = prevZ;
          teslaPositions[p3 + 3] = curX;
          teslaPositions[p3 + 4] = curY;
          teslaPositions[p3 + 5] = curZ;

          _tmpCol.copy(_primaryCol).lerp(_accentCol, u);
          teslaColors[p3] = _tmpCol.r;
          teslaColors[p3 + 1] = _tmpCol.g;
          teslaColors[p3 + 2] = _tmpCol.b;
          teslaColors[p3 + 3] = _tmpCol.r;
          teslaColors[p3 + 4] = _tmpCol.g;
          teslaColors[p3 + 5] = _tmpCol.b;

          prevX = curX;
          prevY = curY;
          prevZ = curZ;
          ptr += 2;
        }
      }

      teslaPosAttr.needsUpdate = true;
      teslaColAttr.needsUpdate = true;
      teslaMat.opacity = Math.min(
        1,
        (0.65 + (teslaMetrics.highEnergy * 0.4 + teslaMetrics.bassEnergy * 0.25) * reactivity) * intensity,
      );
      teslaMat.depthTest = teslaOnDj ? true : (teslaArcs.depthTest ?? true);
      teslaLines.renderOrder = teslaArcs.renderOrder ?? 68;
    } else {
      teslaGroup.visible = false;
    }
  };

  const dispose = () => {
    scene.remove(root);
    beamGeo.dispose();
    for (const rig of laserRigs) {
      if (!rig) continue;
      rig.beams.forEach((b) => b.mat.dispose());
    }
    fractalGeo.dispose();
    fractalNupGeo?.dispose();
    for (const node of fractalNodes) {
      if (!node) continue;
      node.mat.dispose();
      node.wireMat.dispose();
    }
    swarmGeo.dispose();
    swarmMat.dispose();
    teslaGeo.dispose();
    teslaMat.dispose();
  };

  return {
    root,
    layerGroups: {
      laserBeams: laserGroup,
      fractalCore: fractalGroup,
      particleSwarm: swarmGroup,
      teslaArcs: teslaGroup,
    },
    update,
    dispose,
  };
}
