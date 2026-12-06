import * as THREE from 'three';
import {
  DEFAULT_SCROLLER_TEXT,
  type AudioMetrics,
  type PaletteConfig,
} from '../types/visualizer';

export type DoomWallScreenKind = 'spectrum' | 'vu' | 'waveform' | 'scroller';

export const DOOM_WALL_SCREEN_KINDS: DoomWallScreenKind[] = [
  'spectrum',
  'vu',
  'waveform',
  'scroller',
];

export interface DoomWallScreenUpdateParams {
  delta: number;
  elapsed: number;
  reducedMotion: boolean;
  isPlaying: boolean;
  metrics: AudioMetrics;
  frequencyData?: Uint8Array;
  timeDomainData?: Uint8Array;
  leftTimeDomainData?: Float32Array;
  rightTimeDomainData?: Float32Array;
  palette: PaletteConfig;
  primaryColor?: string;
  accentColor?: string;
  reactivity: number;
  scrollerText?: string;
  activeKinds: Record<DoomWallScreenKind, boolean>;
}

export interface DoomWallScreenSystem {
  textures: Record<DoomWallScreenKind, THREE.CanvasTexture>;
  update: (params: DoomWallScreenUpdateParams) => void;
  dispose: () => void;
}

const SCREEN_W = 512;
const SCREEN_H = 256;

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
  if (Number.isNaN(num)) return { r: 56, g: 232, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbaCss(rgb: { r: number; g: number; b: number }, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function sampleLogSpectrum(
  freqData: Uint8Array,
  outValues: Float32Array,
  count: number,
): number {
  const maxBin = Math.max(16, Math.min(freqData.length - 1, Math.round(freqData.length * 0.64)));
  const minBin = 1;
  const ratio = maxBin / minBin;
  const floor = 0.05;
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
      level = (freqData[idx] + (freqData[idx + 1] - freqData[idx]) * frac) / 255;
    } else {
      const b0 = Math.floor(f0);
      const b1 = Math.min(freqData.length, Math.max(b0 + 1, Math.ceil(f1)));
      let sum = 0;
      let peak = 0;
      for (let b = b0; b < b1; b++) {
        const v = freqData[b] / 255;
        sum += v;
        if (v > peak) peak = v;
      }
      level = (sum / Math.max(1, b1 - b0)) * 0.35 + peak * 0.65;
    }

    const gated = Math.max(0, (level - floor) / (1 - floor));
    const tilt = 0.88 + Math.pow(t0, 0.78) * 0.7;
    const val = gated * tilt;
    outValues[i] = val;
    if (val > peakBand) peakBand = val;
  }

  return peakBand;
}

function computeFloatRmsPeak(samples: Float32Array): { rms: number; peak: number } {
  let sumSq = 0;
  let peak = 0;
  const step = Math.max(1, Math.floor(samples.length / 256));
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    const s = samples[i];
    const abs = s < 0 ? -s : s;
    sumSq += s * s;
    if (abs > peak) peak = abs;
    count++;
  }
  return {
    rms: count > 0 ? Math.sqrt(sumSq / count) : 0,
    peak,
  };
}

function computeByteRmsPeak(samples: Uint8Array): { rms: number; peak: number } {
  let sumSq = 0;
  let peak = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 2) {
    const s = (samples[i] - 128) / 128;
    const abs = s < 0 ? -s : s;
    sumSq += s * s;
    if (abs > peak) peak = abs;
    count++;
  }
  return {
    rms: count > 0 ? Math.sqrt(sumSq / count) : 0,
    peak,
  };
}

function findTriggerOffset(timeData: Uint8Array, windowLen: number): number {
  const limit = Math.max(1, timeData.length - windowLen);
  for (let i = 1; i < limit; i++) {
    if (timeData[i - 1] < 128 && timeData[i] >= 128) {
      return i;
    }
  }
  return 0;
}

/**
 * Draws a consistent recessed CRT/OLED monitor housing, subtle scanlines, and corner brackets.
 */
function drawMonitorBackdrop(
  ctx: CanvasRenderingContext2D,
  primaryCss: string,
  primaryRgb: { r: number; g: number; b: number },
  label: string,
  accentCss: string,
) {
  const bg = ctx.createRadialGradient(
    SCREEN_W * 0.5,
    SCREEN_H * 0.45,
    18,
    SCREEN_W * 0.5,
    SCREEN_H * 0.5,
    SCREEN_W * 0.65,
  );
  bg.addColorStop(0, '#0d1526');
  bg.addColorStop(1, '#04070f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  // Subtle CRT horizontal scanline grille
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let y = 0; y < SCREEN_H; y += 4) {
    ctx.fillRect(0, y, SCREEN_W, 1.5);
  }

  // Outer glowing technical frame
  ctx.strokeStyle = rgbaCss(primaryRgb, 0.42);
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, SCREEN_W - 16, SCREEN_H - 16);

  // Corner L-brackets
  const brk = 18;
  ctx.strokeStyle = primaryCss;
  ctx.lineWidth = 3;
  ctx.beginPath();
  // TL
  ctx.moveTo(8, 8 + brk);
  ctx.lineTo(8, 8);
  ctx.lineTo(8 + brk, 8);
  // TR
  ctx.moveTo(SCREEN_W - 8 - brk, 8);
  ctx.lineTo(SCREEN_W - 8, 8);
  ctx.lineTo(SCREEN_W - 8, 8 + brk);
  // BL
  ctx.moveTo(8, SCREEN_H - 8 - brk);
  ctx.lineTo(8, SCREEN_H - 8);
  ctx.lineTo(8 + brk, SCREEN_H - 8);
  // BR
  ctx.moveTo(SCREEN_W - 8 - brk, SCREEN_H - 8);
  ctx.lineTo(SCREEN_W - 8, SCREEN_H - 8);
  ctx.lineTo(SCREEN_W - 8, SCREEN_H - 8 - brk);
  ctx.stroke();

  // Compact top-left monitor title
  ctx.fillStyle = rgbaCss(primaryRgb, 0.85);
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, 20, 16);

  // Static top-right signal tag
  ctx.fillStyle = accentCss;
  ctx.textAlign = 'right';
  ctx.fillText('LIVE', SCREEN_W - 20, 16);
}

/**
 * Manages 4 live CanvasTextures (Spectrum, VU Meters, Waveform, Scroller)
 * designed for instanced wall displays inside the 3D Maze.
 */
export function createDoomWallScreenSystem(maxAnisotropy = 4): DoomWallScreenSystem {
  const createCanvasSurface = () => {
    const canvas = document.createElement('canvas');
    canvas.width = SCREEN_W;
    canvas.height = SCREEN_H;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.anisotropy = maxAnisotropy;
    return { canvas, ctx, texture };
  };

  const surfaces: Record<
    DoomWallScreenKind,
    { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture }
  > = {
    spectrum: createCanvasSurface(),
    vu: createCanvasSurface(),
    waveform: createCanvasSurface(),
    scroller: createCanvasSurface(),
  };

  // Spectrum smoothing state
  const SPEC_BARS = 32;
  const specRaw = new Float32Array(SPEC_BARS);
  const specSmoothed = new Float32Array(SPEC_BARS);
  const specPeaks = new Float32Array(SPEC_BARS);
  const specPeakHold = new Float32Array(SPEC_BARS);
  let specAgc = 0.55;

  // VU needle spring ballistics state (L / R)
  const vuVal = new Float32Array(2);
  const vuVel = new Float32Array(2);
  const vuPeak = new Float32Array(2);
  const vuHold = new Float32Array(2);
  let vuRefDb = -15;

  // Scroller state
  let scrollDist = 0;

  const drawSpectrumScreen = (
    ctx: CanvasRenderingContext2D,
    dt: number,
    elapsed: number,
    isPlaying: boolean,
    metrics: AudioMetrics,
    freqData: Uint8Array | undefined,
    reactivity: number,
    primaryCss: string,
    accentCss: string,
    primaryRgb: { r: number; g: number; b: number },
  ) => {
    drawMonitorBackdrop(ctx, primaryCss, primaryRgb, 'SPECTRUM // 32-BAND FFT', accentCss);

    const react = Math.max(0.4, Math.min(2.2, reactivity));
    let framePeak = 0;
    if (freqData && freqData.length >= 32 && isPlaying) {
      framePeak = sampleLogSpectrum(freqData, specRaw, SPEC_BARS);
    } else {
      // Smooth audio-reactive synthesis for preview / idle mode
      const energy = Math.max(0.08, metrics.overallEnergy);
      for (let i = 0; i < SPEC_BARS; i++) {
        const t = i / (SPEC_BARS - 1);
        const bandMix =
          t < 0.3
            ? metrics.bassEnergy
            : t < 0.68
              ? metrics.midEnergy
              : metrics.highEnergy;
        const ripple =
          0.55 +
          0.45 * Math.sin(elapsed * (3.6 + t * 5.2) + i * 0.72) * Math.cos(elapsed * 2.1 - i * 0.35);
        const v = Math.min(1, (bandMix * 0.85 + energy * 0.35) * ripple);
        specRaw[i] = v;
        if (v > framePeak) framePeak = v;
      }
    }

    if (framePeak > 0.04) {
      const targetAgc = Math.max(0.28, Math.min(1.0, framePeak * 1.05));
      specAgc += (targetAgc - specAgc) * Math.min(1, dt * (targetAgc > specAgc ? 4.0 : 0.7));
    }

    const rise = Math.min(1, dt * 42);
    const fall = Math.min(1, dt * 11);

    const padX = 24;
    const topY = 44;
    const botY = SCREEN_H - 28;
    const chartW = SCREEN_W - padX * 2;
    const chartH = botY - topY;

    // Horizontal reference grid
    ctx.strokeStyle = rgbaCss(primaryRgb, 0.14);
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = topY + (chartH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padX, gy);
      ctx.lineTo(padX + chartW, gy);
      ctx.stroke();
    }

    const slotW = chartW / SPEC_BARS;
    const gap = 3;
    const barW = Math.max(4, slotW - gap);

    const barGrad = ctx.createLinearGradient(0, topY, 0, botY);
    barGrad.addColorStop(0, accentCss);
    barGrad.addColorStop(0.45, primaryCss);
    barGrad.addColorStop(1, rgbaCss(primaryRgb, 0.35));

    ctx.save();
    ctx.shadowColor = primaryCss;
    ctx.shadowBlur = 10;

    for (let i = 0; i < SPEC_BARS; i++) {
      const norm = Math.min(1.05, (specRaw[i] / Math.max(0.24, specAgc)) * (0.72 + 0.32 * react));
      const cur = specSmoothed[i];
      specSmoothed[i] = norm > cur ? cur + (norm - cur) * rise : Math.max(norm, cur - (cur - norm) * fall - dt * 0.25);

      if (specSmoothed[i] >= specPeaks[i]) {
        specPeaks[i] = specSmoothed[i];
        specPeakHold[i] = 0.24;
      } else if (specPeakHold[i] > 0) {
        specPeakHold[i] = Math.max(0, specPeakHold[i] - dt);
      } else {
        specPeaks[i] = Math.max(specSmoothed[i], specPeaks[i] - dt * 0.9);
      }

      const bx = padX + i * slotW + gap * 0.5;
      const bh = Math.max(3, Math.min(1, specSmoothed[i]) * chartH);

      ctx.fillStyle = barGrad;
      ctx.fillRect(bx, botY - bh, barW, bh);

      // Segmented LED cut lines
      ctx.fillStyle = 'rgba(4, 7, 15, 0.45)';
      for (let sy = botY - 8; sy > botY - bh; sy -= 9) {
        ctx.fillRect(bx, sy, barW, 2);
      }

      if (specPeaks[i] > 0.03) {
        const py = botY - Math.min(1, specPeaks[i]) * chartH - 4;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, py, barW, 3);
      }
    }
    ctx.restore();

    // Baseline rule
    ctx.fillStyle = rgbaCss(primaryRgb, 0.65);
    ctx.fillRect(padX, botY + 2, chartW, 2);
  };

  const drawVuScreen = (
    ctx: CanvasRenderingContext2D,
    dt: number,
    elapsed: number,
    isPlaying: boolean,
    metrics: AudioMetrics,
    timeData: Uint8Array | undefined,
    leftData: Float32Array | undefined,
    rightData: Float32Array | undefined,
    reactivity: number,
    primaryCss: string,
    accentCss: string,
    primaryRgb: { r: number; g: number; b: number },
  ) => {
    drawMonitorBackdrop(ctx, primaryCss, primaryRgb, 'VU METERS // STEREO BUS', accentCss);

    const react = Math.max(0.45, Math.min(2.2, reactivity));
    const targets = [0, 0];

    if (isPlaying && (leftData || rightData || timeData)) {
      const fb = !leftData || !rightData ? (timeData ? computeByteRmsPeak(timeData) : null) : null;
      const stL = leftData ? computeFloatRmsPeak(leftData) : fb!;
      let stR = rightData ? computeFloatRmsPeak(rightData) : fb!;
      if (stR.peak < 1e-5 && stL.peak > 1e-4) stR = stL;
      const dbs = [stL, stR].map((st) => 20 * Math.log10(Math.max(1e-5, st.rms * 0.68 + st.peak * 0.32)));
      const meanDb = (dbs[0] + dbs[1]) * 0.5;
      if (meanDb > -46) {
        const refT = Math.max(-28, Math.min(-5, meanDb));
        vuRefDb += (refT - vuRefDb) * Math.min(1, dt * 0.9);
      }
      for (let c = 0; c < 2; c++) {
        const gate = Math.max(0, Math.min(1, (dbs[c] + 50) / 14));
        const pos = Math.max(0, Math.min(1.0, ((dbs[c] - (vuRefDb - 11)) / 23) * (0.8 + 0.25 * react)));
        targets[c] = pos * gate;
      }
    } else {
      const base = Math.min(0.95, (metrics.bassEnergy * 0.55 + metrics.overallEnergy * 0.55) * (0.78 + 0.25 * react));
      targets[0] = Math.max(0.06, Math.min(0.98, base + Math.sin(elapsed * 5.2) * 0.1));
      targets[1] = Math.max(0.06, Math.min(0.98, base + Math.cos(elapsed * 4.7) * 0.1));
    }

    for (let c = 0; c < 2; c++) {
      const diff = targets[c] - vuVal[c];
      const stiffness = diff >= 0 ? 175 : 85;
      const damping = diff >= 0 ? 15 : 12.5;
      vuVel[c] += (diff * stiffness - vuVel[c] * damping) * dt;
      vuVal[c] = Math.max(0, Math.min(1.02, vuVal[c] + vuVel[c] * dt));

      if (vuVal[c] >= vuPeak[c]) {
        vuPeak[c] = vuVal[c];
        vuHold[c] = 0.45;
      } else if (vuHold[c] > 0) {
        vuHold[c] = Math.max(0, vuHold[c] - dt);
      } else {
        vuPeak[c] = Math.max(vuVal[c], vuPeak[c] - dt * 0.6);
      }
    }

    const meterW = 220;
    const meterH = 148;
    const gap = 20;
    const startX = (SCREEN_W - (meterW * 2 + gap)) * 0.5;
    const topY = 44;
    const labels = ['CH L', 'CH R'];
    const tickLabels = ['-20', '-10', '-5', '0', '+3'];

    for (let c = 0; c < 2; c++) {
      const mx = startX + c * (meterW + gap);
      const val = Math.min(1, vuVal[c]);
      const peak = Math.min(1, vuPeak[c]);

      // Meter housing
      ctx.save();
      ctx.fillStyle = 'rgba(11, 18, 34, 0.94)';
      ctx.strokeStyle = rgbaCss(primaryRgb, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(mx, topY, meterW, meterH, 10);
      ctx.fill();
      ctx.stroke();

      const pivotX = mx + meterW * 0.5;
      const pivotY = topY + meterH * 0.92;
      const arcR = meterH * 0.66;
      const startAng = -Math.PI * 0.78;
      const endAng = -Math.PI * 0.22;
      const redStart = startAng + (endAng - startAng) * 0.72;

      // Safe zone arc
      ctx.strokeStyle = primaryCss;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, arcR, startAng, redStart);
      ctx.stroke();

      // Redline arc
      ctx.strokeStyle = accentCss;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, arcR, redStart, endAng);
      ctx.stroke();

      // Ticks & labels
      for (let t = 0; t <= 8; t++) {
        const frac = t / 8;
        const ang = startAng + (endAng - startAng) * frac;
        const major = t % 2 === 0;
        const rIn = arcR - (major ? 10 : 6);
        ctx.strokeStyle = frac >= 0.72 ? accentCss : 'rgba(226, 232, 240, 0.8)';
        ctx.lineWidth = major ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(pivotX + Math.cos(ang) * rIn, pivotY + Math.sin(ang) * rIn);
        ctx.lineTo(pivotX + Math.cos(ang) * (arcR + 2), pivotY + Math.sin(ang) * (arcR + 2));
        ctx.stroke();

        if (major) {
          ctx.fillStyle = frac >= 0.72 ? accentCss : 'rgba(203, 213, 225, 0.88)';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            tickLabels[t / 2] ?? '',
            pivotX + Math.cos(ang) * (arcR - 21),
            pivotY + Math.sin(ang) * (arcR - 21),
          );
        }
      }

      // Peak dot
      if (peak > 0.04) {
        const pAng = startAng + (endAng - startAng) * peak;
        ctx.fillStyle = peak >= 0.72 ? accentCss : '#ffffff';
        ctx.beginPath();
        ctx.arc(
          pivotX + Math.cos(pAng) * (arcR + 6),
          pivotY + Math.sin(pAng) * (arcR + 6),
          3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Needle
      const nAng = startAng + (endAng - startAng) * val;
      ctx.shadowColor = val >= 0.72 ? accentCss : primaryCss;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = val >= 0.72 ? accentCss : '#f8fafc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(pivotX + Math.cos(nAng) * (arcR + 4), pivotY + Math.sin(nAng) * (arcR + 4));
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Pivot cap
      ctx.fillStyle = primaryCss;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY - 2, 6, Math.PI, 0);
      ctx.fill();

      // Channel label & Peak LED
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.font = '700 11px "Orbitron", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(labels[c], mx + 12, topY + 11);

      const isClip = val >= 0.82 || peak >= 0.9;
      ctx.fillStyle = isClip ? accentCss : 'rgba(51, 65, 85, 0.8)';
      if (isClip) {
        ctx.shadowColor = accentCss;
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      ctx.arc(mx + meterW - 16, topY + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Compact bottom stereo LED bar strip
    const ledY = topY + meterH + 14;
    const segCount = 24;
    const barSpan = meterW;
    const segSlot = barSpan / segCount;
    for (let c = 0; c < 2; c++) {
      const bx = startX + c * (meterW + gap);
      const lit = Math.round(Math.min(1, vuVal[c]) * segCount);
      for (let s = 0; s < segCount; s++) {
        const frac = s / segCount;
        ctx.fillStyle =
          s < lit
            ? frac >= 0.8
              ? accentCss
              : frac >= 0.55
                ? '#facc15'
                : primaryCss
            : 'rgba(30, 41, 59, 0.65)';
        ctx.fillRect(bx + s * segSlot, ledY, Math.max(2, segSlot - 2), 16);
      }
    }
  };

  const drawWaveformScreen = (
    ctx: CanvasRenderingContext2D,
    elapsed: number,
    isPlaying: boolean,
    metrics: AudioMetrics,
    timeData: Uint8Array | undefined,
    reactivity: number,
    primaryCss: string,
    accentCss: string,
    primaryRgb: { r: number; g: number; b: number },
    accentRgb: { r: number; g: number; b: number },
  ) => {
    drawMonitorBackdrop(ctx, primaryCss, primaryRgb, 'WAVEFORM // OSCILLOSCOPE', accentCss);

    const padX = 24;
    const topY = 44;
    const botY = SCREEN_H - 26;
    const chartW = SCREEN_W - padX * 2;
    const chartH = botY - topY;
    const midY = topY + chartH * 0.5;

    // Oscilloscope graticule
    ctx.strokeStyle = rgbaCss(primaryRgb, 0.16);
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= 8; gx++) {
      const x = padX + (chartW * gx) / 8;
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x, botY);
      ctx.stroke();
    }
    for (let gy = 0; gy <= 4; gy++) {
      const y = topY + (chartH * gy) / 4;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(padX + chartW, y);
      ctx.stroke();
    }

    // Center axis
    ctx.strokeStyle = rgbaCss(primaryRgb, 0.35);
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(padX + chartW, midY);
    ctx.stroke();

    const gain = (0.75 + Math.max(0.3, Math.min(2.2, reactivity)) * 0.45) * (chartH * 0.44);
    const pointCount = 128;
    const useLive = Boolean(isPlaying && timeData && timeData.length >= 256);
    const sampleWin = useLive ? Math.min(512, timeData!.length) : pointCount;
    const offset = useLive ? findTriggerOffset(timeData!, sampleWin) : 0;

    // Filled ribbon glow under curve
    const areaGrad = ctx.createLinearGradient(0, topY, 0, botY);
    areaGrad.addColorStop(0, rgbaCss(accentRgb, 0.38));
    areaGrad.addColorStop(0.5, rgbaCss(primaryRgb, 0.08));
    areaGrad.addColorStop(1, rgbaCss(accentRgb, 0.38));

    const ys = new Float32Array(pointCount);
    for (let i = 0; i < pointCount; i++) {
      let s: number;
      if (useLive) {
        const idx = (offset + Math.floor((i / (pointCount - 1)) * (sampleWin - 1))) % timeData!.length;
        s = (timeData![idx] - 128) / 128;
      } else {
        const u = (i / (pointCount - 1)) * Math.PI * 2;
        const amp = 0.22 + metrics.bassEnergy * 0.48 + metrics.midEnergy * 0.3;
        s =
          (Math.sin(u * 2 + elapsed * 7.5) * 0.6 +
            Math.sin(u * 5 - elapsed * 11.2) * 0.28 +
            Math.cos(u * 9 + elapsed * 16.0) * 0.14 * (0.4 + metrics.highEnergy)) *
          amp;
      }
      ys[i] = Math.max(topY + 4, Math.min(botY - 4, midY - s * gain));
    }

    ctx.beginPath();
    ctx.moveTo(padX, midY);
    for (let i = 0; i < pointCount; i++) {
      const x = padX + (i / (pointCount - 1)) * chartW;
      ctx.lineTo(x, ys[i]);
    }
    ctx.lineTo(padX + chartW, midY);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Primary glowing trace
    const lineGrad = ctx.createLinearGradient(padX, 0, padX + chartW, 0);
    lineGrad.addColorStop(0, primaryCss);
    lineGrad.addColorStop(0.5, '#ffffff');
    lineGrad.addColorStop(1, accentCss);

    ctx.save();
    ctx.shadowColor = primaryCss;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < pointCount; i++) {
      const x = padX + (i / (pointCount - 1)) * chartW;
      if (i === 0) ctx.moveTo(x, ys[i]);
      else ctx.lineTo(x, ys[i]);
    }
    ctx.stroke();

    // Secondary crisp white core trace
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  const drawScrollerScreen = (
    ctx: CanvasRenderingContext2D,
    dt: number,
    elapsed: number,
    reducedMotion: boolean,
    metrics: AudioMetrics,
    reactivity: number,
    primaryCss: string,
    accentCss: string,
    primaryRgb: { r: number; g: number; b: number },
    accentRgb: { r: number; g: number; b: number },
    rawText: string,
  ) => {
    drawMonitorBackdrop(ctx, primaryCss, primaryRgb, 'DISPLAY // AMIGA SCROLLER', accentCss);

    const effDt = reducedMotion ? 0 : dt;
    scrollDist += 165 * effDt;

    const topBarY = 58;
    const botBarY = SCREEN_H - 42;
    const midY = (topBarY + botBarY) * 0.5;

    // Shimmering copper raster bars
    const shimmer = 0.5 + 0.42 * Math.sin(elapsed * 2.0);
    const drawBar = (y: number, rev: boolean) => {
      const p = rev ? 1 - shimmer : shimmer;
      const g = ctx.createLinearGradient(20, 0, SCREEN_W - 20, 0);
      g.addColorStop(0, rgbaCss(primaryRgb, 0.12));
      g.addColorStop(Math.max(0.06, p - 0.25), rgbaCss(primaryRgb, 0.8));
      g.addColorStop(p, '#ffffff');
      g.addColorStop(Math.min(0.94, p + 0.25), rgbaCss(accentRgb, 0.8));
      g.addColorStop(1, rgbaCss(accentRgb, 0.12));
      ctx.save();
      ctx.shadowColor = primaryCss;
      ctx.shadowBlur = 10;
      ctx.fillStyle = g;
      ctx.fillRect(18, y - 2, SCREEN_W - 36, 4);
      ctx.restore();
    };
    drawBar(topBarY, false);
    drawBar(botBarY, true);

    const normalized = (rawText && rawText.trim().length > 0 ? rawText : DEFAULT_SCROLLER_TEXT)
      .replace(/\r?\n/g, '  •  ');
    const loopText = /[\s•|/-]$/.test(normalized) ? normalized : `${normalized}   •   `;
    const chars = Array.from(loopText);

    const fontPx = 56;
    const fontStr = `800 ${fontPx}px "Orbitron", system-ui, sans-serif`;
    ctx.save();
    ctx.beginPath();
    ctx.rect(16, topBarY + 3, SCREEN_W - 32, botBarY - topBarY - 6);
    ctx.clip();

    ctx.font = fontStr;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const letterSpacing = 3;
    const widths = new Array<number>(chars.length);
    let totalW = 0;
    for (let i = 0; i < chars.length; i++) {
      const cw = ctx.measureText(chars[i]).width + letterSpacing;
      widths[i] = cw;
      totalW += cw;
    }
    totalW = Math.max(1, totalW);

    const audioPulse = Math.min(1.2, (metrics.bassEnergy * 0.7 + metrics.midEnergy * 0.3) * reactivity);
    const waveAmp = reducedMotion ? 0 : 14 + audioPulse * 14;

    const wrappedOffset = scrollDist % totalW;
    let cursorX = SCREEN_W - wrappedOffset;
    // Back up enough copies to cover left edge cleanly
    while (cursorX > 16) {
      cursorX -= totalW;
    }

    const copperShift = 0.08 * Math.sin(elapsed * 2.4);
    let safety = 0;
    while (cursorX < SCREEN_W + fontPx && safety++ < 12) {
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        const cw = widths[i];
        if (cursorX + cw >= 0 && cursorX <= SCREEN_W + fontPx && ch !== ' ') {
          const phase = (cursorX / 190) * Math.PI * 2 - elapsed * 4.4;
          const cy = midY + Math.sin(phase) * waveAmp;

          // Drop shadow
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(2, 4, 12, 0.88)';
          ctx.fillText(ch, cursorX + 3, cy + 3);

          // Copper / neon gradient fill
          const grad = ctx.createLinearGradient(0, cy - fontPx * 0.55, 0, cy + fontPx * 0.55);
          grad.addColorStop(0, '#fff7ed');
          grad.addColorStop(Math.max(0.08, 0.2 + copperShift), primaryCss);
          grad.addColorStop(0.48, '#ffffff');
          grad.addColorStop(0.54, '#241030');
          grad.addColorStop(Math.min(0.88, 0.78 - copperShift), accentCss);
          grad.addColorStop(1, '#fde68a');

          ctx.shadowColor = primaryCss;
          ctx.shadowBlur = 12;
          ctx.fillStyle = grad;
          ctx.fillText(ch, cursorX, cy);
        }
        cursorX += cw;
        if (cursorX > SCREEN_W + fontPx) break;
      }
    }
    ctx.restore();
  };

  return {
    textures: {
      spectrum: surfaces.spectrum.texture,
      vu: surfaces.vu.texture,
      waveform: surfaces.waveform.texture,
      scroller: surfaces.scroller.texture,
    },

    update(params: DoomWallScreenUpdateParams) {
      const dt = Math.max(0.001, Math.min(0.05, params.delta));
      const primaryCss = params.primaryColor || hexNumberToCss(params.palette.tunnelHex);
      const accentCss = params.accentColor || hexNumberToCss(params.palette.accentHex);
      const primaryRgb = parseHexToRgb(primaryCss);
      const accentRgb = parseHexToRgb(accentCss);

      if (params.activeKinds.spectrum) {
        drawSpectrumScreen(
          surfaces.spectrum.ctx,
          dt,
          params.elapsed,
          params.isPlaying,
          params.metrics,
          params.frequencyData,
          params.reactivity,
          primaryCss,
          accentCss,
          primaryRgb,
        );
        surfaces.spectrum.texture.needsUpdate = true;
      }

      if (params.activeKinds.vu) {
        drawVuScreen(
          surfaces.vu.ctx,
          dt,
          params.elapsed,
          params.isPlaying,
          params.metrics,
          params.timeDomainData,
          params.leftTimeDomainData,
          params.rightTimeDomainData,
          params.reactivity,
          primaryCss,
          accentCss,
          primaryRgb,
        );
        surfaces.vu.texture.needsUpdate = true;
      }

      if (params.activeKinds.waveform) {
        drawWaveformScreen(
          surfaces.waveform.ctx,
          params.elapsed,
          params.isPlaying,
          params.metrics,
          params.timeDomainData,
          params.reactivity,
          primaryCss,
          accentCss,
          primaryRgb,
          accentRgb,
        );
        surfaces.waveform.texture.needsUpdate = true;
      }

      if (params.activeKinds.scroller) {
        drawScrollerScreen(
          surfaces.scroller.ctx,
          dt,
          params.elapsed,
          params.reducedMotion,
          params.metrics,
          params.reactivity,
          primaryCss,
          accentCss,
          primaryRgb,
          accentRgb,
          params.scrollerText ?? DEFAULT_SCROLLER_TEXT,
        );
        surfaces.scroller.texture.needsUpdate = true;
      }
    },

    dispose() {
      for (const kind of DOOM_WALL_SCREEN_KINDS) {
        surfaces[kind].texture.dispose();
      }
    },
  };
}
