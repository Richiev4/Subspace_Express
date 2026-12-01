import type { AudioMetrics } from '../types/visualizer';

export interface BeatSyncState {
  /** Audio-gated rhythmic beat envelope in [0..1.35] peaking sharply on beat hits */
  beatEnv: number;
  /** True on the frame a beat onset (grid or strong transient) fires with audio present */
  beatHit: boolean;
  /** True strictly on exact beat-grid crossings (integer beatPosition steps) with audio present */
  gridBeatHit: boolean;
  /** Audio-gated raw beat grid pulse in [0..1] */
  rawPulse: number;
}

export interface BeatSyncTracker {
  update: (
    metrics: AudioMetrics,
    beatPulse: number,
    delta: number,
    isPlaying: boolean,
    beatPosition?: number,
  ) => BeatSyncState;
  reset: () => void;
}

function smoothstep(x: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Tracks a crisp, audio-gated beat-sync envelope combining the track's detected beat grid
 * with real-time bass/energy onset detection so effects lock tightly to the beat during
 * rhythmic sections while remaining calm during silence or ambient breakdowns.
 */
export function createBeatSyncTracker(): BeatSyncTracker {
  let prevBass = 0;
  let prevOverall = 0;
  let rollingFluxAvg = 0.012;
  let detectedBeatEnv = 0;
  let beatCooldown = 0;
  let prevBeatPulse = 0;
  let lastBeatIndex: number | null = null;

  return {
    reset() {
      prevBass = 0;
      prevOverall = 0;
      rollingFluxAvg = 0.012;
      detectedBeatEnv = 0;
      beatCooldown = 0;
      prevBeatPulse = 0;
      lastBeatIndex = null;
    },

    update(
      metrics: AudioMetrics,
      beatPulse: number,
      delta: number,
      isPlaying: boolean,
      beatPosition?: number,
    ): BeatSyncState {
      const clampedPulse = Math.max(0, Math.min(1.2, beatPulse));
      if (!isPlaying) {
        if (delta > 0) {
          detectedBeatEnv *= Math.exp(-delta * 10);
          beatCooldown = Math.max(0, beatCooldown - delta);
        }
        prevBeatPulse = 0;
        lastBeatIndex = null;
        prevBass = metrics.bassEnergy;
        prevOverall = metrics.overallEnergy;
        return {
          beatEnv: detectedBeatEnv,
          beatHit: false,
          gridBeatHit: false,
          rawPulse: 0,
        };
      }

      const bassFlux =
        Math.max(0, metrics.bassEnergy - prevBass) +
        Math.max(0, metrics.overallEnergy - prevOverall) * 0.45;
      prevBass = metrics.bassEnergy;
      prevOverall = metrics.overallEnergy;

      const audioLevel = Math.max(metrics.overallEnergy, metrics.bassEnergy);
      const audioPresence = smoothstep(audioLevel, 0.025, 0.12);

      let gridCrossed = false;
      if (beatPosition !== undefined && Number.isFinite(beatPosition)) {
        const beatIdx = Math.floor(beatPosition);
        if (lastBeatIndex === null) {
          lastBeatIndex = beatIdx;
          if (clampedPulse > 0.78) {
            gridCrossed = true;
          }
        } else if (beatIdx !== lastBeatIndex) {
          gridCrossed = true;
          lastBeatIndex = beatIdx;
        }
      } else {
        gridCrossed = clampedPulse > 0.72 && prevBeatPulse < 0.56;
      }
      const gridBeatHit = gridCrossed && audioPresence > 0.12;
      prevBeatPulse = clampedPulse;

      let transientHit = false;
      if (delta > 0) {
        beatCooldown = Math.max(0, beatCooldown - delta);
        detectedBeatEnv *= Math.exp(-delta * 8.0);

        const fluxTriggered = bassFlux > Math.max(0.018, rollingFluxAvg * 1.75);
        const peakTriggered =
          bassFlux > 0.008 &&
          metrics.bassEnergy > Math.max(0.16, metrics.rollingBassAvg * 1.28);

        if (beatCooldown <= 0 && audioPresence > 0.2 && (fluxTriggered || peakTriggered)) {
          const fluxRatio = bassFlux / Math.max(0.012, rollingFluxAvg);
          const hitStrength = Math.min(
            1.35,
            0.76 + Math.min(1.6, fluxRatio * 0.22) + metrics.bassEnergy * 0.38,
          );
          detectedBeatEnv = Math.max(detectedBeatEnv, hitStrength);
          beatCooldown = 0.17;
          transientHit = true;
        }

        rollingFluxAvg = damp(rollingFluxAvg, bassFlux, 2.8, delta);
      }

      const gatedGridPulse = clampedPulse * audioPresence;
      if (gridBeatHit) {
        detectedBeatEnv = Math.max(detectedBeatEnv, 0.85 + Math.min(0.4, audioLevel * 0.45));
      }

      const beatEnv = Math.min(
        1.35,
        Math.max(detectedBeatEnv, detectedBeatEnv * 0.72 + gatedGridPulse * 0.92),
      );

      return {
        beatEnv,
        beatHit: gridBeatHit || transientHit,
        gridBeatHit,
        rawPulse: gatedGridPulse,
      };
    },
  };
}

/**
 * Resolves whether a clip or override has Beat Sync enabled, maintaining full backward
 * compatibility with legacy `spikeBallBeatSync`.
 */
export function isClipBeatSynced(
  clipOrOverride?: { beatSync?: boolean; spikeBallBeatSync?: boolean } | null,
): boolean {
  return Boolean(clipOrOverride?.beatSync || clipOrOverride?.spikeBallBeatSync);
}

/**
 * Sculpts AudioMetrics into crisp beat-locked pulses when beatSync is active,
 * returning the original metrics untouched when disabled.
 */
export function applyBeatSyncMetrics(
  metrics: AudioMetrics,
  beatSync: boolean | undefined,
  state: BeatSyncState | undefined,
): AudioMetrics {
  if (!beatSync || !state) return metrics;
  const env = state.beatEnv;
  return {
    bassEnergy: Math.min(
      1.6,
      metrics.bassEnergy * 0.18 + env * (0.58 + Math.min(0.75, metrics.bassEnergy * 0.65)),
    ),
    midEnergy: Math.min(
      1.5,
      metrics.midEnergy * 0.22 + env * (0.46 + Math.min(0.7, metrics.midEnergy * 0.65)),
    ),
    highEnergy: Math.min(
      1.5,
      metrics.highEnergy * 0.22 + env * (0.44 + Math.min(0.72, metrics.highEnergy * 0.68)),
    ),
    overallEnergy: Math.min(
      1.5,
      metrics.overallEnergy * 0.2 + env * (0.52 + Math.min(0.7, metrics.overallEnergy * 0.65)),
    ),
    rollingBassAvg: metrics.rollingBassAvg,
  };
}
