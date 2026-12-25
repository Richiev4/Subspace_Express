/**
 * Core TypeScript definitions and visual palette configurations for Subspace Express.
 */

export type VisualState = 'TUNNEL' | 'BREAKDOWN' | 'BUILDUP';

export type JourneyMode = 'tunnel' | 'starfield';

export type ThemeId = 'cyberpunk' | 'cosmic' | 'solar' | 'deepspace';

export type AudioSourceType = 'user' | 'demo' | null;

export interface AudioMetrics {
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
  overallEnergy: number;
  rollingBassAvg: number;
}

export interface WaveformEnvelope {
  mins: Float32Array;
  maxs: Float32Array;
  rms: Float32Array;
  length: number;
}

export type AudioSectionKind =
  | 'silence'
  | 'fadeIn'
  | 'beat'
  | 'breakdown'
  | 'buildup'
  | 'fadeOut';

export interface AudioSection {
  kind: AudioSectionKind;
  start: number;
  end: number;
  avgEnergy: number;
  beatStrength: number;
  hasBeat: boolean;
  energySlope: number;
}

export type AudioCueMarkerKind = 'auto' | AudioSectionKind;

export type AudioCueTriggerAction =
  | 'none'
  | 'glenzPulse'
  | 'fractalPulse'
  | 'pulseAll'
  | 'tunnelReverse'
  | 'tunnelTurn';

export const AUDIO_CUE_TRIGGER_OPTIONS: {
  id: AudioCueTriggerAction;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'none', label: 'No Trigger', shortLabel: 'None' },
  { id: 'glenzPulse', label: 'Glenz Spike / Pulse', shortLabel: 'Glenz' },
  { id: 'fractalPulse', label: 'Fractal Spike / Pulse', shortLabel: 'Fractal' },
  { id: 'pulseAll', label: 'Pulse All (Glenz + Fractal)', shortLabel: 'Pulse All' },
  { id: 'tunnelReverse', label: 'Tunnel Reverse', shortLabel: 'Reverse' },
  { id: 'tunnelTurn', label: 'Tunnel Direction Shift', shortLabel: 'Turn' },
];

export type EffectMarkerTriggerAction =
  | 'pulse'
  | 'tunnelReverse'
  | 'tunnelTurn';

export function getEffectMarkerTriggerOptions(
  effectKey: EffectLayerKey,
): { id: EffectMarkerTriggerAction; label: string }[] {
  if (effectKey === 'tunnel') {
    return [
      { id: 'tunnelTurn', label: 'Direction Shift' },
      { id: 'tunnelReverse', label: 'Reverse Direction' },
      { id: 'pulse', label: 'Intensity Pulse' },
    ];
  }
  if (effectKey === 'glenzVectors' || effectKey === 'fractalCore') {
    return [{ id: 'pulse', label: 'Spike / Pulse' }];
  }
  return [{ id: 'pulse', label: 'Pulse / Burst' }];
}

export function getDefaultEffectMarkerTriggerAction(
  effectKey: EffectLayerKey,
): EffectMarkerTriggerAction {
  return effectKey === 'tunnel' ? 'tunnelTurn' : 'pulse';
}

export interface AudioCueMarker {
  id: string;
  percent: number;
  kind?: AudioCueMarkerKind;
  trigger?: AudioCueTriggerAction;
  label?: string;
}

export type TimelineAudioMarkerKind =
  | 'drop'
  | 'doubleBeat'
  | 'buildup'
  | 'breakdown'
  | 'fadeIn'
  | 'fadeOut';

export interface TimelineAudioMarker {
  id: string;
  percent: number;
  kind: TimelineAudioMarkerKind;
  label: string;
  shortLabel: string;
}

export interface TrackStatus {
  sourceType: AudioSourceType;
  title: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isLiveLoop: boolean;
  waveformPeaks: number[];
  waveformEnvelope?: WaveformEnvelope;
  isAnalyzingWaveform?: boolean;
  beatMarkers?: number[];
  detectedBpm?: number;
  audioSections?: AudioSection[];
  detectedMarkers?: TimelineAudioMarker[];
}

export type VisualCueMode = 'auto' | 'timeline';

export interface PaletteConfig {
  id: ThemeId;
  label: string;
  tunnelHex: number;
  accentHex: number;
  starHex: number;
  nebulaHex: number;
  barStartCss: string;
  barEndCss: string;
}

export const THEME_PALETTES: Record<ThemeId, PaletteConfig> = {
  cyberpunk: {
    id: 'cyberpunk',
    label: 'Cyberpunk Neon',
    tunnelHex: 0x00f0ff,
    accentHex: 0xff007f,
    starHex: 0x7000ff,
    nebulaHex: 0x001133,
    barStartCss: '#00f0ff',
    barEndCss: '#ff007f',
  },
  cosmic: {
    id: 'cosmic',
    label: 'Cosmic Violet',
    tunnelHex: 0x8a2be2,
    accentHex: 0x00ffff,
    starHex: 0xff00cc,
    nebulaHex: 0x15002a,
    barStartCss: '#8a2be2',
    barEndCss: '#00ffff',
  },
  solar: {
    id: 'solar',
    label: 'Solar Flare',
    tunnelHex: 0xffaa00,
    accentHex: 0xff0044,
    starHex: 0xffffaa,
    nebulaHex: 0x2a0800,
    barStartCss: '#ffaa00',
    barEndCss: '#ff0044',
  },
  deepspace: {
    id: 'deepspace',
    label: 'Deep Azure',
    tunnelHex: 0x00d2ff,
    accentHex: 0x3a7bd5,
    starHex: 0xffffff,
    nebulaHex: 0x021b2b,
    barStartCss: '#00d2ff',
    barEndCss: '#3a7bd5',
  },
};

export const VISUAL_STATE_META: Record<
  VisualState,
  { label: string; accentClass: string; borderClass: string; swatchClass: string }
> = {
  TUNNEL: {
    label: 'Hyperspace Tunnel',
    accentClass: 'text-cyan-300',
    borderClass: 'border-cyan-500/40',
    swatchClass: 'bg-cyan-400',
  },
  BREAKDOWN: {
    label: 'Open Universe',
    accentClass: 'text-fuchsia-300',
    borderClass: 'border-fuchsia-500/40',
    swatchClass: 'bg-fuchsia-400',
  },
  BUILDUP: {
    label: 'Warp Alignment',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    swatchClass: 'bg-amber-400',
  },
};

export type GpuTier = 'software' | 'low' | 'mid' | 'high';

export type TunnelTextureStyle = 'hex' | 'circuit' | 'carbon' | 'image';

export type ShockwaveShape = 'ring' | 'triangle' | 'diamond' | 'hexagon' | 'star';

export const SHOCKWAVE_SHAPE_OPTIONS: { id: ShockwaveShape; label: string }[] = [
  { id: 'ring', label: 'Ring' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'star', label: 'Star' },
];

export type ScrollerMotionMode = 'scroll' | 'bounce' | 'static' | 'typewriter';
export type ScrollerColorStyle = 'copper' | 'chrome' | 'neon' | 'prism' | 'solid';
export type ScrollerFontCategory = 'Sci-Fi' | 'Retro' | 'Mono' | 'Sans';

export interface ScrollerFontOption {
  id: string;
  label: string;
  family: string;
  category: ScrollerFontCategory;
  weight: number;
  googleWeights?: string;
  fallback: string;
}

export type ScrollerFontStyle = string;

export const DEFAULT_SCROLLER_TEXT =
  'SUBSPACE EXPRESS  •  WELCOME TO THE HYPERSPACE DEMO  •  FEEL THE FREQUENCY  •  ';

export const SCROLLER_TRACK_TOKEN = '{track}';

export function formatScrollerTrackName(trackTitle?: string): string {
  const trimmed = (trackTitle ?? '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'no track loaded') {
    return '';
  }
  return trimmed
    .replace(/\.(mp3|wav|flac|ogg|m4a|aac|webm|opus|aiff?)$/i, '')
    .trim();
}

export function resolveScrollerText(
  text?: string,
  trackTitle?: string,
  includeTrackName?: boolean,
  fallbackText: string = DEFAULT_SCROLLER_TEXT,
): string {
  const cleanTrack = formatScrollerTrackName(trackTitle);
  const hasCustom = Boolean(text && text.trim().length > 0);
  const raw = hasCustom ? text! : fallbackText;
  const tokenRegex = /\{track\}/gi;

  if (tokenRegex.test(raw)) {
    const replaced = raw.replace(tokenRegex, cleanTrack || 'TRACK NAME');
    return replaced.trim().length > 0 ? replaced : fallbackText;
  }

  if (includeTrackName && cleanTrack) {
    if (!hasCustom) {
      const cleanFallback = fallbackText.trim().replace(/[•|\s-]+$/, '').trim();
      return `${cleanTrack}  •  ${cleanFallback}`;
    }
    const trimmedRaw = raw.trimEnd();
    return /[•|/:-]$/.test(trimmedRaw)
      ? `${trimmedRaw} ${cleanTrack}`
      : `${trimmedRaw}  •  ${cleanTrack}`;
  }

  return raw;
}

export const SCROLLER_MOTION_OPTIONS: { id: ScrollerMotionMode; label: string }[] = [
  { id: 'scroll', label: 'Scroll' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'static', label: 'Caption' },
  { id: 'typewriter', label: 'Reveal' },
];

export const SCROLLER_STYLE_OPTIONS: { id: ScrollerColorStyle; label: string }[] = [
  { id: 'copper', label: 'Copper' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'neon', label: 'Neon' },
  { id: 'prism', label: 'Prism' },
  { id: 'solid', label: 'Solid' },
];

export const SCROLLER_FONT_OPTIONS: ScrollerFontOption[] = [
  {
    id: 'display',
    label: 'Orbitron',
    family: 'Orbitron',
    category: 'Sci-Fi',
    weight: 800,
    googleWeights: '600;700;800',
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Audiowide',
    label: 'Audiowide',
    family: 'Audiowide',
    category: 'Sci-Fi',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Oxanium',
    label: 'Oxanium',
    family: 'Oxanium',
    category: 'Sci-Fi',
    weight: 700,
    googleWeights: '600;700;800',
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Chakra Petch',
    label: 'Chakra Petch',
    family: 'Chakra Petch',
    category: 'Sci-Fi',
    weight: 700,
    googleWeights: '600;700',
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Russo One',
    label: 'Russo One',
    family: 'Russo One',
    category: 'Sci-Fi',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Michroma',
    label: 'Michroma',
    family: 'Michroma',
    category: 'Sci-Fi',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Press Start 2P',
    label: 'Press Start 2P',
    family: 'Press Start 2P',
    category: 'Retro',
    weight: 400,
    fallback: 'monospace',
  },
  {
    id: 'Silkscreen',
    label: 'Silkscreen',
    family: 'Silkscreen',
    category: 'Retro',
    weight: 700,
    googleWeights: '400;700',
    fallback: 'monospace',
  },
  {
    id: 'VT323',
    label: 'VT323',
    family: 'VT323',
    category: 'Retro',
    weight: 400,
    fallback: 'monospace',
  },
  {
    id: 'Bungee',
    label: 'Bungee',
    family: 'Bungee',
    category: 'Retro',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Monoton',
    label: 'Monoton',
    family: 'Monoton',
    category: 'Retro',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Rubik Glitch',
    label: 'Rubik Glitch',
    family: 'Rubik Glitch',
    category: 'Retro',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    family: 'JetBrains Mono',
    category: 'Mono',
    weight: 600,
    googleWeights: '400;600;700',
    fallback: 'ui-monospace, SFMono-Regular, monospace',
  },
  {
    id: 'Share Tech Mono',
    label: 'Share Tech Mono',
    family: 'Share Tech Mono',
    category: 'Mono',
    weight: 400,
    fallback: 'ui-monospace, monospace',
  },
  {
    id: 'Space Mono',
    label: 'Space Mono',
    family: 'Space Mono',
    category: 'Mono',
    weight: 700,
    googleWeights: '400;700',
    fallback: 'ui-monospace, monospace',
  },
  {
    id: 'sans',
    label: 'Plus Jakarta Sans',
    family: 'Plus Jakarta Sans',
    category: 'Sans',
    weight: 700,
    googleWeights: '500;600;700',
    fallback: 'system-ui, -apple-system, sans-serif',
  },
  {
    id: 'Space Grotesk',
    label: 'Space Grotesk',
    family: 'Space Grotesk',
    category: 'Sans',
    weight: 700,
    googleWeights: '500;700',
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Syne',
    label: 'Syne',
    family: 'Syne',
    category: 'Sans',
    weight: 800,
    googleWeights: '700;800',
    fallback: 'system-ui, sans-serif',
  },
  {
    id: 'Bebas Neue',
    label: 'Bebas Neue',
    family: 'Bebas Neue',
    category: 'Sans',
    weight: 400,
    fallback: 'system-ui, sans-serif',
  },
];

export function resolveScrollerFontMeta(fontId?: string): ScrollerFontOption {
  const key = (fontId ?? 'display').trim();
  const matched = SCROLLER_FONT_OPTIONS.find(
    (opt) => opt.id === key || opt.family.toLowerCase() === key.toLowerCase(),
  );
  if (matched) return matched;
  const cleanFamily = key.replace(/["';\r\n]/g, '') || 'Orbitron';
  return {
    id: cleanFamily,
    label: cleanFamily,
    family: cleanFamily,
    category: 'Sci-Fi',
    weight: 700,
    fallback: 'system-ui, sans-serif',
  };
}

export type EffectLayerKey =
  | 'tunnel'
  | 'tunnelRings'
  | 'warpPortals'
  | 'plane3d'
  | 'cityFlythrough'
  | 'doomMaze'
  | 'cloudFlythrough'
  | 'starfield'
  | 'milkyWaySky'
  | 'nebulaClouds'
  | 'speedStreaks'
  | 'bassShockwaves'
  | 'bloomGlow'
  | 'warpAberration'
  | 'vectorModels'
  | 'robotDj'
  | 'spikeBall'
  | 'boingBall'
  | 'copperBars'
  | 'vectorBobs'
  | 'plasmaField'
  | 'glenzVectors'
  | 'laserBeams'
  | 'fractalCore'
  | 'particleSwarm'
  | 'crtGlitch'
  | 'teslaArcs'
  | 'milkdrop'
  | 'imageWarp'
  | 'neonArt'
  | 'spectrumAnalyzer'
  | 'vuMeters'
  | 'waveformAnalyzer'
  | 'amigaScroller';

export const DEFAULT_EFFECT_LAYER_ORDER: EffectLayerKey[] = [
  'milkyWaySky',
  'nebulaClouds',
  'starfield',
  'milkdrop',
  'imageWarp',
  'neonArt',
  'plasmaField',
  'plane3d',
  'cloudFlythrough',
  'cityFlythrough',
  'doomMaze',
  'tunnel',
  'tunnelRings',
  'warpPortals',
  'copperBars',
  'laserBeams',
  'particleSwarm',
  'vectorModels',
  'glenzVectors',
  'vectorBobs',
  'boingBall',
  'fractalCore',
  'robotDj',
  'spikeBall',
  'teslaArcs',
  'speedStreaks',
  'bassShockwaves',
  'bloomGlow',
  'warpAberration',
  'crtGlitch',
  'waveformAnalyzer',
  'spectrumAnalyzer',
  'vuMeters',
  'amigaScroller',
];

export type VectorShapeType =
  | 'cube'
  | 'cone'
  | 'sphere'
  | 'cylinder'
  | 'torus'
  | 'tube'
  | 'prism'
  | 'frontMarker';

export type VectorPartMaterialStyle =
  | 'vector'
  | 'wireframe'
  | 'solid'
  | 'metallic'
  | 'glow';

export type VectorModelMotionMode = 'orbit' | 'fly' | 'hover' | 'spin' | 'formation';
export type VectorModelRenderStyle = 'part' | 'vector' | 'wireframe' | 'solid' | 'metallic';

export type FaceTextureMirrorMode = 'none' | 'mirrorX' | 'mirrorY' | 'mirrorXY';

export interface VectorModelPart {
  id: string;
  name: string;
  shape: VectorShapeType;
  groupId?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  materialStyle?: VectorPartMaterialStyle;
  radialSegments?: number;
  torusTube?: number;
  tubeRadius?: number;
  tubePoints?: [number, number, number][];
  tubePointScales?: number[];
  tubePointRotations?: [number, number, number][];
  faceTextures?: Record<number, string>;
  faceTextureMirrors?: Record<number, FaceTextureMirrorMode>;
  faceColors?: Record<number, string>;
}

export interface VectorPartGroup {
  id: string;
  name: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export type VectorModelLocomotionType = 'flying' | 'vehicle';

export const VECTOR_LOCOMOTION_OPTIONS: { id: VectorModelLocomotionType; label: string }[] = [
  { id: 'flying', label: 'Flying' },
  { id: 'vehicle', label: 'Vehicle' },
];

export interface VectorModelDefinition {
  id: string;
  name: string;
  category?: 'preset' | 'custom';
  locomotionType?: VectorModelLocomotionType;
  parts: VectorModelPart[];
  groups?: VectorPartGroup[];
  faceCamera?: boolean;
}

export const VECTOR_MOTION_OPTIONS: { id: VectorModelMotionMode; label: string }[] = [
  { id: 'fly', label: 'Fly' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'hover', label: 'Hover' },
  { id: 'spin', label: 'Spin' },
  { id: 'formation', label: 'Squad' },
];

export const VECTOR_RENDER_STYLE_OPTIONS: { id: VectorModelRenderStyle; label: string }[] = [
  { id: 'part', label: 'Per-Part' },
  { id: 'vector', label: 'Vector' },
  { id: 'wireframe', label: 'Wire' },
  { id: 'solid', label: 'Solid' },
  { id: 'metallic', label: 'Chrome' },
];

export type TunnelPathMode = 'auto' | 'manual';

export interface TunnelPathKeyframe {
  id: string;
  time: number;
  mode: TunnelPathMode;
  straightLength: number;
  turnLength: number;
  turnDirection: number;
  turnAmount: number;
}

export type TunnelColorMode = 'theme' | 'custom' | 'gradient' | 'reactive' | 'rainbow';

export interface TunnelColorPreset {
  id: string;
  label: string;
  mode: TunnelColorMode;
  primaryColor: string;
  accentColor: string;
  wallBaseColor: string;
}

export const TUNNEL_COLOR_MODE_OPTIONS: { id: TunnelColorMode; label: string }[] = [
  { id: 'theme', label: 'Theme' },
  { id: 'custom', label: 'Custom' },
  { id: 'gradient', label: 'Two-Tone' },
  { id: 'reactive', label: 'Audio Pulse' },
  { id: 'rainbow', label: 'Rainbow' },
];

export const TUNNEL_COLOR_PRESETS: TunnelColorPreset[] = [
  {
    id: 'cyber',
    label: 'Cyber Neon',
    mode: 'gradient',
    primaryColor: '#00f0ff',
    accentColor: '#ff007f',
    wallBaseColor: '#8ec5ff',
  },
  {
    id: 'synthwave',
    label: 'Synthwave',
    mode: 'gradient',
    primaryColor: '#ff2bd6',
    accentColor: '#ffb300',
    wallBaseColor: '#a67cff',
  },
  {
    id: 'matrix',
    label: 'Emerald',
    mode: 'custom',
    primaryColor: '#00ff88',
    accentColor: '#00d9ff',
    wallBaseColor: '#66cc99',
  },
  {
    id: 'solar',
    label: 'Solar Flare',
    mode: 'gradient',
    primaryColor: '#ff7b00',
    accentColor: '#ff0044',
    wallBaseColor: '#ffc085',
  },
  {
    id: 'ultraviolet',
    label: 'Ultraviolet',
    mode: 'gradient',
    primaryColor: '#9d4edd',
    accentColor: '#00f5d4',
    wallBaseColor: '#b899ff',
  },
  {
    id: 'arctic',
    label: 'Arctic Ice',
    mode: 'gradient',
    primaryColor: '#72efdd',
    accentColor: '#4361ee',
    wallBaseColor: '#d0f4ff',
  },
  {
    id: 'crimson',
    label: 'Crimson Pulse',
    mode: 'reactive',
    primaryColor: '#ff1e56',
    accentColor: '#ffac41',
    wallBaseColor: '#e08295',
  },
  {
    id: 'gold',
    label: 'Gold Rush',
    mode: 'gradient',
    primaryColor: '#ffd166',
    accentColor: '#ff5e5b',
    wallBaseColor: '#ffe3a8',
  },
];

export interface TunnelColorKeyframe {
  id: string;
  time: number;
  colorMode: TunnelColorMode;
  primaryColor: string;
  accentColor: string;
  wallBaseColor: string;
  hueShift: number;
  easing?: ParamKeyframeEasing;
}

export interface VisualEffectsConfig {
  tunnel: boolean;
  tunnelRings: boolean;
  warpPortals: boolean;
  solidTunnel: boolean;
  tunnelTextureStyle: TunnelTextureStyle;
  tunnelWallRotation: boolean;
  tunnelWallRotationSpeed: number;
  tunnelPathMode?: TunnelPathMode;
  tunnelStraightLength?: number;
  tunnelTurnLength?: number;
  tunnelTurnDirection?: number;
  tunnelTurnAmount?: number;
  starfield: boolean;
  plane3d: boolean;
  cityFlythrough: boolean;
  doomMaze: boolean;
  cloudFlythrough: boolean;
  milkyWaySky: boolean;
  nebulaClouds: boolean;
  speedStreaks: boolean;
  bloomGlow: boolean;
  warpAberration: boolean;
  bassShockwaves: boolean;
  vectorModels: boolean;
  robotDj: boolean;
  spikeBall: boolean;
  boingBall: boolean;
  copperBars: boolean;
  vectorBobs: boolean;
  plasmaField: boolean;
  glenzVectors: boolean;
  laserBeams: boolean;
  fractalCore: boolean;
  particleSwarm: boolean;
  crtGlitch: boolean;
  teslaArcs: boolean;
  milkdrop: boolean;
  imageWarp: boolean;
  neonArt: boolean;
  amigaScroller: boolean;
  spectrumAnalyzer: boolean;
  vuMeters: boolean;
  waveformAnalyzer: boolean;
  layerOrder?: EffectLayerKey[];
}

export function getActiveEffectLayers(effects: VisualEffectsConfig): EffectLayerKey[] {
  const baseOrder = effects.layerOrder ?? DEFAULT_EFFECT_LAYER_ORDER;
  const active: EffectLayerKey[] = [];
  for (const key of baseOrder) {
    if (effects[key] && !active.includes(key)) {
      active.push(key);
    }
  }
  for (const key of DEFAULT_EFFECT_LAYER_ORDER) {
    if (effects[key] && !active.includes(key)) {
      active.push(key);
    }
  }
  return active;
}

export interface TimelineTrack {
  id: string;
  name: string;
  muted?: boolean;
  sensitivity?: number;
}

export type TunnelRingShape = 'auto' | 'circle' | 'hex' | 'triangle' | 'diamond';
export type TunnelRingColorMode = 'alternating' | 'primary' | 'accent' | 'custom';
export type TunnelRingFollowTarget =
  | 'none'
  | 'auto'
  | 'cloudFlythrough'
  | 'cityFlythrough'
  | 'plane3d';
export type Plane3dStyle = 'grid' | 'terrain' | 'horizon' | 'dots' | 'solid' | 'textured';
export type StarColorMode = 'spectral' | 'palette' | 'custom';
export type StarRenderStyle = 'auto' | 'sprites' | 'dots';
export type StreakColorMode = 'auto' | 'primary' | 'accent' | 'custom';
export type ShockwaveTriggerBand = 'bass' | 'mid' | 'high' | 'drop';
export type AberrationDriveMode = 'bass' | 'overall' | 'constant';
export type ScrollerAudioTarget = 'none' | 'wave' | 'size' | 'glow';
export type ScrollerTextAlign = 'left' | 'center' | 'right';
export type SpikeBallStyle = 'solid' | 'crystal' | 'chrome' | 'wireframe';
export type SpikeBallSpinMode = 'same' | 'varied';
export type AudioBandAssignment = 'all' | 'bass' | 'mid' | 'high';
export type SpikeBallBand = AudioBandAssignment;

export type RobotDjActionMode =
  | 'auto'
  | 'scratchLeft'
  | 'scratchRight'
  | 'eqTwist'
  | 'headphoneCue'
  | 'hype';
export type RobotDjFinish = 'chrome' | 'gold' | 'pearl';
export type RobotDjCameraMode = 'orbit' | 'front' | 'decks' | 'behind' | 'side';

export const ROBOT_DJ_ACTION_OPTIONS: { id: RobotDjActionMode; label: string }[] = [
  { id: 'auto', label: 'Auto Mix' },
  { id: 'scratchLeft', label: 'Scratch Left' },
  { id: 'scratchRight', label: 'Scratch Right' },
  { id: 'eqTwist', label: 'EQ & Fader' },
  { id: 'headphoneCue', label: 'Cue Deck' },
  { id: 'hype', label: 'Hands Up' },
];

export const ROBOT_DJ_FINISH_OPTIONS: { id: RobotDjFinish; label: string; swatch: string }[] = [
  { id: 'chrome', label: 'Chrome', swatch: '#cbd5e1' },
  { id: 'gold', label: 'Gold', swatch: '#f59e0b' },
  { id: 'pearl', label: 'Pearl', swatch: '#c084fc' },
];

export const ROBOT_DJ_CAMERA_OPTIONS: { id: RobotDjCameraMode; label: string }[] = [
  { id: 'orbit', label: '360° Orbit' },
  { id: 'front', label: 'Front' },
  { id: 'decks', label: 'Decks' },
  { id: 'behind', label: 'Over Shoulder' },
  { id: 'side', label: 'Side' },
];

export const MAX_NUP_INSTANCES = 6;

export const AUDIO_BAND_OPTIONS: {
  id: AudioBandAssignment;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'all', label: 'Full Mix', shortLabel: 'Mix' },
  { id: 'bass', label: 'Bass', shortLabel: 'Bass' },
  { id: 'mid', label: 'Mids', shortLabel: 'Mids' },
  { id: 'high', label: 'Highs', shortLabel: 'Highs' },
];

const DEFAULT_NUP_BAND_PRESETS: Record<number, AudioBandAssignment[]> = {
  1: ['all'],
  2: ['bass', 'high'],
  3: ['bass', 'mid', 'high'],
  4: ['all', 'bass', 'mid', 'high'],
  5: ['all', 'bass', 'mid', 'high', 'bass'],
  6: ['all', 'bass', 'mid', 'high', 'bass', 'high'],
};

export function resolveInstanceBands(
  count: number,
  bands?: AudioBandAssignment[],
  fallbackBand: AudioBandAssignment = 'all',
): AudioBandAssignment[] {
  const safeCount = Math.max(1, Math.min(MAX_NUP_INSTANCES, Math.round(count || 1)));
  const preset = DEFAULT_NUP_BAND_PRESETS[safeCount] ?? DEFAULT_NUP_BAND_PRESETS[4];
  const out: AudioBandAssignment[] = [];
  for (let i = 0; i < safeCount; i++) {
    const explicit = bands?.[i];
    if (explicit) {
      out.push(explicit);
    } else if (i === 0 && safeCount === 1) {
      out.push(fallbackBand);
    } else {
      out.push(preset[i] ?? 'all');
    }
  }
  return out;
}

export function resolveInstanceNumbers(
  count: number,
  values?: number[],
  fallback = 0,
): number[] {
  const safeCount = Math.max(1, Math.min(MAX_NUP_INSTANCES, Math.round(count || 1)));
  const out: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const explicit = values?.[i];
    out.push(typeof explicit === 'number' && Number.isFinite(explicit) ? explicit : fallback);
  }
  return out;
}

export function getBandEnergy(metrics: AudioMetrics, band: AudioBandAssignment): number {
  if (band === 'bass') return metrics.bassEnergy;
  if (band === 'mid') return metrics.midEnergy;
  if (band === 'high') return metrics.highEnergy;
  return metrics.overallEnergy * 0.65 + metrics.bassEnergy * 0.45;
}

export function computeNupSlotOffset(
  index: number,
  count: number,
  spreadX: number,
  spreadY: number,
): { x: number; y: number; scaleFactor: number } {
  const safeCount = Math.max(1, Math.min(MAX_NUP_INSTANCES, Math.round(count || 1)));
  if (safeCount === 1) {
    return { x: 0, y: 0, scaleFactor: 1.0 };
  }
  if (safeCount === 2) {
    return {
      x: (index === 0 ? -1 : 1) * spreadX * 0.92,
      y: 0,
      scaleFactor: 0.76,
    };
  }
  if (safeCount === 3) {
    return {
      x: (index - 1) * spreadX * 1.12,
      y: 0,
      scaleFactor: 0.62,
    };
  }
  if (safeCount === 4) {
    const col = index % 2;
    const row = Math.floor(index / 2);
    return {
      x: (col === 0 ? -1 : 1) * spreadX * 0.88,
      y: (row === 0 ? 1 : -1) * spreadY * 0.85,
      scaleFactor: 0.58,
    };
  }
  if (safeCount === 5) {
    if (index < 3) {
      return {
        x: (index - 1) * spreadX * 1.06,
        y: spreadY * 0.85,
        scaleFactor: 0.52,
      };
    }
    return {
      x: (index === 3 ? -0.58 : 0.58) * spreadX * 1.06,
      y: -spreadY * 0.85,
      scaleFactor: 0.52,
    };
  }
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: (col - 1) * spreadX * 1.05,
    y: (row === 0 ? 1 : -1) * spreadY * 0.85,
    scaleFactor: 0.48,
  };
}
export type SpectrumStyle = 'bars' | 'mirror' | 'curve' | 'radial';
export type VuMeterStyle = 'analog' | 'led' | 'arc';
export type VuMeterLayout = 'stereo' | 'bands';
export type WaveformStyle = 'oscilloscope' | 'ribbon' | 'mirror' | 'circular';

export type BoingBallStyle = 'classic' | 'palette' | 'chrome' | 'wireframe';
export type CopperBarStyle = 'classic' | 'neon' | 'chrome' | 'horizon';
export type VectorBobsPattern = 'lissajous' | 'helix' | 'torusKnot' | 'sphere' | 'customPath';
export type PlasmaFieldStyle = 'sine' | 'rotozoom' | 'kaleido' | 'acid';
export type GlenzShape = 'diamond' | 'icosa' | 'dodeca' | 'torus' | 'star';
export type LaserLayout = 'fan' | 'crown' | 'tunnel' | 'cross';
export type LaserDirection = 'outwards' | 'inwards' | 'up' | 'down' | 'left' | 'right';
export type FractalCoreStyle = 'mandelbulb' | 'julia' | 'gyroid' | 'metaballs';
export type ParticleSwarmStyle = 'vortex' | 'curl' | 'fountain' | 'galaxy';
export type TeslaArcLayout = 'radial' | 'cage' | 'storm' | 'beam';
export type MilkdropBlendMode = 'opaque' | 'screen' | 'additive';

export const MILKDROP_BLEND_MODE_OPTIONS: { id: MilkdropBlendMode; label: string }[] = [
  { id: 'opaque', label: 'Opaque' },
  { id: 'screen', label: 'Screen' },
  { id: 'additive', label: 'Additive' },
];

export interface CustomMilkdropPreset {
  id: string;
  name: string;
  sourceFormat: 'milk' | 'json';
  data: import('butterchurn').ButterchurnPresetData;
  shaderFallback?: boolean;
  warnings?: string[];
}

export type ImageWarpMode =
  | 'canvas'
  | 'kaleidoscope'
  | 'spiralTunnel'
  | 'liquidWarp'
  | 'relief3d'
  | 'hybrid'
  | 'rotozoom'
  | 'copperSine'
  | 'lens'
  | 'twister'
  | 'mosaic'
  | 'flagWave';

export type ImageWarpColorMode =
  | 'original'
  | 'hueCycle'
  | 'paletteNeon'
  | 'paletteCosmic'
  | 'paletteFire'
  | 'paletteAcid'
  | 'paletteTheme';

export type ImageWarpBlendMode = 'opaque' | 'lumaKey' | 'screen' | 'additive';

export const IMAGE_WARP_MODE_OPTIONS: {
  id: ImageWarpMode;
  label: string;
  group: 'fractal' | 'amiga';
}[] = [
  { id: 'rotozoom', label: 'Rotozoomer', group: 'amiga' },
  { id: 'copperSine', label: 'Copper Sine', group: 'amiga' },
  { id: 'lens', label: 'Glass Lens', group: 'amiga' },
  { id: 'twister', label: 'Twister Bar', group: 'amiga' },
  { id: 'mosaic', label: 'Mosaic FX', group: 'amiga' },
  { id: 'flagWave', label: '3D Wave Flag', group: 'amiga' },
  { id: 'kaleidoscope', label: 'Kaleidoscope', group: 'fractal' },
  { id: 'spiralTunnel', label: 'Spiral Tunnel', group: 'fractal' },
  { id: 'liquidWarp', label: 'Liquid Warp', group: 'fractal' },
  { id: 'relief3d', label: '3D Relief', group: 'fractal' },
  { id: 'hybrid', label: 'Hybrid 3D', group: 'fractal' },
  { id: 'canvas', label: 'Clean Image', group: 'fractal' },
];

export const DEFAULT_IMAGE_WARP_SHOWCASE_MODES: ImageWarpMode[] = [
  'rotozoom',
  'copperSine',
  'lens',
  'twister',
  'mosaic',
  'flagWave',
  'kaleidoscope',
  'spiralTunnel',
  'liquidWarp',
  'relief3d',
];

export const IMAGE_WARP_COLOR_MODE_OPTIONS: { id: ImageWarpColorMode; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'hueCycle', label: 'Hue Cycle' },
  { id: 'paletteNeon', label: 'Neon Ramp' },
  { id: 'paletteCosmic', label: 'Cosmic' },
  { id: 'paletteFire', label: 'Solar Fire' },
  { id: 'paletteAcid', label: 'Acid Prism' },
  { id: 'paletteTheme', label: 'Theme Match' },
];

export const IMAGE_WARP_BLEND_MODE_OPTIONS: { id: ImageWarpBlendMode; label: string }[] = [
  { id: 'lumaKey', label: 'Luma Key' },
  { id: 'opaque', label: 'Opaque' },
  { id: 'screen', label: 'Screen' },
  { id: 'additive', label: 'Additive' },
];

export interface CustomFractalImage {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export type NeonArtStyle =
  | 'fluidSilk'
  | 'lightRibbons'
  | 'neonMandala'
  | 'liquidMirror'
  | 'bioTendrils'
  | 'neonPrism'
  | 'paintBurst'
  | 'neonGridWave';

export type NeonArtPalette =
  | 'dolbyPrism'
  | 'cyberPink'
  | 'acidEmerald'
  | 'solarGold'
  | 'ultraViolet'
  | 'theme';

export type NeonArtBlendMode = 'screen' | 'opaque' | 'additive';

export const NEON_ART_STYLE_OPTIONS: { id: NeonArtStyle; label: string }[] = [
  { id: 'fluidSilk', label: 'Fluid Silk' },
  { id: 'lightRibbons', label: 'Light Trails' },
  { id: 'neonMandala', label: 'Neon Mandala' },
  { id: 'liquidMirror', label: 'Liquid Mirror' },
  { id: 'bioTendrils', label: 'Bio Filaments' },
  { id: 'neonPrism', label: 'Neon Prism' },
  { id: 'paintBurst', label: 'UV Ink Bloom' },
  { id: 'neonGridWave', label: 'Horizon Waves' },
];

export const NEON_ART_PALETTE_OPTIONS: { id: NeonArtPalette; label: string }[] = [
  { id: 'dolbyPrism', label: 'Dolby Prism' },
  { id: 'cyberPink', label: 'Cyber Pink' },
  { id: 'acidEmerald', label: 'Acid Emerald' },
  { id: 'solarGold', label: 'Solar Gold' },
  { id: 'ultraViolet', label: 'Ultraviolet' },
  { id: 'theme', label: 'Theme Match' },
];

export const NEON_ART_BLEND_MODE_OPTIONS: { id: NeonArtBlendMode; label: string }[] = [
  { id: 'screen', label: 'Screen' },
  { id: 'opaque', label: 'OLED Black' },
  { id: 'additive', label: 'Additive' },
];

export type CityFlythroughStyle = 'neonCyber' | 'synthwave' | 'chromeMetropolis' | 'wireframeGrid';
export type DoomMazeStyle = 'techbase' | 'hellstone' | 'cyberlabyrinth' | 'catacomb';
export const DOOM_MAZE_STYLE_OPTIONS: { id: DoomMazeStyle; label: string }[] = [
  { id: 'techbase', label: 'Techbase' },
  { id: 'hellstone', label: 'Hellstone' },
  { id: 'cyberlabyrinth', label: 'Cyber Lab' },
  { id: 'catacomb', label: 'Catacomb' },
];
export type DoomMazeWallLightMode = 'steady' | 'pulse' | 'strobe' | 'pulseStrobe';
export const DOOM_MAZE_WALL_LIGHT_MODE_OPTIONS: { id: DoomMazeWallLightMode; label: string }[] = [
  { id: 'steady', label: 'Steady' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'strobe', label: 'Strobe' },
  { id: 'pulseStrobe', label: 'Pulse+Strobe' },
];
export const DOOM_MAZE_WALL_LIGHT_RATE_OPTIONS: { value: number; label: string }[] = [
  { value: 0.5, label: '½×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' },
];
export type CityFlightMode = 'avenue' | 'skyline' | 'orbit' | 'dive';
export type CloudFlightMode = 'gaps' | 'straight';
export type CityTurnBeats = 0 | 8 | 16 | 32 | 64 | 128 | 'random';
export type CityTurnDirection = 'alternate' | 'random' | 'left' | 'right';
export type CityPulseBeats = 0 | 1 | 2 | 4 | 8 | 16 | 32;
export type CityTrafficHand = 'right' | 'left';
export type CityCompanionEffect =
  | 'none'
  | 'vectorModels'
  | 'spikeBall'
  | 'boingBall'
  | 'glenzVectors'
  | 'fractalCore'
  | 'teslaArcs'
  | 'laserBeams';

export const CITY_STYLE_OPTIONS: { id: CityFlythroughStyle; label: string }[] = [
  { id: 'neonCyber', label: 'Neon Cyber' },
  { id: 'synthwave', label: 'Synthwave' },
  { id: 'chromeMetropolis', label: 'Chrome' },
  { id: 'wireframeGrid', label: 'Wireframe' },
];

export const CITY_FLIGHT_MODE_OPTIONS: { id: CityFlightMode; label: string }[] = [
  { id: 'avenue', label: 'Avenue' },
  { id: 'skyline', label: 'Skyline' },
  { id: 'orbit', label: 'Weave' },
  { id: 'dive', label: 'Dive' },
];

export const CITY_TURN_BEATS_OPTIONS: { id: CityTurnBeats; label: string }[] = [
  { id: 0, label: 'Off' },
  { id: 8, label: '8 Beats' },
  { id: 16, label: '16 Beats' },
  { id: 32, label: '32 Beats' },
  { id: 64, label: '64 Beats' },
  { id: 128, label: '128 Beats' },
  { id: 'random', label: 'Random' },
];

export const CITY_PULSE_BEATS_OPTIONS: { id: CityPulseBeats; label: string }[] = [
  { id: 0, label: 'Audio' },
  { id: 1, label: '1 Beat' },
  { id: 2, label: '2 Beats' },
  { id: 4, label: '4 Beats' },
  { id: 8, label: '8 Beats' },
  { id: 16, label: '16 Beats' },
  { id: 32, label: '32 Beats' },
];

export const CITY_TURN_DIRECTION_OPTIONS: { id: CityTurnDirection; label: string }[] = [
  { id: 'alternate', label: 'Alt L/R' },
  { id: 'random', label: 'Random' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export const CITY_TRAFFIC_HAND_OPTIONS: { id: CityTrafficHand; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export const CITY_COMPANION_OPTIONS: { id: CityCompanionEffect; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'vectorModels', label: '3D Model' },
  { id: 'spikeBall', label: 'Spike Ball' },
  { id: 'boingBall', label: 'Boing Ball' },
  { id: 'glenzVectors', label: 'Glenz' },
  { id: 'fractalCore', label: 'Fractal' },
  { id: 'teslaArcs', label: 'Tesla Arcs' },
  { id: 'laserBeams', label: 'Lasers' },
];

export const BOING_STYLE_OPTIONS: { id: BoingBallStyle; label: string }[] = [
  { id: 'classic', label: 'Amiga Red/White' },
  { id: 'palette', label: 'Palette' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'wireframe', label: 'Wireframe' },
];

export const COPPER_STYLE_OPTIONS: { id: CopperBarStyle; label: string }[] = [
  { id: 'classic', label: 'Amiga Copper' },
  { id: 'neon', label: 'Neon' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'horizon', label: '3D Stack' },
];

export const VECTOR_BOBS_PATTERN_OPTIONS: { id: VectorBobsPattern; label: string }[] = [
  { id: 'lissajous', label: 'Lissajous' },
  { id: 'helix', label: 'DNA Helix' },
  { id: 'torusKnot', label: 'Torus Knot' },
  { id: 'sphere', label: 'Orbital Swarm' },
  { id: 'customPath', label: 'Drawn Line' },
];

export const DEFAULT_BOBS_CUSTOM_PATH: [number, number][] = [
  [-0.85, -0.15],
  [-0.55, 0.55],
  [-0.15, 0.65],
  [0.15, -0.55],
  [0.55, -0.65],
  [0.85, 0.2],
];

export const PLASMA_STYLE_OPTIONS: { id: PlasmaFieldStyle; label: string }[] = [
  { id: 'sine', label: 'Sine Plasma' },
  { id: 'rotozoom', label: 'Rotozoomer' },
  { id: 'kaleido', label: 'Kaleidoscope' },
  { id: 'acid', label: 'Warp Acid' },
];

export const GLENZ_SHAPE_OPTIONS: { id: GlenzShape; label: string }[] = [
  { id: 'diamond', label: 'Diamond' },
  { id: 'icosa', label: 'Icosahedron' },
  { id: 'dodeca', label: 'Dodecahedron' },
  { id: 'torus', label: 'Torus' },
  { id: 'star', label: 'Star Poly' },
];

export function resolveGlenzMorphShapes(
  shape?: GlenzShape,
  morphShapes?: GlenzShape[],
): GlenzShape[] {
  if (morphShapes && morphShapes.length > 0) {
    return morphShapes;
  }
  return [shape ?? 'icosa'];
}

export const LASER_LAYOUT_OPTIONS: { id: LaserLayout; label: string }[] = [
  { id: 'fan', label: 'Club Fan' },
  { id: 'crown', label: 'Radial Crown' },
  { id: 'tunnel', label: 'Tunnel Cage' },
  { id: 'cross', label: 'Matrix Cross' },
];

export const LASER_DIRECTION_OPTIONS: { id: LaserDirection; label: string }[] = [
  { id: 'outwards', label: 'Outwards' },
  { id: 'inwards', label: 'Inwards' },
  { id: 'up', label: 'Up' },
  { id: 'down', label: 'Down' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export const FRACTAL_STYLE_OPTIONS: { id: FractalCoreStyle; label: string }[] = [
  { id: 'mandelbulb', label: 'Mandelbulb' },
  { id: 'julia', label: 'Julia Fold' },
  { id: 'gyroid', label: 'Gyroid Matrix' },
  { id: 'metaballs', label: 'Metaballs' },
];

export const PARTICLE_SWARM_STYLE_OPTIONS: { id: ParticleSwarmStyle; label: string }[] = [
  { id: 'vortex', label: 'Vortex' },
  { id: 'curl', label: 'Curl Flow' },
  { id: 'fountain', label: 'Nova Burst' },
  { id: 'galaxy', label: 'Spiral Galaxy' },
];

export const TESLA_LAYOUT_OPTIONS: { id: TeslaArcLayout; label: string }[] = [
  { id: 'radial', label: 'Core Arcs' },
  { id: 'cage', label: 'Wall Cage' },
  { id: 'storm', label: 'Chain Storm' },
  { id: 'beam', label: 'Twin Coils' },
];

export const SPECTRUM_STYLE_OPTIONS: { id: SpectrumStyle; label: string }[] = [
  { id: 'bars', label: 'Bars' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'curve', label: 'Curve' },
  { id: 'radial', label: 'Radial' },
];

export const VU_STYLE_OPTIONS: { id: VuMeterStyle; label: string }[] = [
  { id: 'analog', label: 'Analog Needle' },
  { id: 'led', label: 'LED Stack' },
  { id: 'arc', label: 'Arc Gauge' },
];

export const VU_LAYOUT_OPTIONS: { id: VuMeterLayout; label: string }[] = [
  { id: 'stereo', label: 'Stereo L/R' },
  { id: 'bands', label: '3-Band' },
];

export const WAVEFORM_STYLE_OPTIONS: { id: WaveformStyle; label: string }[] = [
  { id: 'oscilloscope', label: 'Scope' },
  { id: 'ribbon', label: 'Ribbon' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'circular', label: 'Circular' },
];

export const RING_SHAPE_OPTIONS: { id: TunnelRingShape; label: string }[] = [
  { id: 'auto', label: 'Match Tunnel' },
  { id: 'circle', label: 'Circle' },
  { id: 'hex', label: 'Hexagon' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
];

export function resolveRingMorphShapes(
  shape?: TunnelRingShape,
  morphShapes?: TunnelRingShape[],
): TunnelRingShape[] {
  if (morphShapes && morphShapes.length > 0) {
    return morphShapes;
  }
  return [shape ?? 'auto'];
}

export const RING_COLOR_MODE_OPTIONS: { id: TunnelRingColorMode; label: string }[] = [
  { id: 'alternating', label: 'Alternating' },
  { id: 'primary', label: 'Primary' },
  { id: 'accent', label: 'Accent' },
  { id: 'custom', label: 'Custom' },
];

export const RING_FOLLOW_TARGET_OPTIONS: { id: TunnelRingFollowTarget; label: string }[] = [
  { id: 'none', label: 'Own Path' },
  { id: 'auto', label: 'Auto' },
  { id: 'cloudFlythrough', label: 'Cloud Gaps' },
  { id: 'cityFlythrough', label: 'City Route' },
  { id: 'plane3d', label: '3D Plane' },
];

export const STAR_COLOR_MODE_OPTIONS: { id: StarColorMode; label: string }[] = [
  { id: 'spectral', label: 'Spectral' },
  { id: 'palette', label: 'Palette' },
  { id: 'custom', label: 'Custom' },
];

export const STAR_RENDER_STYLE_OPTIONS: { id: StarRenderStyle; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'sprites', label: 'Glow' },
  { id: 'dots', label: 'Dots' },
];

export const STREAK_COLOR_MODE_OPTIONS: { id: StreakColorMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'primary', label: 'Primary' },
  { id: 'accent', label: 'Accent' },
  { id: 'custom', label: 'Custom' },
];

export interface MotionDirectionPreset {
  id: string;
  label: string;
  title: string;
  yaw: number;
  pitch: number;
}

export const MOTION_DIRECTION_PRESETS: MotionDirectionPreset[] = [
  { id: 'in', label: 'In', title: 'Move toward viewer (0°, 0°)', yaw: 0, pitch: 0 },
  { id: 'out', label: 'Out', title: 'Move away from viewer (180°, 0°)', yaw: 180, pitch: 0 },
  { id: 'left', label: '←', title: 'Move left (-90°, 0°)', yaw: -90, pitch: 0 },
  { id: 'right', label: '→', title: 'Move right (90°, 0°)', yaw: 90, pitch: 0 },
  { id: 'up', label: '↑', title: 'Move up (0°, 90°)', yaw: 0, pitch: 90 },
  { id: 'down', label: '↓', title: 'Move down (0°, -90°)', yaw: 0, pitch: -90 },
];

export function resolveMotionAngles(
  yaw?: number,
  pitch?: number,
  reverse?: boolean,
): { yaw: number; pitch: number; isCustom: boolean } {
  if (yaw !== undefined || pitch !== undefined) {
    const resolvedYaw = yaw ?? 0;
    const resolvedPitch = pitch ?? 0;
    return {
      yaw: resolvedYaw,
      pitch: resolvedPitch,
      isCustom: Math.abs(resolvedYaw) > 0.01 || Math.abs(resolvedPitch) > 0.01,
    };
  }
  if (reverse) {
    return { yaw: 180, pitch: 0, isCustom: true };
  }
  return { yaw: 0, pitch: 0, isCustom: false };
}

export const DEFAULT_STREAK_CUSTOM_COLORS = [
  '#00f0ff',
  '#ff007f',
  '#a855f7',
  '#ffaa00',
  '#34d399',
] as const;

export const MAX_STREAK_CUSTOM_COLORS = 5;

export function resolveStreakCustomColors(
  colors?: string[],
  legacyColor?: string,
): string[] {
  if (colors && colors.length > 0) {
    return colors.slice(0, MAX_STREAK_CUSTOM_COLORS);
  }
  if (legacyColor) {
    return [legacyColor];
  }
  return [DEFAULT_STREAK_CUSTOM_COLORS[0]];
}

export const SHOCKWAVE_TRIGGER_OPTIONS: { id: ShockwaveTriggerBand; label: string }[] = [
  { id: 'bass', label: 'Bass' },
  { id: 'mid', label: 'Mid' },
  { id: 'high', label: 'High' },
  { id: 'drop', label: 'Drop' },
];

export const ABERRATION_DRIVE_OPTIONS: { id: AberrationDriveMode; label: string }[] = [
  { id: 'bass', label: 'Bass' },
  { id: 'overall', label: 'Overall' },
  { id: 'constant', label: 'Constant' },
];

export const SCROLLER_AUDIO_TARGET_OPTIONS: { id: ScrollerAudioTarget; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'wave', label: 'Wave' },
  { id: 'size', label: 'Size' },
  { id: 'glow', label: 'Glow' },
];

export const SCROLLER_ALIGN_OPTIONS: { id: ScrollerTextAlign; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
];

export type ParamKeyframeEasing = 'linear' | 'smooth' | 'step';

export interface ParamKeyframe {
  id: string;
  /** Position inside the clip as a percentage [0, 100]. */
  time: number;
  value: number;
  easing?: ParamKeyframeEasing;
}

export type SliderAnimationPattern = 'ramp' | 'sine' | 'triangle' | 'pulse' | 'keyframes';

export interface SliderAnimationConfig {
  enabled: boolean;
  from: number;
  to: number;
  pattern: SliderAnimationPattern;
  cycles: number;
  isInteger?: boolean;
  keyframes?: ParamKeyframe[];
}

export const SLIDER_ANIMATION_PATTERN_OPTIONS: {
  id: SliderAnimationPattern;
  label: string;
  title: string;
}[] = [
  { id: 'ramp', label: 'Ramp', title: 'Linear ramp from Start to End across clip' },
  { id: 'sine', label: 'Wave', title: 'Smooth sine wave between From and To' },
  { id: 'triangle', label: 'Bounce', title: 'Linear ping-pong between From and To' },
  { id: 'pulse', label: 'Pulse', title: 'Rhythmic swell pulse between From and To' },
  { id: 'keyframes', label: 'Keyframes', title: 'Multi-point timeline keyframes across the clip' },
];

export const PARAM_KEYFRAME_EASING_OPTIONS: {
  id: ParamKeyframeEasing;
  label: string;
  title: string;
}[] = [
  { id: 'smooth', label: 'Smooth', title: 'Smooth ease-in-out curve to next keyframe' },
  { id: 'linear', label: 'Linear', title: 'Constant linear rate to next keyframe' },
  { id: 'step', label: 'Hold', title: 'Hold value until the next keyframe' },
];

export type PostFxEffectKey = 'bloomGlow' | 'warpAberration' | 'crtGlitch';

export const POST_FX_EFFECT_KEYS: PostFxEffectKey[] = [
  'bloomGlow',
  'warpAberration',
  'crtGlitch',
];

export function isPostFxEffectKey(key: EffectLayerKey): key is PostFxEffectKey {
  return key === 'bloomGlow' || key === 'warpAberration' || key === 'crtGlitch';
}

export interface ClipBloomPostFx {
  enabled: boolean;
  intensity?: number;
  reactivity?: number;
  bloomThreshold?: number;
  bloomRadius?: number;
  bloomDropBoost?: number;
}

export interface ClipWarpAberrationPostFx {
  enabled: boolean;
  intensity?: number;
  reactivity?: number;
  aberrationAmount?: number;
  aberrationVignette?: number;
  aberrationEdgeBlur?: number;
  aberrationDrive?: AberrationDriveMode;
}

export interface ClipCrtGlitchPostFx {
  enabled: boolean;
  intensity?: number;
  reactivity?: number;
  crtScanlines?: number;
  crtGlitchAmount?: number;
  crtCurvature?: number;
  crtRgbShift?: number;
}

export interface ClipPostFxSettings {
  bloomGlow?: ClipBloomPostFx;
  warpAberration?: ClipWarpAberrationPostFx;
  crtGlitch?: ClipCrtGlitchPostFx;
}

export function hasActiveClipPostFx(postFx?: ClipPostFxSettings): boolean {
  if (!postFx) return false;
  return Boolean(
    postFx.bloomGlow?.enabled ||
      postFx.warpAberration?.enabled ||
      postFx.crtGlitch?.enabled,
  );
}

export function getEnabledClipPostFxKeys(postFx?: ClipPostFxSettings): PostFxEffectKey[] {
  if (!postFx) return [];
  const keys: PostFxEffectKey[] = [];
  if (postFx.bloomGlow?.enabled) keys.push('bloomGlow');
  if (postFx.warpAberration?.enabled) keys.push('warpAberration');
  if (postFx.crtGlitch?.enabled) keys.push('crtGlitch');
  return keys;
}

export function extractPostFxFromClip(clip: TimelineEffectClip): Partial<ClipPostFxSettings> {
  if (clip.effectKey === 'bloomGlow') {
    return {
      bloomGlow: {
        enabled: true,
        intensity: clip.intensity ?? 1.0,
        reactivity: clip.reactivity ?? 1.0,
        bloomThreshold: clip.bloomThreshold ?? 0.65,
        bloomRadius: clip.bloomRadius ?? 0.42,
        bloomDropBoost: clip.bloomDropBoost ?? 1.0,
      },
    };
  }
  if (clip.effectKey === 'warpAberration') {
    return {
      warpAberration: {
        enabled: true,
        intensity: clip.intensity ?? 1.0,
        reactivity: clip.reactivity ?? 1.0,
        aberrationAmount: clip.aberrationAmount ?? 1.2,
        aberrationVignette: clip.aberrationVignette ?? 0.5,
        aberrationEdgeBlur: clip.aberrationEdgeBlur ?? 0.0,
        aberrationDrive: clip.aberrationDrive ?? 'bass',
      },
    };
  }
  if (clip.effectKey === 'crtGlitch') {
    return {
      crtGlitch: {
        enabled: true,
        intensity: clip.intensity ?? 1.0,
        reactivity: clip.reactivity ?? 1.0,
        crtScanlines: clip.crtScanlines ?? 1.0,
        crtGlitchAmount: clip.crtGlitchAmount ?? 1.0,
        crtCurvature: clip.crtCurvature ?? 0.35,
        crtRgbShift: clip.crtRgbShift ?? 1.0,
      },
    };
  }
  return {};
}

export interface TimelineEffectClip {
  id: string;
  trackId: string;
  effectKey: EffectLayerKey;
  start: number;
  end: number;
  fadeIn?: number;
  fadeOut?: number;
  muted?: boolean;
  intensity?: number;
  reactivity?: number;
  beatSync?: boolean;
  theme?: ThemeId;
  solidTunnel?: boolean;
  tunnelTextureStyle?: TunnelTextureStyle;
  tunnelImageId?: string;
  tunnelImageRepeatU?: number;
  tunnelImageRepeatV?: number;
  tunnelImageMirror?: boolean;
  tunnelImageBrightness?: number;
  tunnelWallRotation?: boolean;
  tunnelWallRotationSpeed?: number;
  tunnelLightRings?: boolean;
  tunnelPathMode?: TunnelPathMode;
  tunnelStraightLength?: number;
  tunnelTurnLength?: number;
  tunnelTurnDirection?: number;
  tunnelTurnAmount?: number;
  tunnelPathKeyframes?: TunnelPathKeyframe[];
  tunnelRoundness?: number;
  tunnelRadius?: number;
  tunnelFlightSpeed?: number;
  tunnelScrollSpeed?: number;
  tunnelTwistRate?: number;
  tunnelReverse?: boolean;
  tunnelColorMode?: TunnelColorMode;
  tunnelPrimaryColor?: string;
  tunnelAccentColor?: string;
  tunnelWallBaseColor?: string;
  tunnelHueShift?: number;
  tunnelColorCycleSpeed?: number;
  tunnelColorKeyframes?: TunnelColorKeyframe[];
  ringShape?: TunnelRingShape;
  ringMorphShapes?: TunnelRingShape[];
  ringMorphSpeed?: number;
  ringCount?: number;
  ringThickness?: number;
  ringWaveSpeed?: number;
  ringColorMode?: TunnelRingColorMode;
  ringCustomColor?: string;
  ringReverse?: boolean;
  ringFollowTarget?: TunnelRingFollowTarget;
  portalCount?: number;
  portalScale?: number;
  portalWaveAmp?: number;
  portalWaveSpeed?: number;
  portalSpinSpeed?: number;
  portalFloatAmp?: number;
  starColorMode?: StarColorMode;
  starCustomColor?: string;
  starSize?: number;
  starDensity?: number;
  starSpeed?: number;
  starRenderStyle?: StarRenderStyle;
  starReverse?: boolean;
  starDirectionYaw?: number;
  starDirectionPitch?: number;
  milkyWayTilt?: number;
  milkyWayRoll?: number;
  milkyWayBandWidth?: number;
  milkyWayCoreBrightness?: number;
  milkyWayDustContrast?: number;
  milkyWayStarDensity?: number;
  milkyWayDriftSpeed?: number;
  milkyWayReactSpeed?: number;
  nebulaCount?: number;
  nebulaScale?: number;
  nebulaDriftSpeed?: number;
  nebulaSpread?: number;
  nebulaCustomColor?: string;
  streakLength?: number;
  streakSpeed?: number;
  streakDensity?: number;
  streakSpread?: number;
  streakColorMode?: StreakColorMode;
  streakCustomColor?: string;
  streakCustomColors?: string[];
  streakReverse?: boolean;
  streakDirectionYaw?: number;
  streakDirectionPitch?: number;
  shockwaveColor?: string;
  shockwaveShape?: ShockwaveShape;
  shockwaveSpeed?: number;
  shockwaveRotation?: number;
  shockwaveReverse?: boolean;
  shockwaveTriggerBand?: ShockwaveTriggerBand;
  shockwaveThreshold?: number;
  shockwaveCooldown?: number;
  shockwaveThickness?: number;
  shockwaveMaxRadius?: number;
  shockwaveCount?: number;
  shockwaveBands?: AudioBandAssignment[];
  shockwaveSpread?: number;
  shockwaveAngle?: number;
  shockwaveTilt?: number;
  shockwaveYaw?: number;
  shockwaveAngles?: number[];
  shockwaveTilts?: number[];
  shockwaveYaws?: number[];
  bloomThreshold?: number;
  bloomRadius?: number;
  bloomDropBoost?: number;
  aberrationAmount?: number;
  aberrationVignette?: number;
  aberrationEdgeBlur?: number;
  aberrationDrive?: AberrationDriveMode;
  scrollerText?: string;
  scrollerIncludeTrackName?: boolean;
  scrollerMode?: ScrollerMotionMode;
  scrollerStyle?: ScrollerColorStyle;
  scrollerFont?: ScrollerFontStyle;
  scrollerColor?: string;
  scrollerSpeed?: number;
  scrollerWaveAmp?: number;
  scrollerWaveFreq?: number;
  scrollerFontSize?: number;
  scrollerLetterSpacing?: number;
  scrollerPosY?: number;
  scrollerGlow?: number;
  scrollerShadow?: boolean;
  scrollerShowBars?: boolean;
  scrollerAudioTarget?: ScrollerAudioTarget;
  scrollerBackdropOpacity?: number;
  scrollerBarHeight?: number;
  scrollerBarColor?: string;
  scrollerAlign?: ScrollerTextAlign;
  scrollerMaxWidth?: number;
  scrollerShowCursor?: boolean;
  scrollerLoopDelay?: number;
  vectorModelId?: string;
  vectorMotionMode?: VectorModelMotionMode;
  vectorRenderStyle?: VectorModelRenderStyle;
  vectorScale?: number;
  vectorCount?: number;
  vectorSpeed?: number;
  vectorDistance?: number;
  vectorAudioPulse?: number;
  vectorEdgeColor?: string;
  vectorFaceCamera?: boolean;
  planeStyle?: Plane3dStyle;
  planeMirror?: boolean;
  planeElevation?: number;
  planeTilt?: number;
  planeSpeed?: number;
  planeReverse?: boolean;
  planeGridScale?: number;
  planeWaveAmp?: number;
  planeWaveFreq?: number;
  planeFillOpacity?: number;
  planePrimaryColor?: string;
  planeAccentColor?: string;
  planeTextureUrl?: string;
  planeTextureMirror?: FaceTextureMirrorMode;
  planeDistance?: number;
  planeDirectionYaw?: number;
  planeDirectionPitch?: number;
  spikeBallStyle?: SpikeBallStyle;
  spikeBallBand?: SpikeBallBand;
  spikeBallCount?: number;
  spikeBallBands?: AudioBandAssignment[];
  spikeBallSpread?: number;
  spikeBallScale?: number;
  spikeBallHeight?: number;
  spikeBallDensity?: number;
  spikeBallSpin?: number;
  spikeBallSpinDir?: number;
  spikeBallSpinMode?: SpikeBallSpinMode;
  spikeBallDistance?: number;
  spikeBallPosX?: number;
  spikeBallPosY?: number;
  spikeBallPrimaryColor?: string;
  spikeBallAccentColor?: string;
  spikeBallBeatSync?: boolean;
  spikeBallFollowTunnel?: boolean;
  robotDjAction?: RobotDjActionMode;
  robotDjFinish?: RobotDjFinish;
  robotDjCameraMode?: RobotDjCameraMode;
  robotDjOrbitSpeed?: number;
  robotDjScale?: number;
  robotDjDistance?: number;
  robotDjPosX?: number;
  robotDjPosY?: number;
  robotDjShowStage?: boolean;
  robotDjSyncWorld?: boolean;
  boingStyle?: BoingBallStyle;
  boingScale?: number;
  boingBounceHeight?: number;
  boingSpeed?: number;
  boingSpin?: number;
  boingFloorGrid?: boolean;
  boingPrimaryColor?: string;
  boingAccentColor?: string;
  copperStyle?: CopperBarStyle;
  copperCount?: number;
  copperSpeed?: number;
  copperSpread?: number;
  copperThickness?: number;
  bobsPattern?: VectorBobsPattern;
  bobsCustomPath?: [number, number][];
  bobsShowPathLine?: boolean;
  bobsCount?: number;
  bobsScale?: number;
  bobsSpeed?: number;
  bobsPrimaryColor?: string;
  bobsAccentColor?: string;
  plasmaStyle?: PlasmaFieldStyle;
  plasmaScale?: number;
  plasmaSize?: number;
  plasmaSpeed?: number;
  plasmaComplexity?: number;
  plasmaDistance?: number;
  glenzShape?: GlenzShape;
  glenzMorphShapes?: GlenzShape[];
  glenzMorphSpeed?: number;
  glenzCount?: number;
  glenzBands?: AudioBandAssignment[];
  glenzSpread?: number;
  glenzScale?: number;
  glenzSpin?: number;
  glenzOpacity?: number;
  glenzPrimaryColor?: string;
  glenzAccentColor?: string;
  laserLayout?: LaserLayout;
  laserDirection?: LaserDirection;
  laserCount?: number;
  laserNupCount?: number;
  laserBands?: AudioBandAssignment[];
  laserNupSpread?: number;
  laserSpeed?: number;
  laserSpread?: number;
  laserDistance?: number;
  laserPosX?: number;
  laserPosY?: number;
  laserPrimaryColor?: string;
  laserAccentColor?: string;
  fractalStyle?: FractalCoreStyle;
  fractalCount?: number;
  fractalBands?: AudioBandAssignment[];
  fractalSpread?: number;
  fractalScale?: number;
  fractalMorph?: number;
  fractalSpin?: number;
  fractalPrimaryColor?: string;
  fractalAccentColor?: string;
  swarmStyle?: ParticleSwarmStyle;
  swarmDensity?: number;
  swarmSpeed?: number;
  swarmSpread?: number;
  swarmSize?: number;
  swarmPrimaryColor?: string;
  swarmAccentColor?: string;
  crtScanlines?: number;
  crtGlitchAmount?: number;
  crtCurvature?: number;
  crtRgbShift?: number;
  teslaLayout?: TeslaArcLayout;
  teslaCount?: number;
  teslaJitter?: number;
  teslaSpeed?: number;
  teslaPrimaryColor?: string;
  teslaAccentColor?: string;
  spectrumStyle?: SpectrumStyle;
  spectrumBarCount?: number;
  spectrumPeakHold?: boolean;
  spectrumGlow?: number;
  spectrumPosY?: number;
  spectrumHeight?: number;
  spectrumWidth?: number;
  spectrumPrimaryColor?: string;
  spectrumAccentColor?: string;
  vuStyle?: VuMeterStyle;
  vuLayout?: VuMeterLayout;
  vuPeakHold?: boolean;
  vuScale?: number;
  vuPosX?: number;
  vuPosY?: number;
  vuPrimaryColor?: string;
  vuAccentColor?: string;
  waveformStyle?: WaveformStyle;
  waveformThickness?: number;
  waveformGlow?: number;
  waveformPosX?: number;
  waveformPosY?: number;
  waveformHeight?: number;
  waveformWidth?: number;
  waveformPrimaryColor?: string;
  waveformAccentColor?: string;
  cityStyle?: CityFlythroughStyle;
  cityFlightMode?: CityFlightMode;
  citySpeed?: number;
  cityDensity?: number;
  cityBuildingHeight?: number;
  cityStreetWidth?: number;
  cityAudioPulse?: number;
  cityTraffic?: boolean;
  cityTrafficHand?: CityTrafficHand;
  cityTrafficDensity?: number;
  cityTrafficColorRandom?: number;
  cityPrimaryColor?: string;
  cityAccentColor?: string;
  cityCompanionEffect?: CityCompanionEffect;
  cityCompanionModelId?: string;
  cityCompanionScale?: number;
  cityCompanionDistance?: number;
  cityTurnBeats?: CityTurnBeats;
  cityTurnDirection?: CityTurnDirection;
  cityReverse?: boolean;
  cityPulseBeats?: CityPulseBeats;
  cityCloudSky?: boolean;
  doomMazeStyle?: DoomMazeStyle;
  doomMazeSpeed?: number;
  doomMazeDoorFreq?: number;
  doomMazeRoomRatio?: number;
  doomMazeOutdoorRatio?: number;
  doomMazeHeadBob?: number;
  doomMazeHeadBobEnabled?: boolean;
  doomMazeHeadBobBeatSync?: boolean;
  doomMazeAudioPulse?: number;
  doomMazeSeed?: number;
  doomMazePrimaryColor?: string;
  doomMazeAccentColor?: string;
  doomMazeWallScreenFreq?: number;
  doomMazeWallSpectrum?: boolean;
  doomMazeWallVu?: boolean;
  doomMazeWallWaveform?: boolean;
  doomMazeWallScroller?: boolean;
  doomMazeWallScrollerText?: string;
  doomMazeWallLightMode?: DoomMazeWallLightMode;
  doomMazeWallLightRate?: number;
  doomMazeWallColorCycle?: boolean;
  doomMazeWallColorCycleSpeed?: number;
  cloudStorminess?: number;
  cloudSpeed?: number;
  cloudDensity?: number;
  cloudRain?: number;
  cloudLightning?: number;
  cloudTurbulence?: number;
  cloudFlightMode?: CloudFlightMode;
  cloudGapSeek?: number;
  cloudColor?: string;
  cloudLightningColor?: string;
  cloudCitySkyLink?: boolean;
  cloudSunElevation?: number;
  milkdropPresetId?: string;
  milkdropAutoCycle?: boolean;
  milkdropCycleSeconds?: number;
  milkdropBlendSeconds?: number;
  milkdropBlendMode?: MilkdropBlendMode;
  milkdropScale?: number;
  milkdropDistance?: number;
  milkdropSpeed?: number;
  imageWarpImageId?: string;
  imageWarpMode?: ImageWarpMode;
  imageWarpColorMode?: ImageWarpColorMode;
  imageWarpColorCycleSpeed?: number;
  imageWarpKaleidoSegments?: number;
  imageWarpWarpAmount?: number;
  imageWarpZoomSpeed?: number;
  imageWarpSpinSpeed?: number;
  imageWarpBeatRipple?: number;
  imageWarpRgbSplit?: number;
  imageWarpReliefHeight?: number;
  imageWarpReliefTilt?: number;
  imageWarpWireframe?: number;
  imageWarpBlendMode?: ImageWarpBlendMode;
  imageWarpLumaKey?: number;
  imageWarpScale?: number;
  imageWarpDistance?: number;
  imageWarpAutoCycle?: boolean;
  imageWarpBeatSwitch?: boolean;
  imageWarpCycleSeconds?: number;
  imageWarpBlendSeconds?: number;
  imageWarpShowcase?: boolean;
  imageWarpShowcaseHold?: number;
  imageWarpShowcaseStepSeconds?: number;
  imageWarpShowcaseModes?: ImageWarpMode[];
  neonArtStyle?: NeonArtStyle;
  neonArtPalette?: NeonArtPalette;
  neonArtSpeed?: number;
  neonArtComplexity?: number;
  neonArtHdrGlow?: number;
  neonArtColorShift?: number;
  neonArtContrast?: number;
  neonArtBlendMode?: NeonArtBlendMode;
  neonArtScale?: number;
  neonArtDistance?: number;
  neonArtAutoCycle?: boolean;
  neonArtCycleSeconds?: number;
  neonArtBlendSeconds?: number;
  neonArtPrimaryColor?: string;
  neonArtAccentColor?: string;
  paramAnimations?: Record<string, SliderAnimationConfig>;
  postFx?: ClipPostFxSettings;
  markerTriggerIds?: string[];
  markerTriggerAction?: EffectMarkerTriggerAction;
}

export interface EffectLayerRuntimeOverride {
  intensity: number;
  reactivity: number;
  beatSync?: boolean;
  theme?: ThemeId;
  tunnelImageId?: string;
  tunnelImageRepeatU?: number;
  tunnelImageRepeatV?: number;
  tunnelImageMirror?: boolean;
  tunnelImageBrightness?: number;
  tunnelRoundness?: number;
  tunnelRadius?: number;
  tunnelFlightSpeed?: number;
  tunnelScrollSpeed?: number;
  tunnelTwistRate?: number;
  tunnelReverse?: boolean;
  tunnelLightRings?: boolean;
  tunnelColorMode?: TunnelColorMode;
  tunnelPrimaryColor?: string;
  tunnelAccentColor?: string;
  tunnelWallBaseColor?: string;
  tunnelHueShift?: number;
  tunnelColorCycleSpeed?: number;
  ringShape?: TunnelRingShape;
  ringMorphShapes?: TunnelRingShape[];
  ringMorphSpeed?: number;
  ringCount?: number;
  ringThickness?: number;
  ringWaveSpeed?: number;
  ringColorMode?: TunnelRingColorMode;
  ringCustomColor?: string;
  ringReverse?: boolean;
  ringFollowTarget?: TunnelRingFollowTarget;
  portalCount?: number;
  portalScale?: number;
  portalWaveAmp?: number;
  portalWaveSpeed?: number;
  portalSpinSpeed?: number;
  portalFloatAmp?: number;
  starColorMode?: StarColorMode;
  starCustomColor?: string;
  starSize?: number;
  starDensity?: number;
  starSpeed?: number;
  starRenderStyle?: StarRenderStyle;
  starReverse?: boolean;
  starDirectionYaw?: number;
  starDirectionPitch?: number;
  milkyWayTilt?: number;
  milkyWayRoll?: number;
  milkyWayBandWidth?: number;
  milkyWayCoreBrightness?: number;
  milkyWayDustContrast?: number;
  milkyWayStarDensity?: number;
  milkyWayDriftSpeed?: number;
  milkyWayReactSpeed?: number;
  nebulaCount?: number;
  nebulaScale?: number;
  nebulaDriftSpeed?: number;
  nebulaSpread?: number;
  nebulaCustomColor?: string;
  streakLength?: number;
  streakSpeed?: number;
  streakDensity?: number;
  streakSpread?: number;
  streakColorMode?: StreakColorMode;
  streakCustomColor?: string;
  streakCustomColors?: string[];
  streakReverse?: boolean;
  streakDirectionYaw?: number;
  streakDirectionPitch?: number;
  shockwaveColor?: string;
  shockwaveShape?: ShockwaveShape;
  shockwaveSpeed?: number;
  shockwaveRotation?: number;
  shockwaveReverse?: boolean;
  shockwaveTriggerBand?: ShockwaveTriggerBand;
  shockwaveThreshold?: number;
  shockwaveCooldown?: number;
  shockwaveThickness?: number;
  shockwaveMaxRadius?: number;
  shockwaveCount?: number;
  shockwaveBands?: AudioBandAssignment[];
  shockwaveSpread?: number;
  shockwaveAngle?: number;
  shockwaveTilt?: number;
  shockwaveYaw?: number;
  shockwaveAngles?: number[];
  shockwaveTilts?: number[];
  shockwaveYaws?: number[];
  bloomThreshold?: number;
  bloomRadius?: number;
  bloomDropBoost?: number;
  aberrationAmount?: number;
  aberrationVignette?: number;
  aberrationEdgeBlur?: number;
  aberrationDrive?: AberrationDriveMode;
  scrollerText?: string;
  scrollerIncludeTrackName?: boolean;
  scrollerMode?: ScrollerMotionMode;
  scrollerStyle?: ScrollerColorStyle;
  scrollerFont?: ScrollerFontStyle;
  scrollerColor?: string;
  scrollerSpeed?: number;
  scrollerWaveAmp?: number;
  scrollerWaveFreq?: number;
  scrollerFontSize?: number;
  scrollerLetterSpacing?: number;
  scrollerPosY?: number;
  scrollerGlow?: number;
  scrollerShadow?: boolean;
  scrollerShowBars?: boolean;
  scrollerAudioTarget?: ScrollerAudioTarget;
  scrollerBackdropOpacity?: number;
  scrollerBarHeight?: number;
  scrollerBarColor?: string;
  scrollerAlign?: ScrollerTextAlign;
  scrollerMaxWidth?: number;
  scrollerShowCursor?: boolean;
  scrollerLoopDelay?: number;
  vectorModelId?: string;
  vectorMotionMode?: VectorModelMotionMode;
  vectorRenderStyle?: VectorModelRenderStyle;
  vectorScale?: number;
  vectorCount?: number;
  vectorSpeed?: number;
  vectorDistance?: number;
  vectorAudioPulse?: number;
  vectorEdgeColor?: string;
  vectorFaceCamera?: boolean;
  planeStyle?: Plane3dStyle;
  planeMirror?: boolean;
  planeElevation?: number;
  planeTilt?: number;
  planeSpeed?: number;
  planeReverse?: boolean;
  planeGridScale?: number;
  planeWaveAmp?: number;
  planeWaveFreq?: number;
  planeFillOpacity?: number;
  planePrimaryColor?: string;
  planeAccentColor?: string;
  planeTextureUrl?: string;
  planeTextureMirror?: FaceTextureMirrorMode;
  planeDistance?: number;
  planeDirectionYaw?: number;
  planeDirectionPitch?: number;
  spikeBallStyle?: SpikeBallStyle;
  spikeBallBand?: SpikeBallBand;
  spikeBallCount?: number;
  spikeBallBands?: AudioBandAssignment[];
  spikeBallSpread?: number;
  spikeBallScale?: number;
  spikeBallHeight?: number;
  spikeBallDensity?: number;
  spikeBallSpin?: number;
  spikeBallSpinDir?: number;
  spikeBallSpinMode?: SpikeBallSpinMode;
  spikeBallDistance?: number;
  spikeBallPosX?: number;
  spikeBallPosY?: number;
  spikeBallPrimaryColor?: string;
  spikeBallAccentColor?: string;
  spikeBallBeatSync?: boolean;
  spikeBallFollowTunnel?: boolean;
  robotDjAction?: RobotDjActionMode;
  robotDjFinish?: RobotDjFinish;
  robotDjCameraMode?: RobotDjCameraMode;
  robotDjOrbitSpeed?: number;
  robotDjScale?: number;
  robotDjDistance?: number;
  robotDjPosX?: number;
  robotDjPosY?: number;
  robotDjShowStage?: boolean;
  robotDjSyncWorld?: boolean;
  fadeFactor?: number;
  fadeInProgress?: number;
  fadeOutProgress?: number;
  boingStyle?: BoingBallStyle;
  boingScale?: number;
  boingBounceHeight?: number;
  boingSpeed?: number;
  boingSpin?: number;
  boingFloorGrid?: boolean;
  boingPrimaryColor?: string;
  boingAccentColor?: string;
  copperStyle?: CopperBarStyle;
  copperCount?: number;
  copperSpeed?: number;
  copperSpread?: number;
  copperThickness?: number;
  bobsPattern?: VectorBobsPattern;
  bobsCustomPath?: [number, number][];
  bobsShowPathLine?: boolean;
  bobsCount?: number;
  bobsScale?: number;
  bobsSpeed?: number;
  bobsPrimaryColor?: string;
  bobsAccentColor?: string;
  plasmaStyle?: PlasmaFieldStyle;
  plasmaScale?: number;
  plasmaSize?: number;
  plasmaSpeed?: number;
  plasmaComplexity?: number;
  plasmaDistance?: number;
  glenzShape?: GlenzShape;
  glenzMorphShapes?: GlenzShape[];
  glenzMorphSpeed?: number;
  glenzCount?: number;
  glenzBands?: AudioBandAssignment[];
  glenzSpread?: number;
  glenzScale?: number;
  glenzSpin?: number;
  glenzOpacity?: number;
  glenzPrimaryColor?: string;
  glenzAccentColor?: string;
  laserLayout?: LaserLayout;
  laserDirection?: LaserDirection;
  laserCount?: number;
  laserNupCount?: number;
  laserBands?: AudioBandAssignment[];
  laserNupSpread?: number;
  laserSpeed?: number;
  laserSpread?: number;
  laserDistance?: number;
  laserPosX?: number;
  laserPosY?: number;
  laserPrimaryColor?: string;
  laserAccentColor?: string;
  fractalStyle?: FractalCoreStyle;
  fractalCount?: number;
  fractalBands?: AudioBandAssignment[];
  fractalSpread?: number;
  fractalScale?: number;
  fractalMorph?: number;
  fractalSpin?: number;
  fractalPrimaryColor?: string;
  fractalAccentColor?: string;
  swarmStyle?: ParticleSwarmStyle;
  swarmDensity?: number;
  swarmSpeed?: number;
  swarmSpread?: number;
  swarmSize?: number;
  swarmPrimaryColor?: string;
  swarmAccentColor?: string;
  crtScanlines?: number;
  crtGlitchAmount?: number;
  crtCurvature?: number;
  crtRgbShift?: number;
  teslaLayout?: TeslaArcLayout;
  teslaCount?: number;
  teslaJitter?: number;
  teslaSpeed?: number;
  teslaPrimaryColor?: string;
  teslaAccentColor?: string;
  spectrumStyle?: SpectrumStyle;
  spectrumBarCount?: number;
  spectrumPeakHold?: boolean;
  spectrumGlow?: number;
  spectrumPosY?: number;
  spectrumHeight?: number;
  spectrumWidth?: number;
  spectrumPrimaryColor?: string;
  spectrumAccentColor?: string;
  vuStyle?: VuMeterStyle;
  vuLayout?: VuMeterLayout;
  vuPeakHold?: boolean;
  vuScale?: number;
  vuPosX?: number;
  vuPosY?: number;
  vuPrimaryColor?: string;
  vuAccentColor?: string;
  waveformStyle?: WaveformStyle;
  waveformThickness?: number;
  waveformGlow?: number;
  waveformPosX?: number;
  waveformPosY?: number;
  waveformHeight?: number;
  waveformWidth?: number;
  waveformPrimaryColor?: string;
  waveformAccentColor?: string;
  cityStyle?: CityFlythroughStyle;
  cityFlightMode?: CityFlightMode;
  citySpeed?: number;
  cityDensity?: number;
  cityBuildingHeight?: number;
  cityStreetWidth?: number;
  cityAudioPulse?: number;
  cityTraffic?: boolean;
  cityTrafficHand?: CityTrafficHand;
  cityTrafficDensity?: number;
  cityTrafficColorRandom?: number;
  cityPrimaryColor?: string;
  cityAccentColor?: string;
  cityCompanionEffect?: CityCompanionEffect;
  cityCompanionModelId?: string;
  cityCompanionScale?: number;
  cityCompanionDistance?: number;
  cityTurnBeats?: CityTurnBeats;
  cityTurnDirection?: CityTurnDirection;
  cityReverse?: boolean;
  cityPulseBeats?: CityPulseBeats;
  cityCloudSky?: boolean;
  doomMazeStyle?: DoomMazeStyle;
  doomMazeSpeed?: number;
  doomMazeDoorFreq?: number;
  doomMazeRoomRatio?: number;
  doomMazeOutdoorRatio?: number;
  doomMazeHeadBob?: number;
  doomMazeHeadBobEnabled?: boolean;
  doomMazeHeadBobBeatSync?: boolean;
  doomMazeAudioPulse?: number;
  doomMazeSeed?: number;
  doomMazePrimaryColor?: string;
  doomMazeAccentColor?: string;
  doomMazeWallScreenFreq?: number;
  doomMazeWallSpectrum?: boolean;
  doomMazeWallVu?: boolean;
  doomMazeWallWaveform?: boolean;
  doomMazeWallScroller?: boolean;
  doomMazeWallScrollerText?: string;
  doomMazeWallLightMode?: DoomMazeWallLightMode;
  doomMazeWallLightRate?: number;
  doomMazeWallColorCycle?: boolean;
  doomMazeWallColorCycleSpeed?: number;
  cloudStorminess?: number;
  cloudSpeed?: number;
  cloudDensity?: number;
  cloudRain?: number;
  cloudLightning?: number;
  cloudTurbulence?: number;
  cloudFlightMode?: CloudFlightMode;
  cloudGapSeek?: number;
  cloudColor?: string;
  cloudLightningColor?: string;
  cloudCitySkyLink?: boolean;
  cloudSunElevation?: number;
  milkdropPresetId?: string;
  milkdropAutoCycle?: boolean;
  milkdropCycleSeconds?: number;
  milkdropBlendSeconds?: number;
  milkdropBlendMode?: MilkdropBlendMode;
  milkdropScale?: number;
  milkdropDistance?: number;
  milkdropSpeed?: number;
  imageWarpImageId?: string;
  imageWarpMode?: ImageWarpMode;
  imageWarpColorMode?: ImageWarpColorMode;
  imageWarpColorCycleSpeed?: number;
  imageWarpKaleidoSegments?: number;
  imageWarpWarpAmount?: number;
  imageWarpZoomSpeed?: number;
  imageWarpSpinSpeed?: number;
  imageWarpBeatRipple?: number;
  imageWarpRgbSplit?: number;
  imageWarpReliefHeight?: number;
  imageWarpReliefTilt?: number;
  imageWarpWireframe?: number;
  imageWarpBlendMode?: ImageWarpBlendMode;
  imageWarpLumaKey?: number;
  imageWarpScale?: number;
  imageWarpDistance?: number;
  imageWarpAutoCycle?: boolean;
  imageWarpBeatSwitch?: boolean;
  imageWarpCycleSeconds?: number;
  imageWarpBlendSeconds?: number;
  imageWarpShowcase?: boolean;
  imageWarpShowcaseHold?: number;
  imageWarpShowcaseStepSeconds?: number;
  imageWarpShowcaseModes?: ImageWarpMode[];
  neonArtStyle?: NeonArtStyle;
  neonArtPalette?: NeonArtPalette;
  neonArtSpeed?: number;
  neonArtComplexity?: number;
  neonArtHdrGlow?: number;
  neonArtColorShift?: number;
  neonArtContrast?: number;
  neonArtBlendMode?: NeonArtBlendMode;
  neonArtScale?: number;
  neonArtDistance?: number;
  neonArtAutoCycle?: boolean;
  neonArtCycleSeconds?: number;
  neonArtBlendSeconds?: number;
  neonArtPrimaryColor?: string;
  neonArtAccentColor?: string;
  postFx?: ClipPostFxSettings;
}

export function hasClipCustomSettings(clip: TimelineEffectClip): boolean {
  return (
    clip.intensity !== undefined ||
    clip.reactivity !== undefined ||
    clip.fadeIn !== undefined ||
    clip.fadeOut !== undefined ||
    clip.theme !== undefined ||
    clip.solidTunnel !== undefined ||
    clip.tunnelTextureStyle !== undefined ||
    clip.tunnelImageId !== undefined ||
    clip.tunnelImageRepeatU !== undefined ||
    clip.tunnelImageRepeatV !== undefined ||
    clip.tunnelImageMirror !== undefined ||
    clip.tunnelImageBrightness !== undefined ||
    clip.tunnelWallRotation !== undefined ||
    clip.tunnelWallRotationSpeed !== undefined ||
    clip.tunnelLightRings !== undefined ||
    clip.tunnelPathMode !== undefined ||
    clip.tunnelStraightLength !== undefined ||
    clip.tunnelTurnLength !== undefined ||
    clip.tunnelTurnDirection !== undefined ||
    clip.tunnelTurnAmount !== undefined ||
    (clip.tunnelPathKeyframes?.length ?? 0) > 0 ||
    clip.tunnelRoundness !== undefined ||
    clip.tunnelRadius !== undefined ||
    clip.tunnelFlightSpeed !== undefined ||
    clip.tunnelScrollSpeed !== undefined ||
    clip.tunnelTwistRate !== undefined ||
    clip.tunnelReverse !== undefined ||
    clip.tunnelColorMode !== undefined ||
    clip.tunnelPrimaryColor !== undefined ||
    clip.tunnelAccentColor !== undefined ||
    clip.tunnelWallBaseColor !== undefined ||
    clip.tunnelHueShift !== undefined ||
    clip.tunnelColorCycleSpeed !== undefined ||
    (clip.tunnelColorKeyframes?.length ?? 0) > 0 ||
    clip.ringShape !== undefined ||
    (clip.ringMorphShapes?.length ?? 0) > 0 ||
    clip.ringMorphSpeed !== undefined ||
    clip.ringCount !== undefined ||
    clip.ringThickness !== undefined ||
    clip.ringWaveSpeed !== undefined ||
    clip.ringColorMode !== undefined ||
    clip.ringCustomColor !== undefined ||
    clip.ringReverse !== undefined ||
    clip.ringFollowTarget !== undefined ||
    clip.portalCount !== undefined ||
    clip.portalScale !== undefined ||
    clip.portalWaveAmp !== undefined ||
    clip.portalWaveSpeed !== undefined ||
    clip.portalSpinSpeed !== undefined ||
    clip.portalFloatAmp !== undefined ||
    clip.starColorMode !== undefined ||
    clip.starCustomColor !== undefined ||
    clip.starSize !== undefined ||
    clip.starDensity !== undefined ||
    clip.starSpeed !== undefined ||
    clip.starRenderStyle !== undefined ||
    clip.starReverse !== undefined ||
    clip.starDirectionYaw !== undefined ||
    clip.starDirectionPitch !== undefined ||
    clip.milkyWayTilt !== undefined ||
    clip.milkyWayRoll !== undefined ||
    clip.milkyWayBandWidth !== undefined ||
    clip.milkyWayCoreBrightness !== undefined ||
    clip.milkyWayDustContrast !== undefined ||
    clip.milkyWayStarDensity !== undefined ||
    clip.milkyWayDriftSpeed !== undefined ||
    clip.milkyWayReactSpeed !== undefined ||
    clip.nebulaCount !== undefined ||
    clip.nebulaScale !== undefined ||
    clip.nebulaDriftSpeed !== undefined ||
    clip.nebulaSpread !== undefined ||
    clip.nebulaCustomColor !== undefined ||
    clip.streakLength !== undefined ||
    clip.streakSpeed !== undefined ||
    clip.streakDensity !== undefined ||
    clip.streakSpread !== undefined ||
    clip.streakColorMode !== undefined ||
    clip.streakCustomColor !== undefined ||
    (clip.streakCustomColors?.length ?? 0) > 0 ||
    clip.streakReverse !== undefined ||
    clip.streakDirectionYaw !== undefined ||
    clip.streakDirectionPitch !== undefined ||
    clip.shockwaveColor !== undefined ||
    clip.shockwaveShape !== undefined ||
    clip.shockwaveSpeed !== undefined ||
    clip.shockwaveRotation !== undefined ||
    clip.shockwaveReverse !== undefined ||
    clip.shockwaveTriggerBand !== undefined ||
    clip.shockwaveThreshold !== undefined ||
    clip.shockwaveCooldown !== undefined ||
    clip.shockwaveThickness !== undefined ||
    clip.shockwaveMaxRadius !== undefined ||
    clip.shockwaveCount !== undefined ||
    (clip.shockwaveBands?.length ?? 0) > 0 ||
    clip.shockwaveSpread !== undefined ||
    clip.shockwaveAngle !== undefined ||
    clip.shockwaveTilt !== undefined ||
    clip.shockwaveYaw !== undefined ||
    (clip.shockwaveAngles?.length ?? 0) > 0 ||
    (clip.shockwaveTilts?.length ?? 0) > 0 ||
    (clip.shockwaveYaws?.length ?? 0) > 0 ||
    clip.bloomThreshold !== undefined ||
    clip.bloomRadius !== undefined ||
    clip.bloomDropBoost !== undefined ||
    clip.aberrationAmount !== undefined ||
    clip.aberrationVignette !== undefined ||
    clip.aberrationEdgeBlur !== undefined ||
    clip.aberrationDrive !== undefined ||
    clip.scrollerText !== undefined ||
    clip.scrollerIncludeTrackName !== undefined ||
    clip.scrollerMode !== undefined ||
    clip.scrollerStyle !== undefined ||
    clip.scrollerFont !== undefined ||
    clip.scrollerColor !== undefined ||
    clip.scrollerSpeed !== undefined ||
    clip.scrollerWaveAmp !== undefined ||
    clip.scrollerWaveFreq !== undefined ||
    clip.scrollerFontSize !== undefined ||
    clip.scrollerLetterSpacing !== undefined ||
    clip.scrollerPosY !== undefined ||
    clip.scrollerGlow !== undefined ||
    clip.scrollerShadow !== undefined ||
    clip.scrollerShowBars !== undefined ||
    clip.scrollerAudioTarget !== undefined ||
    clip.scrollerBackdropOpacity !== undefined ||
    clip.scrollerBarHeight !== undefined ||
    clip.scrollerBarColor !== undefined ||
    clip.scrollerAlign !== undefined ||
    clip.scrollerMaxWidth !== undefined ||
    clip.scrollerShowCursor !== undefined ||
    clip.scrollerLoopDelay !== undefined ||
    clip.vectorModelId !== undefined ||
    clip.vectorMotionMode !== undefined ||
    clip.vectorRenderStyle !== undefined ||
    clip.vectorScale !== undefined ||
    clip.vectorCount !== undefined ||
    clip.vectorSpeed !== undefined ||
    clip.vectorDistance !== undefined ||
    clip.vectorAudioPulse !== undefined ||
    clip.vectorEdgeColor !== undefined ||
    clip.vectorFaceCamera !== undefined ||
    clip.planeStyle !== undefined ||
    clip.planeMirror !== undefined ||
    clip.planeElevation !== undefined ||
    clip.planeTilt !== undefined ||
    clip.planeSpeed !== undefined ||
    clip.planeReverse !== undefined ||
    clip.planeGridScale !== undefined ||
    clip.planeWaveAmp !== undefined ||
    clip.planeWaveFreq !== undefined ||
    clip.planeFillOpacity !== undefined ||
    clip.planePrimaryColor !== undefined ||
    clip.planeAccentColor !== undefined ||
    clip.planeTextureUrl !== undefined ||
    clip.planeTextureMirror !== undefined ||
    clip.planeDistance !== undefined ||
    clip.planeDirectionYaw !== undefined ||
    clip.planeDirectionPitch !== undefined ||
    clip.spikeBallStyle !== undefined ||
    clip.spikeBallBand !== undefined ||
    clip.spikeBallCount !== undefined ||
    (clip.spikeBallBands?.length ?? 0) > 0 ||
    clip.spikeBallSpread !== undefined ||
    clip.spikeBallScale !== undefined ||
    clip.spikeBallHeight !== undefined ||
    clip.spikeBallDensity !== undefined ||
    clip.spikeBallSpin !== undefined ||
    clip.spikeBallSpinDir !== undefined ||
    clip.spikeBallSpinMode !== undefined ||
    clip.spikeBallDistance !== undefined ||
    clip.spikeBallPosX !== undefined ||
    clip.spikeBallPosY !== undefined ||
    clip.spikeBallPrimaryColor !== undefined ||
    clip.spikeBallAccentColor !== undefined ||
    clip.beatSync !== undefined ||
    clip.spikeBallBeatSync !== undefined ||
    clip.spikeBallFollowTunnel !== undefined ||
    clip.robotDjAction !== undefined ||
    clip.robotDjFinish !== undefined ||
    clip.robotDjCameraMode !== undefined ||
    clip.robotDjOrbitSpeed !== undefined ||
    clip.robotDjScale !== undefined ||
    clip.robotDjDistance !== undefined ||
    clip.robotDjPosX !== undefined ||
    clip.robotDjPosY !== undefined ||
    clip.robotDjShowStage !== undefined ||
    clip.robotDjSyncWorld !== undefined ||
    clip.boingStyle !== undefined ||
    clip.boingScale !== undefined ||
    clip.boingBounceHeight !== undefined ||
    clip.boingSpeed !== undefined ||
    clip.boingSpin !== undefined ||
    clip.boingFloorGrid !== undefined ||
    clip.boingPrimaryColor !== undefined ||
    clip.boingAccentColor !== undefined ||
    clip.copperStyle !== undefined ||
    clip.copperCount !== undefined ||
    clip.copperSpeed !== undefined ||
    clip.copperSpread !== undefined ||
    clip.copperThickness !== undefined ||
    clip.bobsPattern !== undefined ||
    (clip.bobsCustomPath?.length ?? 0) > 0 ||
    clip.bobsShowPathLine !== undefined ||
    clip.bobsCount !== undefined ||
    clip.bobsScale !== undefined ||
    clip.bobsSpeed !== undefined ||
    clip.bobsPrimaryColor !== undefined ||
    clip.bobsAccentColor !== undefined ||
    clip.plasmaStyle !== undefined ||
    clip.plasmaScale !== undefined ||
    clip.plasmaSize !== undefined ||
    clip.plasmaSpeed !== undefined ||
    clip.plasmaComplexity !== undefined ||
    clip.plasmaDistance !== undefined ||
    clip.glenzShape !== undefined ||
    (clip.glenzMorphShapes?.length ?? 0) > 0 ||
    clip.glenzMorphSpeed !== undefined ||
    clip.glenzCount !== undefined ||
    (clip.glenzBands?.length ?? 0) > 0 ||
    clip.glenzSpread !== undefined ||
    clip.glenzScale !== undefined ||
    clip.glenzSpin !== undefined ||
    clip.glenzOpacity !== undefined ||
    clip.glenzPrimaryColor !== undefined ||
    clip.glenzAccentColor !== undefined ||
    clip.laserLayout !== undefined ||
    clip.laserDirection !== undefined ||
    clip.laserCount !== undefined ||
    clip.laserNupCount !== undefined ||
    (clip.laserBands?.length ?? 0) > 0 ||
    clip.laserNupSpread !== undefined ||
    clip.laserSpeed !== undefined ||
    clip.laserSpread !== undefined ||
    clip.laserDistance !== undefined ||
    clip.laserPosX !== undefined ||
    clip.laserPosY !== undefined ||
    clip.laserPrimaryColor !== undefined ||
    clip.laserAccentColor !== undefined ||
    clip.fractalStyle !== undefined ||
    clip.fractalCount !== undefined ||
    (clip.fractalBands?.length ?? 0) > 0 ||
    clip.fractalSpread !== undefined ||
    clip.fractalScale !== undefined ||
    clip.fractalMorph !== undefined ||
    clip.fractalSpin !== undefined ||
    clip.fractalPrimaryColor !== undefined ||
    clip.fractalAccentColor !== undefined ||
    clip.swarmStyle !== undefined ||
    clip.swarmDensity !== undefined ||
    clip.swarmSpeed !== undefined ||
    clip.swarmSpread !== undefined ||
    clip.swarmSize !== undefined ||
    clip.swarmPrimaryColor !== undefined ||
    clip.swarmAccentColor !== undefined ||
    clip.crtScanlines !== undefined ||
    clip.crtGlitchAmount !== undefined ||
    clip.crtCurvature !== undefined ||
    clip.crtRgbShift !== undefined ||
    clip.teslaLayout !== undefined ||
    clip.teslaCount !== undefined ||
    clip.teslaJitter !== undefined ||
    clip.teslaSpeed !== undefined ||
    clip.teslaPrimaryColor !== undefined ||
    clip.teslaAccentColor !== undefined ||
    clip.spectrumStyle !== undefined ||
    clip.spectrumBarCount !== undefined ||
    clip.spectrumPeakHold !== undefined ||
    clip.spectrumGlow !== undefined ||
    clip.spectrumPosY !== undefined ||
    clip.spectrumHeight !== undefined ||
    clip.spectrumWidth !== undefined ||
    clip.spectrumPrimaryColor !== undefined ||
    clip.spectrumAccentColor !== undefined ||
    clip.vuStyle !== undefined ||
    clip.vuLayout !== undefined ||
    clip.vuPeakHold !== undefined ||
    clip.vuScale !== undefined ||
    clip.vuPosX !== undefined ||
    clip.vuPosY !== undefined ||
    clip.vuPrimaryColor !== undefined ||
    clip.vuAccentColor !== undefined ||
    clip.waveformStyle !== undefined ||
    clip.waveformThickness !== undefined ||
    clip.waveformGlow !== undefined ||
    clip.waveformPosX !== undefined ||
    clip.waveformPosY !== undefined ||
    clip.waveformHeight !== undefined ||
    clip.waveformWidth !== undefined ||
    clip.waveformPrimaryColor !== undefined ||
    clip.waveformAccentColor !== undefined ||
    clip.cityStyle !== undefined ||
    clip.cityFlightMode !== undefined ||
    clip.citySpeed !== undefined ||
    clip.cityDensity !== undefined ||
    clip.cityBuildingHeight !== undefined ||
    clip.cityStreetWidth !== undefined ||
    clip.cityAudioPulse !== undefined ||
    clip.cityTraffic !== undefined ||
    clip.cityTrafficHand !== undefined ||
    clip.cityTrafficDensity !== undefined ||
    clip.cityTrafficColorRandom !== undefined ||
    clip.cityPrimaryColor !== undefined ||
    clip.cityAccentColor !== undefined ||
    clip.cityCompanionEffect !== undefined ||
    clip.cityCompanionModelId !== undefined ||
    clip.cityCompanionScale !== undefined ||
    clip.cityCompanionDistance !== undefined ||
    clip.cityTurnBeats !== undefined ||
    clip.cityTurnDirection !== undefined ||
    clip.cityReverse !== undefined ||
    clip.cityPulseBeats !== undefined ||
    clip.cityCloudSky !== undefined ||
    clip.doomMazeStyle !== undefined ||
    clip.doomMazeSpeed !== undefined ||
    clip.doomMazeDoorFreq !== undefined ||
    clip.doomMazeRoomRatio !== undefined ||
    clip.doomMazeOutdoorRatio !== undefined ||
    clip.doomMazeHeadBob !== undefined ||
    clip.doomMazeHeadBobEnabled !== undefined ||
    clip.doomMazeHeadBobBeatSync !== undefined ||
    clip.doomMazeAudioPulse !== undefined ||
    clip.doomMazeSeed !== undefined ||
    clip.doomMazePrimaryColor !== undefined ||
    clip.doomMazeAccentColor !== undefined ||
    clip.doomMazeWallScreenFreq !== undefined ||
    clip.doomMazeWallSpectrum !== undefined ||
    clip.doomMazeWallVu !== undefined ||
    clip.doomMazeWallWaveform !== undefined ||
    clip.doomMazeWallScroller !== undefined ||
    clip.doomMazeWallScrollerText !== undefined ||
    clip.doomMazeWallLightMode !== undefined ||
    clip.doomMazeWallLightRate !== undefined ||
    clip.doomMazeWallColorCycle !== undefined ||
    clip.doomMazeWallColorCycleSpeed !== undefined ||
    clip.cloudStorminess !== undefined ||
    clip.cloudSpeed !== undefined ||
    clip.cloudDensity !== undefined ||
    clip.cloudRain !== undefined ||
    clip.cloudLightning !== undefined ||
    clip.cloudTurbulence !== undefined ||
    clip.cloudFlightMode !== undefined ||
    clip.cloudGapSeek !== undefined ||
    clip.cloudColor !== undefined ||
    clip.cloudLightningColor !== undefined ||
    clip.cloudCitySkyLink !== undefined ||
    clip.cloudSunElevation !== undefined ||
    clip.milkdropPresetId !== undefined ||
    clip.milkdropAutoCycle !== undefined ||
    clip.milkdropCycleSeconds !== undefined ||
    clip.milkdropBlendSeconds !== undefined ||
    clip.milkdropBlendMode !== undefined ||
    clip.milkdropScale !== undefined ||
    clip.milkdropDistance !== undefined ||
    clip.milkdropSpeed !== undefined ||
    clip.imageWarpImageId !== undefined ||
    clip.imageWarpMode !== undefined ||
    clip.imageWarpColorMode !== undefined ||
    clip.imageWarpColorCycleSpeed !== undefined ||
    clip.imageWarpKaleidoSegments !== undefined ||
    clip.imageWarpWarpAmount !== undefined ||
    clip.imageWarpZoomSpeed !== undefined ||
    clip.imageWarpSpinSpeed !== undefined ||
    clip.imageWarpBeatRipple !== undefined ||
    clip.imageWarpRgbSplit !== undefined ||
    clip.imageWarpReliefHeight !== undefined ||
    clip.imageWarpReliefTilt !== undefined ||
    clip.imageWarpWireframe !== undefined ||
    clip.imageWarpBlendMode !== undefined ||
    clip.imageWarpLumaKey !== undefined ||
    clip.imageWarpScale !== undefined ||
    clip.imageWarpDistance !== undefined ||
    clip.imageWarpAutoCycle !== undefined ||
    clip.imageWarpBeatSwitch !== undefined ||
    clip.imageWarpCycleSeconds !== undefined ||
    clip.imageWarpBlendSeconds !== undefined ||
    clip.imageWarpShowcase !== undefined ||
    clip.imageWarpShowcaseHold !== undefined ||
    clip.imageWarpShowcaseStepSeconds !== undefined ||
    (clip.imageWarpShowcaseModes?.length ?? 0) > 0 ||
    clip.neonArtStyle !== undefined ||
    clip.neonArtPalette !== undefined ||
    clip.neonArtSpeed !== undefined ||
    clip.neonArtComplexity !== undefined ||
    clip.neonArtHdrGlow !== undefined ||
    clip.neonArtColorShift !== undefined ||
    clip.neonArtContrast !== undefined ||
    clip.neonArtBlendMode !== undefined ||
    clip.neonArtScale !== undefined ||
    clip.neonArtDistance !== undefined ||
    clip.neonArtAutoCycle !== undefined ||
    clip.neonArtCycleSeconds !== undefined ||
    clip.neonArtBlendSeconds !== undefined ||
    clip.neonArtPrimaryColor !== undefined ||
    clip.neonArtAccentColor !== undefined ||
    hasActiveParamAnimations(clip) ||
    hasActiveClipPostFx(clip.postFx) ||
    (clip.markerTriggerIds?.length ?? 0) > 0 ||
    clip.markerTriggerAction !== undefined ||
    Boolean(clip.muted)
  );
}

export function hasActiveParamAnimations(clip: TimelineEffectClip): boolean {
  if (!clip.paramAnimations) return false;
  return Object.values(clip.paramAnimations).some((cfg) => Boolean(cfg?.enabled));
}

export function hasActiveParamKeyframes(clip: TimelineEffectClip): boolean {
  if ((clip.tunnelColorKeyframes?.length ?? 0) > 0) return true;
  if (!clip.paramAnimations) return false;
  return Object.values(clip.paramAnimations).some(
    (cfg) => Boolean(cfg?.enabled) && cfg?.pattern === 'keyframes' && (cfg.keyframes?.length ?? 0) > 0,
  );
}

export function getClipParamKeyframeTimes(clip: TimelineEffectClip): number[] {
  const rawTimes: number[] = [];
  if (clip.tunnelColorKeyframes?.length) {
    for (const kf of clip.tunnelColorKeyframes) {
      if (Number.isFinite(kf.time)) {
        rawTimes.push(Math.max(0, Math.min(100, kf.time)));
      }
    }
  }
  if (clip.paramAnimations) {
    for (const cfg of Object.values(clip.paramAnimations)) {
      if (!cfg?.enabled || cfg.pattern !== 'keyframes' || !cfg.keyframes?.length) continue;
      for (const kf of cfg.keyframes) {
        if (Number.isFinite(kf.time)) {
          rawTimes.push(Math.max(0, Math.min(100, kf.time)));
        }
      }
    }
  }
  if (rawTimes.length === 0) return [];
  rawTimes.sort((a, b) => a - b);
  const deduped: number[] = [rawTimes[0]];
  for (let i = 1; i < rawTimes.length; i++) {
    if (rawTimes[i] - deduped[deduped.length - 1] >= 0.35) {
      deduped.push(rawTimes[i]);
    }
  }
  return deduped;
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : cleaned;
  const num = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(num)) return [0, 240, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpHexColor(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = parseHexRgb(a);
  const [br, bg, bb] = parseHexRgb(b);
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export function evaluateTunnelColorKeyframes(
  keyframes: TunnelColorKeyframe[],
  progress01: number,
): {
  colorMode: TunnelColorMode;
  primaryColor: string;
  accentColor: string;
  wallBaseColor: string;
  hueShift: number;
} | null {
  if (!keyframes || keyframes.length === 0) return null;
  const pct = Math.max(0, Math.min(1, progress01)) * 100;
  const sorted =
    keyframes.length === 1 ? keyframes : [...keyframes].sort((a, b) => a.time - b.time);

  if (sorted.length === 1 || pct <= sorted[0].time) {
    const k = sorted[0];
    return {
      colorMode: k.colorMode,
      primaryColor: k.primaryColor,
      accentColor: k.accentColor,
      wallBaseColor: k.wallBaseColor,
      hueShift: k.hueShift,
    };
  }
  const last = sorted[sorted.length - 1];
  if (pct >= last.time) {
    return {
      colorMode: last.colorMode,
      primaryColor: last.primaryColor,
      accentColor: last.accentColor,
      wallBaseColor: last.wallBaseColor,
      hueShift: last.hueShift,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (pct >= a.time && pct <= b.time) {
      const span = b.time - a.time;
      if (span <= 0.0001 || a.easing === 'step') {
        return {
          colorMode: a.colorMode,
          primaryColor: a.primaryColor,
          accentColor: a.accentColor,
          wallBaseColor: a.wallBaseColor,
          hueShift: a.hueShift,
        };
      }
      let u = (pct - a.time) / span;
      if ((a.easing ?? 'smooth') === 'smooth') {
        u = u * u * (3 - 2 * u);
      }
      return {
        colorMode: u < 0.5 ? a.colorMode : b.colorMode,
        primaryColor: lerpHexColor(a.primaryColor, b.primaryColor, u),
        accentColor: lerpHexColor(a.accentColor, b.accentColor, u),
        wallBaseColor: lerpHexColor(a.wallBaseColor, b.wallBaseColor, u),
        hueShift: a.hueShift + (b.hueShift - a.hueShift) * u,
      };
    }
  }
  return {
    colorMode: last.colorMode,
    primaryColor: last.primaryColor,
    accentColor: last.accentColor,
    wallBaseColor: last.wallBaseColor,
    hueShift: last.hueShift,
  };
}

export function evaluateParamKeyframes(
  keyframes: ParamKeyframe[],
  progress01: number,
  fallbackValue: number,
  isInteger?: boolean,
): number {
  if (!keyframes || keyframes.length === 0) {
    return isInteger ? Math.round(fallbackValue) : fallbackValue;
  }
  const pct = Math.max(0, Math.min(1, progress01)) * 100;
  const sorted =
    keyframes.length === 1 ? keyframes : [...keyframes].sort((a, b) => a.time - b.time);

  let value = sorted[0].value;
  if (pct <= sorted[0].time) {
    value = sorted[0].value;
  } else if (pct >= sorted[sorted.length - 1].time) {
    value = sorted[sorted.length - 1].value;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (pct >= a.time && pct <= b.time) {
        const span = b.time - a.time;
        if (span <= 0.0001 || a.easing === 'step') {
          value = a.value;
        } else {
          let u = (pct - a.time) / span;
          if ((a.easing ?? 'smooth') === 'smooth') {
            u = u * u * (3 - 2 * u);
          }
          value = a.value + (b.value - a.value) * u;
        }
        break;
      }
    }
  }
  return isInteger ? Math.round(value) : value;
}

export function evaluateSliderAnimation(
  cfg: SliderAnimationConfig,
  progress01: number,
): number {
  if (cfg.pattern === 'keyframes' && cfg.keyframes && cfg.keyframes.length > 0) {
    return evaluateParamKeyframes(cfg.keyframes, progress01, cfg.from, cfg.isInteger);
  }
  const t = Math.max(0, Math.min(1, progress01));
  const cycles = Math.max(0.25, Number.isFinite(cfg.cycles) ? cfg.cycles : 1);
  let u = t;
  if (cfg.pattern === 'sine') {
    u = 0.5 - 0.5 * Math.cos(t * cycles * Math.PI * 2);
  } else if (cfg.pattern === 'triangle') {
    const rawPhase = (t * cycles) % 1;
    const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
    u = 1 - Math.abs(phase * 2 - 1);
  } else if (cfg.pattern === 'pulse') {
    const wave = 0.5 - 0.5 * Math.cos(t * cycles * Math.PI * 2);
    u = wave * wave;
  }
  const value = cfg.from + (cfg.to - cfg.from) * u;
  return cfg.isInteger ? Math.round(value) : value;
}

export function resolveAnimatedClip(
  clip: TimelineEffectClip,
  progress01: number,
): TimelineEffectClip {
  const anims = clip.paramAnimations;
  const colorKfs = clip.tunnelColorKeyframes;
  if (!anims && (!colorKfs || colorKfs.length === 0)) return clip;
  let resolved: TimelineEffectClip | null = null;
  let postFxCloned = false;
  const clonedPostFxSections: Partial<Record<PostFxEffectKey, boolean>> = {};

  if (colorKfs && colorKfs.length > 0) {
    const evalColor = evaluateTunnelColorKeyframes(colorKfs, progress01);
    if (evalColor) {
      resolved = {
        ...clip,
        tunnelColorMode: evalColor.colorMode,
        tunnelPrimaryColor: evalColor.primaryColor,
        tunnelAccentColor: evalColor.accentColor,
        tunnelWallBaseColor: evalColor.wallBaseColor,
        tunnelHueShift: evalColor.hueShift,
      };
    }
  }

  if (anims) {
    for (const key in anims) {
      const cfg = anims[key];
      if (!cfg || !cfg.enabled) continue;
      if (!resolved) {
        resolved = { ...clip };
      }
      const evaluated = evaluateSliderAnimation(cfg, progress01);
      const postFxMatch = /^postFx\.(bloomGlow|warpAberration|crtGlitch)\.([a-zA-Z0-9_]+)$/.exec(key);
      if (postFxMatch) {
        const fxKey = postFxMatch[1] as PostFxEffectKey;
        const field = postFxMatch[2];
        const existingSection = resolved.postFx?.[fxKey];
        if (existingSection?.enabled) {
          if (!postFxCloned) {
            resolved.postFx = { ...resolved.postFx };
            postFxCloned = true;
          }
          if (!clonedPostFxSections[fxKey]) {
            (resolved.postFx as Record<string, unknown>)[fxKey] = { ...existingSection };
            clonedPostFxSections[fxKey] = true;
          }
          ((resolved.postFx as Record<string, Record<string, unknown>>)[fxKey])[field] = evaluated;
        }
        continue;
      }
      const shockInstMatch = /^(shockwaveAngle|shockwaveTilt|shockwaveYaw)_(\d+)$/.exec(key);
      if (shockInstMatch) {
        const field = shockInstMatch[1];
        const slotIdx = parseInt(shockInstMatch[2], 10);
        if (slotIdx >= 0 && slotIdx < MAX_NUP_INSTANCES) {
          const arrKey =
            field === 'shockwaveAngle'
              ? 'shockwaveAngles'
              : field === 'shockwaveTilt'
                ? 'shockwaveTilts'
                : 'shockwaveYaws';
          const baseVal =
            field === 'shockwaveAngle'
              ? (resolved.shockwaveAngle ?? 0)
              : field === 'shockwaveTilt'
                ? (resolved.shockwaveTilt ?? 0)
                : (resolved.shockwaveYaw ?? 0);
          const nextArr = [...(resolved[arrKey] ?? [])];
          for (let k = 0; k <= slotIdx; k++) {
            if (nextArr[k] === undefined) nextArr[k] = baseVal;
          }
          nextArr[slotIdx] = evaluated;
          resolved[arrKey] = nextArr;
        }
      } else {
        (resolved as unknown as Record<string, unknown>)[key] = evaluated;
        if (key === 'tunnelWallRotationSpeed') {
          resolved.tunnelWallRotation = true;
        }
      }
    }
  }
  return resolved ?? clip;
}

export type EffectLayerOverridesMap = Partial<Record<EffectLayerKey, EffectLayerRuntimeOverride>>;

export const DEFAULT_EFFECT_SENSITIVITY = 1.2;

export type EffectSensitivitiesMap = Partial<Record<EffectLayerKey, number>>;

export interface EffectTrackMeta {
  key: EffectLayerKey;
  label: string;
  shortLabel: string;
  category: 'Geometry' | 'Space' | 'Reactive' | 'Post-FX' | 'Overlay' | 'Retro Amiga' | 'Modern FX';
  barActiveClass: string;
  barInactiveClass: string;
  handleClass: string;
  textClass: string;
  dotClass: string;
}

export const EFFECT_TRACK_ORDER: EffectLayerKey[] = [
  'tunnel',
  'tunnelRings',
  'warpPortals',
  'plane3d',
  'cityFlythrough',
  'doomMaze',
  'vectorModels',
  'robotDj',
  'spikeBall',
  'boingBall',
  'copperBars',
  'vectorBobs',
  'plasmaField',
  'glenzVectors',
  'laserBeams',
  'fractalCore',
  'particleSwarm',
  'teslaArcs',
  'milkdrop',
  'imageWarp',
  'neonArt',
  'starfield',
  'milkyWaySky',
  'nebulaClouds',
  'cloudFlythrough',
  'speedStreaks',
  'bassShockwaves',
  'bloomGlow',
  'warpAberration',
  'crtGlitch',
  'spectrumAnalyzer',
  'vuMeters',
  'waveformAnalyzer',
  'amigaScroller',
];

export const EFFECT_TRACK_META: Record<EffectLayerKey, EffectTrackMeta> = {
  tunnel: {
    key: 'tunnel',
    label: 'Hyperspace Tunnel Walls',
    shortLabel: 'Tunnel Walls',
    category: 'Geometry',
    barActiveClass: 'bg-cyan-500/30 border border-cyan-400/70',
    barInactiveClass: 'bg-cyan-500/12 border border-cyan-500/30',
    handleClass: 'bg-cyan-300 hover:bg-cyan-200',
    textClass: 'text-cyan-100',
    dotClass: 'bg-cyan-400',
  },
  tunnelRings: {
    key: 'tunnelRings',
    label: 'Tunnel Light Rings',
    shortLabel: 'Light Rings',
    category: 'Geometry',
    barActiveClass: 'bg-sky-500/30 border border-sky-400/70',
    barInactiveClass: 'bg-sky-500/12 border border-sky-500/30',
    handleClass: 'bg-sky-300 hover:bg-sky-200',
    textClass: 'text-sky-100',
    dotClass: 'bg-sky-400',
  },
  warpPortals: {
    key: 'warpPortals',
    label: 'Distant Warp Portals',
    shortLabel: 'Warp Portals',
    category: 'Geometry',
    barActiveClass: 'bg-fuchsia-500/30 border border-fuchsia-400/70',
    barInactiveClass: 'bg-fuchsia-500/12 border border-fuchsia-500/30',
    handleClass: 'bg-fuchsia-300 hover:bg-fuchsia-200',
    textClass: 'text-fuchsia-100',
    dotClass: 'bg-fuchsia-400',
  },
  plane3d: {
    key: 'plane3d',
    label: '3D Horizon Plane',
    shortLabel: '3D Plane',
    category: 'Geometry',
    barActiveClass: 'bg-blue-500/30 border border-blue-400/70',
    barInactiveClass: 'bg-blue-500/12 border border-blue-500/30',
    handleClass: 'bg-blue-300 hover:bg-blue-200',
    textClass: 'text-blue-100',
    dotClass: 'bg-blue-400',
  },
  cityFlythrough: {
    key: 'cityFlythrough',
    label: '3D Procedural City Flythrough',
    shortLabel: '3D City',
    category: 'Geometry',
    barActiveClass: 'bg-indigo-500/30 border border-indigo-400/70',
    barInactiveClass: 'bg-indigo-500/12 border border-indigo-500/30',
    handleClass: 'bg-indigo-300 hover:bg-indigo-200',
    textClass: 'text-indigo-100',
    dotClass: 'bg-indigo-400',
  },
  doomMaze: {
    key: 'doomMaze',
    label: '3D Maze',
    shortLabel: '3D Maze',
    category: 'Geometry',
    barActiveClass: 'bg-amber-600/30 border border-amber-400/70',
    barInactiveClass: 'bg-amber-600/12 border border-amber-500/30',
    handleClass: 'bg-amber-300 hover:bg-amber-200',
    textClass: 'text-amber-100',
    dotClass: 'bg-amber-400',
  },
  vectorModels: {
    key: 'vectorModels',
    label: '3D Vector Models',
    shortLabel: '3D Vectors',
    category: 'Geometry',
    barActiveClass: 'bg-lime-500/30 border border-lime-400/70',
    barInactiveClass: 'bg-lime-500/12 border border-lime-500/30',
    handleClass: 'bg-lime-300 hover:bg-lime-200',
    textClass: 'text-lime-100',
    dotClass: 'bg-lime-400',
  },
  robotDj: {
    key: 'robotDj',
    label: '3D Robot DJ',
    shortLabel: 'Robot DJ',
    category: 'Geometry',
    barActiveClass: 'bg-cyan-500/30 border border-cyan-400/70',
    barInactiveClass: 'bg-cyan-500/12 border border-cyan-500/30',
    handleClass: 'bg-cyan-300 hover:bg-cyan-200',
    textClass: 'text-cyan-100',
    dotClass: 'bg-cyan-400',
  },
  spikeBall: {
    key: 'spikeBall',
    label: 'Audio Spike Ball',
    shortLabel: 'Spike Ball',
    category: 'Reactive',
    barActiveClass: 'bg-pink-500/30 border border-pink-400/70',
    barInactiveClass: 'bg-pink-500/12 border border-pink-500/30',
    handleClass: 'bg-pink-300 hover:bg-pink-200',
    textClass: 'text-pink-100',
    dotClass: 'bg-pink-400',
  },
  boingBall: {
    key: 'boingBall',
    label: '3D Amiga Boing Ball',
    shortLabel: 'Boing Ball',
    category: 'Retro Amiga',
    barActiveClass: 'bg-red-500/30 border border-red-400/70',
    barInactiveClass: 'bg-red-500/12 border border-red-500/30',
    handleClass: 'bg-red-300 hover:bg-red-200',
    textClass: 'text-red-100',
    dotClass: 'bg-red-400',
  },
  copperBars: {
    key: 'copperBars',
    label: 'Raster Copper Bars',
    shortLabel: 'Copper Bars',
    category: 'Retro Amiga',
    barActiveClass: 'bg-amber-500/30 border border-amber-400/70',
    barInactiveClass: 'bg-amber-500/12 border border-amber-500/30',
    handleClass: 'bg-amber-300 hover:bg-amber-200',
    textClass: 'text-amber-100',
    dotClass: 'bg-amber-400',
  },
  vectorBobs: {
    key: 'vectorBobs',
    label: 'Unlimited Vector Bobs',
    shortLabel: 'Vector Bobs',
    category: 'Retro Amiga',
    barActiveClass: 'bg-orange-500/30 border border-orange-400/70',
    barInactiveClass: 'bg-orange-500/12 border border-orange-500/30',
    handleClass: 'bg-orange-300 hover:bg-orange-200',
    textClass: 'text-orange-100',
    dotClass: 'bg-orange-400',
  },
  plasmaField: {
    key: 'plasmaField',
    label: 'Rotozoomer / Plasma Wall',
    shortLabel: 'Plasma Wall',
    category: 'Retro Amiga',
    barActiveClass: 'bg-fuchsia-500/30 border border-fuchsia-400/70',
    barInactiveClass: 'bg-fuchsia-500/12 border border-fuchsia-500/30',
    handleClass: 'bg-fuchsia-300 hover:bg-fuchsia-200',
    textClass: 'text-fuchsia-100',
    dotClass: 'bg-fuchsia-400',
  },
  glenzVectors: {
    key: 'glenzVectors',
    label: 'Glenz Crystal Vectors',
    shortLabel: 'Glenz Vectors',
    category: 'Retro Amiga',
    barActiveClass: 'bg-sky-500/30 border border-sky-400/70',
    barInactiveClass: 'bg-sky-500/12 border border-sky-500/30',
    handleClass: 'bg-sky-300 hover:bg-sky-200',
    textClass: 'text-sky-100',
    dotClass: 'bg-sky-400',
  },
  laserBeams: {
    key: 'laserBeams',
    label: 'Volumetric Laser Show',
    shortLabel: 'Laser Beams',
    category: 'Modern FX',
    barActiveClass: 'bg-emerald-500/30 border border-emerald-400/70',
    barInactiveClass: 'bg-emerald-500/12 border border-emerald-500/30',
    handleClass: 'bg-emerald-300 hover:bg-emerald-200',
    textClass: 'text-emerald-100',
    dotClass: 'bg-emerald-400',
  },
  fractalCore: {
    key: 'fractalCore',
    label: '3D Raymarched Fractal Core',
    shortLabel: 'Fractal Core',
    category: 'Modern FX',
    barActiveClass: 'bg-violet-500/30 border border-violet-400/70',
    barInactiveClass: 'bg-violet-500/12 border border-violet-500/30',
    handleClass: 'bg-violet-300 hover:bg-violet-200',
    textClass: 'text-violet-100',
    dotClass: 'bg-violet-400',
  },
  particleSwarm: {
    key: 'particleSwarm',
    label: 'Curl-Noise Particle Swarm',
    shortLabel: 'Particle Swarm',
    category: 'Modern FX',
    barActiveClass: 'bg-teal-500/30 border border-teal-400/70',
    barInactiveClass: 'bg-teal-500/12 border border-teal-500/30',
    handleClass: 'bg-teal-300 hover:bg-teal-200',
    textClass: 'text-teal-100',
    dotClass: 'bg-teal-400',
  },
  crtGlitch: {
    key: 'crtGlitch',
    label: 'Cyber-Glitch & CRT Post-FX',
    shortLabel: 'CRT Glitch',
    category: 'Post-FX',
    barActiveClass: 'bg-rose-500/30 border border-rose-400/70',
    barInactiveClass: 'bg-rose-500/12 border border-rose-500/30',
    handleClass: 'bg-rose-300 hover:bg-rose-200',
    textClass: 'text-rose-100',
    dotClass: 'bg-rose-400',
  },
  teslaArcs: {
    key: 'teslaArcs',
    label: 'Audio Tesla Lightning Arcs',
    shortLabel: 'Tesla Arcs',
    category: 'Modern FX',
    barActiveClass: 'bg-cyan-500/30 border border-cyan-400/70',
    barInactiveClass: 'bg-cyan-500/12 border border-cyan-500/30',
    handleClass: 'bg-cyan-300 hover:bg-cyan-200',
    textClass: 'text-cyan-100',
    dotClass: 'bg-cyan-400',
  },
  milkdrop: {
    key: 'milkdrop',
    label: 'Winamp MilkDrop 2 Visualizer',
    shortLabel: 'MilkDrop 2',
    category: 'Modern FX',
    barActiveClass: 'bg-fuchsia-500/30 border border-fuchsia-400/70',
    barInactiveClass: 'bg-fuchsia-500/12 border border-fuchsia-500/30',
    handleClass: 'bg-fuchsia-300 hover:bg-fuchsia-200',
    textClass: 'text-fuchsia-100',
    dotClass: 'bg-fuchsia-400',
  },
  imageWarp: {
    key: 'imageWarp',
    label: 'Fractal / Image Warp',
    shortLabel: 'Image Warp',
    category: 'Modern FX',
    barActiveClass: 'bg-pink-500/30 border border-pink-400/70',
    barInactiveClass: 'bg-pink-500/12 border border-pink-500/30',
    handleClass: 'bg-pink-300 hover:bg-pink-200',
    textClass: 'text-pink-100',
    dotClass: 'bg-pink-400',
  },
  neonArt: {
    key: 'neonArt',
    label: 'Neon Art HDR Showcase',
    shortLabel: 'Neon Art HDR',
    category: 'Modern FX',
    barActiveClass: 'bg-fuchsia-500/35 border border-cyan-400/75',
    barInactiveClass: 'bg-fuchsia-500/15 border border-fuchsia-500/35',
    handleClass: 'bg-cyan-300 hover:bg-cyan-200',
    textClass: 'text-fuchsia-100',
    dotClass: 'bg-fuchsia-400',
  },
  starfield: {
    key: 'starfield',
    label: '3D Starfield',
    shortLabel: '3D Starfield',
    category: 'Space',
    barActiveClass: 'bg-indigo-500/30 border border-indigo-400/70',
    barInactiveClass: 'bg-indigo-500/12 border border-indigo-500/30',
    handleClass: 'bg-indigo-300 hover:bg-indigo-200',
    textClass: 'text-indigo-100',
    dotClass: 'bg-indigo-400',
  },
  milkyWaySky: {
    key: 'milkyWaySky',
    label: 'Milky Way Sky',
    shortLabel: 'Milky Way',
    category: 'Space',
    barActiveClass: 'bg-violet-500/30 border border-violet-400/70',
    barInactiveClass: 'bg-violet-500/12 border border-violet-500/30',
    handleClass: 'bg-violet-300 hover:bg-violet-200',
    textClass: 'text-violet-100',
    dotClass: 'bg-violet-400',
  },
  nebulaClouds: {
    key: 'nebulaClouds',
    label: 'Cosmic Nebula Clouds',
    shortLabel: 'Nebulae',
    category: 'Space',
    barActiveClass: 'bg-purple-500/30 border border-purple-400/70',
    barInactiveClass: 'bg-purple-500/12 border border-purple-500/30',
    handleClass: 'bg-purple-300 hover:bg-purple-200',
    textClass: 'text-purple-100',
    dotClass: 'bg-purple-400',
  },
  cloudFlythrough: {
    key: 'cloudFlythrough',
    label: '3D Cloud & Storm Flythrough',
    shortLabel: 'Cloud Flight',
    category: 'Space',
    barActiveClass: 'bg-sky-400/30 border border-sky-300/70',
    barInactiveClass: 'bg-sky-400/12 border border-sky-400/30',
    handleClass: 'bg-sky-200 hover:bg-white',
    textClass: 'text-sky-100',
    dotClass: 'bg-sky-300',
  },
  speedStreaks: {
    key: 'speedStreaks',
    label: 'Warp Speed Streaks',
    shortLabel: 'Speed Streaks',
    category: 'Reactive',
    barActiveClass: 'bg-emerald-500/30 border border-emerald-400/70',
    barInactiveClass: 'bg-emerald-500/12 border border-emerald-500/30',
    handleClass: 'bg-emerald-300 hover:bg-emerald-200',
    textClass: 'text-emerald-100',
    dotClass: 'bg-emerald-400',
  },
  bassShockwaves: {
    key: 'bassShockwaves',
    label: 'Bass Shockwaves',
    shortLabel: 'Shockwaves',
    category: 'Reactive',
    barActiveClass: 'bg-rose-500/30 border border-rose-400/70',
    barInactiveClass: 'bg-rose-500/12 border border-rose-500/30',
    handleClass: 'bg-rose-300 hover:bg-rose-200',
    textClass: 'text-rose-100',
    dotClass: 'bg-rose-400',
  },
  bloomGlow: {
    key: 'bloomGlow',
    label: 'Neon Bloom Glow',
    shortLabel: 'Bloom Glow',
    category: 'Post-FX',
    barActiveClass: 'bg-amber-500/30 border border-amber-400/70',
    barInactiveClass: 'bg-amber-500/12 border border-amber-500/30',
    handleClass: 'bg-amber-300 hover:bg-amber-200',
    textClass: 'text-amber-100',
    dotClass: 'bg-amber-400',
  },
  warpAberration: {
    key: 'warpAberration',
    label: 'Warp Aberration',
    shortLabel: 'Aberration',
    category: 'Post-FX',
    barActiveClass: 'bg-teal-500/30 border border-teal-400/70',
    barInactiveClass: 'bg-teal-500/12 border border-teal-500/30',
    handleClass: 'bg-teal-300 hover:bg-teal-200',
    textClass: 'text-teal-100',
    dotClass: 'bg-teal-400',
  },
  amigaScroller: {
    key: 'amigaScroller',
    label: 'Demo Scroller / Caption',
    shortLabel: 'Scroller',
    category: 'Overlay',
    barActiveClass: 'bg-orange-500/30 border border-orange-400/70',
    barInactiveClass: 'bg-orange-500/12 border border-orange-500/30',
    handleClass: 'bg-orange-300 hover:bg-orange-200',
    textClass: 'text-orange-100',
    dotClass: 'bg-orange-400',
  },
  spectrumAnalyzer: {
    key: 'spectrumAnalyzer',
    label: 'Spectrum Analyser',
    shortLabel: 'Spectrum',
    category: 'Overlay',
    barActiveClass: 'bg-cyan-500/30 border border-cyan-400/70',
    barInactiveClass: 'bg-cyan-500/12 border border-cyan-500/30',
    handleClass: 'bg-cyan-300 hover:bg-cyan-200',
    textClass: 'text-cyan-100',
    dotClass: 'bg-cyan-400',
  },
  vuMeters: {
    key: 'vuMeters',
    label: 'VU Meters',
    shortLabel: 'VU Meters',
    category: 'Overlay',
    barActiveClass: 'bg-yellow-500/30 border border-yellow-400/70',
    barInactiveClass: 'bg-yellow-500/12 border border-yellow-500/30',
    handleClass: 'bg-yellow-300 hover:bg-yellow-200',
    textClass: 'text-yellow-100',
    dotClass: 'bg-yellow-400',
  },
  waveformAnalyzer: {
    key: 'waveformAnalyzer',
    label: 'Waveform Analyser',
    shortLabel: 'Waveform',
    category: 'Overlay',
    barActiveClass: 'bg-emerald-500/30 border border-emerald-400/70',
    barInactiveClass: 'bg-emerald-500/12 border border-emerald-500/30',
    handleClass: 'bg-emerald-300 hover:bg-emerald-200',
    textClass: 'text-emerald-100',
    dotClass: 'bg-emerald-400',
  },
};

export interface GpuProfile {
  tier: GpuTier;
  tierLabel: string;
  rendererName: string;
  vendorName: string;
  isSoftware: boolean;
  webglVersion: 0 | 1 | 2;
  maxTextureSize: number;
  maxSamples: number;
  cpuCores: number;
  deviceMemoryGb: number | null;
  recommendedEffects: VisualEffectsConfig;
}

export const TUNNEL_TEXTURE_STYLE_OPTIONS: { id: TunnelTextureStyle; label: string }[] = [
  { id: 'hex', label: 'Hex Hull' },
  { id: 'circuit', label: 'Circuit' },
  { id: 'carbon', label: 'Carbon' },
];

export type VisualEnvironmentKey = 'tunnel' | 'universe' | 'starfield';

export interface EnvironmentSettings {
  theme: ThemeId;
  sensitivity: number;
  effects: VisualEffectsConfig;
}

export type EnvironmentSettingsMap = Record<VisualEnvironmentKey, EnvironmentSettings>;

export const VISUAL_ENVIRONMENT_META: Record<
  VisualEnvironmentKey,
  { label: string; shortLabel: string; accentClass: string; activeTabClass: string }
> = {
  tunnel: {
    label: 'Hyperspace Tunnel',
    shortLabel: 'Tunnel',
    accentClass: 'text-cyan-300',
    activeTabClass: 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50',
  },
  universe: {
    label: 'Open Universe',
    shortLabel: 'Universe',
    accentClass: 'text-fuchsia-300',
    activeTabClass: 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/50',
  },
  starfield: {
    label: 'Starfield Cruise',
    shortLabel: 'Starfield',
    accentClass: 'text-indigo-300',
    activeTabClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50',
  },
};

export function resolveActiveEnvironment(
  journeyMode: JourneyMode,
  visualState: VisualState,
): VisualEnvironmentKey {
  if (journeyMode === 'starfield') return 'starfield';
  if (visualState === 'BREAKDOWN') return 'universe';
  return 'tunnel';
}

export function createDefaultEnvironmentSettings(
  recommendedEffects: VisualEffectsConfig,
): EnvironmentSettingsMap {
  return {
    tunnel: {
      theme: 'cyberpunk',
      sensitivity: 1.2,
      effects: {
        ...recommendedEffects,
        warpPortals: false,
        nebulaClouds: false,
      },
    },
    universe: {
      theme: 'cosmic',
      sensitivity: 1.2,
      effects: {
        ...recommendedEffects,
        tunnel: false,
        tunnelRings: false,
      },
    },
    starfield: {
      theme: 'deepspace',
      sensitivity: 1.2,
      effects: {
        ...recommendedEffects,
        tunnel: false,
        tunnelRings: false,
        warpPortals: false,
      },
    },
  };
}
export interface ProjectAutoTimelineConfig {
  randomness: number;
  trackCount: 1 | 2 | 3 | 4;
  allowCompleteGaps: boolean;
}

export interface ProjectTimelineSettings {
  snapToBeats: boolean;
  beatInterval: 1 | 2 | 4 | 8 | 16 | 32;
  zoom: number;
}

export interface ProjectVideoExportSettings {
  fps: 30 | 60;
  resolution: 'viewport' | '720p' | '1080p' | '4k';
  mode: 'full' | 'live';
}

export function cloneTimelineEffectClip(
  clip: TimelineEffectClip,
  overrides?: Partial<TimelineEffectClip>,
  regenerateKeyframeIds = false,
): TimelineEffectClip {
  const clonedPostFx: ClipPostFxSettings | undefined = clip.postFx
    ? {
        bloomGlow: clip.postFx.bloomGlow ? { ...clip.postFx.bloomGlow } : undefined,
        warpAberration: clip.postFx.warpAberration
          ? { ...clip.postFx.warpAberration }
          : undefined,
        crtGlitch: clip.postFx.crtGlitch ? { ...clip.postFx.crtGlitch } : undefined,
      }
    : undefined;

  return {
    ...clip,
    ringMorphShapes: clip.ringMorphShapes ? [...clip.ringMorphShapes] : undefined,
    streakCustomColors: clip.streakCustomColors ? [...clip.streakCustomColors] : undefined,
    shockwaveBands: clip.shockwaveBands ? [...clip.shockwaveBands] : undefined,
    shockwaveAngles: clip.shockwaveAngles ? [...clip.shockwaveAngles] : undefined,
    shockwaveTilts: clip.shockwaveTilts ? [...clip.shockwaveTilts] : undefined,
    shockwaveYaws: clip.shockwaveYaws ? [...clip.shockwaveYaws] : undefined,
    spikeBallBands: clip.spikeBallBands ? [...clip.spikeBallBands] : undefined,
    bobsCustomPath: clip.bobsCustomPath
      ? clip.bobsCustomPath.map(([x, y]) => [x, y] as [number, number])
      : undefined,
    glenzMorphShapes: clip.glenzMorphShapes ? [...clip.glenzMorphShapes] : undefined,
    glenzBands: clip.glenzBands ? [...clip.glenzBands] : undefined,
    laserBands: clip.laserBands ? [...clip.laserBands] : undefined,
    fractalBands: clip.fractalBands ? [...clip.fractalBands] : undefined,
    imageWarpShowcaseModes: clip.imageWarpShowcaseModes
      ? [...clip.imageWarpShowcaseModes]
      : undefined,
    tunnelPathKeyframes: clip.tunnelPathKeyframes
      ? clip.tunnelPathKeyframes.map((kf, idx) => ({
          ...kf,
          id: regenerateKeyframeIds
            ? `kf-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`
            : kf.id,
        }))
      : undefined,
    tunnelColorKeyframes: clip.tunnelColorKeyframes
      ? clip.tunnelColorKeyframes.map((kf, idx) => ({
          ...kf,
          id: regenerateKeyframeIds
            ? `ckf-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`
            : kf.id,
        }))
      : undefined,
    paramAnimations: clip.paramAnimations
      ? Object.fromEntries(
          Object.entries(clip.paramAnimations).map(([k, v]) => [
            k,
            {
              ...v,
              keyframes: v.keyframes
                ? v.keyframes.map((kf, idx) => ({
                    ...kf,
                    id: regenerateKeyframeIds
                      ? `pkf-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`
                      : kf.id,
                  }))
                : undefined,
            },
          ]),
        )
      : undefined,
    postFx: clonedPostFx,
    markerTriggerIds: clip.markerTriggerIds ? [...clip.markerTriggerIds] : undefined,
    ...overrides,
  };
}

export interface VisualizerProjectFile {
  version: 1 | 2;
  savedAt: string;
  trackTitle?: string;
  cueMode: VisualCueMode;
  journeyMode?: JourneyMode;
  volume?: number;
  crossfadeDuration?: number;
  environmentSettings: EnvironmentSettingsMap;
  tracks?: TimelineTrack[];
  effectClips: TimelineEffectClip[];
  effectTracks?: EffectLayerKey[];
  mutedEffectTracks?: EffectLayerKey[];
  effectSensitivities?: EffectSensitivitiesMap;
  vectorModels?: VectorModelDefinition[];
  milkdropPresets?: CustomMilkdropPreset[];
  milkdropFavouriteIds?: string[];
  fractalImages?: CustomFractalImage[];
  cueMarkers?: AudioCueMarker[];
  autoTimelineConfig?: ProjectAutoTimelineConfig;
  timelineSettings?: ProjectTimelineSettings;
  videoExportSettings?: ProjectVideoExportSettings;
}

