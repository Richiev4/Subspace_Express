import * as THREE from 'three';
import type { AudioMetrics, CloudFlightMode, PaletteConfig } from '../types/visualizer';

export interface CloudFlythroughUpdateParams {
  enabled: boolean;
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  /** 0 = Calm sunlit sky, 0.5 = Moody overcast, 1 = Severe thunderstorm */
  storminess?: number;
  /** Forward flight speed multiplier (0.2..3.0) */
  speed?: number;
  /** Cloud cover / density multiplier (0.3..2.0) */
  density?: number;
  /** Rain amount multiplier (0 = off, 1 = weather-linked, >1 = heavy/forced) */
  rain?: number;
  /** Lightning frequency & power multiplier (0 = off, 1 = weather-linked, >1 = intense) */
  lightning?: number;
  /** Wind sway / cloud roll turbulence (0..2.0) */
  turbulence?: number;
  /** Flight path mode: 'gaps' autonomously weaves through cloud openings, 'straight' flies straight ahead */
  flightMode?: CloudFlightMode;
  /** Autonomous gap-seeking flight agility (0 = straight flight, 1 = natural gap weaving, 2 = agile) */
  gapSeek?: number;
  /** Optional custom tint for clouds (undefined = natural weather colors) */
  cloudColor?: string;
  /** Optional custom lightning color (undefined = electric blue-white) */
  lightningColor?: string;
  /** World-locked City Sky mode: fixed South (+Z) Sun & high-altitude world-space cloud canopy */
  citySkyMode?: boolean;
  /** Ground street Y coordinate when linked to 3D City (default -18) */
  cityGroundY?: number;
  /** Sun elevation angle in degrees above Southern horizon (5..65, default 22) */
  sunElevation?: number;
  /** Render order of the 3D City layer so sky draws behind and clouds/rain/lightning depth-test cleanly */
  cityRenderOrder?: number;
  /** Layer opacity / intensity multiplier */
  intensity?: number;
  /** Audio reactivity multiplier */
  reactivity?: number;
  /** Explicit renderOrder from timeline layer stack */
  renderOrder?: number;
  /** Whether to test scene depth */
  depthTest?: boolean;
}

export interface CloudFlythroughUpdateResult {
  active: boolean;
  citySkyActive: boolean;
  horizonColor: THREE.Color;
  flashIntensity: number;
  storminess: number;
}

export interface CloudPathGuide {
  active: boolean;
  gapSeeking: boolean;
  forwardSpeed: number;
  sampleAhead: (
    aheadDist: number,
    outPos: THREE.Vector3,
    outForward: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
  ) => boolean;
}

export interface CloudFlythroughSystem {
  group: THREE.Group;
  getCloudGuide: () => CloudPathGuide;
  update: (params: CloudFlythroughUpdateParams) => CloudFlythroughUpdateResult;
  dispose: () => void;
}

// Reusable module-scope math helpers (zero GC in render loop)
const _camQuat = new THREE.Quaternion();
const _camRight = new THREE.Vector3(1, 0, 0);
const _camUp = new THREE.Vector3(0, 1, 0);
const _camFwd = new THREE.Vector3(0, 0, -1);
const _worldUp = new THREE.Vector3(0, 1, 0);
const _localCamFwd = new THREE.Vector3(0, 0, -1);
const _turbulenceEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _turbulenceQuat = new THREE.Quaternion();
const _pilotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pilotQuat = new THREE.Quaternion();
const _pilotInvQuat = new THREE.Quaternion();
const _localGroupQuat = new THREE.Quaternion();
const _localGroupInvQuat = new THREE.Quaternion();
const _puffMatrix = new THREE.Matrix4();
const _puffPos = new THREE.Vector3();
const _puffScale = new THREE.Vector3();
const _identityQuat = new THREE.Quaternion();
const _sunDir = new THREE.Vector3(0.28, 0.34, -0.9).normalize();
const _cloudSunDir = new THREE.Vector3(0.28, 0.34, -0.9).normalize();
const _skyFlashDir = new THREE.Vector3(0, 0.2, -1).normalize();

// Pre-allocated look-ahead gap scanner grid (9x5 = 45 candidate flight corridors, zero per-frame GC)
const GAP_GRID_COLS = 9;
const GAP_GRID_ROWS = 5;
const GAP_CANDIDATE_COUNT = GAP_GRID_COLS * GAP_GRID_ROWS;
const GAP_GRID_X = new Float32Array(GAP_CANDIDATE_COUNT);
const GAP_GRID_Y = new Float32Array(GAP_CANDIDATE_COUNT);
const GAP_GRID_COST = new Float32Array(GAP_CANDIDATE_COUNT);
{
  let idx = 0;
  for (let row = 0; row < GAP_GRID_ROWS; row++) {
    const ny = (row / (GAP_GRID_ROWS - 1)) * 2 - 1; // -1..1
    const cy = ny * 21;
    for (let col = 0; col < GAP_GRID_COLS; col++) {
      const nx = (col / (GAP_GRID_COLS - 1)) * 2 - 1; // -1..1
      GAP_GRID_X[idx] = nx * 46;
      GAP_GRID_Y[idx] = cy;
      idx++;
    }
  }
}

// Multi-depth corridor guide nodes (ahead distances in cloud-group space, zero per-frame GC)
const CLOUD_GUIDE_NODE_COUNT = 7;
const CLOUD_GUIDE_DISTS = new Float32Array([0, 32, 66, 100, 134, 170, 206]);
const _guideLocalPos = new THREE.Vector3();
const _guideLocalFwd = new THREE.Vector3();
const _guideLocalRight = new THREE.Vector3();
const _guideLocalUp = new THREE.Vector3();

const _skyZenithCalm = new THREE.Color(0x1b5eb8);
const _skyZenithOvercast = new THREE.Color(0x23354d);
const _skyZenithStorm = new THREE.Color(0x070c17);
const _skyHorizonCalm = new THREE.Color(0x9bd3ff);
const _skyHorizonOvercast = new THREE.Color(0x6e839a);
const _skyHorizonStorm = new THREE.Color(0x1a2638);
const _skyZenith = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _sunColorCalm = new THREE.Color(0xfff1d6);
const _sunColorLow = new THREE.Color(0xffbd78);
const _sunColorStorm = new THREE.Color(0x5f7490);
const _sunColor = new THREE.Color();

const _cloudTopCalm = new THREE.Color(0xf8fbff);
const _cloudTopOvercast = new THREE.Color(0x95a5b8);
const _cloudTopStorm = new THREE.Color(0x334157);
const _cloudTop = new THREE.Color();

const _cloudBottomCalm = new THREE.Color(0x88acd4);
const _cloudBottomOvercast = new THREE.Color(0x405064);
const _cloudBottomStorm = new THREE.Color(0x0f1624);
const _cloudBottom = new THREE.Color();

const _tintColor = new THREE.Color();
const _lightningColor = new THREE.Color();
const _rainBaseColor = new THREE.Color();
const _rainFlashColor = new THREE.Color(0xd8ecff);
const _rainFinalColor = new THREE.Color();
const _resultHorizonColor = new THREE.Color(0x9bd3ff);

const CLOUD_PUFF_COUNT = 156;
const CLOUD_CORRIDOR_NEAR = 6;
const CLOUD_CORRIDOR_FAR = 260;
const CLOUD_CORRIDOR_SPAN = CLOUD_CORRIDOR_FAR - CLOUD_CORRIDOR_NEAR;
const CITY_CLOUD_HALF_SPAN = 340;
const CITY_CLOUD_FULL_SPAN = CITY_CLOUD_HALF_SPAN * 2;
const RAIN_COUNT = 520;
const LIGHTNING_POOL_SIZE = 3;
const LIGHTNING_MAX_SEGMENTS = 96;

interface CloudPuffData {
  // Camera-space flythrough corridor coords
  x: number;
  y: number;
  z: number;
  // World-space city sky canopy coords
  worldX: number;
  worldYOffset: number; // height above city groundY
  worldZ: number;
  citySize: number;
  baseSize: number;
  aspect: number;
  rotation: number;
  rotSpeed: number;
  tileIndex: number; // 0..3 in 2x2 procedural cloud atlas
  layerBand: number; // -1 = lower deck, 0 = mid corridor, 1 = upper canopy
  driftPhase: number;
  seed: number;
  sortDepth: number;
}

interface RainDropData {
  x: number;
  y: number;
  z: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  speed: number;
  length: number;
}

interface LightningBoltState {
  active: boolean;
  age: number;
  duration: number;
  flickerFreq: number;
  flickerPhase: number;
  origin: THREE.Vector3;
  intensity: number;
  coreLine: THREE.LineSegments;
  coreMat: THREE.LineBasicMaterial;
  glowLine: THREE.LineSegments;
  glowMat: THREE.LineBasicMaterial;
  corePositions: Float32Array;
  glowPositions: Float32Array;
  segmentCount: number;
}

/** Wraps `delta` cleanly into `[-halfSpan, +halfSpan]` without jumps. */
function wrapSigned(delta: number, halfSpan: number): number {
  const span = halfSpan * 2;
  let v = ((delta + halfSpan) % span + span) % span;
  return v - halfSpan;
}

/**
 * Deterministic lightweight 2D value noise for organic cumulus puff generation.
 */
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise2(x * freq, y * freq, seed + i * 19.3);
    freq *= 2.05;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Builds a 2x2 atlas of 4 distinct soft, billowing cumulus puff textures
 * with encoded vertical shading in R, soft internal density in G, and alpha in A.
 */
function createCloudAtlasTexture(): THREE.CanvasTexture {
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    fallback.colorSpace = THREE.SRGBColorSpace;
    return fallback;
  }

  const imageData = ctx.createImageData(size, size);
  const data = imageData.data;

  // 4 distinct cumulus lobe layouts (2x2 quadrants)
  const tileLobes: Array<Array<[number, number, number]>> = [
    [
      [0.0, 0.02, 0.44],
      [-0.24, -0.05, 0.34],
      [0.24, -0.03, 0.36],
      [-0.1, 0.18, 0.31],
      [0.14, 0.16, 0.3],
    ],
    [
      [0.0, 0.0, 0.45],
      [-0.28, -0.06, 0.31],
      [0.26, -0.08, 0.33],
      [0.02, 0.2, 0.32],
      [-0.17, 0.12, 0.28],
    ],
    [
      [-0.04, 0.03, 0.43],
      [0.22, 0.05, 0.35],
      [-0.26, -0.04, 0.33],
      [0.06, -0.1, 0.34],
      [0.12, 0.2, 0.27],
    ],
    [
      [0.04, 0.02, 0.44],
      [-0.22, 0.06, 0.35],
      [0.27, -0.04, 0.32],
      [-0.08, 0.21, 0.28],
      [0.14, 0.15, 0.3],
    ],
  ];

  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const tileIdx = ty * 2 + tx;
      const lobes = tileLobes[tileIdx];
      const seed = 11.7 + tileIdx * 37.3;

      for (let py = 0; py < half; py++) {
        for (let px = 0; px < half; px++) {
          const nx = (px / (half - 1)) * 2 - 1;
          const ny = 1 - (py / (half - 1)) * 2;

          let lobeDensity = 0;
          for (let l = 0; l < lobes.length; l++) {
            const [lx, ly, lr] = lobes[l];
            const dx = (nx - lx) / (lr * 1.45);
            const dy = (ny - ly) / (lr * 1.18);
            const d2 = dx * dx + dy * dy;
            if (d2 < 1.0) {
              const falloff = 1.0 - d2;
              const s = falloff * falloff;
              lobeDensity = Math.max(lobeDensity, s);
            }
          }

          const radial = Math.sqrt(nx * nx + ny * ny);
          const edgeMask = Math.max(0, Math.min(1, (0.96 - radial) / 0.38));
          const smoothEdge = edgeMask * edgeMask * (3 - 2 * edgeMask);

          const n1 = fbm2((nx + 1.5) * 2.6, (ny + 1.5) * 2.6, seed);
          const n2 = fbm2((nx + 3.2) * 5.2, (ny + 3.2) * 5.2, seed + 51.1);
          const billow = n1 * 0.72 + n2 * 0.28;

          const sculpted = Math.max(
            0,
            Math.min(1, (lobeDensity * 1.08 + (billow - 0.42) * 0.56) * smoothEdge),
          );
          const alpha = Math.pow(sculpted, 1.18);

          const topLight = Math.max(
            0,
            Math.min(1, 0.52 + ny * 0.46 + (n1 - 0.5) * 0.34 + (1 - sculpted) * 0.14),
          );
          const thickness = Math.max(0, Math.min(1, sculpted * (0.7 + n2 * 0.5)));

          const gx = tx * half + px;
          const gy = ty * half + py;
          const idx = (gy * size + gx) * 4;
          data[idx] = Math.round(topLight * 255);
          data[idx + 1] = Math.round(thickness * 255);
          data[idx + 2] = Math.round(billow * 255);
          data[idx + 3] = Math.round(alpha * 255);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x1b5eb8) },
      uHorizonColor: { value: new THREE.Color(0x9bd3ff) },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSunDir: { value: new THREE.Vector3(0.28, 0.34, -0.9).normalize() },
      uStorminess: { value: 0.25 },
      uTime: { value: 0 },
      uFlashIntensity: { value: 0 },
      uFlashDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
      uLightningColor: { value: new THREE.Color(0xd8ecff) },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uStorminess;
      uniform float uTime;
      uniform float uFlashIntensity;
      uniform vec3 uFlashDir;
      uniform vec3 uLightningColor;
      uniform float uOpacity;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float horizonBand = pow(1.0 - abs(dir.y), 2.4);

        // Smooth atmospheric dome gradient
        vec3 lowerTint = uHorizonColor * mix(0.76, 0.45, uStorminess);
        vec3 upperSky = mix(uHorizonColor, uZenithColor, pow(clamp(dir.y, 0.0, 1.0), 0.62));
        vec3 lowerSky = mix(uHorizonColor, lowerTint, pow(clamp(-dir.y, 0.0, 1.0), 0.72));
        vec3 sky = mix(lowerSky, upperSky, smoothstep(-0.08, 0.14, dir.y));

        // Subtle high-altitude cirrus wisps
        vec2 skyUv = dir.xz / (abs(dir.y) + 0.35);
        float wisp = vnoise(skyUv * 2.2 + vec2(uTime * 0.025, -uTime * 0.055));
        float wisp2 = vnoise(skyUv * 4.8 - vec2(uTime * 0.04, uTime * 0.085));
        float cirrus = smoothstep(0.45, 0.88, wisp * 0.65 + wisp2 * 0.35) * smoothstep(0.02, 0.45, abs(dir.y));
        sky = mix(sky, mix(uHorizonColor * 1.18, uZenithColor * 1.35, uStorminess), cirrus * 0.24);

        // Sun glow / atmospheric scatter (diminishes smoothly in heavy storms)
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(0.0, dot(dir, sDir));
        float sunDisc = pow(sunDot, 220.0) * (1.0 - uStorminess * 0.92);
        float sunCore = pow(sunDot, 28.0) * (1.0 - uStorminess * 0.84);
        float sunHalo = pow(sunDot, 4.5) * (1.0 - uStorminess * 0.76);
        sky += uSunColor * (sunDisc * 1.65 + sunCore * 0.42 + sunHalo * 0.34);

        // Horizon atmospheric haze
        sky = mix(sky, uHorizonColor * (1.05 - uStorminess * 0.12), horizonBand * 0.35);

        // Sheet lightning illumination across storm sky
        if (uFlashIntensity > 0.001) {
          float flashSpread = pow(max(0.0, dot(dir, normalize(uFlashDir))) * 0.5 + 0.5, 2.6);
          sky += uLightningColor * uFlashIntensity * (0.22 + flashSpread * 0.78);
        }

        gl_FragColor = vec4(sky, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

function createCloudPuffMaterial(atlasTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTex },
      uTopColor: { value: new THREE.Color(0xf8fbff) },
      uBottomColor: { value: new THREE.Color(0x88acd4) },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSunDir: { value: new THREE.Vector3(0.28, 0.34, -0.9).normalize() },
      uHorizonColor: { value: new THREE.Color(0x9bd3ff) },
      uLightningColor: { value: new THREE.Color(0xd8ecff) },
      uFlashPos: { value: new THREE.Vector3(0, 10, -100) },
      uFlashIntensity: { value: 0 },
      uStorminess: { value: 0.25 },
      uAudioEnergy: { value: 0 },
      uOpacity: { value: 1.0 },
      uFarDist: { value: CLOUD_CORRIDOR_FAR },
      uCitySkyMode: { value: 0.0 },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aCloudMeta; // x = tileIndex (0..3), y = rotationRad, z = opacityMul, w = shadeOffset
      varying vec2 vUv;
      varying float vAlphaMul;
      varying float vShadeOffset;
      varying float vCamDist;
      varying float vFlashProx;
      varying float vHeightNorm;
      varying float vSunFacing;

      uniform vec3 uFlashPos;
      uniform vec3 uSunDir;
      uniform float uCitySkyMode;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec3 uCamFwd;

      void main() {
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));

        // Rotate billboard quad around camera view axis
        float rot = aCloudMeta.y;
        float cr = cos(rot);
        float sr = sin(rot);
        vec2 quadOffset = vec2(
          position.x * sx * cr - position.y * sy * sr,
          position.x * sx * sr + position.y * sy * cr
        );
        vec3 localPos = instPos + uCamRight * quadOffset.x + uCamUp * quadOffset.y;

        // Select 2x2 atlas quadrant
        float tile = floor(aCloudMeta.x + 0.5);
        float col = mod(tile, 2.0);
        float row = floor(tile * 0.5);
        vUv = (uv * 0.48 + 0.01) + vec2(col * 0.5, row * 0.5);

        vAlphaMul = aCloudMeta.z;
        vShadeOffset = aCloudMeta.w;
        vCamDist = uCitySkyMode > 0.5 ? length(instPos) : dot(instPos, uCamFwd);
        vHeightNorm = clamp(instPos.y / 65.0, -1.0, 1.0);

        vec3 puffDir = normalize(instPos + vec3(0.0001));
        vSunFacing = max(0.0, dot(puffDir, normalize(uSunDir)));

        float distToFlash = length(instPos - uFlashPos);
        vFlashProx = exp(-distToFlash / (uCitySkyMode > 0.5 ? 140.0 : 88.0));

        gl_Position = projectionMatrix * modelViewMatrix * vec4(localPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform vec3 uTopColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uLightningColor;
      uniform float uFlashIntensity;
      uniform float uStorminess;
      uniform float uAudioEnergy;
      uniform float uOpacity;
      uniform float uFarDist;
      uniform float uCitySkyMode;

      varying vec2 vUv;
      varying float vAlphaMul;
      varying float vShadeOffset;
      varying float vCamDist;
      varying float vFlashProx;
      varying float vHeightNorm;
      varying float vSunFacing;

      void main() {
        vec4 tex = texture2D(uAtlas, vUv);
        float mask = tex.a;
        if (mask < 0.012) discard;

        float topLight = clamp(tex.r + vShadeOffset * 0.14 + vHeightNorm * 0.14, 0.0, 1.0);
        float thickness = tex.g;
        float wispDetail = tex.b;

        // Smooth volumetric shading between sunlit crown and shadowed base
        vec3 baseCol = mix(uBottomColor, uTopColor, smoothstep(0.14, 0.88, topLight));

        // Silver-lining sun rim scatter (stronger on clouds near the Southern Sun in City Sky mode)
        float sunForwardScatter = mix(1.0, 0.45 + pow(vSunFacing, 2.2) * 1.45, uCitySkyMode);
        float edgeRim = smoothstep(0.68, 0.08, thickness) * topLight * (1.0 - uStorminess * 0.65);
        baseCol += uSunColor * edgeRim * (0.28 + uAudioEnergy * 0.12) * sunForwardScatter;

        // Stormy underbelly contrast & turbulent depth
        float stormDepth = mix(1.0, 0.62 + wispDetail * 0.46, uStorminess);
        baseCol *= stormDepth;

        // Internal subsurface lightning illumination when bolts strike nearby
        if (uFlashIntensity > 0.001) {
          float subsurface = (0.35 + (1.0 - thickness) * 0.65) * (0.22 + vFlashProx * 1.45);
          baseCol += uLightningColor * uFlashIntensity * subsurface;
        }

        // Smooth near-camera dissolve & far-horizon atmospheric blending
        float nearFade = uCitySkyMode > 0.5
          ? smoothstep(12.0, 42.0, vCamDist)
          : smoothstep(3.0, 26.0, vCamDist);
        float farFade = smoothstep(uFarDist, uFarDist * 0.58, vCamDist);
        float fogAmt = smoothstep(uFarDist * 0.34, uFarDist * 0.95, vCamDist);
        baseCol = mix(baseCol, uHorizonColor, fogAmt * 0.75);

        float alpha = mask * vAlphaMul * nearFade * farFade * uOpacity;
        alpha = clamp(alpha, 0.0, 0.92);
        if (alpha < 0.008) discard;

        gl_FragColor = vec4(baseCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    fog: false,
  });
}

/**
 * Generates a forked 3D lightning bolt into pre-allocated Float32Arrays (no per-strike GC).
 */
function generateLightningBoltGeometry(
  bolt: LightningBoltState,
  startX: number,
  startY: number,
  startZ: number,
  endX: number,
  endY: number,
  endZ: number,
): void {
  const core = bolt.corePositions;
  const glow = bolt.glowPositions;
  let segIdx = 0;

  const pushSegment = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ) => {
    if (segIdx >= LIGHTNING_MAX_SEGMENTS) return;
    const o = segIdx * 6;
    core[o] = ax;
    core[o + 1] = ay;
    core[o + 2] = az;
    core[o + 3] = bx;
    core[o + 4] = by;
    core[o + 5] = bz;

    const j = 0.24;
    glow[o] = ax + (Math.random() - 0.5) * j;
    glow[o + 1] = ay + (Math.random() - 0.5) * j;
    glow[o + 2] = az;
    glow[o + 3] = bx + (Math.random() - 0.5) * j;
    glow[o + 4] = by + (Math.random() - 0.5) * j;
    glow[o + 5] = bz;
    segIdx++;
  };

  const mainSteps = 16;
  let px = startX;
  let py = startY;
  let pz = startZ;

  for (let i = 1; i <= mainSteps; i++) {
    const t = i / mainSteps;
    const jitterScale = Math.sin(t * Math.PI) * 14.0;
    const nx = THREE.MathUtils.lerp(startX, endX, t) + (Math.random() - 0.5) * jitterScale;
    const ny = THREE.MathUtils.lerp(startY, endY, t) + (Math.random() - 0.5) * (jitterScale * 0.28);
    const nz = THREE.MathUtils.lerp(startZ, endZ, t) + (Math.random() - 0.5) * (jitterScale * 0.4);
    pushSegment(px, py, pz, nx, ny, nz);

    if (i > 2 && i < mainSteps - 2 && Math.random() < 0.36 && segIdx < LIGHTNING_MAX_SEGMENTS - 10) {
      const branchSteps = 4 + Math.floor(Math.random() * 4);
      let bx = nx;
      let by = ny;
      let bz = nz;
      const bDirX = (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 6.5);
      const bDirY = -(4.0 + Math.random() * 5.0);
      const bDirZ = (Math.random() - 0.5) * 4.0;
      for (let b = 0; b < branchSteps; b++) {
        const nbx = bx + bDirX + (Math.random() - 0.5) * 3.8;
        const nby = by + bDirY + (Math.random() - 0.5) * 2.0;
        const nbz = bz + bDirZ + (Math.random() - 0.5) * 2.4;
        pushSegment(bx, by, bz, nbx, nby, nbz);
        bx = nbx;
        by = nby;
        bz = nbz;
      }
    }

    px = nx;
    py = ny;
    pz = nz;
  }

  bolt.segmentCount = segIdx;
  bolt.coreLine.geometry.setDrawRange(0, segIdx * 2);
  bolt.glowLine.geometry.setDrawRange(0, segIdx * 2);
  (bolt.coreLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  (bolt.glowLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
}

interface CloudClusterAnchor {
  x: number;
  y: number;
  remaining: number;
}

/**
 * Spawns or recycles a cloud puff inside the flythrough corridor.
 * When `gapWeaving` is enabled, mid-corridor puffs form clustered cumulus banks
 * with genuine open canyons/pockets between them so the pilot visibly steers around
 * cloud walls and threads through clear sky openings.
 */
function respawnCloudPuff(
  puff: CloudPuffData,
  zOverride?: number,
  gapWeaving = true,
  clusterAnchor?: CloudClusterAnchor,
  pilotX = 0,
): void {
  const z =
    zOverride !== undefined
      ? zOverride
      : -(CLOUD_CORRIDOR_NEAR + Math.random() * CLOUD_CORRIDOR_SPAN);

  const r = Math.random();
  let x = 0;
  let y = 0;
  let layerBand = 0;
  let baseSize = 36;

  if (gapWeaving) {
    if (r < 0.31) {
      // Lower cloud deck with gentle undulating height
      layerBand = -1;
      x = pilotX + (Math.random() - 0.5) * 240;
      y = -18 - Math.random() * 34;
      baseSize = 44 + Math.random() * 42;
    } else if (r < 0.60) {
      // Upper cloud canopy
      layerBand = 1;
      x = pilotX + (Math.random() - 0.5) * 240;
      y = 18 + Math.random() * 34;
      baseSize = 42 + Math.random() * 42;
    } else {
      // Sculpted mid-corridor cumulus banks & towers that leave distinct navigable gaps
      layerBand = 0;
      if (clusterAnchor) {
        if (clusterAnchor.remaining <= 0) {
          // Pick a new cluster center across the corridor (including directly ahead of the pilot
          // so the camera has real cloud formations to bank around and thread between)
          const centerChance = Math.random();
          if (centerChance < 0.42) {
            clusterAnchor.x = THREE.MathUtils.clamp(pilotX + (Math.random() - 0.5) * 58, -76, 76);
          } else {
            const side = Math.random() < 0.5 ? -1 : 1;
            clusterAnchor.x = THREE.MathUtils.clamp(
              pilotX + side * (26 + Math.random() * 64),
              -96,
              96,
            );
          }
          clusterAnchor.y = (Math.random() - 0.5) * 38;
          clusterAnchor.remaining = 3 + Math.floor(Math.random() * 4);
        }
        clusterAnchor.remaining--;
        x = clusterAnchor.x + (Math.random() - 0.5) * 26;
        y = clusterAnchor.y + (Math.random() - 0.5) * 14;
      } else {
        x = pilotX + (Math.random() - 0.5) * 170;
        y = (Math.random() - 0.5) * 38;
      }
      baseSize = 28 + Math.random() * 30;
    }
  } else {
    // Classic straight-corridor layout (keeps an open central channel when gap-seeking is off)
    if (r < 0.42) {
      layerBand = -1;
      x = (Math.random() - 0.5) * 220;
      y = -14 - Math.random() * 34;
      baseSize = 44 + Math.random() * 44;
    } else if (r < 0.76) {
      layerBand = 1;
      x = (Math.random() - 0.5) * 220;
      y = 14 + Math.random() * 36;
      baseSize = 42 + Math.random() * 44;
    } else {
      layerBand = 0;
      const side = Math.random() < 0.5 ? -1 : 1;
      const radialOffset =
        Math.random() < 0.32 ? (Math.random() - 0.5) * 26 : side * (16 + Math.random() * 78);
      x = radialOffset;
      y = (Math.random() - 0.5) * 32;
      baseSize = 30 + Math.random() * 34;
    }
  }

  puff.x = x;
  puff.y = y;
  puff.z = z;
  puff.baseSize = baseSize;
  puff.aspect = 1.2 + Math.random() * 0.55;
  puff.rotation = (Math.random() - 0.5) * 0.7;
  puff.rotSpeed = (Math.random() - 0.5) * 0.08;
  puff.tileIndex = Math.floor(Math.random() * 4);
  puff.layerBand = layerBand;
  puff.driftPhase = Math.random() * Math.PI * 2;
  puff.seed = Math.random();
}

export function createCloudFlythroughSystem(scene: THREE.Scene): CloudFlythroughSystem {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // 1. Atmospheric Sky Dome
  const skyGeo = new THREE.SphereGeometry(420, 32, 20);
  const skyMat = createSkyDomeMaterial();
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // 2. Volumetric-Style Layered Cloud Corridor / Sky Canopy
  const cloudAtlasTex = createCloudAtlasTexture();
  const puffGeo = new THREE.PlaneGeometry(1, 1);
  const cloudMetaArray = new Float32Array(CLOUD_PUFF_COUNT * 4);
  const cloudMetaAttr = new THREE.InstancedBufferAttribute(cloudMetaArray, 4);
  puffGeo.setAttribute('aCloudMeta', cloudMetaAttr);

  const cloudMat = createCloudPuffMaterial(cloudAtlasTex);
  const cloudMesh = new THREE.InstancedMesh(puffGeo, cloudMat, CLOUD_PUFF_COUNT);
  cloudMesh.frustumCulled = false;
  cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(cloudMesh);

  const puffs: CloudPuffData[] = [];
  const sortOrder: number[] = [];
  const clusterAnchor: CloudClusterAnchor = { x: 26, y: 4, remaining: 0 };
  for (let i = 0; i < CLOUD_PUFF_COUNT; i++) {
    const puff: CloudPuffData = {
      x: 0,
      y: 0,
      z: -100,
      worldX: (Math.random() - 0.5) * CITY_CLOUD_FULL_SPAN,
      worldYOffset: 82 + Math.random() * 78,
      worldZ: (Math.random() - 0.5) * CITY_CLOUD_FULL_SPAN,
      citySize: 56 + Math.random() * 68,
      baseSize: 40,
      aspect: 1.4,
      rotation: 0,
      rotSpeed: 0,
      tileIndex: i % 4,
      layerBand: 0,
      driftPhase: 0,
      seed: 0,
      sortDepth: 0,
    };
    const initialZ = -(
      CLOUD_CORRIDOR_NEAR +
      ((i + Math.random() * 0.8) / CLOUD_PUFF_COUNT) * CLOUD_CORRIDOR_SPAN
    );
    respawnCloudPuff(puff, initialZ, true, clusterAnchor, 0);
    // Keep immediate spawn-in nose area clear so initial frame opens cleanly into a sky gap
    if (puff.z > -42 && Math.hypot(puff.x, puff.y) < 24) {
      puff.x += puff.x >= 0 ? 28 : -28;
    }
    puffs.push(puff);
    sortOrder.push(i);
  }

  // 3. 3D Slanted Rain Streaks
  const rainDrops: RainDropData[] = [];
  const rainPositions = new Float32Array(RAIN_COUNT * 6);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainDrops.push({
      x: (Math.random() - 0.5) * 76,
      y: (Math.random() - 0.5) * 48,
      z: -(3 + Math.random() * 95),
      worldX: (Math.random() - 0.5) * 90,
      worldY: (Math.random() - 0.5) * 56,
      worldZ: (Math.random() - 0.5) * 90,
      speed: 36 + Math.random() * 28,
      length: 1.6 + Math.random() * 2.4,
    });
  }
  const rainGeo = new THREE.BufferGeometry();
  const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3);
  rainPosAttr.setUsage(THREE.DynamicDrawUsage);
  rainGeo.setAttribute('position', rainPosAttr);
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xaac8e8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  // 4. 3D Forked Lightning Bolt Pool
  const lightningBolts: LightningBoltState[] = [];
  for (let i = 0; i < LIGHTNING_POOL_SIZE; i++) {
    const corePositions = new Float32Array(LIGHTNING_MAX_SEGMENTS * 6);
    const coreGeo = new THREE.BufferGeometry();
    const coreAttr = new THREE.BufferAttribute(corePositions, 3);
    coreAttr.setUsage(THREE.DynamicDrawUsage);
    coreGeo.setAttribute('position', coreAttr);
    coreGeo.setDrawRange(0, 0);
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const coreLine = new THREE.LineSegments(coreGeo, coreMat);
    coreLine.frustumCulled = false;
    coreLine.visible = false;
    group.add(coreLine);

    const glowPositions = new Float32Array(LIGHTNING_MAX_SEGMENTS * 6);
    const glowGeo = new THREE.BufferGeometry();
    const glowAttr = new THREE.BufferAttribute(glowPositions, 3);
    glowAttr.setUsage(THREE.DynamicDrawUsage);
    glowGeo.setAttribute('position', glowAttr);
    glowGeo.setDrawRange(0, 0);
    const glowMat = new THREE.LineBasicMaterial({
      color: 0x99d6ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glowLine = new THREE.LineSegments(glowGeo, glowMat);
    glowLine.frustumCulled = false;
    glowLine.visible = false;
    group.add(glowLine);

    lightningBolts.push({
      active: false,
      age: 0,
      duration: 0.35,
      flickerFreq: 38,
      flickerPhase: 0,
      origin: new THREE.Vector3(0, 15, -110),
      intensity: 0,
      coreLine,
      coreMat,
      glowLine,
      glowMat,
      corePositions,
      glowPositions,
      segmentCount: 0,
    });
  }

  let lightningCooldown = 0.6;
  let smoothedFlash = 0;
  const activeFlashPos = new THREE.Vector3(0, 15, -110);
  let swayTime = 0;
  let prevBass = 0;

  // Virtual pilot state for autonomous look-ahead cloud gap weaving
  let pilotX = 0;
  let pilotY = 0;
  let pilotVelX = 0;
  let pilotVelY = 0;
  let committedGapX = 0;
  let committedGapY = 0;
  let steerYaw = 0;
  let steerPitch = 0;
  let bankRoll = 0;

  const triggerLightningStrike = (
    storminess: number,
    lightningMul: number,
    citySkyMode: boolean,
    cityGroundY: number,
    cameraPosY: number,
  ) => {
    const slot = lightningBolts.find((b) => !b.active) ?? lightningBolts[0];
    let startX: number;
    let startY: number;
    let startZ: number;
    let endX: number;
    let endY: number;
    let endZ: number;

    if (citySkyMode) {
      // Spawn bolt in the forward 140-degree sky hemisphere above the city skyline
      const spreadAngle = (Math.random() - 0.5) * 1.9;
      const cosA = Math.cos(spreadAngle);
      const sinA = Math.sin(spreadAngle);
      const dirX = _camFwd.x * cosA - _camFwd.z * sinA;
      const dirZ = _camFwd.x * sinA + _camFwd.z * cosA;
      const dist = 105 + Math.random() * 165;
      startX = dirX * dist;
      startZ = dirZ * dist;
      startY = cityGroundY + 95 + Math.random() * 45 - cameraPosY;
      endX = startX + (Math.random() - 0.5) * 32;
      endZ = startZ + (Math.random() - 0.5) * 32;
      endY = cityGroundY + 12 + Math.random() * 28 - cameraPosY;
    } else {
      startX = (Math.random() - 0.5) * 150;
      startY = 26 + Math.random() * 34;
      startZ = -(55 + Math.random() * 145);
      endX = startX + (Math.random() - 0.5) * 34;
      endY = -36 - Math.random() * 26;
      endZ = startZ + (Math.random() - 0.5) * 24;
    }

    generateLightningBoltGeometry(slot, startX, startY, startZ, endX, endY, endZ);
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.24 + Math.random() * 0.26;
    slot.flickerFreq = 28 + Math.random() * 26;
    slot.flickerPhase = Math.random() * Math.PI * 2;
    slot.origin.set((startX + endX) * 0.5, (startY + endY) * 0.5 + 12, (startZ + endZ) * 0.5);
    slot.intensity = Math.min(1.6, (0.75 + storminess * 0.55) * Math.min(1.35, lightningMul));
    slot.coreLine.visible = true;
    slot.glowLine.visible = true;
  };

  // Multi-depth gap corridor spline nodes in cloud-corridor coordinates (same space as pilotX/pilotY)
  const guideX = new Float32Array(CLOUD_GUIDE_NODE_COUNT);
  const guideY = new Float32Array(CLOUD_GUIDE_NODE_COUNT);
  const prevGuideX = new Float32Array(CLOUD_GUIDE_NODE_COUNT);
  const prevGuideY = new Float32Array(CLOUD_GUIDE_NODE_COUNT);

  const sampleGuidePolyline = (
    arr: Float32Array,
    dist: number,
  ): number => {
    const maxDist = CLOUD_GUIDE_DISTS[CLOUD_GUIDE_NODE_COUNT - 1];
    if (dist <= 0) return arr[0];
    if (dist >= maxDist) return arr[CLOUD_GUIDE_NODE_COUNT - 1];
    for (let k = 0; k < CLOUD_GUIDE_NODE_COUNT - 1; k++) {
      const d0 = CLOUD_GUIDE_DISTS[k];
      const d1 = CLOUD_GUIDE_DISTS[k + 1];
      if (dist <= d1) {
        const t = (dist - d0) / Math.max(1e-4, d1 - d0);
        return arr[k] + (arr[k + 1] - arr[k]) * t;
      }
    }
    return arr[CLOUD_GUIDE_NODE_COUNT - 1];
  };

  const sampleGuideCatmullRom = (
    arr: Float32Array,
    dist: number,
  ): { value: number; slope: number } => {
    const lastIdx = CLOUD_GUIDE_NODE_COUNT - 1;
    const maxDist = CLOUD_GUIDE_DISTS[lastIdx];
    const clampedDist = THREE.MathUtils.clamp(dist, 0, maxDist);
    let seg = lastIdx - 1;
    for (let k = 0; k < lastIdx; k++) {
      if (clampedDist <= CLOUD_GUIDE_DISTS[k + 1]) {
        seg = k;
        break;
      }
    }
    const d0 = CLOUD_GUIDE_DISTS[seg];
    const d1 = CLOUD_GUIDE_DISTS[seg + 1];
    const segLen = Math.max(1e-4, d1 - d0);
    const t = (clampedDist - d0) / segLen;
    const t2 = t * t;
    const t3 = t2 * t;

    const p0 = arr[Math.max(0, seg - 1)];
    const p1 = arr[seg];
    const p2 = arr[seg + 1];
    const p3 = arr[Math.min(lastIdx, seg + 2)];

    const value =
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    const dValDt =
      0.5 *
      ((-p0 + p2) +
        2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t +
        3 * (-p0 + 3 * p1 - 3 * p2 + p3) * t2);
    return { value, slope: dValDt / segLen };
  };

  const cloudGuide: CloudPathGuide = {
    active: false,
    gapSeeking: false,
    forwardSpeed: 28,
    sampleAhead(
      aheadDist: number,
      outPos: THREE.Vector3,
      outForward: THREE.Vector3,
      outRight: THREE.Vector3,
      outUp: THREE.Vector3,
    ): boolean {
      if (!this.active) return false;
      const sx = sampleGuideCatmullRom(guideX, aheadDist);
      const sy = sampleGuideCatmullRom(guideY, aheadDist);

      let localX = sx.value - pilotX;
      let localY = sy.value - pilotY;
      const localZ = -aheadDist;
      if (aheadDist < 0) {
        localX += sx.slope * aheadDist;
        localY += sy.slope * aheadDist;
      }

      _guideLocalPos.set(localX, localY, localZ);
      _guideLocalFwd.set(sx.slope, sy.slope, -1).normalize();
      _guideLocalRight.crossVectors(_guideLocalFwd, _worldUp);
      if (_guideLocalRight.lengthSq() < 1e-6) {
        _guideLocalRight.set(1, 0, 0);
      } else {
        _guideLocalRight.normalize();
      }
      _guideLocalUp.crossVectors(_guideLocalRight, _guideLocalFwd).normalize();

      outPos.copy(_guideLocalPos).applyQuaternion(group.quaternion).add(group.position);
      outForward.copy(_guideLocalFwd).applyQuaternion(group.quaternion).normalize();
      outRight.copy(_guideLocalRight).applyQuaternion(group.quaternion).normalize();
      outUp.copy(_guideLocalUp).applyQuaternion(group.quaternion).normalize();
      return true;
    },
  };

  const update = ({
    enabled,
    camera,
    delta,
    elapsed,
    metrics,
    reducedMotion,
    storminess = 0.35,
    speed = 1.0,
    density = 1.0,
    rain = 1.0,
    lightning = 1.0,
    turbulence = 1.0,
    flightMode = 'gaps',
    gapSeek = 1.0,
    cloudColor,
    lightningColor,
    citySkyMode = false,
    cityGroundY = -18,
    sunElevation = 22,
    cityRenderOrder,
    intensity = 1.0,
    reactivity = 1.0,
    renderOrder = 36,
    depthTest = true,
  }: CloudFlythroughUpdateParams): CloudFlythroughUpdateResult => {
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0, 2.0);
    if (!enabled || clampedIntensity <= 0.005) {
      group.visible = false;
      cloudGuide.active = false;
      cloudGuide.gapSeeking = false;
      return {
        active: false,
        citySkyActive: false,
        horizonColor: _resultHorizonColor,
        flashIntensity: 0,
        storminess: 0,
      };
    }

    group.visible = true;

    const storm = THREE.MathUtils.clamp(storminess, 0, 1);
    const flightSpeed = THREE.MathUtils.clamp(speed, 0.15, 3.5);
    const densityMul = THREE.MathUtils.clamp(density, 0.25, 2.0);
    const rainMul = THREE.MathUtils.clamp(rain, 0, 2.0);
    const lightningMul = THREE.MathUtils.clamp(lightning, 0, 2.0);
    const turbMul = THREE.MathUtils.clamp(turbulence, 0, 2.0);
    const gapSeekMul = THREE.MathUtils.clamp(gapSeek, 0, 2.0);
    const effectiveGapSeek = flightMode === 'straight' ? 0 : gapSeekMul;
    const reactMul = THREE.MathUtils.clamp(reactivity, 0, 2.5);
    const dt = Math.min(delta, 0.1);
    const motionScale = reducedMotion ? 0.25 : 1.0;

    // Precompute active cloud metrics so the look-ahead gap scanner evaluates the exact rendered cloud radii
    const activePuffCount = Math.max(
      24,
      Math.min(CLOUD_PUFF_COUNT, Math.round(CLOUD_PUFF_COUNT * (0.45 + densityMul * 0.42 + storm * 0.16))),
    );
    const sizeScale =
      (0.78 + densityMul * 0.36 + storm * 0.22) * (1 + metrics.bassEnergy * reactMul * 0.08);
    const basePuffAlpha = THREE.MathUtils.clamp(
      0.46 + storm * 0.34 + (densityMul - 1) * 0.16,
      0.25,
      0.92,
    );

    camera.getWorldQuaternion(_camQuat);
    _camFwd.set(0, 0, -1).applyQuaternion(_camQuat).normalize();

    if (citySkyMode) {
      // World-locked sky dome & cloud canopy centered at camera.position (identity rotation)
      group.position.copy(camera.position);
      group.quaternion.copy(_identityQuat);
      skyMesh.quaternion.copy(_identityQuat);

      // Camera right & up vectors in world space for camera-facing cloud billboards
      _camRight.set(1, 0, 0).applyQuaternion(_camQuat).normalize();
      _camUp.set(0, 1, 0).applyQuaternion(_camQuat).normalize();
      _localCamFwd.copy(_camFwd);

      // Sun fixed strictly in the South (+Z) at configurable elevation above horizon
      const elevRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(sunElevation, 4, 70));
      _sunDir.set(0, Math.sin(elevRad), Math.cos(elevRad)).normalize();
      _cloudSunDir.copy(_sunDir);
    } else {
      // Autonomous look-ahead volumetric gap-finder & aerodynamic flight controller
      if (effectiveGapSeek > 0.01 && dt > 0) {
        let minCost = Infinity;
        for (let c = 0; c < GAP_CANDIDATE_COUNT; c++) {
          const cx = GAP_GRID_X[c];
          const cy = GAP_GRID_Y[c];
          let cloudCost = 0;
          let framingBonus = 0;

          for (let i = 0; i < activePuffCount; i++) {
            const p = puffs[i];
            if (p.z > -8 || p.z < -190) continue;

            const u = (-p.z - 8) / 182; // 0 = near nose, 1 = far horizon
            // Strong repulsion for imminent clouds + solid look-ahead guidance for mid-range gaps
            const zWeight =
              1.65 * Math.exp(-u * 2.35) + 0.48 * Math.exp(-Math.pow((u - 0.44) / 0.34, 2));

            const rx = Math.max(10, p.baseSize * p.aspect * sizeScale * 0.44);
            const ry = Math.max(8, p.baseSize * sizeScale * 0.42);
            const dx = (cx - p.x) / rx;
            const dy = (cy - p.y) / ry;
            const d2 = dx * dx + dy * dy;

            if (d2 < 2.4) {
              cloudCost += zWeight * Math.exp(-d2 * 1.12);
            } else if (d2 < 5.5) {
              // Subtle preference for dramatic sky pockets framed by nearby cloud walls
              framingBonus -= zWeight * 0.045;
            }
          }

          // Smooth travel effort, target commitment hysteresis, and soft corridor-centering tether
          const moveDx = (cx - pilotX) / 48;
          const moveDy = (cy - pilotY) / 22;
          const effortCost = (moveDx * moveDx + moveDy * moveDy) * 0.38;

          const commitDist = Math.hypot((cx - committedGapX) / 42, (cy - committedGapY) / 20);
          const hysteresisCost = commitDist * 0.2;

          const centerCost = (cx / 52) * (cx / 52) * 0.34 + (cy / 22) * (cy / 22) * 0.46;

          const totalCost =
            cloudCost * (1.15 + effectiveGapSeek * 0.48) +
            effortCost +
            hysteresisCost +
            centerCost +
            framingBonus;
          GAP_GRID_COST[c] = totalCost;
          if (totalCost < minCost) minCost = totalCost;
        }

        // Continuous softmin blend across top gap candidates for silky, non-stepping trajectories
        let weightSum = 0;
        let softBestX = 0;
        let softBestY = 0;
        const temp = 0.28;
        for (let c = 0; c < GAP_CANDIDATE_COUNT; c++) {
          const w = Math.exp(-(GAP_GRID_COST[c] - minCost) / temp);
          weightSum += w;
          softBestX += GAP_GRID_X[c] * w;
          softBestY += GAP_GRID_Y[c] * w;
        }
        if (weightSum > 1e-6) {
          softBestX /= weightSum;
          softBestY /= weightSum;
        }

        const agility =
          (0.68 + effectiveGapSeek * 0.56) * (0.72 + Math.min(1.6, flightSpeed) * 0.34) * motionScale;

        committedGapX = THREE.MathUtils.damp(committedGapX, softBestX, 2.3 * agility, dt);
        committedGapY = THREE.MathUtils.damp(committedGapY, softBestY, 2.1 * agility, dt);

        const maxVelX = (19 + flightSpeed * 12.5) * Math.min(1.65, effectiveGapSeek) * motionScale;
        const maxVelY = (10.5 + flightSpeed * 6.8) * Math.min(1.65, effectiveGapSeek) * motionScale;
        const desiredVelX = THREE.MathUtils.clamp(
          (committedGapX - pilotX) * (1.35 * agility),
          -maxVelX,
          maxVelX,
        );
        const desiredVelY = THREE.MathUtils.clamp(
          (committedGapY - pilotY) * (1.25 * agility),
          -maxVelY,
          maxVelY,
        );

        const prevVelX = pilotVelX;
        pilotVelX = THREE.MathUtils.damp(pilotVelX, desiredVelX, 2.5 * agility, dt);
        pilotVelY = THREE.MathUtils.damp(pilotVelY, desiredVelY, 2.3 * agility, dt);
        const latAccel = dt > 0.0001 ? (pilotVelX - prevVelX) / dt : 0;

        pilotX = THREE.MathUtils.clamp(pilotX + pilotVelX * dt, -56, 56);
        pilotY = THREE.MathUtils.clamp(pilotY + pilotVelY * dt, -24, 24);

        const normVelX = pilotVelX / Math.max(12, maxVelX);
        const normVelY = pilotVelY / Math.max(8, maxVelY);
        const attitudeScale = Math.min(1.35, 0.45 + effectiveGapSeek * 0.65) * motionScale;

        // Right-handed camera attitude: right turn => negative yaw & negative roll, climb => positive pitch
        const targetYaw =
          THREE.MathUtils.clamp(
            -normVelX * 0.23 - ((committedGapX - pilotX) / 92) * 0.14,
            -0.32,
            0.32,
          ) * attitudeScale;
        const targetPitch =
          THREE.MathUtils.clamp(
            normVelY * 0.18 + ((committedGapY - pilotY) / 56) * 0.1,
            -0.23,
            0.23,
          ) * attitudeScale;
        const targetRoll =
          THREE.MathUtils.clamp(
            -normVelX * 0.3 - THREE.MathUtils.clamp(latAccel / 48, -0.35, 0.35) * 0.16,
            -0.38,
            0.38,
          ) * attitudeScale;

        steerYaw = THREE.MathUtils.damp(steerYaw, targetYaw, 3.2, dt);
        steerPitch = THREE.MathUtils.damp(steerPitch, targetPitch, 3.0, dt);
        bankRoll = THREE.MathUtils.damp(bankRoll, targetRoll, 3.6, dt);
      } else {
        // Smoothly recenter flight path & level wings when gap-seeking is turned off
        committedGapX = THREE.MathUtils.damp(committedGapX, 0, 3.0, dt);
        committedGapY = THREE.MathUtils.damp(committedGapY, 0, 3.0, dt);
        pilotVelX = THREE.MathUtils.damp(pilotVelX, 0, 3.5, dt);
        pilotVelY = THREE.MathUtils.damp(pilotVelY, 0, 3.5, dt);
        pilotX = THREE.MathUtils.damp(pilotX, 0, 2.2, dt);
        pilotY = THREE.MathUtils.damp(pilotY, 0, 2.2, dt);
        steerYaw = THREE.MathUtils.damp(steerYaw, 0, 3.5, dt);
        steerPitch = THREE.MathUtils.damp(steerPitch, 0, 3.5, dt);
        bankRoll = THREE.MathUtils.damp(bankRoll, 0, 3.8, dt);
      }

      // Camera-anchored cloud flythrough corridor with aerodynamic banking + turbulence sway
      swayTime += dt * (0.65 + storm * 1.15) * motionScale;
      const turbAmp = (0.012 + storm * 0.042) * turbMul * motionScale;
      const bassShake = metrics.bassEnergy * reactMul * (0.008 + storm * 0.022) * motionScale;
      _turbulenceEuler.set(
        Math.sin(swayTime * 1.15) * turbAmp + Math.sin(elapsed * 7.5) * bassShake * 0.4,
        Math.sin(swayTime * 0.72) * turbAmp * 1.1,
        Math.sin(swayTime * 0.94) * turbAmp * 1.7 + Math.cos(elapsed * 5.2) * bassShake * 0.5,
      );
      _turbulenceQuat.setFromEuler(_turbulenceEuler);

      // Apply inverse virtual pilot rotation to the sky/cloud group so sky, sun, clouds, and rain
      // bank and pan coherently without mutating the shared scene camera
      _pilotEuler.set(steerPitch, steerYaw, bankRoll, 'YXZ');
      _pilotQuat.setFromEuler(_pilotEuler);
      _pilotInvQuat.copy(_pilotQuat).invert();
      _localGroupQuat.copy(_pilotInvQuat).multiply(_turbulenceQuat);
      _localGroupInvQuat.copy(_localGroupQuat).invert();

      group.position.copy(camera.position);
      group.quaternion.copy(_camQuat).multiply(_localGroupQuat);

      // Counter-rotate sky dome so the Sun and sky gradient stay fixed in one spot like real life
      // while clouds, rain, and lightning weave and bank naturally around the camera
      skyMesh.quaternion.copy(_localGroupInvQuat);

      // Compute camera forward axis in group-local space & horizon-aligned billboard axes
      // perpendicular to the steered view ray so clouds never flatten during turns and bank with the sky
      _localCamFwd.set(0, 0, -1).applyQuaternion(_localGroupInvQuat).normalize();
      _camRight.crossVectors(_localCamFwd, _worldUp).normalize();
      _camUp.crossVectors(_camRight, _localCamFwd).normalize();

      // Fixed sun position in sky-dome space, transformed into cloud group space for accurate silver-lining
      _sunDir.set(0.28, 0.34, -0.9).normalize();
      _cloudSunDir.copy(_sunDir).applyQuaternion(_localGroupInvQuat).normalize();
    }

    // Compute weather palette interpolation (Calm -> Overcast -> Stormy)
    if (storm <= 0.5) {
      const t = storm * 2;
      _skyZenith.copy(_skyZenithCalm).lerp(_skyZenithOvercast, t);
      _skyHorizon.copy(_skyHorizonCalm).lerp(_skyHorizonOvercast, t);
      _cloudTop.copy(_cloudTopCalm).lerp(_cloudTopOvercast, t);
      _cloudBottom.copy(_cloudBottomCalm).lerp(_cloudBottomOvercast, t);
    } else {
      const t = (storm - 0.5) * 2;
      _skyZenith.copy(_skyZenithOvercast).lerp(_skyZenithStorm, t);
      _skyHorizon.copy(_skyHorizonOvercast).lerp(_skyHorizonStorm, t);
      _cloudTop.copy(_cloudTopOvercast).lerp(_cloudTopStorm, t);
      _cloudBottom.copy(_cloudBottomOvercast).lerp(_cloudBottomStorm, t);
    }

    // Warm golden-hour tint when Southern Sun is low on the horizon in City Sky mode
    const lowSunWarmth = citySkyMode
      ? THREE.MathUtils.clamp((26 - sunElevation) / 20, 0, 1) * (1 - storm * 0.75)
      : 0;
    _sunColor.copy(_sunColorCalm).lerp(_sunColorLow, lowSunWarmth).lerp(_sunColorStorm, storm);
    if (lowSunWarmth > 0.01) {
      _skyHorizon.lerp(_sunColorLow, lowSunWarmth * 0.34);
      _cloudTop.lerp(_sunColorLow, lowSunWarmth * 0.22);
    }

    if (cloudColor) {
      _tintColor.set(cloudColor);
      _cloudTop.lerp(_tintColor, 0.58);
      _cloudBottom.lerp(_tintColor, 0.35);
      _skyHorizon.lerp(_tintColor, 0.25);
    }

    if (lightningColor) {
      _lightningColor.set(lightningColor);
    } else {
      _lightningColor.setHex(0xcce8ff);
    }

    // Lightning simulation & audio-reactive beat triggering
    const baseStormLightning = Math.max(0, (storm - 0.32) / 0.68);
    const forcedLightning = Math.max(0, (lightningMul - 1.0) * 0.65);
    const effectiveLightning = Math.min(
      1.8,
      (baseStormLightning + forcedLightning) * Math.min(1.5, lightningMul),
    );

    const bassRise = Math.max(0, metrics.bassEnergy - prevBass);
    prevBass = metrics.bassEnergy;

    lightningCooldown -= dt;
    if (effectiveLightning > 0.04 && dt > 0 && lightningCooldown <= 0) {
      const beatImpulse = bassRise * reactMul > 0.12 && metrics.bassEnergy > 0.35;
      const organicRate = 0.28 + effectiveLightning * 1.45;
      if (beatImpulse || Math.random() < organicRate * dt) {
        triggerLightningStrike(storm, lightningMul, citySkyMode, cityGroundY, camera.position.y);
        const minGap = THREE.MathUtils.lerp(1.4, 0.22, Math.min(1, effectiveLightning));
        lightningCooldown = minGap + Math.random() * minGap * 1.25;
      }
    }

    // Layer render orders: in City Sky mode, sky dome paints behind city, while
    // clouds, lightning, and rain render after city with depthTest=true so skyscrapers occlude properly!
    const effectiveSkyOrder =
      citySkyMode && cityRenderOrder !== undefined ? Math.min(renderOrder, cityRenderOrder - 2) : renderOrder;
    const effectiveCloudOrder =
      citySkyMode && cityRenderOrder !== undefined ? cityRenderOrder + 0.3 : renderOrder + 0.1;
    const effectiveBoltOrder =
      citySkyMode && cityRenderOrder !== undefined ? cityRenderOrder + 0.4 : renderOrder + 0.25;
    const effectiveRainOrder =
      citySkyMode && cityRenderOrder !== undefined ? cityRenderOrder + 0.5 : renderOrder + 0.3;
    const effectiveDepthTest = citySkyMode ? true : depthTest;

    let peakFlash = 0;
    let peakBoltIdx = -1;
    for (let i = 0; i < LIGHTNING_POOL_SIZE; i++) {
      const bolt = lightningBolts[i];
      if (!bolt.active) continue;
      bolt.age += dt;
      if (bolt.age >= bolt.duration) {
        bolt.active = false;
        bolt.coreLine.visible = false;
        bolt.glowLine.visible = false;
        continue;
      }

      const normAge = bolt.age / bolt.duration;
      const decay = Math.pow(1 - normAge, 1.85);
      const flicker = 0.55 + 0.45 * Math.sin(bolt.age * bolt.flickerFreq + bolt.flickerPhase);
      const restrike = normAge > 0.32 && normAge < 0.48 ? 1.35 : 1.0;
      const flash = Math.min(1.5, bolt.intensity * decay * flicker * restrike);

      bolt.coreMat.color.setHex(0xffffff).lerp(_lightningColor, 0.22);
      bolt.coreMat.opacity = Math.min(1, flash * clampedIntensity);
      bolt.coreMat.depthTest = effectiveDepthTest;
      bolt.coreLine.renderOrder = effectiveBoltOrder;

      bolt.glowMat.color.copy(_lightningColor);
      bolt.glowMat.opacity = Math.min(0.85, flash * 0.65 * clampedIntensity);
      bolt.glowMat.depthTest = effectiveDepthTest;
      bolt.glowLine.renderOrder = effectiveBoltOrder - 0.04;

      if (flash > peakFlash) {
        peakFlash = flash;
        peakBoltIdx = i;
      }
    }

    if (peakBoltIdx >= 0) {
      activeFlashPos.copy(lightningBolts[peakBoltIdx].origin);
    }
    const targetFlash = peakFlash;
    smoothedFlash =
      targetFlash > smoothedFlash
        ? targetFlash
        : THREE.MathUtils.damp(smoothedFlash, targetFlash, 14, dt);

    // Update sky dome uniforms (transform lightning flash direction into skyMesh-local space)
    const layerOpacity = Math.min(1, clampedIntensity);
    _skyFlashDir.copy(activeFlashPos).normalize();
    if (!citySkyMode) {
      _skyFlashDir.applyQuaternion(_localGroupQuat).normalize();
    }
    skyMat.uniforms.uZenithColor.value.copy(_skyZenith);
    skyMat.uniforms.uHorizonColor.value.copy(_skyHorizon);
    skyMat.uniforms.uSunColor.value.copy(_sunColor);
    skyMat.uniforms.uSunDir.value.copy(_sunDir);
    skyMat.uniforms.uStorminess.value = storm;
    skyMat.uniforms.uTime.value = elapsed;
    skyMat.uniforms.uFlashIntensity.value = smoothedFlash * Math.min(1, clampedIntensity);
    skyMat.uniforms.uFlashDir.value.copy(_skyFlashDir);
    skyMat.uniforms.uLightningColor.value.copy(_lightningColor);
    skyMat.uniforms.uOpacity.value = layerOpacity;
    skyMesh.renderOrder = effectiveSkyOrder;

    if (citySkyMode) {
      // World-space high-altitude cloud canopy drifting over the city skyline
      const windSpeedX = (3.5 + storm * 12.0) * flightSpeed * (0.4 + turbMul * 0.6) * motionScale;
      const windSpeedZ = (1.8 + storm * 6.5) * flightSpeed * (0.4 + turbMul * 0.6) * motionScale;

      for (let i = 0; i < CLOUD_PUFF_COUNT; i++) {
        const p = puffs[i];
        p.worldX += windSpeedX * dt;
        p.worldZ += windSpeedZ * dt;
        p.rotation += p.rotSpeed * (0.6 + storm * 1.1) * dt * motionScale;

        const relX = wrapSigned(p.worldX - camera.position.x, CITY_CLOUD_HALF_SPAN);
        const relZ = wrapSigned(p.worldZ - camera.position.z, CITY_CLOUD_HALF_SPAN);
        const horizDist = Math.hypot(relX, relZ);
        // Subtle atmospheric curvature so outer horizon clouds dip gently toward skyline
        const domeDrop = (horizDist / CITY_CLOUD_HALF_SPAN) * (horizDist / CITY_CLOUD_HALF_SPAN) * 28;
        const relY = cityGroundY + p.worldYOffset - domeDrop - camera.position.y;
        p.sortDepth = -(relX * relX + relY * relY + relZ * relZ); // farthest first (most negative)
      }

      sortOrder.sort((a, b) => puffs[a].sortDepth - puffs[b].sortDepth);

      let visibleInstanceCount = 0;
      for (let s = 0; s < CLOUD_PUFF_COUNT; s++) {
        const idx = sortOrder[s];
        if (idx >= activePuffCount) continue;
        const p = puffs[idx];

        const relX = wrapSigned(p.worldX - camera.position.x, CITY_CLOUD_HALF_SPAN);
        const relZ = wrapSigned(p.worldZ - camera.position.z, CITY_CLOUD_HALF_SPAN);
        const horizDist = Math.hypot(relX, relZ);
        const domeDrop = (horizDist / CITY_CLOUD_HALF_SPAN) * (horizDist / CITY_CLOUD_HALF_SPAN) * 28;
        const bobY =
          Math.sin(elapsed * (0.28 + storm * 0.4) + p.driftPhase) * (1.2 + storm * 2.2) * turbMul * motionScale;
        const relY = cityGroundY + p.worldYOffset - domeDrop + bobY - camera.position.y;

        _puffPos.set(relX, relY, relZ);
        const puffW = p.citySize * p.aspect * sizeScale;
        const puffH = p.citySize * sizeScale * 0.85;
        _puffScale.set(puffW, puffH, 1);
        _puffMatrix.compose(_puffPos, _identityQuat, _puffScale);
        cloudMesh.setMatrixAt(visibleInstanceCount, _puffMatrix);

        const mIdx = visibleInstanceCount * 4;
        cloudMetaArray[mIdx] = p.tileIndex;
        cloudMetaArray[mIdx + 1] = p.rotation;
        cloudMetaArray[mIdx + 2] = basePuffAlpha * (0.76 + p.seed * 0.32);
        cloudMetaArray[mIdx + 3] = (p.seed - 0.5) * 2.0;
        visibleInstanceCount++;
      }

      cloudMesh.count = visibleInstanceCount;
      cloudGuide.active = false;
      cloudGuide.gapSeeking = false;
    } else {
      // Standard Cloud Flythrough corridor rushing past the steered virtual pilot
      const baseAdvance =
        (24 + storm * 22 + metrics.overallEnergy * reactMul * 14) * flightSpeed * motionScale;
      const windDriftX = (1.5 + storm * 9.5) * turbMul * motionScale;
      const gapWeavingActive = effectiveGapSeek > 0.01;

      for (let i = 0; i < CLOUD_PUFF_COUNT; i++) {
        const p = puffs[i];
        p.z += baseAdvance * dt;
        p.x += Math.sin(elapsed * 0.25 + p.driftPhase) * windDriftX * dt * 0.35;
        p.rotation += p.rotSpeed * (1 + storm * 1.4) * dt * motionScale;

        // Keep lateral sky full across the field of view when the pilot weaves far left/right
        if (p.x - pilotX > 142) {
          p.x -= 284;
        } else if (p.x - pilotX < -142) {
          p.x += 284;
        }

        if (p.z > -CLOUD_CORRIDOR_NEAR + 4) {
          const wrapOvershoot = p.z - (-CLOUD_CORRIDOR_NEAR + 4);
          respawnCloudPuff(
            p,
            -CLOUD_CORRIDOR_FAR + (wrapOvershoot % 30),
            gapWeavingActive,
            clusterAnchor,
            pilotX,
          );
        }

        const relX = p.x - pilotX;
        const relY = p.y - pilotY;
        // Sort back-to-front along the actual steered view axis (most negative = farthest ahead)
        p.sortDepth = -(relX * _localCamFwd.x + relY * _localCamFwd.y + p.z * _localCamFwd.z);
      }

      // Update live multi-depth cloud-gap corridor spline for external followers (e.g. Light Rings)
      cloudGuide.active = true;
      cloudGuide.gapSeeking = gapWeavingActive;
      cloudGuide.forwardSpeed = baseAdvance;
      guideX[0] = pilotX;
      guideY[0] = pilotY;

      if (gapWeavingActive && dt > 0) {
        for (let k = 0; k < CLOUD_GUIDE_NODE_COUNT; k++) {
          prevGuideX[k] = guideX[k];
          prevGuideY[k] = guideY[k];
        }
        const advectDz = baseAdvance * dt;
        for (let k = 1; k < CLOUD_GUIDE_NODE_COUNT; k++) {
          const sampleDist = CLOUD_GUIDE_DISTS[k] + advectDz;
          guideX[k] = sampleGuidePolyline(prevGuideX, sampleDist);
          guideY[k] = sampleGuidePolyline(prevGuideY, sampleDist);
        }

        const guideAgility =
          (0.85 + effectiveGapSeek * 0.55) * (0.75 + Math.min(1.6, flightSpeed) * 0.3) * motionScale;
        for (let k = 1; k < CLOUD_GUIDE_NODE_COUNT; k++) {
          const zSlice = -CLOUD_GUIDE_DISTS[k];
          const prevNodeX = guideX[k - 1];
          const prevNodeY = guideY[k - 1];
          const curNodeX = guideX[k];
          const curNodeY = guideY[k];

          let sliceMinCost = Infinity;
          for (let c = 0; c < GAP_CANDIDATE_COUNT; c++) {
            const cx = GAP_GRID_X[c];
            const cy = GAP_GRID_Y[c];
            let cloudCost = 0;

            for (let i = 0; i < activePuffCount; i++) {
              const p = puffs[i];
              const dz = p.z - zSlice;
              if (dz > 38 || dz < -38) continue;

              const zWeight = Math.exp(-(dz * dz) / (2 * 21 * 21));
              const rx = Math.max(10, p.baseSize * p.aspect * sizeScale * 0.44);
              const ry = Math.max(8, p.baseSize * sizeScale * 0.42);
              const dx = (cx - p.x) / rx;
              const dy = (cy - p.y) / ry;
              const d2 = dx * dx + dy * dy;
              if (d2 < 2.6) {
                cloudCost += zWeight * Math.exp(-d2 * 1.15);
              }
            }

            const contDx = (cx - prevNodeX) / 28;
            const contDy = (cy - prevNodeY) / 14;
            const continuityCost = (contDx * contDx + contDy * contDy) * 0.52;

            const hystDx = (cx - curNodeX) / 30;
            const hystDy = (cy - curNodeY) / 16;
            const hysteresisCost = Math.hypot(hystDx, hystDy) * 0.24;

            const centerCost = (cx / 52) * (cx / 52) * 0.26 + (cy / 22) * (cy / 22) * 0.36;

            let commitBias = 0;
            if (k === 1) {
              const bDx = (cx - committedGapX) / 24;
              const bDy = (cy - committedGapY) / 12;
              commitBias = (bDx * bDx + bDy * bDy) * 0.45;
            }

            const totalCost =
              cloudCost * (1.2 + effectiveGapSeek * 0.5) +
              continuityCost +
              hysteresisCost +
              centerCost +
              commitBias;
            GAP_GRID_COST[c] = totalCost;
            if (totalCost < sliceMinCost) sliceMinCost = totalCost;
          }

          let wSum = 0;
          let targetX = prevNodeX;
          let targetY = prevNodeY;
          const temp = 0.3;
          for (let c = 0; c < GAP_CANDIDATE_COUNT; c++) {
            const w = Math.exp(-(GAP_GRID_COST[c] - sliceMinCost) / temp);
            wSum += w;
            if (c === 0) {
              targetX = GAP_GRID_X[c] * w;
              targetY = GAP_GRID_Y[c] * w;
            } else {
              targetX += GAP_GRID_X[c] * w;
              targetY += GAP_GRID_Y[c] * w;
            }
          }
          if (wSum > 1e-6) {
            targetX /= wSum;
            targetY /= wSum;
          }

          const dampRate = (2.6 - k * 0.16) * guideAgility;
          guideX[k] = THREE.MathUtils.clamp(
            THREE.MathUtils.damp(curNodeX, targetX, Math.max(0.8, dampRate), dt),
            -52,
            52,
          );
          guideY[k] = THREE.MathUtils.clamp(
            THREE.MathUtils.damp(curNodeY, targetY, Math.max(0.8, dampRate), dt),
            -22,
            22,
          );
        }
      } else if (!gapWeavingActive && dt > 0) {
        for (let k = 1; k < CLOUD_GUIDE_NODE_COUNT; k++) {
          guideX[k] = THREE.MathUtils.damp(guideX[k], pilotX, 3.2, dt);
          guideY[k] = THREE.MathUtils.damp(guideY[k], pilotY, 3.2, dt);
        }
      }

      sortOrder.sort((a, b) => puffs[a].sortDepth - puffs[b].sortDepth);

      let visibleInstanceCount = 0;
      for (let s = 0; s < CLOUD_PUFF_COUNT; s++) {
        const idx = sortOrder[s];
        if (idx >= activePuffCount) continue;
        const p = puffs[idx];

        const bobY =
          Math.sin(elapsed * (0.35 + storm * 0.55) + p.driftPhase) * (1.2 + storm * 2.6) * turbMul * motionScale;

        _puffPos.set(p.x - pilotX, p.y - pilotY + bobY, p.z);
        const puffW = p.baseSize * p.aspect * sizeScale;
        const puffH = p.baseSize * sizeScale;
        _puffScale.set(puffW, puffH, 1);
        _puffMatrix.compose(_puffPos, _identityQuat, _puffScale);
        cloudMesh.setMatrixAt(visibleInstanceCount, _puffMatrix);

        const mIdx = visibleInstanceCount * 4;
        cloudMetaArray[mIdx] = p.tileIndex;
        cloudMetaArray[mIdx + 1] = p.rotation;
        cloudMetaArray[mIdx + 2] = basePuffAlpha * (0.76 + p.seed * 0.32);
        cloudMetaArray[mIdx + 3] = (p.seed - 0.5) * 2.0;
        visibleInstanceCount++;
      }

      cloudMesh.count = visibleInstanceCount;
    }

    cloudMesh.instanceMatrix.needsUpdate = true;
    cloudMetaAttr.needsUpdate = true;

    // Update cloud puff shader uniforms
    cloudMat.uniforms.uTopColor.value.copy(_cloudTop);
    cloudMat.uniforms.uBottomColor.value.copy(_cloudBottom);
    cloudMat.uniforms.uSunColor.value.copy(_sunColor);
    cloudMat.uniforms.uSunDir.value.copy(_cloudSunDir);
    cloudMat.uniforms.uHorizonColor.value.copy(_skyHorizon);
    cloudMat.uniforms.uLightningColor.value.copy(_lightningColor);
    cloudMat.uniforms.uFlashPos.value.copy(activeFlashPos);
    cloudMat.uniforms.uFlashIntensity.value = smoothedFlash;
    cloudMat.uniforms.uStorminess.value = storm;
    cloudMat.uniforms.uAudioEnergy.value = metrics.overallEnergy * reactMul;
    cloudMat.uniforms.uOpacity.value = layerOpacity;
    cloudMat.uniforms.uFarDist.value = citySkyMode ? CITY_CLOUD_HALF_SPAN * 1.05 : CLOUD_CORRIDOR_FAR;
    cloudMat.uniforms.uCitySkyMode.value = citySkyMode ? 1.0 : 0.0;
    cloudMat.uniforms.uCamRight.value.copy(_camRight);
    cloudMat.uniforms.uCamUp.value.copy(_camUp);
    cloudMat.uniforms.uCamFwd.value.copy(_localCamFwd);
    cloudMat.depthTest = effectiveDepthTest;
    cloudMesh.renderOrder = effectiveCloudOrder;

    // 3D Slanted Rain Streaks
    const stormRainFactor = Math.max(0, (storm - 0.24) / 0.76);
    const forcedRain = Math.max(0, (rainMul - 1.0) * 0.75);
    const effectiveRain = Math.min(1.6, (stormRainFactor + forcedRain) * Math.min(1.5, rainMul));

    if (effectiveRain > 0.02 && rainMul > 0.005) {
      rainLines.visible = true;
      const activeRainCount = Math.max(
        24,
        Math.min(RAIN_COUNT, Math.round(RAIN_COUNT * Math.min(1, effectiveRain * 0.85 + 0.12))),
      );
      const fallSpeedMul =
        (0.75 + storm * 0.85 + metrics.highEnergy * reactMul * 0.35) * motionScale;

      if (citySkyMode) {
        // World-space falling rain wrapping around camera in all directions
        const windX = -(3.5 + storm * 11) * (0.5 + turbMul * 0.5);
        const windZ = -(1.5 + storm * 4.5) * (0.5 + turbMul * 0.5);
        const boxHalfXZ = 46;
        const boxHalfY = 28;

        for (let i = 0; i < activeRainCount; i++) {
          const drop = rainDrops[i];
          drop.worldY -= drop.speed * fallSpeedMul * dt;
          drop.worldX += windX * dt;
          drop.worldZ += windZ * dt;

          const rx = wrapSigned(drop.worldX - camera.position.x, boxHalfXZ);
          const ry = wrapSigned(drop.worldY - camera.position.y, boxHalfY);
          const rz = wrapSigned(drop.worldZ - camera.position.z, boxHalfXZ);

          const streakScale = drop.length * (0.65 + effectiveRain * 0.55);
          const tailDx = -windX * 0.055 * streakScale;
          const tailDy = 1.25 * streakScale;
          const tailDz = -windZ * 0.055 * streakScale;

          const o = i * 6;
          rainPositions[o] = rx;
          rainPositions[o + 1] = ry;
          rainPositions[o + 2] = rz;
          rainPositions[o + 3] = rx + tailDx;
          rainPositions[o + 4] = ry + tailDy;
          rainPositions[o + 5] = rz + tailDz;
        }
      } else {
        const forwardRainSpeed = (28 + flightSpeed * 34) * motionScale;
        const windShearX = -(4 + storm * 14) * (0.5 + turbMul * 0.5);
        // Couple apparent rain velocity to the pilot's lateral & vertical weaving motion
        const relVelX = windShearX - pilotVelX * 0.85;

        for (let i = 0; i < activeRainCount; i++) {
          const drop = rainDrops[i];
          const relVelY = -drop.speed * fallSpeedMul - pilotVelY * 0.85;
          drop.y += relVelY * dt;
          drop.x += relVelX * dt;
          drop.z += forwardRainSpeed * dt;

          if (drop.y < -28 || drop.y > 38 || drop.z > -2.5 || drop.x < -46 || drop.x > 46) {
            drop.x = (Math.random() - 0.5) * 80 - THREE.MathUtils.clamp(relVelX * 0.28, -16, 16);
            drop.y = 22 + Math.random() * 16;
            drop.z = -(5 + Math.random() * 90);
          }

          const streakScale = drop.length * (0.65 + effectiveRain * 0.55);
          const tailDx = -relVelX * 0.048 * streakScale;
          const tailDy = Math.max(0.45, -relVelY * 0.028) * streakScale;
          const tailDz = -forwardRainSpeed * 0.032 * streakScale;

          const o = i * 6;
          rainPositions[o] = drop.x;
          rainPositions[o + 1] = drop.y;
          rainPositions[o + 2] = drop.z;
          rainPositions[o + 3] = drop.x + tailDx;
          rainPositions[o + 4] = drop.y + tailDy;
          rainPositions[o + 5] = drop.z + tailDz;
        }
      }

      rainGeo.setDrawRange(0, activeRainCount * 2);
      rainPosAttr.needsUpdate = true;

      _rainBaseColor.setHex(0x9ec0df).lerp(_skyHorizon, 0.35);
      _rainFinalColor.copy(_rainBaseColor).lerp(_rainFlashColor, Math.min(1, smoothedFlash * 0.85));
      rainMat.color.copy(_rainFinalColor);
      rainMat.opacity = Math.min(
        0.75,
        (0.14 + effectiveRain * 0.36 + smoothedFlash * 0.25) * layerOpacity,
      );
      rainMat.depthTest = effectiveDepthTest;
      rainLines.renderOrder = effectiveRainOrder;
    } else {
      rainLines.visible = false;
    }

    _resultHorizonColor.copy(_skyHorizon);
    if (smoothedFlash > 0.01) {
      _resultHorizonColor.lerp(_lightningColor, Math.min(0.45, smoothedFlash * 0.32));
    }

    return {
      active: true,
      citySkyActive: citySkyMode,
      horizonColor: _resultHorizonColor,
      flashIntensity: smoothedFlash,
      storminess: storm,
    };
  };

  const dispose = () => {
    scene.remove(group);
    skyGeo.dispose();
    skyMat.dispose();
    puffGeo.dispose();
    cloudMat.dispose();
    cloudAtlasTex.dispose();
    rainGeo.dispose();
    rainMat.dispose();
    for (const bolt of lightningBolts) {
      bolt.coreLine.geometry.dispose();
      bolt.coreMat.dispose();
      bolt.glowLine.geometry.dispose();
      bolt.glowMat.dispose();
    }
  };

  return {
    group,
    getCloudGuide() {
      return cloudGuide;
    },
    update,
    dispose,
  };
}
