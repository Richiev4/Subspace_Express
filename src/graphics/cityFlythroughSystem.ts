import * as THREE from 'three';
import type {
  AudioMetrics,
  CityFlightMode,
  CityFlythroughStyle,
  CityPulseBeats,
  CityTrafficHand,
  CityTurnBeats,
  CityTurnDirection,
  PaletteConfig,
} from '../types/visualizer';

/**
 * Spatial query interface exposed by the 3D procedural city so companion and
 * NLE-layered 3D effects (Vector Models, Spike Ball, Boing Ball, Glenz, Fractal,
 * Tesla Arcs, Lasers) can fly along the winding avenue, turn corners cleanly,
 * bounce on the street, and snap lightning arcs onto nearby skyscraper spires.
 */
export interface CityPathGuide {
  active: boolean;
  groundY: number;
  avenueHalfWidth: number;
  sampleAhead: (
    aheadDist: number,
    lateralOffset: number,
    verticalOffset: number,
    outPos: THREE.Vector3,
    outForward: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
  ) => boolean;
  sampleNearbySpires: (
    aheadDist: number,
    maxCount: number,
    outBuffer: THREE.Vector3[],
  ) => number;
}

export interface CityFlythroughUpdateParams {
  enabled: boolean;
  camera: THREE.PerspectiveCamera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  style?: CityFlythroughStyle;
  flightMode?: CityFlightMode;
  speed?: number;
  density?: number;
  buildingHeight?: number;
  streetWidth?: number;
  audioPulse?: number;
  showTraffic?: boolean;
  trafficHand?: CityTrafficHand;
  trafficDensity?: number;
  trafficColorRandom?: number;
  primaryColor?: string;
  accentColor?: string;
  turnBeats?: CityTurnBeats;
  turnDirection?: CityTurnDirection;
  pulseBeats?: CityPulseBeats;
  reverse?: boolean;
  beatPosition?: number;
  bpm?: number;
  intensity?: number;
  reactivity?: number;
  renderOrder?: number;
  depthTest?: boolean;
  /** Optional clip fade-in progress (0 = high orbit in space, 1 = inside city) */
  enterProgress?: number;
  /** Optional clip fade-out progress (0 = inside city, 1 = high orbit in space) */
  exitProgress?: number;
  /** Optional flag for rendering city without overwriting an external camera */
  skipCameraUpdate?: boolean;
}

export interface CityFlythroughUpdateResult {
  active: boolean;
  speedMultiplier: number;
  targetFov: number;
  groundY: number;
  /** 0 = normal street/skyline flight, 1 = high orbital altitude in space */
  spaceAltitudeFactor: number;
  /** Soft alpha edge envelope near deep-space entry/exit boundary */
  edgeFadeFactor: number;
}

export interface CityFlythroughSystem {
  group: THREE.Group;
  update: (params: CityFlythroughUpdateParams) => CityFlythroughUpdateResult;
  getCityGuide: () => CityPathGuide;
  dispose: () => void;
}

const CELL_X = 24;
const CELL_Z = 24;
const GRID_HALF_X = 6;
const GRID_ROWS_BACK = 3;
const GRID_ROWS_AHEAD = 26;
const MAX_BUILDINGS = 680;
const MAX_CROWNS = MAX_BUILDINGS;
const MAX_SPIRES = MAX_BUILDINGS;
const MAX_BRIDGES = 14;
const BASE_TRAFFIC_COUNT = 44;
const MAX_TRAFFIC = 132;
const ROAD_RIBBON_SEGMENTS = 128;
const ROAD_LOOKBACK = 68;
const ROAD_LOOKAHEAD = 660;

// Smooth C2 sine-eased clothoid lookup table for 90-degree corner turns.
// Tangent angle phi(u) = (pi/2) * (u - sin(2*pi*u)/(2*pi)) has zero curvature
// at entry/exit and smoothly peaks at u = 0.5 (the beat apex).
const TURN_LUT_N = 64;
const TURN_LUT_X = new Float32Array(TURN_LUT_N + 1);
const TURN_LUT_Y = new Float32Array(TURN_LUT_N + 1);
(() => {
  let accX = 0;
  let accY = 0;
  const dt = 1 / TURN_LUT_N;
  for (let i = 0; i < TURN_LUT_N; i++) {
    const uMid = (i + 0.5) * dt;
    const phi = (Math.PI * 0.5) * (uMid - Math.sin(2 * Math.PI * uMid) / (2 * Math.PI));
    accX += Math.cos(phi) * dt;
    accY += Math.sin(phi) * dt;
    TURN_LUT_X[i + 1] = accX;
    TURN_LUT_Y[i + 1] = accY;
  }
})();
const TURN_LUT_ARM = TURN_LUT_X[TURN_LUT_N]; // Symmetric arm length multiplier (~0.6256)

function sampleTurnLut(u: number): { x: number; y: number; phi: number; kappa: number } {
  const clamped = u <= 0 ? 0 : u >= 1 ? 1 : u;
  const f = clamped * TURN_LUT_N;
  const idx = Math.min(TURN_LUT_N - 1, Math.floor(f));
  const frac = f - idx;
  const x = TURN_LUT_X[idx] + (TURN_LUT_X[idx + 1] - TURN_LUT_X[idx]) * frac;
  const y = TURN_LUT_Y[idx] + (TURN_LUT_Y[idx + 1] - TURN_LUT_Y[idx]) * frac;
  const phi = (Math.PI * 0.5) * (clamped - Math.sin(2 * Math.PI * clamped) / (2 * Math.PI));
  const kappa = (Math.PI * 0.5) * (1 - Math.cos(2 * Math.PI * clamped));
  return { x, y, phi, kappa };
}

// Cardinal headings: 0 = North (-Z), 1 = East (+X), 2 = South (+Z), 3 = West (-X)
const HEADING_DX = [0, 1, 0, -1] as const;
const HEADING_DZ = [-1, 0, 1, 0] as const;

interface CityLeg {
  legIdx: number;
  startBeat: number;
  endBeat: number;
  headingIdx: number;
  dirX: number;
  dirZ: number;
  nextDirX: number;
  nextDirZ: number;
  turnSign: -1 | 1; // -1 = Left, +1 = Right
  startCornerX: number;
  startCornerZ: number;
  cornerX: number;
  cornerZ: number;
  startS: number; // Mid-apex of incoming turn
  endS: number; // Mid-apex of outgoing turn (matches endBeat)
  incomingArcLen: number;
  incomingArmLen: number;
  arcLen: number; // Full arc length of outgoing 90-deg turn centered on endS
  armLen: number;
}

const RANDOM_TURN_BEAT_POOL = [8, 16, 32, 64, 128] as const;

// Reusable module-scope math temporaries (zero per-frame heap allocations)
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _basisMat = new THREE.Matrix4();
const _upVec = new THREE.Vector3(0, 1, 0);
const _camTargetPos = new THREE.Vector3();
const _camLookPos = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();
const _primaryCol = new THREE.Color();
const _accentCol = new THREE.Color();
const _baseDarkCol = new THREE.Color();
const _instanceCol = new THREE.Color();
const _trafficRandCol = new THREE.Color();
const _spireCol = new THREE.Color();
const _routePos = new THREE.Vector3();
const _routeFwd = new THREE.Vector3();
const _routeRight = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _lookFwd = new THREE.Vector3();
const _guideSamplePos = new THREE.Vector3();
const _streetFwd = new THREE.Vector3();
const _streetRight = new THREE.Vector3();
const _orbitLookPos = new THREE.Vector3();
const _orbitalTint = new THREE.Color();

/** Deterministic 2D hash in [0, 1) from integer grid coordinates. */
function hash2D(ix: number, iz: number, seed = 0): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Returns the beat duration for street leg `legIdx`, cycling randomly through [8, 16, 32, 64, 128] when `mode === 'random'`. */
function getLegBeatSpan(legIdx: number, mode: CityTurnBeats): number {
  if (mode !== 'random') {
    return mode > 0 ? mode : 16;
  }
  const poolLen = RANDOM_TURN_BEAT_POOL.length;
  const rawIdx = Math.floor(hash2D(legIdx, 43, 8.1) * poolLen) % poolLen;
  if (legIdx !== 0) {
    const prevStep = legIdx > 0 ? legIdx - 1 : legIdx + 1;
    const prevIdx = Math.floor(hash2D(prevStep, 43, 8.1) * poolLen) % poolLen;
    if (rawIdx === prevIdx) {
      return RANDOM_TURN_BEAT_POOL[(rawIdx + 1) % poolLen];
    }
  }
  return RANDOM_TURN_BEAT_POOL[rawIdx];
}

/** Computes cumulative `{ legIdx, startBeat, endBeat }` enclosing `targetBeat` (supports negative beats for reverse mode). */
function computeLegBoundsAtBeat(
  targetBeat: number,
  mode: CityTurnBeats,
): { legIdx: number; startBeat: number; endBeat: number } {
  if (mode !== 'random') {
    const span = mode > 0 ? mode : 16;
    const legIdx = Math.floor(targetBeat / span);
    return {
      legIdx,
      startBeat: legIdx * span,
      endBeat: (legIdx + 1) * span,
    };
  }
  let legIdx = 0;
  let beatCursor = 0;
  let safety = 0;
  if (targetBeat >= 0) {
    while (safety++ < 5000) {
      const span = getLegBeatSpan(legIdx, mode);
      if (targetBeat < beatCursor + span) {
        return { legIdx, startBeat: beatCursor, endBeat: beatCursor + span };
      }
      beatCursor += span;
      legIdx++;
    }
  } else {
    while (safety++ < 5000) {
      legIdx--;
      const span = getLegBeatSpan(legIdx, mode);
      beatCursor -= span;
      if (targetBeat >= beatCursor) {
        return { legIdx, startBeat: beatCursor, endBeat: beatCursor + span };
      }
    }
  }
  const fallbackSpan = getLegBeatSpan(legIdx, mode);
  return { legIdx, startBeat: beatCursor, endBeat: beatCursor + fallbackSpan };
}

/** Smooth winding highway centerline X as a function of world Z (used when beat turns are Off). */
function roadCenterX(z: number): number {
  return (
    Math.sin(z * 0.0095) * 30 +
    Math.sin(z * 0.021 + 1.15) * 12 +
    Math.cos(z * 0.0045 - 0.6) * 16
  );
}

/** First derivative dX/dZ of roadCenterX for exact tangent calculation. */
function roadSlopeX(z: number): number {
  return (
    Math.cos(z * 0.0095) * 30 * 0.0095 +
    Math.cos(z * 0.021 + 1.15) * 12 * 0.021 -
    Math.sin(z * 0.0045 - 0.6) * 16 * 0.0045
  );
}

/** Squared distance from point (px, pz) to line segment (ax, az)->(bx, bz). */
function distSqPointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/** Creates procedural skyscraper window albedo + emissive textures. */
function createBuildingWindowTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d');

  if (aCtx && eCtx) {
    aCtx.fillStyle = '#0d1324';
    aCtx.fillRect(0, 0, size, size);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    const cols = 16;
    const rows = 32;
    const cellW = size / cols;
    const cellH = size / rows;

    aCtx.fillStyle = '#18223d';
    for (let c = 0; c < cols; c++) {
      aCtx.fillRect(c * cellW, 0, 2, size);
    }
    for (let r = 0; r < rows; r++) {
      aCtx.fillRect(0, r * cellH, size, 2);
    }

    for (let r = 0; r < rows; r++) {
      const floorLitRatio = 0.35 + ((r * 37) % 11) * 0.045;
      const isMechanicalFloor = r % 9 === 0;
      for (let c = 0; c < cols; c++) {
        const h = hash2D(c, r, 13.7);
        if (isMechanicalFloor) {
          if (c % 2 === 0) {
            aCtx.fillStyle = '#d8f3ff';
            aCtx.fillRect(c * cellW + 3, r * cellH + cellH * 0.4, cellW - 6, 3);
            eCtx.fillStyle = '#c8f0ff';
            eCtx.fillRect(c * cellW + 3, r * cellH + cellH * 0.4, cellW - 6, 3);
          }
          continue;
        }

        const isLit = h < floorLitRatio;
        const padX = 5;
        const padY = 4;
        const wx = c * cellW + padX;
        const wy = r * cellH + padY;
        const ww = Math.max(2, cellW - padX * 2);
        const wh = Math.max(2, cellH - padY * 2);

        if (isLit) {
          const brightness = h < floorLitRatio * 0.45 ? 1.0 : 0.65;
          const tintShift = hash2D(c, r, 91.3);
          const col =
            tintShift > 0.72
              ? `rgba(255, 220, 245, ${brightness})`
              : `rgba(215, 248, 255, ${brightness})`;
          aCtx.fillStyle = col;
          aCtx.fillRect(wx, wy, ww, wh);
          eCtx.fillStyle = col;
          eCtx.fillRect(wx, wy, ww, wh);
        } else {
          aCtx.fillStyle = '#151f38';
          aCtx.fillRect(wx, wy, ww, wh);
        }
      }
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(1, 3);
  albedo.anisotropy = maxAnisotropy;
  albedo.needsUpdate = true;

  const emissive = new THREE.CanvasTexture(emissiveCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  emissive.repeat.set(1, 3);
  emissive.anisotropy = maxAnisotropy;
  emissive.needsUpdate = true;

  return {
    albedo,
    emissive,
    dispose: () => {
      albedo.dispose();
      emissive.dispose();
    },
  };
}

/** Creates glowing neon avenue road surface texture with lane markers and curbs. */
function createBoulevardRoadTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  dispose: () => void;
} {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, w, h);

    const roadGrad = ctx.createLinearGradient(0, 0, w, 0);
    roadGrad.addColorStop(0, '#040711');
    roadGrad.addColorStop(0.12, '#0d1428');
    roadGrad.addColorStop(0.5, '#121b36');
    roadGrad.addColorStop(0.88, '#0d1428');
    roadGrad.addColorStop(1, '#040711');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(8, 0, 7, h);
    ctx.fillRect(w - 15, 0, 7, h);

    ctx.fillStyle = 'rgba(200, 240, 255, 0.55)';
    ctx.fillRect(28, 0, 3, h);
    ctx.fillRect(w - 31, 0, 3, h);

    ctx.fillStyle = '#e8f9ff';
    const dashCount = 6;
    const dashStep = h / dashCount;
    for (let i = 0; i < dashCount; i++) {
      const y = i * dashStep + 14;
      const len = dashStep * 0.52;
      ctx.fillRect(w * 0.5 - 3, y, 6, len);
      ctx.fillStyle = 'rgba(180, 230, 255, 0.45)';
      ctx.fillRect(w * 0.28 - 1.5, y, 3, len * 0.85);
      ctx.fillRect(w * 0.72 - 1.5, y, 3, len * 0.85);
      ctx.fillStyle = '#e8f9ff';
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  return {
    map,
    dispose: () => map.dispose(),
  };
}

/** Creates crisp ground grid texture for the city floor outside the avenue. */
function createGroundGridTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    const step = size / 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(60, 60);
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  return {
    map,
    dispose: () => map.dispose(),
  };
}

/** Creates a circular radial alpha mask so the city ground plane blends softly into space without hard square corners. */
function createGroundAlphaMask(): {
  map: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, half * 0.38, half, half, half * 0.96);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.62, '#d8d8d8');
    grad.addColorStop(0.84, '#444444');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;

  return {
    map,
    dispose: () => map.dispose(),
  };
}

/** Creates an orbital-view metropolis light sprawl + curved atmospheric limb halo texture visible from space. */
function createOrbitalMetropolisTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size * 0.5;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Core metropolitan glow pool + atmospheric limb aura
    const baseGrad = ctx.createRadialGradient(half, half, 0, half, half, half);
    baseGrad.addColorStop(0.0, 'rgba(180, 240, 255, 0.55)');
    baseGrad.addColorStop(0.24, 'rgba(95, 195, 255, 0.34)');
    baseGrad.addColorStop(0.52, 'rgba(42, 110, 225, 0.16)');
    baseGrad.addColorStop(0.76, 'rgba(105, 185, 255, 0.22)');
    baseGrad.addColorStop(0.84, 'rgba(165, 232, 255, 0.34)');
    baseGrad.addColorStop(0.92, 'rgba(55, 120, 225, 0.10)');
    baseGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Sprawling orbital city arterial roads and glowing urban district clusters
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half * 0.8, 0, Math.PI * 2);
    ctx.clip();

    // Fine urban road grid radiating across the metropolis
    ctx.strokeStyle = 'rgba(185, 238, 255, 0.16)';
    ctx.lineWidth = 1;
    const gridStep = 14;
    for (let i = 0; i <= size; i += gridStep) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Brighter arterial highway spokes
    ctx.strokeStyle = 'rgba(225, 248, 255, 0.32)';
    ctx.lineWidth = 1.6;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + 0.18;
      const reach = half * (0.45 + hash2D(a, 5, 41.2) * 0.32);
      ctx.beginPath();
      ctx.moveTo(half, half);
      ctx.lineTo(half + Math.cos(ang) * reach, half + Math.sin(ang) * reach);
      ctx.stroke();
    }

    // Scattered illuminated urban city-light nodes
    for (let i = 0; i < 420; i++) {
      const rNorm = Math.pow(hash2D(i, 1, 61.7), 0.72) * 0.76;
      const theta = hash2D(i, 2, 73.1) * Math.PI * 2;
      const px = half + Math.cos(theta) * rNorm * half;
      const py = half + Math.sin(theta) * rNorm * half;
      const rad = 1.1 + hash2D(i, 3, 89.4) * 2.4;
      const alpha = (1 - rNorm / 0.82) * (0.45 + hash2D(i, 4, 97.3) * 0.55);
      const isAccent = hash2D(i, 5, 103.9) > 0.65;
      ctx.fillStyle = isAccent
        ? `rgba(255, 200, 240, ${alpha.toFixed(3)})`
        : `rgba(210, 246, 255, ${alpha.toFixed(3)})`;
      ctx.fillRect(px - rad * 0.5, py - rad * 0.5, rad, rad);
    }
    ctx.restore();

    // Radial edge fade so outer boundary dissolves cleanly into deep space
    ctx.globalCompositeOperation = 'destination-in';
    const maskGrad = ctx.createRadialGradient(half, half, half * 0.15, half, half, half);
    maskGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    maskGrad.addColorStop(0.74, 'rgba(255, 255, 255, 0.95)');
    maskGrad.addColorStop(0.92, 'rgba(255, 255, 255, 0.35)');
    maskGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = maskGrad;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  return {
    map,
    dispose: () => map.dispose(),
  };
}

export function createCityFlythroughSystem(
  scene: THREE.Scene,
  maxAnisotropy = 4,
): CityFlythroughSystem {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const winTextures = createBuildingWindowTextures(maxAnisotropy);
  const roadTexture = createBoulevardRoadTexture(maxAnisotropy);
  const groundTexture = createGroundGridTexture(maxAnisotropy);
  const groundAlphaMask = createGroundAlphaMask();
  const orbitalTexture = createOrbitalMetropolisTexture(maxAnisotropy);

  // 0. Orbital Metropolis Light Sprawl & Atmospheric Limb Halo (visible when diving from/to space)
  const orbitalGeo = new THREE.CircleGeometry(1550, 64);
  orbitalGeo.rotateX(-Math.PI / 2);
  const orbitalMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    map: orbitalTexture.map,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const orbitalGlowMesh = new THREE.Mesh(orbitalGeo, orbitalMat);
  orbitalGlowMesh.frustumCulled = false;
  orbitalGlowMesh.position.y = -0.35;
  group.add(orbitalGlowMesh);

  // 1. Infinite-scroll ground plane positioned beneath the city grid (circular alpha vignette)
  const groundGeo = new THREE.PlaneGeometry(1600, 1600, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshBasicMaterial({
    color: 0x0f2744,
    map: groundTexture.map,
    alphaMap: groundAlphaMask.map,
    transparent: true,
    opacity: 0.9,
    depthWrite: true,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.frustumCulled = false;
  groundMesh.position.y = -0.08;
  group.add(groundMesh);

  // 2. Dynamic Neon Boulevard Ribbon (extruded seamlessly around curves and 90-degree corners)
  const ribbonVertCount = (ROAD_RIBBON_SEGMENTS + 1) * 2;
  const ribbonPos = new Float32Array(ribbonVertCount * 3);
  const ribbonUv = new Float32Array(ribbonVertCount * 2);
  const ribbonIndices = new Uint16Array(ROAD_RIBBON_SEGMENTS * 6);
  let rPtr = 0;
  for (let i = 0; i < ROAD_RIBBON_SEGMENTS; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    ribbonIndices[rPtr++] = a;
    ribbonIndices[rPtr++] = c;
    ribbonIndices[rPtr++] = b;
    ribbonIndices[rPtr++] = b;
    ribbonIndices[rPtr++] = c;
    ribbonIndices[rPtr++] = d;
  }
  const roadGeo = new THREE.BufferGeometry();
  const roadPosAttr = new THREE.BufferAttribute(ribbonPos, 3);
  const roadUvAttr = new THREE.BufferAttribute(ribbonUv, 2);
  roadGeo.setAttribute('position', roadPosAttr);
  roadGeo.setAttribute('uv', roadUvAttr);
  roadGeo.setIndex(new THREE.BufferAttribute(ribbonIndices, 1));
  const roadMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    map: roadTexture.map,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.frustumCulled = false;
  group.add(roadMesh);

  // 3. Skyscraper Towers
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  towerGeo.translate(0, 0.5, 0);

  const towerSolidMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTextures.albedo,
    emissive: new THREE.Color(0x00f0ff),
    emissiveMap: winTextures.emissive,
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.72,
    transparent: true,
    opacity: 0.98,
    depthWrite: true,
  });
  const towerWireMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: true,
  });

  const towerMesh = new THREE.InstancedMesh<THREE.BoxGeometry, THREE.Material>(
    towerGeo,
    towerSolidMat,
    MAX_BUILDINGS,
  );
  towerMesh.frustumCulled = false;
  towerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // 4. Stepped Upper Setback Crowns
  const crownMat = towerSolidMat.clone();
  const crownWireMat = towerWireMat.clone();
  const crownMesh = new THREE.InstancedMesh<THREE.BoxGeometry, THREE.Material>(
    towerGeo,
    crownMat,
    MAX_CROWNS,
  );
  crownMesh.frustumCulled = false;
  crownMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // 5. Rooftop Spires / Beacons
  const spireGeo = new THREE.CylinderGeometry(0.06, 0.28, 1, 6);
  spireGeo.translate(0, 0.5, 0);
  const spireMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: true,
  });
  const spireMesh = new THREE.InstancedMesh(spireGeo, spireMat, MAX_SPIRES);
  spireMesh.frustumCulled = false;
  spireMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const initCol = new THREE.Color(0xffffff);
  for (let i = 0; i < MAX_BUILDINGS; i++) {
    towerMesh.setColorAt(i, initCol);
    crownMesh.setColorAt(i, initCol);
    spireMesh.setColorAt(i, initCol);
  }
  group.add(towerMesh, crownMesh, spireMesh);

  // 6. Overhead Neon Avenue Skybridges
  const bridgeGeo = new THREE.BoxGeometry(1, 0.9, 2.4);
  const bridgeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    depthWrite: true,
  });
  const bridgeMesh = new THREE.InstancedMesh(bridgeGeo, bridgeMat, MAX_BRIDGES);
  bridgeMesh.frustumCulled = false;
  bridgeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX_BRIDGES; i++) {
    bridgeMesh.setColorAt(i, initCol);
  }
  group.add(bridgeMesh);

  // 7. Flying Hover-Traffic Light Drones
  const trafficGeo = new THREE.BoxGeometry(0.42, 0.24, 3.6);
  const trafficMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trafficMesh = new THREE.InstancedMesh(trafficGeo, trafficMat, MAX_TRAFFIC);
  trafficMesh.frustumCulled = false;
  trafficMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX_TRAFFIC; i++) {
    trafficMesh.setColorAt(i, initCol);
  }
  group.add(trafficMesh);

  // Active flight & beat-turn route state
  let flightZ = 0; // Used when turnBeats === 0
  let flightS = 0; // Arc-length distance along active multi-leg route when turnBeats is active
  let wasEnabled = false;
  let smoothedCamX = roadCenterX(0);
  let smoothedCamZ = 0;
  let smoothedCamY = 13.5;
  let smoothedRoll = 0;
  let activeAvenueHalfWidth = 14;
  let activeFlightMode: CityFlightMode = 'avenue';
  let activeElapsed = 0;
  let activeTurnBeats: CityTurnBeats = 16;
  let activeTurnDir: CityTurnDirection = 'alternate';
  let activeReverse = false;
  let lastProgressBeat = 0;
  let routeLegs: CityLeg[] = [];

  const spireTipsX = new Float32Array(MAX_SPIRES);
  const spireTipsY = new Float32Array(MAX_SPIRES);
  const spireTipsZ = new Float32Array(MAX_SPIRES);
  let spireTipCount = 0;

  /** Chooses -1 (Left) or +1 (Right) turn sign for turn `legIdx` without forward self-collisions. */
  const pickTurnSign = (
    legIdx: number,
    headingIdx: number,
    mode: CityTurnDirection,
  ): -1 | 1 => {
    if (mode === 'left') return -1;
    if (mode === 'right') return 1;
    if (mode === 'random') {
      // Keep headings inside the forward hemisphere {West(3), North(0), East(1)}
      if (headingIdx === 3) return 1;
      if (headingIdx === 1) return -1;
      return hash2D(legIdx, 19, 5.7) >= 0.5 ? 1 : -1;
    }
    // Alternate Left / Right smoothly (progresses diagonally forever without crossing)
    return Math.abs(legIdx) % 2 === 0 ? -1 : 1;
  };

  /** Picks the incoming heading + turn sign entering `targetHeadingIdx` cleanly for `prependPrevLeg`. */
  const pickPrevHeadingAndTurn = (
    legIdx: number,
    targetHeadingIdx: number,
    mode: CityTurnDirection,
  ): { headingIdx: number; turnSign: -1 | 1 } => {
    if (mode === 'left') {
      return { headingIdx: (targetHeadingIdx + 1) & 3, turnSign: -1 };
    }
    if (mode === 'right') {
      return { headingIdx: (targetHeadingIdx + 3) & 3, turnSign: 1 };
    }
    if (mode === 'random') {
      if (targetHeadingIdx === 3) return { headingIdx: 0, turnSign: -1 };
      if (targetHeadingIdx === 1) return { headingIdx: 0, turnSign: 1 };
      if (targetHeadingIdx === 0) {
        const turnSign: -1 | 1 = hash2D(legIdx, 19, 5.7) >= 0.5 ? 1 : -1;
        return { headingIdx: turnSign === 1 ? 3 : 1, turnSign };
      }
      return { headingIdx: 1, turnSign: 1 };
    }
    const turnSign: -1 | 1 = Math.abs(legIdx) % 2 === 0 ? -1 : 1;
    return { headingIdx: (targetHeadingIdx - turnSign + 4) & 3, turnSign };
  };

  /** Appends the next street leg to `routeLegs` with C2 corner dimensions fitted to its beat span. */
  const appendNextLeg = (
    baseUnitsPerSec: number,
    secPerBeat: number,
    preferredArcLen: number,
  ) => {
    const prev = routeLegs[routeLegs.length - 1];
    const legIdx = prev.legIdx + 1;
    const beatSpan = getLegBeatSpan(legIdx, activeTurnBeats);
    const legLengthHint = Math.max(58, beatSpan * baseUnitsPerSec * secPerBeat);

    const headingIdx = (prev.headingIdx + prev.turnSign + 4) & 3;
    const turnSign = pickTurnSign(legIdx, headingIdx, activeTurnDir);
    const nextHeading = (headingIdx + turnSign + 4) & 3;
    const dirX = HEADING_DX[headingIdx];
    const dirZ = HEADING_DZ[headingIdx];

    // Ensure straight corridor + both incoming/outgoing corner arms never overlap
    const incomingArcLen = prev.arcLen;
    const incomingArmLen = prev.armLen;
    const prevHalfArc = incomingArcLen * 0.5;
    const maxAllowedArc = Math.max(22, (legLengthHint - prevHalfArc - 6) * 1.45);
    const arcLen = Math.min(preferredArcLen, maxAllowedArc);
    const legDeltaS = Math.max(prevHalfArc + arcLen * 0.5 + 8, legLengthHint);
    const endS = prev.endS + legDeltaS;

    // Straight physical span between corner intersections accounts for shortened diagonal arc shortcut
    const straightPart = Math.max(10, legDeltaS - prevHalfArc - arcLen * 0.5);
    const armLen = arcLen * TURN_LUT_ARM;
    const cornerDistWorld = incomingArmLen + straightPart + armLen;

    routeLegs.push({
      legIdx,
      startBeat: prev.endBeat,
      endBeat: prev.endBeat + beatSpan,
      headingIdx,
      dirX,
      dirZ,
      nextDirX: HEADING_DX[nextHeading],
      nextDirZ: HEADING_DZ[nextHeading],
      turnSign,
      startCornerX: prev.cornerX,
      startCornerZ: prev.cornerZ,
      cornerX: prev.cornerX + dirX * cornerDistWorld,
      cornerZ: prev.cornerZ + dirZ * cornerDistWorld,
      startS: prev.endS,
      endS,
      incomingArcLen,
      incomingArmLen,
      arcLen,
      armLen,
    });
  };

  /** Prepends the preceding street leg to `routeLegs` for lookback and reverse beat-synced flight. */
  const prependPrevLeg = (
    baseUnitsPerSec: number,
    secPerBeat: number,
    preferredArcLen: number,
  ) => {
    const first = routeLegs[0];
    const legIdx = first.legIdx - 1;
    const beatSpan = getLegBeatSpan(legIdx, activeTurnBeats);
    const legLengthHint = Math.max(58, beatSpan * baseUnitsPerSec * secPerBeat);

    const { headingIdx, turnSign } = pickPrevHeadingAndTurn(
      legIdx,
      first.headingIdx,
      activeTurnDir,
    );
    const nextHeading = (headingIdx + turnSign + 4) & 3;
    const dirX = HEADING_DX[headingIdx];
    const dirZ = HEADING_DZ[headingIdx];

    const arcLen = first.incomingArcLen;
    const armLen = first.incomingArmLen;
    const outHalfArc = arcLen * 0.5;
    const maxAllowedInArc = Math.max(22, (legLengthHint - outHalfArc - 6) * 1.45);
    const incomingArcLen = Math.min(preferredArcLen, maxAllowedInArc);
    const incomingArmLen = incomingArcLen * TURN_LUT_ARM;
    const legDeltaS = Math.max(incomingArcLen * 0.5 + outHalfArc + 8, legLengthHint);
    const startS = first.startS - legDeltaS;

    const straightPart = Math.max(10, legDeltaS - incomingArcLen * 0.5 - outHalfArc);
    const cornerDistWorld = incomingArmLen + straightPart + armLen;
    const startCornerX = first.startCornerX - dirX * cornerDistWorld;
    const startCornerZ = first.startCornerZ - dirZ * cornerDistWorld;

    routeLegs.unshift({
      legIdx,
      startBeat: first.startBeat - beatSpan,
      endBeat: first.startBeat,
      headingIdx,
      dirX,
      dirZ,
      nextDirX: HEADING_DX[nextHeading],
      nextDirZ: HEADING_DZ[nextHeading],
      turnSign,
      startCornerX,
      startCornerZ,
      cornerX: first.startCornerX,
      cornerZ: first.startCornerZ,
      startS,
      endS: first.startS,
      incomingArcLen,
      incomingArmLen,
      arcLen,
      armLen,
    });
  };

  /** Resets the city route cleanly around `progressBeat` (supports forward & reverse signed beats). */
  const resetRouteAtBeat = (
    progressBeat: number,
    baseUnitsPerSec: number,
    secPerBeat: number,
    preferredArcLen: number,
  ) => {
    routeLegs = [];
    const bounds = computeLegBoundsAtBeat(progressBeat, activeTurnBeats);
    const beatSpan = Math.max(1, bounds.endBeat - bounds.startBeat);
    const legLengthHint = Math.max(58, beatSpan * baseUnitsPerSec * secPerBeat);

    const headingIdx = 0;
    const turnSign = pickTurnSign(bounds.legIdx, headingIdx, activeTurnDir);
    const nextHeading = (headingIdx + turnSign + 4) & 3;
    const dirX = HEADING_DX[headingIdx];
    const dirZ = HEADING_DZ[headingIdx];

    const incomingArcLen = Math.min(preferredArcLen, Math.max(22, legLengthHint * 0.62));
    const incomingArmLen = incomingArcLen * TURN_LUT_ARM;
    const maxAllowedArc = Math.max(22, (legLengthHint - incomingArcLen * 0.5 - 6) * 1.45);
    const arcLen = Math.min(preferredArcLen, maxAllowedArc);
    const armLen = arcLen * TURN_LUT_ARM;
    const safeSpan = Math.max(incomingArcLen * 0.5 + arcLen * 0.5 + 8, legLengthHint);
    const straightPart = Math.max(10, safeSpan - incomingArcLen * 0.5 - arcLen * 0.5);
    const cornerDist = incomingArmLen + straightPart + armLen;

    routeLegs.push({
      legIdx: bounds.legIdx,
      startBeat: bounds.startBeat,
      endBeat: bounds.endBeat,
      headingIdx,
      dirX,
      dirZ,
      nextDirX: HEADING_DX[nextHeading],
      nextDirZ: HEADING_DZ[nextHeading],
      turnSign,
      startCornerX: 0,
      startCornerZ: 0,
      cornerX: dirX * cornerDist,
      cornerZ: dirZ * cornerDist,
      startS: 0,
      endS: safeSpan,
      incomingArcLen,
      incomingArmLen,
      arcLen,
      armLen,
    });

    const fracInLeg = THREE.MathUtils.clamp((progressBeat - bounds.startBeat) / beatSpan, 0, 1);
    flightS = fracInLeg * safeSpan;

    while (routeLegs[0].startS > flightS - 240) {
      prependPrevLeg(baseUnitsPerSec, secPerBeat, preferredArcLen);
    }
    while (routeLegs[routeLegs.length - 1].endS < flightS + 880) {
      appendNextLeg(baseUnitsPerSec, secPerBeat, preferredArcLen);
    }
  };

  /** Evaluates world position, unit forward tangent, and signed turn curvature at spline arc-position `s`. */
  const evalBeatRoute = (
    s: number,
    outPos: THREE.Vector3,
    outFwd: THREE.Vector3,
  ): number => {
    if (routeLegs.length === 0) {
      outPos.set(roadCenterX(-s), 0, -s);
      outFwd.set(-roadSlopeX(-s), 0, -1).normalize();
      return 0;
    }

    // Check if `s` falls inside a C2 corner arc centered on any leg's end corner
    for (let i = 0; i < routeLegs.length; i++) {
      const leg = routeLegs[i];
      if (leg.arcLen > 1) {
        const arcStart = leg.endS - leg.arcLen * 0.5;
        const arcEnd = leg.endS + leg.arcLen * 0.5;
        if (s >= arcStart && s <= arcEnd) {
          const u = (s - arcStart) / leg.arcLen;
          const lut = sampleTurnLut(u);
          const entryX = leg.cornerX - leg.dirX * leg.armLen;
          const entryZ = leg.cornerZ - leg.dirZ * leg.armLen;
          outPos.set(
            entryX + leg.dirX * (lut.x * leg.arcLen) + leg.nextDirX * (lut.y * leg.arcLen),
            0,
            entryZ + leg.dirZ * (lut.x * leg.arcLen) + leg.nextDirZ * (lut.y * leg.arcLen),
          );
          const cosP = Math.cos(lut.phi);
          const sinP = Math.sin(lut.phi);
          outFwd
            .set(
              leg.dirX * cosP + leg.nextDirX * sinP,
              0,
              leg.dirZ * cosP + leg.nextDirZ * sinP,
            )
            .normalize();
          return (leg.turnSign * lut.kappa) / Math.max(1, leg.arcLen);
        }
      }

      // Otherwise check straight corridor inside this leg
      const straightStart = leg.startS + leg.incomingArcLen * 0.5;
      const straightEnd = leg.endS - leg.arcLen * 0.5;
      if (s <= straightEnd || i === routeLegs.length - 1) {
        const t = s - straightStart;
        outPos.set(
          leg.startCornerX + leg.dirX * (leg.incomingArmLen + t),
          0,
          leg.startCornerZ + leg.dirZ * (leg.incomingArmLen + t),
        );
        outFwd.set(leg.dirX, 0, leg.dirZ);
        return 0;
      }
    }

    const last = routeLegs[routeLegs.length - 1];
    outPos.set(last.cornerX, 0, last.cornerZ);
    outFwd.set(last.dirX, 0, last.dirZ);
    return 0;
  };

  /** Unified street evaluator supporting both beat-turn route mode and free winding mode. */
  const evalCityPath = (
    aheadDist: number,
    outPos: THREE.Vector3,
    outFwd: THREE.Vector3,
  ): number => {
    if ((activeTurnBeats === 'random' || activeTurnBeats > 0) && routeLegs.length > 0) {
      return evalBeatRoute(flightS + aheadDist, outPos, outFwd);
    }
    const z = flightZ - aheadDist;
    const cx = roadCenterX(z);
    const slope = roadSlopeX(z);
    outPos.set(cx, 0, z);
    outFwd.set(-slope, 0, -1).normalize();
    return 0;
  };

  const cityGuide: CityPathGuide = {
    active: false,
    groundY: 0,
    avenueHalfWidth: 14,
    sampleAhead(
      aheadDist: number,
      lateralOffset: number,
      verticalOffset: number,
      outPos: THREE.Vector3,
      outForward: THREE.Vector3,
      outRight: THREE.Vector3,
      outUp: THREE.Vector3,
    ): boolean {
      if (!this.active) return false;
      evalCityPath(aheadDist, _guideSamplePos, outForward);
      outUp.set(0, 1, 0);
      outRight.crossVectors(outForward, outUp).normalize();

      const maxSafeLat = Math.max(2.5, activeAvenueHalfWidth - 2.2);
      const clampedLat = Math.max(-maxSafeLat, Math.min(maxSafeLat, lateralOffset));

      let baseY = 12.5;
      if (activeFlightMode === 'skyline') {
        baseY = 56;
      } else if (activeFlightMode === 'orbit') {
        baseY = 26 + Math.sin(activeElapsed * 0.55) * 14;
      } else if (activeFlightMode === 'dive') {
        const diveCycle = 0.5 + 0.5 * Math.sin(activeElapsed * 0.72);
        baseY = 9.5 + Math.pow(diveCycle, 1.5) * 44;
      }

      outPos
        .set(_guideSamplePos.x, Math.max(1.6, baseY + verticalOffset), _guideSamplePos.z)
        .addScaledVector(outRight, clampedLat);
      return true;
    },
    sampleNearbySpires(
      aheadDist: number,
      maxCount: number,
      outBuffer: THREE.Vector3[],
    ): number {
      if (!this.active || spireTipCount === 0 || maxCount <= 0) return 0;
      evalCityPath(aheadDist, _guideSamplePos, _lookFwd);
      const targetX = _guideSamplePos.x;
      const targetZ = _guideSamplePos.z;

      const selected: { idx: number; distSq: number }[] = [];
      for (let i = 0; i < spireTipCount; i++) {
        const dx = spireTipsX[i] - targetX;
        const dz = spireTipsZ[i] - targetZ;
        const distSq = dx * dx + dz * dz;
        if (distSq > 95 * 95) continue;
        selected.push({ idx: i, distSq });
      }
      selected.sort((a, b) => a.distSq - b.distSq);

      const count = Math.min(maxCount, selected.length, outBuffer.length);
      for (let k = 0; k < count; k++) {
        const idx = selected[k].idx;
        outBuffer[k].set(spireTipsX[idx], spireTipsY[idx], spireTipsZ[idx]);
      }
      return count;
    },
  };

  return {
    group,

    getCityGuide() {
      return cityGuide;
    },

    update(params: CityFlythroughUpdateParams): CityFlythroughUpdateResult {
      const {
        enabled,
        camera,
        delta,
        elapsed,
        metrics,
        reducedMotion,
        palette,
        style = 'neonCyber',
        flightMode = 'avenue',
        speed = 1.0,
        density = 1.0,
        buildingHeight = 1.0,
        streetWidth = 1.0,
        audioPulse = 1.0,
        showTraffic = true,
        trafficHand = 'right',
        trafficDensity = 1.0,
        trafficColorRandom = 0,
        primaryColor,
        accentColor,
        turnBeats = 16,
        turnDirection = 'alternate',
        pulseBeats = 0,
        reverse = false,
        beatPosition,
        bpm = 128,
        intensity = 1.0,
        reactivity = 1.0,
        renderOrder = 38,
        depthTest = true,
        enterProgress = 1,
        exitProgress = 0,
        skipCameraUpdate = false,
      } = params;

      const enterClamped = THREE.MathUtils.clamp(enterProgress, 0, 1);
      const exitClamped = THREE.MathUtils.clamp(exitProgress, 0, 1);
      const enterSpace = 1 - enterClamped;
      const exitSpace = exitClamped;
      const spaceRaw = Math.max(enterSpace, exitSpace);
      const isExitingToSpace = exitSpace > 0.001 && exitSpace > enterSpace;
      const sSmooth = spaceRaw * spaceRaw * (3 - 2 * spaceRaw);
      const altCurve = Math.pow(sSmooth, 2.15);

      const edgeIn = enterSpace > 0.0001 ? THREE.MathUtils.smoothstep(enterClamped, 0.0, 0.16) : 1;
      const edgeOut =
        exitSpace > 0.0001 ? 1 - THREE.MathUtils.smoothstep(exitClamped, 0.84, 1.0) : 1;
      const edgeFadeFactor = edgeIn * edgeOut;
      const effectiveIntensity = intensity * edgeFadeFactor;

      const isActive = enabled && effectiveIntensity > 0.005;
      group.visible = isActive;
      cityGuide.active = isActive;

      if (!isActive) {
        wasEnabled = false;
        return {
          active: false,
          speedMultiplier: 1.0,
          targetFov: 65,
          groundY: 0,
          spaceAltitudeFactor: 0,
          edgeFadeFactor: 0,
        };
      }

      activeFlightMode = flightMode;
      activeElapsed = elapsed;

      if (primaryColor) {
        _primaryCol.set(primaryColor);
      } else {
        _primaryCol.setHex(palette.tunnelHex);
      }
      if (accentColor) {
        _accentCol.set(accentColor);
      } else {
        _accentCol.setHex(palette.accentHex);
      }

      const safeStreetMult = Math.max(0.6, Math.min(2.0, streetWidth));
      activeAvenueHalfWidth = 14.5 * safeStreetMult;
      cityGuide.avenueHalfWidth = activeAvenueHalfWidth;

      const bassBoost = reducedMotion ? 0 : metrics.bassEnergy * reactivity * audioPulse;
      const midBoost = reducedMotion ? 0 : metrics.midEnergy * reactivity * audioPulse;
      const highBoost = reducedMotion ? 0 : metrics.highEnergy * reactivity * audioPulse;

      const motionMult = reducedMotion ? 0.25 : 1.0;
      const safeBpm = Math.max(55, Math.min(220, bpm || 128));
      const secPerBeat = 60 / safeBpm;
      const curBeat = beatPosition !== undefined ? beatPosition : elapsed / secPerBeat;
      const nominalSpeed = 38 * Math.max(0.2, speed) * (1 + bassBoost * 0.42) * motionMult;
      const turnConfigChanged =
        turnBeats !== activeTurnBeats ||
        turnDirection !== activeTurnDir ||
        reverse !== activeReverse;
      activeTurnBeats = turnBeats;
      activeTurnDir = turnDirection;
      activeReverse = reverse;

      const isTurnsEnabled = activeTurnBeats === 'random' || activeTurnBeats > 0;

      // Determine camera elevation & subtle lateral motion
      let targetY = 12.5 + bassBoost * 1.4;
      let targetPitchOffset = -0.05;
      let lateralSway = Math.sin(elapsed * 0.55) * (activeAvenueHalfWidth * 0.2);
      let bankScale = 1.0;

      if (flightMode === 'skyline') {
        targetY = 58 + Math.sin(elapsed * 0.38) * 7 + bassBoost * 2.2;
        targetPitchOffset = -0.16;
        lateralSway = Math.sin(elapsed * 0.35) * (activeAvenueHalfWidth * 0.55);
        bankScale = 0.78;
      } else if (flightMode === 'orbit') {
        targetY = 26 + Math.sin(elapsed * 0.55) * 14 + bassBoost * 2.0;
        targetPitchOffset = -0.09 - Math.sin(elapsed * 0.55) * 0.08;
        lateralSway = Math.sin(elapsed * 0.78) * (activeAvenueHalfWidth * 0.45);
        bankScale = 1.25;
      } else if (flightMode === 'dive') {
        const diveCycle = 0.5 + 0.5 * Math.sin(elapsed * 0.72);
        const crest = Math.pow(diveCycle, 1.5);
        const prevDive = 0.5 + 0.5 * Math.sin((elapsed - 0.04) * 0.72);
        const verticalSlope = (crest - Math.pow(prevDive, 1.5)) * 18;
        targetY = 9.5 + crest * 46 + bassBoost * 1.6;
        targetPitchOffset = Math.max(-0.42, Math.min(0.25, verticalSlope * 0.22 - 0.06));
        lateralSway = Math.sin(elapsed * 0.62) * (activeAvenueHalfWidth * 0.24);
        bankScale = 1.1;
      }

      let camCenterX = 0;
      let camCenterZ = 0;
      let lookX = 0;
      let lookZ = -58;
      let targetRoll = 0;

      if (isTurnsEnabled) {
        const baseUnitsPerSec = 38 * Math.max(0.2, speed) * motionMult;
        const preferredArcLen = Math.max(46, activeAvenueHalfWidth * 3.8 + 18);

        // Reverse moves down negative beats so leg traversal and C2 corner timing match the beat seamlessly
        const progressBeat = reverse ? -curBeat : curBeat;
        const currentSpanHint =
          activeTurnBeats === 'random'
            ? getLegBeatSpan(computeLegBoundsAtBeat(progressBeat, activeTurnBeats).legIdx, activeTurnBeats)
            : activeTurnBeats;
        const beatJump = Math.abs(progressBeat - lastProgressBeat);

        if (
          !wasEnabled ||
          turnConfigChanged ||
          routeLegs.length < 3 ||
          beatJump > Math.max(3.5, currentSpanHint * 0.55)
        ) {
          resetRouteAtBeat(progressBeat, baseUnitsPerSec, secPerBeat, preferredArcLen);
        }
        lastProgressBeat = progressBeat;

        // Maintain legs cleanly around both backward lookback (for reverse travel) and forward horizon
        while (routeLegs.length > 5 && routeLegs[1].endS < flightS - 220) {
          routeLegs.shift();
        }
        while (routeLegs.length > 5 && routeLegs[routeLegs.length - 2].startS > flightS + 980) {
          routeLegs.pop();
        }
        while (routeLegs[0].startS > flightS - 200) {
          prependPrevLeg(baseUnitsPerSec, secPerBeat, preferredArcLen);
        }
        while (routeLegs[routeLegs.length - 1].endS - flightS < 880) {
          appendNextLeg(baseUnitsPerSec, secPerBeat, preferredArcLen);
        }

        // Advance `flightS` forward (positive) or backward (reverse) locked smoothly to `progressBeat`
        const activeLegIdx = routeLegs.findIndex(
          (l) => progressBeat >= l.startBeat && progressBeat < l.endBeat,
        );
        if (activeLegIdx >= 0) {
          const activeLeg = routeLegs[activeLegIdx];
          if (!reverse) {
            const beatsLeft = Math.max(0.04, activeLeg.endBeat - progressBeat);
            const timeLeft = beatsLeft * secPerBeat;
            const distLeft = activeLeg.endS - flightS;
            const beatSyncedSpeed = distLeft / Math.max(0.04, timeLeft);
            const clampedSpeed = THREE.MathUtils.clamp(
              beatSyncedSpeed,
              baseUnitsPerSec * 0.35,
              baseUnitsPerSec * 2.4,
            );
            flightS += clampedSpeed * delta;
          } else {
            const beatsLeft = Math.max(0.04, progressBeat - activeLeg.startBeat);
            const timeLeft = beatsLeft * secPerBeat;
            const distLeft = activeLeg.startS - flightS;
            const beatSyncedSpeed = distLeft / Math.max(0.04, timeLeft);
            const clampedSpeed = THREE.MathUtils.clamp(
              beatSyncedSpeed,
              -baseUnitsPerSec * 2.4,
              -baseUnitsPerSec * 0.35,
            );
            flightS += clampedSpeed * delta;
          }
        } else {
          flightS += (reverse ? -1 : 1) * nominalSpeed * delta;
        }

        // Evaluate current route position, smooth lookahead, and analytic C2 curvature
        const kappaNow = evalBeatRoute(flightS, _routePos, _routeFwd);
        _routeRight.crossVectors(_routeFwd, _upVec).normalize();

        // Taper lateral weave smoothly near/through corners so turns track cleanly down the boulevard
        const turnFactor = Math.min(1, Math.abs(kappaNow) * 28);
        const safeSway = lateralSway * (1 - turnFactor * 0.72);
        camCenterX = _routePos.x + _routeRight.x * safeSway;
        camCenterZ = _routePos.z + _routeRight.z * safeSway;

        // Generous lookahead pulls camera smoothly into corners right before the arc apex
        const lookDist = flightMode === 'skyline' ? 62 : 52;
        evalBeatRoute(flightS + lookDist, _lookTarget, _lookFwd);
        _routeRight.crossVectors(_lookFwd, _upVec).normalize();
        const aheadSway =
          Math.sin((elapsed + 1.0) * (flightMode === 'orbit' ? 0.78 : 0.55)) *
          (activeAvenueHalfWidth * 0.14) *
          (1 - turnFactor * 0.8);
        lookX = _lookTarget.x + _routeRight.x * aheadSway;
        lookZ = _lookTarget.z + _routeRight.z * aheadSway;

        // Smooth C2 roll proportional to corner curvature
        const aheadKappa = evalBeatRoute(flightS + (reverse ? -10 : 14), _guideSamplePos, _lookFwd);
        const blendedKappa = kappaNow * 0.65 + aheadKappa * 0.35;
        targetRoll = THREE.MathUtils.clamp(
          blendedKappa * 15.5 * bankScale * (reverse ? 0.75 : 1.0),
          -0.4,
          0.4,
        );
      } else {
        // Classic gentle winding boulevard when Beat Turns = Off (forward or reverse)
        flightZ += (reverse ? 1 : -1) * nominalSpeed * delta;
        const slopeNow = roadSlopeX(flightZ);
        camCenterX = roadCenterX(flightZ) + lateralSway;
        camCenterZ = flightZ;
        const roadAheadZ = flightZ - 58;
        lookX =
          roadCenterX(roadAheadZ) +
          Math.sin((elapsed + 1.1) * (flightMode === 'orbit' ? 0.78 : 0.55)) *
            (activeAvenueHalfWidth * 0.16);
        lookZ = roadAheadZ;
        targetRoll = THREE.MathUtils.clamp(-slopeNow * 0.52 * bankScale, -0.36, 0.36);
      }

      if (!wasEnabled || turnConfigChanged) {
        smoothedCamX = camCenterX;
        smoothedCamZ = camCenterZ;
        smoothedCamY = targetY;
        smoothedRoll = 0;
        wasEnabled = true;
      } else {
        smoothedCamX = THREE.MathUtils.damp(smoothedCamX, camCenterX, 7.2, delta);
        smoothedCamZ = THREE.MathUtils.damp(smoothedCamZ, camCenterZ, 7.2, delta);
        smoothedCamY = THREE.MathUtils.damp(smoothedCamY, targetY, 5.2, delta);
      }

      smoothedRoll = THREE.MathUtils.damp(smoothedRoll, targetRoll, 4.2, delta);

      const orbitalFovBoost =
        reducedMotion || spaceRaw <= 0.001 ? 0 : Math.sin(sSmooth * Math.PI) * 14;
      const targetFov =
        (flightMode === 'skyline' ? 74 : 70) +
        (reducedMotion ? 0 : bassBoost * 7 + highBoost * 3) +
        orbitalFovBoost;

      if (!skipCameraUpdate) {
        // Compute unit horizontal street basis for orbital dive-in / climb-out trajectory
        _streetFwd.set(lookX - smoothedCamX, 0, lookZ - smoothedCamZ);
        if (_streetFwd.lengthSq() < 1e-4) {
          _streetFwd.set(0, 0, -1);
        } else {
          _streetFwd.normalize();
        }
        _streetRight.crossVectors(_streetFwd, _upVec).normalize();

        const maxOrbitAlt = reducedMotion ? 540 : 1120;
        const maxOrbitBack = (isExitingToSpace ? 380 : 340) * (reducedMotion ? 0.65 : 1.0);
        const orbitAltOffset = altCurve * maxOrbitAlt;
        const orbitBackOffset = altCurve * maxOrbitBack;
        const orbitSweepLat =
          Math.sin(sSmooth * Math.PI) * (reducedMotion ? 14 : 56) * (isExitingToSpace ? -1 : 1);

        _camTargetPos.set(
          smoothedCamX - _streetFwd.x * orbitBackOffset + _streetRight.x * orbitSweepLat,
          smoothedCamY + orbitAltOffset,
          smoothedCamZ - _streetFwd.z * orbitBackOffset + _streetRight.z * orbitSweepLat,
        );

        _camLookPos.set(lookX, Math.max(2.5, smoothedCamY + targetPitchOffset * 58), lookZ);
        if (sSmooth > 0.001) {
          const lookOrbitBlend = THREE.MathUtils.smoothstep(sSmooth, 0.04, 0.72);
          _orbitLookPos.set(
            smoothedCamX + _streetFwd.x * 72,
            18,
            smoothedCamZ + _streetFwd.z * 72,
          );
          _camLookPos.lerp(_orbitLookPos, lookOrbitBlend);
        }

        camera.position.copy(_camTargetPos);

        _camFwd.subVectors(_camLookPos, _camTargetPos).normalize();
        _camRight.crossVectors(_camFwd, _upVec).normalize();
        _camUp.crossVectors(_camRight, _camFwd).normalize();

        _basisMat.makeBasis(_camRight, _camUp, _camFwd.clone().negate());
        camera.quaternion.setFromRotationMatrix(_basisMat);

        const orbitalRoll =
          Math.sin(sSmooth * Math.PI) *
          (reducedMotion ? 0.04 : 0.16) *
          (isExitingToSpace ? -1 : 1);
        const finalRoll = smoothedRoll * (1 - sSmooth * 0.7) + orbitalRoll;
        if (Math.abs(finalRoll) > 1e-4) {
          _rollQuat.setFromAxisAngle(_camFwd, finalRoll);
          camera.quaternion.premultiply(_rollQuat).normalize();
        }
      }

      // Snap infinite ground grid & orbital metropolis disc under street focus
      const snappedGroundX = Math.floor(smoothedCamX / CELL_X) * CELL_X;
      const snappedGroundZ = Math.floor(smoothedCamZ / CELL_Z) * CELL_Z;
      groundMesh.position.set(snappedGroundX, -0.1, snappedGroundZ);
      orbitalGlowMesh.position.set(smoothedCamX, -0.35, smoothedCamZ);

      // Update dynamic Neon Boulevard Ribbon geometry along active street path
      const roadHalfW = activeAvenueHalfWidth * 0.92;
      const ribbonSpan = ROAD_LOOKBACK + ROAD_LOOKAHEAD;
      const uvRepeatZ = ribbonSpan / 48;

      for (let i = 0; i <= ROAD_RIBBON_SEGMENTS; i++) {
        const u = i / ROAD_RIBBON_SEGMENTS;
        const aheadOffset = -ROAD_LOOKBACK + u * ribbonSpan;
        evalCityPath(aheadOffset, _routePos, _routeFwd);
        // Right normal in XZ plane: fwd × up = (-fwdZ, 0, fwdX)
        const rx = -_routeFwd.z;
        const rz = _routeFwd.x;

        const vLeft = i * 2;
        const vRight = i * 2 + 1;

        ribbonPos[vLeft * 3] = _routePos.x - rx * roadHalfW;
        ribbonPos[vLeft * 3 + 1] = 0.04;
        ribbonPos[vLeft * 3 + 2] = _routePos.z - rz * roadHalfW;

        ribbonPos[vRight * 3] = _routePos.x + rx * roadHalfW;
        ribbonPos[vRight * 3 + 1] = 0.04;
        ribbonPos[vRight * 3 + 2] = _routePos.z + rz * roadHalfW;

        const baseCoord = isTurnsEnabled ? flightS + aheadOffset : -(flightZ - aheadOffset);
        const vCoord = -(baseCoord / ribbonSpan) * uvRepeatZ;
        ribbonUv[vLeft * 2] = 0;
        ribbonUv[vLeft * 2 + 1] = vCoord;
        ribbonUv[vRight * 2] = 1;
        ribbonUv[vRight * 2 + 1] = vCoord;
      }
      roadPosAttr.needsUpdate = true;
      roadUvAttr.needsUpdate = true;

      // Beat-synced building pulse envelope (always forward with the music beat, regardless of reverse flight)
      const beatCycleFrac =
        pulseBeats > 0 ? (((curBeat % pulseBeats) + pulseBeats) % pulseBeats) / pulseBeats : 0;
      const beatPulseEnv =
        pulseBeats > 0 && !reducedMotion ? Math.pow(1 - beatCycleFrac, 2.2) : 0;
      const beatCycleIdx = pulseBeats > 0 ? Math.floor(curBeat / pulseBeats) : 0;
      const beatGlowBoost =
        pulseBeats > 0 ? beatPulseEnv * 0.85 * Math.max(0.3, audioPulse) : 0;

      // Apply style materials
      const isWire = style === 'wireframeGrid';
      const isChrome = style === 'chromeMetropolis';
      const isSynth = style === 'synthwave';

      if (isWire) {
        if (towerMesh.material !== towerWireMat) {
          towerMesh.material = towerWireMat;
          crownMesh.material = crownWireMat;
        }
        towerWireMat.color.copy(_primaryCol);
        towerWireMat.opacity = Math.min(
          1,
          (0.72 + highBoost * 0.25 + beatGlowBoost * 0.22) * effectiveIntensity,
        );
        crownWireMat.color.copy(_accentCol);
        crownWireMat.opacity = Math.min(
          1,
          (0.78 + bassBoost * 0.22 + beatGlowBoost * 0.22) * effectiveIntensity,
        );
      } else {
        if (towerMesh.material !== towerSolidMat) {
          towerMesh.material = towerSolidMat;
          crownMesh.material = crownMat;
        }
        const applySolidStyle = (mat: THREE.MeshStandardMaterial) => {
          mat.roughness = isChrome ? 0.14 : isSynth ? 0.34 : 0.24;
          mat.metalness = isChrome ? 0.94 : isSynth ? 0.58 : 0.74;
          mat.emissive.copy(isSynth ? _accentCol : _primaryCol).lerp(
            isSynth ? _primaryCol : _accentCol,
            0.25 + midBoost * 0.25,
          );
          mat.emissiveIntensity =
            (isChrome ? 0.55 : isSynth ? 1.35 : 1.15) *
            (0.85 + bassBoost * 0.65 + beatGlowBoost + sSmooth * 0.55) *
            effectiveIntensity;
          mat.opacity = Math.min(1, 0.98 * effectiveIntensity);
        };
        applySolidStyle(towerSolidMat);
        applySolidStyle(crownMat);
      }

      roadMat.color.copy(_primaryCol).lerp(_accentCol, isSynth ? 0.55 : 0.2);
      roadMat.opacity = Math.min(1, (0.88 + bassBoost * 0.12) * effectiveIntensity);
      groundMat.color.copy(_primaryCol).multiplyScalar(isSynth ? 0.45 : 0.32);
      groundMat.opacity = Math.min(1, 0.9 * effectiveIntensity);
      spireMat.opacity = Math.min(1, 0.95 * effectiveIntensity);
      bridgeMat.opacity = Math.min(1, 0.85 * effectiveIntensity);

      // Orbital metropolis glow disc brightens smoothly as camera ascends into space
      const orbitalVisibility = THREE.MathUtils.smoothstep(sSmooth, 0.04, 0.58);
      orbitalGlowMesh.visible = orbitalVisibility > 0.005;
      if (orbitalGlowMesh.visible) {
        _orbitalTint.copy(_primaryCol).lerp(_accentCol, isSynth ? 0.5 : 0.28);
        orbitalMat.color.copy(_orbitalTint);
        orbitalMat.opacity = Math.min(
          1,
          orbitalVisibility * (0.82 + bassBoost * 0.18) * effectiveIntensity,
        );
      }

      // Stream architectural city blocks around active corridor
      const densityClamped = Math.max(0.35, Math.min(1.5, density));
      const heightMult = Math.max(0.35, Math.min(2.2, buildingHeight));

      let towerIdx = 0;
      let crownIdx = 0;
      let spireIdx = 0;
      let bridgeIdx = 0;
      spireTipCount = 0;

      _baseDarkCol.set(isChrome ? '#dbeafe' : isSynth ? '#241445' : '#121c36');

      if (isTurnsEnabled && routeLegs.length > 0) {
        // Collect visible active straight/turned street segments in a compact bounding box
        let minWorldX = camCenterX - 150;
        let maxWorldX = camCenterX + 150;
        let minWorldZ = camCenterZ - 150;
        let maxWorldZ = camCenterZ + 150;
        const activeLegs: CityLeg[] = [];
        for (let i = 0; i < routeLegs.length; i++) {
          const leg = routeLegs[i];
          if (leg.endS < flightS - 95 || leg.startS > flightS + 680) continue;
          activeLegs.push(leg);
          minWorldX = Math.min(minWorldX, leg.startCornerX - 155, leg.cornerX - 155);
          maxWorldX = Math.max(maxWorldX, leg.startCornerX + 155, leg.cornerX + 155);
          minWorldZ = Math.min(minWorldZ, leg.startCornerZ - 155, leg.cornerZ - 155);
          maxWorldZ = Math.max(maxWorldZ, leg.startCornerZ + 155, leg.cornerZ + 155);
        }

        // Clamp bounding box around camera reach so large loops don't exceed instanced capacity
        minWorldX = Math.max(minWorldX, camCenterX - 580);
        maxWorldX = Math.min(maxWorldX, camCenterX + 580);
        minWorldZ = Math.max(minWorldZ, camCenterZ - 580);
        maxWorldZ = Math.min(maxWorldZ, camCenterZ + 580);

        // Place overhead neon skybridges along straight sections between corners
        for (let i = 0; i < activeLegs.length && bridgeIdx < MAX_BRIDGES; i++) {
          const leg = activeLegs[i];
          const straightStart = leg.startS + leg.incomingArcLen * 0.5 + 18;
          const straightEnd = leg.endS - leg.arcLen * 0.5 - 18;
          for (
            let bs = Math.ceil(straightStart / 110) * 110;
            bs <= straightEnd && bridgeIdx < MAX_BRIDGES;
            bs += 110
          ) {
            if (bs < flightS - 20 || bs > flightS + 620) continue;
            evalBeatRoute(bs, _routePos, _routeFwd);
            const bridgeY = 24 + hash2D(Math.round(bs), leg.legIdx, 3.1) * 18;
            const spanWidth = activeAvenueHalfWidth * 2.35;
            const yaw = Math.atan2(_routeFwd.x, -_routeFwd.z);

            _dummyPos.set(_routePos.x, bridgeY, _routePos.z);
            _euler.set(0, -yaw, 0);
            _dummyQuat.setFromEuler(_euler);
            _dummyScale.set(spanWidth, 1.0 + bassBoost * 0.35, 1.0);
            _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
            bridgeMesh.setMatrixAt(bridgeIdx, _dummyMatrix);

            _instanceCol
              .copy(bridgeIdx % 2 === 0 ? _primaryCol : _accentCol)
              .multiplyScalar(0.85 + highBoost * 0.4);
            bridgeMesh.setColorAt(bridgeIdx, _instanceCol);
            bridgeIdx++;
          }
        }

        const ixMin = Math.floor(minWorldX / CELL_X);
        const ixMax = Math.ceil(maxWorldX / CELL_X);
        const izMin = Math.floor(minWorldZ / CELL_Z);
        const izMax = Math.ceil(maxWorldZ / CELL_Z);

        for (let iz = izMin; iz <= izMax && towerIdx < MAX_BUILDINGS; iz++) {
          const cellZ = iz * CELL_Z;
          for (let ix = ixMin; ix <= ixMax && towerIdx < MAX_BUILDINGS; ix++) {
            const cellX = ix * CELL_X;
            const jitterX = (hash2D(ix, iz, 2.4) - 0.5) * 4.5;
            const jitterZ = (hash2D(ix, iz, 3.6) - 0.5) * 4.5;
            const worldX = cellX + jitterX;
            const worldZ = cellZ + jitterZ;

            // Quick distance check against camera and active street segments
            const camDx = worldX - camCenterX;
            const camDz = worldZ - camCenterZ;
            if (camDx * camDx + camDz * camDz > 620 * 620) continue;

            let minDistSq = Infinity;
            for (let k = 0; k < activeLegs.length; k++) {
              const leg = activeLegs[k];
              const dSq = distSqPointToSegment(
                worldX,
                worldZ,
                leg.startCornerX,
                leg.startCornerZ,
                leg.cornerX,
                leg.cornerZ,
              );
              if (dSq < minDistSq) minDistSq = dSq;
            }
            if (minDistSq > 152 * 152) continue;

            const footprintW = 10.5 + hash2D(ix, iz, 4.8) * 9.5;
            const footprintD = 10.5 + hash2D(ix, iz, 5.9) * 9.5;
            const minClearance = activeAvenueHalfWidth + Math.max(footprintW, footprintD) * 0.58 + 3.2;
            if (minDistSq < minClearance * minClearance) continue;

            const distNorm = Math.sqrt(minDistSq) / 152;
            const keepProb = Math.min(0.96, 0.72 * densityClamped - distNorm * 0.16);
            if (hash2D(ix, iz, 1.2) > keepProb) continue;

            const rndH = hash2D(ix, iz, 7.1);
            const isSupertall = rndH > 0.84;
            const baseH = isSupertall
              ? 74 + hash2D(ix, iz, 8.3) * 68
              : 22 + rndH * 52;
            const eqPhase = hash2D(ix, iz, 9.7) * Math.PI * 2;
            const eqPulse =
              pulseBeats > 0
                ? 1 +
                  beatPulseEnv *
                    Math.max(0.28, 0.45 + bassBoost * 0.55) *
                    Math.max(0.35, reactivity) *
                    Math.max(0.3, audioPulse) *
                    0.42 *
                    (0.65 + 0.35 * (0.5 + 0.5 * Math.sin(eqPhase + beatCycleIdx * 1.9)))
                : 1 +
                  (Math.sin(elapsed * 4.5 + eqPhase) * 0.5 + 0.5) *
                    bassBoost *
                    0.28;
            const h = Math.max(8, baseH * heightMult * eqPulse);

            _dummyPos.set(worldX, 0, worldZ);
            _dummyQuat.identity();
            _dummyScale.set(footprintW, h, footprintD);
            _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
            towerMesh.setMatrixAt(towerIdx, _dummyMatrix);

            const colorMix = hash2D(ix, iz, 11.4);
            _instanceCol
              .copy(_baseDarkCol)
              .lerp(
                colorMix > 0.55 ? _accentCol : _primaryCol,
                (isChrome ? 0.25 : 0.42) + beatGlowBoost * 0.18,
              );
            towerMesh.setColorAt(towerIdx, _instanceCol);
            towerIdx++;

            let crownTopY = h;
            if (h > 34 && hash2D(ix, iz, 14.2) > 0.35 && crownIdx < MAX_CROWNS) {
              const cW = footprintW * 0.64;
              const cD = footprintD * 0.64;
              const cH = h * (0.18 + hash2D(ix, iz, 15.8) * 0.14);
              _dummyPos.set(worldX, h, worldZ);
              _dummyScale.set(cW, cH, cD);
              _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
              crownMesh.setMatrixAt(crownIdx, _dummyMatrix);

              _instanceCol
                .copy(_baseDarkCol)
                .lerp(
                  colorMix > 0.55 ? _primaryCol : _accentCol,
                  0.55 + beatGlowBoost * 0.22,
                );
              crownMesh.setColorAt(crownIdx, _instanceCol);
              crownIdx++;
              crownTopY = h + cH;
            }

            if ((isSupertall || hash2D(ix, iz, 18.6) > 0.68) && spireIdx < MAX_SPIRES) {
              const spireH = 10 + hash2D(ix, iz, 19.3) * 18 * heightMult;
              _dummyPos.set(worldX, crownTopY, worldZ);
              _dummyScale.set(1.0, spireH, 1.0);
              _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
              spireMesh.setMatrixAt(spireIdx, _dummyMatrix);

              _spireCol
                .copy(spireIdx % 2 === 0 ? _primaryCol : _accentCol)
                .multiplyScalar(1.1 + highBoost * 0.6 + beatGlowBoost * 0.65);
              spireMesh.setColorAt(spireIdx, _spireCol);
              spireIdx++;

              if (spireTipCount < MAX_SPIRES) {
                spireTipsX[spireTipCount] = worldX;
                spireTipsY[spireTipCount] = crownTopY + spireH;
                spireTipsZ[spireTipCount] = worldZ;
                spireTipCount++;
              }
            }
          }
        }
      } else {
        // Classic winding -Z corridor block streaming
        const camCellZ = Math.floor(flightZ / CELL_Z);
        for (let r = -GRID_ROWS_BACK; r <= GRID_ROWS_AHEAD; r++) {
          const iz = camCellZ - r;
          const cellZ = iz * CELL_Z;
          const roadXAtRow = roadCenterX(cellZ);
          const centerCellX = Math.round(roadXAtRow / CELL_X);

          if (iz % 5 === 0 && bridgeIdx < MAX_BRIDGES && r >= -1) {
            const bridgeY = 24 + hash2D(iz, 7, 3.1) * 18;
            const spanWidth = activeAvenueHalfWidth * 2.35;
            const slope = roadSlopeX(cellZ);
            const yaw = -Math.atan(slope);

            _dummyPos.set(roadXAtRow, bridgeY, cellZ);
            _euler.set(0, yaw, 0);
            _dummyQuat.setFromEuler(_euler);
            _dummyScale.set(spanWidth, 1.0 + bassBoost * 0.35, 1.0);
            _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
            bridgeMesh.setMatrixAt(bridgeIdx, _dummyMatrix);

            _instanceCol
              .copy(iz % 10 === 0 ? _primaryCol : _accentCol)
              .multiplyScalar(0.85 + highBoost * 0.4);
            bridgeMesh.setColorAt(bridgeIdx, _instanceCol);
            bridgeIdx++;
          }

          for (let dx = -GRID_HALF_X; dx <= GRID_HALF_X; dx++) {
            const ix = centerCellX + dx;
            const rndExist = hash2D(ix, iz, 1.2);
            const edgeFade = Math.abs(dx) / GRID_HALF_X;
            const keepProb = Math.min(0.96, 0.68 * densityClamped - edgeFade * 0.14);
            if (rndExist > keepProb) continue;

            const jitterX = (hash2D(ix, iz, 2.4) - 0.5) * 4.5;
            const jitterZ = (hash2D(ix, iz, 3.6) - 0.5) * 4.0;
            const worldX = ix * CELL_X + jitterX;
            const worldZ = cellZ + jitterZ;

            const footprintW = 10.5 + hash2D(ix, iz, 4.8) * 9.5;
            const footprintD = 10.5 + hash2D(ix, iz, 5.9) * 9.5;
            const roadDist = Math.abs(worldX - roadCenterX(worldZ));
            const minClearance = activeAvenueHalfWidth + Math.max(footprintW, footprintD) * 0.55 + 2.2;
            if (roadDist < minClearance) continue;

            if (towerIdx >= MAX_BUILDINGS) continue;

            const rndH = hash2D(ix, iz, 7.1);
            const isSupertall = rndH > 0.84;
            const baseH = isSupertall
              ? 74 + hash2D(ix, iz, 8.3) * 68
              : 22 + rndH * 52;
            const eqPhase = hash2D(ix, iz, 9.7) * Math.PI * 2;
            const eqPulse =
              pulseBeats > 0
                ? 1 +
                  beatPulseEnv *
                    Math.max(0.28, 0.45 + bassBoost * 0.55) *
                    Math.max(0.35, reactivity) *
                    Math.max(0.3, audioPulse) *
                    0.42 *
                    (0.65 + 0.35 * (0.5 + 0.5 * Math.sin(eqPhase + beatCycleIdx * 1.9)))
                : 1 +
                  (Math.sin(elapsed * 4.5 + eqPhase) * 0.5 + 0.5) *
                    bassBoost *
                    0.28;
            const h = Math.max(8, baseH * heightMult * eqPulse);

            _dummyPos.set(worldX, 0, worldZ);
            _dummyQuat.identity();
            _dummyScale.set(footprintW, h, footprintD);
            _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
            towerMesh.setMatrixAt(towerIdx, _dummyMatrix);

            const colorMix = hash2D(ix, iz, 11.4);
            _instanceCol
              .copy(_baseDarkCol)
              .lerp(
                colorMix > 0.55 ? _accentCol : _primaryCol,
                (isChrome ? 0.25 : 0.42) + beatGlowBoost * 0.18,
              );
            towerMesh.setColorAt(towerIdx, _instanceCol);
            towerIdx++;

            let crownTopY = h;
            if (h > 34 && hash2D(ix, iz, 14.2) > 0.35 && crownIdx < MAX_CROWNS) {
              const cW = footprintW * 0.64;
              const cD = footprintD * 0.64;
              const cH = h * (0.18 + hash2D(ix, iz, 15.8) * 0.14);
              _dummyPos.set(worldX, h, worldZ);
              _dummyScale.set(cW, cH, cD);
              _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
              crownMesh.setMatrixAt(crownIdx, _dummyMatrix);

              _instanceCol
                .copy(_baseDarkCol)
                .lerp(
                  colorMix > 0.55 ? _primaryCol : _accentCol,
                  0.55 + beatGlowBoost * 0.22,
                );
              crownMesh.setColorAt(crownIdx, _instanceCol);
              crownIdx++;
              crownTopY = h + cH;
            }

            if ((isSupertall || hash2D(ix, iz, 18.6) > 0.68) && spireIdx < MAX_SPIRES) {
              const spireH = 10 + hash2D(ix, iz, 19.3) * 18 * heightMult;
              _dummyPos.set(worldX, crownTopY, worldZ);
              _dummyScale.set(1.0, spireH, 1.0);
              _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
              spireMesh.setMatrixAt(spireIdx, _dummyMatrix);

              _spireCol
                .copy(spireIdx % 2 === 0 ? _primaryCol : _accentCol)
                .multiplyScalar(1.1 + highBoost * 0.6 + beatGlowBoost * 0.65);
              spireMesh.setColorAt(spireIdx, _spireCol);
              spireIdx++;

              if (spireTipCount < MAX_SPIRES) {
                spireTipsX[spireTipCount] = worldX;
                spireTipsY[spireTipCount] = crownTopY + spireH;
                spireTipsZ[spireTipCount] = worldZ;
                spireTipCount++;
              }
            }
          }
        }
      }

      towerMesh.count = towerIdx;
      crownMesh.count = crownIdx;
      spireMesh.count = spireIdx;
      bridgeMesh.count = bridgeIdx;

      towerMesh.instanceMatrix.needsUpdate = true;
      if (towerMesh.instanceColor) towerMesh.instanceColor.needsUpdate = true;
      crownMesh.instanceMatrix.needsUpdate = true;
      if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
      spireMesh.instanceMatrix.needsUpdate = true;
      if (spireMesh.instanceColor) spireMesh.instanceColor.needsUpdate = true;
      bridgeMesh.instanceMatrix.needsUpdate = true;
      if (bridgeMesh.instanceColor) bridgeMesh.instanceColor.needsUpdate = true;

      // 8. Hover-Traffic Light Drones curving smoothly along the active street lanes
      if (showTraffic) {
        const safeTrafficDensity = Math.max(0.1, Math.min(3.0, trafficDensity));
        const activeTrafficCount = Math.max(
          2,
          Math.min(MAX_TRAFFIC, Math.round((BASE_TRAFFIC_COUNT * safeTrafficDensity) / 2) * 2),
        );
        const handSign = trafficHand === 'left' ? -1 : 1;
        const safeColorRandom = Math.max(0, Math.min(1, trafficColorRandom));

        trafficMesh.visible = true;
        const trafficSpan = 560;
        for (let i = 0; i < activeTrafficCount; i++) {
          const laneSign = i % 2 === 0 ? -1 : 1;
          const travelSign = laneSign * handSign;
          const laneFrac = 0.25 + hash2D(i, 4, 21.1) * 0.55;
          const droneSpeed = (48 + hash2D(i, 9, 22.3) * 52) * Math.max(0.4, speed);
          const rawOffset =
            ((hash2D(i, 1, 23.5) * trafficSpan + elapsed * droneSpeed * travelSign) % trafficSpan +
              trafficSpan) %
            trafficSpan;
          const aheadDist = rawOffset - 40;
          evalCityPath(aheadDist, _routePos, _routeFwd);
          const rx = -_routeFwd.z;
          const rz = _routeFwd.x;
          const lat = laneSign * activeAvenueHalfWidth * laneFrac;
          const cy = 4.2 + hash2D(i, 3, 24.7) * 32;
          const yaw = Math.atan2(-_routeFwd.x, -_routeFwd.z);

          _dummyPos.set(_routePos.x + rx * lat, cy, _routePos.z + rz * lat);
          _euler.set(0, yaw, 0);
          _dummyQuat.setFromEuler(_euler);
          _dummyScale.set(1, 1, 1 + bassBoost * 0.75);
          _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
          trafficMesh.setMatrixAt(i, _dummyMatrix);

          _instanceCol.copy(travelSign > 0 ? _accentCol : _primaryCol);
          if (safeColorRandom > 0.001) {
            const randHue = hash2D(i, 7, 29.3);
            const randSat = 0.78 + hash2D(i, 11, 31.7) * 0.22;
            const randLight = 0.52 + hash2D(i, 13, 37.1) * 0.18;
            _trafficRandCol.setHSL(randHue, randSat, randLight);
            _instanceCol.lerp(_trafficRandCol, safeColorRandom);
          }
          _instanceCol.multiplyScalar(1.2 + highBoost * 0.5);
          trafficMesh.setColorAt(i, _instanceCol);
        }
        trafficMesh.count = activeTrafficCount;
        trafficMesh.instanceMatrix.needsUpdate = true;
        if (trafficMesh.instanceColor) trafficMesh.instanceColor.needsUpdate = true;
        trafficMat.opacity = Math.min(1, 0.92 * effectiveIntensity);
      } else {
        trafficMesh.visible = false;
      }

      // Apply layer ordering & depth test controls
      orbitalGlowMesh.renderOrder = renderOrder - 0.05;
      groundMesh.renderOrder = renderOrder;
      roadMesh.renderOrder = renderOrder + 0.05;
      towerMesh.renderOrder = renderOrder + 0.1;
      crownMesh.renderOrder = renderOrder + 0.15;
      spireMesh.renderOrder = renderOrder + 0.2;
      bridgeMesh.renderOrder = renderOrder + 0.25;
      trafficMesh.renderOrder = renderOrder + 0.3;

      orbitalMat.depthTest = depthTest;
      groundMat.depthTest = depthTest;
      roadMat.depthTest = depthTest;
      towerSolidMat.depthTest = depthTest;
      towerWireMat.depthTest = depthTest;
      crownMat.depthTest = depthTest;
      crownWireMat.depthTest = depthTest;
      spireMat.depthTest = depthTest;
      bridgeMat.depthTest = depthTest;
      trafficMat.depthTest = depthTest;

      return {
        active: true,
        speedMultiplier: 1.0 + Math.min(1.5, bassBoost * 0.75) + Math.sin(sSmooth * Math.PI) * 0.9,
        targetFov,
        groundY: 0,
        spaceAltitudeFactor: altCurve,
        edgeFadeFactor,
      };
    },

    dispose() {
      scene.remove(group);
      orbitalGeo.dispose();
      orbitalMat.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      roadGeo.dispose();
      roadMat.dispose();
      towerGeo.dispose();
      towerSolidMat.dispose();
      towerWireMat.dispose();
      crownMat.dispose();
      crownWireMat.dispose();
      spireGeo.dispose();
      spireMat.dispose();
      bridgeGeo.dispose();
      bridgeMat.dispose();
      trafficGeo.dispose();
      trafficMat.dispose();
      towerMesh.dispose();
      crownMesh.dispose();
      spireMesh.dispose();
      bridgeMesh.dispose();
      trafficMesh.dispose();
      winTextures.dispose();
      roadTexture.dispose();
      groundTexture.dispose();
      groundAlphaMask.dispose();
      orbitalTexture.dispose();
    },
  };
}
