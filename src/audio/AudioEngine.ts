import type {
  AudioMetrics,
  AudioSection,
  AudioSourceType,
  EffectLayerKey,
  JourneyMode,
  TimelineAudioMarker,
  TimelineEffectClip,
  VisualCueMode,
  VisualState,
  WaveformEnvelope,
} from '../types/visualizer';
import {
  analyzeAudioBufferStructure,
  buildDemoAudioSections,
  buildDemoTimelineAudioMarkers,
  detectTimelineAudioMarkers,
} from './audioStructureAnalyzer';

const WAVEFORM_BUCKET_COUNT = 140;
const WAVEFORM_ENVELOPE_BUCKETS = 8192;

/**
 * Downsamples an AudioBuffer across all channels into normalized [0..1] peak buckets
 * for crisp timeline waveform rendering.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount: number): number[] {
  const safeBuckets = Math.max(16, bucketCount);
  const totalSamples = buffer.length;
  const channelCount = buffer.numberOfChannels;

  if (totalSamples === 0 || channelCount === 0) {
    return new Array<number>(safeBuckets).fill(0.08);
  }

  const channels: Float32Array[] = [];
  for (let c = 0; c < channelCount; c++) {
    channels.push(buffer.getChannelData(c));
  }

  const samplesPerBucket = Math.max(1, Math.floor(totalSamples / safeBuckets));
  const rawPeaks = new Array<number>(safeBuckets).fill(0);
  let maxPeak = 0;

  for (let bucket = 0; bucket < safeBuckets; bucket++) {
    const start = bucket * samplesPerBucket;
    const end = bucket === safeBuckets - 1 ? totalSamples : Math.min(totalSamples, start + samplesPerBucket);
    // Stride large buckets to keep extraction instantaneous even on long lossless files
    const stride = Math.max(1, Math.floor((end - start) / 256));
    let bucketPeak = 0;

    for (let i = start; i < end; i += stride) {
      let sampleAmp = 0;
      for (let c = 0; c < channelCount; c++) {
        sampleAmp += Math.abs(channels[c][i]);
      }
      sampleAmp /= channelCount;
      if (sampleAmp > bucketPeak) {
        bucketPeak = sampleAmp;
      }
    }

    rawPeaks[bucket] = bucketPeak;
    if (bucketPeak > maxPeak) {
      maxPeak = bucketPeak;
    }
  }

  if (maxPeak <= 0.0001) {
    return new Array<number>(safeBuckets).fill(0.08);
  }

  // Apply gentle perceptual power curve and floor so quiet breakdowns remain visible
  return rawPeaks.map((peak) => {
    const normalized = peak / maxPeak;
    return Math.max(0.06, Math.min(1, Math.pow(normalized, 0.85)));
  });
}

/**
 * Extracts a high-resolution bipolar (min/max) + RMS waveform envelope from an AudioBuffer
 * so the timeline renders the actual audio waveform accurately across 1x-16x zoom levels.
 */
function extractWaveformEnvelope(
  buffer: AudioBuffer,
  targetBuckets = WAVEFORM_ENVELOPE_BUCKETS,
): WaveformEnvelope {
  const totalSamples = buffer.length;
  const channelCount = buffer.numberOfChannels;
  const bucketCount = Math.max(256, Math.min(targetBuckets, totalSamples || targetBuckets));

  const mins = new Float32Array(bucketCount);
  const maxs = new Float32Array(bucketCount);
  const rms = new Float32Array(bucketCount);

  if (totalSamples === 0 || channelCount === 0) {
    return { mins, maxs, rms, length: bucketCount };
  }

  const channels: Float32Array[] = [];
  for (let c = 0; c < channelCount; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let globalMaxAbs = 0;

  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor((b * totalSamples) / bucketCount);
    const end = Math.max(start + 1, Math.floor(((b + 1) * totalSamples) / bucketCount));
    const span = end - start;
    const stride = span > 1024 ? Math.floor(span / 512) : 1;

    let minVal = 1;
    let maxVal = -1;
    let sumSq = 0;
    let count = 0;

    for (let i = start; i < end; i += stride) {
      let mono = 0;
      for (let c = 0; c < channelCount; c++) {
        mono += channels[c][i];
      }
      mono /= channelCount;

      if (mono < minVal) minVal = mono;
      if (mono > maxVal) maxVal = mono;
      sumSq += mono * mono;
      count++;
    }

    if (count === 0) {
      minVal = 0;
      maxVal = 0;
    }

    mins[b] = minVal;
    maxs[b] = maxVal;
    rms[b] = count > 0 ? Math.sqrt(sumSq / count) : 0;

    const absPeak = Math.max(Math.abs(minVal), Math.abs(maxVal));
    if (absPeak > globalMaxAbs) {
      globalMaxAbs = absPeak;
    }
  }

  if (globalMaxAbs > 0.0001) {
    const inv = 1 / globalMaxAbs;
    for (let b = 0; b < bucketCount; b++) {
      mins[b] *= inv;
      maxs[b] *= inv;
      rms[b] = Math.min(1, rms[b] * inv);
    }
  }

  return { mins, maxs, rms, length: bucketCount };
}

/**
 * Estimates tempo (BPM) and beat grid positions as [0..100) track percentages
 * from an AudioBuffer using low-frequency onset energy and autocorrelation.
 */
export function extractBeatMarkers(buffer: AudioBuffer): {
  beatMarkers: number[];
  bpm: number | undefined;
} {
  const duration = buffer.duration;
  const sampleRate = buffer.sampleRate;
  const channelCount = buffer.numberOfChannels;
  if (!Number.isFinite(duration) || duration < 1 || sampleRate <= 0 || channelCount === 0) {
    return { beatMarkers: [], bpm: undefined };
  }

  const ch0 = buffer.getChannelData(0);
  const ch1 = channelCount > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = buffer.length;

  // 100 Hz envelope resolution (10ms frames)
  const frameRate = 100;
  const hop = Math.max(1, Math.floor(sampleRate / frameRate));
  const numFrames = Math.floor(totalSamples / hop);
  if (numFrames < 200) {
    return { beatMarkers: [], bpm: undefined };
  }

  // Compute low-passed + full-band frame energy for strong kick/snare transient detection
  const energy = new Float32Array(numFrames);
  const stride = Math.max(1, Math.floor(hop / 64));
  const effectiveSampleRate = sampleRate / stride;
  const lpAlpha = Math.min(1, (2 * Math.PI * 190) / effectiveSampleRate);
  let lpState = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    const end = Math.min(totalSamples, start + hop);
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i += stride) {
      const mono = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      lpState += lpAlpha * (mono - lpState);
      const weighted = lpState * 1.4 + mono * 0.35;
      sumSq += weighted * weighted;
      count++;
    }
    energy[f] = count > 0 ? Math.sqrt(sumSq / count) : 0;
  }

  // Half-wave rectified onset strength minus local moving baseline
  const onset = new Float32Array(numFrames);
  const winRadius = 10;
  for (let f = 1; f < numFrames; f++) {
    const diff = Math.max(0, energy[f] - energy[f - 1]);
    let localSum = 0;
    let localCount = 0;
    const wStart = Math.max(0, f - winRadius);
    const wEnd = Math.min(numFrames - 1, f + winRadius);
    for (let k = wStart; k <= wEnd; k++) {
      localSum += energy[k];
      localCount++;
    }
    const localMean = localCount > 0 ? localSum / localCount : 0;
    onset[f] = Math.max(0, diff - localMean * 0.08);
  }

  // Autocorrelation over an active analysis window (up to 90s) for BPM in [70..180]
  const minLag = Math.round((60 * frameRate) / 180); // 33 frames
  const maxLag = Math.round((60 * frameRate) / 70);  // 86 frames
  const analysisFrames = Math.min(numFrames, 9000);
  const analysisStart = numFrames > analysisFrames ? Math.floor((numFrames - analysisFrames) / 2) : 0;
  const analysisEnd = analysisStart + analysisFrames;

  let bestLag = Math.round((60 * frameRate) / 128);
  let bestScore = -1;
  const lagScores = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = analysisEnd - lag;
    for (let f = analysisStart; f < limit; f++) {
      corr += onset[f] * onset[f + lag];
    }
    // Normalize by overlap length and apply gentle Gaussian prior around 125 BPM
    const normCorr = limit > analysisStart ? corr / (limit - analysisStart) : 0;
    const candBpm = (60 * frameRate) / lag;
    const octaveBias = Math.exp(-0.5 * Math.pow((candBpm - 125) / 38, 2));
    const score = normCorr * (0.7 + 0.3 * octaveBias);
    lagScores[lag] = score;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestScore <= 0) {
    return { beatMarkers: [], bpm: undefined };
  }

  // Parabolic interpolation around bestLag for sub-frame BPM precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const sPrev = lagScores[bestLag - 1];
    const sCurr = lagScores[bestLag];
    const sNext = lagScores[bestLag + 1];
    const denom = 2 * (sPrev - 2 * sCurr + sNext);
    if (Math.abs(denom) > 1e-9) {
      const offset = Math.max(-0.5, Math.min(0.5, (sPrev - sNext) / denom));
      refinedLag = bestLag + offset;
    }
  }
  const rawBpm = (60 * frameRate) / refinedLag;
  const bpm = Math.round(rawBpm);
  const periodFrames = refinedLag;

  // Find optimal phase offset in [0, periodFrames)
  const phaseSteps = Math.max(1, Math.round(periodFrames));
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let p = 0; p < phaseSteps; p++) {
    let score = 0;
    for (let pos = p; pos < numFrames; pos += periodFrames) {
      const idx = Math.round(pos);
      if (idx >= 0 && idx < numFrames) {
        score += onset[idx];
      }
    }
    if (score > bestPhaseScore) {
      bestPhaseScore = score;
      bestPhase = p;
    }
  }

  // Generate beat grid with subtle local transient snapping (±8% of beat period)
  const beatMarkers: number[] = [];
  const snapRadius = Math.max(1, Math.round(periodFrames * 0.08));
  for (let pos = bestPhase; pos < numFrames; pos += periodFrames) {
    const center = Math.round(pos);
    let peakIdx = center;
    let peakVal = onset[center] ?? 0;
    for (let offset = -snapRadius; offset <= snapRadius; offset++) {
      const idx = center + offset;
      if (idx >= 0 && idx < numFrames && onset[idx] > peakVal) {
        peakVal = onset[idx];
        peakIdx = idx;
      }
    }
    const timeSec = peakIdx / frameRate;
    const pct = (timeSec / duration) * 100;
    if (pct >= 0 && pct < 100) {
      beatMarkers.push(Math.round(pct * 1000) / 1000);
    }
  }

  return { beatMarkers, bpm };
}

/**
 * Procedural 138 BPM Progressive Trance Synthesizer built with Web Audio API oscillators.
 * Generates a 16-bar loop structured into driving groove (bars 0-7),
 * ambient breakdown (bars 8-11), and buildup sweep (bars 12-15).
 */
class ProceduralTranceEngine {
  private timer: number | null = null;
  private step = 0;
  private activeStep = 0;
  private lastStepTimeMs = 0;
  private readonly tempo = 138;
  private readonly totalSteps = 256;

  /** Duration of one complete 16-bar loop in seconds. */
  public getLoopDuration(): number {
    const stepTimeSec = 60.0 / this.tempo / 4;
    return this.totalSteps * stepTimeSec;
  }

  /** Current playhead position within the 16-bar loop in seconds. */
  public getCurrentLoopTime(): number {
    const stepTimeSec = 60.0 / this.tempo / 4;
    return this.activeStep * stepTimeSec;
  }

  /** Sub-step interpolated playhead position for smooth 60fps beat animations. */
  public getSmoothLoopTime(isPlaying: boolean): number {
    const stepTimeSec = 60.0 / this.tempo / 4;
    const base = this.activeStep * stepTimeSec;
    if (!isPlaying || this.lastStepTimeMs <= 0) return base;
    const elapsedSec = Math.max(0, Math.min(stepTimeSec, (performance.now() - this.lastStepTimeMs) / 1000));
    return (base + elapsedSec) % this.getLoopDuration();
  }

  /** Jumps the procedural loop playhead to a given percentage [0..100]. */
  public seekPercent(percent: number): number {
    const clamped = Math.max(0, Math.min(100, percent));
    this.step = Math.min(
      this.totalSteps - 1,
      Math.floor((clamped / 100) * this.totalSteps),
    );
    this.activeStep = this.step;
    this.lastStepTimeMs = 0;
    return this.getCurrentLoopTime();
  }

  /** Resets loop playhead to bar 0 without clearing active timer unless stopped. */
  public resetStep(): void {
    this.step = 0;
    this.activeStep = 0;
    this.lastStepTimeMs = 0;
  }

  /** Tempo of the procedural loop in BPM. */
  public getTempo(): number {
    return this.tempo;
  }

  /** Returns exact beat marker percentages [0..100) across the 16-bar (64-beat) loop. */
  public getBeatMarkers(): number[] {
    const totalBeats = this.totalSteps / 4; // 64 beats (4 beats per bar × 16 bars)
    const markers: number[] = [];
    for (let b = 0; b < totalBeats; b++) {
      markers.push(Math.round(((b / totalBeats) * 100) * 1000) / 1000);
    }
    return markers;
  }

  /**
   * Generates a deterministic energy envelope matching the 16-bar procedural arrangement
   * (driving groove -> ambient breakdown -> buildup riser).
   */
  public getWaveformPeaks(bucketCount: number): number[] {
    const peaks: number[] = [];
    for (let i = 0; i < bucketCount; i++) {
      const stepFloat = (i / bucketCount) * this.totalSteps;
      const stepIdx = Math.floor(stepFloat);
      const bar = Math.floor(stepIdx / 16);
      const isBreakdown = bar >= 8 && bar <= 11;
      const isBuildup = bar >= 12 && bar <= 14;
      const isClimaxBar = bar === 15;

      let energy = 0.25;
      if (isBreakdown) {
        // Gentle ambient pad swell during breakdown
        const breakdownPhase = (stepFloat - 8 * 16) / (4 * 16);
        energy = 0.16 + 0.14 * Math.sin(breakdownPhase * Math.PI) + (stepIdx % 2 === 0 ? 0.04 : 0);
      } else if (isBuildup) {
        // Rising intensity across bars 12-14 with kick & riser pulses
        const buildupPhase = (stepFloat - 12 * 16) / (3 * 16);
        const kickPulse = stepIdx % 4 === 0 ? 0.24 : 0.08;
        energy = 0.36 + buildupPhase * 0.44 + kickPulse;
      } else if (isClimaxBar) {
        energy = stepIdx % 4 === 0 ? 0.96 : 0.72;
      } else {
        // Driving 4-on-the-floor groove (bars 0-7)
        const kickAccent = stepIdx % 4 === 0 ? 0.92 : stepIdx % 2 === 0 ? 0.64 : 0.48;
        const phraseMod = 0.06 * Math.sin((stepFloat / 16) * Math.PI);
        energy = Math.min(1, kickAccent + phraseMod);
      }

      peaks.push(Math.max(0.08, Math.min(1, energy)));
    }
    return peaks;
  }

  /**
   * Renders the entire 16-bar procedural synth loop offline so the timeline displays
   * the actual synthesized audio waveform rather than a synthetic bar approximation.
   */
  public async renderOfflineWaveform(): Promise<WaveformEnvelope | undefined> {
    if (typeof OfflineAudioContext === 'undefined') {
      return undefined;
    }
    const sampleRate = 11025;
    const stepTimeSec = 60.0 / this.tempo / 4;
    const loopDuration = this.totalSteps * stepTimeSec;
    const totalFrames = Math.max(1, Math.ceil(loopDuration * sampleRate));
    const offlineCtx = new OfflineAudioContext(1, totalFrames, sampleRate);
    const masterGain = offlineCtx.createGain();
    masterGain.gain.value = 0.85;
    masterGain.connect(offlineCtx.destination);

    const offlineMetrics: AudioMetrics = {
      bassEnergy: 0.45,
      midEnergy: 0.4,
      highEnergy: 0.35,
      overallEnergy: 0.4,
      rollingBassAvg: 0.4,
    };

    for (let s = 0; s < this.totalSteps; s++) {
      this.playStepAt(offlineCtx, s, s * stepTimeSec, masterGain, offlineMetrics);
    }

    const renderedBuffer = await offlineCtx.startRendering();
    return extractWaveformEnvelope(renderedBuffer, WAVEFORM_ENVELOPE_BUCKETS);
  }

  public start(
    getContext: () => AudioContext,
    getDestinationNode: () => AudioNode,
    getMetrics: () => AudioMetrics,
    isPlaying: () => boolean,
    onStep?: (currentTime: number, duration: number) => void,
    resetToStart = false,
    onLoopWrap?: () => void,
  ): void {
    this.stopTimer();
    if (resetToStart) {
      this.step = 0;
      this.activeStep = 0;
    }
    const ctx = getContext();
    const secondsPerBeat = 60.0 / this.tempo;
    const stepTimeSec = secondsPerBeat / 4;
    const stepTimeMs = stepTimeSec * 1000;
    const loopDuration = this.totalSteps * stepTimeSec;

    this.lastStepTimeMs = 0;
    onStep?.(this.getCurrentLoopTime(), loopDuration);

    this.timer = window.setInterval(() => {
      if (!isPlaying()) return;
      this.activeStep = this.step;
      this.lastStepTimeMs = performance.now();
      this.playStepAt(ctx, this.activeStep, ctx.currentTime, getDestinationNode(), getMetrics());
      const nextStep = (this.activeStep + 1) % this.totalSteps;
      this.step = nextStep;
      onStep?.(this.activeStep * stepTimeSec, loopDuration);
      if (nextStep === 0) {
        onLoopWrap?.();
      }
    }, stepTimeMs);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  public stop(resetPosition = true): void {
    this.stopTimer();
    this.lastStepTimeMs = 0;
    if (resetPosition) {
      this.step = 0;
      this.activeStep = 0;
    }
  }

  private playStepAt(
    ctx: BaseAudioContext,
    step: number,
    now: number,
    destination: AudioNode,
    metrics: AudioMetrics,
  ): void {
    const bar = Math.floor(step / 16);

    const isBreakdown = bar >= 8 && bar <= 11;
    const isBuildup = bar >= 12 && bar <= 14;

    // 1. 4-on-the-floor Kick Drum (silent during breakdown)
    if (!isBreakdown && step % 4 === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.08);
      gain.gain.setValueAtTime(1.0, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // 2. Rolling Off-Beat 16th Bassline (silent during breakdown)
    if (!isBreakdown && step % 4 !== 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const bassNotes = [36, 36, 36, 36, 41, 41, 39, 39];
      const note = bassNotes[bar % bassNotes.length];
      osc.frequency.setValueAtTime(440 * Math.pow(2, (note - 69) / 12), now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(350 + metrics.bassEnergy * 400, now);

      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.09);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // 3. Ambient Trance Pad / Arpeggio
    if (step % 2 === 0 || isBreakdown) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = isBreakdown ? 'sine' : 'sawtooth';
      const arpNotes = [60, 63, 67, 70, 72, 75, 79];
      const note = arpNotes[(step + bar) % arpNotes.length];
      osc.frequency.setValueAtTime(440 * Math.pow(2, (note - 69) / 12), now);

      filter.type = 'bandpass';
      const cutoff = isBreakdown
        ? 800 + Math.sin(now) * 400
        : 1800 + (step % 16) * 150;
      filter.frequency.setValueAtTime(cutoff, now);

      const vol = isBreakdown ? 0.35 : 0.15;
      const dur = isBreakdown ? 0.4 : 0.12;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // 4. Buildup Riser Sweep
    if (isBuildup && step % 2 === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(200 + (step % 32) * 25, now);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }
}

export interface AudioEngineCallbacks {
  onVisualStateChange?: (state: VisualState) => void;
  onCueJourneyModeChange?: (mode: JourneyMode) => void;
  onPlaybackChange?: (isPlaying: boolean) => void;
  onTrackLoaded?: (info: {
    sourceType: AudioSourceType;
    title: string;
    duration: number;
    isLiveLoop: boolean;
    waveformPeaks: number[];
    waveformEnvelope?: WaveformEnvelope;
    isAnalyzingWaveform: boolean;
    beatMarkers?: number[];
    detectedBpm?: number;
    audioSections?: AudioSection[];
    detectedMarkers?: TimelineAudioMarker[];
  }) => void;
  onWaveformReady?: (
    peaks: number[],
    beatMarkers?: number[],
    detectedBpm?: number,
    waveformEnvelope?: WaveformEnvelope,
    audioSections?: AudioSection[],
    detectedMarkers?: TimelineAudioMarker[],
  ) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onTrackEnded?: () => void;
  onDemoLoopComplete?: () => void;
  onError?: (message: string) => void;
}

/**
 * Manages the Web Audio API graph, FFT frequency band analysis,
 * TUNNEL/BREAKDOWN/BUILDUP state transitions, local audio file playback,
 * waveform peak decoding, and the procedural demo synth.
 */
export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private meterAnalyserNode: AnalyserNode | null = null;
  private channelSplitterNode: ChannelSplitterNode | null = null;
  private leftAnalyserNode: AnalyserNode | null = null;
  private rightAnalyserNode: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private mediaStreamDest: MediaStreamAudioDestinationNode | null = null;
  private audioElement: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private activeObjectUrl: string | null = null;

  private demoSynth = new ProceduralTranceEngine();
  private readonly frequencyData = new Uint8Array(512);
  private readonly meterFrequencyData = new Uint8Array(1024);
  private readonly timeDomainData = new Uint8Array(1024).fill(128);
  private readonly leftTimeDomainData = new Float32Array(512);
  private readonly rightTimeDomainData = new Float32Array(512);

  private sourceType: AudioSourceType = null;
  private playing = false;
  private sensitivity = 1.2;
  private volume = 0.85;
  private trackLoadToken = 0;

  private visualState: VisualState = 'BREAKDOWN';
  private timelineJourneyMode: JourneyMode | null = null;
  private breakdownTimer = 0;
  private buildupTimer = 0;
  private visualCueMode: VisualCueMode = 'timeline';
  private timelineEffectClips: TimelineEffectClip[] = [];
  private mutedTrackIds: string[] = [];
  private beatMarkers: number[] = [];
  private detectedBpm: number | undefined = undefined;
  private externalFeedActive = false;
  private externalFeedBpm: number | null = null;
  private externalFeedBeatProvider: (() => { pulse: number; position: number }) | null = null;

  private readonly metrics: AudioMetrics = {
    bassEnergy: 0,
    midEnergy: 0,
    highEnergy: 0,
    overallEnergy: 0,
    rollingBassAvg: 0.1,
  };

  private callbacks: AudioEngineCallbacks;

  constructor(callbacks: AudioEngineCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public updateCallbacks(callbacks: AudioEngineCallbacks): void {
    this.callbacks = callbacks;
  }

  private ensureContext(): AudioContext {
    if (!this.audioContext) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.audioContext = new AudioCtx();

      this.analyserNode = this.audioContext.createAnalyser();
      this.analyserNode.fftSize = 1024;
      this.analyserNode.smoothingTimeConstant = 0.82;
      this.analyserNode.channelCount = 2;
      this.analyserNode.channelCountMode = 'explicit';
      this.analyserNode.channelInterpretation = 'speakers';

      // Dedicated low-smoothing, high-headroom FFT for crisp spectrum & band metering
      this.meterAnalyserNode = this.audioContext.createAnalyser();
      this.meterAnalyserNode.fftSize = 2048;
      this.meterAnalyserNode.smoothingTimeConstant = 0.42;
      this.meterAnalyserNode.minDecibels = -88;
      this.meterAnalyserNode.maxDecibels = -10;

      // True stereo L/R analysers for responsive VU metering
      this.channelSplitterNode = this.audioContext.createChannelSplitter(2);
      this.leftAnalyserNode = this.audioContext.createAnalyser();
      this.leftAnalyserNode.fftSize = 512;
      this.rightAnalyserNode = this.audioContext.createAnalyser();
      this.rightAnalyserNode.fftSize = 512;

      this.gainNode = this.audioContext.createGain();
      this.gainNode.gain.value = this.volume;

      // Connect analyser -> gain -> speakers once, and tap meter analysers + MediaStream in parallel
      this.analyserNode.connect(this.gainNode);
      this.analyserNode.connect(this.meterAnalyserNode);
      this.analyserNode.connect(this.channelSplitterNode);
      this.channelSplitterNode.connect(this.leftAnalyserNode, 0);
      this.channelSplitterNode.connect(this.rightAnalyserNode, 1);
      this.gainNode.connect(this.audioContext.destination);
      if (typeof this.audioContext.createMediaStreamDestination === 'function') {
        this.mediaStreamDest = this.audioContext.createMediaStreamDestination();
        this.analyserNode.connect(this.mediaStreamDest);
      }
    }

    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume();
    }
    return this.audioContext;
  }

  public getAudioCaptureStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaStreamDest?.stream ?? null;
  }

  public getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  public getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  public ensureAudioTap(): { audioContext: AudioContext; analyserNode: AnalyserNode } | null {
    const ctx = this.ensureContext();
    if (!this.analyserNode) return null;
    return { audioContext: ctx, analyserNode: this.analyserNode };
  }

  public setExternalFeed(
    active: boolean,
    bpm: number | null = null,
    beatProvider: (() => { pulse: number; position: number }) | null = null,
  ): void {
    this.externalFeedActive = active;
    this.externalFeedBpm = bpm;
    this.externalFeedBeatProvider = beatProvider;
  }

  public setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.volume = clamped;
    if (this.gainNode && this.audioContext) {
      this.gainNode.gain.setTargetAtTime(clamped, this.audioContext.currentTime, 0.015);
    }
  }

  public setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.5, Math.min(2.5, value));
  }

  public setVisualCueConfig(
    mode: VisualCueMode,
    effectClips: TimelineEffectClip[] = [],
    mutedTrackIds: string[] = [],
  ): void {
    this.visualCueMode = mode;
    this.timelineEffectClips = effectClips;
    this.mutedTrackIds = mutedTrackIds;

    if (mode === 'timeline') {
      this.evaluateTimelineCueState();
    } else {
      this.timelineJourneyMode = null;
      this.callbacks.onCueJourneyModeChange?.('tunnel');
      this.breakdownTimer = 0;
      this.buildupTimer = 0;
    }
  }

  public getCurrentProgressPercent(): number | null {
    if (this.sourceType === 'user' && this.audioElement) {
      const dur = this.audioElement.duration;
      if (Number.isFinite(dur) && dur > 0) {
        return Math.max(0, Math.min(100, (this.audioElement.currentTime / dur) * 100));
      }
      return null;
    }
    if (this.sourceType === 'demo') {
      const dur = this.demoSynth.getLoopDuration();
      if (dur > 0) {
        return Math.max(0, Math.min(100, (this.demoSynth.getCurrentLoopTime() / dur) * 100));
      }
    }
    return null;
  }

  /**
   * Returns a [0..1] rhythmic envelope peaking on each detected beat and decaying cleanly between beats.
   */
  public getBeatPulse(): number {
    if (this.externalFeedActive && this.externalFeedBeatProvider) {
      return this.externalFeedBeatProvider().pulse;
    }
    if (!this.playing) return 0;

    let currentSec = 0;
    let durationSec = 0;
    if (this.sourceType === 'user' && this.audioElement) {
      durationSec = this.audioElement.duration;
      currentSec = this.audioElement.currentTime;
    } else if (this.sourceType === 'demo') {
      durationSec = this.demoSynth.getLoopDuration();
      currentSec = this.demoSynth.getSmoothLoopTime(this.playing);
    }

    if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
    const pct = Math.max(0, Math.min(100, (currentSec / durationSec) * 100));
    const beatPeriod = 60 / (this.detectedBpm || 128);
    const decayWindow = Math.min(0.32, beatPeriod * 0.68);

    if (this.beatMarkers.length > 0) {
      // Binary search for latest beat marker <= pct
      let lo = 0;
      let hi = this.beatMarkers.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (this.beatMarkers[mid] <= pct) {
          idx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      const deltaPct =
        idx >= 0
          ? pct - this.beatMarkers[idx]
          : 100 - this.beatMarkers[this.beatMarkers.length - 1] + pct;
      const elapsedSinceBeat = (deltaPct / 100) * durationSec;
      const norm = Math.min(1, Math.max(0, elapsedSinceBeat / decayWindow));
      return Math.pow(1 - norm, 2.2);
    }

    // Fallback phase-locked pulse if beat markers are not yet decoded
    const elapsedSinceBeat = currentSec % beatPeriod;
    const norm = Math.min(1, Math.max(0, elapsedSinceBeat / decayWindow));
    return Math.pow(1 - norm, 2.2);
  }

  /**
   * Returns continuous floating-point beat position (e.g. 0.0, 1.0, ..., 16.5) synchronized
   * to analyzed track beat markers (or detected BPM fallback) for phrase-locked visual turns.
   */
  public getBeatPosition(): number {
    if (this.externalFeedActive && this.externalFeedBeatProvider) {
      return this.externalFeedBeatProvider().position;
    }
    let currentSec = 0;
    let durationSec = 0;
    if (this.sourceType === 'user' && this.audioElement) {
      durationSec = this.audioElement.duration;
      currentSec = this.audioElement.currentTime;
    } else if (this.sourceType === 'demo') {
      durationSec = this.demoSynth.getLoopDuration();
      currentSec = this.demoSynth.getSmoothLoopTime(this.playing);
    }

    const bpm = this.detectedBpm || 128;
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      return 0;
    }

    if (this.beatMarkers.length >= 2) {
      const pct = Math.max(0, Math.min(100, (currentSec / durationSec) * 100));
      let lo = 0;
      let hi = this.beatMarkers.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (this.beatMarkers[mid] <= pct) {
          idx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (idx < 0) {
        const span = Math.max(0.01, this.beatMarkers[1] - this.beatMarkers[0]);
        return -((this.beatMarkers[0] - pct) / span);
      }
      if (idx >= this.beatMarkers.length - 1) {
        const lastIdx = this.beatMarkers.length - 1;
        const span = Math.max(0.01, this.beatMarkers[lastIdx] - this.beatMarkers[lastIdx - 1]);
        return lastIdx + (pct - this.beatMarkers[lastIdx]) / span;
      }
      const m0 = this.beatMarkers[idx];
      const m1 = this.beatMarkers[idx + 1];
      return idx + (pct - m0) / Math.max(0.0001, m1 - m0);
    }

    return (currentSec * bpm) / 60;
  }

  public getDetectedBpm(): number {
    if (this.externalFeedActive && this.externalFeedBpm) {
      return this.externalFeedBpm;
    }
    return this.detectedBpm || 128;
  }

  public getIsPlaying(): boolean {
    return this.playing || this.externalFeedActive;
  }

  public getSourceType(): AudioSourceType {
    return this.sourceType;
  }

  public getVisualState(): VisualState {
    return this.visualState;
  }

  public getMetrics(): AudioMetrics {
    return this.metrics;
  }

  public getFrequencyData(): Uint8Array {
    return this.frequencyData;
  }

  public getMeterFrequencyData(): Uint8Array {
    return this.meterFrequencyData;
  }

  public getTimeDomainData(): Uint8Array {
    return this.timeDomainData;
  }

  public getLeftTimeDomainData(): Float32Array {
    return this.leftTimeDomainData;
  }

  public getRightTimeDomainData(): Float32Array {
    return this.rightTimeDomainData;
  }

  public loadUserAudioFile(file: File, autoPlay = false): void {
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|flac|ogg|m4a|aac)$/i.test(file.name)) {
      this.callbacks.onError?.('Unsupported file type. Please choose an MP3, WAV, FLAC, OGG, or M4A audio file.');
      return;
    }

    const loadToken = ++this.trackLoadToken;
    const ctx = this.ensureContext();
    this.demoSynth.stop();
    this.cleanupAudioElement();
    this.setPlaying(false);

    this.sourceType = 'user';
    this.beatMarkers = [];
    this.detectedBpm = undefined;
    this.activeObjectUrl = URL.createObjectURL(file);

    const audio = new Audio();
    audio.src = this.activeObjectUrl;
    audio.preload = 'metadata';
    this.audioElement = audio;

    this.mediaSourceNode = ctx.createMediaElementSource(audio);
    if (this.analyserNode) {
      this.mediaSourceNode.connect(this.analyserNode);
    }

    audio.addEventListener('loadedmetadata', () => {
      if (this.trackLoadToken !== loadToken) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.callbacks.onTimeUpdate?.(audio.currentTime, dur);
    });

    const emitTimeUpdate = () => {
      if (this.trackLoadToken !== loadToken) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.callbacks.onTimeUpdate?.(audio.currentTime, dur);
    };

    audio.addEventListener('timeupdate', emitTimeUpdate);
    audio.addEventListener('seeked', emitTimeUpdate);

    audio.addEventListener('ended', () => {
      if (this.trackLoadToken !== loadToken) return;
      this.setPlaying(false);
      this.callbacks.onTrackEnded?.();
    });

    audio.addEventListener('error', () => {
      if (this.trackLoadToken !== loadToken) return;
      this.setPlaying(false);
      this.callbacks.onError?.(`Unable to decode "${file.name}". Please try another audio track.`);
    });

    this.callbacks.onTrackLoaded?.({
      sourceType: 'user',
      title: file.name,
      duration: 0,
      isLiveLoop: false,
      waveformPeaks: [],
      waveformEnvelope: undefined,
      isAnalyzingWaveform: true,
      beatMarkers: [],
      detectedBpm: undefined,
      audioSections: undefined,
      detectedMarkers: [],
    });

    void this.decodeAndEmitWaveform(file, ctx, loadToken);
    if (autoPlay) {
      this.play();
    }
  }

  private async decodeAndEmitWaveform(
    file: File,
    ctx: AudioContext,
    loadToken: number,
  ): Promise<void> {
    try {
      const arrayBuffer = await file.arrayBuffer();
      if (this.trackLoadToken !== loadToken) return;
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      if (this.trackLoadToken !== loadToken) return;
      const peaks = extractWaveformPeaks(audioBuffer, WAVEFORM_BUCKET_COUNT);
      const envelope = extractWaveformEnvelope(audioBuffer, WAVEFORM_ENVELOPE_BUCKETS);
      const { beatMarkers, bpm } = extractBeatMarkers(audioBuffer);
      const audioSections = analyzeAudioBufferStructure(audioBuffer, beatMarkers, bpm);
      const detectedMarkers = detectTimelineAudioMarkers(audioBuffer, beatMarkers, audioSections);
      this.beatMarkers = beatMarkers;
      this.detectedBpm = bpm;
      this.callbacks.onWaveformReady?.(
        peaks,
        beatMarkers,
        bpm,
        envelope,
        audioSections,
        detectedMarkers,
      );
    } catch {
      if (this.trackLoadToken !== loadToken) return;
      // Fallback subtle baseline if container format decodes in <audio> only
      this.callbacks.onWaveformReady?.(
        new Array<number>(WAVEFORM_BUCKET_COUNT).fill(0.18),
        [],
        undefined,
        undefined,
        undefined,
        [],
      );
    }
  }

  public playDemoTrack(): void {
    const loadToken = ++this.trackLoadToken;
    this.ensureContext();
    this.demoSynth.stop();
    this.cleanupAudioElement();
    this.sourceType = 'demo';

    const loopDuration = this.demoSynth.getLoopDuration();
    const demoPeaks = this.demoSynth.getWaveformPeaks(WAVEFORM_BUCKET_COUNT);
    const demoBeats = this.demoSynth.getBeatMarkers();
    const demoTempo = this.demoSynth.getTempo();
    const demoSections = buildDemoAudioSections();
    const demoMarkers = buildDemoTimelineAudioMarkers(demoSections);
    this.beatMarkers = demoBeats;
    this.detectedBpm = demoTempo;

    this.callbacks.onTrackLoaded?.({
      sourceType: 'demo',
      title: 'Procedural Progressive Trance Journey',
      duration: loopDuration,
      isLiveLoop: true,
      waveformPeaks: demoPeaks,
      waveformEnvelope: undefined,
      isAnalyzingWaveform: false,
      beatMarkers: demoBeats,
      detectedBpm: demoTempo,
      audioSections: demoSections,
      detectedMarkers: demoMarkers,
    });

    void this.demoSynth
      .renderOfflineWaveform()
      .then((envelope) => {
        if (this.trackLoadToken === loadToken && envelope) {
          this.callbacks.onWaveformReady?.(
            demoPeaks,
            demoBeats,
            demoTempo,
            envelope,
            demoSections,
            demoMarkers,
          );
        }
      })
      .catch(() => {
        // Keep fallback peaks if offline rendering is unavailable
      });

    this.setPlaying(true);
    this.demoSynth.start(
      () => this.ensureContext(),
      () => {
        if (!this.analyserNode) {
          throw new Error('AnalyserNode unavailable');
        }
        return this.analyserNode;
      },
      () => this.metrics,
      () => this.playing,
      (currentTime, duration) => {
        if (this.trackLoadToken === loadToken) {
          this.callbacks.onTimeUpdate?.(currentTime, duration);
        }
      },
      true,
      () => {
        if (this.trackLoadToken === loadToken) {
          this.callbacks.onDemoLoopComplete?.();
        }
      },
    );
  }

  public play(): void {
    this.ensureContext();
    if (this.sourceType === 'user' && this.audioElement) {
      this.audioElement
        .play()
        .then(() => {
          this.setPlaying(true);
        })
        .catch(() => {
          this.setPlaying(false);
          this.callbacks.onError?.('Playback was blocked by browser autoplay rules. Press Play again.');
        });
    } else if (this.sourceType === 'demo') {
      const activeToken = this.trackLoadToken;
      this.setPlaying(true);
      this.demoSynth.start(
        () => this.ensureContext(),
        () => {
          if (!this.analyserNode) {
            throw new Error('AnalyserNode unavailable');
          }
          return this.analyserNode;
        },
        () => this.metrics,
        () => this.playing,
        (currentTime, duration) => {
          if (this.trackLoadToken === activeToken) {
            this.callbacks.onTimeUpdate?.(currentTime, duration);
          }
        },
        false,
        () => {
          if (this.trackLoadToken === activeToken) {
            this.callbacks.onDemoLoopComplete?.();
          }
        },
      );
    } else {
      this.playDemoTrack();
    }
  }

  public pause(): void {
    if (this.sourceType === 'user' && this.audioElement) {
      this.audioElement.pause();
    } else if (this.sourceType === 'demo') {
      this.demoSynth.stop(false);
    }
    this.setPlaying(false);
  }

  public togglePlayback(): void {
    if (!this.sourceType) {
      this.playDemoTrack();
    } else if (this.playing) {
      this.pause();
    } else {
      this.play();
    }
  }

  public seekPercent(percent: number): void {
    const clamped = Math.max(0, Math.min(100, percent));
    if (this.sourceType === 'user' && this.audioElement) {
      const dur = this.audioElement.duration;
      if (Number.isFinite(dur) && dur > 0) {
        const nextTime = (clamped / 100) * dur;
        this.audioElement.currentTime = nextTime;
        this.callbacks.onTimeUpdate?.(nextTime, dur);
      }
    } else if (this.sourceType === 'demo') {
      const nextTime = this.demoSynth.seekPercent(clamped);
      this.callbacks.onTimeUpdate?.(nextTime, this.demoSynth.getLoopDuration());
    }

    if (this.visualCueMode === 'timeline') {
      this.evaluateTimelineCueState();
    }
  }

  /**
   * Samples FFT bins and updates energy metrics + visual state machine once per animation frame.
   */
  public analyzeFrame(): AudioMetrics {
    if (!this.analyserNode || (!this.playing && !this.externalFeedActive)) {
      this.metrics.bassEnergy *= 0.92;
      this.metrics.midEnergy *= 0.92;
      this.metrics.highEnergy *= 0.92;
      this.metrics.overallEnergy *= 0.92;
      for (let i = 0; i < this.frequencyData.length; i++) {
        this.frequencyData[i] = Math.floor(this.frequencyData[i] * 0.82);
      }
      for (let i = 0; i < this.meterFrequencyData.length; i++) {
        this.meterFrequencyData[i] = Math.floor(this.meterFrequencyData[i] * 0.78);
      }
      for (let i = 0; i < this.timeDomainData.length; i++) {
        this.timeDomainData[i] = Math.round(128 + (this.timeDomainData[i] - 128) * 0.85);
      }
      for (let i = 0; i < this.leftTimeDomainData.length; i++) {
        this.leftTimeDomainData[i] *= 0.8;
        this.rightTimeDomainData[i] *= 0.8;
      }
      return this.metrics;
    }

    this.analyserNode.getByteFrequencyData(this.frequencyData);
    this.analyserNode.getByteTimeDomainData(this.timeDomainData);
    this.meterAnalyserNode?.getByteFrequencyData(this.meterFrequencyData);
    this.leftAnalyserNode?.getFloatTimeDomainData(this.leftTimeDomainData);
    this.rightAnalyserNode?.getFloatTimeDomainData(this.rightTimeDomainData);

    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;
    let totalSum = 0;

    for (let i = 0; i < 14; i++) bassSum += this.frequencyData[i];
    for (let i = 14; i < 180; i++) midSum += this.frequencyData[i];
    for (let i = 180; i < 450; i++) highSum += this.frequencyData[i];
    for (let i = 0; i < this.frequencyData.length; i++) totalSum += this.frequencyData[i];

    const sens = this.sensitivity;
    this.metrics.bassEnergy = (bassSum / (14 * 255)) * sens;
    this.metrics.midEnergy = (midSum / (166 * 255)) * sens;
    this.metrics.highEnergy = (highSum / (270 * 255)) * sens;
    this.metrics.overallEnergy = (totalSum / (this.frequencyData.length * 255)) * sens;

    this.metrics.rollingBassAvg =
      this.metrics.rollingBassAvg * 0.96 + this.metrics.bassEnergy * 0.04;

    this.detectVisualState();
    return this.metrics;
  }

  private isEffectActiveAt(effectKey: EffectLayerKey, pct: number): boolean {
    return this.timelineEffectClips.some(
      (clip) =>
        clip.effectKey === effectKey &&
        !clip.muted &&
        !this.mutedTrackIds.includes(clip.trackId) &&
        pct >= clip.start &&
        (pct < clip.end || (clip.end >= 99.9 && pct <= 100)),
    );
  }

  private evaluateTimelineCueState(): boolean {
    const hasChoreographyClips = this.timelineEffectClips.some(
      (c) =>
        c.effectKey === 'tunnel' ||
        c.effectKey === 'warpPortals' ||
        c.effectKey === 'starfield',
    );
    if (!hasChoreographyClips) {
      this.setTimelineJourneyMode('tunnel');
      this.setVisualState('BREAKDOWN');
      return true;
    }

    const pct = this.getCurrentProgressPercent();
    if (pct === null) {
      this.setTimelineJourneyMode('tunnel');
      this.setVisualState('BREAKDOWN');
      return true;
    }

    const tunnelActive = this.isEffectActiveAt('tunnel', pct);
    const portalsActive = this.isEffectActiveAt('warpPortals', pct);
    const starfieldActive = this.isEffectActiveAt('starfield', pct);
    const nebulaActive = this.isEffectActiveAt('nebulaClouds', pct);

    if (tunnelActive) {
      this.setTimelineJourneyMode('tunnel');
      this.setVisualState('TUNNEL');
    } else if (portalsActive) {
      this.setTimelineJourneyMode('tunnel');
      this.setVisualState('BREAKDOWN');
    } else if (starfieldActive && !nebulaActive) {
      this.setTimelineJourneyMode('starfield');
      this.setVisualState('BREAKDOWN');
    } else {
      this.setTimelineJourneyMode('tunnel');
      this.setVisualState('BREAKDOWN');
    }
    return true;
  }

  private detectVisualState(): void {
    if (!this.externalFeedActive && this.visualCueMode === 'timeline' && this.evaluateTimelineCueState()) {
      return;
    }

    const b = this.metrics.bassEnergy;
    const m = this.metrics.midEnergy;
    const rolling = this.metrics.rollingBassAvg;

    if (this.visualState === 'TUNNEL') {
      if (b < rolling * 0.45 && b < 0.12 && m > 0.02) {
        this.breakdownTimer++;
        if (this.breakdownTimer > 35) {
          this.setVisualState('BREAKDOWN');
          this.breakdownTimer = 0;
        }
      } else {
        this.breakdownTimer = Math.max(0, this.breakdownTimer - 1);
      }
    } else if (this.visualState === 'BREAKDOWN') {
      if (m > 0.15 || b > rolling * 0.8) {
        this.buildupTimer++;
        if (this.buildupTimer > 20) {
          this.setVisualState('BUILDUP');
          this.buildupTimer = 0;
        }
      }
    } else if (this.visualState === 'BUILDUP') {
      if (b > rolling * 0.95 || b > 0.25) {
        this.setVisualState('TUNNEL');
      }
    }
  }

  private setVisualState(nextState: VisualState): void {
    if (this.visualState === nextState) return;
    this.visualState = nextState;
    this.callbacks.onVisualStateChange?.(nextState);
  }

  private setTimelineJourneyMode(nextMode: JourneyMode): void {
    if (this.timelineJourneyMode === nextMode) return;
    this.timelineJourneyMode = nextMode;
    this.callbacks.onCueJourneyModeChange?.(nextMode);
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.callbacks.onPlaybackChange?.(playing);
  }

  private cleanupAudioElement(): void {
    if (this.mediaSourceNode) {
      try {
        this.mediaSourceNode.disconnect();
      } catch {
        // Ignore disconnect errors if context already closed
      }
      this.mediaSourceNode = null;
    }
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.removeAttribute('src');
      this.audioElement.load();
      this.audioElement = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  public dispose(): void {
    this.trackLoadToken++;
    this.demoSynth.stop();
    this.cleanupAudioElement();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close();
    }
    this.audioContext = null;
    this.analyserNode = null;
    this.meterAnalyserNode = null;
    this.channelSplitterNode = null;
    this.leftAnalyserNode = null;
    this.rightAnalyserNode = null;
    this.gainNode = null;
    this.mediaStreamDest = null;
  }
}
