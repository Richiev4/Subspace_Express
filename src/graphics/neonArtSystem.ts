import * as THREE from 'three';
import {
  NEON_ART_STYLE_OPTIONS,
  type AudioMetrics,
  type GpuProfile,
  type NeonArtBlendMode,
  type NeonArtPalette,
  type NeonArtStyle,
  type PaletteConfig,
} from '../types/visualizer';

const _camFwd = new THREE.Vector3();
const _basePos = new THREE.Vector3();
const _primaryColor = new THREE.Color();
const _accentColor = new THREE.Color();

export interface NeonArtParams {
  enabled: boolean;
  style?: NeonArtStyle;
  palette?: NeonArtPalette;
  speed?: number;
  complexity?: number;
  hdrGlow?: number;
  colorShift?: number;
  contrast?: number;
  blendMode?: NeonArtBlendMode;
  scale?: number;
  distance?: number;
  autoCycle?: boolean;
  cycleSeconds?: number;
  blendSeconds?: number;
  primaryColor?: string;
  accentColor?: string;
  intensity?: number;
  reactivity?: number;
  triggerPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface NeonArtUpdateContext {
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  palette: PaletteConfig;
  reducedMotion: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  params: NeonArtParams;
}

export interface NeonArtSystem {
  group: THREE.Group;
  update: (ctx: NeonArtUpdateContext) => void;
  dispose: () => void;
}

const STYLE_INDEX_MAP: Record<NeonArtStyle, number> = {
  fluidSilk: 0,
  lightRibbons: 1,
  neonMandala: 2,
  liquidMirror: 3,
  bioTendrils: 4,
  neonPrism: 5,
  paintBurst: 6,
  neonGridWave: 7,
};

const PALETTE_INDEX_MAP: Record<NeonArtPalette, number> = {
  dolbyPrism: 0,
  cyberPink: 1,
  acidEmerald: 2,
  solarGold: 3,
  ultraViolet: 4,
  theme: 5,
};

const BLEND_INDEX_MAP: Record<NeonArtBlendMode, number> = {
  opaque: 0,
  screen: 1,
  additive: 2,
};

const NEON_ART_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEON_ART_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uFlowPhase;
  uniform float uColorPhase;
  uniform float uAspect;
  uniform int uStyleA;
  uniform int uStyleB;
  uniform float uStyleBlend;
  uniform int uPaletteMode;
  uniform int uBlendMode;
  uniform float uComplexity;
  uniform float uHdrGlow;
  uniform float uContrast;
  uniform float uOpacity;
  uniform float uBass;
  uniform float uMids;
  uniform float uHighs;
  uniform float uTriggerPulse;
  uniform float uQuality;
  uniform float uVignetteEdge;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;

  varying vec2 vUv;

  const float PI = 3.14159265359;
  const float TAU = 6.28318530718;

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * vnoise(p);
      p = m * p * 2.02 + vec2(13.1, 7.7);
      amp *= 0.5;
    }
    return v;
  }

  // Wide-gamut HDR Dolby Vision neon palette lookup
  vec3 neonPalette(float t) {
    float p = t + uColorPhase;
    if (uPaletteMode == 0) {
      // Dolby Prism: electric cyan -> hot magenta -> ultraviolet -> incandescent gold
      vec3 a = vec3(0.52, 0.48, 0.56);
      vec3 b = vec3(0.48, 0.46, 0.44);
      vec3 c = vec3(1.0, 1.0, 1.0);
      vec3 d = vec3(0.02, 0.34, 0.68);
      vec3 col = a + b * cos(TAU * (c * p + d));
      return pow(max(col, 0.0), vec3(0.88)) * 1.15;
    } else if (uPaletteMode == 1) {
      // Cyber Pink: hot magenta -> electric blue -> laser violet
      vec3 c1 = vec3(1.0, 0.06, 0.58);
      vec3 c2 = vec3(0.04, 0.85, 1.0);
      vec3 c3 = vec3(0.62, 0.12, 1.0);
      float s = fract(p);
      if (s < 0.333) return mix(c1, c2, s * 3.0);
      if (s < 0.666) return mix(c2, c3, (s - 0.333) * 3.0);
      return mix(c3, c1, (s - 0.666) * 3.0);
    } else if (uPaletteMode == 2) {
      // Acid Emerald: neon lime -> electric cyan -> deep cobalt
      vec3 c1 = vec3(0.18, 1.0, 0.48);
      vec3 c2 = vec3(0.0, 0.92, 1.0);
      vec3 c3 = vec3(0.25, 0.32, 1.0);
      float s = fract(p);
      if (s < 0.333) return mix(c1, c2, s * 3.0);
      if (s < 0.666) return mix(c2, c3, (s - 0.333) * 3.0);
      return mix(c3, c1, (s - 0.666) * 3.0);
    } else if (uPaletteMode == 3) {
      // Solar Gold: molten amber -> neon coral -> crimson flare
      vec3 c1 = vec3(1.0, 0.78, 0.12);
      vec3 c2 = vec3(1.0, 0.22, 0.42);
      vec3 c3 = vec3(1.0, 0.48, 0.05);
      float s = fract(p);
      if (s < 0.5) return mix(c1, c2, s * 2.0);
      return mix(c2, c3, (s - 0.5) * 2.0);
    } else if (uPaletteMode == 4) {
      // Ultra Violet: electric violet -> hot orchid -> ice cyan
      vec3 c1 = vec3(0.55, 0.08, 1.0);
      vec3 c2 = vec3(1.0, 0.14, 0.86);
      vec3 c3 = vec3(0.32, 0.72, 1.0);
      float s = fract(p);
      if (s < 0.333) return mix(c1, c2, s * 3.0);
      if (s < 0.666) return mix(c2, c3, (s - 0.333) * 3.0);
      return mix(c3, c1, (s - 0.666) * 3.0);
    }
    // Theme Match: blend active primary + accent + luminous bridge
    vec3 midCol = normalize(uPrimaryColor + uAccentColor + vec3(0.15)) * 1.15;
    float s = 0.5 + 0.5 * sin(TAU * p);
    float s2 = 0.5 + 0.5 * cos(TAU * p * 0.5 + 1.1);
    return mix(mix(uPrimaryColor, uAccentColor, s), midCol, s2 * 0.35);
  }

  // Signed distance to line segment
  float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);
    return length(pa - ba * h);
  }

  // Signed distance to regular N-gon outline
  float sdRegularPolygon(vec2 p, float r, float n) {
    float a = atan(p.y, p.x) + PI / n;
    float seg = TAU / n;
    float d = cos(floor(0.5 + a / seg) * seg - a) * length(p);
    return d - r;
  }

  // =========================================================================
  // STYLE 0: NEON FLUID SILK (Bioluminescent domain-warped ribbons on OLED black)
  // =========================================================================
  vec3 renderFluidSilk(vec2 p) {
    float t = uFlowPhase * 0.65;
    float energy = uBass * 0.75 + uTriggerPulse * 0.55;
    vec2 q = p * (1.25 + 0.35 * uComplexity);

    // Dual domain warp for silky liquid flow
    vec2 warp1 = vec2(
      fbm(q + vec2(t * 0.55, -t * 0.32)),
      fbm(q + vec2(-t * 0.42 + 4.3, t * 0.51 + 1.7))
    );
    vec2 warp2 = vec2(
      fbm(q + warp1 * (1.8 + energy * 0.55) + vec2(t * 0.35, 2.4)),
      fbm(q + warp1 * (1.8 + energy * 0.55) + vec2(-2.9, -t * 0.4))
    );

    vec3 col = vec3(0.0);
    int layers = uQuality > 0.75 ? 6 : 4;
    for (int i = 0; i < 6; i++) {
      if (i >= layers) break;
      float fi = float(i);
      float freq = 1.6 + fi * 0.55 * uComplexity;
      float wave = sin(
        (q.x * 1.4 + warp2.x * 2.8) * freq +
        cos((q.y * 1.5 + warp2.y * 2.6) * freq - t * (0.9 + fi * 0.18)) +
        t * 0.7 + fi * 1.15
      );
      // Razor-sharp incandescent neon silk ridge
      float ridge = abs(wave);
      float core = 0.018 / (ridge * ridge + 0.012);
      float halo = exp(-ridge * (2.8 - min(1.0, energy * 0.6))) * 0.65;

      vec3 palCol = neonPalette(fi * 0.17 + warp2.x * 0.65 + length(p) * 0.14);
      col += palCol * (halo * 0.55 + core * 0.18 * uHdrGlow);
      // Hot white-core highlight along silk peak
      col += vec3(1.0, 0.96, 1.0) * pow(max(0.0, 1.0 - ridge * 4.2), 5.0) * (0.35 + energy * 0.45) * uHdrGlow;
    }

    // Subtle floating neon ember bokeh
    vec2 gridUv = p * 5.0 + vec2(t * 0.25, -t * 0.45);
    vec2 gid = floor(gridUv);
    vec2 gf = fract(gridUv) - 0.5;
    float rnd = hash12(gid);
    if (rnd > 0.72) {
      vec2 offset = vec2(sin(t * 1.5 + rnd * 20.0), cos(t * 1.3 + rnd * 31.0)) * 0.28;
      float d = length(gf - offset);
      float spark = (0.0045 / (d * d + 0.0018)) * (0.4 + 0.6 * sin(t * 3.0 + rnd * 50.0));
      col += neonPalette(rnd * 2.3) * spark * (0.5 + uHighs * 0.9);
    }

    return col * (0.72 + energy * 0.35);
  }

  // =========================================================================
  // STYLE 1: 3D NEON LIGHT RIBBONS (Calligraphic glowing light trails)
  // =========================================================================
  vec3 renderLightRibbons(vec2 p) {
    float t = uFlowPhase * 0.9;
    float energy = uBass * 0.8 + uTriggerPulse * 0.6;
    vec3 col = vec3(0.0);

    int ribbonCount = uQuality > 0.75 ? 5 : 3;
    int segs = uQuality > 0.75 ? 18 : 12;

    for (int r = 0; r < 5; r++) {
      if (r >= ribbonCount) break;
      float fr = float(r);
      float phaseOffset = fr * 1.2566;
      float freqX = 1.15 + fr * 0.28 * uComplexity;
      float freqY = 1.65 + fr * 0.22;
      float ampX = 0.75 + 0.35 * sin(t * 0.4 + fr);
      float ampY = 0.58 + 0.22 * cos(t * 0.33 + fr * 1.7);

      vec2 prevPt = vec2(0.0);
      float minDist = 10.0;
      float bestU = 0.0;

      for (int s = 0; s < 18; s++) {
        if (s >= segs) break;
        float u = float(s) / float(segs - 1);
        float ts = t - u * 1.65;
        vec2 pt = vec2(
          sin(ts * freqX + phaseOffset) * ampX + 0.28 * cos(ts * 2.3 - fr),
          cos(ts * freqY + phaseOffset * 1.3) * ampY + 0.22 * sin(ts * 1.9 + fr * 2.1)
        );
        // Perspective breath
        float depth = 1.0 + 0.32 * sin(ts * 0.85 + fr * 1.9);
        pt *= depth * (0.85 + energy * 0.16);

        if (s > 0) {
          float d = sdSegment(p, prevPt, pt);
          if (d < minDist) {
            minDist = d;
            bestU = u;
          }
        }
        prevPt = pt;
      }

      float taper = smoothstep(1.0, 0.04, bestU);
      float pulse = 0.65 + 0.55 * sin(bestU * 14.0 - t * 6.0 + fr * 2.0);
      float width = mix(0.0055, 0.015, taper) * (1.0 + energy * 0.45);
      float tubeGlow = (width / (minDist + width * 0.42)) * taper;
      float tightCore = exp(-minDist * (72.0 - energy * 22.0)) * taper;
      float wideHalo = exp(-minDist * 7.5) * taper * 0.55;

      vec3 rCol = neonPalette(fr * 0.22 + bestU * 0.55);
      col += rCol * (tubeGlow * 0.52 * pulse + wideHalo * 0.65) * uHdrGlow;
      col += vec3(1.0, 0.97, 1.0) * tightCore * (0.85 + energy * 0.6) * uHdrGlow;
    }

    // Orbiting spark heads at ribbon tips
    for (int r = 0; r < 5; r++) {
      if (r >= ribbonCount) break;
      float fr = float(r);
      float phaseOffset = fr * 1.2566;
      float freqX = 1.15 + fr * 0.28 * uComplexity;
      float freqY = 1.65 + fr * 0.22;
      float ampX = 0.75 + 0.35 * sin(t * 0.4 + fr);
      float ampY = 0.58 + 0.22 * cos(t * 0.33 + fr * 1.7);
      vec2 head = vec2(
        sin(t * freqX + phaseOffset) * ampX + 0.28 * cos(t * 2.3 - fr),
        cos(t * freqY + phaseOffset * 1.3) * ampY + 0.22 * sin(t * 1.9 + fr * 2.1)
      );
      head *= (1.0 + 0.32 * sin(t * 0.85 + fr * 1.9)) * (0.85 + energy * 0.16);
      float hd = length(p - head);
      float flare = 0.012 / (hd * hd + 0.0022);
      col += mix(neonPalette(fr * 0.22), vec3(1.0), 0.65) * flare * 0.28 * uHdrGlow;
    }

    return col;
  }

  // =========================================================================
  // STYLE 2: SACRED NEON MANDALA (Kaleidoscopic luminous light sculpture)
  // =========================================================================
  vec3 renderNeonMandala(vec2 p) {
    float t = uFlowPhase * 0.55;
    float energy = uBass * 0.75 + uTriggerPulse * 0.55;
    float segCount = floor(6.0 + uComplexity * 4.0);
    float r = length(p);
    float angle = atan(p.y, p.x);

    // Mirror-fold kaleidoscopic sector
    float sector = TAU / segCount;
    float a = mod(angle + t * 0.32, sector);
    a = abs(a - sector * 0.5);
    vec2 kp = vec2(cos(a), sin(a)) * r;

    vec3 col = vec3(0.0);
    int rings = uQuality > 0.75 ? 5 : 4;
    for (int i = 0; i < 5; i++) {
      if (i >= rings) break;
      float fi = float(i);
      float scale = 1.0 + fi * 0.42;
      vec2 sp = kp * scale;
      sp = rot2(sin(t * 0.5 + fi) * 0.45) * sp;

      // Petal wave + concentric luminous rings
      float petal = abs(sin(sp.x * 6.5 - t * 1.4 + fi) * cos(sp.y * 6.5 + t * 1.1));
      float dRing = abs(length(sp) - (0.36 + 0.16 * sin(t * 1.2 + fi * 1.7) + energy * 0.08));
      float dLine = abs(sp.y - 0.18 * sin(sp.x * 7.0 - t * 2.2 + fi));

      float glowRing = 0.0095 / (dRing + 0.007);
      float glowLine = 0.007 / (dLine + 0.008) * smoothstep(1.2, 0.15, r);
      float glowPetal = 0.011 / (abs(petal - 0.35) + 0.015) * smoothstep(1.35, 0.08, r);

      vec3 ringCol = neonPalette(fi * 0.19 + r * 0.45 - t * 0.18);
      col += ringCol * (glowRing * 0.42 + glowLine * 0.34 + glowPetal * 0.22) * uHdrGlow;
      // White-hot gas tube core
      col += vec3(1.0, 0.96, 1.0) * (exp(-dRing * 65.0) + exp(-dLine * 75.0) * 0.5) * 0.38 * uHdrGlow;
    }

    // Luminous center star core
    float coreStar = 0.025 / (r * r + 0.015);
    float rays = pow(max(0.0, cos(a * segCount)), 8.0) * exp(-r * 2.8);
    col += mix(neonPalette(t * 0.25), vec3(1.0), 0.55) * (coreStar * 0.22 + rays * (0.8 + energy));

    // Radial pulse ring on beat
    float pulseR = fract(t * 0.42 + uBass * 0.15) * 1.45;
    float pulseRing = exp(-abs(r - pulseR) * 28.0) * (1.0 - pulseR * 0.65) * (0.4 + energy * 0.9);
    col += neonPalette(0.65 + pulseR * 0.3) * pulseRing * uHdrGlow;

    return col * 0.72;
  }

  // =========================================================================
  // STYLE 3: WET NEON LIQUID MIRROR (HDR neon portals reflected in dark water)
  // =========================================================================
  vec3 renderLiquidMirror(vec2 p) {
    float t = uFlowPhase * 0.75;
    float energy = uBass * 0.8 + uTriggerPulse * 0.55;
    float horizon = -0.06;
    bool isWater = p.y < horizon;

    vec2 sp = p;
    float waterMask = 0.0;
    float rippleSpec = 0.0;

    if (isWater) {
      float depth = max(0.012, horizon - p.y);
      waterMask = 1.0;
      // Perspective water ripple distortion
      float zDist = 0.28 / depth;
      float r1 = sin(p.x * 16.0 + zDist * 2.6 - t * 3.8);
      float r2 = sin(p.x * 29.0 - zDist * 4.1 + t * 2.9);
      float r3 = cos(zDist * 6.5 - t * 5.2 + sin(p.x * 8.0));
      float ripple = (r1 * 0.45 + r2 * 0.3 + r3 * 0.25) * (0.018 + 0.045 * depth) * (0.85 + energy * 0.45);
      // Mirror Y across horizon with perspective stretch
      sp.y = horizon + depth * 1.12 + ripple * 0.65;
      sp.x += ripple * 1.65;
      rippleSpec = pow(max(0.0, 0.5 + 0.5 * (r1 * 0.6 + r3 * 0.4)), 4.0) * smoothstep(1.0, 0.02, depth);
    }

    vec3 scene = vec3(0.0);

    // Floating concentric HDR neon arches / rings above the liquid mirror
    int ringCount = uQuality > 0.75 ? 4 : 3;
    for (int i = 0; i < 4; i++) {
      if (i >= ringCount) break;
      float fi = float(i);
      vec2 center = vec2(
        sin(t * 0.45 + fi * 1.9) * 0.22 * fi,
        0.34 + 0.06 * sin(t * 0.9 + fi * 1.4)
      );
      float rad = (0.22 + fi * 0.14) * (1.0 + energy * 0.08);
      vec2 dp = sp - center;
      // Slight 3D oval perspective
      dp.x *= 0.88 + 0.12 * cos(t * 0.6 + fi);
      float d = abs(length(dp) - rad);
      float tube = 0.0085 / (d + 0.0055);
      float core = exp(-d * 85.0);
      vec3 rCol = neonPalette(fi * 0.24 + 0.08);
      scene += rCol * tube * 0.48 * uHdrGlow;
      scene += vec3(1.0, 0.96, 1.0) * core * 0.55 * uHdrGlow;
    }

    // Vertical cyberpunk neon light pillars flanking the horizon
    int pillars = uQuality > 0.75 ? 6 : 4;
    for (int i = 0; i < 6; i++) {
      if (i >= pillars) break;
      float fi = float(i);
      float side = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;
      float slot = floor(fi * 0.5) + 1.0;
      float px = side * (0.48 + slot * 0.28 + 0.04 * sin(t * 0.7 + fi));
      float h = 0.38 + 0.28 * fract(sin(fi * 17.3) * 43758.5) + energy * 0.22;
      float dSeg = sdSegment(sp, vec2(px, horizon + 0.01), vec2(px, horizon + h));
      float pGlow = 0.0065 / (dSeg + 0.005);
      float pCore = exp(-dSeg * 95.0);
      vec3 pCol = neonPalette(0.45 + fi * 0.16);
      scene += pCol * pGlow * 0.36 * uHdrGlow;
      scene += vec3(1.0) * pCore * 0.42 * uHdrGlow;
    }

    // Horizon glowing seam
    float horizonLine = exp(-abs(p.y - horizon) * 65.0);
    scene += mix(neonPalette(0.15), vec3(1.0), 0.35) * horizonLine * (0.55 + energy * 0.45) * uHdrGlow;

    if (isWater) {
      float depth = max(0.0, horizon - p.y);
      // Obsidian Fresnel water reflection + glowing specular streaks
      float fresnel = mix(0.92, 0.38, smoothstep(0.0, 0.85, depth));
      scene *= fresnel;
      scene += scene * rippleSpec * 0.65;
      // Beat-triggered raindrop caustic rings on the dark water
      for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float age = fract(t * 0.52 + fk * 0.333);
        vec2 dropPos = vec2(sin(fk * 12.7 + floor(t * 0.52 + fk * 0.333) * 4.1) * 0.85, horizon - 0.18 - fk * 0.22);
        vec2 dp = (p - dropPos) * vec2(1.0, 3.2);
        float ringD = abs(length(dp) - age * 0.48);
        float ringGlow = exp(-ringD * 42.0) * (1.0 - age) * (0.35 + energy * 0.85);
        scene += neonPalette(fk * 0.3 + 0.2) * ringGlow * 0.55;
      }
    }

    return scene;
  }

  // =========================================================================
  // STYLE 4: BIOLUMINESCENT FILAMENTS (Fiber-optic neon jellyfish tendrils)
  // =========================================================================
  vec3 renderBioTendrils(vec2 p) {
    float t = uFlowPhase * 0.72;
    float energy = uBass * 0.78 + uTriggerPulse * 0.55;
    vec3 col = vec3(0.0);

    int strands = uQuality > 0.75 ? 11 : 7;
    for (int i = 0; i < 11; i++) {
      if (i >= strands) break;
      float fi = float(i);
      float norm = (fi / float(strands - 1)) * 2.0 - 1.0;

      // Graceful undulating vertical-to-radial neon filaments
      float baseX = norm * 1.15;
      float sway =
        sin(p.y * (2.6 + uComplexity * 1.1) - t * (1.35 + 0.18 * mod(fi, 3.0)) + fi * 1.3) * 0.18 +
        cos(p.y * 4.8 + t * 0.9 + fi * 2.7) * 0.065;
      float xPos = baseX + sway * (1.0 + energy * 0.35);

      float dx = abs(p.x - xPos);
      // Bioluminescent energy pulse traveling upward along filament
      float travel = 0.5 + 0.5 * sin(p.y * 4.5 - t * 3.4 + fi * 1.9);
      float pulseNode = pow(travel, 4.0);

      float filament = 0.0042 / (dx + 0.0038);
      float core = exp(-dx * 110.0);
      float aura = exp(-dx * 11.0) * 0.25;

      vec3 sCol = neonPalette(fi * 0.11 + p.y * 0.28);
      col += sCol * (filament * (0.35 + pulseNode * 0.85) + aura * (0.4 + travel * 0.5)) * uHdrGlow;
      col += vec3(1.0, 0.96, 1.0) * core * (0.35 + pulseNode * 0.95 + energy * 0.35) * uHdrGlow;

      // Glowing bioluminescent bead / spore traveling on the filament
      float beadY = mod(t * (0.42 + 0.09 * mod(fi, 4.0)) + fi * 0.73, 2.4) - 1.2;
      float beadX = baseX + (
        sin(beadY * (2.6 + uComplexity * 1.1) - t * (1.35 + 0.18 * mod(fi, 3.0)) + fi * 1.3) * 0.18 +
        cos(beadY * 4.8 + t * 0.9 + fi * 2.7) * 0.065
      ) * (1.0 + energy * 0.35);
      float bd = length(p - vec2(beadX, beadY));
      float beadGlow = 0.0065 / (bd * bd + 0.0014);
      col += mix(sCol, vec3(1.0), 0.55) * beadGlow * (0.28 + uHighs * 0.32) * uHdrGlow;
    }

    // Soft deep-focus neon bokeh orbs
    for (int b = 0; b < 5; b++) {
      float fb = float(b);
      vec2 bp = vec2(
        sin(t * 0.28 + fb * 2.4) * 1.05,
        mod(t * 0.18 + fb * 0.45, 2.4) - 1.2
      );
      float bd = length(p - bp);
      float rad = 0.09 + 0.05 * sin(fb * 3.1);
      float bokeh = smoothstep(rad, rad * 0.35, bd) * (0.14 + uMids * 0.16);
      col += neonPalette(fb * 0.23 + 0.5) * bokeh;
    }

    return col * 0.78;
  }

  // =========================================================================
  // STYLE 5: HDR NEON PRISM TUNNEL (Infinite glowing nested geometric frames)
  // =========================================================================
  vec3 renderNeonPrism(vec2 p) {
    float t = uFlowPhase * 0.85;
    float energy = uBass * 0.82 + uTriggerPulse * 0.6;
    vec3 col = vec3(0.0);

    // Smoothly cycle between Triangle (3), Square (4), Hexagon (6)
    float shapeCycle = mod(t * 0.12, 3.0);
    float sides = shapeCycle < 1.0
      ? mix(3.0, 4.0, smoothstep(0.7, 1.0, shapeCycle))
      : shapeCycle < 2.0
        ? mix(4.0, 6.0, smoothstep(1.7, 2.0, shapeCycle))
        : mix(6.0, 3.0, smoothstep(2.7, 3.0, shapeCycle));

    int frames = uQuality > 0.75 ? 10 : 7;
    for (int i = 0; i < 10; i++) {
      if (i >= frames) break;
      float fi = float(i);
      float z = fract(fi / float(frames) - t * 0.28);
      float scale = mix(2.2, 0.06, z);
      float fade = smoothstep(0.0, 0.14, z) * smoothstep(1.0, 0.82, z);

      float rotAngle = z * (1.8 + uComplexity * 0.9) + sin(t * 0.5) * 0.5;
      vec2 rp = rot2(rotAngle) * p;

      // Chromatic RGB dispersion split on polygon edge
      float split = (0.008 + energy * 0.014) * (1.0 - z);
      float dR = abs(sdRegularPolygon(rp + vec2(split, 0.0), scale, sides));
      float dG = abs(sdRegularPolygon(rp, scale, sides));
      float dB = abs(sdRegularPolygon(rp - vec2(split, 0.0), scale, sides));

      float thickness = mix(0.011, 0.004, z) * (1.0 + energy * 0.35);
      vec3 edgeGlow = vec3(
        thickness / (dR + thickness * 0.5),
        thickness / (dG + thickness * 0.5),
        thickness / (dB + thickness * 0.5)
      );

      vec3 fCol = neonPalette(fi * 0.13 + z * 0.45);
      col += fCol * edgeGlow * 0.42 * fade * uHdrGlow;
      // Incandescent white tube core
      col += vec3(1.0, 0.97, 1.0) * exp(-dG * 90.0) * 0.45 * fade * uHdrGlow;
    }

    // Vanishing point star flare
    float centerDist = length(p);
    col += mix(neonPalette(t * 0.2), vec3(1.0), 0.5) * (0.012 / (centerDist * centerDist + 0.012)) * (0.28 + energy * 0.45);

    return col;
  }

  // =========================================================================
  // STYLE 6: HDR NEON INK BLOOM (Fluorescent UV paint & plasma smoke burst)
  // =========================================================================
  vec3 renderPaintBurst(vec2 p) {
    float t = uFlowPhase * 0.6;
    float energy = uBass * 0.85 + uTriggerPulse * 0.65;
    float r = length(p);
    float angle = atan(p.y, p.x);

    // Swirling radial polar domain warp
    vec2 radialUv = vec2(angle / PI, log(r + 0.18) * 0.85 - t * 0.35);
    float n1 = fbm(p * (2.1 + uComplexity * 0.7) + vec2(cos(t * 0.5), sin(t * 0.4)) * 1.4);
    float n2 = fbm(p * 3.4 - vec2(n1 * 2.2, -n1 * 1.8) + t * 0.28);
    float swirl = fbm(vec2(radialUv.x * 3.0 + n1 * 1.8, radialUv.y * 2.2 + n2 * 1.5));

    // Marbled fluorescent paint contours
    float bands = sin((n2 * 7.5 + swirl * 4.5 - r * 3.8 + t * 1.1) * (0.9 + uComplexity * 0.35));
    float vein = 0.022 / (abs(bands) + 0.016);
    float plumeMask = smoothstep(1.55, 0.08, r - n1 * 0.45 - energy * 0.15);

    vec3 colA = neonPalette(n1 * 0.9 + swirl * 0.4);
    vec3 colB = neonPalette(n2 * 0.85 + 0.45);

    vec3 col = mix(colA, colB, smoothstep(0.25, 0.75, swirl)) * plumeMask * (0.45 + 0.65 * n2);
    // Razor-bright fluorescent ink contour filaments
    col += mix(colB, vec3(1.0, 0.97, 1.0), 0.45) * vein * 0.26 * plumeMask * uHdrGlow;

    // Electric radial shockwave burst on bass hits
    float wave = exp(-abs(r - fract(t * 0.38) * 1.55) * 18.0) * (0.35 + energy * 0.95);
    col += neonPalette(0.12 + n2 * 0.5) * wave * (0.6 + 0.4 * n1) * uHdrGlow;

    // Deep pitch-black OLED negative space around outer edges
    col *= smoothstep(1.7, 0.15, r - n2 * 0.32);

    return col;
  }

  // =========================================================================
  // STYLE 7: NEON HORIZON WAVES (Dolby Vision glowing topographic ribbons)
  // =========================================================================
  vec3 renderNeonGridWave(vec2 p) {
    float t = uFlowPhase * 0.8;
    float energy = uBass * 0.85 + uTriggerPulse * 0.55;
    vec3 col = vec3(0.0);

    int waveCount = uQuality > 0.75 ? 9 : 6;
    for (int i = 0; i < 9; i++) {
      if (i >= waveCount) break;
      float fi = float(i);
      float norm = fi / float(waveCount - 1);
      float baseY = mix(-0.72, 0.68, norm);

      float freq1 = 2.2 + fi * 0.32 * uComplexity;
      float freq2 = 5.1 + fi * 0.45;
      float h =
        sin(p.x * freq1 + t * (1.1 + norm * 0.8) + fi * 1.4) * (0.14 + energy * 0.09) +
        cos(p.x * freq2 - t * (1.6 - norm * 0.5) + fi * 2.1) * (0.045 + uMids * 0.05) +
        sin(p.x * 11.0 + t * 3.1 + fi) * (0.012 + uHighs * 0.025);

      float yLine = baseY + h;
      float dy = p.y - yLine;
      float dist = abs(dy);

      // Luminous razor crest + soft glowing plasma veil beneath each ribbon
      float crest = 0.0062 / (dist + 0.0042);
      float core = exp(-dist * 95.0);
      float underVeil = dy < 0.0 ? exp(dy * 9.5) * 0.24 : 0.0;

      vec3 wCol = neonPalette(norm * 0.85 + p.x * 0.18);
      col += wCol * (crest * 0.36 + underVeil) * uHdrGlow;
      col += vec3(1.0, 0.96, 1.0) * core * (0.42 + energy * 0.38) * uHdrGlow;
    }

    // Subtle glowing vertical frequency scan ticks
    float gridX = abs(fract(p.x * 6.0 + t * 0.25) - 0.5);
    float scanCol = exp(-gridX * 48.0) * 0.09 * (0.4 + uHighs * 1.1);
    col += neonPalette(p.x * 0.3 + 0.5) * scanCol;

    return col * 0.82;
  }

  vec3 evaluateStyle(int styleId, vec2 p) {
    if (styleId == 0) return renderFluidSilk(p);
    if (styleId == 1) return renderLightRibbons(p);
    if (styleId == 2) return renderNeonMandala(p);
    if (styleId == 3) return renderLiquidMirror(p);
    if (styleId == 4) return renderBioTendrils(p);
    if (styleId == 5) return renderNeonPrism(p);
    if (styleId == 6) return renderPaintBurst(p);
    return renderNeonGridWave(p);
  }

  // Filmic HDR Dolby Vision tone curve with OLED true-black crush
  vec3 hdrToneMap(vec3 c) {
    // Deep OLED black floor so dark space is pure velvety obsidian
    c = max(c - vec3(0.018 * uContrast), vec3(0.0));
    // Punchy HDR contrast boost
    c = pow(c, vec3(mix(0.85, 1.38, clamp(uContrast * 0.5, 0.0, 1.0))));
    // Preserve incandescent white-hot highlights without dull grey clipping
    vec3 mapped = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    // Boost chroma slightly for wide-gamut neon vibrancy
    float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
    mapped = mix(vec3(luma), mapped, 1.24);
    return clamp(mapped, 0.0, 1.0);
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    vec2 p = vec2(centered.x * uAspect, centered.y);

    vec3 col = evaluateStyle(uStyleA, p);
    if (uStyleBlend > 0.001 && uStyleB != uStyleA) {
      vec3 colB = evaluateStyle(uStyleB, p);
      float blend = smoothstep(0.0, 1.0, uStyleBlend);
      col = mix(col, colB, blend);
    }

    // Subtle cinematic radial vignette
    float vig = smoothstep(1.75, 0.35, length(centered));
    col *= mix(0.68, 1.0, vig);

    // HDR Dolby Vision tone map
    vec3 finalCol = hdrToneMap(col);

    // Soft edge fade when framed smaller than full screen
    float edgeFade = 1.0;
    if (uVignetteEdge > 0.5) {
      vec2 edgeD = abs(centered);
      edgeFade = smoothstep(1.0, 0.88, max(edgeD.x, edgeD.y));
    }

    float luma = max(finalCol.r, max(finalCol.g, finalCol.b));
    float alpha = uOpacity * edgeFade;

    if (uBlendMode == 0) {
      // Opaque OLED pitch-black Dolby Vision backdrop
      gl_FragColor = vec4(finalCol, alpha);
    } else if (uBlendMode == 1) {
      // Screen-like luminous transparency (pure blacks stay transparent over other layers)
      float lumAlpha = smoothstep(0.02, 0.42, luma);
      gl_FragColor = vec4(finalCol, lumAlpha * alpha);
    } else {
      // Additive neon light projection
      gl_FragColor = vec4(finalCol * alpha, alpha);
    }
  }
`;

export function createNeonArtSystem(
  scene: THREE.Scene,
  gpuProfile?: GpuProfile,
  options?: { isPreview?: boolean },
): NeonArtSystem {
  const isPreview = Boolean(options?.isPreview);
  const group = new THREE.Group();
  group.name = 'neonArtHdrGroup';
  group.visible = false;
  scene.add(group);

  const isLowQuality = Boolean(gpuProfile?.isSoftware || gpuProfile?.tier === 'low');
  const qualityLevel = isPreview ? 0.85 : isLowQuality ? 0.65 : 1.0;

  const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const planeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlowPhase: { value: 0 },
      uColorPhase: { value: 0 },
      uAspect: { value: 16 / 9 },
      uStyleA: { value: 0 },
      uStyleB: { value: 0 },
      uStyleBlend: { value: 0 },
      uPaletteMode: { value: 0 },
      uBlendMode: { value: 1 },
      uComplexity: { value: 1.0 },
      uHdrGlow: { value: 1.15 },
      uContrast: { value: 1.15 },
      uOpacity: { value: 1.0 },
      uBass: { value: 0 },
      uMids: { value: 0 },
      uHighs: { value: 0 },
      uTriggerPulse: { value: 0 },
      uQuality: { value: qualityLevel },
      uVignetteEdge: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
      uAccentColor: { value: new THREE.Color(0xff007f) },
    },
    vertexShader: NEON_ART_VERTEX_SHADER,
    fragmentShader: NEON_ART_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
  });

  const planeMesh = new THREE.Mesh(planeGeo, planeMat);
  planeMesh.frustumCulled = false;
  group.add(planeMesh);

  let activeBlendMode: NeonArtBlendMode = 'screen';
  let currentStyleA: NeonArtStyle = 'fluidSilk';
  let currentStyleB: NeonArtStyle = 'fluidSilk';
  let styleBlend = 0;
  let isTransitioning = false;
  let cycleTimer = 0;
  let flowPhase = 0;
  let colorPhase = 0;
  let smoothBass = 0;
  let smoothMids = 0;
  let smoothHighs = 0;
  let lastTriggerPulse = 0;

  const allStyles = NEON_ART_STYLE_OPTIONS.map((opt) => opt.id);

  const transitionToStyle = (target: NeonArtStyle, instant: boolean) => {
    const currentTarget = isTransitioning ? currentStyleB : currentStyleA;
    if (target === currentTarget) return;
    if (instant) {
      currentStyleA = target;
      currentStyleB = target;
      styleBlend = 0;
      isTransitioning = false;
      return;
    }
    if (isTransitioning && styleBlend > 0.5) {
      currentStyleA = currentStyleB;
    }
    currentStyleB = target;
    styleBlend = 0;
    isTransitioning = true;
  };

  const update = (ctx: NeonArtUpdateContext): void => {
    const { camera, delta, elapsed, metrics, palette, reducedMotion, params } = ctx;
    const intensity = Math.max(0, Math.min(1.5, params.intensity ?? 1.0));
    if (!params.enabled || intensity <= 0.01) {
      group.visible = false;
      return;
    }

    const safeDelta = Math.min(0.1, Math.max(0.0001, delta));
    const motionMult = reducedMotion ? 0.35 : 1.0;
    const reactivity = Math.max(0, Math.min(2.5, params.reactivity ?? 1.1));
    const triggerPulse = Math.max(0, Math.min(1.5, params.triggerPulse ?? 0));
    const pulseJustFired = triggerPulse > 0.45 && lastTriggerPulse <= 0.45;
    lastTriggerPulse = triggerPulse;

    const damp = 1 - Math.exp(-9.0 * safeDelta);
    smoothBass += (metrics.bassEnergy * reactivity - smoothBass) * damp;
    smoothMids += (metrics.midEnergy * reactivity - smoothMids) * damp;
    smoothHighs += (metrics.highEnergy * reactivity - smoothHighs) * damp;

    // Auto-cycle showcase or explicit style selection
    const autoCycle = Boolean(params.autoCycle);
    const cycleSeconds = Math.max(3, Math.min(60, params.cycleSeconds ?? 12));
    const blendSeconds = Math.max(0.25, Math.min(6, params.blendSeconds ?? 2.0));

    if (!autoCycle) {
      const requestedStyle: NeonArtStyle = params.style ?? 'fluidSilk';
      transitionToStyle(requestedStyle, false);
      cycleTimer = 0;
    } else {
      cycleTimer += safeDelta;
      if (cycleTimer >= cycleSeconds || pulseJustFired) {
        cycleTimer = 0;
        const refStyle = isTransitioning ? currentStyleB : currentStyleA;
        const currIdx = allStyles.indexOf(refStyle);
        const nextIdx = currIdx >= 0 ? (currIdx + 1) % allStyles.length : 0;
        transitionToStyle(allStyles[nextIdx], false);
      }
    }

    if (isTransitioning) {
      styleBlend += safeDelta / blendSeconds;
      if (styleBlend >= 1.0) {
        currentStyleA = currentStyleB;
        styleBlend = 0;
        isTransitioning = false;
      }
    }

    // Advance continuous flow & color phases
    const speed = Math.max(0.1, Math.min(3.0, params.speed ?? 1.0));
    const colorShift = Math.max(0, Math.min(2.5, params.colorShift ?? 0.65));

    flowPhase += safeDelta * speed * (0.85 + smoothBass * 0.45) * motionMult;
    colorPhase = (colorPhase + safeDelta * colorShift * 0.14 * (0.8 + smoothMids * 0.4) * motionMult) % 1000;

    // Position camera-aligned plane to fill viewport cleanly
    group.visible = true;
    const distMult = Math.max(0.35, Math.min(2.2, params.distance ?? 1.0));
    const wallScale = Math.max(0.25, Math.min(1.5, params.scale ?? 1.0));
    const dist = isPreview ? 11.5 : 86 * distMult;

    camera.getWorldDirection(_camFwd);
    _basePos.copy(camera.position).addScaledVector(_camFwd, dist);
    group.position.copy(_basePos);
    group.quaternion.copy(camera.quaternion);

    const perspCam = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(perspCam.fov || 70);
    const viewportW = ctx.viewportWidth ?? window.innerWidth;
    const viewportH = ctx.viewportHeight ?? window.innerHeight;
    const camAspect = perspCam.aspect || viewportW / Math.max(1, viewportH);
    const frustumH = 2 * Math.tan(fovRad * 0.5) * dist;
    const frustumW = frustumH * camAspect;

    planeMesh.scale.set(frustumW * wallScale, frustumH * wallScale, 1);

    // Update Three.js blend mode
    const nextBlendMode: NeonArtBlendMode = params.blendMode ?? 'screen';
    if (nextBlendMode !== activeBlendMode) {
      activeBlendMode = nextBlendMode;
      planeMat.blending =
        nextBlendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
      planeMat.needsUpdate = true;
    }

    // Resolve primary/accent colors
    if (params.primaryColor) {
      _primaryColor.set(params.primaryColor);
    } else {
      _primaryColor.setHex(palette.tunnelHex);
    }
    if (params.accentColor) {
      _accentColor.set(params.accentColor);
    } else {
      _accentColor.setHex(palette.accentHex);
    }

    const u = planeMat.uniforms;
    u.uTime.value = elapsed * motionMult;
    u.uFlowPhase.value = flowPhase;
    u.uColorPhase.value = colorPhase;
    u.uAspect.value = camAspect;
    u.uStyleA.value = STYLE_INDEX_MAP[currentStyleA] ?? 0;
    u.uStyleB.value = STYLE_INDEX_MAP[isTransitioning ? currentStyleB : currentStyleA] ?? 0;
    u.uStyleBlend.value = isTransitioning ? styleBlend : 0;
    u.uPaletteMode.value = PALETTE_INDEX_MAP[params.palette ?? 'dolbyPrism'] ?? 0;
    u.uBlendMode.value = BLEND_INDEX_MAP[nextBlendMode] ?? 1;
    u.uComplexity.value = Math.max(0.3, Math.min(2.2, params.complexity ?? 1.0));
    u.uHdrGlow.value = Math.max(0.3, Math.min(2.4, params.hdrGlow ?? 1.15));
    u.uContrast.value = Math.max(0.4, Math.min(2.2, params.contrast ?? 1.15));
    u.uOpacity.value = Math.min(1.0, intensity);
    u.uBass.value = smoothBass;
    u.uMids.value = smoothMids;
    u.uHighs.value = smoothHighs;
    u.uTriggerPulse.value = triggerPulse;
    u.uVignetteEdge.value = wallScale < 0.99 ? 1.0 : 0.0;
    u.uPrimaryColor.value.copy(_primaryColor);
    u.uAccentColor.value.copy(_accentColor);

    planeMat.depthTest = params.depthTest ?? true;
    planeMesh.renderOrder = params.renderOrder ?? 31.8;
  };

  const dispose = (): void => {
    scene.remove(group);
    planeGeo.dispose();
    planeMat.dispose();
  };

  return {
    group,
    update,
    dispose,
  };
}
