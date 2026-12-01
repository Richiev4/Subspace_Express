import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EFFECT_TRACK_META,
  THEME_PALETTES,
  type AudioCueMarker,
  type ThemeId,
  type TimelineEffectClip,
  type TimelineTrack,
  type WaveformEnvelope,
} from '../types/visualizer';

interface MiniTimelineProps {
  peaks: number[];
  waveformEnvelope?: WaveformEnvelope;
  isAnalyzing?: boolean;
  cueMarkers?: AudioCueMarker[];
  currentTime: number;
  duration: number;
  disabled: boolean;
  theme: ThemeId;
  tracks: TimelineTrack[];
  effectClips: TimelineEffectClip[];
  onSeek: (percent: number) => void;
}

const AUDIO_STRIP_HEIGHT = 14;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export function MiniTimeline({
  peaks,
  waveformEnvelope,
  isAnalyzing = false,
  cueMarkers = [],
  currentTime,
  duration,
  disabled,
  theme,
  tracks,
  effectClips,
  onSeek,
}: MiniTimelineProps) {
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isSeekingRef = useRef(false);
  const [canvasWidth, setCanvasWidth] = useState(320);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);

  const hasDuration = Number.isFinite(duration) && duration > 0;
  const progressPercent = hasDuration
    ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
    : 0;

  const clipsByTrack = useMemo(() => {
    const map = new Map<string, TimelineEffectClip[]>();
    for (const track of tracks) {
      map.set(track.id, []);
    }
    for (const clip of effectClips) {
      const list = map.get(clip.trackId);
      if (list) {
        list.push(clip);
      }
    }
    return map;
  }, [tracks, effectClips]);

  useEffect(() => {
    const el = trackAreaRef.current;
    if (!el) return;
    let rafId = 0;
    const syncWidth = () => {
      const w = Math.max(60, Math.floor(el.clientWidth));
      setCanvasWidth((prev) => (prev === w ? prev : w));
    };
    syncWidth();
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncWidth();
      });
    });
    observer.observe(el);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = canvasWidth;
    const cssHeight = AUDIO_STRIP_HEIGHT;
    const targetW = Math.max(1, Math.floor(cssWidth * dpr));
    const targetH = Math.max(1, Math.floor(cssHeight * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const palette = THEME_PALETTES[theme];
    const progressRatio = progressPercent / 100;
    const playheadX = progressRatio * cssWidth;
    const midY = cssHeight / 2;
    const maxHalfH = Math.max(2, cssHeight / 2 - 1);

    // Subtle baseline
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(0, midY - 0.5, cssWidth, 1);

    const playedGradient = ctx.createLinearGradient(0, 0, cssWidth, 0);
    playedGradient.addColorStop(0, palette.barStartCss);
    playedGradient.addColorStop(1, palette.barEndCss);

    if (waveformEnvelope && waveformEnvelope.length > 0 && !isAnalyzing) {
      const { mins, maxs, length: envLen } = waveformEnvelope;
      const cols = Math.max(2, Math.ceil(cssWidth));
      const topYs = new Float32Array(cols);
      const bottomYs = new Float32Array(cols);

      for (let x = 0; x < cols; x++) {
        const bStart = Math.max(0, Math.floor((x / cssWidth) * envLen));
        const bEnd = Math.min(envLen - 1, Math.floor(((x + 1) / cssWidth) * envLen));
        let minV = 0;
        let maxV = 0;
        if (bEnd > bStart) {
          minV = 1;
          maxV = -1;
          for (let b = bStart; b <= bEnd; b++) {
            if (mins[b] < minV) minV = mins[b];
            if (maxs[b] > maxV) maxV = maxs[b];
          }
        } else {
          minV = mins[bStart] ?? 0;
          maxV = maxs[bStart] ?? 0;
        }
        topYs[x] = midY - Math.max(0.08, Math.min(1, Math.abs(maxV))) * maxHalfH;
        bottomYs[x] = midY + Math.max(0.08, Math.min(1, Math.abs(minV))) * maxHalfH;
      }

      const traceEnvelope = () => {
        ctx.beginPath();
        ctx.moveTo(0, topYs[0]);
        for (let x = 1; x < cols; x++) {
          ctx.lineTo(x, topYs[x]);
        }
        for (let x = cols - 1; x >= 0; x--) {
          ctx.lineTo(x, bottomYs[x]);
        }
        ctx.closePath();
      };

      // Unplayed waveform
      ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
      traceEnvelope();
      ctx.fill();

      // Played waveform clipped to playhead
      if (playheadX > 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, playheadX, cssHeight);
        ctx.clip();
        ctx.fillStyle = playedGradient;
        traceEnvelope();
        ctx.fill();
        ctx.restore();
      }
    } else if (peaks.length > 0 && !isAnalyzing) {
      const barCount = Math.min(peaks.length, Math.max(24, Math.floor(cssWidth / 2)));
      const barStep = cssWidth / barCount;
      const barW = Math.max(1, barStep - 0.75);

      for (let i = 0; i < barCount; i++) {
        const idx = Math.min(peaks.length - 1, Math.floor((i / barCount) * peaks.length));
        const amp = Math.max(0.12, Math.min(1, peaks[idx] ?? 0));
        const halfH = amp * maxHalfH;
        const x = i * barStep;
        ctx.fillStyle = x + barW * 0.5 <= playheadX ? playedGradient : 'rgba(148, 163, 184, 0.34)';
        ctx.fillRect(x, midY - halfH, barW, halfH * 2);
      }
    } else {
      // Minimal progress rail fallback when no audio waveform is loaded
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(0, midY - 1, cssWidth, 2);
      if (playheadX > 0.5) {
        ctx.fillStyle = playedGradient;
        ctx.fillRect(0, midY - 1.5, playheadX, 3);
      }
    }

    ctx.restore();
  }, [canvasWidth, isAnalyzing, peaks, progressPercent, theme, waveformEnvelope]);

  const percentFromClientX = useCallback((clientX: number): number | null => {
    const el = trackAreaRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    const pct = percentFromClientX(event.clientX);
    if (pct === null) return;
    isSeekingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHoverPercent(pct);
    onSeek(pct);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pct = percentFromClientX(event.clientX);
    if (pct === null) return;
    if (!disabled) {
      setHoverPercent(pct);
    }
    if (isSeekingRef.current && !disabled) {
      onSeek(pct);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isSeekingRef.current) {
      isSeekingRef.current = false;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = event.shiftKey ? 5 : 1;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      onSeek(Math.min(100, progressPercent + step));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onSeek(Math.max(0, progressPercent - step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onSeek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onSeek(100);
    }
  };

  const hoverSeconds =
    hoverPercent !== null && hasDuration ? (hoverPercent / 100) * duration : null;

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Mini timeline progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progressPercent)}
      aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (!isSeekingRef.current) setHoverPercent(null);
      }}
      onKeyDown={handleKeyDown}
      className={`relative w-full rounded-lg bg-slate-950/85 border border-slate-700/60 px-1.5 py-1 select-none overflow-hidden focus-visible:outline-2 focus-visible:outline-cyan-300 ${
        disabled ? 'opacity-65 cursor-default' : 'cursor-pointer'
      }`}
    >
      <div ref={trackAreaRef} className="relative w-full flex flex-col gap-1">
        {/* Ultra-thin FX Track Lines */}
        {tracks.length > 0 && (
          <div className="flex flex-col gap-[2px] max-h-9 overflow-y-auto">
            {tracks.map((nleTrack) => {
              const laneClips = clipsByTrack.get(nleTrack.id) ?? [];
              const isTrackMuted = Boolean(nleTrack.muted);
              return (
                <div
                  key={nleTrack.id}
                  className="relative w-full h-[3px] rounded-full bg-slate-800/75 overflow-hidden"
                >
                  {laneClips.map((clip) => {
                    const meta = EFFECT_TRACK_META[clip.effectKey];
                    const width = Math.max(0.4, clip.end - clip.start);
                    const isMuted = isTrackMuted || Boolean(clip.muted);
                    const isActive =
                      !isMuted &&
                      progressPercent >= clip.start &&
                      progressPercent <= clip.end;
                    const startSec = hasDuration ? (clip.start / 100) * duration : 0;
                    const endSec = hasDuration ? (clip.end / 100) * duration : 0;
                    return (
                      <div
                        key={clip.id}
                        title={`${nleTrack.name} · ${meta.shortLabel}${
                          hasDuration ? ` (${formatTime(startSec)}–${formatTime(endSec)})` : ''
                        }${isMuted ? ' · Muted' : ''}`}
                        style={{
                          left: `${clip.start}%`,
                          width: `${width}%`,
                        }}
                        className={`absolute top-0 bottom-0 rounded-full transition-opacity ${
                          meta.dotClass
                        } ${isMuted ? 'opacity-20' : isActive ? 'opacity-100' : 'opacity-60'}`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Slimmest Possible Audio Waveform Strip */}
        <div className="relative w-full h-[14px]">
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={AUDIO_STRIP_HEIGHT}
            className="block w-full h-[14px]"
          />

          {/* Audio Cue Marker Ticks */}
          {cueMarkers.map((marker) => (
            <div
              key={marker.id}
              title={marker.label || `Cue marker (${Math.round(marker.percent)}%)`}
              style={{ left: `${marker.percent}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400/80"
            />
          ))}
        </div>

        {/* Shared Hover Guide */}
        {hoverPercent !== null && !disabled && (
          <div
            style={{ left: `${hoverPercent}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/45"
          />
        )}

        {/* Shared Playhead across FX Lines & Audio Strip */}
        <div
          style={{ left: `${progressPercent}%` }}
          className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(34,211,238,0.85)]"
        />
      </div>

      {/* Subtle Hover Time Pill */}
      {hoverPercent !== null && hoverSeconds !== null && !disabled && (
        <div
          style={{
            left: `${Math.min(94, Math.max(6, hoverPercent))}%`,
          }}
          className="pointer-events-none absolute top-0.5 -translate-x-1/2 px-1 py-px rounded bg-slate-950/90 border border-cyan-400/40 text-[9px] leading-none font-mono-tabular text-cyan-200"
        >
          {formatTime(hoverSeconds)}
        </div>
      )}
    </div>
  );
}
