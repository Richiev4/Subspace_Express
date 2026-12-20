import * as THREE from 'three';
import {
  applyBeatSyncMetrics,
  isClipBeatSynced,
  type BeatSyncState,
} from '../audio/beatSyncMetrics';
import {
  resolveRingMorphShapes,
  THEME_PALETTES,
  type AudioMetrics,
  type CustomFractalImage,
  type EffectLayerOverridesMap,
  type PaletteConfig,
  type TunnelColorMode,
  type TunnelRingColorMode,
  type TunnelRingFollowTarget,
  type TunnelRingShape,
  type TunnelTextureStyle,
  type VisualEffectsConfig,
  type VisualState,
} from '../types/visualizer';
import type { CityPathGuide } from './cityFlythroughSystem';
import type { CloudPathGuide } from './cloudFlythroughSystem';
import { BUILTIN_FRACTAL_IMAGES } from './imageWarpSystem';
import type { Plane3dGroundGuide } from './plane3dSystem';
import { createTunnelTextureSet, type TunnelTextureSet } from './proceduralTextures';

import type { TunnelPathMode } from '../types/visualizer';

export type TunnelSegmentKind = 'straight' | 'climb' | 'drop' | 'turn' | 'weave';

export interface TunnelPathConfig {
  mode: TunnelPathMode;
  straightLength: number;
  turnLength: number;
  turnDirection: number;
  turnAmount: number;
}

export interface TunnelPathSegment {
  kind: TunnelSegmentKind;
  startStep: number;
  endStep: number;
  evalLen: number;
  startPos: THREE.Vector3;
  startRight: THREE.Vector3;
  startUp: THREE.Vector3;
  startForward: THREE.Vector3;
  rotAxis: THREE.Vector3;
  totalAngle: number;
  blendIn: number;
  blendOut: number;
  kappaMax: number;
  startKappaR: number;
  startKappaU: number;
  targetKappaR: number;
  targetKappaU: number;
  sampleCount: number;
  samplePos: Float64Array | null;
  sampleForward: Float64Array | null;
  sampleUp: Float64Array | null;
  oscAmpX: number;
  oscFreqX: number;
  oscPhaseX: number;
  oscAmpY: number;
  oscFreqY: number;
  oscPhaseY: number;
}

export interface TunnelPathState {
  rngState: number;
  segments: TunnelPathSegment[];
  lastSegHint: number;
  manualCycleIndex: number;
  forcedTurnDirectionDeg?: number | null;
}

export interface TunnelProfile {
  roundnessIndex: number;
  roundness: number;
  radialSegments: number;
  radius: number;
  ampX: number;
  freqX: number;
  phaseX: number;
  ampY: number;
  freqY: number;
  phaseY: number;
  twistRate: number;
  invertPalette: boolean;
  hueShift: number;
  pathSeed: number;
  pathConfig?: TunnelPathConfig;
  pathState?: TunnelPathState;
}

export interface PortalWaveUniforms {
  uPortalWaveTime: { value: number };
  uPortalWavePhase: { value: number };
  uPortalWaveAmp: { value: number };
}

export interface CandidatePortal {
  group: THREE.Group;
  tubeMesh: THREE.Mesh;
  outerTubeMesh: THREE.Mesh;
  mouthRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  deepRing: THREE.Mesh;
  farRing: THREE.Mesh;
  tubeMat: THREE.MeshBasicMaterial;
  solidTubeMat: THREE.MeshStandardMaterial;
  outerTubeMat: THREE.MeshStandardMaterial;
  mouthMat: THREE.MeshStandardMaterial;
  innerMat: THREE.MeshStandardMaterial;
  deepMat: THREE.MeshStandardMaterial;
  farMat: THREE.MeshStandardMaterial;
  waveUniforms: PortalWaveUniforms;
  spinSpeed: number;
  basePos: THREE.Vector3;
  sphereDir: THREE.Vector3;
  floatPhase: number;
  profile: TunnelProfile;
}

export type TunnelPhase =
  | 'INSIDE_TUNNEL'
  | 'EXITING_TUBE'
  | 'GLIDING_TO_SPACE'
  | 'IN_SPACE'
  | 'APPROACHING_PORTAL';

export interface TunnelFrameResult {
  phase: TunnelPhase;
  fadeOpacity: number;
  ringsActive: boolean;
  dropFlash: number;
  diveProgress: number;
  speedMultiplier: number;
  baseFov: number;
  exitGlideTime: number;
  exitBlur: number;
  isPendingStarfieldEntry: boolean;
  primaryColor: THREE.Color;
  accentColor: THREE.Color;
}

// Roundness levels spanning from crisp hexagon (0.0) through rounded hexagons to perfect circle (1.0)
const ROUNDNESS_LEVELS = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0] as const;
const TUNNEL_RADIAL_SEGMENTS = 48;
const TUNNEL_CURVE_POINTS = 76;
const TUNNEL_STEP_Z = 12;
const TUNNEL_TOTAL_SPAN = TUNNEL_CURVE_POINTS - 1;
const TUNNEL_SEGMENTS = 140;
const TUNNEL_SEG_STEP = TUNNEL_TOTAL_SPAN / TUNNEL_SEGMENTS;
const TUNNEL_BEHIND_SEGMENTS = 10;
const TUNNEL_RING_COUNT = 52;
const TUNNEL_RING_STEP_SPACING = TUNNEL_TOTAL_SPAN / TUNNEL_RING_COUNT;
const DEFAULT_TUNNEL_ROUNDNESS = 0.35;
const DEFAULT_TUNNEL_RADIUS = 6.9;
const PREVIEW_TUBE_WORLD_LENGTH = 42 * 10;
const TUNNEL_UV_SCALE = (TUNNEL_TOTAL_SPAN * TUNNEL_STEP_Z) / PREVIEW_TUBE_WORLD_LENGTH;
const INITIAL_CAMERA_STEP = 0.006 * TUNNEL_TOTAL_SPAN;
const PORTAL_TUBE_LENGTH = 160;
const PORTAL_MOUTH_RADIUS = 8.6;
const PORTAL_BALL_RADIUS = 168;
const PORTAL_COUNT = 10;
const DIRECT_ENTRY_DISTANCE_FAST = 68;
const DIRECT_ENTRY_DISTANCE_SLOW = 96;

// Reusable math helpers allocated once outside the render loop
const _camPos = new THREE.Vector3();
const _lookAtPos = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _binormal = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _worldUp = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpVecD = new THREE.Vector3();
const _sphereDirA = new THREE.Vector3();
const _sphereDirB = new THREE.Vector3();
const _inspectDir = new THREE.Vector3();
const _portalOut = new THREE.Vector3();
const _portalIn = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();
const _invTunnelQuat = new THREE.Quaternion();
const _basisMat = new THREE.Matrix4();
const _followPos = new THREE.Vector3();
const _followFwd = new THREE.Vector3();
const _followRight = new THREE.Vector3();
const _followUp = new THREE.Vector3();

function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function evalCubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): void {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  out
    .set(0, 0, 0)
    .addScaledVector(p0, uuu)
    .addScaledVector(p1, 3 * uu * t)
    .addScaledVector(p2, 3 * u * tt)
    .addScaledVector(p3, ttt);
}

function getHexToCircleScale(angle: number, roundness: number): number {
  if (roundness >= 0.9999) return 1.0;
  const sector = Math.PI / 3;
  const wrapped = ((angle % sector) + sector) % sector;
  const hexRadius = Math.cos(Math.PI / 6) / Math.cos(wrapped - Math.PI / 6);
  return THREE.MathUtils.lerp(hexRadius, 1.0, roundness);
}

function applyCrossSectionRoundness(geometry: THREE.BufferGeometry, roundness: number): void {
  if (roundness >= 0.9999) return;
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const scale = getHexToCircleScale(Math.atan2(y, x), roundness);
    pos.setXY(i, x * scale, y * scale);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function buildPortalTubeGeometry(roundness: number): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(
    PORTAL_MOUTH_RADIUS,
    PORTAL_MOUTH_RADIUS,
    PORTAL_TUBE_LENGTH,
    TUNNEL_RADIAL_SEGMENTS,
    28,
    true,
    Math.PI / 2,
  );
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -PORTAL_TUBE_LENGTH / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const depthT = THREE.MathUtils.clamp(-z / PORTAL_TUBE_LENGTH, 0, 1);
    const taper = Math.pow(0.18, Math.pow(depthT, 0.85));
    const roundScale = getHexToCircleScale(Math.atan2(y, x), roundness);
    pos.setXY(i, x * taper * roundScale, y * taper * roundScale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function evalPortalTailWaveOffset(
  depthT: number,
  waveTime: number,
  wavePhase: number,
  waveAmp: number,
  out: THREE.Vector3,
): void {
  const waveEnv = depthT * depthT;
  const phase = waveTime * 2.2 + wavePhase - depthT * 5.2;
  out.x = Math.sin(phase) * 14.0 * waveEnv * waveAmp;
  out.y = Math.cos(phase * 0.78 + 0.9) * 10.5 * waveEnv * waveAmp;
}

function applyPortalDepthFade(
  material: THREE.Material,
  length: number,
  waveUniforms: PortalWaveUniforms,
  opaqueInterior = false,
): void {
  material.depthWrite = opaqueInterior;
  material.customProgramCacheKey = () =>
    `portal-depth-fade-${length}-${opaqueInterior ? 'opaque' : 'alpha'}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPortalWaveTime = waveUniforms.uPortalWaveTime;
    shader.uniforms.uPortalWavePhase = waveUniforms.uPortalWavePhase;
    shader.uniforms.uPortalWaveAmp = waveUniforms.uPortalWaveAmp;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPortalWaveTime;
        uniform float uPortalWavePhase;
        uniform float uPortalWaveAmp;
        varying float vPortalDepthFade;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float portalDepthT = clamp(-position.z / ${length.toFixed(1)}, 0.0, 1.0);
        float portalWaveEnv = portalDepthT * portalDepthT;
        float portalWavePhase = uPortalWaveTime * 2.2 + uPortalWavePhase - portalDepthT * 5.2;
        transformed.x += sin(portalWavePhase) * 14.0 * portalWaveEnv * uPortalWaveAmp;
        transformed.y += cos(portalWavePhase * 0.78 + 0.9) * 10.5 * portalWaveEnv * uPortalWaveAmp;
        vPortalDepthFade = pow(1.0 - smoothstep(0.06, 1.0, portalDepthT), 1.65);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vPortalDepthFade;`,
      )
      .replace(
        '#include <color_fragment>',
        opaqueInterior
          ? `#include <color_fragment>
        diffuseColor.rgb *= vPortalDepthFade;`
          : `#include <color_fragment>
        diffuseColor.a *= vPortalDepthFade;
        if (vPortalDepthFade <= 0.002) discard;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight *= vPortalDepthFade;
        #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
}

function applyTunnelExitFeather(
  material: THREE.Material,
  uniforms: {
    uExitCutU: { value: number };
    uExitFeather: { value: number };
    uWindowStartU: { value: number };
    uEntryFeather: { value: number };
    uColorMode: { value: number };
    uPrimaryColor: { value: THREE.Color };
    uAccentColor: { value: THREE.Color };
    uColorPhase: { value: number };
    uHueShift: { value: number };
    uEmissiveGain: { value: number };
  },
  isSolid: boolean,
): void {
  material.customProgramCacheKey = () =>
    isSolid ? 'tunnel-exit-feather-v4-solid' : 'tunnel-exit-feather-v4-wire';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uExitCutU = uniforms.uExitCutU;
    shader.uniforms.uExitFeather = uniforms.uExitFeather;
    shader.uniforms.uWindowStartU = uniforms.uWindowStartU;
    shader.uniforms.uEntryFeather = uniforms.uEntryFeather;
    shader.uniforms.uColorMode = uniforms.uColorMode;
    shader.uniforms.uPrimaryColor = uniforms.uPrimaryColor;
    shader.uniforms.uAccentColor = uniforms.uAccentColor;
    shader.uniforms.uColorPhase = uniforms.uColorPhase;
    shader.uniforms.uHueShift = uniforms.uHueShift;
    shader.uniforms.uEmissiveGain = uniforms.uEmissiveGain;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindowStartU;
        varying float vTunnelU;
        varying float vTunnelWorldU;
        varying float vTunnelV;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTunnelU = uv.x - uWindowStartU;
        vTunnelWorldU = uv.x;
        vTunnelV = uv.y;`,
      );

    const gradU = (2.2 * TUNNEL_UV_SCALE).toFixed(4);
    const rainbowU = (1.15 * TUNNEL_UV_SCALE).toFixed(4);

    let frag = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uExitCutU;
        uniform float uExitFeather;
        uniform float uEntryFeather;
        uniform float uColorMode;
        uniform vec3 uPrimaryColor;
        uniform vec3 uAccentColor;
        uniform float uColorPhase;
        uniform float uHueShift;
        uniform float uEmissiveGain;
        varying float vTunnelU;
        varying float vTunnelWorldU;
        varying float vTunnelV;
        vec3 tunnelHueColor(float h) {
          vec3 k = vec3(1.0, 2.0 / 3.0, 1.0 / 3.0);
          vec3 p = abs(fract(vec3(h) + k) * 6.0 - 3.0);
          return clamp(p - 1.0, 0.0, 1.0);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          !isSolid
            ? `if (uColorMode > 0.5 && uColorMode < 1.5) {
          float gradMix = 0.5 + 0.5 * sin((vTunnelWorldU * ${gradU} - uColorPhase) * 6.2831853 + vTunnelV * 3.14159265);
          diffuseColor.rgb = mix(uPrimaryColor, uAccentColor, gradMix);
        } else if (uColorMode >= 1.5) {
          diffuseColor.rgb = tunnelHueColor(fract(vTunnelWorldU * ${rainbowU} - uColorPhase + vTunnelV * 0.25 + uHueShift));
        }`
            : ''
        }
        float tunnelExitFade = 1.0 - smoothstep(max(0.0, uExitCutU - 0.16), uExitCutU, vTunnelU) * uExitFeather;
        float tunnelEntryFade = mix(1.0, smoothstep(0.0, 0.08, vTunnelU), uEntryFeather);
        float tunnelFarFade = 1.0 - smoothstep(0.78, 0.995, vTunnelU);
        float tunnelEdgeFade = tunnelExitFade * tunnelEntryFade * tunnelFarFade;
        diffuseColor.a *= tunnelEdgeFade;
        if (diffuseColor.a <= 0.002) discard;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float tunnelExitLightFade = 1.0 - smoothstep(max(0.0, uExitCutU - 0.16), uExitCutU, vTunnelU) * uExitFeather;
        float tunnelEntryLightFade = mix(1.0, smoothstep(0.0, 0.08, vTunnelU), uEntryFeather);
        float tunnelFarLightFade = 1.0 - smoothstep(0.78, 0.995, vTunnelU);
        outgoingLight *= tunnelExitLightFade * tunnelEntryLightFade * tunnelFarLightFade;
        #include <opaque_fragment>`,
      );

    if (isSolid) {
      frag = frag.replace(
        '#include <emissivemap_fragment>',
        `if (uColorMode > 0.5 && uColorMode < 1.5) {
          float gradMix = 0.5 + 0.5 * sin((vTunnelWorldU * ${gradU} - uColorPhase) * 6.2831853 + vTunnelV * 3.14159265);
          totalEmissiveRadiance = mix(uPrimaryColor, uAccentColor, gradMix) * uEmissiveGain;
        } else if (uColorMode >= 1.5) {
          vec3 rainbowCol = tunnelHueColor(fract(vTunnelWorldU * ${rainbowU} - uColorPhase + vTunnelV * 0.25 + uHueShift));
          totalEmissiveRadiance = rainbowCol * uEmissiveGain;
        }
        #include <emissivemap_fragment>`,
      );
    }

    shader.fragmentShader = frag;
  };
  material.needsUpdate = true;
}

const DEFAULT_PATH_CONFIG: TunnelPathConfig = {
  mode: 'auto',
  straightLength: 28,
  turnLength: 36,
  turnDirection: 0,
  turnAmount: 1.0,
};

const _pathRotQuat = new THREE.Quaternion();
const _pathRotAxis = new THREE.Vector3();
const _pathSampleFwd = new THREE.Vector3();
const _pathSampleRight = new THREE.Vector3();
const _pathSampleUp = new THREE.Vector3();
const _pathTmpFrameR = new THREE.Vector3();
const _pathTmpFrameU = new THREE.Vector3();
const _pathTmpFrameF = new THREE.Vector3();

function evalSegmentLocalKappa(
  seg: TunnelPathSegment,
  step: number,
): { kR: number; kU: number } {
  const hasStart =
    Math.abs(seg.startKappaR) > 1e-6 || Math.abs(seg.startKappaU) > 1e-6;
  if (seg.kappaMax === 0 && !hasStart) {
    return { kR: 0, kU: 0 };
  }
  const u = Math.max(0, Math.min(seg.evalLen, step - seg.startStep));
  const midStart = seg.blendIn;
  const midEnd = Math.max(midStart, seg.evalLen - seg.blendOut);

  if (seg.blendIn > 0 && u <= midStart) {
    const s = u / seg.blendIn;
    if (hasStart) {
      const alpha = s * (2 - s);
      return {
        kR: seg.startKappaR + (seg.targetKappaR - seg.startKappaR) * alpha,
        kU: seg.startKappaU + (seg.targetKappaU - seg.startKappaU) * alpha,
      };
    }
    const alpha = smootherstep(s);
    return {
      kR: seg.targetKappaR * alpha,
      kU: seg.targetKappaU * alpha,
    };
  }
  if (u <= midEnd) {
    return { kR: seg.targetKappaR, kU: seg.targetKappaU };
  }
  if (seg.blendOut > 0) {
    const w = (u - midEnd) / seg.blendOut;
    const fade = 1 - smootherstep(w);
    return {
      kR: seg.targetKappaR * fade,
      kU: seg.targetKappaU * fade,
    };
  }
  return { kR: seg.targetKappaR, kU: seg.targetKappaU };
}

function nextProfileRandom(state: TunnelPathState): number {
  let t = (state.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function buildCurvedSegmentSamples(seg: TunnelPathSegment): void {
  const hasStart =
    Math.abs(seg.startKappaR) > 1e-6 || Math.abs(seg.startKappaU) > 1e-6;
  if (seg.kappaMax === 0 && !hasStart) {
    seg.sampleCount = 0;
    seg.samplePos = null;
    seg.sampleForward = null;
    seg.sampleUp = null;
    return;
  }

  const N = 24;
  const subPerSample = 2;
  const totalSteps = N * subPerSample;
  const du = seg.evalLen / totalSteps;
  seg.sampleCount = N;

  const posArr = new Float64Array((N + 1) * 3);
  const fwdArr = new Float64Array((N + 1) * 3);
  const upArr = new Float64Array((N + 1) * 3);

  let px = seg.startPos.x;
  let py = seg.startPos.y;
  let pz = seg.startPos.z;
  _pathSampleRight.copy(seg.startRight).normalize();
  _pathSampleUp.copy(seg.startUp).normalize();
  _pathSampleFwd.copy(seg.startForward).normalize();

  posArr[0] = px;
  posArr[1] = py;
  posArr[2] = pz;
  fwdArr[0] = _pathSampleFwd.x;
  fwdArr[1] = _pathSampleFwd.y;
  fwdArr[2] = _pathSampleFwd.z;
  upArr[0] = _pathSampleUp.x;
  upArr[1] = _pathSampleUp.y;
  upArr[2] = _pathSampleUp.z;

  for (let m = 0; m < totalSteps; m++) {
    const uMid = (m + 0.5) * du;
    const { kR, kU } = evalSegmentLocalKappa(seg, seg.startStep + uMid);

    _pathRotAxis
      .set(0, 0, 0)
      .addScaledVector(_pathSampleRight, kR)
      .addScaledVector(_pathSampleUp, kU);
    const omegaMag = _pathRotAxis.length();
    const dAngle = omegaMag * du;

    if (dAngle > 1e-9) {
      _pathRotAxis.multiplyScalar(1 / omegaMag);
      _pathRotQuat.setFromAxisAngle(_pathRotAxis, dAngle * 0.5);
      _tmpVecD.copy(_pathSampleFwd).applyQuaternion(_pathRotQuat);
      px += _tmpVecD.x * du * TUNNEL_STEP_Z;
      py += _tmpVecD.y * du * TUNNEL_STEP_Z;
      pz += _tmpVecD.z * du * TUNNEL_STEP_Z;

      _pathRotQuat.setFromAxisAngle(_pathRotAxis, dAngle);
      _pathSampleFwd.applyQuaternion(_pathRotQuat).normalize();
      _pathSampleUp.applyQuaternion(_pathRotQuat);
      _pathSampleRight.crossVectors(_pathSampleFwd, _pathSampleUp).normalize();
      _pathSampleUp.crossVectors(_pathSampleRight, _pathSampleFwd).normalize();
    } else {
      px += _pathSampleFwd.x * du * TUNNEL_STEP_Z;
      py += _pathSampleFwd.y * du * TUNNEL_STEP_Z;
      pz += _pathSampleFwd.z * du * TUNNEL_STEP_Z;
    }

    if ((m + 1) % subPerSample === 0) {
      const k = (m + 1) / subPerSample;
      const pIdx = k * 3;
      posArr[pIdx] = px;
      posArr[pIdx + 1] = py;
      posArr[pIdx + 2] = pz;
      fwdArr[pIdx] = _pathSampleFwd.x;
      fwdArr[pIdx + 1] = _pathSampleFwd.y;
      fwdArr[pIdx + 2] = _pathSampleFwd.z;
      upArr[pIdx] = _pathSampleUp.x;
      upArr[pIdx + 1] = _pathSampleUp.y;
      upArr[pIdx + 2] = _pathSampleUp.z;
    }
  }

  seg.samplePos = posArr;
  seg.sampleForward = fwdArr;
  seg.sampleUp = upArr;
}

function evalSegmentLocalPosAndFrame(
  seg: TunnelPathSegment,
  step: number,
  outPos: THREE.Vector3,
  outRight?: THREE.Vector3,
  outUp?: THREE.Vector3,
  outForward?: THREE.Vector3,
): void {
  const u = Math.max(0, Math.min(seg.evalLen, step - seg.startStep));

  if (seg.sampleCount === 0 || !seg.samplePos || !seg.sampleForward || !seg.sampleUp) {
    outPos.copy(seg.startPos).addScaledVector(seg.startForward, u * TUNNEL_STEP_Z);
    if (outRight) outRight.copy(seg.startRight);
    if (outUp) outUp.copy(seg.startUp);
    if (outForward) outForward.copy(seg.startForward);
  } else {
    const N = seg.sampleCount;
    const fIdx = (u / seg.evalLen) * N;
    const k = Math.min(N - 1, Math.max(0, Math.floor(fIdx)));
    const t = Math.max(0, Math.min(1, fIdx - k));
    const duWorld = (seg.evalLen / N) * TUNNEL_STEP_Z;

    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    const i0 = k * 3;
    const i1 = (k + 1) * 3;
    const posArr = seg.samplePos;
    const fwdArr = seg.sampleForward;
    const upArr = seg.sampleUp;

    outPos.set(
      h00 * posArr[i0] + h10 * fwdArr[i0] * duWorld + h01 * posArr[i1] + h11 * fwdArr[i1] * duWorld,
      h00 * posArr[i0 + 1] +
        h10 * fwdArr[i0 + 1] * duWorld +
        h01 * posArr[i1 + 1] +
        h11 * fwdArr[i1 + 1] * duWorld,
      h00 * posArr[i0 + 2] +
        h10 * fwdArr[i0 + 2] * duWorld +
        h01 * posArr[i1 + 2] +
        h11 * fwdArr[i1 + 2] * duWorld,
    );

    if (outRight || outUp || outForward) {
      const omt = 1 - t;
      _pathTmpFrameF
        .set(
          fwdArr[i0] * omt + fwdArr[i1] * t,
          fwdArr[i0 + 1] * omt + fwdArr[i1 + 1] * t,
          fwdArr[i0 + 2] * omt + fwdArr[i1 + 2] * t,
        )
        .normalize();
      _pathTmpFrameU
        .set(
          upArr[i0] * omt + upArr[i1] * t,
          upArr[i0 + 1] * omt + upArr[i1 + 1] * t,
          upArr[i0 + 2] * omt + upArr[i1 + 2] * t,
        )
        .normalize();
      _pathTmpFrameR.crossVectors(_pathTmpFrameF, _pathTmpFrameU).normalize();
      _pathTmpFrameU.crossVectors(_pathTmpFrameR, _pathTmpFrameF).normalize();

      if (outForward) outForward.copy(_pathTmpFrameF);
      if (outRight) outRight.copy(_pathTmpFrameR);
      if (outUp) outUp.copy(_pathTmpFrameU);
    }
  }

  if (seg.oscAmpX !== 0 || seg.oscAmpY !== 0) {
    const sNorm = seg.evalLen > 0 ? u / seg.evalLen : 0;
    const sSin = Math.sin(Math.PI * sNorm);
    const env = sSin * sSin * sSin;
    const offX = seg.oscAmpX * env * Math.sin(u * seg.oscFreqX + seg.oscPhaseX);
    const offY = seg.oscAmpY * env * Math.cos(u * seg.oscFreqY + seg.oscPhaseY);
    outPos.addScaledVector(seg.startRight, offX).addScaledVector(seg.startUp, offY);
  }
}

function createNextPathSegment(
  profile: TunnelProfile,
  state: TunnelPathState,
): TunnelPathSegment {
  const cfg = profile.pathConfig ?? DEFAULT_PATH_CONFIG;
  const prev = state.segments[state.segments.length - 1];

  const startStep = prev ? prev.endStep : 0;
  const startPos = new THREE.Vector3(0, 0, 0);
  const startRight = new THREE.Vector3(1, 0, 0);
  const startUp = new THREE.Vector3(0, 1, 0);
  const startForward = new THREE.Vector3(0, 0, -1);

  let startKappaR = 0;
  let startKappaU = 0;
  let wasCutMidTurn = false;

  if (prev) {
    evalSegmentLocalPosAndFrame(
      prev,
      prev.endStep,
      startPos,
      startRight,
      startUp,
      startForward,
    );
    const prevKappa = evalSegmentLocalKappa(prev, prev.endStep);
    startKappaR = prevKappa.kR;
    startKappaU = prevKappa.kU;
    wasCutMidTurn =
      prev.kind === 'turn' && prev.endStep < prev.startStep + prev.evalLen - 0.05;
  } else {
    const firstLen =
      cfg.mode === 'manual'
        ? Math.max(8, Math.min(24, cfg.straightLength > 0 ? cfg.straightLength * 0.6 : 12))
        : 16 + nextProfileRandom(state) * 10;
    const seg: TunnelPathSegment = {
      kind: 'straight',
      startStep: 0,
      endStep: firstLen,
      evalLen: firstLen,
      startPos,
      startRight,
      startUp,
      startForward,
      rotAxis: new THREE.Vector3(1, 0, 0),
      totalAngle: 0,
      blendIn: 0,
      blendOut: 0,
      kappaMax: 0,
      startKappaR: 0,
      startKappaU: 0,
      targetKappaR: 0,
      targetKappaU: 0,
      sampleCount: 0,
      samplePos: null,
      sampleForward: null,
      sampleUp: null,
      oscAmpX: 0,
      oscFreqX: 0,
      oscPhaseX: 0,
      oscAmpY: 0,
      oscFreqY: 0,
      oscPhaseY: 0,
    };
    return seg;
  }

  let kind: TunnelSegmentKind = 'straight';
  let segLen = 36;
  const rotAxis = new THREE.Vector3(1, 0, 0);
  let totalAngle = 0;
  let blendIn = 0;
  let blendOut = 0;
  let oscAmpX = 0;
  let oscFreqX = 0;
  let oscPhaseX = 0;
  let oscAmpY = 0;
  let oscFreqY = 0;
  let oscPhaseY = 0;

  const hasStartKappa =
    Math.abs(startKappaR) > 1e-6 || Math.abs(startKappaU) > 1e-6;

  if (state.forcedTurnDirectionDeg !== undefined && state.forcedTurnDirectionDeg !== null) {
    const forcedDeg = state.forcedTurnDirectionDeg;
    state.forcedTurnDirectionDeg = null;
    const turnRad = (forcedDeg * Math.PI) / 180;
    kind = 'turn';
    segLen = 30;
    const dirX = Math.sin(turnRad);
    const dirY = Math.cos(turnRad);
    rotAxis
      .set(0, 0, 0)
      .addScaledVector(startRight, dirY)
      .addScaledVector(startUp, -dirX)
      .normalize();
    blendIn = hasStartKappa ? 2.5 : 5.0;
    blendOut = 9.0;
    totalAngle = 1.08;
  } else if (cfg.mode === 'manual') {
    const straightLen = Math.max(0, cfg.straightLength);
    const turnLen = Math.max(6, cfg.turnLength);
    const turnRad = (cfg.turnDirection * Math.PI) / 180;
    const turnAmount = THREE.MathUtils.clamp(cfg.turnAmount, 0.15, 4.0);

    const wantStraight =
      !wasCutMidTurn &&
      straightLen >= 1 &&
      prev.kind !== 'straight' &&
      state.manualCycleIndex % 2 === 1;
    state.manualCycleIndex = wantStraight ? 2 : 1;

    if (wantStraight) {
      kind = 'straight';
      segLen = straightLen;
      totalAngle = 0;
      if (hasStartKappa) {
        blendIn = Math.min(4.0, segLen * 0.4);
      }
    } else {
      kind = 'turn';
      segLen = wasCutMidTurn
        ? Math.max(8, Math.min(turnLen, prev.startStep + prev.evalLen - startStep))
        : turnLen;
      const dirX = Math.sin(turnRad);
      const dirY = Math.cos(turnRad);
      rotAxis
        .set(0, 0, 0)
        .addScaledVector(startRight, dirY)
        .addScaledVector(startUp, -dirX)
        .normalize();

      if (hasStartKappa) {
        blendIn = Math.min(3.0, segLen * 0.35);
      } else if (straightLen < 1) {
        blendIn = Math.min(12, segLen * 0.4);
      } else {
        blendIn = Math.min(14, segLen * 0.42);
      }
      blendOut = straightLen < 1 ? 0 : Math.min(14, segLen * 0.42);
      const effLenEstimate = Math.max(0.001, segLen - 0.5 * blendIn - 0.5 * blendOut);
      totalAngle = Math.min(Math.PI * 1.5, segLen * 0.022 * turnAmount, effLenEstimate * 0.45);
    }
  } else {
    // Auto mode: varied straightaways, climbs, drop-offs, sweeping corners, and occasional weaves
    const pitch = Math.asin(THREE.MathUtils.clamp(startForward.y, -1, 1));
    const r = nextProfileRandom(state);

    if (prev.kind === 'straight') {
      if (pitch > 0.42) {
        kind = r < 0.55 ? 'drop' : r < 0.85 ? 'turn' : 'weave';
      } else if (pitch < -0.42) {
        kind = r < 0.55 ? 'climb' : r < 0.85 ? 'turn' : 'weave';
      } else if (r < 0.32) {
        kind = 'climb';
      } else if (r < 0.64) {
        kind = 'drop';
      } else if (r < 0.88) {
        kind = 'turn';
      } else {
        kind = 'weave';
      }
    } else {
      if (r < 0.34) {
        kind = 'straight';
      } else if (r < 0.55) {
        kind = pitch > 0.25 ? 'drop' : 'climb';
      } else if (r < 0.75) {
        kind = pitch < -0.25 ? 'climb' : 'drop';
      } else if (r < 0.91) {
        kind = 'turn';
      } else {
        kind = prev.kind === 'weave' ? 'straight' : 'weave';
      }
    }

    if (kind === 'straight') {
      segLen = 30 + nextProfileRandom(state) * 24;
      totalAngle = 0;
      if (hasStartKappa) {
        blendIn = Math.min(5.0, segLen * 0.3);
      }
    } else if (kind === 'climb') {
      segLen = 36 + nextProfileRandom(state) * 24;
      rotAxis.copy(startRight).normalize();
      const maxUp = Math.max(0.22, 0.72 - pitch);
      totalAngle = Math.min(maxUp, 0.34 + nextProfileRandom(state) * 0.32);
      blendIn = Math.min(14, segLen * 0.4);
      blendOut = Math.min(14, segLen * 0.4);
    } else if (kind === 'drop') {
      segLen = 36 + nextProfileRandom(state) * 24;
      rotAxis.copy(startRight).negate().normalize();
      const maxDown = Math.max(0.22, 0.72 + pitch);
      totalAngle = Math.min(maxDown, 0.34 + nextProfileRandom(state) * 0.32);
      blendIn = Math.min(14, segLen * 0.4);
      blendOut = Math.min(14, segLen * 0.4);
    } else if (kind === 'turn') {
      segLen = 36 + nextProfileRandom(state) * 24;
      const sign = nextProfileRandom(state) < 0.5 ? 1 : -1;
      rotAxis.copy(startUp).multiplyScalar(sign).normalize();
      totalAngle = 0.48 + nextProfileRandom(state) * 0.52;
      blendIn = Math.min(14, segLen * 0.4);
      blendOut = Math.min(14, segLen * 0.4);
    } else {
      segLen = 40 + nextProfileRandom(state) * 20;
      totalAngle = 0;
      if (hasStartKappa) {
        blendIn = Math.min(5.0, segLen * 0.3);
      }
      oscAmpX = Math.min(12, Math.max(5.5, profile.ampX * 0.65));
      oscFreqX = profile.freqX * 1.45;
      oscPhaseX = nextProfileRandom(state) * Math.PI * 2;
      oscAmpY = Math.min(9.5, Math.max(4.5, profile.ampY * 0.6));
      oscFreqY = profile.freqY * 1.45;
      oscPhaseY = nextProfileRandom(state) * Math.PI * 2;
    }
  }

  const effLen = Math.max(0.001, segLen - 0.5 * blendIn - 0.5 * blendOut);
  const kappaMax = totalAngle / effLen;
  const targetKappaR = kappaMax * rotAxis.dot(startRight);
  const targetKappaU = kappaMax * rotAxis.dot(startUp);

  const seg: TunnelPathSegment = {
    kind,
    startStep,
    endStep: startStep + segLen,
    evalLen: segLen,
    startPos,
    startRight,
    startUp,
    startForward,
    rotAxis,
    totalAngle,
    blendIn,
    blendOut,
    kappaMax,
    startKappaR,
    startKappaU,
    targetKappaR,
    targetKappaU,
    sampleCount: 0,
    samplePos: null,
    sampleForward: null,
    sampleUp: null,
    oscAmpX,
    oscFreqX,
    oscPhaseX,
    oscAmpY,
    oscFreqY,
    oscPhaseY,
  };
  buildCurvedSegmentSamples(seg);
  return seg;
}

function createPrevPathSegment(
  profile: TunnelProfile,
  state: TunnelPathState,
): TunnelPathSegment {
  const next = state.segments[0];
  const segLen = 36;
  const endStep = next.startStep;
  const startStep = endStep - segLen;
  const startRight = next.startRight.clone();
  const startUp = next.startUp.clone();
  const startForward = next.startForward.clone();
  const startPos = next.startPos.clone().addScaledVector(startForward, -segLen * TUNNEL_STEP_Z);

  return {
    kind: 'straight',
    startStep,
    endStep,
    evalLen: segLen,
    startPos,
    startRight,
    startUp,
    startForward,
    rotAxis: new THREE.Vector3(1, 0, 0),
    totalAngle: 0,
    blendIn: 0,
    blendOut: 0,
    kappaMax: 0,
    startKappaR: 0,
    startKappaU: 0,
    targetKappaR: 0,
    targetKappaU: 0,
    sampleCount: 0,
    samplePos: null,
    sampleForward: null,
    sampleUp: null,
    oscAmpX: 0,
    oscFreqX: 0,
    oscPhaseX: 0,
    oscAmpY: 0,
    oscFreqY: 0,
    oscPhaseY: 0,
  };
}

function ensureTunnelPathSegments(profile: TunnelProfile, step: number): TunnelPathState {
  if (!profile.pathState) {
    profile.pathState = {
      rngState: (profile.pathSeed | 0) || 133742,
      segments: [],
      lastSegHint: 0,
      manualCycleIndex: 0,
    };
  }
  const state = profile.pathState;
  const segs = state.segments;
  while (segs.length === 0 || segs[segs.length - 1].endStep < step) {
    segs.push(createNextPathSegment(profile, state));
  }
  while (segs[0].startStep > step) {
    segs.unshift(createPrevPathSegment(profile, state));
    state.lastSegHint++;
  }
  return state;
}

function findSegmentForStep(state: TunnelPathState, step: number): TunnelPathSegment {
  const segs = state.segments;
  let idx = Math.min(state.lastSegHint, segs.length - 1);
  if (idx >= 0 && step >= segs[idx].startStep) {
    while (idx + 1 < segs.length && step > segs[idx].endStep) {
      idx++;
    }
    state.lastSegHint = idx;
    return segs[idx];
  }

  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (segs[mid].endStep < step) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  state.lastSegHint = lo;
  return segs[lo];
}

function prunePathSegmentsBefore(profile: TunnelProfile, minStep: number): void {
  const state = profile.pathState;
  if (!state || state.segments.length <= 4) return;
  const segs = state.segments;
  let removeCount = 0;
  while (removeCount < segs.length - 4 && segs[removeCount].endStep < minStep) {
    removeCount++;
  }
  if (removeCount > 0) {
    segs.splice(0, removeCount);
    state.lastSegHint = Math.max(0, state.lastSegHint - removeCount);
  }
}

function prunePathSegmentsAfter(profile: TunnelProfile, maxStep: number): void {
  const state = profile.pathState;
  if (!state || state.segments.length <= 4) return;
  const segs = state.segments;
  while (segs.length > 4 && segs[segs.length - 1].startStep > maxStep) {
    segs.pop();
  }
  state.lastSegHint = Math.min(state.lastSegHint, segs.length - 1);
}

function reseedAheadPathSegments(
  profile: TunnelProfile,
  splitStep: number,
  modeChanged = false,
  forceImmediateCut = false,
): void {
  const cfg = profile.pathConfig ?? DEFAULT_PATH_CONFIG;
  const state = ensureTunnelPathSegments(profile, splitStep);
  const segs = state.segments;
  let cutIdx = -1;
  for (let i = 0; i < segs.length; i++) {
    if (segs[i].endStep >= splitStep) {
      cutIdx = i;
      break;
    }
  }
  if (cutIdx < 0) return;

  const activeSeg = segs[cutIdx];
  if (
    !modeChanged &&
    !forceImmediateCut &&
    cfg.mode === 'manual' &&
    activeSeg.kind === 'straight' &&
    cfg.straightLength >= 1
  ) {
    // Let the active straightaway finish smoothly (clamped to new straightLength)
    activeSeg.endStep = Math.max(
      splitStep,
      Math.min(activeSeg.startStep + activeSeg.evalLen, activeSeg.startStep + cfg.straightLength),
    );
    segs.length = cutIdx + 1;
    state.manualCycleIndex = 2;
  } else if (splitStep > activeSeg.startStep + 0.01) {
    activeSeg.endStep = splitStep;
    segs.length = cutIdx + 1;
  } else if (cutIdx > 0) {
    segs.length = cutIdx;
  }
  state.lastSegHint = Math.max(0, segs.length - 1);
  if (modeChanged) {
    state.manualCycleIndex = 0;
  }
}

function evalTunnelPoint(profile: TunnelProfile, step: number, out: THREE.Vector3): void {
  const state = ensureTunnelPathSegments(profile, step);
  const seg = findSegmentForStep(state, step);
  evalSegmentLocalPosAndFrame(seg, step, out);
}

function evalTunnelFrame(
  profile: TunnelProfile,
  step: number,
  outRight: THREE.Vector3,
  outUp: THREE.Vector3,
  outForward: THREE.Vector3,
): void {
  const state = ensureTunnelPathSegments(profile, step);
  const seg = findSegmentForStep(state, step);
  if (seg.oscAmpX === 0 && seg.oscAmpY === 0) {
    evalSegmentLocalPosAndFrame(seg, step, _tmpVecA, outRight, outUp, outForward);
    return;
  }

  const eps = 0.005;
  const s0 = step - eps;
  const s1 = step + eps;
  evalTunnelPoint(profile, s0, _tmpVecA);
  evalTunnelPoint(profile, s1, _tmpVecB);
  outForward.copy(_tmpVecB).sub(_tmpVecA).normalize();
  evalSegmentLocalPosAndFrame(seg, step, _tmpVecA, _pathTmpFrameR, _pathTmpFrameU, _pathTmpFrameF);
  outRight.crossVectors(outForward, _pathTmpFrameU);
  if (outRight.lengthSq() < 1e-6) {
    outRight.copy(_pathTmpFrameR);
  }
  outRight.normalize();
  outUp.crossVectors(outRight, outForward).normalize();
}

interface StreamingTunnelBuffer {
  geometry: THREE.BufferGeometry;
  writeAll: (
    profile: TunnelProfile,
    headSeg: number,
    wallRotationAngle?: number,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate?: number,
  ) => void;
  advanceTo: (
    profile: TunnelProfile,
    prevHeadSeg: number,
    nextHeadSeg: number,
    wallRotationAngle?: number,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate?: number,
  ) => void;
  retreatTo: (
    profile: TunnelProfile,
    prevHeadSeg: number,
    nextHeadSeg: number,
    wallRotationAngle?: number,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate?: number,
  ) => void;
  applyWallRotation: (
    profile: TunnelProfile,
    wallRotationAngle: number,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate?: number,
  ) => void;
}

function createStreamingTunnelBuffer(): StreamingTunnelBuffer {
  const ringCount = TUNNEL_SEGMENTS + 1;
  const ringStride = TUNNEL_RADIAL_SEGMENTS + 1;
  const vertexCount = ringCount * ringStride;

  const posArray = new Float32Array(vertexCount * 3);
  const normArray = new Float32Array(vertexCount * 3);
  const uvArray = new Float32Array(vertexCount * 2);

  // Cached per-ring centerline, orthonormal frame & world step for fast zero-GC wall rotation/twist
  const ringCenters = new Float32Array(ringCount * 3);
  const ringRights = new Float32Array(ringCount * 3);
  const ringUps = new Float32Array(ringCount * 3);
  const ringForwards = new Float32Array(ringCount * 3);
  const ringSteps = new Float32Array(ringCount);

  // Cached unit cross-section tables per roundness value
  let cachedRoundness = -1;
  const unitX = new Float32Array(ringStride);
  const unitY = new Float32Array(ringStride);
  const dThetaXTable = new Float32Array(ringStride);
  const dThetaYTable = new Float32Array(ringStride);

  const ensureCrossSectionTable = (roundness: number) => {
    if (cachedRoundness === roundness) return;
    cachedRoundness = roundness;
    const thetaEps = 0.005;
    for (let j = 0; j <= TUNNEL_RADIAL_SEGMENTS; j++) {
      const vFrac = j / TUNNEL_RADIAL_SEGMENTS;
      const theta = vFrac * Math.PI * 2;
      const scale = getHexToCircleScale(theta, roundness);
      unitX[j] = Math.cos(theta) * scale;
      unitY[j] = Math.sin(theta) * scale;

      const thetaP = theta + thetaEps;
      const thetaM = theta - thetaEps;
      const rP = getHexToCircleScale(thetaP, roundness);
      const rM = getHexToCircleScale(thetaM, roundness);
      dThetaXTable[j] = rP * Math.cos(thetaP) - rM * Math.cos(thetaM);
      dThetaYTable[j] = rP * Math.sin(thetaP) - rM * Math.sin(thetaM);
    }
  };

  const posAttr = new THREE.BufferAttribute(posArray, 3);
  const normAttr = new THREE.BufferAttribute(normArray, 3);
  const uvAttr = new THREE.BufferAttribute(uvArray, 2);

  const indexCount = TUNNEL_SEGMENTS * TUNNEL_RADIAL_SEGMENTS * 6;
  const indices = new Uint16Array(indexCount);
  let ptr = 0;
  for (let i = 0; i < TUNNEL_SEGMENTS; i++) {
    for (let j = 0; j < TUNNEL_RADIAL_SEGMENTS; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', normAttr);
  geometry.setAttribute('uv', uvAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const ringCenter = new THREE.Vector3();
  const ringRight = new THREE.Vector3();
  const ringUp = new THREE.Vector3();
  const ringForward = new THREE.Vector3();

  const writeRingGeometry = (
    localIdx: number,
    profile: TunnelProfile,
    wallRotationAngle: number,
    twistRate: number,
    overrideRadius?: number,
  ) => {
    const base3 = localIdx * 3;
    const cx = ringCenters[base3];
    const cy = ringCenters[base3 + 1];
    const cz = ringCenters[base3 + 2];

    const rx0 = ringRights[base3];
    const ry0 = ringRights[base3 + 1];
    const rz0 = ringRights[base3 + 2];

    const ux0 = ringUps[base3];
    const uy0 = ringUps[base3 + 1];
    const uz0 = ringUps[base3 + 2];

    const fx = ringForwards[base3];
    const fy = ringForwards[base3 + 1];
    const fz = ringForwards[base3 + 2];

    const angle = wallRotationAngle + ringSteps[localIdx] * twistRate * 0.14;
    const cosR = Math.cos(angle);
    const sinR = Math.sin(angle);

    const rRx = rx0 * cosR + ux0 * sinR;
    const rRy = ry0 * cosR + uy0 * sinR;
    const rRz = rz0 * cosR + uz0 * sinR;

    const rUx = ux0 * cosR - rx0 * sinR;
    const rUy = uy0 * cosR - ry0 * sinR;
    const rUz = uz0 * cosR - rz0 * sinR;

    const baseVert = localIdx * ringStride;
    const radius = overrideRadius ?? profile.radius;

    for (let j = 0; j <= TUNNEL_RADIAL_SEGMENTS; j++) {
      const radialX = unitX[j] * radius;
      const radialY = unitY[j] * radius;

      const vertIdx = baseVert + j;
      const pOff = vertIdx * 3;
      posArray[pOff] = cx + rRx * radialX + rUx * radialY;
      posArray[pOff + 1] = cy + rRy * radialX + rUy * radialY;
      posArray[pOff + 2] = cz + rRz * radialX + rUz * radialY;

      const dtx = dThetaXTable[j];
      const dty = dThetaYTable[j];
      const tx = rRx * dtx + rUx * dty;
      const ty = rRy * dtx + rUy * dty;
      const tz = rRz * dtx + rUz * dty;

      const nx = fy * tz - fz * ty;
      const ny = fz * tx - fx * tz;
      const nz = fx * ty - fy * tx;
      const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);
      normArray[pOff] = nx * invLen;
      normArray[pOff + 1] = ny * invLen;
      normArray[pOff + 2] = nz * invLen;
    }
  };

  const writeRing = (
    localIdx: number,
    globalSegIdx: number,
    profile: TunnelProfile,
    wallRotationAngle: number,
    twistRate: number,
    overrideRadius?: number,
  ) => {
    const step = globalSegIdx * TUNNEL_SEG_STEP;
    evalTunnelPoint(profile, step, ringCenter);
    evalTunnelFrame(profile, step, ringRight, ringUp, ringForward);

    const base3 = localIdx * 3;
    ringCenters[base3] = ringCenter.x;
    ringCenters[base3 + 1] = ringCenter.y;
    ringCenters[base3 + 2] = ringCenter.z;

    ringRights[base3] = ringRight.x;
    ringRights[base3 + 1] = ringRight.y;
    ringRights[base3 + 2] = ringRight.z;

    ringUps[base3] = ringUp.x;
    ringUps[base3 + 1] = ringUp.y;
    ringUps[base3 + 2] = ringUp.z;

    ringForwards[base3] = ringForward.x;
    ringForwards[base3 + 1] = ringForward.y;
    ringForwards[base3 + 2] = ringForward.z;
    ringSteps[localIdx] = step;

    writeRingGeometry(localIdx, profile, wallRotationAngle, twistRate, overrideRadius);

    const uCoord = globalSegIdx / TUNNEL_SEGMENTS;
    const baseVert = localIdx * ringStride;
    for (let j = 0; j <= TUNNEL_RADIAL_SEGMENTS; j++) {
      const uvOff = (baseVert + j) * 2;
      uvArray[uvOff] = uCoord;
      uvArray[uvOff + 1] = j / TUNNEL_RADIAL_SEGMENTS;
    }
  };

  const writeAll = (
    profile: TunnelProfile,
    headSeg: number,
    wallRotationAngle = 0,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate = 0,
  ) => {
    ensureCrossSectionTable(overrideRoundness ?? profile.roundness);
    for (let i = 0; i <= TUNNEL_SEGMENTS; i++) {
      writeRing(i, headSeg + i, profile, wallRotationAngle, twistRate, overrideRadius);
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    geometry.computeBoundingSphere();
  };

  const advanceTo = (
    profile: TunnelProfile,
    prevHeadSeg: number,
    nextHeadSeg: number,
    wallRotationAngle = 0,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate = 0,
  ) => {
    const shift = nextHeadSeg - prevHeadSeg;
    if (shift <= 0) return;
    if (shift >= TUNNEL_SEGMENTS) {
      writeAll(profile, nextHeadSeg, wallRotationAngle, overrideRoundness, overrideRadius, twistRate);
      return;
    }

    ensureCrossSectionTable(overrideRoundness ?? profile.roundness);

    const floatShift3 = shift * ringStride * 3;
    const floatShift2 = shift * ringStride * 2;
    const ringShift3 = shift * 3;
    posArray.copyWithin(0, floatShift3);
    normArray.copyWithin(0, floatShift3);
    uvArray.copyWithin(0, floatShift2);
    ringCenters.copyWithin(0, ringShift3);
    ringRights.copyWithin(0, ringShift3);
    ringUps.copyWithin(0, ringShift3);
    ringForwards.copyWithin(0, ringShift3);
    ringSteps.copyWithin(0, shift);

    const startLocal = TUNNEL_SEGMENTS - shift + 1;
    for (let i = startLocal; i <= TUNNEL_SEGMENTS; i++) {
      writeRing(i, nextHeadSeg + i, profile, wallRotationAngle, twistRate, overrideRadius);
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  };

  const retreatTo = (
    profile: TunnelProfile,
    prevHeadSeg: number,
    nextHeadSeg: number,
    wallRotationAngle = 0,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate = 0,
  ) => {
    const shift = prevHeadSeg - nextHeadSeg;
    if (shift <= 0) return;
    if (shift >= TUNNEL_SEGMENTS) {
      writeAll(profile, nextHeadSeg, wallRotationAngle, overrideRoundness, overrideRadius, twistRate);
      return;
    }

    ensureCrossSectionTable(overrideRoundness ?? profile.roundness);

    const copyRings = TUNNEL_SEGMENTS + 1 - shift;
    posArray.copyWithin(shift * ringStride * 3, 0, copyRings * ringStride * 3);
    normArray.copyWithin(shift * ringStride * 3, 0, copyRings * ringStride * 3);
    uvArray.copyWithin(shift * ringStride * 2, 0, copyRings * ringStride * 2);
    ringCenters.copyWithin(shift * 3, 0, copyRings * 3);
    ringRights.copyWithin(shift * 3, 0, copyRings * 3);
    ringUps.copyWithin(shift * 3, 0, copyRings * 3);
    ringForwards.copyWithin(shift * 3, 0, copyRings * 3);
    ringSteps.copyWithin(shift, 0, copyRings);

    for (let i = 0; i < shift; i++) {
      writeRing(i, nextHeadSeg + i, profile, wallRotationAngle, twistRate, overrideRadius);
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  };

  const applyWallRotation = (
    profile: TunnelProfile,
    wallRotationAngle: number,
    overrideRoundness?: number,
    overrideRadius?: number,
    twistRate = 0,
  ) => {
    ensureCrossSectionTable(overrideRoundness ?? profile.roundness);
    for (let i = 0; i <= TUNNEL_SEGMENTS; i++) {
      writeRingGeometry(i, profile, wallRotationAngle, twistRate, overrideRadius);
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  };

  return { geometry, writeAll, advanceTo, retreatTo, applyWallRotation };
}

function createRandomTunnelProfile(_previousRoundnessIndex?: number): TunnelProfile {
  return {
    roundnessIndex: 2,
    roundness: DEFAULT_TUNNEL_ROUNDNESS,
    radialSegments: TUNNEL_RADIAL_SEGMENTS,
    radius: DEFAULT_TUNNEL_RADIUS,
    ampX: 8.5 + Math.random() * 7.5,
    freqX: 0.13 + Math.random() * 0.11,
    phaseX: Math.random() * Math.PI * 2,
    ampY: 6.5 + Math.random() * 6.5,
    freqY: 0.11 + Math.random() * 0.11,
    phaseY: Math.random() * Math.PI * 2,
    twistRate: 0,
    invertPalette: false,
    hueShift: 0,
    pathSeed: Math.floor(Math.random() * 0x7fffffff) + 1,
  };
}


function resolveProfileColors(
  baseTunnelHex: number,
  baseAccentHex: number,
  profile: TunnelProfile,
  outPrimary: THREE.Color,
  outAccent: THREE.Color,
): void {
  const primaryHex = profile.invertPalette ? baseAccentHex : baseTunnelHex;
  const secondaryHex = profile.invertPalette ? baseTunnelHex : baseAccentHex;

  outPrimary.setHex(primaryHex).offsetHSL(profile.hueShift, 0, 0);
  outAccent.setHex(secondaryHex).offsetHSL(-profile.hueShift * 0.65, 0, 0);
}

export interface TunnelSystem {
  getSpaceBasis: () => {
    center: THREE.Vector3;
    forward: THREE.Vector3;
    right: THREE.Vector3;
    up: THREE.Vector3;
  };
  enterStarfield: (camera: THREE.Camera) => boolean;
  resumeFromStarfield: (
    visualState: VisualState,
    camera: THREE.Camera,
    onEnterSpaceBasis: () => void,
  ) => void;
  handleVisualStateChange: (
    visualState: VisualState,
    camera: THREE.Camera,
    onEnterSpaceBasis: () => void,
  ) => void;
  alignOverlayToCamera: (camera: THREE.Camera) => void;
  applyRingFollowGuide: (params: {
    followTarget: TunnelRingFollowTarget;
    cloudGuide?: CloudPathGuide;
    cityGuide?: CityPathGuide;
    planeGuide?: Plane3dGroundGuide;
  }) => void;
  sampleSpineAhead: (
    distanceAhead: number,
    outPos: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
    outForward: THREE.Vector3,
  ) => boolean;
  getActiveRadius: () => number;
  triggerDirectionShift: () => void;
  update: (params: {
    camera: THREE.Camera;
    delta: number;
    activeDelta: number;
    elapsed: number;
    isPlaying: boolean;
    isStarfieldMode: boolean;
    visualState: VisualState;
    stateProgress: number;
    metrics: AudioMetrics;
    beatSyncState?: BeatSyncState;
    tunnelPalette: PaletteConfig;
    activePalette: PaletteConfig;
    tunnelEffects: VisualEffectsConfig;
    activeEffects: VisualEffectsConfig;
    clipOverrides?: EffectLayerOverridesMap;
    customImages?: CustomFractalImage[];
    triggerReverseFlipped?: boolean;
    timelineSeeked?: boolean;
    reducedMotion: boolean;
    onEnterSpaceBasis: () => void;
    onStarfieldEntryReady?: () => void;
  }) => TunnelFrameResult;
  setLayerOrder: (params: {
    orders: { tunnel: number; tunnelRings: number; warpPortals: number };
    depthTests: { tunnel: boolean; tunnelRings: boolean; warpPortals: boolean };
    clearDepthBefore: { tunnel: boolean; warpPortals: boolean };
    beginFrame: () => number;
  }) => void;
  getLayerObjects: () => {
    tunnel: THREE.Object3D[];
    tunnelRings: THREE.Object3D[];
    warpPortals: THREE.Object3D[];
  };
  dispose: () => void;
}

export interface TunnelImageTextureCache {
  resolve: (
    imageId: string | undefined,
    customImages: CustomFractalImage[] | undefined,
    repeatU: number,
    repeatV: number,
    mirror: boolean,
  ) => THREE.Texture;
  dispose: () => void;
}

function createTunnelBuiltinArtworkCanvas(
  kind: 'julia' | 'mandelbrot' | 'burningShip',
  size = 256,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const maxIter = 56;

  for (let py = 0; py < size; py++) {
    const ny = (py / size) * 2 - 1;
    for (let px = 0; px < size; px++) {
      const nx = (px / size) * 2 - 1;
      let zx = 0;
      let zy = 0;
      let cx = 0;
      let cy = 0;

      if (kind === 'julia') {
        zx = nx * 1.48;
        zy = ny * 1.48;
        cx = -0.74543;
        cy = 0.11301;
      } else if (kind === 'mandelbrot') {
        cx = -0.745 + nx * 0.14;
        cy = 0.125 + ny * 0.14;
      } else {
        cx = -1.755 + nx * 0.08;
        cy = -0.03 + ny * 0.08;
      }

      let iter = 0;
      while (zx * zx + zy * zy <= 16 && iter < maxIter) {
        if (kind === 'burningShip') {
          const ax = Math.abs(zx);
          const ay = Math.abs(zy);
          const xTmp = ax * ax - ay * ay + cx;
          zy = 2 * ax * ay + cy;
          zx = xTmp;
        } else {
          const xTmp = zx * zx - zy * zy + cx;
          zy = 2 * zx * zy + cy;
          zx = xTmp;
        }
        iter++;
      }

      const off = (py * size + px) * 4;
      if (iter >= maxIter) {
        data[off] = 10;
        data[off + 1] = 14;
        data[off + 2] = 32;
        data[off + 3] = 255;
      } else {
        const logZn = Math.log(zx * zx + zy * zy) / 2;
        const nu = Math.log(Math.max(1e-6, logZn / Math.LN2)) / Math.LN2;
        const smooth = iter + 1 - nu;
        const t = smooth / maxIter;
        const phase = t * Math.PI * 6;
        if (kind === 'julia') {
          data[off] = Math.round(128 + 127 * Math.sin(phase + 0.2));
          data[off + 1] = Math.round(128 + 127 * Math.sin(phase + 2.1));
          data[off + 2] = Math.round(148 + 107 * Math.sin(phase + 4.0));
        } else if (kind === 'mandelbrot') {
          data[off] = Math.round(128 + 127 * Math.sin(phase + 3.2));
          data[off + 1] = Math.round(128 + 127 * Math.sin(phase + 1.0));
          data[off + 2] = Math.round(140 + 115 * Math.sin(phase + 5.1));
        } else {
          data[off] = Math.round(145 + 110 * Math.sin(phase + 0.0));
          data[off + 1] = Math.round(110 + 110 * Math.sin(phase + 1.4));
          data[off + 2] = Math.round(95 + 110 * Math.sin(phase + 3.6));
        }
        data[off + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Caches uploaded & built-in images as repeating Three.js textures configured for
 * seamless interior tunnel wall mapping (sRGB color space, anisotropy, U/V repeat).
 */
export function createTunnelImageTextureCache(maxAnisotropy: number): TunnelImageTextureCache {
  const builtinTextures = new Map<string, THREE.CanvasTexture>();
  const customTextures = new Map<
    string,
    { texture: THREE.Texture; dataUrl: string; ready: boolean }
  >();
  const safeAnisotropy = Math.max(1, maxAnisotropy);

  const getOrCreateBuiltin = (id: string): THREE.CanvasTexture => {
    const entry = BUILTIN_FRACTAL_IMAGES.find((b) => b.id === id) ?? BUILTIN_FRACTAL_IMAGES[0];
    const existing = builtinTextures.get(entry.id);
    if (existing) return existing;
    const canvas = createTunnelBuiltinArtworkCanvas(entry.kind, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = safeAnisotropy;
    tex.needsUpdate = true;
    builtinTextures.set(entry.id, tex);
    return tex;
  };

  const syncCustom = (customImages: CustomFractalImage[]): void => {
    const validIds = new Set(customImages.map((img) => img.id));
    for (const [id, rec] of customTextures.entries()) {
      if (!validIds.has(id)) {
        rec.texture.dispose();
        customTextures.delete(id);
      }
    }
    for (const img of customImages) {
      const existing = customTextures.get(img.id);
      if (existing && existing.dataUrl === img.dataUrl) continue;
      if (existing) {
        existing.texture.dispose();
        customTextures.delete(img.id);
      }
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = safeAnisotropy;
      const record = { texture, dataUrl: img.dataUrl, ready: false };
      customTextures.set(img.id, record);

      const el = new Image();
      el.onload = () => {
        if (customTextures.get(img.id) !== record) return;
        texture.image = el;
        texture.needsUpdate = true;
        record.ready = true;
      };
      el.src = img.dataUrl;
    }
  };

  return {
    resolve(imageId, customImages = [], repeatU, repeatV, mirror) {
      syncCustom(customImages);
      let tex: THREE.Texture | null = null;

      if (imageId && imageId.startsWith('builtin:')) {
        tex = getOrCreateBuiltin(imageId);
      } else if (imageId) {
        const rec = customTextures.get(imageId);
        if (rec && rec.ready) {
          tex = rec.texture;
        }
      }

      if (!tex && customImages.length > 0) {
        const firstRec = customTextures.get(customImages[0].id);
        if (firstRec && firstRec.ready) {
          tex = firstRec.texture;
        }
      }

      if (!tex) {
        tex = getOrCreateBuiltin(BUILTIN_FRACTAL_IMAGES[0].id);
      }

      const desiredWrap = mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
      if (tex.wrapS !== desiredWrap || tex.wrapT !== desiredWrap) {
        tex.wrapS = desiredWrap;
        tex.wrapT = desiredWrap;
        tex.needsUpdate = true;
      }
      const safeU = Math.max(0.5, Math.min(72, repeatU));
      const clampedV = Math.max(1, Math.min(16, repeatV));
      const safeV = mirror
        ? Math.max(2, Math.round(clampedV / 2) * 2)
        : Math.max(1, Math.round(clampedV));
      if (Math.abs(tex.repeat.x - safeU) > 1e-4 || Math.abs(tex.repeat.y - safeV) > 1e-4) {
        tex.repeat.set(safeU, safeV);
      }
      return tex;
    },

    dispose() {
      builtinTextures.forEach((tex) => tex.dispose());
      builtinTextures.clear();
      customTextures.forEach((rec) => rec.texture.dispose());
      customTextures.clear();
    },
  };
}

/**
 * Creates the modular Hyperspace Tunnel + Candidate Portal system separated from the Starfield.
 */
export function createTunnelSystem(
  scene: THREE.Scene,
  maxAnisotropy: number,
  initialTunnelEffects: VisualEffectsConfig,
  initialUniverseEffects: VisualEffectsConfig,
): TunnelSystem {
  // Pre-built geometry pools per roundness level (hexagon to circle)
  const tunnelRingGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(1.0, 0.017, 8, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });
  const exitMouthGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(1.0, 0.036, 10, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });
  const portalTubeGeoPool = ROUNDNESS_LEVELS.map((roundness) =>
    buildPortalTubeGeometry(roundness),
  );
  const portalMouthGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(8.8, 0.34, 10, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });
  const portalInnerGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(6.2, 0.2, 8, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });
  const portalDeepGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(4.25, 0.14, 8, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });
  const portalFarGeoPool = ROUNDNESS_LEVELS.map((roundness) => {
    const geo = new THREE.TorusGeometry(2.75, 0.09, 8, TUNNEL_RADIAL_SEGMENTS);
    applyCrossSectionRoundness(geo, roundness);
    return geo;
  });

  // 1. Primary Hyperspace Tunnel Group
  const tunnelGroup = new THREE.Group();
  scene.add(tunnelGroup);

  let activeProfile: TunnelProfile = {
    roundnessIndex: 2,
    roundness: DEFAULT_TUNNEL_ROUNDNESS,
    radialSegments: TUNNEL_RADIAL_SEGMENTS,
    radius: DEFAULT_TUNNEL_RADIUS,
    ampX: 10.0,
    freqX: 0.18,
    phaseX: 0,
    ampY: 8.0,
    freqY: 0.14,
    phaseY: 0,
    twistRate: 0,
    invertPalette: false,
    hueShift: 0,
    pathSeed: 133742,
  };
  let currentTunnelRadius = activeProfile.radius;
  let headSegIndex = 0;
  const tunnelBuffer = createStreamingTunnelBuffer();
  const tunnelGeo = tunnelBuffer.geometry;
  tunnelBuffer.writeAll(activeProfile, headSegIndex);

  const tunnelTextureSets: Record<'hex' | 'circuit' | 'carbon', TunnelTextureSet> = {
    hex: createTunnelTextureSet('hex', maxAnisotropy),
    circuit: createTunnelTextureSet('circuit', maxAnisotropy),
    carbon: createTunnelTextureSet('carbon', maxAnisotropy),
  };
  Object.values(tunnelTextureSets).forEach((set) => {
    const scaledRepeatU = set.albedo.repeat.x * TUNNEL_UV_SCALE;
    set.albedo.repeat.x = scaledRepeatU;
    set.emissive.repeat.x = scaledRepeatU;
    set.bump.repeat.x = scaledRepeatU;
    set.roughness.repeat.x = scaledRepeatU;
  });
  const getProceduralTexSet = (style: TunnelTextureStyle): TunnelTextureSet =>
    style === 'image' ? tunnelTextureSets.hex : tunnelTextureSets[style];
  const tunnelImageCache = createTunnelImageTextureCache(maxAnisotropy);
  let activeTextureStyle: TunnelTextureStyle = initialTunnelEffects.tunnelTextureStyle;
  let activePortalTextureStyle: TunnelTextureStyle = initialUniverseEffects.tunnelTextureStyle;
  let activeTexSet = getProceduralTexSet(activeTextureStyle);
  let activePortalTexSet = getProceduralTexSet(activePortalTextureStyle);
  let activeTunnelImageTex: THREE.Texture | null = null;
  let activePortalImageTex: THREE.Texture | null = null;

  const tunnelExitUniforms = {
    uExitCutU: { value: 0.9 },
    uExitFeather: { value: 0.0 },
    uWindowStartU: { value: 0.0 },
    uEntryFeather: { value: 0.0 },
    uColorMode: { value: 0.0 },
    uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
    uAccentColor: { value: new THREE.Color(0xff007f) },
    uColorPhase: { value: 0.0 },
    uHueShift: { value: 0.0 },
    uEmissiveGain: { value: 1.45 },
  };

  const tunnelWireMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  applyTunnelExitFeather(tunnelWireMat, tunnelExitUniforms, false);

  const tunnelSolidMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: activeTexSet.albedo,
    emissive: new THREE.Color(0x00f0ff),
    emissiveMap: activeTexSet.emissive,
    emissiveIntensity: 1.45,
    bumpMap: activeTexSet.bump,
    bumpScale: 0.08,
    roughness: 0.45,
    metalness: 0.7,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  applyTunnelExitFeather(tunnelSolidMat, tunnelExitUniforms, true);

  const tunnelMesh = new THREE.Mesh(
    tunnelGeo,
    initialTunnelEffects.solidTunnel ? tunnelSolidMat : tunnelWireMat,
  );
  tunnelMesh.frustumCulled = false;
  let clearDepthBeforeTunnel = false;
  tunnelMesh.onBeforeRender = (renderer) => {
    if (clearDepthBeforeTunnel) {
      renderer.clearDepth();
    }
  };
  tunnelGroup.add(tunnelMesh);

  const getRingPolygonScale = (angle: number, sides: number, rotationOffset = 0): number => {
    const sector = (Math.PI * 2) / sides;
    const halfSector = sector * 0.5;
    const wrapped = (((angle - rotationOffset) % sector) + sector) % sector;
    return Math.cos(halfSector) / Math.cos(wrapped - halfSector);
  };

  const buildRingShapePositions = (
    basePos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    shape: 'circle' | 'hex' | 'triangle' | 'diamond',
  ): Float32Array => {
    const out = new Float32Array(basePos.count * 3);
    for (let i = 0; i < basePos.count; i++) {
      const bx = basePos.getX(i);
      const by = basePos.getY(i);
      const bz = basePos.getZ(i);
      const r0 = Math.hypot(bx, by) || 1;
      const theta = Math.atan2(by, bx);
      const deltaR = r0 - 1.0;
      const centerScale =
        shape === 'circle'
          ? 1.0
          : shape === 'hex'
            ? getRingPolygonScale(theta, 6, 0)
            : shape === 'triangle'
              ? getRingPolygonScale(theta, 3, -Math.PI / 6)
              : getRingPolygonScale(theta, 4, 0);
      const newR = centerScale + deltaR;
      out[i * 3] = (bx / r0) * newR;
      out[i * 3 + 1] = (by / r0) * newR;
      out[i * 3 + 2] = bz;
    }
    return out;
  };

  const ringMorphGeo = new THREE.TorusGeometry(1.0, 0.017, 8, TUNNEL_RADIAL_SEGMENTS);
  const ringMorphPosAttr = ringMorphGeo.attributes.position as THREE.BufferAttribute;
  const ringMorphTargets: Record<'circle' | 'hex' | 'triangle' | 'diamond', Float32Array> = {
    circle: buildRingShapePositions(ringMorphPosAttr, 'circle'),
    hex: buildRingShapePositions(ringMorphPosAttr, 'hex'),
    triangle: buildRingShapePositions(ringMorphPosAttr, 'triangle'),
    diamond: buildRingShapePositions(ringMorphPosAttr, 'diamond'),
  };

  const ringExtraGeos = {
    circle: tunnelRingGeoPool[tunnelRingGeoPool.length - 1],
    hex: tunnelRingGeoPool[0],
    triangle: (() => {
      const g = new THREE.TorusGeometry(1.0, 0.017, 8, TUNNEL_RADIAL_SEGMENTS);
      (g.attributes.position.array as Float32Array).set(ringMorphTargets.triangle);
      g.attributes.position.needsUpdate = true;
      g.computeBoundingSphere();
      return g;
    })(),
    diamond: (() => {
      const g = new THREE.TorusGeometry(1.0, 0.017, 8, TUNNEL_RADIAL_SEGMENTS);
      (g.attributes.position.array as Float32Array).set(ringMorphTargets.diamond);
      g.attributes.position.needsUpdate = true;
      g.computeBoundingSphere();
      return g;
    })(),
  };
  const ringThicknessUniform = { value: 1.0 };

  // 2. Concentric Tunnel Light Rings + Illuminated Exit Aperture Ring
  const ringGroup = new THREE.Group();
  const rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>[] = [];
  const ringGlobalIndices: number[] = [];

  for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xff007f,
      emissive: 0xff007f,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.85,
      transparent: true,
      opacity: 0.8,
    });
    ringMat.customProgramCacheKey = () => 'tunnel-ring-thickness-v1';
    ringMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRingThickness = ringThicknessUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uRingThickness;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed += normal * ((uRingThickness - 1.0) * 0.017);`,
        );
    };
    const ring = new THREE.Mesh(tunnelRingGeoPool[activeProfile.roundnessIndex], ringMat);
    ringGroup.add(ring);
    rings.push(ring);
    ringGlobalIndices.push(i);
  }
  tunnelGroup.add(ringGroup);

  const exitMouthMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.9,
    transparent: true,
    opacity: 0,
  });
  const exitMouthRing = new THREE.Mesh(
    exitMouthGeoPool[activeProfile.roundnessIndex],
    exitMouthMat,
  );
  exitMouthRing.visible = false;
  tunnelGroup.add(exitMouthRing);

  const entryMouthMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.9,
    transparent: true,
    opacity: 0,
  });
  const entryMouthRing = new THREE.Mesh(
    exitMouthGeoPool[activeProfile.roundnessIndex],
    entryMouthMat,
  );
  entryMouthRing.visible = false;
  tunnelGroup.add(entryMouthRing);

  const positionRingAtStep = (
    ring: THREE.Mesh,
    profile: TunnelProfile,
    step: number,
  ) => {
    evalTunnelPoint(profile, step, _camPos);
    evalTunnelFrame(profile, step, _normal, _binormal, _tangent);
    _tmpVecC.copy(_tangent).negate();
    _basisMat.makeBasis(_normal, _binormal, _tmpVecC);
    ring.position.copy(_camPos);
    ring.quaternion.setFromRotationMatrix(_basisMat);
  };

  const layoutTunnelRings = (profile: TunnelProfile) => {
    const ringGeo = tunnelRingGeoPool[profile.roundnessIndex];
    for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
      const ring = rings[i];
      ringGlobalIndices[i] = i;
      ring.geometry = ringGeo;
      positionRingAtStep(ring, profile, i * TUNNEL_RING_STEP_SPACING);
      ring.visible = true;
    }
    exitMouthRing.geometry = exitMouthGeoPool[profile.roundnessIndex];
    entryMouthRing.geometry = exitMouthGeoPool[profile.roundnessIndex];
    positionRingAtStep(entryMouthRing, profile, 0);
  };

  const recycleRingsAheadOfWindow = (nextHeadSeg: number) => {
    const minStep = nextHeadSeg * TUNNEL_SEG_STEP;
    for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
      let gIdx = ringGlobalIndices[i];
      if (gIdx * TUNNEL_RING_STEP_SPACING < minStep) {
        while (gIdx * TUNNEL_RING_STEP_SPACING < minStep) {
          gIdx += TUNNEL_RING_COUNT;
        }
        ringGlobalIndices[i] = gIdx;
        positionRingAtStep(rings[i], activeProfile, gIdx * TUNNEL_RING_STEP_SPACING);
      }
    }
  };

  const recycleRingsBehindWindow = (nextHeadSeg: number) => {
    const maxStep = (nextHeadSeg + TUNNEL_SEGMENTS) * TUNNEL_SEG_STEP;
    for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
      let gIdx = ringGlobalIndices[i];
      if (gIdx * TUNNEL_RING_STEP_SPACING > maxStep) {
        while (gIdx * TUNNEL_RING_STEP_SPACING > maxStep) {
          gIdx -= TUNNEL_RING_COUNT;
        }
        ringGlobalIndices[i] = gIdx;
        positionRingAtStep(rings[i], activeProfile, gIdx * TUNNEL_RING_STEP_SPACING);
      }
    }
  };

  let activePathConfig: TunnelPathConfig = {
    mode: initialTunnelEffects.tunnelPathMode ?? 'auto',
    straightLength: initialTunnelEffects.tunnelStraightLength ?? 28,
    turnLength: initialTunnelEffects.tunnelTurnLength ?? 36,
    turnDirection: initialTunnelEffects.tunnelTurnDirection ?? 0,
    turnAmount: initialTunnelEffects.tunnelTurnAmount ?? 1.0,
  };
  let lastAppliedPathConfig: TunnelPathConfig = { ...activePathConfig };
  let pathReseedCooldown = 0;
  let pathReseedPending = false;
  let forcedTurnReseed = false;
  let lastTriggeredTurnDirDeg = 45;

  const rebuildTunnelWithProfile = (
    profile: TunnelProfile,
    anchorPos?: THREE.Vector3,
    anchorQuat?: THREE.Quaternion,
  ) => {
    activeProfile = {
      ...profile,
      pathConfig: { ...activePathConfig },
      pathState: undefined,
    };
    headSegIndex = 0;
    tunnelExitUniforms.uWindowStartU.value = 0;
    tunnelBuffer.writeAll(
      activeProfile,
      headSegIndex,
      wallRotationAngle,
      lastAppliedTunnelRoundness,
      lastAppliedTunnelRadius,
      lastAppliedTunnelTwist,
    );
    lastAppliedWallRotation = wallRotationAngle;
    tunnelGeo.setDrawRange(0, Infinity);

    layoutTunnelRings(activeProfile);

    if (anchorPos) {
      tunnelGroup.position.copy(anchorPos);
    }
    if (anchorQuat) {
      tunnelGroup.quaternion.copy(anchorQuat);
    }
    exitMouthRing.visible = false;
    ringsDraining = false;
    drainingRingsClip = undefined;
  };

  layoutTunnelRings(activeProfile);

  // 3. Candidate Distant Tunnel Portals (distributed over a full 3D virtual ball around the camera)
  const portalCount = PORTAL_COUNT;
  const portalsRoot = new THREE.Group();
  scene.add(portalsRoot);

  let clearDepthBeforePortals = false;
  let portalFrameCounter = 0;
  let lastPortalClearedFrame = -1;
  const handlePortalBeforeRender = (renderer: THREE.WebGLRenderer) => {
    if (clearDepthBeforePortals && lastPortalClearedFrame !== portalFrameCounter) {
      lastPortalClearedFrame = portalFrameCounter;
      renderer.clearDepth();
    }
  };

  const candidatePortals: CandidatePortal[] = [];
  for (let i = 0; i < portalCount; i++) {
    const roundnessIndex = (activeProfile.roundnessIndex + 1 + i) % ROUNDNESS_LEVELS.length;
    const profile = createRandomTunnelProfile(activeProfile.roundnessIndex);
    profile.roundnessIndex = roundnessIndex;
    profile.roundness = ROUNDNESS_LEVELS[roundnessIndex];
    const group = new THREE.Group();

    const waveUniforms: PortalWaveUniforms = {
      uPortalWaveTime: { value: 0 },
      uPortalWavePhase: { value: i * 1.37 },
      uPortalWaveAmp: { value: 1.0 },
    };

    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    applyPortalDepthFade(tubeMat, PORTAL_TUBE_LENGTH, waveUniforms);

    const solidTubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: activePortalTexSet.albedo,
      emissive: new THREE.Color(0x00f0ff),
      emissiveMap: activePortalTexSet.emissive,
      emissiveIntensity: 1.25,
      roughness: 0.45,
      metalness: 0.72,
      transparent: true,
      opacity: 1.0,
      side: THREE.BackSide,
    });
    applyPortalDepthFade(solidTubeMat, PORTAL_TUBE_LENGTH, waveUniforms, true);

    const outerTubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: activePortalTexSet.albedo,
      emissive: new THREE.Color(0x00f0ff),
      emissiveMap: activePortalTexSet.emissive,
      emissiveIntensity: 0.95,
      roughness: 0.45,
      metalness: 0.72,
      transparent: true,
      opacity: 0.26,
      side: THREE.FrontSide,
    });
    applyPortalDepthFade(outerTubeMat, PORTAL_TUBE_LENGTH, waveUniforms, true);

    const tubeMesh = new THREE.Mesh(
      portalTubeGeoPool[profile.roundnessIndex],
      initialUniverseEffects.solidTunnel ? solidTubeMat : tubeMat,
    );
    tubeMesh.renderOrder = 2;
    tubeMesh.onBeforeRender = handlePortalBeforeRender;
    group.add(tubeMesh);

    const outerTubeMesh = new THREE.Mesh(
      portalTubeGeoPool[profile.roundnessIndex],
      outerTubeMat,
    );
    outerTubeMesh.renderOrder = 1;
    outerTubeMesh.onBeforeRender = handlePortalBeforeRender;
    outerTubeMesh.visible = initialUniverseEffects.solidTunnel;
    group.add(outerTubeMesh);

    const mouthMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.85,
      transparent: true,
      opacity: 0.9,
    });
    const mouthRing = new THREE.Mesh(portalMouthGeoPool[profile.roundnessIndex], mouthMat);
    group.add(mouthRing);

    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xff007f,
      emissive: 0xff007f,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.85,
      transparent: true,
      opacity: 0.72,
    });
    const innerRing = new THREE.Mesh(portalInnerGeoPool[profile.roundnessIndex], innerMat);
    innerRing.position.z = -24;
    group.add(innerRing);

    const deepMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.85,
      transparent: true,
      opacity: 0.42,
    });
    const deepRing = new THREE.Mesh(portalDeepGeoPool[profile.roundnessIndex], deepMat);
    deepRing.position.z = -58;
    group.add(deepRing);

    const farMat = new THREE.MeshStandardMaterial({
      color: 0xff007f,
      emissive: 0xff007f,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.85,
      transparent: true,
      opacity: 0.18,
    });
    const farRing = new THREE.Mesh(portalFarGeoPool[profile.roundnessIndex], farMat);
    farRing.position.z = -100;
    group.add(farRing);

    portalsRoot.add(group);
    candidatePortals.push({
      group,
      tubeMesh,
      outerTubeMesh,
      mouthRing,
      innerRing,
      deepRing,
      farRing,
      tubeMat,
      solidTubeMat,
      outerTubeMat,
      mouthMat,
      innerMat,
      deepMat,
      farMat,
      waveUniforms,
      spinSpeed: (i % 2 === 0 ? 1 : -1) * (0.42 + i * 0.11),
      basePos: new THREE.Vector3(),
      sphereDir: new THREE.Vector3(0, 0, -1),
      floatPhase: i * 1.37,
      profile,
    });
  }

  const spaceCenter = new THREE.Vector3(0, 0, 0);
  const spaceForward = new THREE.Vector3(0, 0, -1);
  const spaceRight = new THREE.Vector3(1, 0, 0);
  const spaceUp = new THREE.Vector3(0, 1, 0);

  const orientPortalToward = (portal: CandidatePortal, target: THREE.Vector3) => {
    _tmpVecC.copy(spaceUp);
    if (Math.abs(portal.sphereDir.dot(_tmpVecC)) > 0.9) {
      _tmpVecC.copy(spaceForward);
    }
    portal.group.up.copy(_tmpVecC).normalize();
    portal.group.lookAt(target);
  };

  const scatterCandidatePortals = () => {
    const baseYaw = Math.random() * Math.PI * 2;
    const goldenAngle = 2.399963229728653;
    for (let i = 0; i < candidatePortals.length; i++) {
      const portal = candidatePortals[i];
      const nextProfile = createRandomTunnelProfile(activeProfile.roundnessIndex);
      nextProfile.roundnessIndex =
        (activeProfile.roundnessIndex + 1 + i) % ROUNDNESS_LEVELS.length;
      nextProfile.roundness = ROUNDNESS_LEVELS[nextProfile.roundnessIndex];
      portal.profile = nextProfile;

      portal.tubeMesh.geometry = portalTubeGeoPool[nextProfile.roundnessIndex];
      portal.outerTubeMesh.geometry = portalTubeGeoPool[nextProfile.roundnessIndex];
      portal.mouthRing.geometry = portalMouthGeoPool[nextProfile.roundnessIndex];
      portal.innerRing.geometry = portalInnerGeoPool[nextProfile.roundnessIndex];
      portal.deepRing.geometry = portalDeepGeoPool[nextProfile.roundnessIndex];
      portal.farRing.geometry = portalFarGeoPool[nextProfile.roundnessIndex];

      // Fibonacci sphere distribution so portals sit uniformly on the virtual ball around us
      const y = 1 - ((i + 0.5) / candidatePortals.length) * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      const phi = baseYaw + i * goldenAngle + (Math.random() - 0.5) * 0.22;

      portal.sphereDir
        .set(0, 0, 0)
        .addScaledVector(spaceRight, Math.cos(phi) * radial)
        .addScaledVector(spaceUp, y + (Math.random() - 0.5) * 0.08)
        .addScaledVector(spaceForward, Math.sin(phi) * radial)
        .normalize();

      portal.basePos.copy(spaceCenter).addScaledVector(portal.sphereDir, PORTAL_BALL_RADIUS);
      portal.group.position.copy(portal.basePos);
      portal.mouthRing.rotation.z = 0;
      portal.innerRing.rotation.z = 0;
      portal.deepRing.rotation.z = 0;
      portal.farRing.rotation.z = 0;

      orientPortalToward(portal, spaceCenter);
    }
  };
  scatterCandidatePortals();
  portalsRoot.visible = false;

  // Tunnel Choreography State — always begin in empty space before entering any warp tunnel
  let tunnelPhase: TunnelPhase = 'IN_SPACE';
  let cameraStep = INITIAL_CAMERA_STEP;
  let ringExpandFactor = 1.0;
  let tunnelFadeOpacity = 0.0;
  let universePortalAlpha = 0.0;
  let tunnelRollOffset = 0.0;

  let exitCutU = 0.9;
  let exitCutStep = 0.9 * TUNNEL_TOTAL_SPAN;
  let exitGlideTime = 0;
  let spaceFlightTime = 0;
  const spaceFlightUp = new THREE.Vector3(0, 1, 0);
  const exitMouthWorldPos = new THREE.Vector3();
  const exitMouthForward = new THREE.Vector3(0, 0, -1);
  const exitMouthQuat = new THREE.Quaternion();

  // Retained exit visual state so the tunnel tube & rings remain visible while flying out into empty space
  let exitingTunnelActive = false;
  let exitingHasTube = false;
  let exitingHasRings = false;
  let exitingSolidTunnel = false;
  const exitingPrimaryColor = new THREE.Color(0x00f0ff);
  const exitingAccentColor = new THREE.Color(0xff007f);
  let lastActiveWantTube = false;
  let lastActiveWantRings = false;
  let lastActiveSolidTunnel = initialTunnelEffects.solidTunnel;
  let pendingApproachAfterExit: { fastDive: boolean } | null = null;
  let approachUsesPortal = false;
  let tunnelEntryFeather = 0;

  // Retained run-out state so Light Rings finish flying past when their clip or toggle ends
  let prevActiveTunnelRings = false;
  let ringsDraining = false;
  let ringsDrainDir: 1 | -1 = 1;
  let ringsDrainCutMinStep = -Infinity;
  let ringsDrainCutMaxStep = Infinity;
  let ringsDrainHorizonSteps = 26;
  let lastActiveRingsClip: EffectLayerOverridesMap['tunnelRings'] | undefined;
  let drainingRingsClip: EffectLayerOverridesMap['tunnelRings'] | undefined;
  let lastActiveRingsIntensity = 1.0;
  let lastActiveRingCount = TUNNEL_RING_COUNT;
  let lastActiveTravelDir: 1 | -1 = 1;
  let lastActiveRingFollowTarget: TunnelRingFollowTarget = 'none';
  let ringsFollowingExternal = false;

  const isRingSlotActive = (idx: number, count: number): boolean =>
    count >= TUNNEL_RING_COUNT ||
    Math.floor((idx * count) / TUNNEL_RING_COUNT) !==
      Math.floor(((idx - 1) * count) / TUNNEL_RING_COUNT);

  const DEFAULT_BEAT_SEC = 60 / 138;
  const portalTourOrder: number[] = Array.from({ length: PORTAL_COUNT }, (_, i) => i);
  let portalTourStep = 0;
  let inspectedPortalIndex = 0;
  let prevInspectedPortalIndex = 0;
  let inspectionElapsed = 0;
  let inspectionDuration = DEFAULT_BEAT_SEC * 4;
  let inspectionLean = 0;
  let smoothedBeatSec = DEFAULT_BEAT_SEC;
  let timeSinceLastBeat = 0;
  let prevBeatEnergy = 0;

  let lockedPortalIndex = 0;
  let diveProgress = 0;
  let diveFastMode = false;
  const diveStartPos = new THREE.Vector3();
  const diveStartForward = new THREE.Vector3(0, 0, -1);
  const diveStartQuat = new THREE.Quaternion();
  const diveCtrl1 = new THREE.Vector3();
  const diveCtrl2 = new THREE.Vector3();
  const diveTargetPos = new THREE.Vector3();

  let tunnelPortalFade = 0;
  let tunnelDropFlash = 0;
  let tunnelExitBlur = 0;
  let tunnelExitFeather = 0;
  let textureScrollU = 0;
  let wallRotationAngle = 0;
  let lastAppliedWallRotation = 0;
  let lastAppliedTunnelRoundness = activeProfile.roundness;
  let lastAppliedTunnelRadius = activeProfile.radius;
  let lastAppliedTunnelTwist = activeProfile.twistRate;
  let lastAppliedRingShape: TunnelRingShape = 'auto';
  let pendingStarfieldEntry = false;

  const tunnelPrimaryColor = new THREE.Color(0x00f0ff);
  const tunnelAccentColor = new THREE.Color(0xff007f);
  const resolvedPrimaryScratch = new THREE.Color(0x00f0ff);
  const resolvedAccentScratch = new THREE.Color(0xff007f);
  const resolvedWallBaseScratch = new THREE.Color(0xffffff);
  let tunnelColorPhase = 0;
  let reactiveColorMix = 0;
  const portalPrimaryColor = new THREE.Color(0x00f0ff);
  const portalAccentColor = new THREE.Color(0xff007f);
  const ringCustomColorObj = new THREE.Color(0x00f0ff);

  const setSpaceBasisFromHeading = (
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    centerOffset = PORTAL_BALL_RADIUS,
  ) => {
    spaceForward.copy(forward).normalize();
    spaceCenter.copy(origin).addScaledVector(spaceForward, centerOffset);

    _tmpVecC.copy(_upAxis);
    if (Math.abs(spaceForward.dot(_tmpVecC)) > 0.92) {
      _tmpVecC.set(1, 0, 0);
    }
    spaceRight.crossVectors(spaceForward, _tmpVecC).normalize();
    spaceUp.crossVectors(spaceRight, spaceForward).normalize();
  };

  const shufflePortalTourOrder = (anchorFirstIndex?: number, avoidFirstIndex?: number) => {
    const count = portalTourOrder.length;
    for (let i = 0; i < count; i++) {
      portalTourOrder[i] = i;
    }

    let shuffleStart = 0;
    if (anchorFirstIndex !== undefined && anchorFirstIndex >= 0 && anchorFirstIndex < count) {
      portalTourOrder[anchorFirstIndex] = 0;
      portalTourOrder[0] = anchorFirstIndex;
      shuffleStart = 1;
    }

    for (let i = count - 1; i > shuffleStart; i--) {
      const j = shuffleStart + Math.floor(Math.random() * (i - shuffleStart + 1));
      const tmp = portalTourOrder[i];
      portalTourOrder[i] = portalTourOrder[j];
      portalTourOrder[j] = tmp;
    }

    if (
      anchorFirstIndex === undefined &&
      avoidFirstIndex !== undefined &&
      count > 1 &&
      portalTourOrder[0] === avoidFirstIndex
    ) {
      const swapIdx = 1 + Math.floor(Math.random() * (count - 1));
      const tmp = portalTourOrder[0];
      portalTourOrder[0] = portalTourOrder[swapIdx];
      portalTourOrder[swapIdx] = tmp;
    }
  };

  const initPortalInspection = (forward: THREE.Vector3) => {
    let startIdx = 0;
    let bestDot = -Infinity;
    for (let i = 0; i < candidatePortals.length; i++) {
      const dot = forward.dot(candidatePortals[i].sphereDir);
      if (dot > bestDot) {
        bestDot = dot;
        startIdx = i;
      }
    }

    shufflePortalTourOrder(startIdx);
    portalTourStep = 0;
    inspectedPortalIndex = portalTourOrder[0];
    prevInspectedPortalIndex = portalTourOrder[0];
    inspectionElapsed = 0;
    inspectionDuration = smoothedBeatSec * 4;
    inspectionLean = 0;
  };

  const advancePortalTour = () => {
    prevInspectedPortalIndex = inspectedPortalIndex;
    portalTourStep += 1;
    if (portalTourStep >= portalTourOrder.length) {
      shufflePortalTourOrder(undefined, prevInspectedPortalIndex);
      portalTourStep = 0;
    }
    inspectedPortalIndex = portalTourOrder[portalTourStep];
    inspectionElapsed = 0;
    inspectionDuration = smoothedBeatSec * 4;
  };

  const selectForwardCandidatePortal = (camera: THREE.Camera): number => {
    camera.getWorldDirection(_tmpVecA);
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < candidatePortals.length; i++) {
      _tmpVecB.copy(candidatePortals[i].group.position).sub(camera.position);
      const dist = _tmpVecB.length();
      if (dist < 1e-4) continue;
      _tmpVecB.divideScalar(dist);
      const dot = _tmpVecA.dot(_tmpVecB);
      const distBonus = dist > 80 ? 0.15 : -0.8;
      const inspectBonus =
        (tunnelPhase === 'IN_SPACE' || tunnelPhase === 'GLIDING_TO_SPACE') &&
        i === inspectedPortalIndex
          ? 0.25
          : 0;
      const score = dot + distBonus + inspectBonus + Math.random() * 0.15;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    return bestIndex;
  };

  initPortalInspection(spaceForward);

  const beginPortalApproach = (
    camera: THREE.Camera,
    fastDive: boolean,
    explicitPortalIndex?: number,
  ) => {
    exitingTunnelActive = false;
    ringsDraining = false;
    drainingRingsClip = undefined;
    pendingApproachAfterExit = null;
    tunnelExitFeather = 0;
    tunnelExitBlur = 0;

    diveStartPos.copy(camera.position);
    camera.getWorldDirection(diveStartForward).normalize();
    diveStartQuat.copy(camera.quaternion);
    diveProgress = 0;
    diveFastMode = fastDive;
    tunnelPhase = 'APPROACHING_PORTAL';
    tunnelRollOffset = 0;
    tunnelEntryFeather = 1.0;

    const portalsCurrentlyVisible = portalsRoot.visible && universePortalAlpha > 0.08;
    if (portalsCurrentlyVisible || explicitPortalIndex !== undefined) {
      lockedPortalIndex =
        explicitPortalIndex !== undefined ? explicitPortalIndex : selectForwardCandidatePortal(camera);
      const lockedPortal = candidatePortals[lockedPortalIndex];
      approachUsesPortal = true;
      rebuildTunnelWithProfile(
        lockedPortal.profile,
        lockedPortal.group.position,
        lockedPortal.group.quaternion,
      );
    } else {
      // Spawn the warp tunnel mouth directly ahead of the camera in empty space
      approachUsesPortal = false;
      const entryDist = fastDive ? DIRECT_ENTRY_DISTANCE_FAST : DIRECT_ENTRY_DISTANCE_SLOW;
      _tmpVecC.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      _tmpVecD.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      _tmpVecA
        .copy(camera.position)
        .addScaledVector(diveStartForward, entryDist)
        .addScaledVector(_tmpVecC, (Math.random() - 0.5) * 14)
        .addScaledVector(_tmpVecD, (Math.random() - 0.5) * 9);
      const nextProfile = createRandomTunnelProfile(activeProfile.roundnessIndex);
      rebuildTunnelWithProfile(nextProfile, _tmpVecA, camera.quaternion);
    }
    tunnelFadeOpacity = 0.0;
    cameraStep = INITIAL_CAMERA_STEP;
  };

  const startTubeExitCut = (preserveVisuals = true) => {
    const localProgress = (cameraStep - headSegIndex * TUNNEL_SEG_STEP) / TUNNEL_TOTAL_SPAN;
    const rawCut = Math.min(0.97, Math.max(localProgress + 0.095, 0.12));
    const cutSeg = Math.max(4, Math.min(TUNNEL_SEGMENTS, Math.round(rawCut * TUNNEL_SEGMENTS)));
    exitCutU = cutSeg / TUNNEL_SEGMENTS;
    exitCutStep = (headSegIndex + cutSeg) * TUNNEL_SEG_STEP;
    tunnelGeo.setDrawRange(0, cutSeg * activeProfile.radialSegments * 6);

    const maxRingStep = ringsDraining ? Math.min(exitCutStep, ringsDrainCutMaxStep) : exitCutStep;
    const minRingStep = ringsDraining ? ringsDrainCutMinStep : -Infinity;
    for (let i = 0; i < rings.length; i++) {
      const rStep = ringGlobalIndices[i] * TUNNEL_RING_STEP_SPACING;
      rings[i].visible = rStep <= maxRingStep && rStep >= minRingStep;
    }

    positionRingAtStep(exitMouthRing, activeProfile, exitCutStep);
    exitMouthRing.visible = true;
    entryMouthRing.visible = false;

    if (preserveVisuals) {
      const hadRings = lastActiveWantRings || ringsDraining;
      exitingTunnelActive = lastActiveWantTube || hadRings;
      exitingHasTube = lastActiveWantTube;
      exitingHasRings = hadRings;
      exitingSolidTunnel = lastActiveSolidTunnel;
      exitingPrimaryColor.copy(tunnelPrimaryColor);
      exitingAccentColor.copy(tunnelAccentColor);
    }

    ringsDraining = false;
    drainingRingsClip = undefined;
    tunnelPhase = 'EXITING_TUBE';
  };

  const evaluateCameraOnTunnel = (
    stepFloat: number,
    rollAngle: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion,
  ) => {
    const clampedStep = stepFloat;
    const lookStep = clampedStep + 0.025 * TUNNEL_TOTAL_SPAN;

    evalTunnelPoint(activeProfile, clampedStep, _camPos);
    evalTunnelPoint(activeProfile, lookStep, _lookAtPos);
    evalTunnelFrame(activeProfile, clampedStep, _normal, _binormal, _tangent);
    _camPos.applyQuaternion(tunnelGroup.quaternion).add(tunnelGroup.position);
    _lookAtPos.applyQuaternion(tunnelGroup.quaternion).add(tunnelGroup.position);

    _worldUp.copy(_binormal).applyQuaternion(tunnelGroup.quaternion);
    if (Math.abs(rollAngle) > 0.0001) {
      _tangent.copy(_lookAtPos).sub(_camPos).normalize();
      _rollQuat.setFromAxisAngle(_tangent, rollAngle);
      _worldUp.applyQuaternion(_rollQuat);
    }

    outPos.copy(_camPos);
    _basisMat.lookAt(_camPos, _lookAtPos, _worldUp);
    outQuat.setFromRotationMatrix(_basisMat);
  };

  return {
    getLayerObjects() {
      return {
        tunnel: [tunnelMesh, exitMouthRing, entryMouthRing],
        tunnelRings: [ringGroup],
        warpPortals: [portalsRoot],
      };
    },

    getSpaceBasis() {
      return {
        center: spaceCenter,
        forward: spaceForward,
        right: spaceRight,
        up: spaceUp,
      };
    },

    enterStarfield(camera) {
      if (tunnelPhase === 'INSIDE_TUNNEL') {
        startTubeExitCut();
        pendingStarfieldEntry = true;
        return false;
      }
      if (tunnelPhase === 'EXITING_TUBE') {
        pendingStarfieldEntry = true;
        return false;
      }
      pendingStarfieldEntry = false;
      if (tunnelPhase === 'APPROACHING_PORTAL') {
        camera.getWorldDirection(_tmpVecA);
        setSpaceBasisFromHeading(camera.position, _tmpVecA);
        tunnelPhase = 'IN_SPACE';
      } else if (tunnelPhase === 'GLIDING_TO_SPACE') {
        tunnelPhase = 'IN_SPACE';
      }
      return true;
    },

    resumeFromStarfield(visualState, camera, onEnterSpaceBasis) {
      pendingStarfieldEntry = false;
      camera.getWorldDirection(exitMouthForward).normalize();
      exitMouthWorldPos.copy(camera.position);
      exitMouthQuat.copy(camera.quaternion);

      setSpaceBasisFromHeading(exitMouthWorldPos, exitMouthForward, 0);
      for (let i = 0; i < candidatePortals.length; i++) {
        const portal = candidatePortals[i];
        portal.basePos.copy(spaceCenter).addScaledVector(portal.sphereDir, PORTAL_BALL_RADIUS);
        portal.group.position.copy(portal.basePos);
        orientPortalToward(portal, spaceCenter);
      }
      onEnterSpaceBasis();

      if (visualState === 'BREAKDOWN') {
        exitGlideTime = 0;
        spaceFlightTime = 0;
        spaceFlightUp.set(0, 1, 0).applyQuaternion(exitMouthQuat).normalize();
        initPortalInspection(exitMouthForward);
        universePortalAlpha = 0.0;
        tunnelPhase = 'GLIDING_TO_SPACE';
        tunnelFadeOpacity = 0;
      } else {
        const isFastTunnel = visualState === 'TUNNEL';
        const chosenIdx = selectForwardCandidatePortal(camera);
        universePortalAlpha = isFastTunnel ? 0.28 : 0.05;
        tunnelFadeOpacity = 0.05;
        beginPortalApproach(camera, isFastTunnel, chosenIdx);
      }
    },

    handleVisualStateChange(visualState, camera, onEnterSpaceBasis) {
      pendingStarfieldEntry = false;
      if (visualState === 'BREAKDOWN') {
        pendingApproachAfterExit = null;
        if (tunnelPhase === 'INSIDE_TUNNEL') {
          startTubeExitCut(true);
        } else if (tunnelPhase === 'APPROACHING_PORTAL') {
          exitingTunnelActive = lastActiveWantTube || lastActiveWantRings || tunnelFadeOpacity > 0.01;
          exitingHasTube = lastActiveWantTube;
          exitingHasRings = lastActiveWantRings;
          exitingSolidTunnel = lastActiveSolidTunnel;
          exitingPrimaryColor.copy(tunnelPrimaryColor);
          exitingAccentColor.copy(tunnelAccentColor);
          exitMouthWorldPos.copy(camera.position);
          camera.getWorldDirection(exitMouthForward);
          exitMouthQuat.copy(camera.quaternion);
          exitGlideTime = 0;
          spaceFlightTime = Math.random() * 6.0;
          spaceFlightUp.set(0, 1, 0).applyQuaternion(exitMouthQuat).normalize();
          setSpaceBasisFromHeading(exitMouthWorldPos, exitMouthForward, PORTAL_BALL_RADIUS);
          scatterCandidatePortals();
          initPortalInspection(exitMouthForward);
          onEnterSpaceBasis();
          tunnelPhase = 'GLIDING_TO_SPACE';
        }
      } else if (visualState === 'BUILDUP') {
        if (tunnelPhase === 'EXITING_TUBE') {
          pendingApproachAfterExit = { fastDive: false };
          return;
        }
        if (tunnelPhase === 'INSIDE_TUNNEL') {
          camera.getWorldDirection(_tmpVecA);
          setSpaceBasisFromHeading(camera.position, _tmpVecA, PORTAL_BALL_RADIUS);
          scatterCandidatePortals();
          onEnterSpaceBasis();
        }
        beginPortalApproach(camera, false);
      } else if (visualState === 'TUNNEL') {
        if (tunnelPhase === 'EXITING_TUBE') {
          // Finish exiting into empty space first, then start the next tunnel from empty space
          pendingApproachAfterExit = { fastDive: true };
        } else if (tunnelPhase === 'APPROACHING_PORTAL') {
          diveFastMode = true;
        } else if (tunnelPhase !== 'INSIDE_TUNNEL') {
          beginPortalApproach(camera, true);
        }
      }
    },

    triggerDirectionShift() {
      lastTriggeredTurnDirDeg =
        (lastTriggeredTurnDirDeg + 115 + Math.round(Math.random() * 50)) % 360;
      const splitStep = Math.max(0.2, cameraStep + 0.025 * TUNNEL_TOTAL_SPAN + 1.2);
      const state = ensureTunnelPathSegments(activeProfile, splitStep);
      state.forcedTurnDirectionDeg = lastTriggeredTurnDirDeg;
      forcedTurnReseed = true;
      pathReseedPending = true;
    },

    update({
      camera,
      delta,
      activeDelta,
      elapsed,
      isPlaying,
      isStarfieldMode,
      visualState,
      stateProgress,
      metrics,
      beatSyncState,
      tunnelPalette,
      activePalette,
      tunnelEffects,
      activeEffects,
      clipOverrides,
      customImages,
      triggerReverseFlipped,
      timelineSeeked,
      reducedMotion,
      onEnterSpaceBasis,
      onStarfieldEntryReady,
    }) {
      const tunnelClip = clipOverrides?.tunnel;
      const incomingRingsClip = clipOverrides?.tunnelRings;
      const portalsClip = clipOverrides?.warpPortals;

      if (timelineSeeked) {
        ringsDraining = false;
        drainingRingsClip = undefined;
      }

      if (activeEffects.tunnelRings) {
        if (!prevActiveTunnelRings || ringsDraining || timelineSeeked) {
          ringsDraining = false;
          drainingRingsClip = undefined;
          recycleRingsAheadOfWindow(headSegIndex);
          recycleRingsBehindWindow(headSegIndex);
        }
        lastActiveRingsClip = incomingRingsClip ? { ...incomingRingsClip } : undefined;
      } else if (
        prevActiveTunnelRings &&
        !timelineSeeked &&
        tunnelClip?.tunnelLightRings !== false &&
        tunnelFadeOpacity > 0.02 &&
        lastActiveRingsIntensity > 0.02 &&
        tunnelPhase !== 'EXITING_TUBE' &&
        tunnelPhase !== 'GLIDING_TO_SPACE' &&
        tunnelPhase !== 'APPROACHING_PORTAL'
      ) {
        const drainDir: 1 | -1 = lastActiveTravelDir;
        const horizonSteps = Math.min(
          36,
          Math.max(26, (TUNNEL_TOTAL_SPAN / Math.max(6, lastActiveRingCount)) * 2.5),
        );
        const minBound =
          drainDir > 0
            ? cameraStep - TUNNEL_RING_STEP_SPACING
            : cameraStep - TUNNEL_RING_STEP_SPACING * 0.25;
        const maxBound = cameraStep + horizonSteps;
        let minVisibleStep = Infinity;
        let maxVisibleStep = -Infinity;
        for (let i = 0; i < rings.length; i++) {
          if (!isRingSlotActive(i, lastActiveRingCount)) continue;
          const rStep = ringGlobalIndices[i] * TUNNEL_RING_STEP_SPACING;
          if (rStep >= minBound && rStep <= maxBound) {
            if (rStep < minVisibleStep) minVisibleStep = rStep;
            if (rStep > maxVisibleStep) maxVisibleStep = rStep;
          }
        }
        if (maxVisibleStep > -Infinity && minVisibleStep < Infinity) {
          ringsDraining = true;
          ringsDrainDir = drainDir;
          ringsDrainCutMinStep = minVisibleStep - 0.01;
          ringsDrainCutMaxStep = maxVisibleStep + 0.01;
          ringsDrainHorizonSteps = horizonSteps;
          drainingRingsClip = lastActiveRingsClip;
        }
      }
      prevActiveTunnelRings = activeEffects.tunnelRings;

      const ringsClip = activeEffects.tunnelRings
        ? incomingRingsClip
        : ringsDraining
          ? drainingRingsClip
          : incomingRingsClip;
      const tunnelMetrics = applyBeatSyncMetrics(
        metrics,
        isClipBeatSynced(tunnelClip),
        beatSyncState,
      );
      const ringsMetrics = applyBeatSyncMetrics(
        metrics,
        isClipBeatSynced(ringsClip),
        beatSyncState,
      );
      const portalsMetrics = applyBeatSyncMetrics(
        metrics,
        isClipBeatSynced(portalsClip),
        beatSyncState,
      );
      const milkyWayClip = clipOverrides?.milkyWaySky;
      const milkyWaySearchSpeed = activeEffects.milkyWaySky
        ? THREE.MathUtils.clamp(milkyWayClip?.milkyWayReactSpeed ?? 1.0, 0.05, 2.0)
        : 1.0;
      const portalPalette = portalsClip?.theme ? THEME_PALETTES[portalsClip.theme] : activePalette;
      const tunnelOverridePalette = tunnelClip?.theme
        ? THEME_PALETTES[tunnelClip.theme]
        : null;
      const ringsOverridePalette = ringsClip?.theme
        ? THEME_PALETTES[ringsClip.theme]
        : null;
      const portalIntensity = portalsClip?.intensity ?? 1.0;
      const portalReactivity = portalsClip?.reactivity ?? 1.0;
      const activePortalCount = THREE.MathUtils.clamp(
        Math.round(portalsClip?.portalCount ?? portalCount),
        1,
        portalCount,
      );
      const portalScale = portalsClip?.portalScale ?? 1.0;
      const portalWaveAmpMult = portalsClip?.portalWaveAmp ?? 1.0;
      const portalWaveSpeedMult = portalsClip?.portalWaveSpeed ?? 1.0;
      const portalSpinMult = portalsClip?.portalSpinSpeed ?? 1.0;
      const portalFloatMult = portalsClip?.portalFloatAmp ?? 1.0;

      const tunnelIntensity = tunnelClip?.intensity ?? 1.0;
      const tunnelReactivity = tunnelClip?.reactivity ?? 1.0;
      const effectiveTunnelRoundness = tunnelClip?.tunnelRoundness ?? DEFAULT_TUNNEL_ROUNDNESS;
      const rawTunnelRadius = tunnelClip?.tunnelRadius ?? ringsClip?.tunnelRadius;
      const effectiveTunnelRadius =
        rawTunnelRadius !== undefined
          ? rawTunnelRadius * (DEFAULT_TUNNEL_RADIUS / 7.5)
          : DEFAULT_TUNNEL_RADIUS;
      currentTunnelRadius = effectiveTunnelRadius;
      const tunnelFlightSpeed =
        (activeEffects.tunnel ? tunnelClip?.tunnelFlightSpeed : ringsClip?.tunnelFlightSpeed) ??
        tunnelClip?.tunnelFlightSpeed ??
        ringsClip?.tunnelFlightSpeed ??
        1.0;
      const tunnelScrollSpeed = tunnelClip?.tunnelScrollSpeed ?? 1.0;
      const effectiveTwistRate =
        tunnelClip?.tunnelTwistRate ?? ringsClip?.tunnelTwistRate ?? 0;
      const effectiveTunnelReverse =
        Boolean(tunnelClip?.tunnelReverse) !== Boolean(triggerReverseFlipped);
      const tunnelDir = effectiveTunnelReverse ? -1 : 1;

      const ringsIntensity = ringsClip?.intensity ?? 1.0;
      const ringsReactivity = ringsClip?.reactivity ?? 1.0;
      const activeRingMorphShapes = resolveRingMorphShapes(
        ringsClip?.ringShape,
        ringsClip?.ringMorphShapes,
      );
      const isRingMorphing = activeRingMorphShapes.length >= 2;
      const ringMorphSpeed = ringsClip?.ringMorphSpeed ?? 1.0;
      const activeRingShape: TunnelRingShape = activeRingMorphShapes[0] ?? 'auto';
      const activeRingCount = THREE.MathUtils.clamp(
        Math.round(ringsClip?.ringCount ?? TUNNEL_RING_COUNT),
        6,
        TUNNEL_RING_COUNT,
      );
      ringThicknessUniform.value = THREE.MathUtils.clamp(ringsClip?.ringThickness ?? 1.0, 0.3, 3.5);
      const effectiveRingReverse =
        Boolean(ringsClip?.ringReverse) !== Boolean(triggerReverseFlipped);
      const ringWaveSpeed = (ringsClip?.ringWaveSpeed ?? 1.0) * (effectiveRingReverse ? -1 : 1);
      const ringDir = ringsDraining ? ringsDrainDir : effectiveRingReverse ? -1 : 1;
      if (activeEffects.tunnelRings) {
        lastActiveRingsIntensity = ringsIntensity;
        lastActiveRingCount = activeRingCount;
        lastActiveTravelDir = (activeEffects.tunnel ? tunnelDir : ringDir) >= 0 ? 1 : -1;
        lastActiveRingFollowTarget = ringsClip?.ringFollowTarget ?? 'none';
      }
      const ringColorMode: TunnelRingColorMode = ringsClip?.ringColorMode ?? 'alternating';
      if (ringsClip?.ringCustomColor) {
        ringCustomColorObj.set(ringsClip.ringCustomColor);
      }

      if (isRingMorphing) {
        lastAppliedRingShape = 'auto';
        const resolveConcreteShape = (
          s: TunnelRingShape,
        ): 'circle' | 'hex' | 'triangle' | 'diamond' =>
          s === 'auto' ? (effectiveTunnelRoundness >= 0.5 ? 'circle' : 'hex') : s;
        const cyclePos =
          (reducedMotion ? 0.35 : elapsed * ringMorphSpeed * 0.65) % activeRingMorphShapes.length;
        const idxA = Math.floor(cyclePos) % activeRingMorphShapes.length;
        const idxB = (idxA + 1) % activeRingMorphShapes.length;
        const rawT = cyclePos - Math.floor(cyclePos);
        const clampedT = Math.max(0, Math.min(1, (rawT - 0.12) / 0.76));
        const smoothT = clampedT * clampedT * (3 - 2 * clampedT);

        const bufA = ringMorphTargets[resolveConcreteShape(activeRingMorphShapes[idxA])];
        const bufB = ringMorphTargets[resolveConcreteShape(activeRingMorphShapes[idxB])];
        const posArr = ringMorphPosAttr.array as Float32Array;
        for (let k = 0; k < posArr.length; k++) {
          posArr[k] = bufA[k] + (bufB[k] - bufA[k]) * smoothT;
        }
        ringMorphPosAttr.needsUpdate = true;
        for (let i = 0; i < rings.length; i++) {
          if (rings[i].geometry !== ringMorphGeo) {
            rings[i].geometry = ringMorphGeo;
          }
        }
      } else {
        const autoRingRoundIdx = Math.round(
          THREE.MathUtils.clamp(effectiveTunnelRoundness, 0, 1) * (ROUNDNESS_LEVELS.length - 1),
        );
        const targetRingGeo =
          activeRingShape === 'auto'
            ? tunnelRingGeoPool[autoRingRoundIdx]
            : ringExtraGeos[activeRingShape];
        if (activeRingShape !== lastAppliedRingShape || rings[0]?.geometry !== targetRingGeo) {
          lastAppliedRingShape = activeRingShape;
          for (let i = 0; i < rings.length; i++) {
            rings[i].geometry = targetRingGeo;
          }
        }
      }

      // Live-sync procedural texture style or custom mapped wall image
      const isImageWall = activeEffects.tunnelTextureStyle === 'image';
      const activeImageClip = tunnelClip?.tunnelImageId !== undefined
        ? tunnelClip
        : portalsClip?.tunnelImageId !== undefined
          ? portalsClip
          : tunnelClip ?? portalsClip;
      const desiredImageTex = isImageWall
        ? tunnelImageCache.resolve(
            activeImageClip?.tunnelImageId,
            customImages,
            (activeImageClip?.tunnelImageRepeatU ?? 8) * TUNNEL_UV_SCALE,
            activeImageClip?.tunnelImageRepeatV ?? 2,
            activeImageClip?.tunnelImageMirror ?? true,
          )
        : null;

      if (
        activeEffects.tunnelTextureStyle !== activeTextureStyle ||
        (isImageWall && desiredImageTex !== activeTunnelImageTex)
      ) {
        activeTextureStyle = activeEffects.tunnelTextureStyle;
        if (isImageWall && desiredImageTex) {
          activeTunnelImageTex = desiredImageTex;
          tunnelSolidMat.map = desiredImageTex;
          tunnelSolidMat.emissiveMap = desiredImageTex;
          tunnelSolidMat.bumpMap = null;
          tunnelSolidMat.roughnessMap = null;
          tunnelSolidMat.metalness = 0.08;
          tunnelSolidMat.roughness = 0.72;
          tunnelSolidMat.needsUpdate = true;
        } else {
          activeTunnelImageTex = null;
          activeTexSet = getProceduralTexSet(activeTextureStyle);
          tunnelSolidMat.map = activeTexSet.albedo;
          tunnelSolidMat.emissiveMap = activeTexSet.emissive;
          tunnelSolidMat.bumpMap = activeTexSet.bump;
          tunnelSolidMat.bumpScale = 0.08;
          tunnelSolidMat.roughnessMap = null;
          tunnelSolidMat.metalness = 0.7;
          tunnelSolidMat.roughness = 0.45;
          tunnelSolidMat.needsUpdate = true;
        }
      }
      if (
        activeEffects.tunnelTextureStyle !== activePortalTextureStyle ||
        (isImageWall && desiredImageTex !== activePortalImageTex)
      ) {
        activePortalTextureStyle = activeEffects.tunnelTextureStyle;
        if (isImageWall && desiredImageTex) {
          activePortalImageTex = desiredImageTex;
          for (let i = 0; i < candidatePortals.length; i++) {
            const pMat = candidatePortals[i].solidTubeMat;
            pMat.map = desiredImageTex;
            pMat.emissiveMap = desiredImageTex;
            pMat.needsUpdate = true;

            const oMat = candidatePortals[i].outerTubeMat;
            oMat.map = desiredImageTex;
            oMat.emissiveMap = desiredImageTex;
            oMat.needsUpdate = true;
          }
        } else {
          activePortalImageTex = null;
          activePortalTexSet = getProceduralTexSet(activePortalTextureStyle);
          for (let i = 0; i < candidatePortals.length; i++) {
            const pMat = candidatePortals[i].solidTubeMat;
            pMat.map = activePortalTexSet.albedo;
            pMat.emissiveMap = activePortalTexSet.emissive;
            pMat.needsUpdate = true;

            const oMat = candidatePortals[i].outerTubeMat;
            oMat.map = activePortalTexSet.albedo;
            oMat.emissiveMap = activePortalTexSet.emissive;
            oMat.needsUpdate = true;
          }
        }
      }

      const desiredTunnelMat = activeEffects.solidTunnel ? tunnelSolidMat : tunnelWireMat;
      if (tunnelMesh.material !== desiredTunnelMat) {
        tunnelMesh.material = desiredTunnelMat;
      }

      if (tunnelDropFlash > 0) {
        tunnelDropFlash = Math.max(0, tunnelDropFlash - delta * 2.1);
      }
      if (tunnelPortalFade > 0) {
        tunnelPortalFade = Math.max(0, tunnelPortalFade - delta * 2.2);
      }

      // Track rhythmic beat interval to keep portal sweeps locked to the music's tempo
      let beatTriggered = false;
      if (isPlaying) {
        timeSinceLastBeat += delta;
        const pulseEnergy = portalsMetrics.bassEnergy * 0.72 + portalsMetrics.midEnergy * 0.28;
        const beatThreshold = Math.max(0.22, portalsMetrics.rollingBassAvg * 1.15);
        if (
          (isClipBeatSynced(portalsClip) && beatSyncState?.beatHit && timeSinceLastBeat > 0.2) ||
          (timeSinceLastBeat > 0.32 &&
            pulseEnergy > beatThreshold &&
            pulseEnergy > prevBeatEnergy + 0.015)
        ) {
          if (timeSinceLastBeat < 1.1) {
            const clampedBeat = THREE.MathUtils.clamp(timeSinceLastBeat, 0.33, 0.85);
            smoothedBeatSec = THREE.MathUtils.lerp(smoothedBeatSec, clampedBeat, 0.28);
          }
          timeSinceLastBeat = 0;
          beatTriggered = true;
        } else if (timeSinceLastBeat > 1.6) {
          smoothedBeatSec = THREE.MathUtils.lerp(smoothedBeatSec, DEFAULT_BEAT_SEC, delta * 0.5);
        }
        prevBeatEnergy = pulseEnergy;
      }

      const portalsEnabled = activeEffects.warpPortals;
      const targetPortalAlpha = !portalsEnabled
        ? 0.0
        : isStarfieldMode ||
            tunnelPhase === 'IN_SPACE' ||
            tunnelPhase === 'GLIDING_TO_SPACE' ||
            tunnelPhase === 'APPROACHING_PORTAL' ||
            tunnelPhase === 'INSIDE_TUNNEL'
          ? 1.0
          : tunnelPortalFade;
      const portalAlphaLambda =
        !isStarfieldMode && tunnelPhase === 'APPROACHING_PORTAL' && diveFastMode ? 8.0 : 3.6;
      universePortalAlpha = THREE.MathUtils.damp(
        universePortalAlpha,
        targetPortalAlpha,
        portalAlphaLambda,
        delta,
      );

      const showPortals =
        portalsEnabled && universePortalAlpha > 0.01 && !pendingStarfieldEntry;
      portalsRoot.visible = showPortals;
      if (showPortals) {
        const freeCruisePortals = isStarfieldMode || tunnelPhase === 'INSIDE_TUNNEL';
        if (freeCruisePortals) {
          spaceCenter.copy(camera.position);
        }
        for (let i = 0; i < candidatePortals.length; i++) {
          const portal = candidatePortals[i];
          const isLocked =
            !isStarfieldMode &&
            (tunnelPhase === 'APPROACHING_PORTAL' ||
              (tunnelPhase === 'INSIDE_TUNNEL' && tunnelPortalFade > 0.01)) &&
            i === lockedPortalIndex;
          const withinPortalCount = i < activePortalCount || isLocked;
          portal.group.visible = withinPortalCount;
          if (!withinPortalCount) continue;

          portal.group.scale.setScalar(isLocked ? 1.0 : portalScale);

          const isInspected =
            !isStarfieldMode &&
            (tunnelPhase === 'IN_SPACE' || tunnelPhase === 'GLIDING_TO_SPACE') &&
            i === inspectedPortalIndex;
          const pulse = 0.85 + 0.15 * Math.sin(elapsed * 3.5 + portal.floatPhase);

          if (freeCruisePortals && !isLocked) {
            portal.basePos.copy(camera.position).addScaledVector(portal.sphereDir, PORTAL_BALL_RADIUS);
          }

          if (!isLocked) {
            portal.group.position
              .copy(portal.basePos)
              .addScaledVector(spaceRight, Math.sin(elapsed * 0.45 + portal.floatPhase) * 3.2 * portalFloatMult)
              .addScaledVector(spaceUp, Math.cos(elapsed * 0.38 + portal.floatPhase) * 2.8 * portalFloatMult)
              .addScaledVector(spaceForward, Math.sin(elapsed * 0.33 + portal.floatPhase * 1.3) * 2.8 * portalFloatMult);
            if (freeCruisePortals) {
              orientPortalToward(portal, camera.position);
            }
          }

          const waveTime = (reducedMotion ? elapsed * 0.25 : elapsed) * portalWaveSpeedMult;
          const waveAmp =
            (reducedMotion ? 0.35 : 1.0 + portalsMetrics.midEnergy * 0.35 * portalReactivity) *
            portalWaveAmpMult *
            (isLocked ? Math.max(0.0, 1.0 - diveProgress * 1.25) : 1.0);
          portal.waveUniforms.uPortalWaveTime.value = waveTime;
          portal.waveUniforms.uPortalWaveAmp.value = waveAmp;

          evalPortalTailWaveOffset(24 / PORTAL_TUBE_LENGTH, waveTime, portal.waveUniforms.uPortalWavePhase.value, waveAmp, _tmpVecA);
          portal.innerRing.position.set(_tmpVecA.x, _tmpVecA.y, -24);
          evalPortalTailWaveOffset(58 / PORTAL_TUBE_LENGTH, waveTime, portal.waveUniforms.uPortalWavePhase.value, waveAmp, _tmpVecA);
          portal.deepRing.position.set(_tmpVecA.x, _tmpVecA.y, -58);
          evalPortalTailWaveOffset(100 / PORTAL_TUBE_LENGTH, waveTime, portal.waveUniforms.uPortalWavePhase.value, waveAmp, _tmpVecA);
          portal.farRing.position.set(_tmpVecA.x, _tmpVecA.y, -100);

          const inspectBoost = isInspected ? 1.0 + 0.38 * inspectionLean : 1.0;
          const ringSpin =
            delta *
            portal.spinSpeed *
            portalSpinMult *
            (isLocked ? 2.2 : isInspected ? 1.0 + 0.65 * inspectionLean : 1.0) *
            (reducedMotion ? 0.25 : 1.0);
          portal.mouthRing.rotation.z += ringSpin;
          portal.innerRing.rotation.z -= ringSpin * 1.25;
          portal.deepRing.rotation.z += ringSpin * 1.5;
          portal.farRing.rotation.z -= ringSpin * 1.75;

          const portalFade =
            tunnelPhase === 'INSIDE_TUNNEL' && !isStarfieldMode
              ? isLocked && tunnelPortalFade > 0.01
                ? tunnelPortalFade
                : universePortalAlpha
              : tunnelPhase === 'APPROACHING_PORTAL' && !isStarfieldMode
                ? isLocked
                  ? 1.0
                  : Math.max(0.0, 1.0 - diveProgress * 1.35) * universePortalAlpha
                : universePortalAlpha;

          resolveProfileColors(
            portalPalette.tunnelHex,
            portalPalette.accentHex,
            portal.profile,
            portalPrimaryColor,
            portalAccentColor,
          );

          const portalPulse = 1 + (pulse - 1) * portalReactivity;

          portal.tubeMat.color.copy(portalPrimaryColor);
          portal.tubeMat.opacity = Math.min(
            1,
            (isLocked ? 0.72 : 0.48) * portalFade * portalIntensity * inspectBoost,
          );

          if (activePortalImageTex) {
            portal.solidTubeMat.emissive.setHex(0xffffff);
            portal.outerTubeMat.emissive.setHex(0xffffff);
          } else {
            portal.solidTubeMat.emissive.copy(portalPrimaryColor);
            portal.outerTubeMat.emissive.copy(portalPrimaryColor);
          }
          portal.solidTubeMat.emissiveIntensity =
            (isLocked ? 1.7 : 1.05) * portalPulse * portalIntensity * inspectBoost;
          portal.solidTubeMat.opacity = Math.min(1, portalFade * portalIntensity);
          portal.outerTubeMat.emissiveIntensity =
            (isLocked ? 1.35 : 0.85) * portalPulse * portalIntensity * inspectBoost;
          portal.outerTubeMat.opacity = Math.min(1, portalFade * 0.26 * portalIntensity);
          const desiredPortalMat = activeEffects.solidTunnel ? portal.solidTubeMat : portal.tubeMat;
          if (portal.tubeMesh.material !== desiredPortalMat) {
            portal.tubeMesh.material = desiredPortalMat;
          }
          portal.outerTubeMesh.visible = activeEffects.solidTunnel && portalFade > 0.005;

          portal.mouthMat.color.copy(portalPrimaryColor);
          portal.mouthMat.emissive.copy(portalPrimaryColor);
          portal.mouthMat.emissiveIntensity =
            (isLocked ? 2.1 : 1.25) * portalPulse * portalIntensity * inspectBoost;
          portal.mouthMat.opacity = Math.min(1, portalFade * portalIntensity);

          portal.innerMat.color.copy(portalAccentColor);
          portal.innerMat.emissive.copy(portalAccentColor);
          portal.innerMat.emissiveIntensity =
            (isLocked ? 1.7 : 1.0) * portalPulse * portalIntensity * inspectBoost;
          portal.innerMat.opacity = Math.min(1, portalFade * 0.72 * portalIntensity);

          portal.deepMat.color.copy(portalPrimaryColor);
          portal.deepMat.emissive.copy(portalPrimaryColor);
          portal.deepMat.emissiveIntensity =
            (isLocked ? 1.2 : 0.78) * portalPulse * portalIntensity * inspectBoost;
          portal.deepMat.opacity = Math.min(1, portalFade * 0.42 * portalIntensity);

          portal.farMat.color.copy(portalAccentColor);
          portal.farMat.emissive.copy(portalAccentColor);
          portal.farMat.emissiveIntensity =
            (isLocked ? 0.85 : 0.52) * portalPulse * portalIntensity * inspectBoost;
          portal.farMat.opacity = Math.min(1, portalFade * 0.18 * portalIntensity);
        }
      }

      let speedMultiplier = 1.0;

      const wallRotEnabled = Boolean(activeEffects.tunnelWallRotation);
      const wallRotSpeed = activeEffects.tunnelWallRotationSpeed ?? 0.8;
      if (activeEffects.tunnel && wallRotEnabled && Math.abs(wallRotSpeed) > 0.0001) {
        const pauseFactor = isPlaying ? 1.0 : 0.35;
        const motionFactor = reducedMotion ? 0.25 : 1.0;
        wallRotationAngle =
          (wallRotationAngle + delta * wallRotSpeed * pauseFactor * motionFactor) %
          (Math.PI * 2);
      }

      const nextPathMode: TunnelPathMode = activeEffects.tunnelPathMode ?? 'auto';
      const nextStraightLength = activeEffects.tunnelStraightLength ?? 28;
      const nextTurnLength = activeEffects.tunnelTurnLength ?? 36;
      const nextTurnDirection = activeEffects.tunnelTurnDirection ?? 0;
      const nextTurnAmount = activeEffects.tunnelTurnAmount ?? 1.0;

      const modeChanged = nextPathMode !== lastAppliedPathConfig.mode;
      const straightDiff = Math.abs(nextStraightLength - lastAppliedPathConfig.straightLength);
      const turnLenDiff = Math.abs(nextTurnLength - lastAppliedPathConfig.turnLength);
      const dirDiff = Math.abs(
        (((nextTurnDirection - lastAppliedPathConfig.turnDirection + 540) % 360) - 180),
      );
      const amountDiff = Math.abs(nextTurnAmount - lastAppliedPathConfig.turnAmount);
      const hasAnyPathDiff =
        modeChanged ||
        (nextPathMode === 'manual' &&
          (straightDiff > 0.01 || turnLenDiff > 0.01 || dirDiff > 0.05 || amountDiff > 0.002));

      if (hasAnyPathDiff) {
        activePathConfig = {
          mode: nextPathMode,
          straightLength: nextStraightLength,
          turnLength: nextTurnLength,
          turnDirection: nextTurnDirection,
          turnAmount: nextTurnAmount,
        };
        activeProfile.pathConfig = { ...activePathConfig };
        pathReseedPending = true;
      }

      if (pathReseedPending) {
        const isForcedTurn = forcedTurnReseed;
        pathReseedPending = false;
        forcedTurnReseed = false;
        pathReseedCooldown = 0;
        lastAppliedPathConfig = { ...activePathConfig };
        const splitStep = Math.max(0.2, cameraStep + 0.025 * TUNNEL_TOTAL_SPAN + 1.5);
        reseedAheadPathSegments(activeProfile, splitStep, modeChanged, isForcedTurn);
        tunnelBuffer.writeAll(
          activeProfile,
          headSegIndex,
          wallRotationAngle,
          effectiveTunnelRoundness,
          effectiveTunnelRadius,
          effectiveTwistRate,
        );
        lastAppliedWallRotation = wallRotationAngle;
        lastAppliedTunnelRoundness = effectiveTunnelRoundness;
        lastAppliedTunnelRadius = effectiveTunnelRadius;
        lastAppliedTunnelTwist = effectiveTwistRate;
        for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
          const rStep = ringGlobalIndices[i] * TUNNEL_RING_STEP_SPACING;
          if (rStep >= splitStep) {
            positionRingAtStep(rings[i], activeProfile, rStep);
          }
        }
      }

      const tunnelControlsCamera = !isStarfieldMode || pendingStarfieldEntry;
      if (tunnelControlsCamera) {
        if (tunnelPhase === 'INSIDE_TUNNEL' && !isStarfieldMode && visualState === 'BREAKDOWN') {
          startTubeExitCut(true);
        } else if (
          tunnelPhase === 'IN_SPACE' &&
          !isStarfieldMode &&
          (visualState === 'TUNNEL' || visualState === 'BUILDUP')
        ) {
          beginPortalApproach(camera, visualState === 'TUNNEL');
        }

        if (tunnelPhase === 'INSIDE_TUNNEL') {
          const activeReactivity = activeEffects.tunnel ? tunnelReactivity : ringsReactivity;
          const activeTravelDir = activeEffects.tunnel ? tunnelDir : ringDir;
          const activeMotionMetrics = activeEffects.tunnel ? tunnelMetrics : ringsMetrics;
          speedMultiplier =
            (1.0 + activeMotionMetrics.bassEnergy * 1.5 * activeReactivity + tunnelDropFlash * 0.9) *
            tunnelFlightSpeed;
          if (visualState === 'BUILDUP') {
            speedMultiplier =
              (1.35 + activeMotionMetrics.midEnergy * 0.7 * activeReactivity) * tunnelFlightSpeed;
          }
          if (reducedMotion) speedMultiplier *= 0.25;

          if (isPlaying) {
            cameraStep += 0.072 * TUNNEL_TOTAL_SPAN * delta * speedMultiplier * activeTravelDir;
            tunnelRollOffset +=
              delta * effectiveTwistRate * (reducedMotion ? 0.15 : 1.0) * activeTravelDir;

            const desiredHeadSeg =
              Math.floor(cameraStep / TUNNEL_SEG_STEP) - TUNNEL_BEHIND_SEGMENTS;
            if (desiredHeadSeg > headSegIndex) {
              tunnelBuffer.advanceTo(
                activeProfile,
                headSegIndex,
                desiredHeadSeg,
                wallRotationAngle,
                effectiveTunnelRoundness,
                effectiveTunnelRadius,
                effectiveTwistRate,
              );
              headSegIndex = desiredHeadSeg;
              tunnelExitUniforms.uWindowStartU.value = headSegIndex / TUNNEL_SEGMENTS;
              if (!ringsDraining) {
                recycleRingsAheadOfWindow(headSegIndex);
              }
              prunePathSegmentsBefore(activeProfile, (headSegIndex - 2) * TUNNEL_SEG_STEP);
            } else if (desiredHeadSeg < headSegIndex) {
              tunnelBuffer.retreatTo(
                activeProfile,
                headSegIndex,
                desiredHeadSeg,
                wallRotationAngle,
                effectiveTunnelRoundness,
                effectiveTunnelRadius,
                effectiveTwistRate,
              );
              headSegIndex = desiredHeadSeg;
              tunnelExitUniforms.uWindowStartU.value = headSegIndex / TUNNEL_SEGMENTS;
              if (!ringsDraining) {
                recycleRingsBehindWindow(headSegIndex);
              }
              prunePathSegmentsAfter(
                activeProfile,
                (headSegIndex + TUNNEL_SEGMENTS + 2) * TUNNEL_SEG_STEP,
              );
            }
          }

          evaluateCameraOnTunnel(cameraStep, 0, _camPos, _targetQuat);
          camera.position.copy(_camPos);
          camera.quaternion.copy(_targetQuat);
        } else if (tunnelPhase === 'EXITING_TUBE') {
          const exitPaceBoost = pendingApproachAfterExit ? 1.65 : 1.0;
          speedMultiplier = (1.15 + metrics.midEnergy * 0.6) * exitPaceBoost;
          if (reducedMotion) speedMultiplier *= 0.25;

          cameraStep +=
            0.115 * TUNNEL_TOTAL_SPAN * activeDelta * exitPaceBoost * (reducedMotion ? 0.3 : 1.0);
          const windowStartStep = headSegIndex * TUNNEL_SEG_STEP;
          const exitSpan = Math.max(0.001, exitCutStep - windowStartStep);
          const exitProgress = Math.max(0, (cameraStep - windowStartStep) / exitSpan);
          const smoothRoll = reducedMotion
            ? 0
            : Math.sin(tunnelRollOffset) * 0.28 * Math.max(0, 1 - exitProgress);

          if (cameraStep < exitCutStep) {
            evaluateCameraOnTunnel(cameraStep, smoothRoll, _camPos, _targetQuat);
            camera.position.copy(_camPos);
            camera.quaternion.copy(_targetQuat);
          } else {
            evaluateCameraOnTunnel(exitCutStep, 0, exitMouthWorldPos, exitMouthQuat);
            camera.position.copy(exitMouthWorldPos);
            camera.quaternion.copy(exitMouthQuat);
            camera.getWorldDirection(exitMouthForward);

            exitGlideTime = 0;
            spaceFlightTime = 0.0;
            spaceFlightUp.set(0, 1, 0).applyQuaternion(exitMouthQuat).normalize();
            setSpaceBasisFromHeading(exitMouthWorldPos, exitMouthForward, PORTAL_BALL_RADIUS);
            if (pendingStarfieldEntry) {
              pendingStarfieldEntry = false;
              tunnelPhase = 'IN_SPACE';
              onEnterSpaceBasis();
              onStarfieldEntryReady?.();
            } else if (pendingApproachAfterExit) {
              const nextFast = pendingApproachAfterExit.fastDive;
              pendingApproachAfterExit = null;
              scatterCandidatePortals();
              initPortalInspection(exitMouthForward);
              onEnterSpaceBasis();
              beginPortalApproach(camera, nextFast);
            } else {
              scatterCandidatePortals();
              initPortalInspection(exitMouthForward);
              onEnterSpaceBasis();
              tunnelPhase = 'GLIDING_TO_SPACE';
            }
          }
        } else if (tunnelPhase === 'GLIDING_TO_SPACE' || tunnelPhase === 'IN_SPACE') {
          speedMultiplier = 0.65 + metrics.midEnergy * 0.6;
          if (reducedMotion) speedMultiplier *= 0.25;

          const flightAdvance = activeDelta * (reducedMotion ? 0.35 : 0.92 + metrics.midEnergy * 0.4);
          spaceFlightTime += flightAdvance;

          if (tunnelPhase === 'GLIDING_TO_SPACE') {
            exitGlideTime += activeDelta * (reducedMotion ? 0.5 : 1.0);
            const glideRatio = Math.min(1.0, exitGlideTime / 2.0);
            const glideEase = smootherstep(glideRatio);

            _tmpVecC
              .copy(exitMouthWorldPos)
              .addScaledVector(exitMouthForward, exitGlideTime * 42);
            camera.position.lerpVectors(_tmpVecC, spaceCenter, glideEase);

            _lookAtPos.copy(candidatePortals[inspectedPortalIndex].group.position);

            _tangent.copy(_lookAtPos).sub(camera.position);
            if (_tangent.lengthSq() > 1e-6) {
              _tangent.normalize();
              _worldUp.copy(spaceFlightUp).addScaledVector(_tangent, -spaceFlightUp.dot(_tangent));
              if (_worldUp.lengthSq() < 1e-5) {
                _worldUp.copy(spaceRight).addScaledVector(_tangent, -spaceRight.dot(_tangent));
              }
              _worldUp.normalize();
              spaceFlightUp.copy(_worldUp);
            }

            _basisMat.lookAt(camera.position, _lookAtPos, spaceFlightUp);
            _targetQuat.setFromRotationMatrix(_basisMat);
            camera.quaternion.copy(exitMouthQuat).slerp(_targetQuat, glideEase);

            if (glideRatio >= 1.0) {
              tunnelPhase = 'IN_SPACE';
              advancePortalTour();
            }
          } else {
            // Stay at the exact center and continuously ease in/out between portals timed to the rhythm
            camera.position.lerp(spaceCenter, 1 - Math.exp(-delta * 8.0));

            inspectionElapsed +=
              activeDelta * (reducedMotion ? 0.45 : 1.0) * milkyWaySearchSpeed;
            const nearBarEnd = inspectionElapsed >= inspectionDuration * 0.88;
            if (inspectionElapsed >= inspectionDuration || (nearBarEnd && beatTriggered)) {
              advancePortalTour();
            }

            const cycleT = Math.min(1, inspectionElapsed / Math.max(0.001, inspectionDuration));
            const moveT = smootherstep(cycleT);
            const targetLean = Math.pow(Math.cos(cycleT * Math.PI), 2);
            inspectionLean = THREE.MathUtils.damp(inspectionLean, targetLean, 7.0, delta);

            _sphereDirA
              .copy(candidatePortals[prevInspectedPortalIndex].group.position)
              .sub(camera.position)
              .normalize();
            _sphereDirB
              .copy(candidatePortals[inspectedPortalIndex].group.position)
              .sub(camera.position)
              .normalize();
            _inspectDir.copy(_sphereDirA).lerp(_sphereDirB, moveT);
            if (_sphereDirA.dot(_sphereDirB) < -0.94) {
              _inspectDir.addScaledVector(spaceUp, Math.sin(moveT * Math.PI) * 0.28);
            }
            if (_inspectDir.lengthSq() < 1e-5) {
              _inspectDir.copy(_sphereDirB);
            }
            _inspectDir.normalize();
            _lookAtPos.copy(camera.position).addScaledVector(_inspectDir, PORTAL_BALL_RADIUS);

            // Parallel-transport camera Up for gimbal-lock-free 3D pivoting from the center
            _tangent.copy(_lookAtPos).sub(camera.position);
            if (_tangent.lengthSq() > 1e-6) {
              _tangent.normalize();
              _worldUp.copy(spaceFlightUp).addScaledVector(_tangent, -spaceFlightUp.dot(_tangent));
              if (_worldUp.lengthSq() < 1e-5) {
                _worldUp.copy(spaceRight).addScaledVector(_tangent, -spaceRight.dot(_tangent));
              }
              _worldUp.normalize();
              spaceFlightUp.copy(_worldUp);
            }

            _basisMat.lookAt(camera.position, _lookAtPos, spaceFlightUp);
            _targetQuat.setFromRotationMatrix(_basisMat);
            const lookSlerpRate = 2.0 + 12.0 * milkyWaySearchSpeed;
            camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-delta * lookSlerpRate));
          }
        } else if (tunnelPhase === 'APPROACHING_PORTAL') {
          const approachRate = diveFastMode
            ? 1.38 + metrics.midEnergy * 0.52
            : 0.48 + metrics.midEnergy * 0.45;
          diveProgress = Math.min(
            1.0,
            diveProgress + activeDelta * approachRate * (reducedMotion ? 0.5 : 1.0),
          );

          speedMultiplier = 1.6 + diveProgress * 2.1 + metrics.midEnergy * 0.8;
          if (reducedMotion) speedMultiplier *= 0.25;

          evaluateCameraOnTunnel(INITIAL_CAMERA_STEP, 0, diveTargetPos, _targetQuat);

          if (approachUsesPortal) {
            const lockedPortal = candidatePortals[lockedPortalIndex];
            _portalOut.set(0, 0, 1).applyQuaternion(lockedPortal.group.quaternion).normalize();
          } else {
            _portalOut.set(0, 0, 1).applyQuaternion(tunnelGroup.quaternion).normalize();
          }
          _portalIn.copy(_portalOut).negate();

          const dist = diveStartPos.distanceTo(diveTargetPos);
          const handleLen = Math.max(14, Math.min(85, dist * 0.38));
          diveCtrl1.copy(diveStartPos).addScaledVector(diveStartForward, handleLen);
          diveCtrl2.copy(diveTargetPos).addScaledVector(_portalOut, handleLen);

          const posT = Math.pow(diveProgress, 1.32);
          evalCubicBezier(diveStartPos, diveCtrl1, diveCtrl2, diveTargetPos, posT, _tmpVecD);
          camera.position.copy(_tmpVecD);

          const orientT = smootherstep(Math.min(1.0, diveProgress * 1.15));
          camera.quaternion.copy(diveStartQuat).slerp(_targetQuat, orientT);

          if (diveProgress >= 1.0) {
            camera.position.copy(diveTargetPos);
            camera.quaternion.copy(_targetQuat);
            cameraStep = INITIAL_CAMERA_STEP;
            tunnelPhase = 'INSIDE_TUNNEL';
            tunnelPortalFade = approachUsesPortal ? 1.0 : 0.0;
            tunnelDropFlash = visualState === 'TUNNEL' ? 1.0 : 0.35;
          }
        }
      }

      const baseFov =
        tunnelPhase === 'APPROACHING_PORTAL'
          ? 74 + (reducedMotion ? 0 : diveProgress * 16)
          : tunnelPhase === 'IN_SPACE' || tunnelPhase === 'GLIDING_TO_SPACE'
            ? 74 + (reducedMotion ? 0 : metrics.midEnergy * 6 - inspectionLean * 4.5)
            : 65 + (reducedMotion ? 0 : metrics.bassEnergy * 12 + tunnelDropFlash * 10);

      const overlayInSpace =
        (isStarfieldMode && !pendingStarfieldEntry) ||
        tunnelPhase === 'IN_SPACE';

      const baseLinePalette = tunnelClip || !overlayInSpace ? tunnelPalette : activePalette;
      tunnelPrimaryColor.setHex(baseLinePalette.tunnelHex);
      tunnelAccentColor.setHex(baseLinePalette.accentHex);

      const isExitingOrGliding =
        tunnelPhase === 'EXITING_TUBE' || tunnelPhase === 'GLIDING_TO_SPACE';
      if (tunnelPhase === 'INSIDE_TUNNEL' || tunnelPhase === 'APPROACHING_PORTAL') {
        lastActiveWantTube = activeEffects.tunnel;
        lastActiveWantRings = activeEffects.tunnelRings;
        lastActiveSolidTunnel = activeEffects.solidTunnel;
      }

      const wantTubeMesh =
        activeEffects.tunnel || (isExitingOrGliding && exitingTunnelActive && exitingHasTube);
      let wantRingGroup =
        activeEffects.tunnelRings ||
        ringsDraining ||
        (isExitingOrGliding && exitingTunnelActive && exitingHasRings);
      const useSolidTunnelMat = isExitingOrGliding && exitingTunnelActive && !activeEffects.tunnel
        ? exitingSolidTunnel
        : activeEffects.solidTunnel;
      const desiredTunnelMatLive = useSolidTunnelMat ? tunnelSolidMat : tunnelWireMat;
      if (tunnelMesh.material !== desiredTunnelMatLive) {
        tunnelMesh.material = desiredTunnelMatLive;
      }

      let anyTunnelVisual = wantTubeMesh || wantRingGroup;

      if (overlayInSpace && anyTunnelVisual && isPlaying) {
        const overlayDir = activeEffects.tunnel ? tunnelDir : ringDir;
        cameraStep +=
          0.072 * TUNNEL_TOTAL_SPAN * delta * speedMultiplier * tunnelFlightSpeed * overlayDir;
        const desiredHeadSeg =
          Math.floor(cameraStep / TUNNEL_SEG_STEP) - TUNNEL_BEHIND_SEGMENTS;
        if (desiredHeadSeg > headSegIndex) {
          tunnelBuffer.advanceTo(
            activeProfile,
            headSegIndex,
            desiredHeadSeg,
            wallRotationAngle,
            effectiveTunnelRoundness,
            effectiveTunnelRadius,
            effectiveTwistRate,
          );
          headSegIndex = desiredHeadSeg;
          tunnelExitUniforms.uWindowStartU.value = headSegIndex / TUNNEL_SEGMENTS;
          if (!ringsDraining) {
            recycleRingsAheadOfWindow(headSegIndex);
          }
          prunePathSegmentsBefore(activeProfile, (headSegIndex - 2) * TUNNEL_SEG_STEP);
        } else if (desiredHeadSeg < headSegIndex) {
          tunnelBuffer.retreatTo(
            activeProfile,
            headSegIndex,
            desiredHeadSeg,
            wallRotationAngle,
            effectiveTunnelRoundness,
            effectiveTunnelRadius,
            effectiveTwistRate,
          );
          headSegIndex = desiredHeadSeg;
          tunnelExitUniforms.uWindowStartU.value = headSegIndex / TUNNEL_SEGMENTS;
          if (!ringsDraining) {
            recycleRingsBehindWindow(headSegIndex);
          }
          prunePathSegmentsAfter(
            activeProfile,
            (headSegIndex + TUNNEL_SEGMENTS + 2) * TUNNEL_SEG_STEP,
          );
        }
      }

      if (ringsDraining) {
        const effectiveDrainDir = activeEffects.tunnel ? tunnelDir : ringsDrainDir;
        const drainComplete =
          effectiveDrainDir > 0
            ? cameraStep > ringsDrainCutMaxStep + TUNNEL_RING_STEP_SPACING * 1.5
            : ringsDrainCutMinStep > cameraStep + ringsDrainHorizonSteps;
        if (drainComplete) {
          ringsDraining = false;
          drainingRingsClip = undefined;
          wantRingGroup =
            activeEffects.tunnelRings ||
            (isExitingOrGliding && exitingTunnelActive && exitingHasRings);
          anyTunnelVisual = wantTubeMesh || wantRingGroup;
        }
      }

      if (
        wantTubeMesh &&
        (Math.abs(wallRotationAngle - lastAppliedWallRotation) > 1e-5 ||
          Math.abs(effectiveTunnelRoundness - lastAppliedTunnelRoundness) > 1e-4 ||
          Math.abs(effectiveTunnelRadius - lastAppliedTunnelRadius) > 1e-3 ||
          Math.abs(effectiveTwistRate - lastAppliedTunnelTwist) > 1e-4)
      ) {
        tunnelBuffer.applyWallRotation(
          activeProfile,
          wallRotationAngle,
          effectiveTunnelRoundness,
          effectiveTunnelRadius,
          effectiveTwistRate,
        );
        lastAppliedWallRotation = wallRotationAngle;
        lastAppliedTunnelRoundness = effectiveTunnelRoundness;
        lastAppliedTunnelRadius = effectiveTunnelRadius;
        lastAppliedTunnelTwist = effectiveTwistRate;
      }

      let targetTunnelOpacity = 0.0;
      if (anyTunnelVisual) {
        if (tunnelPhase === 'GLIDING_TO_SPACE') {
          targetTunnelOpacity = Math.max(0, 1.0 - exitGlideTime / 0.85) * 0.55;
        } else if (overlayInSpace) {
          targetTunnelOpacity = 0.92;
        } else if (tunnelPhase === 'INSIDE_TUNNEL') {
          targetTunnelOpacity = Math.min(0.96, 0.92 + tunnelDropFlash * 0.04);
        } else if (tunnelPhase === 'EXITING_TUBE') {
          targetTunnelOpacity = 0.86;
        } else if (tunnelPhase === 'APPROACHING_PORTAL') {
          targetTunnelOpacity = Math.pow(diveProgress, 0.75) * 0.92;
        }
      }
      const tunnelOpacityLambda =
        tunnelPhase === 'GLIDING_TO_SPACE'
          ? 7.2
          : tunnelPhase === 'APPROACHING_PORTAL'
            ? 8.5
            : 5.2;
      tunnelFadeOpacity = THREE.MathUtils.damp(
        tunnelFadeOpacity,
        targetTunnelOpacity,
        tunnelOpacityLambda,
        delta,
      );

      if (
        exitingTunnelActive &&
        (tunnelPhase === 'IN_SPACE' || (tunnelPhase === 'GLIDING_TO_SPACE' && tunnelFadeOpacity <= 0.015))
      ) {
        exitingTunnelActive = false;
        exitingHasTube = false;
        exitingHasRings = false;
        exitMouthRing.visible = false;
      }

      tunnelGroup.visible = anyTunnelVisual && tunnelFadeOpacity > 0.01;
      tunnelMesh.visible = wantTubeMesh;
      ringGroup.visible = wantRingGroup;

      const colorMode: TunnelColorMode =
        tunnelClip?.tunnelColorMode ??
        (tunnelClip?.tunnelPrimaryColor ||
        tunnelClip?.tunnelAccentColor ||
        tunnelClip?.tunnelWallBaseColor
          ? 'custom'
          : 'theme');
      const hueShiftDeg = tunnelClip?.tunnelHueShift ?? 0;
      const hueShiftTurns = hueShiftDeg / 360;
      const cycleSpeed = tunnelClip?.tunnelColorCycleSpeed ?? 1.0;

      if (isExitingOrGliding && exitingTunnelActive && !activeEffects.tunnel) {
        resolvedPrimaryScratch.copy(exitingPrimaryColor);
        resolvedAccentScratch.copy(exitingAccentColor);
        resolvedWallBaseScratch.setHex(0xffffff);
      } else {
        if (colorMode === 'theme' && !tunnelClip?.tunnelPrimaryColor) {
          if (tunnelOverridePalette) {
            resolvedPrimaryScratch.setHex(tunnelOverridePalette.tunnelHex);
          } else {
            resolvedPrimaryScratch.copy(tunnelPrimaryColor);
          }
        } else if (tunnelClip?.tunnelPrimaryColor) {
          resolvedPrimaryScratch.set(tunnelClip.tunnelPrimaryColor);
        } else if (tunnelOverridePalette) {
          resolvedPrimaryScratch.setHex(tunnelOverridePalette.tunnelHex);
        } else {
          resolvedPrimaryScratch.copy(tunnelPrimaryColor);
        }

        if (colorMode === 'theme' && !tunnelClip?.tunnelAccentColor) {
          if (tunnelOverridePalette) {
            resolvedAccentScratch.setHex(tunnelOverridePalette.accentHex);
          } else {
            resolvedAccentScratch.copy(tunnelAccentColor);
          }
        } else if (tunnelClip?.tunnelAccentColor) {
          resolvedAccentScratch.set(tunnelClip.tunnelAccentColor);
        } else if (tunnelOverridePalette) {
          resolvedAccentScratch.setHex(tunnelOverridePalette.accentHex);
        } else {
          resolvedAccentScratch.copy(tunnelAccentColor);
        }

        if (tunnelClip?.tunnelWallBaseColor) {
          resolvedWallBaseScratch.set(tunnelClip.tunnelWallBaseColor);
        } else {
          resolvedWallBaseScratch.setHex(0xffffff);
        }

        if (Math.abs(hueShiftDeg) > 0.01) {
          resolvedPrimaryScratch.offsetHSL(hueShiftTurns, 0, 0);
          resolvedAccentScratch.offsetHSL(hueShiftTurns, 0, 0);
          if (tunnelClip?.tunnelWallBaseColor) {
            resolvedWallBaseScratch.offsetHSL(hueShiftTurns, 0, 0);
          }
        }
      }

      if (colorMode === 'reactive') {
        const targetMix = THREE.MathUtils.clamp(
          tunnelMetrics.bassEnergy * 0.78 * tunnelReactivity +
            tunnelDropFlash * 0.65 +
            tunnelMetrics.midEnergy * 0.25,
          0,
          1,
        );
        reactiveColorMix = THREE.MathUtils.damp(reactiveColorMix, targetMix, 10, delta);
        resolvedPrimaryScratch.lerp(resolvedAccentScratch, reactiveColorMix);
        tunnelExitUniforms.uColorMode.value = 0.0;
      } else if (colorMode === 'gradient') {
        if (isPlaying && !reducedMotion) {
          tunnelColorPhase = (tunnelColorPhase + activeDelta * 0.22 * cycleSpeed) % 1000;
        }
        tunnelExitUniforms.uColorMode.value = 1.0;
        tunnelExitUniforms.uPrimaryColor.value.copy(resolvedPrimaryScratch);
        tunnelExitUniforms.uAccentColor.value.copy(resolvedAccentScratch);
        tunnelExitUniforms.uColorPhase.value = tunnelColorPhase;
      } else if (colorMode === 'rainbow') {
        if (isPlaying && !reducedMotion) {
          tunnelColorPhase = (tunnelColorPhase + activeDelta * 0.35 * cycleSpeed) % 1000;
        }
        tunnelExitUniforms.uColorMode.value = 2.0;
        tunnelExitUniforms.uColorPhase.value = tunnelColorPhase;
        tunnelExitUniforms.uHueShift.value = hueShiftTurns;
        resolvedPrimaryScratch.setHSL(
          (((0.15 - tunnelColorPhase + hueShiftTurns) % 1) + 1) % 1,
          0.95,
          0.55,
        );
      } else {
        tunnelExitUniforms.uColorMode.value = 0.0;
      }

      const resolvedTunnelPrimary = resolvedPrimaryScratch;
      const resolvedTunnelAccent = resolvedAccentScratch;

      tunnelWireMat.opacity = Math.min(1, tunnelFadeOpacity * 0.78 * tunnelIntensity);
      tunnelWireMat.color.copy(resolvedTunnelPrimary);

      if (wantTubeMesh && useSolidTunnelMat) {
        const imgBrightness = THREE.MathUtils.clamp(
          tunnelClip?.tunnelImageBrightness ?? 1.0,
          0.2,
          2.5,
        );
        const emissiveGain = activeTunnelImageTex
          ? (0.78 + tunnelMetrics.bassEnergy * 0.48 * tunnelReactivity + tunnelDropFlash * 0.65) *
            imgBrightness *
            tunnelIntensity
          : (1.0 + tunnelMetrics.bassEnergy * 0.9 * tunnelReactivity + tunnelDropFlash * 1.0) *
            tunnelIntensity;
        tunnelSolidMat.opacity = Math.min(0.98, tunnelFadeOpacity * tunnelIntensity);
        tunnelSolidMat.color.copy(resolvedWallBaseScratch);
        if (activeTunnelImageTex && colorMode === 'theme' && !tunnelClip?.tunnelPrimaryColor) {
          tunnelSolidMat.emissive.setHex(0xffffff);
        } else {
          tunnelSolidMat.emissive.copy(resolvedTunnelPrimary);
        }
        tunnelSolidMat.emissiveIntensity = emissiveGain;
        tunnelExitUniforms.uEmissiveGain.value = emissiveGain;
        if (isPlaying && !reducedMotion) {
          textureScrollU =
            (textureScrollU -
              delta * (0.28 + tunnelMetrics.bassEnergy * 0.45) * tunnelScrollSpeed * tunnelDir) %
            2;
          if (activeTunnelImageTex) {
            activeTunnelImageTex.offset.x = textureScrollU;
          } else {
            activeTexSet.albedo.offset.x = textureScrollU;
            activeTexSet.emissive.offset.x = textureScrollU;
            activeTexSet.bump.offset.x = textureScrollU;
            activeTexSet.roughness.offset.x = textureScrollU;
          }
          if (activePortalImageTex && activePortalImageTex !== activeTunnelImageTex) {
            activePortalImageTex.offset.x = textureScrollU;
          } else if (!activePortalImageTex && activePortalTexSet !== activeTexSet) {
            activePortalTexSet.albedo.offset.x = textureScrollU;
            activePortalTexSet.emissive.offset.x = textureScrollU;
          }
        }
      } else if (activeEffects.warpPortals && activeEffects.solidTunnel && isPlaying && !reducedMotion) {
        textureScrollU =
          (textureScrollU -
            delta * (0.28 + portalsMetrics.bassEnergy * 0.45) * tunnelScrollSpeed * tunnelDir) %
          2;
        if (activePortalImageTex) {
          activePortalImageTex.offset.x = textureScrollU;
        } else {
          activePortalTexSet.albedo.offset.x = textureScrollU;
          activePortalTexSet.emissive.offset.x = textureScrollU;
        }
      }

      const isExiting =
        (pendingStarfieldEntry && tunnelPhase === 'EXITING_TUBE') ||
        (!isStarfieldMode && (tunnelPhase === 'EXITING_TUBE' || tunnelPhase === 'GLIDING_TO_SPACE'));
      const localCameraU = (cameraStep - headSegIndex * TUNNEL_SEG_STEP) / TUNNEL_TOTAL_SPAN;
      let targetExitBlur = 0.0;
      if (isExiting) {
        if (tunnelPhase === 'EXITING_TUBE') {
          const remaining = Math.max(0, exitCutU - localCameraU);
          const approach = THREE.MathUtils.clamp(1.0 - remaining / 0.11, 0, 1);
          targetExitBlur = smootherstep(approach);
        } else {
          const release = smootherstep(Math.max(0, (exitGlideTime - 0.35) / 1.85));
          targetExitBlur = Math.max(0, 1.0 - release);
        }
      }
      tunnelExitBlur = THREE.MathUtils.damp(
        tunnelExitBlur,
        targetExitBlur,
        isStarfieldMode && !pendingStarfieldEntry ? 3.8 : 6.2,
        delta,
      );
      tunnelExitFeather = THREE.MathUtils.damp(
        tunnelExitFeather,
        isExiting ? 1.0 : 0.0,
        7.5,
        delta,
      );
      tunnelEntryFeather = THREE.MathUtils.damp(
        tunnelEntryFeather,
        tunnelPhase === 'APPROACHING_PORTAL' ? 1.0 : 0.0,
        8.5,
        delta,
      );
      tunnelExitUniforms.uExitCutU.value = exitCutU;
      tunnelExitUniforms.uExitFeather.value = tunnelExitFeather;
      tunnelExitUniforms.uWindowStartU.value = headSegIndex / TUNNEL_SEGMENTS;
      tunnelExitUniforms.uEntryFeather.value = tunnelEntryFeather;

      const targetExpand =
        tunnelPhase === 'INSIDE_TUNNEL' || overlayInSpace
          ? 1.0
          : tunnelPhase === 'EXITING_TUBE'
            ? 1.0 + Math.max(0, (localCameraU - (exitCutU - 0.06)) / 0.06) * 0.18
            : tunnelPhase === 'APPROACHING_PORTAL'
              ? THREE.MathUtils.lerp(1.18, 1.0, diveProgress)
              : 1.24;
      ringExpandFactor = THREE.MathUtils.damp(ringExpandFactor, targetExpand, 5.5, delta);

      const showEntryMouth =
        tunnelGroup.visible &&
        tunnelPhase === 'APPROACHING_PORTAL' &&
        !approachUsesPortal &&
        (wantTubeMesh || wantRingGroup);
      entryMouthRing.visible = showEntryMouth;
      if (showEntryMouth) {
        const entryPulse = 1.0 + Math.sin(elapsed * 7.5) * 0.05;
        entryMouthRing.scale.setScalar(effectiveTunnelRadius * 1.06 * entryPulse * ringExpandFactor);
        entryMouthMat.color.copy(resolvedTunnelPrimary);
        entryMouthMat.emissive.copy(resolvedTunnelPrimary);
        entryMouthMat.opacity = Math.min(1, tunnelFadeOpacity * 0.85 * (1.0 - diveProgress * 0.45));
      }

      if (tunnelGroup.visible && ringGroup.visible) {
        const featherStart = Math.max(0, exitCutU - 0.16);
        const windowStartStep = headSegIndex * TUNNEL_SEG_STEP;
        let anyDrainRingVisible = false;
        const effectiveDrainDir = activeEffects.tunnel ? tunnelDir : ringsDrainDir;
        for (let idx = 0; idx < rings.length; idx++) {
          const ring = rings[idx];
          const activeSlot = isRingSlotActive(idx, activeRingCount);
          if (!activeSlot) {
            ring.visible = false;
            continue;
          }
          const ringId = ringGlobalIndices[idx];
          const ringStep = ringId * TUNNEL_RING_STEP_SPACING;
          if (ringsDraining) {
            const withinDrainBounds =
              ringStep >= ringsDrainCutMinStep &&
              ringStep <= ringsDrainCutMaxStep &&
              (effectiveDrainDir > 0
                ? ringStep >= cameraStep - TUNNEL_RING_STEP_SPACING * 1.5
                : ringStep <= cameraStep + ringsDrainHorizonSteps);
            if (!withinDrainBounds) {
              ring.visible = false;
              continue;
            }
            ring.visible = true;
            anyDrainRingVisible = true;
          } else if (tunnelPhase !== 'EXITING_TUBE') {
            ring.visible = true;
          } else if (!ring.visible) {
            continue;
          }
          const baseWave = Math.sin(ringId * 0.5 + elapsed * 5.0 * ringWaveSpeed) * 0.07;
          const scale =
            effectiveTunnelRadius *
            0.96 *
            (1.0 +
              baseWave +
              ringsMetrics.bassEnergy * 0.24 * ringsReactivity * Math.max(0.45, stateProgress) +
              tunnelDropFlash * 0.14) *
            ringExpandFactor;
          ring.scale.setScalar(scale);

          const u = (ringId * TUNNEL_RING_STEP_SPACING - windowStartStep) / TUNNEL_TOTAL_SPAN;
          const uT = THREE.MathUtils.clamp((u - featherStart) / Math.max(0.001, exitCutU - featherStart), 0, 1);
          const ringExitFeather = 1.0 - uT * uT * (3.0 - 2.0 * uT) * tunnelExitFeather;
          const ringEntryT = THREE.MathUtils.clamp(u / 0.08, 0, 1);
          const ringEntryFeather = THREE.MathUtils.lerp(1.0, ringEntryT * ringEntryT * (3.0 - 2.0 * ringEntryT), tunnelEntryFeather);
          const ringFeather = ringExitFeather * ringEntryFeather;

          const mat = ring.material;
          mat.opacity = Math.min(
            1,
            tunnelFadeOpacity *
              (0.55 + 0.45 * Math.sin(ringId + elapsed * 3.0 * ringWaveSpeed)) *
              ringFeather *
              ringsIntensity,
          );
          mat.emissiveIntensity =
            (0.9 + tunnelDropFlash * 1.35 * ringsReactivity) *
            (0.35 + 0.65 * ringFeather) *
            ringsIntensity;

          if (ringColorMode === 'custom') {
            mat.color.copy(ringCustomColorObj);
          } else if (ringColorMode === 'primary') {
            if (ringsOverridePalette) {
              mat.color.setHex(ringsOverridePalette.tunnelHex);
            } else {
              mat.color.copy(resolvedTunnelPrimary);
            }
          } else if (ringColorMode === 'accent') {
            if (ringsOverridePalette) {
              mat.color.setHex(ringsOverridePalette.accentHex);
            } else {
              mat.color.copy(resolvedTunnelAccent);
            }
          } else if (ringsOverridePalette) {
            mat.color.setHex(
              ringId % 2 === 0 ? ringsOverridePalette.tunnelHex : ringsOverridePalette.accentHex,
            );
          } else {
            mat.color.copy(ringId % 2 === 0 ? resolvedTunnelPrimary : resolvedTunnelAccent);
          }
          mat.emissive.copy(mat.color);
        }

        if (ringsDraining && !anyDrainRingVisible) {
          ringsDraining = false;
          drainingRingsClip = undefined;
          ringGroup.visible = false;
          if (!wantTubeMesh) {
            tunnelGroup.visible = false;
          }
        }

        if (exitMouthRing.visible) {
          const mouthPulse = 1.0 + Math.sin(elapsed * 8.0) * 0.05;
          exitMouthRing.scale.setScalar(
            activeProfile.radius * 1.08 * mouthPulse * ringExpandFactor,
          );
          exitMouthMat.color.copy(resolvedTunnelAccent);
          exitMouthMat.emissive.copy(resolvedTunnelAccent);
          exitMouthMat.opacity = Math.min(1, tunnelFadeOpacity * 0.55) * (1.0 - tunnelExitBlur * 0.78);
          if (tunnelFadeOpacity < 0.02 && tunnelPhase === 'IN_SPACE') {
            exitMouthRing.visible = false;
          }
        }
      } else if (exitMouthRing.visible) {
        const mouthPulse = 1.0 + Math.sin(elapsed * 8.0) * 0.05;
        exitMouthRing.scale.setScalar(
          activeProfile.radius * 1.08 * mouthPulse * ringExpandFactor,
        );
        exitMouthMat.color.copy(resolvedTunnelAccent);
        exitMouthMat.emissive.copy(resolvedTunnelAccent);
        exitMouthMat.opacity = Math.min(1, tunnelFadeOpacity * 0.55) * (1.0 - tunnelExitBlur * 0.78);
        if (tunnelFadeOpacity < 0.02 && tunnelPhase === 'IN_SPACE') {
          exitMouthRing.visible = false;
        }
      }

      return {
        phase: tunnelPhase,
        fadeOpacity: wantTubeMesh ? tunnelFadeOpacity : 0,
        ringsActive: tunnelGroup.visible && ringGroup.visible,
        dropFlash: tunnelDropFlash,
        diveProgress,
        speedMultiplier,
        baseFov,
        exitGlideTime,
        exitBlur: wantTubeMesh ? tunnelExitBlur : 0,
        isPendingStarfieldEntry: pendingStarfieldEntry,
        primaryColor: resolvedTunnelPrimary,
        accentColor: resolvedTunnelAccent,
      };
    },

    alignOverlayToCamera(camera) {
      const clampedStep = cameraStep;
      const lookStep = clampedStep + 0.025 * TUNNEL_TOTAL_SPAN;
      evalTunnelPoint(activeProfile, clampedStep, _camPos);
      evalTunnelPoint(activeProfile, lookStep, _lookAtPos);
      evalTunnelFrame(activeProfile, clampedStep, _normal, _binormal, _tangent);
      _basisMat.lookAt(_camPos, _lookAtPos, _binormal);
      _targetQuat.setFromRotationMatrix(_basisMat).invert();

      tunnelGroup.quaternion.copy(camera.quaternion).multiply(_targetQuat);
      _tmpVecA.copy(_camPos).applyQuaternion(tunnelGroup.quaternion);
      tunnelGroup.position.copy(camera.position).sub(_tmpVecA);
    },

    applyRingFollowGuide({ followTarget, cloudGuide, cityGuide, planeGuide }) {
      const effectiveTarget: TunnelRingFollowTarget = ringsDraining
        ? lastActiveRingFollowTarget
        : followTarget;

      let resolvedTarget: 'cloudFlythrough' | 'cityFlythrough' | 'plane3d' | null = null;
      if (effectiveTarget === 'cloudFlythrough') {
        if (cloudGuide?.active) resolvedTarget = 'cloudFlythrough';
      } else if (effectiveTarget === 'cityFlythrough') {
        if (cityGuide?.active) resolvedTarget = 'cityFlythrough';
      } else if (effectiveTarget === 'plane3d') {
        if (planeGuide?.active) resolvedTarget = 'plane3d';
      } else if (effectiveTarget === 'auto') {
        if (cloudGuide?.active) {
          resolvedTarget = 'cloudFlythrough';
        } else if (cityGuide?.active) {
          resolvedTarget = 'cityFlythrough';
        } else if (planeGuide?.active) {
          resolvedTarget = 'plane3d';
        }
      }

      if (!resolvedTarget || !tunnelGroup.visible || !ringGroup.visible) {
        if (ringsFollowingExternal) {
          ringGroup.position.set(0, 0, 0);
          ringGroup.quaternion.identity();
          for (let i = 0; i < TUNNEL_RING_COUNT; i++) {
            positionRingAtStep(rings[i], activeProfile, ringGlobalIndices[i] * TUNNEL_RING_STEP_SPACING);
          }
          ringsFollowingExternal = false;
        }
        return;
      }

      ringsFollowingExternal = true;

      // Cancel tunnelGroup's world transform on ringGroup so rings position directly in world space
      _invTunnelQuat.copy(tunnelGroup.quaternion).invert();
      ringGroup.quaternion.copy(_invTunnelQuat);
      ringGroup.position.copy(tunnelGroup.position).negate().applyQuaternion(_invTunnelQuat);

      const corridorSpan =
        resolvedTarget === 'cityFlythrough'
          ? 280
          : resolvedTarget === 'cloudFlythrough'
            ? 205
            : 190;
      const farFadeStart =
        resolvedTarget === 'cloudFlythrough' ? corridorSpan * 0.54 : corridorSpan * 0.68;
      const radiusScale =
        resolvedTarget === 'cloudFlythrough'
          ? 1.12
          : resolvedTarget === 'cityFlythrough'
            ? 0.95
            : 0.85;

      for (let idx = 0; idx < rings.length; idx++) {
        const ring = rings[idx];
        if (!ring.visible) continue;

        const stepAhead = ringGlobalIndices[idx] * TUNNEL_RING_STEP_SPACING - cameraStep;
        const aheadDist = stepAhead * TUNNEL_STEP_Z;
        if (aheadDist < -8 || aheadDist > corridorSpan) {
          ring.visible = false;
          continue;
        }

        let sampled = false;
        if (resolvedTarget === 'cloudFlythrough' && cloudGuide) {
          sampled = cloudGuide.sampleAhead(
            aheadDist,
            _followPos,
            _followFwd,
            _followRight,
            _followUp,
          );
          if (sampled) {
            ring.scale.multiplyScalar(radiusScale);
          }
        } else if (resolvedTarget === 'cityFlythrough' && cityGuide) {
          sampled = cityGuide.sampleAhead(
            Math.max(0, aheadDist),
            0,
            0,
            _followPos,
            _followFwd,
            _followRight,
            _followUp,
          );
          if (sampled) {
            if (aheadDist < 0) {
              _followPos.addScaledVector(_followFwd, aheadDist);
            }
            const maxCityScale = Math.max(2.5, cityGuide.avenueHalfWidth * 0.72);
            ring.scale.setScalar(Math.min(ring.scale.x * radiusScale, maxCityScale));
          }
        } else if (resolvedTarget === 'plane3d' && planeGuide) {
          sampled = planeGuide.sampleSurface(
            Math.max(0, aheadDist),
            0,
            _followPos,
            _followFwd,
            _followRight,
            _followUp,
          );
          if (sampled) {
            if (aheadDist < 0) {
              _followPos.addScaledVector(_followFwd, aheadDist);
            }
            ring.scale.multiplyScalar(radiusScale);
            const lift = planeGuide.mirror
              ? planeGuide.elevation
              : Math.max(ring.scale.x * 1.15, planeGuide.elevation * 0.85);
            _followPos.addScaledVector(_followUp, lift);
          }
        }

        if (!sampled) {
          ring.visible = false;
          continue;
        }

        _tmpVecC.copy(_followFwd).negate();
        _basisMat.makeBasis(_followRight, _followUp, _tmpVecC);
        ring.position.copy(_followPos);
        ring.quaternion.setFromRotationMatrix(_basisMat);

        const farT = THREE.MathUtils.clamp(
          (aheadDist - farFadeStart) / Math.max(1, corridorSpan - farFadeStart),
          0,
          1,
        );
        const farFeather = 1.0 - farT * farT * (3.0 - 2.0 * farT);
        const nearT = THREE.MathUtils.clamp((aheadDist + 4.0) / 10.0, 0, 1);
        const nearFeather = nearT * nearT * (3.0 - 2.0 * nearT);
        ring.material.opacity *= farFeather * nearFeather;
        ring.material.emissiveIntensity *= 0.2 + 0.8 * farFeather;
      }
    },

    sampleSpineAhead(distanceAhead, outPos, outRight, outUp, outForward) {
      if (
        !tunnelGroup.visible ||
        (tunnelPhase !== 'INSIDE_TUNNEL' && tunnelPhase !== 'EXITING_TUBE')
      ) {
        return false;
      }
      const targetStep = cameraStep + distanceAhead / TUNNEL_STEP_Z;
      evalTunnelPoint(activeProfile, targetStep, outPos);
      evalTunnelFrame(activeProfile, targetStep, outRight, outUp, outForward);
      outPos.applyQuaternion(tunnelGroup.quaternion).add(tunnelGroup.position);
      outRight.applyQuaternion(tunnelGroup.quaternion).normalize();
      outUp.applyQuaternion(tunnelGroup.quaternion).normalize();
      outForward.applyQuaternion(tunnelGroup.quaternion).normalize();
      return true;
    },

    getActiveRadius() {
      return currentTunnelRadius;
    },

    setLayerOrder({ orders, depthTests, clearDepthBefore, beginFrame }) {
      portalFrameCounter = beginFrame();
      clearDepthBeforeTunnel = clearDepthBefore.tunnel;
      clearDepthBeforePortals = clearDepthBefore.warpPortals;

      tunnelMesh.renderOrder = orders.tunnel;
      tunnelWireMat.depthTest = depthTests.tunnel;
      tunnelSolidMat.depthTest = depthTests.tunnel;

      for (let i = 0; i < rings.length; i++) {
        rings[i].renderOrder = orders.tunnelRings;
        rings[i].material.depthTest = depthTests.tunnelRings;
        rings[i].material.depthWrite = depthTests.tunnelRings;
      }
      exitMouthRing.renderOrder = orders.tunnelRings;
      exitMouthMat.depthTest = depthTests.tunnelRings;
      exitMouthMat.depthWrite = depthTests.tunnelRings;

      const portalBaseOrder = orders.warpPortals;
      for (let i = 0; i < candidatePortals.length; i++) {
        const p = candidatePortals[i];
        p.outerTubeMesh.renderOrder = portalBaseOrder;
        p.tubeMesh.renderOrder = portalBaseOrder + 1;
        p.mouthRing.renderOrder = portalBaseOrder + 2;
        p.innerRing.renderOrder = portalBaseOrder + 2;
        p.deepRing.renderOrder = portalBaseOrder + 2;
        p.farRing.renderOrder = portalBaseOrder + 2;

        p.tubeMat.depthTest = depthTests.warpPortals;
        p.solidTubeMat.depthTest = depthTests.warpPortals;
        p.outerTubeMat.depthTest = depthTests.warpPortals;
        p.mouthMat.depthTest = depthTests.warpPortals;
        p.innerMat.depthTest = depthTests.warpPortals;
        p.deepMat.depthTest = depthTests.warpPortals;
        p.farMat.depthTest = depthTests.warpPortals;
      }
    },

    dispose() {
      scene.remove(tunnelGroup);
      scene.remove(portalsRoot);

      tunnelGeo.dispose();
      tunnelWireMat.dispose();
      tunnelSolidMat.dispose();
      Object.values(tunnelTextureSets).forEach((set) => set.dispose());
      tunnelImageCache.dispose();
      tunnelRingGeoPool.forEach((g) => g.dispose());
      ringMorphGeo.dispose();
      ringExtraGeos.triangle.dispose();
      ringExtraGeos.diamond.dispose();
      exitMouthGeoPool.forEach((g) => g.dispose());
      portalTubeGeoPool.forEach((g) => g.dispose());
      portalMouthGeoPool.forEach((g) => g.dispose());
      portalInnerGeoPool.forEach((g) => g.dispose());
      portalDeepGeoPool.forEach((g) => g.dispose());
      portalFarGeoPool.forEach((g) => g.dispose());

      rings.forEach((r) => r.material.dispose());
      exitMouthMat.dispose();
      entryMouthMat.dispose();
      candidatePortals.forEach((p) => {
        p.tubeMat.dispose();
        p.solidTubeMat.dispose();
        p.outerTubeMat.dispose();
        p.mouthMat.dispose();
        p.innerMat.dispose();
        p.deepMat.dispose();
        p.farMat.dispose();
      });
    },
  };
}
