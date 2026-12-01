import * as THREE from 'three';
import {
  DEFAULT_IMAGE_WARP_SHOWCASE_MODES,
  type AudioMetrics,
  type CustomFractalImage,
  type GpuProfile,
  type ImageWarpBlendMode,
  type ImageWarpColorMode,
  type ImageWarpMode,
  type PaletteConfig,
} from '../types/visualizer';

const _camFwd = new THREE.Vector3();
const _basePos = new THREE.Vector3();
const _tiltEuler = new THREE.Euler();
const _tiltQuat = new THREE.Quaternion();
const _primaryColor = new THREE.Color();
const _accentColor = new THREE.Color();

export interface BuiltinFractalEntry {
  id: string;
  name: string;
  kind: 'julia' | 'mandelbrot' | 'burningShip';
}

export const BUILTIN_FRACTAL_IMAGES: BuiltinFractalEntry[] = [
  { id: 'builtin:julia-neon', name: 'Julia Spiral (Built-in)', kind: 'julia' },
  { id: 'builtin:mandelbrot-seahorse', name: 'Seahorse Valley (Built-in)', kind: 'mandelbrot' },
  { id: 'builtin:burning-ship', name: 'Burning Ship (Built-in)', kind: 'burningShip' },
];

export interface ImageWarpParams {
  enabled: boolean;
  imageId?: string;
  mode?: ImageWarpMode;
  colorMode?: ImageWarpColorMode;
  colorCycleSpeed?: number;
  kaleidoSegments?: number;
  warpAmount?: number;
  zoomSpeed?: number;
  spinSpeed?: number;
  beatRipple?: number;
  rgbSplit?: number;
  reliefHeight?: number;
  reliefTilt?: number;
  wireframe?: number;
  blendMode?: ImageWarpBlendMode;
  lumaKey?: number;
  scale?: number;
  distance?: number;
  autoCycle?: boolean;
  beatSwitch?: boolean;
  cycleSeconds?: number;
  blendSeconds?: number;
  showcase?: boolean;
  showcaseHold?: number;
  showcaseStepSeconds?: number;
  showcaseModes?: ImageWarpMode[];
  intensity?: number;
  reactivity?: number;
  triggerPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface ImageWarpUpdateContext {
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  palette: PaletteConfig;
  reducedMotion: boolean;
  customImages?: CustomFractalImage[];
  viewportWidth?: number;
  viewportHeight?: number;
  params: ImageWarpParams;
}

export interface ImageWarpSystem {
  group: THREE.Group;
  update: (ctx: ImageWarpUpdateContext) => void;
  getActiveImageId: () => string;
  dispose: () => void;
}

/**
 * Generates a high-contrast procedural fractal image onto an offscreen canvas so the
 * Fractal / Image Warp layer works immediately with zero external asset dependencies.
 */
function createProceduralFractalCanvas(
  kind: BuiltinFractalEntry['kind'],
  size: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const maxIter = 72;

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
        zx = 0;
        zy = 0;
      } else {
        cx = -1.755 + nx * 0.085;
        cy = -0.025 + ny * 0.085;
        zx = 0;
        zy = 0;
      }

      let iter = 0;
      let magSq = 0;
      while (iter < maxIter) {
        if (kind === 'burningShip') {
          const ax = Math.abs(zx);
          const ay = Math.abs(zy);
          const x2 = ax * ax - ay * ay + cx;
          zy = 2 * ax * ay + cy;
          zx = x2;
        } else {
          const x2 = zx * zx - zy * zy + cx;
          zy = 2 * zx * zy + cy;
          zx = x2;
        }
        magSq = zx * zx + zy * zy;
        if (magSq > 16) break;
        iter++;
      }

      const idx = (py * size + px) * 4;
      if (iter >= maxIter) {
        data[idx] = 4;
        data[idx + 1] = 6;
        data[idx + 2] = 14;
        data[idx + 3] = 255;
      } else {
        const smooth = iter + 1 - Math.log2(Math.max(1, Math.log2(Math.max(1.0001, magSq))));
        const t = smooth / maxIter;
        const glow = Math.pow(Math.min(1, t * 2.2), 0.72);
        const phase = t * 6.28318 * 2.4;

        let r = 0;
        let g = 0;
        let b = 0;
        if (kind === 'julia') {
          r = (0.52 + 0.48 * Math.cos(phase + 0.0)) * glow;
          g = (0.50 + 0.50 * Math.cos(phase + 2.05)) * glow;
          b = (0.55 + 0.45 * Math.cos(phase + 4.1)) * glow;
        } else if (kind === 'mandelbrot') {
          r = (0.50 + 0.50 * Math.cos(phase + 0.6)) * glow;
          g = (0.52 + 0.48 * Math.cos(phase + 1.8)) * glow;
          b = (0.58 + 0.42 * Math.cos(phase + 3.2)) * glow;
        } else {
          r = (0.62 + 0.38 * Math.cos(phase + 0.1)) * glow;
          g = (0.45 + 0.45 * Math.cos(phase + 1.15)) * glow;
          b = (0.35 + 0.45 * Math.cos(phase + 2.7)) * glow;
        }

        const edgeDist = Math.hypot(nx, ny);
        const vig = Math.max(0, Math.min(1, 1.18 - edgeDist * 0.28));

        data[idx] = Math.min(255, Math.round(r * vig * 255));
        data[idx + 1] = Math.min(255, Math.round(g * vig * 255));
        data[idx + 2] = Math.min(255, Math.round(b * vig * 255));
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

const SHARED_WARP_GLSL = `
  const float TAU = 6.28318530718;
  const float PI = 3.14159265359;

  vec2 mirrorUv(vec2 uv) {
    vec2 t = fract(uv * 0.5) * 2.0;
    return 1.0 - abs(t - 1.0);
  }

  mat2 rot2(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  vec2 computeWarpedUv(
    vec2 uv,
    int mode,
    float aspect,
    float imgAspect,
    float time,
    float zoomPhase,
    float spinPhase,
    float kaleidoSegs,
    float warpAmt,
    float beatRipple,
    float ripplePhase,
    float bass,
    float mids
  ) {
    // Aspect-balanced centered coordinates
    vec2 p = (uv - 0.5) * vec2(aspect / max(0.35, imgAspect), 1.0);
    float r = length(p);
    float theta = atan(p.y, p.x);

    // Expanding radial beat shockwave ripple (skipped on pure clean canvas when beatRipple == 0)
    if (beatRipple > 0.005) {
      float wave = sin(r * 22.0 - ripplePhase * 10.0) * exp(-r * 1.45);
      float kickPush = (0.018 + bass * 0.042) * beatRipple * wave;
      p += normalize(p + vec2(1e-5)) * kickPush;
      r = length(p);
      theta = atan(p.y, p.x);
    }

    float breathZoom = 1.0 - min(0.24, bass * 0.14 * beatRipple);
    p *= breathZoom;

    vec2 outUv = p + 0.5;

    if (mode == 0) {
      // Clean Canvas: faithful framing with optional gentle spin/zoom when not in clean hold
      vec2 q = rot2(spinPhase) * p;
      float zScale = pow(2.0, fract(zoomPhase * 0.25) - 0.5);
      q *= mix(1.0, zScale, clamp(abs(zoomPhase) > 0.001 ? 0.45 : 0.0, 0.0, 1.0));
      q += vec2(sin(time * 0.45), cos(time * 0.37)) * 0.025 * warpAmt;
      outUv = q + 0.5;
    } else if (mode == 1) {
      // Kaleidoscope: N-way mirrored symmetry slices rotating & zooming
      float segs = max(2.0, floor(kaleidoSegs + 0.5));
      float slice = TAU / segs;
      float a = mod(theta + spinPhase, slice);
      a = abs(a - slice * 0.5);
      a += r * warpAmt * 0.9 * sin(time * 0.45 + mids * 1.5);
      float rr = r * (0.88 + 0.12 * sin(zoomPhase * 1.2));
      vec2 kp = vec2(cos(a), sin(a)) * rr;
      kp += vec2(zoomPhase * 0.18, sin(time * 0.35) * 0.12 * warpAmt);
      outUv = kp + 0.5;
    } else if (mode == 2) {
      // Log-Polar Infinite Spiral Tunnel
      float logR = log(max(r, 0.0025));
      float swirl = logR * (0.45 + warpAmt * 1.15);
      float u = (theta + swirl + spinPhase) / TAU;
      float v = logR * 0.42 - zoomPhase * 0.45;
      u += sin(v * 6.0 + time * 1.1) * 0.035 * warpAmt * (0.6 + mids);
      outUv = vec2(u, v);
    } else if (mode == 3) {
      // Liquid Domain Warp (multi-octave curl/trig flow field)
      vec2 q = rot2(spinPhase * 0.65) * p;
      float t = time * 0.7 + zoomPhase * 0.35;
      float f1 = sin(q.x * 5.2 + t) * cos(q.y * 4.8 - t * 0.85);
      float f2 = cos(q.y * 6.4 + q.x * 3.1 + t * 1.2) * sin(q.x * 4.5 - q.y * 5.0 - t * 0.9);
      vec2 flow = vec2(f1 - f2 * 0.7, f2 + f1 * 0.7);
      vec2 q2 = q + flow * (0.095 + bass * 0.065) * max(0.15, warpAmt);
      float f3 = sin(q2.x * 10.5 - t * 1.4) + cos(q2.y * 10.5 + t * 1.3);
      q2 += vec2(-f3, f3) * 0.024 * warpAmt * (0.5 + mids);
      outUv = q2 + 0.5;
    } else if (mode == 4) {
      // 3D Relief: crisp centered zoom/pan with subtle breathing drift
      vec2 q = rot2(spinPhase * 0.5) * p;
      q *= 1.0 - 0.08 * sin(zoomPhase * 0.8);
      q += vec2(sin(q.y * 5.0 + time), cos(q.x * 5.0 - time * 0.8)) * 0.025 * warpAmt;
      outUv = q + 0.5;
    } else if (mode == 5) {
      // Hybrid 3D: Kaleidoscope + Liquid Domain Warp combined
      float segs = max(2.0, floor(kaleidoSegs + 0.5));
      float slice = TAU / segs;
      float a = mod(theta + spinPhase, slice);
      a = abs(a - slice * 0.5);
      vec2 kp = vec2(cos(a), sin(a)) * r;
      float t = time * 0.75 + zoomPhase * 0.4;
      vec2 flow = vec2(
        sin(kp.y * 7.0 + t) * cos(kp.x * 5.0 - t),
        cos(kp.x * 7.0 - t * 0.9) * sin(kp.y * 5.0 + t * 0.8)
      );
      kp += flow * (0.065 + bass * 0.045) * max(0.1, warpAmt);
      kp += vec2(zoomPhase * 0.12, 0.0);
      outUv = kp + 0.5;
    } else if (mode == 6) {
      // Classic Amiga Rotozoomer: spinning, breathing infinite tiled plane
      float ang = spinPhase * 1.45 + sin(time * 0.65) * 0.85;
      float z = 1.45 + 0.95 * sin(zoomPhase * 1.15 + time * 0.7) - bass * 0.25;
      vec2 rq = rot2(ang) * p * max(0.35, z);
      rq += vec2(sin(time * 0.55), cos(time * 0.43)) * (0.35 + warpAmt * 0.35);
      outUv = rq + 0.5;
    } else if (mode == 7) {
      // Classic Amiga Copper Scanline Sine + Venetian Blinds Bitplane Shear
      float scanCount = 150.0;
      float scanIdx = floor(uv.y * scanCount);
      float interlace = (mod(scanIdx, 2.0) * 2.0 - 1.0);
      float freq = 14.0 + warpAmt * 22.0;
      float waveX = sin(uv.y * freq + time * 4.2 + bass * 2.5) * (0.04 + 0.085 * warpAmt);
      float waveY = cos(uv.x * (8.0 + warpAmt * 10.0) - time * 2.8) * (0.018 + 0.03 * warpAmt);
      float blindTear = interlace * (0.008 + bass * 0.032) * max(0.25, warpAmt);
      outUv = p + vec2(waveX + blindTear, waveY) + 0.5;
    } else if (mode == 8) {
      // Classic Amiga Bouncing Glass Lens Magnifier (handled with full specular in fragment, UV refraction here)
      outUv = p + 0.5;
    } else if (mode == 9) {
      // Classic Amiga Twister Bar (handled with 4-sided 3D face projection in fragment)
      outUv = p + 0.5;
    } else if (mode == 10) {
      // Classic Amiga Mosaic / Chunky-to-Planar Pixelate Wave
      float pulse = 0.5 + 0.5 * sin(time * 1.65 + zoomPhase * 0.8);
      float mosaicAmt = clamp(pulse * (0.45 + warpAmt * 0.45) + bass * 0.35, 0.0, 1.0);
      float cells = mix(190.0, 14.0, mosaicAmt * mosaicAmt);
      vec2 grid = vec2(cells * aspect, cells);
      vec2 qUv = (floor((p + 0.5) * grid) + 0.5) / grid;
      outUv = qUv;
    } else {
      // Mode 11: Classic Amiga 3D Wave Flag (vertex shader does 3D wave; subtle UV cloth stretch here)
      vec2 q = p;
      q.x += sin(uv.y * 7.0 - time * 3.1) * 0.025 * max(0.3, warpAmt);
      q.y += cos(uv.x * 6.0 - time * 2.6) * 0.02 * max(0.3, warpAmt);
      outUv = q + 0.5;
    }

    return mirrorUv(outUv);
  }
`;

function modeToInt(mode: ImageWarpMode): number {
  switch (mode) {
    case 'canvas':
      return 0;
    case 'kaleidoscope':
      return 1;
    case 'spiralTunnel':
      return 2;
    case 'liquidWarp':
      return 3;
    case 'relief3d':
      return 4;
    case 'hybrid':
      return 5;
    case 'rotozoom':
      return 6;
    case 'copperSine':
      return 7;
    case 'lens':
      return 8;
    case 'twister':
      return 9;
    case 'mosaic':
      return 10;
    case 'flagWave':
      return 11;
  }
}

function colorModeToInt(mode: ImageWarpColorMode): number {
  switch (mode) {
    case 'original':
      return 0;
    case 'hueCycle':
      return 1;
    case 'paletteNeon':
      return 2;
    case 'paletteCosmic':
      return 3;
    case 'paletteFire':
      return 4;
    case 'paletteAcid':
      return 5;
    case 'paletteTheme':
      return 6;
  }
}

function blendModeToInt(mode: ImageWarpBlendMode): number {
  switch (mode) {
    case 'opaque':
      return 0;
    case 'lumaKey':
      return 1;
    case 'screen':
      return 2;
    case 'additive':
      return 3;
  }
}

function is3dReliefMode(mode: ImageWarpMode): boolean {
  return mode === 'relief3d' || mode === 'hybrid';
}

function is3dTiltedMode(mode: ImageWarpMode): boolean {
  return mode === 'relief3d' || mode === 'hybrid' || mode === 'flagWave';
}

/**
 * Creates a Three.js Fractal / Image Warp visualizer system with classic Amiga demoscene
 * showcase effects (Rotozoomer, Copper Scanline Sine, Bouncing Glass Lens, Twister Bar,
 * Mosaic Pixelate, 3D Wave Flag), fractal warps (Kaleidoscope, Log-Polar Spiral Tunnel,
 * Liquid Domain Warp, 3D Luminance Relief), Fractint color cycling, luma-key layering,
 * dual-texture morphing, and an Amiga-style "Reveal Original -> Cycle FX" Demo Showcase.
 */
export function createImageWarpSystem(
  scene: THREE.Scene,
  gpuProfile?: GpuProfile,
  options?: { isPreview?: boolean },
): ImageWarpSystem {
  const isPreview = Boolean(options?.isPreview);
  const isSoftwareOrLow =
    isPreview || gpuProfile?.tier === 'software' || gpuProfile?.tier === 'low';

  const group = new THREE.Group();
  group.visible = false;

  const segs = isPreview ? 44 : isSoftwareOrLow ? 64 : 112;
  const planeGeo = new THREE.PlaneGeometry(1, 1, segs, segs);

  const builtinTextures = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();
  const customTextures = new Map<
    string,
    { texture: THREE.Texture; dataUrl: string; aspect: number; ready: boolean }
  >();

  const getOrCreateBuiltinTexture = (id: string): { texture: THREE.Texture; aspect: number } => {
    const existing = builtinTextures.get(id);
    if (existing) return existing;
    const entry = BUILTIN_FRACTAL_IMAGES.find((b) => b.id === id) ?? BUILTIN_FRACTAL_IMAGES[0];
    const texSize = isPreview ? 256 : 512;
    const canvas = createProceduralFractalCanvas(entry.kind, texSize);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    const record = { texture, aspect: 1.0 };
    builtinTextures.set(entry.id, record);
    return record;
  };

  const syncCustomTextures = (customImages: CustomFractalImage[]): void => {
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
      const fallback = getOrCreateBuiltinTexture(BUILTIN_FRACTAL_IMAGES[0].id);
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      const aspect =
        img.width > 0 && img.height > 0 ? img.width / img.height : fallback.aspect;
      const record = { texture, dataUrl: img.dataUrl, aspect, ready: false };
      customTextures.set(img.id, record);

      const el = new Image();
      el.onload = () => {
        if (customTextures.get(img.id) !== record) return;
        texture.image = el;
        texture.needsUpdate = true;
        if (el.naturalWidth > 0 && el.naturalHeight > 0) {
          record.aspect = el.naturalWidth / el.naturalHeight;
        }
        record.ready = true;
      };
      el.src = img.dataUrl;
    }
  };

  const resolveTextureById = (
    id: string,
    customImages: CustomFractalImage[],
  ): { texture: THREE.Texture; aspect: number; resolvedId: string } => {
    if (id.startsWith('builtin:')) {
      const rec = getOrCreateBuiltinTexture(id);
      return { texture: rec.texture, aspect: rec.aspect, resolvedId: id };
    }
    const customRec = customTextures.get(id);
    if (customRec && customRec.ready) {
      return { texture: customRec.texture, aspect: customRec.aspect, resolvedId: id };
    }
    if (customRec && !customRec.ready) {
      const fallback = getOrCreateBuiltinTexture(BUILTIN_FRACTAL_IMAGES[0].id);
      return { texture: fallback.texture, aspect: customRec.aspect, resolvedId: id };
    }
    if (customImages.length > 0) {
      const first = customTextures.get(customImages[0].id);
      if (first && first.ready) {
        return {
          texture: first.texture,
          aspect: first.aspect,
          resolvedId: customImages[0].id,
        };
      }
    }
    const fallback = getOrCreateBuiltinTexture(BUILTIN_FRACTAL_IMAGES[0].id);
    return {
      texture: fallback.texture,
      aspect: fallback.aspect,
      resolvedId: BUILTIN_FRACTAL_IMAGES[0].id,
    };
  };

  const initialBuiltin = getOrCreateBuiltinTexture(BUILTIN_FRACTAL_IMAGES[0].id);

  const planeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTexA: { value: initialBuiltin.texture },
      uTexB: { value: initialBuiltin.texture },
      uMorph: { value: 0.0 },
      uAspect: { value: 1.77 },
      uImgAspect: { value: 1.0 },
      uModeA: { value: 1 },
      uModeB: { value: 1 },
      uModeBlend: { value: 0.0 },
      uShowcaseClean: { value: 0.0 },
      uFlagWeight: { value: 0.0 },
      uColorMode: { value: 1 },
      uBlendMode: { value: 1 },
      uTime: { value: 0.0 },
      uColorPhase: { value: 0.0 },
      uZoomPhase: { value: 0.0 },
      uSpinPhase: { value: 0.0 },
      uRipplePhase: { value: 0.0 },
      uKaleidoSegs: { value: 6.0 },
      uWarpAmt: { value: 0.55 },
      uBeatRipple: { value: 0.85 },
      uRgbSplit: { value: 0.45 },
      uReliefHeight: { value: 0.0 },
      uWireframe: { value: 0.0 },
      uLumaKey: { value: 0.14 },
      uOpacity: { value: 1.0 },
      uBass: { value: 0.0 },
      uMids: { value: 0.0 },
      uHighs: { value: 0.0 },
      uTriggerPulse: { value: 0.0 },
      uVignetteEdge: { value: 0.0 },
      uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
      uAccentColor: { value: new THREE.Color(0xff007f) },
    },
    vertexShader: `
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform float uMorph;
      uniform float uAspect;
      uniform float uImgAspect;
      uniform int uModeA;
      uniform int uModeB;
      uniform float uModeBlend;
      uniform float uShowcaseClean;
      uniform float uFlagWeight;
      uniform float uTime;
      uniform float uZoomPhase;
      uniform float uSpinPhase;
      uniform float uRipplePhase;
      uniform float uKaleidoSegs;
      uniform float uWarpAmt;
      uniform float uBeatRipple;
      uniform float uReliefHeight;
      uniform float uBass;
      uniform float uMids;
      uniform float uTriggerPulse;

      varying vec2 vUv;
      varying float vElevation;
      varying float vFlagSlope;

      ${SHARED_WARP_GLSL}

      void main() {
        vUv = uv;
        vec3 pos = position;
        float elev = 0.0;
        float flagSlope = 0.0;
        float fxAmt = 1.0 - uShowcaseClean;

        if (uReliefHeight > 0.005 && fxAmt > 0.005) {
          int activeDispMode = uModeBlend > 0.5 ? uModeB : uModeA;
          vec2 wUv = computeWarpedUv(
            uv,
            activeDispMode,
            uAspect,
            uImgAspect,
            uTime,
            uZoomPhase,
            uSpinPhase,
            uKaleidoSegs,
            uWarpAmt,
            uBeatRipple,
            uRipplePhase,
            uBass,
            uMids
          );
          vec3 colA = texture2D(uTexA, wUv).rgb;
          vec3 colB = texture2D(uTexB, wUv).rgb;
          vec3 col = mix(colA, colB, uMorph);
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec2 d = min(uv, 1.0 - uv);
          float edgeMask = smoothstep(0.0, 0.12, min(d.x, d.y));
          float audioLift = 1.0 + uBass * 0.55 + uTriggerPulse * 0.45;
          elev = luma * edgeMask;
          pos.z += elev * uReliefHeight * 0.24 * audioLift * fxAmt;
        }

        // Classic Amiga 3D Wave Flag / Water Cloth displacement
        if (uFlagWeight > 0.005 && fxAmt > 0.005) {
          float wAmp = (0.10 + uWarpAmt * 0.10 + uBass * 0.08) * uFlagWeight * fxAmt;
          float wave1 = sin(uv.x * 9.5 - uTime * 3.6 + uv.y * 2.2);
          float wave2 = cos(uv.y * 7.2 - uTime * 2.7 - uv.x * 1.8);
          float wave3 = sin((uv.x + uv.y) * 14.0 - uTime * 5.0) * 0.28;
          float zWave = (wave1 * 0.65 + wave2 * 0.45 + wave3) * wAmp;
          pos.z += zWave;
          flagSlope = cos(uv.x * 9.5 - uTime * 3.6 + uv.y * 2.2) * uFlagWeight * fxAmt;
        }

        vElevation = elev;
        vFlagSlope = flagSlope;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform float uMorph;
      uniform float uAspect;
      uniform float uImgAspect;
      uniform int uModeA;
      uniform int uModeB;
      uniform float uModeBlend;
      uniform float uShowcaseClean;
      uniform float uFlagWeight;
      uniform int uColorMode;
      uniform int uBlendMode;
      uniform float uTime;
      uniform float uColorPhase;
      uniform float uZoomPhase;
      uniform float uSpinPhase;
      uniform float uRipplePhase;
      uniform float uKaleidoSegs;
      uniform float uWarpAmt;
      uniform float uBeatRipple;
      uniform float uRgbSplit;
      uniform float uReliefHeight;
      uniform float uWireframe;
      uniform float uLumaKey;
      uniform float uOpacity;
      uniform float uBass;
      uniform float uMids;
      uniform float uHighs;
      uniform float uTriggerPulse;
      uniform float uVignetteEdge;
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentColor;

      varying vec2 vUv;
      varying float vElevation;
      varying float vFlagSlope;

      ${SHARED_WARP_GLSL}

      vec3 rgb2hsv(vec3 c) {
        vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
        vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
        vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
        float d = q.x - min(q.w, q.y);
        float e = 1.0e-10;
        return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
      }

      vec3 hsv2rgb(vec3 c) {
        vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
        vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
        return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
      }

      vec3 cosinePalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
        return a + b * cos(TAU * (c * t + d));
      }

      vec3 sampleBlended(vec2 uv) {
        float morphSwirl = sin(uMorph * PI);
        vec2 mUv = uv;
        if (morphSwirl > 0.005) {
          vec2 c = uv - 0.5;
          float ang = morphSwirl * 0.85 * length(c);
          mUv = mirrorUv(rot2(ang) * c + 0.5);
        }
        vec3 a = texture2D(uTexA, mUv).rgb;
        vec3 b = texture2D(uTexB, mUv).rgb;
        return mix(a, b, smoothstep(0.0, 1.0, uMorph));
      }

      vec3 sampleSplit(vec2 wUv, float splitAmt) {
        if (splitAmt > 0.0006) {
          vec2 radialDir = normalize((vUv - 0.5) + vec2(1e-5));
          vec2 rUv = mirrorUv(wUv + radialDir * splitAmt);
          vec2 bUv = mirrorUv(wUv - radialDir * splitAmt);
          return vec3(
            sampleBlended(rUv).r,
            sampleBlended(wUv).g,
            sampleBlended(bUv).b
          );
        }
        return sampleBlended(wUv);
      }

      // Evaluates a single manipulation mode and returns RGB color
      vec3 evalModeSample(int mode, float splitAmt, float fxAmt) {
        // Aspect-balanced centered coords for special Amiga modes
        vec2 p = (vUv - 0.5) * vec2(uAspect / max(0.35, uImgAspect), 1.0);

        if (mode == 8) {
          // Classic Amiga Bouncing Glass Lens Magnifier (2 crystal lenses gliding over the fractal)
          vec2 baseUv = mirrorUv(p + 0.5);
          vec2 screenP = (vUv - 0.5) * vec2(uAspect, 1.0);
          vec2 c1 = vec2(sin(uTime * 1.15) * 0.42 * uAspect, cos(uTime * 0.87) * 0.28);
          vec2 c2 = vec2(cos(uTime * 0.92 + 1.4) * 0.38 * uAspect, sin(uTime * 1.31 + 0.7) * 0.26);
          float r1 = 0.24 + 0.08 * uWarpAmt + uBass * 0.055;
          float r2 = 0.16 + 0.05 * uWarpAmt + uMids * 0.04;

          vec3 col = sampleSplit(baseUv, splitAmt * 0.4);
          // Apply both lenses
          for (int i = 0; i < 2; i++) {
            vec2 center = i == 0 ? c1 : c2;
            float rad = i == 0 ? r1 : r2;
            vec2 d = screenP - center;
            float dist = length(d);
            if (dist < rad) {
              float nd = dist / rad;
              float z = sqrt(max(0.0001, 1.0 - nd * nd));
              // Spherical magnification refraction
              float mag = mix(0.32, 0.72, 1.0 - clamp(uWarpAmt * 0.4, 0.0, 0.65));
              vec2 refrOffset = d * (mag / max(0.28, z) - 1.0);
              vec2 lensUv = mirrorUv(baseUv + refrOffset * vec2(1.0 / max(0.35, uImgAspect), 1.0) * 0.55);
              float disp = (0.008 + splitAmt * 1.8) * nd;
              vec2 dir = normalize(d + vec2(1e-5));
              vec3 refrCol = vec3(
                sampleBlended(mirrorUv(lensUv + dir * disp)).r,
                sampleBlended(lensUv).g,
                sampleBlended(mirrorUv(lensUv - dir * disp)).b
              );
              // Specular crystal highlight & glass Fresnel rim
              vec3 n = normalize(vec3(d / rad, z));
              vec3 lDir = normalize(vec3(-0.45, 0.55, 0.7));
              float spec = pow(max(0.0, dot(reflect(-lDir, n), vec3(0.0, 0.0, 1.0))), 28.0);
              float rim = pow(1.0 - z, 3.0);
              vec3 glassTint = mix(uPrimaryColor, vec3(1.0), 0.75);
              col = refrCol * (1.06 + 0.18 * z) + glassTint * (spec * 0.85 + rim * 0.48);
            }
          }
          return col;
        }

        if (mode == 9) {
          // Classic Amiga 4-Sided 3D Twister Bar
          vec2 sp = vUv - 0.5;
          // Gentle diagonal sway across screen
          float twistX = sp.x - sin(vUv.y * 3.5 + uTime * 1.4) * 0.11 * max(0.35, uWarpAmt);
          float barHalfW = 0.24 + 0.06 * sin(uTime * 1.2 + vUv.y * 3.0) + uBass * 0.035;
          float twistAng =
            vUv.y * (3.0 + uWarpAmt * 4.2) +
            uTime * (1.9 + uSpinPhase * 0.2) +
            sin(uTime * 0.85 + vUv.y * 2.4) * 1.15;

          // Subtle darkened ghost of fractal behind the twister
          vec3 bgCol = sampleBlended(mirrorUv(p * 1.1 + 0.5)) * 0.22;
          vec3 outCol = bgCol;
          float hitFace = 0.0;

          for (int s = 0; s < 4; s++) {
            float a0 = twistAng + float(s) * (PI * 0.5);
            float a1 = a0 + PI * 0.5;
            float x0 = sin(a0) * barHalfW;
            float x1 = sin(a1) * barHalfW;
            if (x1 > x0) {
              // Front-facing side of the 4-sided bar
              if (twistX >= x0 && twistX <= x1) {
                float faceU = (twistX - x0) / max(0.0001, x1 - x0);
                float faceV = fract(vUv.y * 1.4 - uZoomPhase * 0.25 + float(s) * 0.25);
                float shade = clamp((x1 - x0) / (barHalfW * 1.414), 0.18, 1.0);
                // Specular ridge along center of each rotating face
                float ridge = pow(sin(faceU * PI), 3.0) * 0.32 * shade;
                vec2 tUv = mirrorUv(vec2(faceU, faceV));
                vec3 tex = sampleSplit(tUv, splitAmt * 0.6);
                outCol = tex * (0.28 + 0.95 * shade) + mix(uPrimaryColor, vec3(1.0), 0.6) * ridge;
                hitFace = 1.0;
              }
            }
          }
          // Glowing edge outline along bar silhouette
          float edgeGlow = exp(-abs(abs(twistX) - barHalfW) * 42.0) * (1.0 - hitFace) * 0.45;
          outCol += mix(uPrimaryColor, uAccentColor, 0.5) * edgeGlow;
          return outCol;
        }

        // Standard UV-warped modes (0..7, 10, 11)
        vec2 wUv = computeWarpedUv(
          vUv,
          mode,
          uAspect,
          uImgAspect,
          uTime,
          uZoomPhase * fxAmt,
          uSpinPhase * fxAmt,
          uKaleidoSegs,
          uWarpAmt * fxAmt,
          uBeatRipple * fxAmt,
          uRipplePhase,
          uBass,
          uMids
        );
        vec3 col = sampleSplit(wUv, splitAmt);

        if (mode == 7) {
          // Copper Scanline Sine: add subtle Amiga copper-bar shimmer along wave crests
          float copperBand = 0.5 + 0.5 * sin(vUv.y * 28.0 + uTime * 5.0);
          float scan = 0.90 + 0.10 * sin(vUv.y * 320.0);
          col = col * scan + mix(uPrimaryColor, uAccentColor, copperBand) * 0.08 * copperBand * fxAmt;
        } else if (mode == 10) {
          // Mosaic FX: subtle chunky retro pixel bevel grid
          float pulse = 0.5 + 0.5 * sin(uTime * 1.65 + uZoomPhase * 0.8);
          float mosaicAmt = clamp(pulse * (0.45 + uWarpAmt * 0.45) + uBass * 0.35, 0.0, 1.0) * fxAmt;
          float cells = mix(190.0, 14.0, mosaicAmt * mosaicAmt);
          vec2 cellF = fract((p + 0.5) * vec2(cells * uAspect, cells));
          float bevel = smoothstep(0.0, 0.08, min(cellF.x, cellF.y)) * smoothstep(0.0, 0.08, min(1.0 - cellF.x, 1.0 - cellF.y));
          col *= mix(1.0, 0.72 + 0.32 * bevel, smoothstep(0.18, 0.75, mosaicAmt));
        } else if (mode == 11) {
          // 3D Wave Flag: silk/water cloth wave directional lighting
          float clothLight = 0.85 + vFlagSlope * 0.38;
          float clothSpec = pow(max(0.0, vFlagSlope), 4.0) * 0.36;
          col = col * clothLight + mix(uPrimaryColor, vec3(1.0), 0.75) * clothSpec;
        }

        return col;
      }

      void main() {
        float fxAmt = 1.0 - uShowcaseClean;
        float splitAmt = uRgbSplit * fxAmt * (0.0025 + uBass * 0.014 + uTriggerPulse * 0.022);

        vec3 col;
        if (uShowcaseClean > 0.995) {
          // Pure unaltered original fractal image during Showcase Reveal Hold
          vec2 cleanP = (vUv - 0.5) * vec2(uAspect / max(0.35, uImgAspect), 1.0);
          col = sampleBlended(mirrorUv(cleanP + 0.5));
        } else if (uModeA == uModeB || uModeBlend <= 0.002) {
          col = evalModeSample(uModeA, splitAmt, fxAmt);
        } else if (uModeBlend >= 0.998) {
          col = evalModeSample(uModeB, splitAmt, fxAmt);
        } else {
          // Smooth cross-mode morph between two effects (Amiga demo routine transition!)
          float t = smoothstep(0.0, 1.0, uModeBlend);
          vec3 colA = evalModeSample(uModeA, splitAmt, fxAmt);
          vec3 colB = evalModeSample(uModeB, splitAmt, fxAmt);
          col = mix(colA, colB, t);
          // Subtle luminous flash crest mid-transition
          float flash = sin(t * PI) * 0.14;
          col += mix(uPrimaryColor, uAccentColor, 0.5) * flash;
        }

        // Smooth blend back toward clean image during Showcase reveal ease-out
        if (uShowcaseClean > 0.005 && uShowcaseClean <= 0.995) {
          vec2 cleanP = (vUv - 0.5) * vec2(uAspect / max(0.35, uImgAspect), 1.0);
          vec3 cleanCol = sampleBlended(mirrorUv(cleanP + 0.5));
          col = mix(col, cleanCol, smoothstep(0.0, 1.0, uShowcaseClean));
        }

        float rawLuma = dot(col, vec3(0.299, 0.587, 0.114));

        // Color cycling & palette remapping (eases in after clean Showcase reveal)
        if (uColorMode == 1 && fxAmt > 0.005) {
          vec3 hsv = rgb2hsv(col);
          hsv.x = fract(hsv.x + uColorPhase);
          hsv.y = clamp(hsv.y * (1.08 + uMids * 0.25), 0.0, 1.0);
          col = mix(col, hsv2rgb(hsv), fxAmt);
        } else if (uColorMode >= 2 && fxAmt > 0.005) {
          vec3 hsv = rgb2hsv(col);
          float bandVal = rawLuma * 1.45 + hsv.x * 0.32 + uColorPhase;
          vec3 palCol;
          if (uColorMode == 2) {
            palCol = cosinePalette(
              bandVal,
              vec3(0.50, 0.45, 0.55),
              vec3(0.50, 0.48, 0.45),
              vec3(1.0, 1.0, 1.0),
              vec3(0.00, 0.33, 0.67)
            );
          } else if (uColorMode == 3) {
            palCol = cosinePalette(
              bandVal,
              vec3(0.45, 0.35, 0.60),
              vec3(0.45, 0.45, 0.40),
              vec3(1.0, 0.85, 1.0),
              vec3(0.65, 0.20, 0.05)
            );
          } else if (uColorMode == 4) {
            palCol = cosinePalette(
              bandVal,
              vec3(0.58, 0.36, 0.22),
              vec3(0.42, 0.42, 0.32),
              vec3(1.0, 0.9, 0.8),
              vec3(0.02, 0.16, 0.35)
            );
          } else if (uColorMode == 5) {
            palCol = cosinePalette(
              bandVal,
              vec3(0.50, 0.52, 0.48),
              vec3(0.50, 0.48, 0.50),
              vec3(1.2, 1.0, 1.4),
              vec3(0.25, 0.55, 0.85)
            );
          } else {
            float wave = 0.5 + 0.5 * sin(bandVal * TAU);
            float wave2 = 0.5 + 0.5 * cos(bandVal * TAU * 1.5 + 1.1);
            palCol = mix(uPrimaryColor, uAccentColor, wave);
            palCol = mix(palCol, vec3(1.0), pow(wave2, 4.0) * 0.45);
          }
          float energyMask = smoothstep(0.03, 0.22, rawLuma);
          vec3 mapped = palCol * (0.25 + rawLuma * 1.15) * energyMask;
          col = mix(col, mapped, fxAmt);
        }

        // 3D Luminance Relief slope highlights
        if (uReliefHeight > 0.01 && fxAmt > 0.01) {
          float eps = 0.0045;
          int relMode = uModeBlend > 0.5 ? uModeB : uModeA;
          vec2 wUv = computeWarpedUv(
            vUv,
            relMode,
            uAspect,
            uImgAspect,
            uTime,
            uZoomPhase * fxAmt,
            uSpinPhase * fxAmt,
            uKaleidoSegs,
            uWarpAmt * fxAmt,
            uBeatRipple * fxAmt,
            uRipplePhase,
            uBass,
            uMids
          );
          float lR = dot(sampleBlended(mirrorUv(wUv + vec2(eps, 0.0))), vec3(0.299, 0.587, 0.114));
          float lU = dot(sampleBlended(mirrorUv(wUv + vec2(0.0, eps))), vec3(0.299, 0.587, 0.114));
          vec3 bumpN = normalize(vec3((rawLuma - lR) * uReliefHeight * 4.5, (rawLuma - lU) * uReliefHeight * 4.5, 1.0));
          vec3 lightDir = normalize(vec3(sin(uTime * 0.55) * 0.65, cos(uTime * 0.4) * 0.55, 1.0));
          float diff = max(0.35, dot(bumpN, lightDir));
          float spec = pow(max(0.0, dot(reflect(-lightDir, bumpN), vec3(0.0, 0.0, 1.0))), 24.0);
          vec3 lit = col * (0.78 + 0.42 * diff) + mix(uPrimaryColor, vec3(1.0), 0.65) * spec * 0.45 * min(1.5, uReliefHeight);
          col = mix(col, lit, fxAmt);
        }

        // Topographic Contour Lines & Wireframe Grid Overlay
        if (uWireframe > 0.01 && fxAmt > 0.01) {
          float contourVal = (uReliefHeight > 0.01 ? vElevation : rawLuma) * 14.0 - uTime * 0.65;
          float contourDist = abs(fract(contourVal) - 0.5);
          float contourLine = 1.0 - smoothstep(0.0, 0.075, contourDist);

          vec2 gridCoord = abs(fract(vUv * 28.0) - 0.5);
          float gridLine = 1.0 - smoothstep(0.0, 0.055, min(gridCoord.x, gridCoord.y));

          vec3 wireCol = mix(uPrimaryColor, uAccentColor, 0.5 + 0.5 * sin(uColorPhase * TAU + rawLuma * 4.0));
          float wireMask = max(contourLine * 0.9, gridLine * 0.35 * smoothstep(0.08, 0.45, rawLuma));
          col = mix(col, col * 0.55 + wireCol * (1.25 + uHighs * 0.8), wireMask * uWireframe * fxAmt);
        }

        // Audio brightness & pulse boost (gentle during clean reveal hold)
        float audioBoost = 0.95 + (min(0.55, uBass * 0.28 + uHighs * 0.18) + uTriggerPulse * 0.32) * mix(0.25, 1.0, fxAmt);
        col *= audioBoost;

        // Soft edge vignette when floating smaller than fullscreen or tilted in 3D
        float edgeFade = 1.0;
        if (uVignetteEdge > 0.01) {
          vec2 d = min(vUv, 1.0 - vUv);
          float edge = smoothstep(0.0, 0.10 * uVignetteEdge, min(d.x, d.y));
          edgeFade = mix(1.0, edge, uVignetteEdge);
        }

        float finalLuma = dot(col, vec3(0.299, 0.587, 0.114));
        float alpha = uOpacity * edgeFade;

        if (uBlendMode == 1) {
          float keyMask = smoothstep(uLumaKey, min(0.98, uLumaKey + 0.24), max(rawLuma, finalLuma * 0.85));
          alpha *= keyMask;
        } else if (uBlendMode == 2) {
          alpha *= smoothstep(0.02, 0.48, max(rawLuma, finalLuma));
        } else if (uBlendMode == 3) {
          col *= alpha;
        }

        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const planeMesh = new THREE.Mesh(planeGeo, planeMat);
  planeMesh.frustumCulled = false;
  group.add(planeMesh);
  scene.add(group);

  // Runtime state for dual-texture morphing, gallery cycling, Demo Showcase & smooth mode transitions
  let wasEnabled = false;
  let wasShowcase = false;
  let activeImageId = BUILTIN_FRACTAL_IMAGES[0].id;
  let nextImageId = activeImageId;
  let morphProgress = 0;
  let isMorphing = false;
  let cycleTimer = 0;
  let beatSwitchCooldown = 0;
  let lastTriggerPulse = 0;
  let activeBlendMode: ImageWarpBlendMode = 'lumaKey';

  // Showcase & mode transition state
  let showcaseElapsed = 0;
  let showcaseStepIndex = -1; // -1 = initial clean image reveal
  let showcaseStepTimer = 0;
  let currentModeA: ImageWarpMode = 'kaleidoscope';
  let currentModeB: ImageWarpMode = 'kaleidoscope';
  let modeBlend = 0;
  let isModeTransitioning = false;
  let smoothCleanFactor = 0;
  let smoothFlagWeight = 0;
  let smoothReliefWeight = 0;
  let smoothTiltWeight = 0;

  let colorPhase = 0;
  let zoomPhase = 0;
  let spinPhase = 0;
  let ripplePhase = 0;
  let smoothBass = 0;
  let smoothMids = 0;
  let smoothHighs = 0;

  const getGalleryIds = (customImages: CustomFractalImage[]): string[] => {
    if (customImages.length > 0) {
      return customImages.map((img) => img.id);
    }
    return BUILTIN_FRACTAL_IMAGES.map((b) => b.id);
  };

  const startMorphTo = (targetId: string, instant: boolean): void => {
    if (targetId === activeImageId && !isMorphing) return;
    if (isMorphing && targetId === nextImageId) return;
    if (instant) {
      activeImageId = targetId;
      nextImageId = targetId;
      morphProgress = 0;
      isMorphing = false;
    } else {
      if (isMorphing && morphProgress > 0.5) {
        activeImageId = nextImageId;
      }
      nextImageId = targetId;
      morphProgress = 0;
      isMorphing = true;
    }
  };

  const transitionToMode = (targetMode: ImageWarpMode, instant: boolean): void => {
    const activeTarget = isModeTransitioning ? currentModeB : currentModeA;
    if (targetMode === activeTarget) return;
    if (instant) {
      currentModeA = targetMode;
      currentModeB = targetMode;
      modeBlend = 0;
      isModeTransitioning = false;
    } else {
      if (isModeTransitioning && modeBlend > 0.5) {
        currentModeA = currentModeB;
      }
      currentModeB = targetMode;
      modeBlend = 0;
      isModeTransitioning = true;
    }
  };

  const update = ({
    camera,
    delta,
    elapsed,
    metrics,
    palette,
    reducedMotion,
    customImages = [],
    viewportWidth = 1280,
    viewportHeight = 720,
    params,
  }: ImageWarpUpdateContext): void => {
    const intensity = params.intensity ?? 1.0;
    if (!params.enabled || intensity <= 0.005) {
      group.visible = false;
      wasEnabled = false;
      return;
    }

    syncCustomTextures(customImages);

    const safeDelta = Math.min(0.08, Math.max(0.001, delta));
    const motionMult = reducedMotion ? 0.35 : 1.0;
    const reactivity = Math.max(0, Math.min(2.5, params.reactivity ?? 1.0));
    const triggerPulse = Math.max(0, Math.min(1.5, params.triggerPulse ?? 0));

    const damp = 1 - Math.exp(-10 * safeDelta);
    smoothBass += (metrics.bassEnergy * reactivity - smoothBass) * damp;
    smoothMids += (metrics.midEnergy * reactivity - smoothMids) * damp;
    smoothHighs += (metrics.highEnergy * reactivity - smoothHighs) * damp;

    // Gallery selection, auto-cycling & beat-triggered crossfade
    const galleryIds = getGalleryIds(customImages);
    const autoCycle = Boolean(params.autoCycle);
    const beatSwitch = Boolean(params.beatSwitch);
    const cycleSeconds = Math.max(2.5, params.cycleSeconds ?? 12);
    const blendSeconds = Math.max(0.15, params.blendSeconds ?? 1.8);

    const pulseJustFired = triggerPulse > 0.65 && lastTriggerPulse <= 0.65;
    lastTriggerPulse = triggerPulse;
    beatSwitchCooldown = Math.max(0, beatSwitchCooldown - safeDelta);

    const strongBeatHit =
      beatSwitch &&
      beatSwitchCooldown <= 0 &&
      (pulseJustFired ||
        (metrics.bassEnergy > Math.max(0.55, metrics.rollingBassAvg * 1.38) &&
          metrics.bassEnergy > 0.45));

    if (!autoCycle && !beatSwitch) {
      const requestedId = params.imageId || galleryIds[0];
      if (requestedId && requestedId !== (isMorphing ? nextImageId : activeImageId)) {
        startMorphTo(requestedId, false);
      }
      cycleTimer = 0;
    } else {
      if (!galleryIds.includes(activeImageId) && !isMorphing) {
        startMorphTo(galleryIds[0], true);
      }
      if (autoCycle) {
        cycleTimer += safeDelta;
      }
      const shouldAdvance =
        (autoCycle && cycleTimer >= cycleSeconds) || strongBeatHit || (autoCycle && pulseJustFired);

      if (shouldAdvance && galleryIds.length > 1) {
        cycleTimer = 0;
        beatSwitchCooldown = Math.max(1.2, blendSeconds * 0.85);
        const refId = isMorphing ? nextImageId : activeImageId;
        const currIdx = galleryIds.indexOf(refId);
        const nextIdx = currIdx >= 0 ? (currIdx + 1) % galleryIds.length : 0;
        startMorphTo(galleryIds[nextIdx], false);
      }
    }

    if (isMorphing) {
      morphProgress += safeDelta / blendSeconds;
      if (morphProgress >= 1.0) {
        activeImageId = nextImageId;
        morphProgress = 0;
        isMorphing = false;
      }
    }

    // Amiga Demo Showcase ("Reveal Clean Image -> Cycle FX") Sequencer
    const showcaseEnabled = Boolean(params.showcase);
    const showcaseHold = Math.max(0, Math.min(10, params.showcaseHold ?? 3.0));
    const showcaseStepSeconds = Math.max(1.5, Math.min(20, params.showcaseStepSeconds ?? 5.0));
    const showcaseModes =
      params.showcaseModes && params.showcaseModes.length > 0
        ? params.showcaseModes
        : DEFAULT_IMAGE_WARP_SHOWCASE_MODES;

    if ((!wasEnabled || !wasShowcase) && showcaseEnabled) {
      // Fresh start of the Amiga Demo Showcase: reveal clean original image first!
      showcaseElapsed = 0;
      showcaseStepIndex = -1;
      showcaseStepTimer = 0;
      currentModeA = showcaseModes[0] ?? 'rotozoom';
      currentModeB = currentModeA;
      modeBlend = 0;
      isModeTransitioning = false;
      smoothCleanFactor = showcaseHold > 0.05 ? 1.0 : 0.0;
    }
    wasEnabled = true;
    wasShowcase = showcaseEnabled;

    let targetCleanFactor = 0.0;
    if (showcaseEnabled) {
      showcaseElapsed += safeDelta;
      if (showcaseElapsed < showcaseHold) {
        // Hold clean unaltered original image
        targetCleanFactor = 1.0;
        const firstMode = showcaseModes[0] ?? 'rotozoom';
        if (currentModeA !== firstMode) {
          transitionToMode(firstMode, true);
        }
      } else {
        targetCleanFactor = 0.0;
        if (showcaseStepIndex < 0) {
          showcaseStepIndex = 0;
          showcaseStepTimer = 0;
          transitionToMode(showcaseModes[0] ?? 'rotozoom', true);
        } else {
          showcaseStepTimer += safeDelta;
          if (
            showcaseModes.length > 1 &&
            (showcaseStepTimer >= showcaseStepSeconds || pulseJustFired)
          ) {
            showcaseStepTimer = 0;
            showcaseStepIndex = (showcaseStepIndex + 1) % showcaseModes.length;
            transitionToMode(showcaseModes[showcaseStepIndex], false);
          }
        }
      }
    } else {
      const requestedMode: ImageWarpMode = params.mode ?? 'kaleidoscope';
      transitionToMode(requestedMode, false);
    }

    if (isModeTransitioning) {
      const modeBlendDuration = 1.15;
      modeBlend += safeDelta / modeBlendDuration;
      if (modeBlend >= 1.0) {
        currentModeA = currentModeB;
        modeBlend = 0;
        isModeTransitioning = false;
      }
    }

    // Smoothly ease clean reveal factor & 3D mesh weights so transitions never pop
    const cleanDamp = 1 - Math.exp(-3.4 * safeDelta);
    smoothCleanFactor += (targetCleanFactor - smoothCleanFactor) * cleanDamp;

    const effModeA = currentModeA;
    const effModeB = isModeTransitioning ? currentModeB : currentModeA;
    const effT = isModeTransitioning ? modeBlend : 0.0;

    const targetFlagWeight = THREE.MathUtils.lerp(
      effModeA === 'flagWave' ? 1.0 : 0.0,
      effModeB === 'flagWave' ? 1.0 : 0.0,
      effT,
    );
    const targetReliefModeWeight = THREE.MathUtils.lerp(
      is3dReliefMode(effModeA) ? 1.0 : 0.0,
      is3dReliefMode(effModeB) ? 1.0 : 0.0,
      effT,
    );
    const targetTiltWeight = THREE.MathUtils.lerp(
      is3dTiltedMode(effModeA) ? 1.0 : 0.0,
      is3dTiltedMode(effModeB) ? 1.0 : 0.0,
      effT,
    );

    const meshDamp = 1 - Math.exp(-5.0 * safeDelta);
    smoothFlagWeight += (targetFlagWeight - smoothFlagWeight) * meshDamp;
    smoothReliefWeight += (targetReliefModeWeight - smoothReliefWeight) * meshDamp;
    smoothTiltWeight += (targetTiltWeight - smoothTiltWeight) * meshDamp;

    const texA = resolveTextureById(activeImageId, customImages);
    const texB = isMorphing ? resolveTextureById(nextImageId, customImages) : texA;

    // Advance continuous shader phases
    const colorCycleSpeed = params.colorCycleSpeed ?? 0.55;
    const zoomSpeed = params.zoomSpeed ?? 0.45;
    const spinSpeed = params.spinSpeed ?? 0.25;

    colorPhase =
      (colorPhase + safeDelta * colorCycleSpeed * (0.35 + smoothMids * 0.45) * motionMult) % 1000;
    zoomPhase += safeDelta * zoomSpeed * (0.85 + smoothBass * 0.55) * motionMult;
    spinPhase += safeDelta * spinSpeed * (0.7 + smoothMids * 0.35) * motionMult;
    ripplePhase += safeDelta * (1.2 + smoothBass * 2.2 + triggerPulse * 2.0) * motionMult;

    // Position the camera-aligned plane (with smooth 3D tilt during Relief / Hybrid / 3D Wave Flag)
    group.visible = true;
    const distMult = Math.max(0.35, Math.min(2.2, params.distance ?? 1.0));
    const wallScale = Math.max(0.25, Math.min(1.5, params.scale ?? 1.0));
    const dist = isPreview ? 11.5 : 88 * distMult;

    camera.getWorldDirection(_camFwd);
    _basePos.copy(camera.position).addScaledVector(_camFwd, dist);
    group.position.copy(_basePos);
    group.quaternion.copy(camera.quaternion);

    const fxAmt = 1.0 - smoothCleanFactor;
    const userRelief = params.reliefHeight;
    const baseReliefWhenMode = userRelief !== undefined ? userRelief : 0.95;
    const baseReliefWhenOther = userRelief !== undefined ? userRelief * 0.35 : 0.0;
    const reliefHeight = Math.max(
      0,
      Math.min(
        2.5,
        THREE.MathUtils.lerp(baseReliefWhenOther, baseReliefWhenMode, smoothReliefWeight),
      ),
    );

    const effectiveTilt = smoothTiltWeight * fxAmt;
    if (effectiveTilt > 0.005) {
      const tiltAmt = Math.max(-1, Math.min(1, params.reliefTilt ?? 0.35));
      const pitch =
        (tiltAmt * 0.52 + Math.sin(elapsed * 0.45 * motionMult) * 0.08 * Math.abs(tiltAmt)) *
        effectiveTilt;
      const yaw =
        Math.cos(elapsed * 0.35 * motionMult) * 0.22 * Math.max(0.25, Math.abs(tiltAmt)) *
        effectiveTilt;
      _tiltEuler.set(-pitch, yaw, 0, 'YXZ');
      _tiltQuat.setFromEuler(_tiltEuler);
      group.quaternion.multiply(_tiltQuat);
    }

    const perspCam = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(perspCam.fov || 70);
    const camAspect = perspCam.aspect || viewportWidth / Math.max(1, viewportHeight);
    const frustumH = 2 * Math.tan(fovRad * 0.5) * dist;
    const frustumW = frustumH * camAspect;
    const reliefDepthScale = Math.max(frustumW, frustumH) * 0.45;

    planeMesh.scale.set(frustumW * wallScale, frustumH * wallScale, reliefDepthScale);

    // Update Three.js material blending
    const nextBlendMode: ImageWarpBlendMode = params.blendMode ?? 'lumaKey';
    if (nextBlendMode !== activeBlendMode) {
      activeBlendMode = nextBlendMode;
      planeMat.blending =
        nextBlendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
      planeMat.needsUpdate = true;
    }

    // Update shader uniforms
    _primaryColor.setHex(palette.tunnelHex);
    _accentColor.setHex(palette.accentHex);

    const u = planeMat.uniforms;
    u.uTexA.value = texA.texture;
    u.uTexB.value = texB.texture;
    u.uMorph.value = isMorphing ? morphProgress : 0.0;
    u.uAspect.value = camAspect;
    u.uImgAspect.value = THREE.MathUtils.lerp(
      texA.aspect,
      texB.aspect,
      isMorphing ? morphProgress : 0.0,
    );
    u.uModeA.value = modeToInt(effModeA);
    u.uModeB.value = modeToInt(effModeB);
    u.uModeBlend.value = effT;
    u.uShowcaseClean.value = smoothCleanFactor;
    u.uFlagWeight.value = smoothFlagWeight;
    u.uColorMode.value = colorModeToInt(params.colorMode ?? 'hueCycle');
    u.uBlendMode.value = blendModeToInt(nextBlendMode);
    u.uTime.value = elapsed * motionMult;
    u.uColorPhase.value = colorPhase;
    u.uZoomPhase.value = zoomPhase;
    u.uSpinPhase.value = spinPhase;
    u.uRipplePhase.value = ripplePhase;
    u.uKaleidoSegs.value = Math.max(2, Math.min(16, params.kaleidoSegments ?? 6));
    u.uWarpAmt.value = Math.max(0, Math.min(2.0, params.warpAmount ?? 0.55));
    u.uBeatRipple.value = Math.max(0, Math.min(2.0, params.beatRipple ?? 0.85));
    u.uRgbSplit.value = Math.max(0, Math.min(2.0, params.rgbSplit ?? 0.45));
    u.uReliefHeight.value = reliefHeight;
    u.uWireframe.value = Math.max(0, Math.min(1.0, params.wireframe ?? 0.0));
    u.uLumaKey.value = Math.max(0, Math.min(0.85, params.lumaKey ?? 0.14));
    u.uOpacity.value = Math.min(1.0, intensity);
    u.uBass.value = smoothBass;
    u.uMids.value = smoothMids;
    u.uHighs.value = smoothHighs;
    u.uTriggerPulse.value = triggerPulse;
    u.uVignetteEdge.value = wallScale < 0.99 || effectiveTilt > 0.05 ? 1.0 : 0.0;
    u.uPrimaryColor.value.copy(_primaryColor);
    u.uAccentColor.value.copy(_accentColor);

    planeMat.depthTest = params.depthTest ?? true;
    planeMesh.renderOrder = params.renderOrder ?? 29;
  };

  const dispose = (): void => {
    for (const rec of builtinTextures.values()) {
      rec.texture.dispose();
    }
    builtinTextures.clear();
    for (const rec of customTextures.values()) {
      rec.texture.dispose();
    }
    customTextures.clear();
    scene.remove(group);
    planeGeo.dispose();
    planeMat.dispose();
  };

  return {
    group,
    update,
    getActiveImageId: () => activeImageId,
    dispose,
  };
}
