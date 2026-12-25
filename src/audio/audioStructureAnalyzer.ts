import {
  BOING_STYLE_OPTIONS,
  CITY_COMPANION_OPTIONS,
  CITY_FLIGHT_MODE_OPTIONS,
  CITY_PULSE_BEATS_OPTIONS,
  CITY_STYLE_OPTIONS,
  CITY_TURN_BEATS_OPTIONS,
  CITY_TURN_DIRECTION_OPTIONS,
  COPPER_STYLE_OPTIONS,
  DOOM_MAZE_STYLE_OPTIONS,
  FRACTAL_STYLE_OPTIONS,
  GLENZ_SHAPE_OPTIONS,
  IMAGE_WARP_COLOR_MODE_OPTIONS,
  IMAGE_WARP_MODE_OPTIONS,
  LASER_LAYOUT_OPTIONS,
  NEON_ART_PALETTE_OPTIONS,
  NEON_ART_STYLE_OPTIONS,
  PARTICLE_SWARM_STYLE_OPTIONS,
  PLASMA_STYLE_OPTIONS,
  RING_SHAPE_OPTIONS,
  ROBOT_DJ_ACTION_OPTIONS,
  ROBOT_DJ_CAMERA_OPTIONS,
  ROBOT_DJ_FINISH_OPTIONS,
  SCROLLER_MOTION_OPTIONS,
  SCROLLER_STYLE_OPTIONS,
  SHOCKWAVE_SHAPE_OPTIONS,
  SPECTRUM_STYLE_OPTIONS,
  TESLA_LAYOUT_OPTIONS,
  THEME_PALETTES,
  TUNNEL_TEXTURE_STYLE_OPTIONS,
  VECTOR_BOBS_PATTERN_OPTIONS,
  VECTOR_MOTION_OPTIONS,
  VU_STYLE_OPTIONS,
  WAVEFORM_STYLE_OPTIONS,
  type AudioCueMarker,
  type AudioSection,
  type AudioSectionKind,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type EffectLayerKey,
  type EnvironmentSettingsMap,
  type Plane3dStyle,
  type SpikeBallStyle,
  type ThemeId,
  type TimelineAudioMarker,
  type TimelineEffectClip,
  type TimelineTrack,
  type VectorModelDefinition,
} from '../types/visualizer';
import { BUILTIN_FRACTAL_IMAGES } from '../graphics/imageWarpSystem';
import { getAllMilkdropPresets } from '../graphics/milkdropPresetDecoder';

const MIN_CLIP_SPAN = 3;
const MIN_SECTION_SPAN = 2.4;

const THEME_IDS = Object.keys(THEME_PALETTES) as ThemeId[];
const SHOCKWAVE_NEON_COLORS = [
  '#00f0ff',
  '#ff007f',
  '#a855f7',
  '#ffaa00',
  '#38bdf8',
  '#34d399',
  '#f43f5e',
  '#fde047',
] as const;

const PRESET_VECTOR_MODEL_IDS = [
  'preset-starfighter',
  'preset-cyber-car',
  'preset-orbital-station',
] as const;

const PLANE_3D_STYLES: readonly Plane3dStyle[] = ['grid', 'terrain', 'horizon', 'dots', 'solid'];
const SPIKE_BALL_STYLES: readonly SpikeBallStyle[] = ['solid', 'crystal', 'chrome', 'wireframe'];

interface AnalysisWindow {
  startPct: number;
  endPct: number;
  meanRms: number;
  startRms: number;
  endRms: number;
  lowEnergy: number;
  beatActivity: number;
  prelim: 'silence' | 'beat' | 'noBeat';
}

function percentile(values: number[] | Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Array.from(values).sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickWeighted<T>(items: readonly { value: T; weight: number }[]): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1].value;
}

function pickDifferent<T>(items: readonly T[], avoid?: T): T {
  if (items.length <= 1 || avoid === undefined) return pickRandom(items);
  const filtered = items.filter((item) => item !== avoid);
  return filtered.length > 0 ? pickRandom(filtered) : pickRandom(items);
}

function snapToNearestBeat(pct: number, beatMarkers: number[], maxDeltaPct = 1.35): number {
  if (pct <= 0.6) return 0;
  if (pct >= 99.4) return 100;
  if (!beatMarkers || beatMarkers.length === 0) return round1(pct);

  let best = pct;
  let bestDist = maxDeltaPct;
  for (let i = 0; i < beatMarkers.length; i++) {
    const dist = Math.abs(beatMarkers[i] - pct);
    if (dist < bestDist) {
      bestDist = dist;
      best = beatMarkers[i];
    }
  }
  return round1(best);
}

/**
 * Analyzes a decoded AudioBuffer to detect where beats start/stop,
 * audio fade-ins, fade-outs, beatless breakdowns, buildups, and silence.
 */
export function analyzeAudioBufferStructure(
  buffer: AudioBuffer,
  beatMarkers: number[] = [],
  bpm?: number,
): AudioSection[] {
  const duration = buffer.duration;
  const sampleRate = buffer.sampleRate;
  const channelCount = buffer.numberOfChannels;

  if (!Number.isFinite(duration) || duration < 1 || sampleRate <= 0 || channelCount === 0) {
    return [
      {
        kind: 'beat',
        start: 0,
        end: 100,
        avgEnergy: 0.7,
        beatStrength: 0.7,
        hasBeat: true,
        energySlope: 0,
      },
    ];
  }

  const ch0 = buffer.getChannelData(0);
  const ch1 = channelCount > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = buffer.length;

  // 50 Hz frame rate (20 ms frames) captures kick punch & amplitude ramps accurately
  const frameRate = 50;
  const hop = Math.max(1, Math.floor(sampleRate / frameRate));
  const numFrames = Math.floor(totalSamples / hop);
  if (numFrames < 25) {
    return [
      {
        kind: 'beat',
        start: 0,
        end: 100,
        avgEnergy: 0.7,
        beatStrength: 0.7,
        hasBeat: true,
        energySlope: 0,
      },
    ];
  }

  const rawRms = new Float32Array(numFrames);
  const rawLowRms = new Float32Array(numFrames);
  const lpAlpha = Math.min(1, (2 * Math.PI * 165) / sampleRate);
  let lpState = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    const end = Math.min(totalSamples, start + hop);
    const stride = Math.max(1, Math.floor((end - start) / 48));
    let sumSq = 0;
    let lowSumSq = 0;
    let count = 0;

    for (let i = start; i < end; i += stride) {
      const mono = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      lpState += lpAlpha * (mono - lpState);
      sumSq += mono * mono;
      lowSumSq += lpState * lpState;
      count++;
    }

    rawRms[f] = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawLowRms[f] = count > 0 ? Math.sqrt(lowSumSq / count) : 0;
  }

  const rmsRef = Math.max(0.001, percentile(rawRms, 0.94));
  const lowRef = Math.max(0.001, percentile(rawLowRms, 0.94));

  const normRms = new Float32Array(numFrames);
  const normLow = new Float32Array(numFrames);
  const onsetFlux = new Float32Array(numFrames);

  for (let f = 0; f < numFrames; f++) {
    normRms[f] = clamp(rawRms[f] / rmsRef, 0, 1.4);
    normLow[f] = clamp(rawLowRms[f] / lowRef, 0, 1.4);
  }

  // Positive kick/percussive transient flux
  for (let f = 1; f < numFrames; f++) {
    const lowDiff = Math.max(0, normLow[f] - normLow[f - 1]);
    const fullDiff = Math.max(0, normRms[f] - normRms[f - 1]);
    onsetFlux[f] = lowDiff * 1.45 + fullDiff * 0.4;
  }

  const fluxRef = Math.max(0.02, percentile(onsetFlux, 0.95));
  for (let f = 0; f < numFrames; f++) {
    onsetFlux[f] = clamp(onsetFlux[f] / fluxRef, 0, 1.5);
  }

  // Build musical analysis windows aligned to beats (2-beat / half-bar windows) when available
  const windowEdgesPct: number[] = [0];
  if (beatMarkers.length >= 8) {
    const estBeatSec = bpm && bpm > 0 ? 60 / bpm : duration / beatMarkers.length;
    // Choose 2-beat (~1s) or 4-beat (~2s) windows depending on track length
    const beatsPerWindow = duration > 160 ? 4 : estBeatSec < 0.42 ? 4 : 2;
    for (let i = beatsPerWindow; i < beatMarkers.length; i += beatsPerWindow) {
      const pct = beatMarkers[i];
      if (pct - windowEdgesPct[windowEdgesPct.length - 1] >= 0.8 && 100 - pct >= 0.8) {
        windowEdgesPct.push(pct);
      }
    }
    windowEdgesPct.push(100);
  } else {
    const targetWindowSec = clamp(duration / 40, 1.0, 2.5);
    const numWindows = Math.max(8, Math.round(duration / targetWindowSec));
    for (let w = 1; w < numWindows; w++) {
      windowEdgesPct.push((w / numWindows) * 100);
    }
    windowEdgesPct.push(100);
  }

  const windows: AnalysisWindow[] = [];
  for (let w = 0; w < windowEdgesPct.length - 1; w++) {
    const startPct = windowEdgesPct[w];
    const endPct = windowEdgesPct[w + 1];
    const fStart = clamp(Math.floor((startPct / 100) * numFrames), 0, numFrames - 1);
    const fEnd = clamp(Math.ceil((endPct / 100) * numFrames), fStart + 1, numFrames);
    const span = fEnd - fStart;

    let rmsSum = 0;
    let lowSum = 0;
    let fluxSum = 0;
    let lowSqDiff = 0;
    const windowFlux: number[] = [];

    for (let f = fStart; f < fEnd; f++) {
      rmsSum += normRms[f];
      lowSum += normLow[f];
      fluxSum += onsetFlux[f];
      windowFlux.push(onsetFlux[f]);
    }

    const meanRms = rmsSum / span;
    const meanLow = lowSum / span;
    const meanFlux = fluxSum / span;

    for (let f = fStart; f < fEnd; f++) {
      const d = normLow[f] - meanLow;
      lowSqDiff += d * d;
    }
    // Pulsing kick drums have high low-frequency standard deviation relative to steady pads/drones
    const lowStd = Math.sqrt(lowSqDiff / span);
    const peakFlux = percentile(windowFlux, 0.88);

    // Measure amplitude at the start quarter and end quarter for fade slope tracking
    const qSpan = Math.max(1, Math.floor(span * 0.28));
    let startSum = 0;
    let endSum = 0;
    for (let f = fStart; f < Math.min(fEnd, fStart + qSpan); f++) startSum += normRms[f];
    for (let f = Math.max(fStart, fEnd - qSpan); f < fEnd; f++) endSum += normRms[f];
    const startRms = startSum / Math.min(qSpan, span);
    const endRms = endSum / Math.min(qSpan, span);

    // Beat activity blends kick transient peaks, sustained flux, and low-end pulsation
    const beatActivity = clamp(
      peakFlux * 0.45 + meanFlux * 0.25 + lowStd * 1.15 + meanLow * 0.22,
      0,
      1.5,
    );

    windows.push({
      startPct,
      endPct,
      meanRms,
      startRms,
      endRms,
      lowEnergy: meanLow,
      beatActivity,
      prelim: 'noBeat',
    });
  }

  if (windows.length === 0) {
    return [
      {
        kind: 'beat',
        start: 0,
        end: 100,
        avgEnergy: 0.7,
        beatStrength: 0.7,
        hasBeat: true,
        energySlope: 0,
      },
    ];
  }

  // Adaptive track-relative thresholds
  const rmsValues = windows.map((w) => w.meanRms);
  const beatValues = windows.map((w) => w.beatActivity);
  const p75Rms = percentile(rmsValues, 0.75);
  const p82Beat = percentile(beatValues, 0.82);

  const silenceThresh = Math.max(0.04, p75Rms * 0.11);
  const beatThresh = Math.max(0.24, p82Beat * 0.46);
  const beatMinRms = Math.max(0.14, p75Rms * 0.28);

  for (const w of windows) {
    if (w.meanRms < silenceThresh) {
      w.prelim = 'silence';
    } else if (w.beatActivity >= beatThresh && w.meanRms >= beatMinRms) {
      w.prelim = 'beat';
    } else {
      w.prelim = 'noBeat';
    }
  }

  // Smooth isolated 1-window glitches (hysteresis) while preserving true edge silence
  for (let i = 1; i < windows.length - 1; i++) {
    const prev = windows[i - 1].prelim;
    const next = windows[i + 1].prelim;
    if (prev === next && windows[i].prelim !== prev && windows[i].prelim !== 'silence') {
      windows[i].prelim = prev;
    }
  }

  // Group contiguous windows into raw spans
  interface RawSpan {
    kind: AudioSectionKind;
    startIdx: number;
    endIdx: number; // exclusive
    hasBeat: boolean;
  }

  const rawSpans: RawSpan[] = [];
  for (let i = 0; i < windows.length; i++) {
    const kind: AudioSectionKind =
      windows[i].prelim === 'silence'
        ? 'silence'
        : windows[i].prelim === 'beat'
          ? 'beat'
          : 'breakdown';
    const hasBeat = windows[i].prelim === 'beat';
    const last = rawSpans[rawSpans.length - 1];
    if (last && last.kind === kind) {
      last.endIdx = i + 1;
    } else {
      rawSpans.push({ kind, startIdx: i, endIdx: i + 1, hasBeat });
    }
  }

  const buildSection = (
    kind: AudioSectionKind,
    startIdx: number,
    endIdx: number,
    hasBeat: boolean,
  ): AudioSection => {
    const slice = windows.slice(startIdx, endIdx);
    const avgEnergy =
      slice.reduce((acc, w) => acc + w.meanRms, 0) / Math.max(1, slice.length);
    const beatStrength =
      slice.reduce((acc, w) => acc + w.beatActivity, 0) / Math.max(1, slice.length);
    const firstRms = slice[0]?.startRms ?? avgEnergy;
    const lastRms = slice[slice.length - 1]?.endRms ?? avgEnergy;
    return {
      kind,
      start: round1(windows[startIdx].startPct),
      end: round1(windows[endIdx - 1].endPct),
      avgEnergy: clamp(avgEnergy, 0, 1),
      beatStrength: clamp(beatStrength, 0, 1),
      hasBeat,
      energySlope: clamp(lastRms - firstRms, -1, 1),
    };
  };

  // Refine each span to detect fade-ins, fade-outs, and buildups
  const refined: AudioSection[] = [];
  const trackPeakRms = Math.max(0.25, percentile(rmsValues, 0.9));

  for (let sIdx = 0; sIdx < rawSpans.length; sIdx++) {
    const span = rawSpans[sIdx];
    const prevSpan = sIdx > 0 ? rawSpans[sIdx - 1] : null;
    const nextSpan = sIdx < rawSpans.length - 1 ? rawSpans[sIdx + 1] : null;
    const count = span.endIdx - span.startIdx;

    if (span.kind === 'silence') {
      refined.push(buildSection('silence', span.startIdx, span.endIdx, false));
      continue;
    }

    const firstWin = windows[span.startIdx];
    const lastWin = windows[span.endIdx - 1];

    // 1. Detect Fade-In at track start or emerging out of silence
    const startsFromQuiet =
      (sIdx === 0 || prevSpan?.kind === 'silence') &&
      firstWin.startRms < trackPeakRms * 0.42;

    let workStart = span.startIdx;
    let workEnd = span.endIdx;

    if (startsFromQuiet && count >= 1) {
      // Walk forward while energy keeps rising toward steady-state level
      let rampEnd = workStart;
      let peakReached = firstWin.startRms;
      const targetLevel = Math.min(trackPeakRms * 0.78, Math.max(0.35, p75Rms * 0.75));
      for (let i = workStart; i < workEnd; i++) {
        const w = windows[i];
        if (w.endRms >= peakReached - 0.05) {
          peakReached = Math.max(peakReached, w.endRms, w.meanRms);
          rampEnd = i + 1;
          if (w.meanRms >= targetLevel && i > workStart) {
            break;
          }
        } else {
          break;
        }
      }
      const rampGain = peakReached - firstWin.startRms;
      const rampPctSpan = windows[rampEnd - 1].endPct - windows[workStart].startPct;
      if (rampGain >= 0.16 && rampPctSpan >= 1.5 && rampEnd <= workEnd) {
        // Only split off fadeIn if the entire span is a fade-in or leaves a viable remainder
        const remainderPct =
          rampEnd < workEnd ? windows[workEnd - 1].endPct - windows[rampEnd].startPct : 0;
        const splitEnd = remainderPct >= MIN_SECTION_SPAN ? rampEnd : workEnd;
        refined.push(buildSection('fadeIn', workStart, splitEnd, span.hasBeat));
        workStart = splitEnd;
      }
    }

    if (workStart >= workEnd) continue;

    // 2. Detect Fade-Out at track end or decaying into silence
    const endsIntoQuiet =
      (sIdx === rawSpans.length - 1 || nextSpan?.kind === 'silence') &&
      lastWin.endRms < trackPeakRms * 0.42;

    let pendingFadeOut: AudioSection | null = null;
    if (endsIntoQuiet && workEnd - workStart >= 1) {
      let rampStart = workEnd - 1;
      let startLevel = lastWin.endRms;
      const targetLevel = Math.min(trackPeakRms * 0.75, Math.max(0.35, p75Rms * 0.72));
      for (let i = workEnd - 1; i >= workStart; i--) {
        const w = windows[i];
        if (w.startRms >= startLevel - 0.05) {
          startLevel = Math.max(startLevel, w.startRms, w.meanRms);
          rampStart = i;
          if (w.meanRms >= targetLevel && i < workEnd - 1) {
            break;
          }
        } else {
          break;
        }
      }
      const rampDrop = startLevel - lastWin.endRms;
      const rampPctSpan = windows[workEnd - 1].endPct - windows[rampStart].startPct;
      if (rampDrop >= 0.16 && rampPctSpan >= 1.5) {
        const beforePct =
          rampStart > workStart ? windows[rampStart - 1].endPct - windows[workStart].startPct : 0;
        const splitStart = beforePct >= MIN_SECTION_SPAN ? rampStart : workStart;
        pendingFadeOut = buildSection('fadeOut', splitStart, workEnd, span.hasBeat);
        workEnd = splitStart;
      }
    }

    // 3. Classify remaining middle span (beat vs breakdown + buildup before a beat drop)
    if (workStart < workEnd) {
      if (span.kind === 'beat') {
        refined.push(buildSection('beat', workStart, workEnd, true));
      } else {
        // Non-beat section: check if it ramps up into an upcoming beat drop (buildup)
        const leadsIntoBeat = nextSpan?.kind === 'beat' && !pendingFadeOut;
        const remCount = workEnd - workStart;
        if (leadsIntoBeat && remCount >= 2) {
          const halfIdx = workStart + Math.floor(remCount * 0.55);
          const firstHalfAvg =
            windows.slice(workStart, halfIdx).reduce((a, w) => a + w.meanRms, 0) /
            Math.max(1, halfIdx - workStart);
          const secondHalfAvg =
            windows.slice(halfIdx, workEnd).reduce((a, w) => a + w.meanRms, 0) /
            Math.max(1, workEnd - halfIdx);
          const tailSlope = windows[workEnd - 1].endRms - windows[halfIdx].startRms;
          const tailPct = windows[workEnd - 1].endPct - windows[halfIdx].startPct;
          const headPct = windows[halfIdx - 1].endPct - windows[workStart].startPct;

          if (secondHalfAvg > firstHalfAvg + 0.06 || tailSlope > 0.12) {
            if (headPct >= MIN_SECTION_SPAN && tailPct >= MIN_SECTION_SPAN) {
              refined.push(buildSection('breakdown', workStart, halfIdx, false));
              refined.push(buildSection('buildup', halfIdx, workEnd, false));
            } else {
              refined.push(buildSection('buildup', workStart, workEnd, false));
            }
          } else {
            refined.push(buildSection('breakdown', workStart, workEnd, false));
          }
        } else if (
          leadsIntoBeat &&
          windows[workEnd - 1].endRms - windows[workStart].startRms > 0.1
        ) {
          refined.push(buildSection('buildup', workStart, workEnd, false));
        } else {
          refined.push(buildSection('breakdown', workStart, workEnd, false));
        }
      }
    }

    if (pendingFadeOut) {
      refined.push(pendingFadeOut);
    }
  }

  return normalizeSections(refined, beatMarkers);
}

/**
 * Cleans up tiny fragments, merges adjacent identical section kinds,
 * and snaps interior boundaries to nearby beat markers.
 */
function normalizeSections(sections: AudioSection[], beatMarkers: number[]): AudioSection[] {
  if (sections.length === 0) {
    return [
      {
        kind: 'beat',
        start: 0,
        end: 100,
        avgEnergy: 0.7,
        beatStrength: 0.7,
        hasBeat: true,
        energySlope: 0,
      },
    ];
  }

  // Snap shared boundaries to beats and keep gapless [0..100] coverage
  const cleaned: AudioSection[] = sections.map((s) => ({ ...s }));
  cleaned[0].start = 0;
  cleaned[cleaned.length - 1].end = 100;

  for (let i = 0; i < cleaned.length - 1; i++) {
    const snapped = snapToNearestBeat(cleaned[i].end, beatMarkers, 1.2);
    cleaned[i].end = snapped;
    cleaned[i + 1].start = snapped;
  }

  // Merge tiny interior sections (< MIN_SECTION_SPAN) into their closest neighbor
  const merged: AudioSection[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const cur = cleaned[i];
    const span = cur.end - cur.start;
    const isEdgeFadeOrSilence =
      (i === 0 || i === cleaned.length - 1) &&
      (cur.kind === 'silence' || cur.kind === 'fadeIn' || cur.kind === 'fadeOut');

    if (span < 0.4) continue;

    if (span < MIN_SECTION_SPAN && !isEdgeFadeOrSilence && merged.length > 0) {
      merged[merged.length - 1].end = cur.end;
      continue;
    }

    const prev = merged[merged.length - 1];
    if (prev && prev.kind === cur.kind) {
      const prevSpan = Math.max(0.1, prev.end - prev.start);
      const totalSpan = prevSpan + span;
      prev.end = cur.end;
      prev.avgEnergy = (prev.avgEnergy * prevSpan + cur.avgEnergy * span) / totalSpan;
      prev.beatStrength = (prev.beatStrength * prevSpan + cur.beatStrength * span) / totalSpan;
      prev.hasBeat = prev.hasBeat || cur.hasBeat;
    } else {
      merged.push(cur);
    }
  }

  if (merged.length === 0) {
    return [
      {
        kind: 'beat',
        start: 0,
        end: 100,
        avgEnergy: 0.7,
        beatStrength: 0.7,
        hasBeat: true,
        energySlope: 0,
      },
    ];
  }

  merged[0].start = 0;
  merged[merged.length - 1].end = 100;
  return merged;
}

/**
 * Exact musical sections for the built-in 16-bar Procedural Progressive Trance demo track:
 * Bars 0-7: Driving Beat | Bars 8-11: Breakdown (beat stops) | Bars 12-14: Buildup | Bar 15: Beat Climax
 */
export function buildDemoAudioSections(): AudioSection[] {
  return [
    {
      kind: 'beat',
      start: 0,
      end: 50,
      avgEnergy: 0.84,
      beatStrength: 0.92,
      hasBeat: true,
      energySlope: 0.04,
    },
    {
      kind: 'breakdown',
      start: 50,
      end: 75,
      avgEnergy: 0.24,
      beatStrength: 0.08,
      hasBeat: false,
      energySlope: 0.0,
    },
    {
      kind: 'buildup',
      start: 75,
      end: 93.8,
      avgEnergy: 0.58,
      beatStrength: 0.65,
      hasBeat: true,
      energySlope: 0.44,
    },
    {
      kind: 'beat',
      start: 93.8,
      end: 100,
      avgEnergy: 0.94,
      beatStrength: 0.98,
      hasBeat: true,
      energySlope: 0.1,
    },
  ];
}

/**
 * Builds timeline markers for the built-in 16-bar Progressive Trance demo track:
 * Breakdown, Buildup, Double-Beat snare roll accents, and Climax Drop.
 */
export function buildDemoTimelineAudioMarkers(
  sections: AudioSection[] = buildDemoAudioSections(),
): TimelineAudioMarker[] {
  const markers: TimelineAudioMarker[] = [];
  sections.forEach((sec, idx) => {
    const prev = idx > 0 ? sections[idx - 1] : null;
    if (sec.kind === 'breakdown' && sec.start > 0.3) {
      markers.push({
        id: `det-demo-break-${idx}`,
        percent: round2(sec.start),
        kind: 'breakdown',
        label: 'Breakdown',
        shortLabel: 'BREAK',
      });
    } else if (sec.kind === 'buildup' && sec.start > 0.3) {
      markers.push({
        id: `det-demo-build-${idx}`,
        percent: round2(sec.start),
        kind: 'buildup',
        label: 'Buildup',
        shortLabel: 'BUILD',
      });
    } else if (sec.kind === 'beat' && sec.start > 0.3) {
      markers.push({
        id: `det-demo-drop-${idx}`,
        percent: round2(sec.start),
        kind: 'drop',
        label: prev?.kind === 'buildup' ? 'Beat Drop' : 'Beat In',
        shortLabel: prev?.kind === 'buildup' ? 'DROP' : 'BEAT',
      });
    }
  });

  // Bar 14 double-beat snare roll & rapid fill leading into the bar 15 drop
  markers.push(
    {
      id: 'det-demo-dbl-1',
      percent: 87.5,
      kind: 'doubleBeat',
      label: 'Double Beat Roll',
      shortLabel: '2×',
    },
    {
      id: 'det-demo-dbl-2',
      percent: 90.63,
      kind: 'doubleBeat',
      label: 'Double Beat Fill',
      shortLabel: '2×',
    },
  );

  return markers.sort((a, b) => a.percent - b.percent);
}

/**
 * Extracts musical timeline markers from an AudioBuffer, detected beat grid, and song sections:
 * Drops / Beat entries, Buildups, Breakdowns, Fade-Ins/Outs, and Double-Beat (half-beat / rapid fill) hits.
 */
export function detectTimelineAudioMarkers(
  buffer: AudioBuffer,
  beatMarkers: number[],
  audioSections: AudioSection[],
): TimelineAudioMarker[] {
  const markers: TimelineAudioMarker[] = [];

  // 1. Structural section boundary markers (Drops, Buildups, Breakdowns, Fades)
  for (let i = 0; i < audioSections.length; i++) {
    const sec = audioSections[i];
    const prev = i > 0 ? audioSections[i - 1] : null;
    const pct = round2(clamp(sec.start, 0, 100));

    if (sec.kind === 'silence') continue;

    if (sec.kind === 'beat') {
      if (pct > 0.35) {
        const isDrop = prev?.kind === 'buildup' || prev?.kind === 'breakdown';
        markers.push({
          id: `det-sec-${i}-drop`,
          percent: pct,
          kind: 'drop',
          label: isDrop ? 'Beat Drop' : 'Beat Start',
          shortLabel: isDrop ? 'DROP' : 'BEAT',
        });
      }
    } else if (sec.kind === 'buildup') {
      markers.push({
        id: `det-sec-${i}-buildup`,
        percent: pct,
        kind: 'buildup',
        label: 'Buildup',
        shortLabel: 'BUILD',
      });
    } else if (sec.kind === 'breakdown') {
      if (pct > 0.35) {
        markers.push({
          id: `det-sec-${i}-breakdown`,
          percent: pct,
          kind: 'breakdown',
          label: 'Breakdown',
          shortLabel: 'BREAK',
        });
      }
    } else if (sec.kind === 'fadeIn') {
      if (sec.end - sec.start >= 1.5) {
        markers.push({
          id: `det-sec-${i}-fadein`,
          percent: pct,
          kind: 'fadeIn',
          label: 'Fade In',
          shortLabel: 'FADE IN',
        });
      }
    } else if (sec.kind === 'fadeOut') {
      if (pct > 1 && sec.end - sec.start >= 1.5) {
        markers.push({
          id: `det-sec-${i}-fadeout`,
          percent: pct,
          kind: 'fadeOut',
          label: 'Fade Out',
          shortLabel: 'FADE OUT',
        });
      }
    }
  }

  // 2. Double-beat / half-beat percussive fill detection between consecutive beats
  const duration = buffer.duration;
  const sampleRate = buffer.sampleRate;
  const channelCount = buffer.numberOfChannels;
  if (
    beatMarkers.length >= 4 &&
    Number.isFinite(duration) &&
    duration >= 2 &&
    sampleRate > 0 &&
    channelCount > 0
  ) {
    const ch0 = buffer.getChannelData(0);
    const ch1 = channelCount > 1 ? buffer.getChannelData(1) : null;
    const totalSamples = buffer.length;

    // 100 Hz envelope (10ms frames) to resolve crisp half-beat / double-kick / snare-roll transients
    const frameRate = 100;
    const hop = Math.max(1, Math.floor(sampleRate / frameRate));
    const numFrames = Math.floor(totalSamples / hop);

    if (numFrames >= 40) {
      const lowEnv = new Float32Array(numFrames);
      const fullEnv = new Float32Array(numFrames);
      const stride = Math.max(1, Math.floor(hop / 48));
      const lpAlpha = Math.min(1, (2 * Math.PI * 210) / (sampleRate / stride));
      let lpState = 0;

      for (let f = 0; f < numFrames; f++) {
        const start = f * hop;
        const end = Math.min(totalSamples, start + hop);
        let lowSq = 0;
        let fullSq = 0;
        let count = 0;
        for (let s = start; s < end; s += stride) {
          const mono = ch1 ? (ch0[s] + ch1[s]) * 0.5 : ch0[s];
          lpState += lpAlpha * (mono - lpState);
          lowSq += lpState * lpState;
          fullSq += mono * mono;
          count++;
        }
        lowEnv[f] = count > 0 ? Math.sqrt(lowSq / count) : 0;
        fullEnv[f] = count > 0 ? Math.sqrt(fullSq / count) : 0;
      }

      const onset = new Float32Array(numFrames);
      for (let f = 1; f < numFrames; f++) {
        const lowDiff = Math.max(0, lowEnv[f] - lowEnv[f - 1]);
        const fullDiff = Math.max(0, fullEnv[f] - fullEnv[f - 1]);
        onset[f] = lowDiff * 1.25 + fullDiff * 0.75;
      }

      const peakInRange = (f0: number, f1: number): { val: number; idx: number } => {
        const lo = clamp(Math.floor(f0), 0, numFrames - 1);
        const hi = clamp(Math.ceil(f1), lo, numFrames - 1);
        let bestVal = 0;
        let bestIdx = lo;
        for (let f = lo; f <= hi; f++) {
          if (onset[f] > bestVal) {
            bestVal = onset[f];
            bestIdx = f;
          }
        }
        return { val: bestVal, idx: bestIdx };
      };

      const beatPeaks: number[] = [];
      for (let b = 0; b < beatMarkers.length; b++) {
        const centerFrame = (beatMarkers[b] / 100) * numFrames;
        beatPeaks.push(peakInRange(centerFrame - 3, centerFrame + 3).val);
      }

      const refBeatPeak = Math.max(1e-4, percentile(beatPeaks, 0.78));
      const candidates: { percent: number; score: number }[] = [];

      for (let b = 0; b < beatMarkers.length - 1; b++) {
        const b0 = beatMarkers[b];
        const b1 = beatMarkers[b + 1];
        const spanPct = b1 - b0;
        if (spanPct <= 0.05) continue;

        const f0 = (b0 / 100) * numFrames;
        const f1 = (b1 / 100) * numFrames;
        const beatSpanFrames = f1 - f0;
        if (beatSpanFrames < 10) continue;

        const mainBeatVal = Math.max(beatPeaks[b], beatPeaks[b + 1] ?? 0);
        if (mainBeatVal < refBeatPeak * 0.32) continue;

        // Inspect half-beat window (36%..64% between beats) for double-kick / snare-roll hits
        const halfWin = peakInRange(f0 + beatSpanFrames * 0.36, f0 + beatSpanFrames * 0.64);
        const quietBefore = peakInRange(f0 + beatSpanFrames * 0.18, f0 + beatSpanFrames * 0.3);
        const quietAfter = peakInRange(f0 + beatSpanFrames * 0.7, f0 + beatSpanFrames * 0.82);
        const localFloor = (quietBefore.val + quietAfter.val) * 0.5;

        const threshold = Math.max(refBeatPeak * 0.56, mainBeatVal * 0.52);
        if (halfWin.val >= threshold && halfWin.val >= localFloor * 1.45) {
          const hitPct = round2(clamp((halfWin.idx / numFrames) * 100, 0, 100));
          const tooCloseToSection = markers.some((m) => Math.abs(m.percent - hitPct) < 0.75);
          if (!tooCloseToSection) {
            candidates.push({
              percent: hitPct,
              score: halfWin.val / Math.max(refBeatPeak, 1e-4),
            });
          }
        }
      }

      // Deduplicate closely spaced hits into clean double-beat accents (keep strongest, max 36)
      const minSpacingPct = Math.max(0.85, (0.45 / duration) * 100);
      const selected: { percent: number; score: number }[] = [];
      const sortedByScore = [...candidates].sort((a, b) => b.score - a.score);
      for (const cand of sortedByScore) {
        if (selected.length >= 36) break;
        if (selected.every((s) => Math.abs(s.percent - cand.percent) >= minSpacingPct)) {
          selected.push(cand);
        }
      }

      selected
        .sort((a, b) => a.percent - b.percent)
        .forEach((hit, idx) => {
          markers.push({
            id: `det-dbl-${idx}-${Math.round(hit.percent * 100)}`,
            percent: hit.percent,
            kind: 'doubleBeat',
            label: 'Double Beat',
            shortLabel: '2×',
          });
        });
    }
  }

  return markers.sort((a, b) => a.percent - b.percent);
}

/**
 * Fallback structure estimator when only downsampled waveform peaks are available.
 */
export function analyzePeaksFallback(
  peaks: number[],
  beatMarkers: number[] = [],
): AudioSection[] {
  if (!peaks || peaks.length < 8) {
    return [
      { kind: 'fadeIn', start: 0, end: 10, avgEnergy: 0.35, beatStrength: 0.2, hasBeat: false, energySlope: 0.35 },
      { kind: 'beat', start: 10, end: 46, avgEnergy: 0.82, beatStrength: 0.85, hasBeat: true, energySlope: 0.05 },
      { kind: 'breakdown', start: 46, end: 64, avgEnergy: 0.3, beatStrength: 0.15, hasBeat: false, energySlope: -0.05 },
      { kind: 'buildup', start: 64, end: 72, avgEnergy: 0.58, beatStrength: 0.5, hasBeat: false, energySlope: 0.32 },
      { kind: 'beat', start: 72, end: 90, avgEnergy: 0.88, beatStrength: 0.9, hasBeat: true, energySlope: 0 },
      { kind: 'fadeOut', start: 90, end: 100, avgEnergy: 0.32, beatStrength: 0.2, hasBeat: false, energySlope: -0.4 },
    ];
  }

  const binCount = 20;
  const binSize = peaks.length / binCount;
  const binAvgs: number[] = [];
  const binStds: number[] = [];

  for (let b = 0; b < binCount; b++) {
    const from = Math.floor(b * binSize);
    const to = Math.max(from + 1, Math.floor((b + 1) * binSize));
    let sum = 0;
    for (let i = from; i < to; i++) sum += peaks[i] ?? 0;
    const avg = sum / (to - from);
    let sq = 0;
    for (let i = from; i < to; i++) {
      const d = (peaks[i] ?? 0) - avg;
      sq += d * d;
    }
    binAvgs.push(avg);
    binStds.push(Math.sqrt(sq / (to - from)));
  }

  const p75 = percentile(binAvgs, 0.75);
  const raw: AudioSection[] = [];

  for (let b = 0; b < binCount; b++) {
    const start = (b / binCount) * 100;
    const end = ((b + 1) / binCount) * 100;
    const avg = binAvgs[b];
    const prevAvg = b > 0 ? binAvgs[b - 1] : 0;
    const nextAvg = b < binCount - 1 ? binAvgs[b + 1] : 0;

    let kind: AudioSectionKind = 'breakdown';
    let hasBeat = false;

    if (avg < Math.max(0.1, p75 * 0.22)) {
      kind = 'silence';
    } else if (b <= 2 && avg < p75 * 0.75 && nextAvg > avg + 0.08) {
      kind = 'fadeIn';
    } else if (b >= binCount - 3 && avg < p75 * 0.75 && prevAvg > avg + 0.08) {
      kind = 'fadeOut';
    } else if (avg >= Math.max(0.36, p75 * 0.78)) {
      kind = 'beat';
      hasBeat = true;
    } else if (nextAvg >= Math.max(0.36, p75 * 0.78) && nextAvg - avg > 0.1) {
      kind = 'buildup';
    }

    raw.push({
      kind,
      start,
      end,
      avgEnergy: avg,
      beatStrength: clamp(avg * 0.7 + binStds[b] * 1.4, 0, 1),
      hasBeat,
      energySlope: clamp(nextAvg - prevAvg, -1, 1),
    });
  }

  return normalizeSections(raw, beatMarkers);
}

function buildEffectExtras(
  effectKey: EffectLayerKey,
  theme: ThemeId,
  section: AudioSection,
  recommended: EnvironmentSettingsMap['tunnel']['effects'],
  vectorModelIds: readonly string[],
  milkdropPresetIds: readonly string[],
  fractalImageIds: readonly string[],
): Partial<TimelineEffectClip> {
  const calm = section.kind === 'breakdown' || section.kind === 'fadeIn' || section.kind === 'fadeOut';
  const highEnergy = section.kind === 'beat' || section.kind === 'buildup';

  switch (effectKey) {
    case 'tunnel':
      return {
        theme,
        solidTunnel: Math.random() < 0.72 ? recommended.solidTunnel : !recommended.solidTunnel,
        tunnelTextureStyle: pickRandom(TUNNEL_TEXTURE_STYLE_OPTIONS).id,
        tunnelWallRotation: highEnergy && Math.random() < 0.55,
        tunnelFlightSpeed: round2(highEnergy ? randomRange(0.95, 1.45) : randomRange(0.55, 0.85)),
        intensity: round2(highEnergy ? randomRange(0.92, 1.2) : randomRange(0.7, 0.92)),
      };
    case 'tunnelRings':
      return {
        theme,
        ringShape: pickRandom(RING_SHAPE_OPTIONS).id,
        intensity: round2(highEnergy ? randomRange(0.9, 1.2) : randomRange(0.7, 0.92)),
      };
    case 'warpPortals':
      return {
        theme,
        portalSpinSpeed: round2(calm ? randomRange(0.35, 0.7) : randomRange(0.9, 1.55)),
        intensity: round2(calm ? randomRange(0.75, 0.95) : randomRange(0.9, 1.15)),
      };
    case 'milkyWaySky':
    case 'nebulaClouds':
    case 'starfield':
      return {
        theme,
        starSpeed: round2(calm ? randomRange(0.4, 0.75) : randomRange(0.95, 1.55)),
      };
    case 'speedStreaks':
      return {
        theme,
        streakSpeed: round2(
          section.kind === 'buildup'
            ? randomRange(1.25, 1.75)
            : highEnergy
              ? randomRange(1.0, 1.5)
              : randomRange(0.5, 0.8),
        ),
      };
    case 'plane3d':
      return {
        theme,
        planeStyle: calm ? pickRandom(['horizon', 'dots', 'grid'] as const) : pickRandom(PLANE_3D_STYLES),
        planeMirror: highEnergy && Math.random() < 0.45,
        planeSpeed: round2(calm ? randomRange(0.42, 0.72) : randomRange(0.9, 1.4)),
      };
    case 'cityFlythrough': {
      const companion =
        highEnergy && Math.random() < 0.65 ? pickRandom(CITY_COMPANION_OPTIONS.slice(1)).id : 'none';
      const turnBeatsOpt = pickRandom(CITY_TURN_BEATS_OPTIONS.slice(1)).id;
      const pulseBeatsOpt = pickRandom(CITY_PULSE_BEATS_OPTIONS).id;
      return {
        theme,
        cityStyle: pickRandom(CITY_STYLE_OPTIONS).id,
        cityFlightMode: pickRandom(CITY_FLIGHT_MODE_OPTIONS).id,
        cityTurnBeats: turnBeatsOpt === 16 ? undefined : turnBeatsOpt,
        cityTurnDirection: pickRandom(CITY_TURN_DIRECTION_OPTIONS.slice(0, 2)).id,
        cityPulseBeats: pulseBeatsOpt === 0 ? undefined : pulseBeatsOpt,
        cityReverse: Math.random() < 0.2 ? true : undefined,
        cityCompanionEffect: companion === 'none' ? undefined : companion,
        cityCompanionModelId:
          companion === 'vectorModels' ? pickRandom(vectorModelIds) : undefined,
      };
    }
    case 'doomMaze': {
      return {
        theme,
        doomMazeStyle: pickRandom(DOOM_MAZE_STYLE_OPTIONS).id,
        doomMazeSpeed: round2(calm ? randomRange(0.7, 1.0) : randomRange(1.0, 1.55)),
        doomMazeDoorFreq: round2(randomRange(0.45, 0.85)),
        doomMazeRoomRatio: round2(randomRange(0.35, 0.7)),
        doomMazeOutdoorRatio: round2(randomRange(0.25, 0.55)),
        doomMazeSeed: Math.floor(randomRange(1, 40)),
      };
    }
    case 'cloudFlythrough': {
      const storminess = calm
        ? round2(randomRange(0.05, 0.28))
        : section.kind === 'buildup'
          ? round2(randomRange(0.45, 0.72))
          : round2(randomRange(0.68, 0.96));
      return {
        theme,
        cloudStorminess: storminess,
        cloudSpeed: round2(calm ? randomRange(0.65, 1.0) : randomRange(1.05, 1.65)),
        cloudRain: calm ? 0.5 : round2(randomRange(0.95, 1.45)),
        cloudLightning: calm ? 0.4 : round2(randomRange(1.0, 1.55)),
      };
    }
    case 'vectorModels':
      return {
        theme,
        vectorModelId: pickRandom(vectorModelIds),
        vectorMotionMode: calm ? pickRandom(['hover', 'orbit'] as const) : pickRandom(VECTOR_MOTION_OPTIONS).id,
      };
    case 'robotDj':
      return {
        theme,
        robotDjAction: pickRandom(ROBOT_DJ_ACTION_OPTIONS).id,
        robotDjFinish: pickRandom(ROBOT_DJ_FINISH_OPTIONS).id,
        robotDjCameraMode: pickRandom(ROBOT_DJ_CAMERA_OPTIONS).id,
        robotDjOrbitSpeed: round2(randomRange(0.28, 0.72)),
      };
    case 'spikeBall':
      return {
        theme,
        spikeBallStyle: pickRandom(SPIKE_BALL_STYLES),
        spikeBallBeatSync: section.hasBeat,
      };
    case 'boingBall':
      return {
        theme,
        boingStyle: pickRandom(BOING_STYLE_OPTIONS).id,
      };
    case 'copperBars':
      return {
        theme,
        copperStyle: pickRandom(COPPER_STYLE_OPTIONS).id,
      };
    case 'vectorBobs':
      return {
        theme,
        bobsPattern: pickRandom(VECTOR_BOBS_PATTERN_OPTIONS).id,
      };
    case 'plasmaField':
      return {
        theme,
        plasmaStyle: pickRandom(PLASMA_STYLE_OPTIONS).id,
      };
    case 'milkdrop':
      return {
        milkdropPresetId: milkdropPresetIds.length > 0 ? pickRandom(milkdropPresetIds) : undefined,
        milkdropAutoCycle: true,
        milkdropCycleSeconds: highEnergy ? 10 : 14,
        milkdropBlendSeconds: 2.2,
        milkdropBlendMode: 'screen',
      };
    case 'imageWarp':
      return {
        imageWarpImageId: fractalImageIds.length > 0 ? pickRandom(fractalImageIds) : undefined,
        imageWarpMode: pickRandom(IMAGE_WARP_MODE_OPTIONS).id,
        imageWarpColorMode: pickRandom(IMAGE_WARP_COLOR_MODE_OPTIONS).id,
        imageWarpBlendMode: highEnergy ? 'screen' : 'lumaKey',
        imageWarpAutoCycle: highEnergy && Math.random() < 0.5,
        imageWarpCycleSeconds: 10,
        imageWarpBeatRipple: round2(highEnergy ? randomRange(0.75, 1.3) : randomRange(0.35, 0.7)),
        imageWarpWarpAmount: round2(calm ? randomRange(0.55, 0.95) : randomRange(0.95, 1.45)),
      };
    case 'neonArt':
      return {
        neonArtStyle: pickRandom(NEON_ART_STYLE_OPTIONS).id,
        neonArtPalette: pickRandom(NEON_ART_PALETTE_OPTIONS).id,
        neonArtBlendMode: 'screen',
        neonArtAutoCycle: section.kind === 'beat' || section.kind === 'breakdown',
        neonArtCycleSeconds: 10,
      };
    case 'glenzVectors':
      return {
        theme,
        glenzShape: pickRandom(GLENZ_SHAPE_OPTIONS).id,
      };
    case 'laserBeams':
      return {
        theme,
        laserLayout: pickRandom(LASER_LAYOUT_OPTIONS).id,
      };
    case 'fractalCore':
      return {
        theme,
        fractalStyle: pickRandom(FRACTAL_STYLE_OPTIONS).id,
      };
    case 'particleSwarm':
      return {
        theme,
        swarmStyle: pickRandom(PARTICLE_SWARM_STYLE_OPTIONS).id,
      };
    case 'teslaArcs':
      return {
        theme,
        teslaLayout: pickRandom(TESLA_LAYOUT_OPTIONS).id,
      };
    case 'bassShockwaves':
      return {
        theme,
        shockwaveColor: pickRandom(SHOCKWAVE_NEON_COLORS),
        shockwaveShape: pickRandom(SHOCKWAVE_SHAPE_OPTIONS).id,
        shockwaveTriggerBand: section.kind === 'buildup' ? 'mid' : 'bass',
        intensity: 1.15,
      };
    case 'spectrumAnalyzer':
      return {
        theme,
        spectrumStyle: pickRandom(SPECTRUM_STYLE_OPTIONS).id,
      };
    case 'vuMeters':
      return {
        theme,
        vuStyle: pickRandom(VU_STYLE_OPTIONS).id,
      };
    case 'waveformAnalyzer':
      return {
        theme,
        waveformStyle: pickRandom(WAVEFORM_STYLE_OPTIONS).id,
      };
    case 'amigaScroller':
      return {
        theme,
        scrollerMode: pickRandom(SCROLLER_MOTION_OPTIONS).id,
        scrollerStyle: pickRandom(SCROLLER_STYLE_OPTIONS).id,
      };
    case 'crtGlitch':
      return {
        intensity: highEnergy ? 0.9 : 0.5,
      };
    case 'bloomGlow':
      return {
        intensity: highEnergy ? 1.05 : 0.72,
      };
    case 'warpAberration':
      return {
        intensity: section.kind === 'buildup' ? 1.15 : 0.9,
      };
    default:
      return {};
  }
}

interface PhraseOptions {
  beatSteps: readonly { value: number; weight: number }[];
  minPct: number;
  maxPct: number;
  minSpan: number;
  initialBeatOffsetRange?: readonly [number, number];
}

/**
 * Splits a section into varied, organic musical phrase windows snapped to beat
 * markers (when available) so tracks don't form a rigid uniform grid.
 */
function buildVariedPhrases(
  start: number,
  end: number,
  beatMarkers: number[],
  options: PhraseOptions,
): { start: number; end: number }[] {
  const { beatSteps, minPct, maxPct, minSpan, initialBeatOffsetRange } = options;
  const span = end - start;
  if (span <= minPct * 1.15) {
    return [{ start: round1(start), end: round1(end) }];
  }

  const interiorBeats = beatMarkers.filter((b) => b > start + 0.6 && b < end - 0.6);
  if (interiorBeats.length >= 6) {
    const chunks: { start: number; end: number }[] = [];
    let cursor = start;
    let beatIdx = 0;

    if (initialBeatOffsetRange) {
      const [minOff, maxOff] = initialBeatOffsetRange;
      const offsetBeats = Math.floor(randomRange(minOff, maxOff + 1));
      if (offsetBeats > 0 && offsetBeats < interiorBeats.length - 2) {
        const firstCut = round1(interiorBeats[offsetBeats - 1]);
        if (firstCut - cursor >= minSpan && end - firstCut >= minSpan + 1.5) {
          chunks.push({ start: round1(cursor), end: firstCut });
          cursor = firstCut;
          beatIdx = offsetBeats;
        }
      }
    }

    while (beatIdx < interiorBeats.length) {
      const stepBeats = pickWeighted(beatSteps);
      beatIdx += stepBeats;
      if (beatIdx >= interiorBeats.length) break;
      const cut = round1(interiorBeats[beatIdx - 1]);
      if (cut - cursor >= Math.max(minSpan, minPct * 0.6) && end - cut >= Math.max(minSpan + 1, minPct * 0.55)) {
        chunks.push({ start: round1(cursor), end: cut });
        cursor = cut;
      }
    }

    if (end - cursor >= minSpan) {
      chunks.push({ start: round1(cursor), end: round1(end) });
    } else if (chunks.length > 0) {
      chunks[chunks.length - 1].end = round1(end);
    }
    if (chunks.length > 0) return chunks;
  }

  const chunks: { start: number; end: number }[] = [];
  let cursor = start;
  while (end - cursor > maxPct * 1.15) {
    const remaining = end - cursor;
    const targetLen = clamp(randomRange(minPct, maxPct), minSpan, remaining - minSpan);
    const cut = snapToNearestBeat(cursor + targetLen, beatMarkers, 1.1);
    if (cut - cursor >= minSpan && end - cut >= minSpan) {
      chunks.push({ start: round1(cursor), end: round1(cut) });
      cursor = cut;
    } else {
      break;
    }
  }
  if (end - cursor >= minSpan) {
    chunks.push({ start: round1(cursor), end: round1(end) });
  } else if (chunks.length > 0) {
    chunks[chunks.length - 1].end = round1(end);
  }
  return chunks.length > 0 ? chunks : [{ start: round1(start), end: round1(end) }];
}

function snapOffsetWithin(
  targetPct: number,
  minPct: number,
  maxPct: number,
  beatMarkers: number[],
): number {
  const clamped = clamp(targetPct, minPct, maxPct);
  const snapped = snapToNearestBeat(clamped, beatMarkers, 1.1);
  return round1(clamp(snapped, minPct, maxPct));
}

const FX1_POOLS: Record<Exclude<AudioSectionKind, 'silence'>, readonly EffectLayerKey[]> = {
  fadeIn: ['milkyWaySky', 'starfield', 'nebulaClouds', 'cloudFlythrough', 'neonArt', 'milkdrop', 'imageWarp'],
  breakdown: ['milkyWaySky', 'nebulaClouds', 'cloudFlythrough', 'starfield', 'plane3d', 'neonArt', 'milkdrop', 'imageWarp'],
  buildup: ['nebulaClouds', 'cloudFlythrough', 'plasmaField', 'starfield', 'milkyWaySky', 'neonArt', 'milkdrop', 'imageWarp'],
  beat: ['starfield', 'milkyWaySky', 'nebulaClouds', 'cloudFlythrough', 'plasmaField', 'plane3d', 'neonArt', 'milkdrop', 'imageWarp'],
  fadeOut: ['milkyWaySky', 'starfield', 'nebulaClouds', 'cloudFlythrough', 'milkdrop', 'neonArt'],
};

const FX2_POOLS: Record<Exclude<AudioSectionKind, 'silence'>, readonly EffectLayerKey[]> = {
  fadeIn: ['warpPortals', 'glenzVectors', 'particleSwarm', 'imageWarp', 'milkdrop'],
  breakdown: ['warpPortals', 'glenzVectors', 'particleSwarm', 'vectorBobs', 'waveformAnalyzer', 'imageWarp', 'milkdrop'],
  buildup: ['warpPortals', 'tunnelRings', 'fractalCore', 'copperBars', 'laserBeams', 'imageWarp'],
  beat: [
    'tunnel',
    'cityFlythrough',
    'doomMaze',
    'tunnelRings',
    'fractalCore',
    'plane3d',
    'vectorModels',
    'milkdrop',
    'imageWarp',
    'glenzVectors',
    'vectorBobs',
    'copperBars',
  ],
  fadeOut: ['particleSwarm', 'glenzVectors', 'imageWarp'],
};

const FX3_POOLS: Record<Exclude<AudioSectionKind, 'silence'>, readonly EffectLayerKey[]> = {
  fadeIn: ['particleSwarm', 'waveformAnalyzer', 'spectrumAnalyzer'],
  breakdown: ['waveformAnalyzer', 'particleSwarm', 'spectrumAnalyzer', 'vuMeters'],
  buildup: ['speedStreaks', 'laserBeams', 'teslaArcs', 'copperBars', 'bassShockwaves'],
  beat: [
    'bassShockwaves',
    'robotDj',
    'spikeBall',
    'laserBeams',
    'teslaArcs',
    'speedStreaks',
    'boingBall',
    'vectorModels',
    'spectrumAnalyzer',
    'vuMeters',
    'waveformAnalyzer',
    'particleSwarm',
    'amigaScroller',
  ],
  fadeOut: ['waveformAnalyzer', 'particleSwarm', 'vuMeters'],
};

const FX4_POOLS: Record<Exclude<AudioSectionKind, 'silence'>, readonly EffectLayerKey[]> = {
  fadeIn: ['bloomGlow'],
  breakdown: ['bloomGlow', 'warpAberration'],
  buildup: ['warpAberration', 'bloomGlow', 'crtGlitch'],
  beat: ['bloomGlow', 'warpAberration', 'crtGlitch', 'bassShockwaves', 'amigaScroller'],
  fadeOut: ['bloomGlow'],
};

/**
 * Converts user-placed audio cue markers into exact gapless AudioSection segments
 * while inheriting energy/section analysis from detected audio structure.
 */
function buildSectionsFromUserMarkers(
  userMarkers: AudioCueMarker[],
  detectedSections: AudioSection[],
): AudioSection[] {
  const sorted = [...userMarkers]
    .filter((m) => Number.isFinite(m.percent))
    .map((m) => ({
      ...m,
      percent: round2(clamp(m.percent, 0, 100)),
    }))
    .sort((a, b) => a.percent - b.percent);

  const deduped: AudioCueMarker[] = [];
  for (const m of sorted) {
    const prev = deduped[deduped.length - 1];
    if (!prev || m.percent - prev.percent >= 0.35) {
      deduped.push(m);
    }
  }

  if (deduped.length === 0) {
    return detectedSections;
  }

  const startMarker = deduped.find((m) => m.percent <= 0.35) ?? null;
  const interiorMarkers = deduped.filter((m) => m.percent > 0.35 && m.percent < 99.65);

  const boundaries: { percent: number; marker: AudioCueMarker | null }[] = [
    { percent: 0, marker: startMarker },
    ...interiorMarkers.map((m) => ({ percent: m.percent, marker: m })),
    { percent: 100, marker: null },
  ];

  const findDominantDetected = (start: number, end: number): AudioSection => {
    let best: AudioSection | null = null;
    let bestOverlap = -1;
    for (const sec of detectedSections) {
      const overlap = Math.min(end, sec.end) - Math.max(start, sec.start);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = sec;
      }
    }
    return (
      best ?? {
        kind: 'beat',
        start,
        end,
        avgEnergy: 0.72,
        beatStrength: 0.75,
        hasBeat: true,
        energySlope: 0,
      }
    );
  };

  const result: AudioSection[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i].percent;
    const end = boundaries[i + 1].percent;
    if (end - start < 0.35) continue;

    const marker = boundaries[i].marker;
    const detected = findDominantDetected(start, end);
    const explicitKind =
      marker?.kind && marker.kind !== 'auto' ? marker.kind : undefined;

    let kind: AudioSectionKind = explicitKind ?? detected.kind;
    // If the user explicitly dropped a marker at this point and left kind on 'auto',
    // avoid leaving the marked span silent so effects visibly transition on their cue.
    if (!explicitKind && marker && kind === 'silence') {
      kind = detected.avgEnergy >= 0.3 ? 'beat' : 'breakdown';
    }

    const hasBeat =
      explicitKind !== undefined
        ? explicitKind === 'beat'
        : kind === 'beat' || detected.hasBeat;
    const avgEnergy =
      kind === 'silence'
        ? 0.02
        : kind === 'beat'
          ? Math.max(0.65, detected.avgEnergy)
          : kind === 'buildup'
            ? Math.max(0.5, detected.avgEnergy)
            : Math.max(0.28, detected.avgEnergy);

    result.push({
      kind,
      start,
      end,
      avgEnergy: clamp(avgEnergy, 0, 1),
      beatStrength: kind === 'beat' ? Math.max(0.7, detected.beatStrength) : detected.beatStrength,
      hasBeat,
      energySlope:
        kind === 'fadeIn' || kind === 'buildup'
          ? Math.max(0.25, detected.energySlope)
          : kind === 'fadeOut'
            ? Math.min(-0.25, detected.energySlope)
            : detected.energySlope,
    });
  }

  return result.length > 0 ? result : detectedSections;
}

export interface AutoTimelineOptions {
  /** 0 = Simple (structured, aligned, steady) -> 1 = Very Random (varied phrasing, staggered, wild) */
  randomness?: number;
  /** Number of FX tracks to generate (1..4). Defaults to 4. */
  trackCount?: 1 | 2 | 3 | 4;
  /** Whether complete all-track blank gaps (silent/dramatic pauses) are allowed. Defaults to false. */
  allowCompleteGaps?: boolean;
  /** Optional user-imported MilkDrop presets available for auto selection. */
  customMilkdropPresets?: CustomMilkdropPreset[];
  /** Optional user-uploaded fractal / warp images available for auto selection. */
  customFractalImages?: CustomFractalImage[];
}

const SINGLE_TRACK_BEAT_POOL: readonly EffectLayerKey[] = [
  'tunnel',
  'tunnelRings',
  'warpPortals',
  'plane3d',
  'cityFlythrough',
  'doomMaze',
  'cloudFlythrough',
  'starfield',
  'milkyWaySky',
  'nebulaClouds',
  'speedStreaks',
  'bassShockwaves',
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
  'spectrumAnalyzer',
  'vuMeters',
  'waveformAnalyzer',
  'amigaScroller',
];

const WILD_FX2_EXTRA_POOL: readonly EffectLayerKey[] = [
  'laserBeams',
  'teslaArcs',
  'boingBall',
  'robotDj',
  'spikeBall',
  'copperBars',
  'vectorBobs',
  'plasmaField',
  'milkdrop',
  'imageWarp',
  'speedStreaks',
  'bassShockwaves',
  'spectrumAnalyzer',
  'vuMeters',
  'waveformAnalyzer',
  'amigaScroller',
  'bloomGlow',
  'warpAberration',
  'crtGlitch',
];

const WILD_FX3_EXTRA_POOL: readonly EffectLayerKey[] = [
  'glenzVectors',
  'fractalCore',
  'copperBars',
  'vectorBobs',
  'particleSwarm',
  'waveformAnalyzer',
  'imageWarp',
  'milkdrop',
  'bloomGlow',
  'warpAberration',
  'crtGlitch',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Generates 1 to 4 musical, structure-aware NLE FX tracks synced to detected
 * beat starts/stops, fade-ins, fade-outs, breakdowns, buildups, or user cue markers.
 */
export function buildAutoTimelineFromStructure(
  sectionsInput: AudioSection[] | undefined,
  peaks: number[],
  beatMarkers: number[] = [],
  recommended: EnvironmentSettingsMap['tunnel']['effects'],
  customVectorModels: VectorModelDefinition[] = [],
  userMarkers: AudioCueMarker[] = [],
  options: AutoTimelineOptions = {},
): { tracks: TimelineTrack[]; clips: TimelineEffectClip[] } {
  const stamp = Date.now();
  const r = clamp(options.randomness ?? 0.55, 0, 1);
  const trackCount: 1 | 2 | 3 | 4 =
    options.trackCount === 1 || options.trackCount === 2 || options.trackCount === 3 || options.trackCount === 4
      ? options.trackCount
      : 4;
  const allowCompleteGaps = Boolean(options.allowCompleteGaps);

  const baseSections =
    sectionsInput && sectionsInput.length > 0
      ? sectionsInput
      : analyzePeaksFallback(peaks, beatMarkers);
  const usingUserMarkers = userMarkers.length > 0;
  const sections = usingUserMarkers
    ? buildSectionsFromUserMarkers(userMarkers, baseSections)
    : baseSections;
  const minSpan = usingUserMarkers ? 0.35 : MIN_CLIP_SPAN;

  const fx4: TimelineTrack = { id: `nle-trk-auto-${stamp}-4`, name: 'FX 4', sensitivity: 1.25 };
  const fx3: TimelineTrack = { id: `nle-trk-auto-${stamp}-3`, name: 'FX 3', sensitivity: 1.35 };
  const fx2: TimelineTrack = { id: `nle-trk-auto-${stamp}-2`, name: 'FX 2', sensitivity: 1.2 };
  const fx1: TimelineTrack = { id: `nle-trk-auto-${stamp}-1`, name: 'FX 1', sensitivity: 1.1 };

  const allTracksOrdered = [fx4, fx3, fx2, fx1];
  const tracks = allTracksOrdered.slice(4 - trackCount);
  const useFx2 = trackCount >= 2;
  const useFx3 = trackCount >= 3;
  const useFx4 = trackCount >= 4;

  const vectorModelIds = [
    ...PRESET_VECTOR_MODEL_IDS,
    ...customVectorModels.map((m) => m.id),
  ];
  const milkdropPresetIds = getAllMilkdropPresets(options.customMilkdropPresets ?? []).map(
    (p) => p.id,
  );
  const fractalImageIds = [
    ...BUILTIN_FRACTAL_IMAGES.map((img) => img.id),
    ...(options.customFractalImages ?? []).map((img) => img.id),
  ];

  let clips: TimelineEffectClip[] = [];
  let clipCounter = 0;

  let lastTheme: ThemeId | undefined;
  let lastFx1: EffectLayerKey | undefined;
  let lastFx2: EffectLayerKey | undefined;
  let lastFx3: EffectLayerKey | undefined;
  let lastFx4: EffectLayerKey | undefined;
  let pendingTunnelTransition = false;

  const canTransitionToTunnel = (sec: AudioSection | null): boolean => {
    if (!sec || (sec.kind === 'silence' && allowCompleteGaps) || sec.kind === 'fadeOut') return false;
    const secSpan = sec.end - sec.start;
    if (secSpan < minSpan) return false;
    if (sec.kind === 'fadeIn') return usingUserMarkers || secSpan >= 5.5;
    return true;
  };

  const pickFx2Effect = (
    pool: readonly EffectLayerKey[],
    nextSec: AudioSection | null,
  ): EffectLayerKey => {
    if (pendingTunnelTransition) {
      pendingTunnelTransition = false;
      lastFx2 = 'tunnel';
      return 'tunnel';
    }
    const expandedPool =
      !useFx3
        ? [...pool, ...WILD_FX2_EXTRA_POOL]
        : r > 0.65 && Math.random() < (r - 0.55) * 0.75
          ? [...pool, ...WILD_FX2_EXTRA_POOL]
          : pool;
    const candidates = canTransitionToTunnel(nextSec)
      ? expandedPool
      : expandedPool.filter((key) => key !== 'warpPortals');
    const chosen = pickDifferent(candidates.length > 0 ? candidates : pool, lastFx2);
    lastFx2 = chosen;
    if (chosen === 'warpPortals') {
      pendingTunnelTransition = true;
    }
    return chosen;
  };

  const trackEnds = new Map<string, number>();

  const getOverlappingEffects = (start: number, end: number): Set<EffectLayerKey> => {
    const active = new Set<EffectLayerKey>();
    for (const c of clips) {
      if (c.start < end - 0.15 && c.end > start + 0.15) {
        active.add(c.effectKey);
      }
    }
    return active;
  };

  const pushClip = (
    trackId: string,
    effectKey: EffectLayerKey,
    start: number,
    end: number,
    fadeIn: number,
    fadeOut: number,
    intensity: number,
    theme: ThemeId,
    section: AudioSection,
  ) => {
    const prevEnd = trackEnds.get(trackId) ?? 0;
    const rawStart = Math.max(prevEnd, clamp(start, 0, 100));
    const rawEnd = clamp(end, 0, 100);
    const s = usingUserMarkers ? round2(rawStart) : round1(rawStart);
    const e = usingUserMarkers ? round2(rawEnd) : round1(rawEnd);
    const span = e - s;
    if (span < minSpan) return;

    // Ensure fadeIn + fadeOut never exceeds clip span
    let fIn = round1(Math.max(0, Math.min(span * 0.9, fadeIn)));
    let fOut = round1(Math.max(0, Math.min(span * 0.9, fadeOut)));
    if (fIn + fOut > span) {
      const scale = span / (fIn + fOut);
      fIn = round1(fIn * scale);
      fOut = round1(fOut * scale);
    }

    const extras = buildEffectExtras(
      effectKey,
      theme,
      section,
      recommended,
      vectorModelIds,
      milkdropPresetIds,
      fractalImageIds,
    );

    clips.push({
      id: `fx-auto-${effectKey}-${stamp}-${clipCounter++}`,
      trackId,
      effectKey,
      start: s,
      end: e,
      fadeIn: fIn > 0.05 ? fIn : undefined,
      fadeOut: fOut > 0.05 ? fOut : undefined,
      intensity: round1(intensity),
      ...extras,
    });
    trackEnds.set(trackId, e);
  };

  // Helper: scale beat phrase distribution smoothly from Simple (0) to Very Random (1)
  const getHeroBeatSteps = (): readonly { value: number; weight: number }[] => {
    if (r < 0.25) {
      return [
        { value: 16, weight: 5 },
        { value: 24, weight: 3 },
        { value: 32, weight: 4 },
      ];
    }
    if (r < 0.65) {
      return [
        { value: 8, weight: 2 },
        { value: 12, weight: 3 },
        { value: 16, weight: 5 },
        { value: 24, weight: 4 },
        { value: 32, weight: 2 },
      ];
    }
    return [
      { value: 4, weight: 2 },
      { value: 6, weight: 2 },
      { value: 8, weight: 5 },
      { value: 12, weight: 4 },
      { value: 16, weight: 3 },
      { value: 24, weight: 1 },
    ];
  };

  const getAccentBeatSteps = (): readonly { value: number; weight: number }[] => {
    if (r < 0.25) {
      return [
        { value: 16, weight: 5 },
        { value: 24, weight: 3 },
      ];
    }
    if (r < 0.65) {
      return [
        { value: 6, weight: 2 },
        { value: 8, weight: 4 },
        { value: 12, weight: 4 },
        { value: 16, weight: 3 },
      ];
    }
    return [
      { value: 4, weight: 4 },
      { value: 6, weight: 4 },
      { value: 8, weight: 4 },
      { value: 12, weight: 2 },
      { value: 16, weight: 1 },
    ];
  };

  const getPostFxBeatSteps = (): readonly { value: number; weight: number }[] => {
    if (r < 0.25) {
      return [
        { value: 16, weight: 5 },
        { value: 24, weight: 3 },
      ];
    }
    if (r < 0.65) {
      return [
        { value: 4, weight: 3 },
        { value: 8, weight: 5 },
        { value: 12, weight: 3 },
        { value: 16, weight: 2 },
      ];
    }
    return [
      { value: 2, weight: 2 },
      { value: 4, weight: 5 },
      { value: 6, weight: 4 },
      { value: 8, weight: 3 },
      { value: 12, weight: 1 },
    ];
  };

  const staggerProb = lerp(0.05, 0.72, r);
  const themeShiftProb = lerp(0.08, 0.85, r);
  const initialStaggerFx3: readonly [number, number] | undefined =
    r > 0.15 ? [1, Math.max(2, Math.round(lerp(2, 7, r)))] : undefined;
  const initialStaggerFx4: readonly [number, number] | undefined =
    r > 0.15 ? [2, Math.max(3, Math.round(lerp(3, 10, r)))] : undefined;

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const prevSection = i > 0 ? sections[i - 1] : null;
    const nextSection = i < sections.length - 1 ? sections[i + 1] : null;
    const span = section.end - section.start;

    if (span < minSpan) {
      continue;
    }

    // Handle silence sections based on allowCompleteGaps
    if (section.kind === 'silence') {
      if (allowCompleteGaps) {
        continue;
      }
      const bridgeTheme = lastTheme ?? pickRandom(THEME_IDS);
      const fx1Key = pickDifferent(FX1_POOLS.fadeIn, lastFx1);
      lastFx1 = fx1Key;
      pushClip(
        fx1.id,
        fx1Key,
        section.start,
        section.end,
        Math.min(2.0, span * 0.35),
        Math.min(2.0, span * 0.35),
        randomRange(0.52, 0.68),
        bridgeTheme,
        section,
      );
      continue;
    }

    // Cohesive theme palette per musical section (shift theme more readily as randomness rises)
    const sectionTheme =
      lastTheme && r < 0.2 && Math.random() < 0.45
        ? lastTheme
        : pickDifferent(THEME_IDS, lastTheme);
    lastTheme = sectionTheme;

    if (section.kind === 'fadeIn') {
      const fx1Key = pickDifferent(FX1_POOLS.fadeIn, lastFx1);
      lastFx1 = fx1Key;
      pushClip(
        fx1.id,
        fx1Key,
        section.start,
        section.end,
        span * randomRange(0.65, 0.86),
        nextSection?.kind === 'beat' ? randomRange(0.2, 0.5) : Math.min(1.8, span * 0.16),
        randomRange(0.75, 0.92),
        sectionTheme,
        section,
      );

      if (useFx2 && (usingUserMarkers || (span >= 4.5 && Math.random() < lerp(0.95, 0.72, r)))) {
        const fx2Key = pickFx2Effect(FX2_POOLS.fadeIn, nextSection);
        const delayedStart =
          usingUserMarkers || r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0.12, lerp(0.22, 0.5, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        const subSpan = section.end - delayedStart;
        pushClip(
          fx2.id,
          fx2Key,
          delayedStart,
          section.end,
          subSpan * randomRange(0.55, 0.82),
          nextSection?.kind === 'beat' ? 0 : Math.min(1.4, subSpan * 0.15),
          randomRange(0.68, 0.86),
          sectionTheme,
          section,
        );
      }

      if (useFx3 && (section.hasBeat || Math.random() < lerp(0.2, 0.65, r)) && (usingUserMarkers || span >= 5.5)) {
        const delayedFx3 =
          usingUserMarkers || r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0.25, lerp(0.38, 0.68, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        const subSpan = section.end - delayedFx3;
        if (subSpan >= minSpan) {
          const active = getOverlappingEffects(delayedFx3, section.end);
          const candidates = FX3_POOLS.fadeIn.filter((k) => !active.has(k));
          const fx3Key = pickDifferent(candidates.length > 0 ? candidates : FX3_POOLS.fadeIn, lastFx3);
          lastFx3 = fx3Key;
          pushClip(
            fx3.id,
            fx3Key,
            delayedFx3,
            section.end,
            subSpan * randomRange(0.6, 0.85),
            0.3,
            randomRange(0.65, 0.84),
            sectionTheme,
            section,
          );
        }
      }
      continue;
    }

    if (section.kind === 'fadeOut') {
      const fx1Key = pickDifferent(FX1_POOLS.fadeOut, lastFx1);
      lastFx1 = fx1Key;
      pushClip(
        fx1.id,
        fx1Key,
        section.start,
        section.end,
        prevSection?.kind === 'beat' ? randomRange(0.3, 0.8) : Math.min(1.5, span * 0.15),
        span * randomRange(0.75, 0.92),
        randomRange(0.72, 0.88),
        sectionTheme,
        section,
      );

      if (useFx2 && span >= 4.2 && Math.random() < lerp(0.95, 0.68, r)) {
        const fx2Key = pickFx2Effect(FX2_POOLS.fadeOut, null);
        const earlyEnd =
          usingUserMarkers || r < 0.15
            ? section.end
            : snapOffsetWithin(
                section.start + span * randomRange(lerp(0.85, 0.58, r), 0.98),
                section.start + minSpan,
                section.end,
                beatMarkers,
              );
        const subSpan = earlyEnd - section.start;
        pushClip(
          fx2.id,
          fx2Key,
          section.start,
          earlyEnd,
          randomRange(0.3, 0.8),
          subSpan * randomRange(0.65, 0.88),
          randomRange(0.65, 0.82),
          sectionTheme,
          section,
        );
      }

      if (useFx4 && span >= 5.5 && Math.random() < lerp(0.8, 0.5, r)) {
        const fx4End =
          r < 0.15
            ? section.end
            : snapOffsetWithin(
                section.start + span * randomRange(0.42, 0.8),
                section.start + minSpan,
                section.end,
                beatMarkers,
              );
        const subSpan = fx4End - section.start;
        if (subSpan >= minSpan) {
          pushClip(
            fx4.id,
            'bloomGlow',
            section.start,
            fx4End,
            0.4,
            subSpan * randomRange(0.65, 0.88),
            randomRange(0.55, 0.74),
            sectionTheme,
            section,
          );
        }
      }
      continue;
    }

    if (section.kind === 'breakdown') {
      const fx1Pool =
        trackCount === 1
          ? [...FX1_POOLS.breakdown, ...FX2_POOLS.breakdown]
          : FX1_POOLS.breakdown;
      const fx1Key = pickDifferent(fx1Pool, lastFx1);
      lastFx1 = fx1Key;
      const smoothEdge = Math.min(3.2, span * randomRange(0.16, 0.28));
      pushClip(
        fx1.id,
        fx1Key,
        section.start,
        section.end,
        prevSection?.kind === 'beat' ? Math.min(1.4, smoothEdge) : smoothEdge,
        nextSection?.kind === 'beat' ? 0.5 : smoothEdge,
        randomRange(0.82, 0.98),
        sectionTheme,
        section,
      );

      if (useFx2) {
        const fx2Phrases =
          !usingUserMarkers && span >= lerp(28, 13, r) && Math.random() < lerp(0.1, 0.8, r)
            ? buildVariedPhrases(section.start, section.end, beatMarkers, {
                beatSteps: getHeroBeatSteps(),
                minPct: lerp(12, 6, r),
                maxPct: lerp(24, 15, r),
                minSpan,
              })
            : [{ start: section.start, end: section.end }];

        for (let pIdx = 0; pIdx < fx2Phrases.length; pIdx++) {
          const phrase = fx2Phrases[pIdx];
          const pSpan = phrase.end - phrase.start;
          const insetStart =
            !usingUserMarkers && pIdx === 0 && pSpan >= minSpan * 2.2 && Math.random() < staggerProb * 0.7
              ? snapOffsetWithin(
                  phrase.start + pSpan * randomRange(0.08, lerp(0.14, 0.3, r)),
                  phrase.start,
                  phrase.end - minSpan,
                  beatMarkers,
                )
              : phrase.start;
          const insetEnd =
            !usingUserMarkers && pIdx === fx2Phrases.length - 1 && phrase.end - insetStart >= minSpan * 2 && Math.random() < staggerProb * 0.55
              ? snapOffsetWithin(
                  phrase.end - pSpan * randomRange(0.08, lerp(0.14, 0.26, r)),
                  insetStart + minSpan,
                  phrase.end,
                  beatMarkers,
                )
              : phrase.end;
          const fx2Key = pickFx2Effect(FX2_POOLS.breakdown, pIdx === fx2Phrases.length - 1 ? nextSection : null);
          pushClip(
            fx2.id,
            fx2Key,
            insetStart,
            insetEnd,
            Math.min(2.6, (insetEnd - insetStart) * randomRange(0.15, 0.28)),
            nextSection?.kind === 'beat' && pIdx === fx2Phrases.length - 1
              ? 0.3
              : Math.min(2.4, (insetEnd - insetStart) * randomRange(0.15, 0.26)),
            randomRange(0.75, 0.94),
            pIdx === 0 || Math.random() > themeShiftProb ? sectionTheme : pickDifferent(THEME_IDS, lastTheme),
            section,
          );
        }
      }

      if (useFx3 && span >= 5.5 && (section.avgEnergy >= 0.22 || Math.random() < lerp(0.25, 0.75, r)) && Math.random() < lerp(0.85, 0.65, r)) {
        const fx3Start =
          r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0.08, lerp(0.2, 0.48, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        const fx3End =
          r < 0.15
            ? section.end
            : snapOffsetWithin(
                fx3Start + (section.end - fx3Start) * randomRange(lerp(0.82, 0.45, r), 1.0),
                fx3Start + minSpan,
                section.end,
                beatMarkers,
              );
        if (fx3End - fx3Start >= minSpan) {
          const active = getOverlappingEffects(fx3Start, fx3End);
          const candidates = FX3_POOLS.breakdown.filter((k) => !active.has(k));
          const fx3Key = pickDifferent(candidates.length > 0 ? candidates : FX3_POOLS.breakdown, lastFx3);
          lastFx3 = fx3Key;
          pushClip(
            fx3.id,
            fx3Key,
            fx3Start,
            fx3End,
            Math.min(2.5, (fx3End - fx3Start) * randomRange(0.2, 0.32)),
            Math.min(2.2, (fx3End - fx3Start) * randomRange(0.18, 0.3)),
            randomRange(0.62, 0.84),
            sectionTheme,
            section,
          );
        }
      }

      if (useFx4 && span >= 6.5 && Math.random() < lerp(0.75, 0.45, r)) {
        const fx4Start =
          r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0.05, lerp(0.18, 0.45, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        const fx4End =
          r < 0.15
            ? section.end
            : snapOffsetWithin(
                fx4Start + (section.end - fx4Start) * randomRange(lerp(0.8, 0.42, r), 0.96),
                fx4Start + minSpan,
                section.end,
                beatMarkers,
              );
        if (fx4End - fx4Start >= minSpan) {
          pushClip(
            fx4.id,
            'bloomGlow',
            fx4Start,
            fx4End,
            Math.min(2.2, (fx4End - fx4Start) * 0.25),
            Math.min(1.8, (fx4End - fx4Start) * 0.22),
            randomRange(0.58, 0.78),
            sectionTheme,
            section,
          );
        }
      }
      continue;
    }

    if (section.kind === 'buildup') {
      const fx1Pool = trackCount === 1 ? FX2_POOLS.buildup : FX1_POOLS.buildup;
      const fx1Key = pickDifferent(fx1Pool, lastFx1);
      lastFx1 = fx1Key;
      pushClip(
        fx1.id,
        fx1Key,
        section.start,
        section.end,
        Math.min(2.5, span * randomRange(0.2, 0.35)),
        0,
        randomRange(0.88, 1.04),
        sectionTheme,
        section,
      );

      if (useFx2) {
        const fx2Start =
          usingUserMarkers || r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0, lerp(0.1, 0.32, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        const fx2Key = pickFx2Effect(FX2_POOLS.buildup, nextSection);
        pushClip(
          fx2.id,
          fx2Key,
          fx2Start,
          section.end,
          (section.end - fx2Start) * randomRange(0.35, 0.55),
          0,
          randomRange(0.92, 1.08),
          sectionTheme,
          section,
        );
      }

      if (useFx3) {
        const fx3Start =
          r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * (usingUserMarkers ? randomRange(0, 0.28) : randomRange(0.14, lerp(0.3, 0.54, r))),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        if (section.end - fx3Start >= minSpan) {
          const active = getOverlappingEffects(fx3Start, section.end);
          const candidates = FX3_POOLS.buildup.filter((k) => !active.has(k));
          const fx3Key = pickDifferent(candidates.length > 0 ? candidates : FX3_POOLS.buildup, lastFx3);
          lastFx3 = fx3Key;
          pushClip(
            fx3.id,
            fx3Key,
            fx3Start,
            section.end,
            (section.end - fx3Start) * randomRange(0.45, 0.68),
            0,
            randomRange(0.95, 1.15),
            sectionTheme,
            section,
          );
        }
      }

      if (useFx4 && Math.random() < lerp(0.95, 0.78, r)) {
        const fx4Start =
          r < 0.15
            ? section.start
            : snapOffsetWithin(
                section.start + span * randomRange(0.28, lerp(0.44, 0.68, r)),
                section.start,
                section.end - minSpan,
                beatMarkers,
              );
        if (section.end - fx4Start >= minSpan) {
          const fx4Key = pickDifferent(FX4_POOLS.buildup, lastFx4);
          lastFx4 = fx4Key;
          pushClip(
            fx4.id,
            fx4Key,
            fx4Start,
            section.end,
            (section.end - fx4Start) * randomRange(0.5, 0.75),
            0,
            randomRange(0.95, 1.18),
            sectionTheme,
            section,
          );
        }
      }
      continue;
    }

    // section.kind === 'beat' — Phrasing, staggering, and track count driven by options
    const sharpDropIn =
      usingUserMarkers || prevSection?.kind === 'buildup' || prevSection?.kind === 'breakdown';
    const beatStopOut = nextSection?.kind === 'breakdown' || nextSection?.kind === 'silence';

    // FX 1: Atmospheric base (or hero single-track driver when trackCount === 1)
    let fx1Chunks: { start: number; end: number }[];
    if (trackCount === 1) {
      fx1Chunks = usingUserMarkers
        ? [{ start: section.start, end: section.end }]
        : buildVariedPhrases(section.start, section.end, beatMarkers, {
            beatSteps: getHeroBeatSteps(),
            minPct: lerp(14, 6, r),
            maxPct: lerp(28, 15, r),
            minSpan,
          });
    } else if (!usingUserMarkers && span >= lerp(32, 16, r) && Math.random() < lerp(0.1, 0.78, r)) {
      fx1Chunks = buildVariedPhrases(section.start, section.end, beatMarkers, {
        beatSteps: [
          { value: 16, weight: 3 },
          { value: 24, weight: 4 },
          { value: 32, weight: 4 },
        ],
        minPct: lerp(18, 9, r),
        maxPct: lerp(34, 20, r),
        minSpan,
      });
    } else {
      fx1Chunks = [{ start: section.start, end: section.end }];
    }

    const fx1BeatPool = trackCount === 1 ? SINGLE_TRACK_BEAT_POOL : FX1_POOLS.beat;
    for (let fIdx = 0; fIdx < fx1Chunks.length; fIdx++) {
      const seg = fx1Chunks[fIdx];
      const segSpan = seg.end - seg.start;
      const fx1Key = pickDifferent(fx1BeatPool, lastFx1);
      lastFx1 = fx1Key;
      const segTheme: ThemeId =
        fIdx === 0 || Math.random() > themeShiftProb
          ? sectionTheme
          : pickDifferent(THEME_IDS, lastTheme);
      lastTheme = segTheme;
      pushClip(
        fx1.id,
        fx1Key,
        seg.start,
        seg.end,
        fIdx === 0 && sharpDropIn ? 0 : Math.min(1.4, segSpan * randomRange(0.05, 0.13)),
        fIdx === fx1Chunks.length - 1
          ? usingUserMarkers
            ? nextSection?.kind === 'fadeOut'
              ? 0.4
              : 0
            : beatStopOut
              ? Math.min(1.2, segSpan * 0.1)
              : nextSection?.kind === 'fadeOut'
                ? 0.5
                : randomRange(0.3, 0.8)
          : Math.min(1.2, segSpan * 0.08),
        randomRange(trackCount === 1 ? 0.96 : 0.85, trackCount === 1 ? 1.18 : 1.05),
        segTheme,
        section,
      );
    }

    // FX 2: Hero 3D scene driver
    if (useFx2) {
      const fx2Chunks = usingUserMarkers
        ? [{ start: section.start, end: section.end }]
        : buildVariedPhrases(section.start, section.end, beatMarkers, {
            beatSteps: getHeroBeatSteps(),
            minPct: lerp(14, 6, r),
            maxPct: lerp(28, 16, r),
            minSpan,
          });

      for (let cIdx = 0; cIdx < fx2Chunks.length; cIdx++) {
        const chunk = fx2Chunks[cIdx];
        const chunkSpan = chunk.end - chunk.start;
        const chunkTheme: ThemeId =
          cIdx === 0 || Math.random() > themeShiftProb
            ? sectionTheme
            : pickDifferent(THEME_IDS, lastTheme);
        lastTheme = chunkTheme;

        const isFirstChunk = cIdx === 0;
        const isLastChunk = cIdx === fx2Chunks.length - 1;
        const entryFade = isFirstChunk && sharpDropIn ? 0 : Math.min(0.9, chunkSpan * randomRange(0.03, 0.09));
        const exitFade =
          isLastChunk && beatStopOut
            ? Math.min(1.4, chunkSpan * 0.12)
            : Math.min(0.8, chunkSpan * randomRange(0.03, 0.08));

        let clipStart = chunk.start;
        if (!usingUserMarkers && !isFirstChunk && chunkSpan >= minSpan + 3.5 && Math.random() < lerp(0, 0.24, r)) {
          clipStart = snapOffsetWithin(
            chunk.start + randomRange(1.2, Math.min(3.5, chunkSpan * 0.24)),
            chunk.start,
            chunk.end - minSpan,
            beatMarkers,
          );
        }

        const fx2Key = pickFx2Effect(FX2_POOLS.beat, isLastChunk ? nextSection : null);
        pushClip(
          fx2.id,
          fx2Key,
          clipStart,
          chunk.end,
          entryFade,
          exitFade,
          randomRange(lerp(1.02, 0.9, r), lerp(1.12, 1.24, r)),
          chunkTheme,
          section,
        );
      }
    }

    // FX 3: Beat-reactive midground accents
    if (useFx3) {
      const fx3BasePool =
        !useFx4
          ? [...FX3_POOLS.beat, ...FX4_POOLS.beat]
          : r > 0.65 && Math.random() < (r - 0.55) * 0.7
            ? [...FX3_POOLS.beat, ...WILD_FX3_EXTRA_POOL]
            : FX3_POOLS.beat;

      if (usingUserMarkers) {
        if (Math.random() < lerp(0.95, 0.75, r)) {
          const staggerIn = span >= minSpan * 2.5 && Math.random() < staggerProb * 0.65;
          const staggerOut = span >= minSpan * 2.5 && Math.random() < staggerProb * 0.5;
          const cStart = staggerIn
            ? round2(section.start + span * randomRange(0.1, lerp(0.2, 0.4, r)))
            : section.start;
          const cEnd = staggerOut
            ? round2(section.end - span * randomRange(0.1, lerp(0.18, 0.34, r)))
            : section.end;
          if (cEnd - cStart >= minSpan) {
            const active = getOverlappingEffects(cStart, cEnd);
            const candidates = fx3BasePool.filter((k) => !active.has(k));
            const fx3Key = pickDifferent(candidates.length > 0 ? candidates : FX3_POOLS.beat, lastFx3);
            lastFx3 = fx3Key;
            pushClip(
              fx3.id,
              fx3Key,
              cStart,
              cEnd,
              staggerIn ? Math.min(1.0, (cEnd - cStart) * 0.15) : 0,
              staggerOut ? Math.min(1.0, (cEnd - cStart) * 0.15) : 0.3,
              randomRange(0.95, 1.2),
              Math.random() > themeShiftProb ? sectionTheme : pickDifferent(THEME_IDS, sectionTheme),
              section,
            );
          }
        }
      } else {
        const fx3Chunks = buildVariedPhrases(section.start, section.end, beatMarkers, {
          beatSteps: getAccentBeatSteps(),
          minPct: lerp(12, 4.2, r),
          maxPct: lerp(24, 13, r),
          minSpan,
          initialBeatOffsetRange: initialStaggerFx3,
        });

        const skipChance = lerp(0.06, 0.38, r);
        for (let cIdx = 0; cIdx < fx3Chunks.length; cIdx++) {
          if (fx3Chunks.length > 1 && Math.random() < (cIdx === 0 ? skipChance * 0.65 : skipChance)) {
            continue;
          }
          const chunk = fx3Chunks[cIdx];
          const chunkSpan = chunk.end - chunk.start;
          let cStart = chunk.start;
          let cEnd = chunk.end;

          if (chunkSpan >= minSpan + 3 && Math.random() < staggerProb * 0.75) {
            cStart = snapOffsetWithin(
              chunk.start + chunkSpan * randomRange(0.08, lerp(0.16, 0.36, r)),
              chunk.start,
              chunk.end - minSpan,
              beatMarkers,
            );
          }
          if (cEnd - cStart >= minSpan + 3 && Math.random() < staggerProb * 0.65) {
            cEnd = snapOffsetWithin(
              cEnd - (cEnd - cStart) * randomRange(0.08, lerp(0.16, 0.32, r)),
              cStart + minSpan,
              cEnd,
              beatMarkers,
            );
          }
          if (cEnd - cStart < minSpan) continue;

          const active = getOverlappingEffects(cStart, cEnd);
          const candidates = fx3BasePool.filter((k) => !active.has(k));
          const fx3Key = pickDifferent(candidates.length > 0 ? candidates : FX3_POOLS.beat, lastFx3);
          lastFx3 = fx3Key;
          const accentTheme = Math.random() > themeShiftProb ? sectionTheme : pickDifferent(THEME_IDS, lastTheme);
          pushClip(
            fx3.id,
            fx3Key,
            cStart,
            cEnd,
            cIdx === 0 && sharpDropIn && cStart === section.start
              ? 0
              : Math.min(1.2, (cEnd - cStart) * randomRange(0.05, 0.16)),
            Math.min(1.2, (cEnd - cStart) * randomRange(0.05, 0.16)),
            randomRange(lerp(1.0, 0.88, r), lerp(1.12, 1.28, r)),
            accentTheme,
            section,
          );
        }
      }
    }

    // FX 4: Punchy Post-FX / Shockwaves / Overlays
    if (useFx4) {
      if (usingUserMarkers) {
        if (Math.random() < lerp(0.85, 0.55, r)) {
          const burstStart =
            span >= minSpan * 2.2 && Math.random() < staggerProb * 0.85
              ? round2(section.start + span * randomRange(0.12, lerp(0.24, 0.52, r)))
              : section.start;
          const burstEnd =
            section.end - burstStart >= minSpan * 2 && Math.random() < staggerProb * 0.7
              ? round2(burstStart + (section.end - burstStart) * randomRange(lerp(0.75, 0.42, r), 0.9))
              : section.end;
          if (burstEnd - burstStart >= minSpan) {
            const active = getOverlappingEffects(burstStart, burstEnd);
            const candidates = FX4_POOLS.beat.filter((k) => !active.has(k));
            const fx4Key = pickDifferent(candidates.length > 0 ? candidates : FX4_POOLS.beat, lastFx4);
            lastFx4 = fx4Key;
            pushClip(
              fx4.id,
              fx4Key,
              burstStart,
              burstEnd,
              Math.min(0.8, (burstEnd - burstStart) * 0.14),
              Math.min(0.9, (burstEnd - burstStart) * 0.16),
              randomRange(0.88, 1.18),
              sectionTheme,
              section,
            );
          }
        }
      } else {
        const fx4Chunks = buildVariedPhrases(section.start, section.end, beatMarkers, {
          beatSteps: getPostFxBeatSteps(),
          minPct: lerp(11, 3.4, r),
          maxPct: lerp(22, 12, r),
          minSpan,
          initialBeatOffsetRange: initialStaggerFx4,
        });

        const skipChance = lerp(0.18, 0.52, r);
        for (let cIdx = 0; cIdx < fx4Chunks.length; cIdx++) {
          if (Math.random() < skipChance) continue;

          const chunk = fx4Chunks[cIdx];
          const chunkSpan = chunk.end - chunk.start;
          let cStart = chunk.start;
          let cEnd = chunk.end;

          if (chunkSpan >= minSpan + 2.5 && Math.random() < staggerProb * 0.85) {
            cStart = snapOffsetWithin(
              chunk.start + chunkSpan * randomRange(0.1, lerp(0.18, 0.4, r)),
              chunk.start,
              chunk.end - minSpan,
              beatMarkers,
            );
          }
          if (cEnd - cStart >= minSpan + 2.5 && Math.random() < staggerProb * 0.75) {
            cEnd = snapOffsetWithin(
              cEnd - (cEnd - cStart) * randomRange(0.1, lerp(0.18, 0.4, r)),
              cStart + minSpan,
              cEnd,
              beatMarkers,
            );
          }
          if (cEnd - cStart < minSpan) continue;

          const active = getOverlappingEffects(cStart, cEnd);
          const candidates = FX4_POOLS.beat.filter((k) => !active.has(k));
          const fx4Key = pickDifferent(candidates.length > 0 ? candidates : FX4_POOLS.beat, lastFx4);
          lastFx4 = fx4Key;
          pushClip(
            fx4.id,
            fx4Key,
            cStart,
            cEnd,
            Math.min(1.0, (cEnd - cStart) * randomRange(0.06, 0.2)),
            Math.min(1.1, (cEnd - cStart) * randomRange(0.08, 0.22)),
            randomRange(lerp(0.92, 0.82, r), lerp(1.08, 1.24, r)),
            Math.random() > themeShiftProb ? sectionTheme : pickDifferent(THEME_IDS, lastTheme),
            section,
          );
        }
      }
    }
  }

  // Compute uncovered all-track blank intervals across [0..100]
  const findAllTrackBlankGaps = (list: TimelineEffectClip[]): { start: number; end: number }[] => {
    if (list.length === 0) return [{ start: 0, end: 100 }];
    const intervals = list
      .map((c) => ({ start: c.start, end: c.end }))
      .sort((a, b) => a.start - b.start);
    const merged: { start: number; end: number }[] = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const last = merged[merged.length - 1];
      if (intervals[i].start <= last.end + 0.05) {
        last.end = Math.max(last.end, intervals[i].end);
      } else {
        merged.push({ ...intervals[i] });
      }
    }
    const gaps: { start: number; end: number }[] = [];
    if (merged[0].start > 0.2) {
      gaps.push({ start: 0, end: merged[0].start });
    }
    for (let i = 0; i < merged.length - 1; i++) {
      if (merged[i + 1].start - merged[i].end > 0.2) {
        gaps.push({ start: merged[i].end, end: merged[i + 1].start });
      }
    }
    const lastEnd = merged[merged.length - 1].end;
    if (100 - lastEnd > 0.2) {
      gaps.push({ start: lastEnd, end: 100 });
    }
    return gaps;
  };

  if (!allowCompleteGaps) {
    // Guarantee zero complete blank gaps across the timeline by closing seams or bridging on FX 1
    const blankGaps = findAllTrackBlankGaps(clips);
    for (const gap of blankGaps) {
      const gapSpan = gap.end - gap.start;
      const fx1Clips = clips
        .filter((c) => c.trackId === fx1.id)
        .sort((a, b) => a.start - b.start);

      const leftNeighbor = [...fx1Clips].reverse().find((c) => c.end <= gap.start + 0.25);
      const rightNeighbor = fx1Clips.find((c) => c.start >= gap.end - 0.25);

      if (gapSpan < minSpan && leftNeighbor) {
        leftNeighbor.end = round1(Math.max(leftNeighbor.end, gap.end));
      } else if (gapSpan < minSpan && rightNeighbor) {
        rightNeighbor.start = round1(Math.min(rightNeighbor.start, gap.start));
      } else {
        const s = round1(gap.start);
        const e = round1(gap.end);
        const bridgeSec: AudioSection = {
          kind: 'breakdown',
          start: s,
          end: e,
          avgEnergy: 0.3,
          beatStrength: 0.2,
          hasBeat: false,
          energySlope: 0,
        };
        const bridgeKey = pickDifferent(FX1_POOLS.breakdown, lastFx1);
        lastFx1 = bridgeKey;
        const bridgeTheme = lastTheme ?? pickRandom(THEME_IDS);
        const extras = buildEffectExtras(
          bridgeKey,
          bridgeTheme,
          bridgeSec,
          recommended,
          vectorModelIds,
          milkdropPresetIds,
          fractalImageIds,
        );
        clips.push({
          id: `fx-auto-${bridgeKey}-${stamp}-${clipCounter++}`,
          trackId: fx1.id,
          effectKey: bridgeKey,
          start: s,
          end: e,
          fadeIn: round1(Math.min(1.5, (e - s) * 0.25)),
          fadeOut: round1(Math.min(1.5, (e - s) * 0.25)),
          intensity: 0.72,
          ...extras,
        });
      }
    }
  } else if (!usingUserMarkers) {
    // When complete gaps are enabled, ensure dramatic all-track blackout pauses appear even on dense tracks
    const existingGaps = findAllTrackBlankGaps(clips).filter((g) => g.end - g.start >= 1.5);
    const targetGapCount = Math.max(1, Math.round(lerp(1, 3.6, r)));
    const needed = targetGapCount - existingGaps.length;

    if (needed > 0) {
      const chosenGaps: { start: number; end: number }[] = [...existingGaps];
      const candidateAnchors: number[] = [];

      // Prefer musical transitions (pre-drop blackout, breakdown rest, or mid-section pauses)
      for (let i = 1; i < sections.length; i++) {
        const sec = sections[i];
        if (sec.start >= 8 && sec.start <= 90) {
          candidateAnchors.push(sec.start);
        }
        if (sec.kind === 'breakdown' && sec.end - sec.start >= 10) {
          candidateAnchors.push(sec.start + (sec.end - sec.start) * randomRange(0.35, 0.65));
        }
      }
      // Add randomized interior anchors so even single-section tracks get clean blackout drops
      for (let k = 0; k < needed + 4; k++) {
        candidateAnchors.push(randomRange(12, 88));
      }

      // Shuffle candidates while slightly favoring earlier musical anchors
      const shuffledAnchors = [...candidateAnchors].sort(() => Math.random() - 0.5);
      const gapsToCarve: { start: number; end: number }[] = [];

      for (const anchor of shuffledAnchors) {
        if (gapsToCarve.length >= needed) break;
        const gapWidth = randomRange(2.2, lerp(3.8, 6.8, r));
        const gEnd = snapOffsetWithin(anchor, 8 + gapWidth, 94, beatMarkers);
        const gStart = snapOffsetWithin(gEnd - gapWidth, 6, gEnd - 2.0, beatMarkers);
        if (gEnd - gStart < 1.8) continue;

        const tooClose = chosenGaps.some(
          (g) => Math.abs(g.start - gStart) < 12 || Math.abs(g.end - gEnd) < 12 || (gStart < g.end + 6 && gEnd > g.start - 6),
        );
        if (tooClose) continue;

        const carved = { start: gStart, end: gEnd };
        chosenGaps.push(carved);
        gapsToCarve.push(carved);
      }

      // Carve each complete gap cleanly across every track
      for (const gap of gapsToCarve) {
        const nextClips: TimelineEffectClip[] = [];
        for (const clip of clips) {
          if (clip.end <= gap.start + 0.05 || clip.start >= gap.end - 0.05) {
            nextClips.push(clip);
            continue;
          }
          // Left remainder before gap
          if (gap.start - clip.start >= minSpan) {
            const leftSpan = gap.start - clip.start;
            const leftFadeOut = round1(Math.min(leftSpan * 0.45, Math.max(clip.fadeOut ?? 0, 0.4)));
            const leftFadeIn = clip.fadeIn ? round1(Math.min(leftSpan - leftFadeOut, clip.fadeIn)) : undefined;
            nextClips.push({
              ...clip,
              end: round1(gap.start),
              fadeIn: leftFadeIn && leftFadeIn > 0.05 ? leftFadeIn : undefined,
              fadeOut: leftFadeOut > 0.05 ? leftFadeOut : undefined,
            });
          }
          // Right remainder after gap
          if (clip.end - gap.end >= minSpan) {
            const rightSpan = clip.end - gap.end;
            const rightFadeIn = round1(Math.min(rightSpan * 0.35, clip.fadeIn ?? 0.3));
            const rightFadeOut = clip.fadeOut ? round1(Math.min(rightSpan - rightFadeIn, clip.fadeOut)) : undefined;
            nextClips.push({
              ...clip,
              id: `${clip.id}-postgap-${clipCounter++}`,
              start: round1(gap.end),
              fadeIn: rightFadeIn > 0.05 ? rightFadeIn : undefined,
              fadeOut: rightFadeOut && rightFadeOut > 0.05 ? rightFadeOut : undefined,
            });
          }
        }
        clips = nextClips;
      }
    }
  }

  clips.sort((a, b) => a.start - b.start);
  return { tracks, clips };
}
