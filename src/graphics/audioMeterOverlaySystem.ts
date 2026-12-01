import * as THREE from 'three';
import type {
  AudioMetrics,
  PaletteConfig,
  SpectrumStyle,
  VuMeterLayout,
  VuMeterStyle,
  WaveformStyle,
} from '../types/visualizer';

export interface SpectrumOverlayParams {
  enabled: boolean;
  intensity: number;
  reactivity: number;
  palette: PaletteConfig;
  style?: SpectrumStyle;
  barCount?: number;
  peakHold?: boolean;
  glow?: number;
  posY?: number;
  height?: number;
  width?: number;
  primaryColor?: string;
  accentColor?: string;
  beatSync?: boolean;
  beatPulse?: number;
}

export interface VuMeterOverlayParams {
  enabled: boolean;
  intensity: number;
  reactivity: number;
  palette: PaletteConfig;
  style?: VuMeterStyle;
  layout?: VuMeterLayout;
  peakHold?: boolean;
  scale?: number;
  posX?: number;
  posY?: number;
  primaryColor?: string;
  accentColor?: string;
  beatSync?: boolean;
  beatPulse?: number;
}

export interface WaveformOverlayParams {
  enabled: boolean;
  intensity: number;
  reactivity: number;
  palette: PaletteConfig;
  style?: WaveformStyle;
  thickness?: number;
  glow?: number;
  posX?: number;
  posY?: number;
  height?: number;
  width?: number;
  primaryColor?: string;
  accentColor?: string;
  beatSync?: boolean;
  beatPulse?: number;
}

export interface AudioMeterOverlayUpdateParams {
  delta: number;
  elapsed: number;
  reducedMotion: boolean;
  isPlaying: boolean;
  metrics: AudioMetrics;
  frequencyData: Uint8Array;
  timeDomainData: Uint8Array;
  leftTimeDomainData?: Float32Array;
  rightTimeDomainData?: Float32Array;
  spectrum: SpectrumOverlayParams;
  vuMeters: VuMeterOverlayParams;
  waveform: WaveformOverlayParams;
  layerOrder?: {
    spectrum: number;
    vuMeters: number;
    waveform: number;
  };
}

export interface AudioMeterOverlaySystem {
  resize: (width: number, height: number) => void;
  update: (params: AudioMeterOverlayUpdateParams) => void;
  hasFrame: () => boolean;
  renderToCurrentTarget: (renderer: THREE.WebGLRenderer) => void;
  renderOverlay: (renderer: THREE.WebGLRenderer) => void;
  dispose: () => void;
}

function hexNumberToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function parseHexToRgb(hexCss: string): { r: number; g: number; b: number } {
  const clean = hexCss.replace('#', '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 0, g: 240, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbaCss(rgb: { r: number; g: number; b: number }, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Maps an FFT frequency array into `count` perceptually/logarithmically spaced [0..1+] bands
 * preserving headroom and dynamic contrast across bass, mids, and highs.
 */
function sampleLogSpectrum(
  freqData: Uint8Array,
  outValues: Float32Array,
  count: number,
): number {
  const maxBin = Math.max(16, Math.min(freqData.length - 1, Math.round(freqData.length * 0.64)));
  const minBin = 1;
  const ratio = maxBin / minBin;
  const floor = 0.06;
  let peakBand = 0;

  for (let i = 0; i < count; i++) {
    const t0 = i / count;
    const t1 = (i + 1) / count;
    const f0 = minBin * Math.pow(ratio, t0);
    const f1 = minBin * Math.pow(ratio, t1);

    let level: number;
    if (f1 - f0 < 1.35) {
      const idx = Math.min(freqData.length - 2, Math.floor(f0));
      const frac = Math.max(0, Math.min(1, f0 - idx));
      const v0 = freqData[idx] / 255;
      const v1 = freqData[idx + 1] / 255;
      level = v0 + (v1 - v0) * frac;
    } else {
      const b0 = Math.floor(f0);
      const b1 = Math.max(b0 + 1, Math.ceil(f1));
      const clampedEnd = Math.min(freqData.length, b1);
      let sum = 0;
      let peak = 0;
      for (let b = b0; b < clampedEnd; b++) {
        const v = freqData[b] / 255;
        sum += v;
        if (v > peak) peak = v;
      }
      const avg = sum / Math.max(1, clampedEnd - b0);
      level = avg * 0.35 + peak * 0.65;
    }

    const gated = Math.max(0, (level - floor) / (1 - floor));
    // Gentle treble tilt so vocals, snares, and hi-hats balance cleanly with bass
    const tilt = 0.88 + Math.pow(t0, 0.78) * 0.72;
    const val = gated * tilt;
    outValues[i] = val;
    if (val > peakBand) peakBand = val;
  }

  return peakBand;
}

function computeFloatChannelStats(samples: Float32Array): {
  rms: number;
  peak: number;
  rmsDb: number;
  peakDb: number;
} {
  let sumSq = 0;
  let peak = 0;
  const len = samples.length;
  for (let i = 0; i < len; i++) {
    const s = samples[i];
    const abs = s < 0 ? -s : s;
    sumSq += s * s;
    if (abs > peak) peak = abs;
  }
  const rms = len > 0 ? Math.sqrt(sumSq / len) : 0;
  const rmsDb = 20 * Math.log10(Math.max(1e-5, rms));
  const peakDb = 20 * Math.log10(Math.max(1e-5, peak));
  return { rms, peak, rmsDb, peakDb };
}

function computeByteChannelStats(samples: Uint8Array): {
  rms: number;
  peak: number;
  rmsDb: number;
  peakDb: number;
} {
  let sumSq = 0;
  let peak = 0;
  const len = samples.length;
  for (let i = 0; i < len; i += 2) {
    const s = (samples[i] - 128) / 128;
    const abs = s < 0 ? -s : s;
    sumSq += s * s;
    if (abs > peak) peak = abs;
  }
  const count = Math.max(1, Math.ceil(len / 2));
  const rms = Math.sqrt(sumSq / count);
  const rmsDb = 20 * Math.log10(Math.max(1e-5, rms));
  const peakDb = 20 * Math.log10(Math.max(1e-5, peak));
  return { rms, peak, rmsDb, peakDb };
}

function sampleFreqBandEnergy(freqData: Uint8Array, startBin: number, endBin: number): number {
  const s = Math.max(0, Math.min(freqData.length - 1, startBin));
  const e = Math.max(s + 1, Math.min(freqData.length, endBin));
  let sum = 0;
  let peak = 0;
  for (let i = s; i < e; i++) {
    const v = freqData[i] / 255;
    sum += v;
    if (v > peak) peak = v;
  }
  const avg = sum / Math.max(1, e - s);
  return avg * 0.42 + peak * 0.58;
}

/**
 * Finds a stable rising zero-crossing index in byte time-domain samples to lock oscilloscope traces.
 */
function findTriggerOffset(timeData: Uint8Array, windowLen: number): number {
  const limit = Math.max(1, timeData.length - windowLen);
  for (let i = 1; i < limit; i++) {
    if (timeData[i - 1] < 128 && timeData[i] >= 128) {
      return i;
    }
  }
  return 0;
}

export function createAudioMeterOverlaySystem(
  initialWidth: number,
  initialHeight: number,
): AudioMeterOverlaySystem {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(initialWidth));
  canvas.height = Math.max(1, Math.round(initialHeight));
  const ctx = canvas.getContext('2d');

  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const createCanvasTexture = () => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  };

  let texture = createCanvasTexture();
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quadMesh = new THREE.Mesh(quadGeo, quadMat);
  quadMesh.frustumCulled = false;
  overlayScene.add(quadMesh);

  let hasVisibleFrame = false;

  // Persistent smoothed state, AGC reference, transient flux & gravity peak holds for Spectrum Analyser
  const MAX_SPEC_BARS = 128;
  const specSmoothed = new Float32Array(MAX_SPEC_BARS);
  const specFallVelocity = new Float32Array(MAX_SPEC_BARS);
  const specPeaks = new Float32Array(MAX_SPEC_BARS);
  const specPeakHoldTimers = new Float32Array(MAX_SPEC_BARS);
  const specPeakVelocity = new Float32Array(MAX_SPEC_BARS);
  const specRaw = new Float32Array(MAX_SPEC_BARS);
  const specPrevNorm = new Float32Array(MAX_SPEC_BARS);
  const specBaseline = new Float32Array(MAX_SPEC_BARS);
  const specTransient = new Float32Array(MAX_SPEC_BARS);
  let specAgcRef = 0.55;
  let specBeatPulse = 0;
  let specRadialAngle = 0;

  // Persistent ballistic needles, spring velocity, adaptive loudness references & peak holds for up to 3 VU channels
  const vuSmoothed = new Float32Array(3);
  const vuVelocity = new Float32Array(3);
  const vuPeaks = new Float32Array(3);
  const vuPeakHoldTimers = new Float32Array(3);
  const vuShortDb = new Float32Array(3).fill(-18);
  const vuBandRefDb = new Float32Array(3).fill(-16);
  let vuStereoRefDb = -14;

  const drawSpectrum = (
    context: CanvasRenderingContext2D,
    w: number,
    h: number,
    scale: number,
    delta: number,
    _elapsed: number,
    reducedMotion: boolean,
    isPlaying: boolean,
    metrics: AudioMetrics,
    freqData: Uint8Array,
    params: SpectrumOverlayParams,
  ) => {
    if (!params.enabled || params.intensity <= 0.005) return;

    const dt = Math.max(0.001, Math.min(0.05, delta));
    const style: SpectrumStyle = params.style ?? 'bars';
    const barCount = Math.max(16, Math.min(96, Math.round(params.barCount ?? 48)));
    const peakHold = params.peakHold ?? true;
    const glow = params.glow ?? 1.0;
    const posY = Math.max(10, Math.min(92, params.posY ?? 82)) / 100;
    const heightScale = Math.max(0.35, Math.min(2.4, params.height ?? 1.0));
    const widthRatio = Math.max(0.28, Math.min(0.98, (params.width ?? 78) / 100));
    const primaryCss = params.primaryColor || hexNumberToCss(params.palette.tunnelHex);
    const accentCss = params.accentColor || hexNumberToCss(params.palette.accentHex);
    const primaryRgb = parseHexToRgb(primaryCss);
    const accentRgb = parseHexToRgb(accentCss);
    const reactFactor = Math.max(0.35, Math.min(2.5, params.reactivity));

    const framePeak = isPlaying ? sampleLogSpectrum(freqData, specRaw, barCount) : 0;

    // Adaptive gain reference keeps quiet tracks lively and prevents loud mastered tracks from flat-topping
    if (isPlaying && framePeak > 0.04) {
      const targetRef = Math.max(0.24, Math.min(1.05, framePeak * 1.04));
      const agcRate = targetRef > specAgcRef ? Math.min(1, dt * 3.8) : Math.min(1, dt * 0.55);
      specAgcRef += (targetRef - specAgcRef) * agcRate;
    }

    // Beat / kick onset detector from bass surge above rolling average
    const bassExcess = isPlaying ? Math.max(0, metrics.bassEnergy - metrics.rollingBassAvg * 0.94) : 0;
    const kickImpulse = isPlaying
      ? Math.min(1.15, bassExcess * 3.1 * reactFactor + Math.max(0, metrics.bassEnergy - 0.72) * 0.45)
      : 0;
    const syncedPulse = params.beatSync && isPlaying ? Math.max(0, params.beatPulse ?? 0) : 0;
    const targetPulse = params.beatSync ? Math.max(kickImpulse * 0.55, syncedPulse * 1.05) : kickImpulse;
    if (targetPulse > specBeatPulse) {
      specBeatPulse = Math.min(1.2, specBeatPulse + (targetPulse - specBeatPulse) * Math.min(1, dt * 52));
    } else {
      specBeatPulse *= Math.exp(-dt * (params.beatSync ? 15 : 13));
    }

    const riseRate = Math.min(1, dt * 68);
    const baselineRate = Math.min(1, dt * 2.2);
    const transientDecay = Math.exp(-dt * 16);
    const reactivityGain = 0.62 + 0.38 * reactFactor;
    let maxFrameTransient = 0;

    for (let i = 0; i < barCount; i++) {
      const norm = isPlaying ? specRaw[i] / Math.max(0.22, specAgcRef) : 0;
      const prev = specPrevNorm[i];
      specPrevNorm[i] = norm;

      // Rolling per-band baseline lets us carve crisp troughs and emphasize real note/drum onsets
      const base = specBaseline[i] + (norm - specBaseline[i]) * baselineRate;
      specBaseline[i] = base;

      const flux = Math.max(0, norm - prev);
      const crest = Math.max(0, norm - base * 0.86);
      const impulse = Math.min(0.75, (flux * 3.6 + crest * 0.58) * reactFactor);
      const nextTransient = Math.max(specTransient[i] * transientDecay, impulse);
      specTransient[i] = nextTransient;
      if (nextTransient > maxFrameTransient) maxFrameTransient = nextTransient;

      // Pedestal subtraction prevents compressed loudness-war tracks from sitting as a solid wall
      const dynamicBody = Math.max(0, norm - base * 0.2);
      const contrasted = dynamicBody <= 0.001 ? 0 : Math.pow(dynamicBody, 1.24) * reactivityGain;
      const bandT = i / Math.max(1, barCount - 1);
      const bassWeight = Math.pow(1 - bandT, 2.0) * 0.18;
      const beatMod = params.beatSync ? 0.36 + 0.88 * Math.min(1.25, specBeatPulse) : 1;
      const rawTarget =
        isPlaying && norm > 0.015
          ? (contrasted + nextTransient * 0.52) * beatMod + specBeatPulse * bassWeight
          : 0;

      // Soft top knee above 0.86 preserves full visual punch without flat-topping
      const target =
        rawTarget <= 0.86
          ? rawTarget
          : 0.86 + (1 - Math.exp(-(rawTarget - 0.86) * 3.6)) * 0.16;

      const cur = specSmoothed[i];
      if (target > cur) {
        specSmoothed[i] = cur + (target - cur) * riseRate;
        specFallVelocity[i] = 0;
      } else {
        // Gravity-accelerated fall makes bars drop cleanly between beats
        specFallVelocity[i] = Math.min(5.5, specFallVelocity[i] + dt * 11.5);
        const dropped = cur - (cur - target) * Math.min(1, dt * 11) - specFallVelocity[i] * dt * 0.45;
        specSmoothed[i] = Math.max(target, dropped);
      }

      if (specSmoothed[i] >= specPeaks[i]) {
        specPeaks[i] = specSmoothed[i];
        specPeakHoldTimers[i] = 0.2;
        specPeakVelocity[i] = 0;
      } else if (specPeakHoldTimers[i] > 0) {
        specPeakHoldTimers[i] = Math.max(0, specPeakHoldTimers[i] - dt);
      } else {
        specPeakVelocity[i] += dt * 3.0;
        specPeaks[i] = Math.max(specSmoothed[i], specPeaks[i] - specPeakVelocity[i] * dt);
      }
    }

    const energyPulse = Math.min(1, specBeatPulse * 0.72 + maxFrameTransient * 0.58 + metrics.overallEnergy * 0.22);
    const dynamicGlow = glow * (1 + energyPulse * 1.15);
    const beatScaleBoost = reducedMotion ? 1 : 1 + specBeatPulse * 0.14 * Math.min(1.5, reactFactor);

    context.save();
    context.globalAlpha = Math.max(0, Math.min(1, params.intensity));

    if (style === 'radial') {
      const cx = w * 0.5;
      const cy = h * Math.max(0.18, Math.min(0.82, posY === 0.82 ? 0.5 : posY));
      const baseRadius = Math.min(w, h) * 0.155 * (widthRatio / 0.78) * (reducedMotion ? 1 : 1 + specBeatPulse * 0.12);
      const maxBarLen = Math.min(w, h) * 0.21 * heightScale * beatScaleBoost;
      if (!reducedMotion) {
        specRadialAngle += dt * (0.18 + specBeatPulse * 0.85 + metrics.highEnergy * 0.35);
      }
      const rot = reducedMotion ? 0 : specRadialAngle;

      context.save();
      // Pulsing core halo & ring
      if (glow > 0.05) {
        context.shadowColor = energyPulse > 0.45 ? accentCss : primaryCss;
        context.shadowBlur = (14 + energyPulse * 16) * scale * glow;
      }
      context.strokeStyle = rgbaCss(energyPulse > 0.5 ? accentRgb : primaryRgb, 0.38 + energyPulse * 0.45);
      context.lineWidth = Math.max(1.5, (2 + specBeatPulse * 2.8) * scale);
      context.beginPath();
      context.arc(cx, cy, baseRadius, 0, Math.PI * 2);
      context.stroke();

      const barW = Math.max(2 * scale, ((2 * Math.PI * baseRadius) / barCount) * (0.62 + specBeatPulse * 0.12));
      context.lineCap = 'round';
      for (let i = 0; i < barCount; i++) {
        const val = specSmoothed[i];
        const peakVal = specPeaks[i];
        const trans = specTransient[i];
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2 + rot;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const len = Math.max(3 * scale, val * maxBarLen);

        const grad = context.createLinearGradient(
          cx + cos * baseRadius,
          cy + sin * baseRadius,
          cx + cos * (baseRadius + len),
          cy + sin * (baseRadius + len),
        );
        grad.addColorStop(0, primaryCss);
        grad.addColorStop(0.72, accentCss);
        grad.addColorStop(1, trans > 0.18 ? '#ffffff' : accentCss);

        context.strokeStyle = grad;
        context.lineWidth = barW * (1 + trans * 0.35);
        context.beginPath();
        context.moveTo(cx + cos * baseRadius, cy + sin * baseRadius);
        context.lineTo(cx + cos * (baseRadius + len), cy + sin * (baseRadius + len));
        context.stroke();

        // Reactive inner reflection
        context.strokeStyle = rgbaCss(primaryRgb, 0.24 + trans * 0.45);
        context.lineWidth = barW * 0.85;
        context.beginPath();
        context.moveTo(cx + cos * (baseRadius - 3 * scale), cy + sin * (baseRadius - 3 * scale));
        context.lineTo(
          cx + cos * Math.max(6 * scale, baseRadius - len * 0.32),
          cy + sin * Math.max(6 * scale, baseRadius - len * 0.32),
        );
        context.stroke();

        if (peakHold && peakVal > 0.03) {
          const pr = baseRadius + peakVal * maxBarLen + 5 * scale;
          context.fillStyle = '#ffffff';
          context.beginPath();
          context.arc(cx + cos * pr, cy + sin * pr, Math.max(1.5, barW * (0.42 + trans * 0.25)), 0, Math.PI * 2);
          context.fill();
        }
      }
      context.restore();
      context.restore();
      return;
    }

    const totalW = w * widthRatio;
    const startX = (w - totalW) * 0.5;
    const maxH = h * 0.29 * heightScale * beatScaleBoost;
    const baselineY =
      style === 'mirror'
        ? Math.max(maxH * 0.55 + 16 * scale, Math.min(h - maxH * 0.55 - 16 * scale, h * posY))
        : Math.max(maxH + 16 * scale, Math.min(h - 14 * scale, h * posY));

    if (style === 'curve') {
      const topPts: { x: number; y: number }[] = [];
      for (let i = 0; i < barCount; i++) {
        const px = startX + (i / Math.max(1, barCount - 1)) * totalW;
        const py = baselineY - specSmoothed[i] * maxH;
        topPts.push({ x: px, y: py });
      }

      const areaGrad = context.createLinearGradient(0, baselineY - maxH, 0, baselineY);
      areaGrad.addColorStop(0, rgbaCss(accentRgb, 0.72 + energyPulse * 0.22));
      areaGrad.addColorStop(0.5, rgbaCss(primaryRgb, 0.38 + energyPulse * 0.16));
      areaGrad.addColorStop(1, rgbaCss(primaryRgb, 0.03));

      context.beginPath();
      context.moveTo(startX, baselineY);
      context.lineTo(topPts[0].x, topPts[0].y);
      for (let i = 0; i < topPts.length - 1; i++) {
        const mx = (topPts[i].x + topPts[i + 1].x) * 0.5;
        const my = (topPts[i].y + topPts[i + 1].y) * 0.5;
        context.quadraticCurveTo(topPts[i].x, topPts[i].y, mx, my);
      }
      const last = topPts[topPts.length - 1];
      context.lineTo(last.x, last.y);
      context.lineTo(startX + totalW, baselineY);
      context.closePath();
      context.fillStyle = areaGrad;
      context.fill();

      if (glow > 0.05) {
        context.shadowColor = energyPulse > 0.45 ? accentCss : primaryCss;
        context.shadowBlur = 18 * scale * dynamicGlow;
      }
      const lineGrad = context.createLinearGradient(startX, 0, startX + totalW, 0);
      lineGrad.addColorStop(0, primaryCss);
      lineGrad.addColorStop(0.5, '#ffffff');
      lineGrad.addColorStop(1, accentCss);
      context.strokeStyle = lineGrad;
      context.lineWidth = Math.max(2, (3 + specBeatPulse * 2.2) * scale);
      context.beginPath();
      context.moveTo(topPts[0].x, topPts[0].y);
      for (let i = 0; i < topPts.length - 1; i++) {
        const mx = (topPts[i].x + topPts[i + 1].x) * 0.5;
        const my = (topPts[i].y + topPts[i + 1].y) * 0.5;
        context.quadraticCurveTo(topPts[i].x, topPts[i].y, mx, my);
      }
      context.lineTo(last.x, last.y);
      context.stroke();

      // Floating peak envelope trace when peak hold is enabled
      if (peakHold) {
        context.shadowBlur = glow > 0.05 ? 8 * scale * glow : 0;
        context.strokeStyle = rgbaCss(accentRgb, 0.55 + energyPulse * 0.35);
        context.lineWidth = Math.max(1.2, 1.6 * scale);
        context.beginPath();
        for (let i = 0; i < barCount; i++) {
          const px = startX + (i / Math.max(1, barCount - 1)) * totalW;
          const py = baselineY - specPeaks[i] * maxH - 3 * scale;
          if (i === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
        context.stroke();
      }

      // Reactive baseline rule
      context.shadowBlur = 0;
      context.fillStyle = rgbaCss(primaryRgb, 0.38 + energyPulse * 0.45);
      context.fillRect(startX, baselineY, totalW, Math.max(1, (1.5 + specBeatPulse * 1.5) * scale));
      context.restore();
      return;
    }

    // 'bars' or 'mirror'
    const slotW = totalW / barCount;
    const gap = Math.max(1.5 * scale, slotW * 0.22);
    const barW = Math.max(2, slotW - gap);

    if (glow > 0.05) {
      context.shadowColor = energyPulse > 0.45 ? accentCss : primaryCss;
      context.shadowBlur = 14 * scale * dynamicGlow;
    }

    if (style === 'mirror') {
      const halfMax = maxH * 0.54;
      const barGrad = context.createLinearGradient(0, baselineY - halfMax, 0, baselineY + halfMax);
      barGrad.addColorStop(0, accentCss);
      barGrad.addColorStop(0.45, primaryCss);
      barGrad.addColorStop(0.5, '#ffffff');
      barGrad.addColorStop(0.55, primaryCss);
      barGrad.addColorStop(1, accentCss);

      for (let i = 0; i < barCount; i++) {
        const bx = startX + i * slotW + gap * 0.5;
        const val = specSmoothed[i];
        const trans = specTransient[i];
        const barHalf = Math.max(2 * scale, val * halfMax);
        context.fillStyle = barGrad;
        context.fillRect(bx, baselineY - barHalf, barW, barHalf * 2);

        // Hot transient tip flare
        if (trans > 0.14 && barHalf > 8 * scale) {
          const tipH = Math.min(barHalf * 0.4, (4 + trans * 14) * scale);
          context.fillStyle = `rgba(255,255,255,${Math.min(0.85, trans * 1.6)})`;
          context.fillRect(bx, baselineY - barHalf, barW, tipH);
          context.fillRect(bx, baselineY + barHalf - tipH, barW, tipH);
        }

        if (peakHold && specPeaks[i] > 0.03) {
          const pyOffset = specPeaks[i] * halfMax + 3.5 * scale;
          const capH = Math.max(2, (2.5 + trans * 1.5) * scale);
          context.fillStyle = '#ffffff';
          context.fillRect(bx, baselineY - pyOffset - capH, barW, capH);
          context.fillRect(bx, baselineY + pyOffset, barW, capH);
        }
      }
      context.shadowBlur = 0;
      context.fillStyle = `rgba(255,255,255,${0.28 + energyPulse * 0.42})`;
      context.fillRect(startX, baselineY - scale * 0.5, totalW, Math.max(1, (1 + specBeatPulse * 1.4) * scale));
    } else {
      const barGrad = context.createLinearGradient(0, baselineY - maxH, 0, baselineY);
      barGrad.addColorStop(0, accentCss);
      barGrad.addColorStop(0.5, primaryCss);
      barGrad.addColorStop(1, rgbaCss(primaryRgb, 0.45));

      for (let i = 0; i < barCount; i++) {
        const bx = startX + i * slotW + gap * 0.5;
        const val = specSmoothed[i];
        const trans = specTransient[i];
        const bh = Math.max(2 * scale, val * maxH);
        context.fillStyle = barGrad;
        context.fillRect(bx, baselineY - bh, barW, bh);

        // Hot transient flash at top of active bars
        if (trans > 0.14 && bh > 8 * scale) {
          const tipH = Math.min(bh * 0.35, (5 + trans * 18) * scale);
          context.fillStyle = `rgba(255,255,255,${Math.min(0.88, trans * 1.65)})`;
          context.fillRect(bx, baselineY - bh, barW, tipH);
        }

        if (peakHold && specPeaks[i] > 0.02) {
          const capY = baselineY - specPeaks[i] * maxH - 4 * scale;
          context.fillStyle = '#ffffff';
          context.fillRect(bx, capY, barW, Math.max(2, (2.5 + trans * 1.5) * scale));
        }
      }
      context.shadowBlur = 0;
      context.fillStyle = rgbaCss(primaryRgb, 0.35 + energyPulse * 0.45);
      context.fillRect(startX, baselineY + 1.5 * scale, totalW, Math.max(1, (1.5 + specBeatPulse * 1.5) * scale));
    }

    context.restore();
  };

  const drawVuMeters = (
    context: CanvasRenderingContext2D,
    w: number,
    h: number,
    scale: number,
    delta: number,
    isPlaying: boolean,
    freqData: Uint8Array,
    timeData: Uint8Array,
    leftTimeData: Float32Array | undefined,
    rightTimeData: Float32Array | undefined,
    params: VuMeterOverlayParams,
  ) => {
    if (!params.enabled || params.intensity <= 0.005) return;

    const dt = Math.max(0.001, Math.min(0.05, delta));
    const style: VuMeterStyle = params.style ?? 'analog';
    const layout: VuMeterLayout = params.layout ?? 'stereo';
    const peakHold = params.peakHold ?? true;
    const meterScale = Math.max(0.5, Math.min(2.0, params.scale ?? 1.0));
    const posX = Math.max(10, Math.min(90, params.posX ?? 50)) / 100;
    const posY = Math.max(12, Math.min(90, params.posY ?? 78)) / 100;
    const primaryCss = params.primaryColor || hexNumberToCss(params.palette.tunnelHex);
    const accentCss = params.accentColor || hexNumberToCss(params.palette.accentHex);
    const primaryRgb = parseHexToRgb(primaryCss);
    const reactGain = Math.max(0.45, Math.min(2.2, params.reactivity));

    const targets: number[] = [];

    if (layout === 'bands') {
      const binScale = freqData.length / 1024;
      const bandLevels = [
        sampleFreqBandEnergy(freqData, 1, Math.max(4, Math.round(11 * binScale))),
        sampleFreqBandEnergy(freqData, Math.max(4, Math.round(11 * binScale)), Math.max(24, Math.round(115 * binScale))),
        sampleFreqBandEnergy(freqData, Math.max(24, Math.round(115 * binScale)), Math.max(96, Math.round(600 * binScale))),
      ];

      const shortRate = Math.min(1, dt * 5.2);
      const refRate = Math.min(1, dt * 0.55);

      for (let c = 0; c < 3; c++) {
        if (!isPlaying) {
          targets.push(0);
          continue;
        }
        const level = bandLevels[c];
        const db = 20 * Math.log10(Math.max(1e-4, level));
        if (db > -44) {
          const clampedRefTarget = Math.max(-28, Math.min(-4, db));
          vuBandRefDb[c] += (clampedRefTarget - vuBandRefDb[c]) * refRate;
        }
        vuShortDb[c] += (db - vuShortDb[c]) * shortRate;

        const gate = Math.max(0, Math.min(1, (db + 48) / 14));
        const basePos = Math.max(0, Math.min(0.64, (db - (vuBandRefDb[c] - 11)) / 24));
        const deltaDb = db - vuShortDb[c];
        const swing =
          deltaDb >= 0
            ? deltaDb * 0.092 * reactGain
            : deltaDb * 0.065 * reactGain;
        const scaled = (basePos * (0.78 + 0.22 * reactGain) + swing) * gate;
        targets.push(Math.max(0, Math.min(1.02, scaled)));
      }
    } else {
      const fallback = !leftTimeData || !rightTimeData ? computeByteChannelStats(timeData) : null;
      const statsL = leftTimeData ? computeFloatChannelStats(leftTimeData) : fallback!;
      let statsR = rightTimeData ? computeFloatChannelStats(rightTimeData) : fallback!;
      // Gracefully mirror mono sources where channel 1 has no signal
      if (statsR.peak < 1e-5 && statsL.peak > 1e-4) {
        statsR = statsL;
      }

      const channelStats = [statsL, statsR];
      const channelDbs = channelStats.map((st) => {
        const blended = st.rms * 0.65 + st.peak * 0.35;
        return 20 * Math.log10(Math.max(1e-5, blended));
      });

      const meanDb = (channelDbs[0] + channelDbs[1]) * 0.5;
      if (isPlaying && meanDb > -46) {
        const clampedRefTarget = Math.max(-28, Math.min(-4.5, meanDb));
        const refRate = clampedRefTarget > vuStereoRefDb ? Math.min(1, dt * 1.1) : Math.min(1, dt * 0.42);
        vuStereoRefDb += (clampedRefTarget - vuStereoRefDb) * refRate;
      }

      const shortRate = Math.min(1, dt * 5.5);
      for (let c = 0; c < 2; c++) {
        if (!isPlaying) {
          targets.push(0);
          continue;
        }
        const st = channelStats[c];
        const db = channelDbs[c];
        vuShortDb[c] += (db - vuShortDb[c]) * shortRate;

        const gate = Math.max(0, Math.min(1, (db + 50) / 14));
        // Anchor average song loudness comfortably around -6 dB (~44% dial) so peaks kick into 0..+3 dB
        const basePos = Math.max(0, Math.min(0.64, (db - (vuStereoRefDb - 10.5)) / 24));
        const deltaDb = db - vuShortDb[c];
        const swing =
          deltaDb >= 0
            ? deltaDb * 0.1 * reactGain
            : deltaDb * 0.068 * reactGain;
        const crestDb = Math.max(0, st.peakDb - st.rmsDb - 2.2);
        const crestPunch = Math.min(0.26, crestDb * 0.032 * reactGain);
        const scaled = (basePos * (0.78 + 0.22 * reactGain) + swing + crestPunch) * gate;
        targets.push(Math.max(0, Math.min(1.02, scaled)));
      }
    }

    const labels = layout === 'bands' ? ['BASS', 'MID', 'HIGH'] : ['CH L', 'CH R'];
    const channelCount = targets.length;

    const attack = Math.min(1, dt * 36);
    const release = Math.min(1, dt * 9.5);
    const vuBeatMod =
      params.beatSync && isPlaying
        ? 0.34 + 0.86 * Math.min(1.3, Math.max(0, params.beatPulse ?? 0))
        : 1;
    for (let c = 0; c < channelCount; c++) {
      const target = Math.max(0, Math.min(1.02, targets[c] * vuBeatMod));
      const cur = vuSmoothed[c];

      if (style === 'analog') {
        // Damped spring-coil ballistics for snappy, realistic analog needle movement
        const diff = target - cur;
        const stiffness = diff >= 0 ? 185 : 88;
        const damping = diff >= 0 ? 15.5 : 13.0;
        const accel = diff * stiffness - vuVelocity[c] * damping;
        vuVelocity[c] += accel * dt;
        const nextVal = cur + vuVelocity[c] * dt;
        if (nextVal < 0) {
          vuSmoothed[c] = 0;
          vuVelocity[c] = Math.max(0, vuVelocity[c] * -0.15);
        } else if (nextVal > 1.02) {
          vuSmoothed[c] = 1.02;
          vuVelocity[c] = Math.min(0, vuVelocity[c] * -0.15);
        } else {
          vuSmoothed[c] = nextVal;
        }
      } else {
        vuSmoothed[c] = target > cur ? cur + (target - cur) * attack : cur + (target - cur) * release;
        vuVelocity[c] = 0;
      }

      if (vuSmoothed[c] >= vuPeaks[c]) {
        vuPeaks[c] = vuSmoothed[c];
        vuPeakHoldTimers[c] = 0.42;
      } else if (vuPeakHoldTimers[c] > 0) {
        vuPeakHoldTimers[c] = Math.max(0, vuPeakHoldTimers[c] - dt);
      } else {
        vuPeaks[c] = Math.max(vuSmoothed[c], vuPeaks[c] - dt * 0.65);
      }
    }

    context.save();
    context.globalAlpha = Math.max(0, Math.min(1, params.intensity));

    const unitScale = scale * meterScale;
    const centerX = w * posX;
    const centerY = h * posY;

    if (style === 'analog') {
      const meterW = 210 * unitScale;
      const meterH = 128 * unitScale;
      const gap = 18 * unitScale;
      const totalW = channelCount * meterW + (channelCount - 1) * gap;
      const startX = Math.max(12 * scale, Math.min(w - totalW - 12 * scale, centerX - totalW * 0.5));
      const topY = Math.max(12 * scale, Math.min(h - meterH - 12 * scale, centerY - meterH * 0.5));

      for (let c = 0; c < channelCount; c++) {
        const mx = startX + c * (meterW + gap);
        const my = topY;
        const val = Math.min(1, vuSmoothed[c]);
        const peak = Math.min(1, vuPeaks[c]);

        // Panel housing
        context.save();
        context.fillStyle = 'rgba(7, 11, 24, 0.84)';
        context.strokeStyle = rgbaCss(primaryRgb, 0.55);
        context.lineWidth = Math.max(1.2, 1.8 * unitScale);
        context.beginPath();
        context.roundRect(mx, my, meterW, meterH, 12 * unitScale);
        context.fill();
        context.stroke();

        // Warm backlit dial face
        const dialGrad = context.createRadialGradient(
          mx + meterW * 0.5,
          my + meterH * 0.85,
          6 * unitScale,
          mx + meterW * 0.5,
          my + meterH * 0.55,
          meterW * 0.62,
        );
        dialGrad.addColorStop(0, 'rgba(30, 41, 68, 0.92)');
        dialGrad.addColorStop(1, 'rgba(10, 15, 32, 0.95)');
        context.fillStyle = dialGrad;
        context.beginPath();
        context.roundRect(
          mx + 8 * unitScale,
          my + 8 * unitScale,
          meterW - 16 * unitScale,
          meterH - 16 * unitScale,
          8 * unitScale,
        );
        context.fill();

        const pivotX = mx + meterW * 0.5;
        const pivotY = my + meterH * 0.94;
        const arcR = meterH * 0.68;
        const startAng = -Math.PI * 0.78;
        const endAng = -Math.PI * 0.22;
        const redStart = startAng + (endAng - startAng) * 0.72;

        // Safe scale arc
        context.strokeStyle = primaryCss;
        context.lineWidth = Math.max(1.5, 2.5 * unitScale);
        context.beginPath();
        context.arc(pivotX, pivotY, arcR, startAng, redStart);
        context.stroke();

        // Over-0dB red zone arc
        context.strokeStyle = accentCss;
        context.lineWidth = Math.max(2, 3.2 * unitScale);
        context.beginPath();
        context.arc(pivotX, pivotY, arcR, redStart, endAng);
        context.stroke();

        // Tick marks
        const tickLabels = ['-20', '-10', '-5', '0', '+3'];
        for (let t = 0; t <= 8; t++) {
          const frac = t / 8;
          const ang = startAng + (endAng - startAng) * frac;
          const isMajor = t % 2 === 0;
          const rIn = arcR - (isMajor ? 9 : 5) * unitScale;
          const rOut = arcR + 2 * unitScale;
          context.strokeStyle = frac >= 0.72 ? accentCss : 'rgba(226, 232, 240, 0.78)';
          context.lineWidth = Math.max(1, (isMajor ? 1.8 : 1.1) * unitScale);
          context.beginPath();
          context.moveTo(pivotX + Math.cos(ang) * rIn, pivotY + Math.sin(ang) * rIn);
          context.lineTo(pivotX + Math.cos(ang) * rOut, pivotY + Math.sin(ang) * rOut);
          context.stroke();

          if (isMajor) {
            const labelIdx = t / 2;
            const lr = arcR - 18 * unitScale;
            context.fillStyle = frac >= 0.72 ? accentCss : 'rgba(203, 213, 225, 0.85)';
            context.font = `700 ${Math.max(8, Math.round(9.5 * unitScale))}px "JetBrains Mono", monospace`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(
              tickLabels[labelIdx] ?? '',
              pivotX + Math.cos(ang) * lr,
              pivotY + Math.sin(ang) * lr,
            );
          }
        }

        // Peak marker dot
        if (peakHold && peak > 0.04) {
          const pAng = startAng + (endAng - startAng) * peak;
          context.fillStyle = peak >= 0.72 ? accentCss : '#ffffff';
          context.beginPath();
          context.arc(
            pivotX + Math.cos(pAng) * (arcR + 5 * unitScale),
            pivotY + Math.sin(pAng) * (arcR + 5 * unitScale),
            2.6 * unitScale,
            0,
            Math.PI * 2,
          );
          context.fill();
        }

        // Needle
        const needleAng = startAng + (endAng - startAng) * val;
        const needleLen = arcR + 3 * unitScale;
        context.shadowColor = val >= 0.72 ? accentCss : primaryCss;
        context.shadowBlur = 10 * unitScale;
        context.strokeStyle = val >= 0.72 ? accentCss : '#f8fafc';
        context.lineWidth = Math.max(1.5, 2.4 * unitScale);
        context.beginPath();
        context.moveTo(pivotX, pivotY);
        context.lineTo(pivotX + Math.cos(needleAng) * needleLen, pivotY + Math.sin(needleAng) * needleLen);
        context.stroke();
        context.shadowBlur = 0;

        // Pivot cap
        context.fillStyle = primaryCss;
        context.beginPath();
        context.arc(pivotX, pivotY - 2 * unitScale, 5.5 * unitScale, Math.PI, 0);
        context.fill();

        // Channel label + Peak LED
        context.fillStyle = 'rgba(226, 232, 240, 0.85)';
        context.font = `700 ${Math.max(9, Math.round(10.5 * unitScale))}px "Orbitron", sans-serif`;
        context.textAlign = 'left';
        context.textBaseline = 'top';
        context.fillText(labels[c], mx + 14 * unitScale, my + 13 * unitScale);

        const isClip = val >= 0.84 || peak >= 0.92;
        context.fillStyle = isClip ? accentCss : 'rgba(51, 65, 85, 0.8)';
        if (isClip) {
          context.shadowColor = accentCss;
          context.shadowBlur = 8 * unitScale;
        }
        context.beginPath();
        context.arc(mx + meterW - 18 * unitScale, my + 18 * unitScale, 3.8 * unitScale, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
    } else if (style === 'led') {
      const rowW = 280 * unitScale;
      const rowH = 26 * unitScale;
      const rowGap = 10 * unitScale;
      const pad = 14 * unitScale;
      const boxW = rowW + pad * 2;
      const boxH = channelCount * rowH + (channelCount - 1) * rowGap + pad * 2;
      const bx = Math.max(12 * scale, Math.min(w - boxW - 12 * scale, centerX - boxW * 0.5));
      const by = Math.max(12 * scale, Math.min(h - boxH - 12 * scale, centerY - boxH * 0.5));

      context.fillStyle = 'rgba(7, 11, 24, 0.82)';
      context.strokeStyle = rgbaCss(primaryRgb, 0.5);
      context.lineWidth = Math.max(1.2, 1.6 * unitScale);
      context.beginPath();
      context.roundRect(bx, by, boxW, boxH, 10 * unitScale);
      context.fill();
      context.stroke();

      const segCount = 24;
      const labelW = 42 * unitScale;
      const meterSpan = rowW - labelW;
      const segSlot = meterSpan / segCount;
      const segW = Math.max(2, segSlot * 0.72);

      for (let c = 0; c < channelCount; c++) {
        const ry = by + pad + c * (rowH + rowGap);
        const val = Math.min(1, vuSmoothed[c]);
        const peak = Math.min(1, vuPeaks[c]);
        const litCount = Math.round(val * segCount);
        const peakSeg = Math.min(segCount - 1, Math.floor(peak * segCount));

        context.fillStyle = 'rgba(226, 232, 240, 0.9)';
        context.font = `700 ${Math.max(9, Math.round(10 * unitScale))}px "JetBrains Mono", monospace`;
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(labels[c], bx + pad, ry + rowH * 0.5);

        for (let s = 0; s < segCount; s++) {
          const sx = bx + pad + labelW + s * segSlot;
          const frac = s / segCount;
          const isLit = s < litCount;
          const isPeak = peakHold && peak > 0.03 && s === peakSeg;
          const segCol =
            frac >= 0.8
              ? accentCss
              : frac >= 0.55
                ? '#facc15'
                : primaryCss;

          context.save();
          if (isLit || isPeak) {
            context.fillStyle = isPeak ? '#ffffff' : segCol;
            context.shadowColor = segCol;
            context.shadowBlur = 8 * unitScale;
          } else {
            context.fillStyle = 'rgba(30, 41, 59, 0.65)';
          }
          context.beginPath();
          context.roundRect(sx, ry + 3 * unitScale, segW, rowH - 6 * unitScale, 2 * unitScale);
          context.fill();
          context.restore();
        }
      }
    } else {
      // 'arc' modern neon radial gauge
      const gaugeR = 54 * unitScale;
      const gap = 32 * unitScale;
      const totalW = channelCount * (gaugeR * 2) + (channelCount - 1) * gap;
      const startX = Math.max(gaugeR + 14 * scale, Math.min(w - totalW + gaugeR - 14 * scale, centerX - totalW * 0.5 + gaugeR));
      const gy = Math.max(gaugeR + 14 * scale, Math.min(h - gaugeR - 14 * scale, centerY));

      const startAng = Math.PI * 0.78;
      const sweepTotal = Math.PI * 1.44;

      for (let c = 0; c < channelCount; c++) {
        const gx = startX + c * (gaugeR * 2 + gap);
        const val = Math.min(1, vuSmoothed[c]);
        const peak = Math.min(1, vuPeaks[c]);

        // Backing plate
        context.fillStyle = 'rgba(7, 11, 24, 0.72)';
        context.beginPath();
        context.arc(gx, gy, gaugeR + 10 * unitScale, 0, Math.PI * 2);
        context.fill();

        // Track arc
        context.strokeStyle = 'rgba(51, 65, 85, 0.55)';
        context.lineWidth = 8 * unitScale;
        context.lineCap = 'round';
        context.beginPath();
        context.arc(gx, gy, gaugeR, startAng, startAng + sweepTotal);
        context.stroke();

        // Active sweep arc
        if (val > 0.01) {
          const activeGrad = context.createLinearGradient(gx - gaugeR, gy, gx + gaugeR, gy);
          activeGrad.addColorStop(0, primaryCss);
          activeGrad.addColorStop(1, accentCss);
          context.save();
          context.strokeStyle = activeGrad;
          context.shadowColor = val >= 0.78 ? accentCss : primaryCss;
          context.shadowBlur = 12 * unitScale;
          context.lineWidth = 8 * unitScale;
          context.lineCap = 'round';
          context.beginPath();
          context.arc(gx, gy, gaugeR, startAng, startAng + sweepTotal * val);
          context.stroke();
          context.restore();
        }

        // Peak tick
        if (peakHold && peak > 0.03) {
          const pAng = startAng + sweepTotal * peak;
          context.fillStyle = '#ffffff';
          context.beginPath();
          context.arc(
            gx + Math.cos(pAng) * gaugeR,
            gy + Math.sin(pAng) * gaugeR,
            3.2 * unitScale,
            0,
            Math.PI * 2,
          );
          context.fill();
        }

        // Channel + dB readout aligned with -20..0..+3 dB scale
        const dbVal = val <= 0.72 ? -20 + (val / 0.72) * 20 : ((val - 0.72) / 0.28) * 3;
        const db = val <= 0.008 ? '-∞' : `${dbVal >= 0.5 ? '+' : ''}${Math.round(dbVal)}dB`;
        context.fillStyle = '#f8fafc';
        context.font = `700 ${Math.max(10, Math.round(13 * unitScale))}px "JetBrains Mono", monospace`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(db, gx, gy - 2 * unitScale);

        context.fillStyle = rgbaCss(primaryRgb, 0.9);
        context.font = `700 ${Math.max(8, Math.round(9.5 * unitScale))}px "Orbitron", sans-serif`;
        context.fillText(labels[c], gx, gy + 24 * unitScale);
      }
    }

    context.restore();
  };

  const drawWaveform = (
    context: CanvasRenderingContext2D,
    w: number,
    h: number,
    scale: number,
    timeData: Uint8Array,
    params: WaveformOverlayParams,
  ) => {
    if (!params.enabled || params.intensity <= 0.005) return;

    const style: WaveformStyle = params.style ?? 'oscilloscope';
    const thickness = Math.max(0.4, Math.min(3.0, params.thickness ?? 1.0));
    const glow = params.glow ?? 1.0;
    const posX = Math.max(0, Math.min(100, params.posX ?? 50)) / 100;
    const posY = Math.max(0, Math.min(100, params.posY ?? 50)) / 100;
    const heightScale = Math.max(0.35, Math.min(2.5, params.height ?? 1.0));
    const widthRatio = Math.max(0.28, Math.min(0.98, (params.width ?? 86) / 100));
    const primaryCss = params.primaryColor || hexNumberToCss(params.palette.tunnelHex);
    const accentCss = params.accentColor || hexNumberToCss(params.palette.accentHex);
    const primaryRgb = parseHexToRgb(primaryCss);
    const accentRgb = parseHexToRgb(accentCss);

    const wfBeatPulse = params.beatSync ? Math.max(0, params.beatPulse ?? 0) : 0;
    const wfBeatGain = params.beatSync ? 0.48 + 0.92 * Math.min(1.3, wfBeatPulse) : 1;
    const wfGlow = params.beatSync ? glow * (0.72 + 1.15 * Math.min(1.3, wfBeatPulse)) : glow;
    const wfThickness = params.beatSync ? thickness * (0.9 + 0.48 * Math.min(1.3, wfBeatPulse)) : thickness;
    const sampleWindow = Math.min(512, timeData.length);
    const offset = findTriggerOffset(timeData, sampleWindow);
    const gain = (0.72 + params.reactivity * 0.48) * heightScale * wfBeatGain;

    context.save();
    context.globalAlpha = Math.max(0, Math.min(1, params.intensity));

    if (style === 'circular') {
      const cx = w * posX;
      const cy = h * posY;
      const baseR = Math.min(w, h) * 0.2 * (widthRatio / 0.86);
      const ampR = baseR * 0.42 * gain;
      const step = 4;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < sampleWindow; i += step) {
        const idx = (offset + i) % timeData.length;
        const s = ((timeData[idx] - 128) / 128) * ampR;
        const ang = (i / sampleWindow) * Math.PI * 2 - Math.PI / 2;
        const r = Math.max(12 * scale, baseR + s);
        pts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
      }

      if (pts.length > 2) {
        if (wfGlow > 0.05) {
          context.shadowColor = primaryCss;
          context.shadowBlur = 16 * scale * wfGlow;
        }
        const grad = context.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
        grad.addColorStop(0, primaryCss);
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1, accentCss);
        context.strokeStyle = grad;
        context.lineWidth = Math.max(1.5, 2.8 * scale * wfThickness);
        context.beginPath();
        context.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          context.lineTo(pts[i].x, pts[i].y);
        }
        context.closePath();
        context.stroke();
      }
      context.restore();
      return;
    }

    const totalW = w * widthRatio;
    const startX = w * posX - totalW * 0.5;
    const centerY = h * posY;
    const maxAmp = h * 0.14 * gain;
    const step = 2;
    const count = Math.floor(sampleWindow / step);

    // Subtle centerline
    context.fillStyle = rgbaCss(primaryRgb, 0.2);
    context.fillRect(startX, centerY - scale * 0.5, totalW, Math.max(1, scale));

    const lineGrad = context.createLinearGradient(startX, 0, startX + totalW, 0);
    lineGrad.addColorStop(0, primaryCss);
    lineGrad.addColorStop(0.5, '#ffffff');
    lineGrad.addColorStop(1, accentCss);

    if (style === 'ribbon') {
      const fillGrad = context.createLinearGradient(0, centerY - maxAmp, 0, centerY + maxAmp);
      fillGrad.addColorStop(0, rgbaCss(accentRgb, 0.55));
      fillGrad.addColorStop(0.5, rgbaCss(primaryRgb, 0.15));
      fillGrad.addColorStop(1, rgbaCss(accentRgb, 0.55));

      context.beginPath();
      context.moveTo(startX, centerY);
      for (let i = 0; i < count; i++) {
        const s = (timeData[(offset + i * step) % timeData.length] - 128) / 128;
        const x = startX + (i / Math.max(1, count - 1)) * totalW;
        const y = centerY - s * maxAmp;
        context.lineTo(x, y);
      }
      context.lineTo(startX + totalW, centerY);
      context.closePath();
      context.fillStyle = fillGrad;
      context.fill();
    }

    if (wfGlow > 0.05) {
      context.shadowColor = primaryCss;
      context.shadowBlur = 14 * scale * wfGlow;
    }
    context.strokeStyle = lineGrad;
    context.lineWidth = Math.max(1.4, 2.6 * scale * wfThickness);
    context.lineJoin = 'round';
    context.lineCap = 'round';

    context.beginPath();
    for (let i = 0; i < count; i++) {
      const s = (timeData[(offset + i * step) % timeData.length] - 128) / 128;
      const x = startX + (i / Math.max(1, count - 1)) * totalW;
      const y = centerY - s * maxAmp;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();

    if (style === 'mirror') {
      context.strokeStyle = rgbaCss(accentRgb, 0.78);
      context.beginPath();
      for (let i = 0; i < count; i++) {
        const s = (timeData[(offset + i * step) % timeData.length] - 128) / 128;
        const x = startX + (i / Math.max(1, count - 1)) * totalW;
        const y = centerY + s * maxAmp;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }

    context.restore();
  };

  return {
    resize(width: number, height: number) {
      const nextW = Math.max(1, Math.round(width));
      const nextH = Math.max(1, Math.round(height));
      if (canvas.width === nextW && canvas.height === nextH) return;
      canvas.width = nextW;
      canvas.height = nextH;
      const oldTex = texture;
      texture = createCanvasTexture();
      quadMat.map = texture;
      quadMat.needsUpdate = true;
      oldTex.dispose();
    },

    update(params: AudioMeterOverlayUpdateParams) {
      const anyEnabled =
        (params.spectrum.enabled && params.spectrum.intensity > 0.005) ||
        (params.vuMeters.enabled && params.vuMeters.intensity > 0.005) ||
        (params.waveform.enabled && params.waveform.intensity > 0.005);

      hasVisibleFrame = anyEnabled;
      if (!anyEnabled || !ctx) {
        return;
      }

      const w = canvas.width;
      const h = canvas.height;
      const scale = Math.max(0.35, h / 1080);

      ctx.clearRect(0, 0, w, h);

      const order = params.layerOrder ?? { waveform: 1, spectrum: 2, vuMeters: 3 };
      const tasks: { order: number; run: () => void }[] = [
        {
          order: order.waveform,
          run: () => drawWaveform(ctx, w, h, scale, params.timeDomainData, params.waveform),
        },
        {
          order: order.spectrum,
          run: () =>
            drawSpectrum(
              ctx,
              w,
              h,
              scale,
              params.delta,
              params.elapsed,
              params.reducedMotion,
              params.isPlaying,
              params.metrics,
              params.frequencyData,
              params.spectrum,
            ),
        },
        {
          order: order.vuMeters,
          run: () =>
            drawVuMeters(
              ctx,
              w,
              h,
              scale,
              params.delta,
              params.isPlaying,
              params.frequencyData,
              params.timeDomainData,
              params.leftTimeDomainData,
              params.rightTimeDomainData,
              params.vuMeters,
            ),
        },
      ];
      tasks.sort((a, b) => a.order - b.order);
      for (let i = 0; i < tasks.length; i++) {
        tasks[i].run();
      }

      texture.needsUpdate = true;
    },

    hasFrame() {
      return hasVisibleFrame;
    },

    renderToCurrentTarget(renderer: THREE.WebGLRenderer) {
      if (!hasVisibleFrame) return;
      renderer.render(overlayScene, overlayCamera);
    },

    renderOverlay(renderer: THREE.WebGLRenderer) {
      if (!hasVisibleFrame) return;
      const prevAutoClear = renderer.autoClear;
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlayScene, overlayCamera);
      renderer.autoClear = prevAutoClear;
      if (prevTarget) {
        renderer.setRenderTarget(prevTarget);
      }
    },

    dispose() {
      quadGeo.dispose();
      quadMat.dispose();
      texture.dispose();
    },
  };
}
