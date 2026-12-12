import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flag,
  Magnet,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type AudioCueMarker,
  type AudioCueMarkerKind,
  type AudioSectionKind,
  type TrackStatus,
} from '../types/visualizer';

interface AudioMarkerModalProps {
  isOpen: boolean;
  track: TrackStatus;
  markers: AudioCueMarker[];
  onMarkersChange: (next: AudioCueMarker[]) => void;
  onSeek: (percent: number) => void;
  onTogglePlay: () => void;
  onAutoAlign: () => void;
  onClose: () => void;
}

type ModalBeatInterval = 1 | 4 | 8 | 16;
type WaveformClickTool = 'mark' | 'seek';

const BEAT_INTERVALS: ModalBeatInterval[] = [1, 4, 8, 16];
const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const MAX_ZOOM = 32;

const MARKER_KIND_OPTIONS: {
  id: AudioCueMarkerKind;
  label: string;
  dotClass: string;
  badgeClass: string;
  lineColor: string;
}[] = [
  {
    id: 'auto',
    label: 'Auto',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
    lineColor: '#fbbf24',
  },
  {
    id: 'beat',
    label: 'Beat / Drop',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
    lineColor: '#22d3ee',
  },
  {
    id: 'breakdown',
    label: 'Breakdown',
    dotClass: 'bg-fuchsia-400',
    badgeClass: 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200',
    lineColor: '#e879f9',
  },
  {
    id: 'buildup',
    label: 'Buildup',
    dotClass: 'bg-orange-400',
    badgeClass: 'bg-orange-500/20 border-orange-400/50 text-orange-200',
    lineColor: '#fb923c',
  },
  {
    id: 'fadeIn',
    label: 'Fade In',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
    lineColor: '#34d399',
  },
  {
    id: 'fadeOut',
    label: 'Fade Out',
    dotClass: 'bg-indigo-400',
    badgeClass: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
    lineColor: '#818cf8',
  },
  {
    id: 'silence',
    label: 'Silence',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-700/50 border-slate-500/50 text-slate-300',
    lineColor: '#94a3b8',
  },
];

const SECTION_BG_FILL: Record<AudioSectionKind, string> = {
  silence: 'rgba(15, 23, 42, 0.35)',
  fadeIn: 'rgba(16, 185, 129, 0.08)',
  beat: 'rgba(6, 182, 212, 0.09)',
  breakdown: 'rgba(217, 70, 239, 0.09)',
  buildup: 'rgba(249, 115, 22, 0.1)',
  fadeOut: 'rgba(99, 102, 241, 0.08)',
};

function getKindMeta(kind?: AudioCueMarkerKind) {
  return MARKER_KIND_OPTIONS.find((k) => k.id === (kind ?? 'auto')) ?? MARKER_KIND_OPTIONS[0];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function formatTimeDetailed(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}

function snapToBeatsIfEnabled(
  rawPct: number,
  beatMarkers: number[],
  enabled: boolean,
  thresholdPct: number,
): number {
  const clamped = clamp(rawPct, 0, 100);
  if (!enabled || beatMarkers.length === 0 || thresholdPct <= 0) {
    return round2(clamped);
  }
  let best = clamped;
  let bestDist = thresholdPct;
  for (let i = 0; i < beatMarkers.length; i++) {
    const dist = Math.abs(beatMarkers[i] - clamped);
    if (dist <= bestDist) {
      bestDist = dist;
      best = beatMarkers[i];
    }
  }
  return round2(clamp(best, 0, 100));
}

export function AudioMarkerModal({
  isOpen,
  track,
  markers,
  onMarkersChange,
  onSeek,
  onTogglePlay,
  onAutoAlign,
  onClose,
}: AudioMarkerModalProps) {
  const [clickTool, setClickTool] = useState<WaveformClickTool>('mark');
  const [defaultKind, setDefaultKind] = useState<AudioCueMarkerKind>('auto');
  const [snapToBeats, setSnapToBeats] = useState<boolean>(true);
  const [beatInterval, setBeatInterval] = useState<ModalBeatInterval>(4);
  const [zoom, setZoom] = useState<number>(1);
  const [scrollLeft, setScrollLeft] = useState<number>(0);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 800,
    height: 156,
  });
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);
  const [isScrubbingRuler, setIsScrubbingRuler] = useState<boolean>(false);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const trackContentRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapDragRef = useRef<{ originX: number; origScrollLeft: number } | null>(null);

  const sortedMarkers = useMemo(
    () => [...markers].sort((a, b) => a.percent - b.percent),
    [markers],
  );

  const activeBeatMarkers = useMemo(() => {
    const raw = track.beatMarkers ?? [];
    return beatInterval <= 1 ? raw : raw.filter((_, idx) => idx % beatInterval === 0);
  }, [track.beatMarkers, beatInterval]);

  const progressPercent =
    track.duration > 0 ? clamp((track.currentTime / track.duration) * 100, 0, 100) : 0;

  const isDisabled = track.sourceType === null || track.duration <= 0;

  const snapThresholdPct = useMemo(() => 1.35 / Math.max(1, zoom), [zoom]);

  const addMarkerAt = useCallback(
    (rawPct: number, bypassSnap = false) => {
      if (isDisabled) return;
      const pct = snapToBeatsIfEnabled(
        rawPct,
        activeBeatMarkers,
        snapToBeats && !bypassSnap,
        snapThresholdPct,
      );
      const existing = markers.find((m) => Math.abs(m.percent - pct) < 0.25);
      if (existing) {
        setSelectedMarkerId(existing.id);
        return;
      }
      const nextMarker: AudioCueMarker = {
        id: `cue-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        percent: pct,
        kind: defaultKind,
      };
      const next = [...markers, nextMarker].sort((a, b) => a.percent - b.percent);
      onMarkersChange(next);
      setSelectedMarkerId(nextMarker.id);
    },
    [
      activeBeatMarkers,
      defaultKind,
      isDisabled,
      markers,
      onMarkersChange,
      snapThresholdPct,
      snapToBeats,
    ],
  );

  const updateMarker = useCallback(
    (id: string, patch: Partial<AudioCueMarker>) => {
      const next = markers
        .map((m) => (m.id === id ? { ...m, ...patch } : m))
        .sort((a, b) => a.percent - b.percent);
      onMarkersChange(next);
    },
    [markers, onMarkersChange],
  );

  const deleteMarker = useCallback(
    (id: string) => {
      onMarkersChange(markers.filter((m) => m.id !== id));
      setSelectedMarkerId((cur) => (cur === id ? null : cur));
    },
    [markers, onMarkersChange],
  );

  const handleImportDetectedSections = useCallback(() => {
    if (!track.audioSections || track.audioSections.length === 0) return;
    const stamp = Date.now();
    const generated: AudioCueMarker[] = [];
    track.audioSections.forEach((sec, idx) => {
      if (idx === 0 && sec.start <= 0.3 && sec.kind === 'silence') return;
      const pct = round2(clamp(sec.start, 0, 100));
      if (pct <= 0.3 && idx === 0) {
        generated.push({
          id: `cue-det-${stamp}-${idx}`,
          percent: 0,
          kind: sec.kind,
        });
      } else if (pct > 0.3 && pct < 99.7) {
        generated.push({
          id: `cue-det-${stamp}-${idx}`,
          percent: pct,
          kind: sec.kind,
        });
      }
    });
    if (generated.length > 0) {
      onMarkersChange(generated);
      setSelectedMarkerId(generated[0].id);
    }
  }, [onMarkersChange, track.audioSections]);

  const handleJumpMarker = useCallback(
    (direction: 'prev' | 'next') => {
      if (sortedMarkers.length === 0 || isDisabled) return;
      if (direction === 'prev') {
        const target = [...sortedMarkers]
          .reverse()
          .find((m) => m.percent < progressPercent - 0.35);
        if (target) {
          setSelectedMarkerId(target.id);
          onSeek(target.percent);
        } else {
          onSeek(0);
        }
      } else {
        const target = sortedMarkers.find((m) => m.percent > progressPercent + 0.35);
        if (target) {
          setSelectedMarkerId(target.id);
          onSeek(target.percent);
        }
      }
    },
    [isDisabled, onSeek, progressPercent, sortedMarkers],
  );

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => ZOOM_STEPS.find((step) => step > prev + 0.05) ?? MAX_ZOOM);
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => [...ZOOM_STEPS].reverse().find((step) => step < prev - 0.05) ?? 1);
  }, []);

  // Measure waveform viewport width
  useEffect(() => {
    if (!isOpen) return;
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    const syncSize = () => {
      const rect = viewport.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = window.innerWidth >= 640 ? 172 : 140;
      setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [isOpen]);

  // Keep scrollLeft valid when zoom changes
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    if (viewport.scrollLeft > maxScroll) {
      viewport.scrollLeft = maxScroll;
      setScrollLeft(maxScroll);
    }
  }, [zoom, canvasSize.width]);

  // Modal keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (isEditable) return;

      if (event.code === 'Space') {
        event.preventDefault();
        onTogglePlay();
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        addMarkerAt(progressPercent, event.altKey);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedMarkerId) {
        event.preventDefault();
        deleteMarker(selectedMarkerId);
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        handleZoomIn();
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        handleZoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        setZoom(1);
      } else if (event.key === 'ArrowLeft' && !isDisabled) {
        event.preventDefault();
        if (event.shiftKey && selectedMarkerId) {
          const m = markers.find((item) => item.id === selectedMarkerId);
          if (m) updateMarker(m.id, { percent: round2(clamp(m.percent - 0.25, 0, 100)) });
        } else {
          const nextTime = Math.max(0, track.currentTime - 3);
          onSeek((nextTime / track.duration) * 100);
        }
      } else if (event.key === 'ArrowRight' && !isDisabled) {
        event.preventDefault();
        if (event.shiftKey && selectedMarkerId) {
          const m = markers.find((item) => item.id === selectedMarkerId);
          if (m) updateMarker(m.id, { percent: round2(clamp(m.percent + 0.25, 0, 100)) });
        } else {
          const nextTime = Math.min(track.duration, track.currentTime + 3);
          onSeek((nextTime / track.duration) * 100);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    addMarkerAt,
    deleteMarker,
    handleZoomIn,
    handleZoomOut,
    isDisabled,
    isOpen,
    markers,
    onClose,
    onSeek,
    onTogglePlay,
    progressPercent,
    selectedMarkerId,
    track.currentTime,
    track.duration,
    updateMarker,
  ]);

  // Draw crisp high-DPI waveform canvas for the visible zoomed window
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = canvasSize.width;
    const cssHeight = canvasSize.height;
    const targetW = Math.max(1, Math.round(cssWidth * dpr));
    const targetH = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const totalW = Math.max(1, cssWidth * zoom);
    const visStartRatio = clamp(scrollLeft / totalW, 0, 1);
    const visEndRatio = clamp((scrollLeft + cssWidth) / totalW, 0, 1);
    const visSpan = Math.max(1e-6, visEndRatio - visStartRatio);

    const pctToX = (pct: number) => ((pct / 100 - visStartRatio) / visSpan) * cssWidth;

    // Detected audio section background tint
    if (track.audioSections && track.audioSections.length > 0) {
      for (const sec of track.audioSections) {
        const x0 = Math.max(0, pctToX(sec.start));
        const x1 = Math.min(cssWidth, pctToX(sec.end));
        if (x1 > x0) {
          ctx.fillStyle = SECTION_BG_FILL[sec.kind] ?? 'transparent';
          ctx.fillRect(x0, 0, x1 - x0, cssHeight);
        }
      }
    }

    // Center zero line
    const midY = cssHeight * 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(cssWidth, midY);
    ctx.stroke();

    // Subtle beat grid lines
    if (activeBeatMarkers.length > 0 && track.duration > 0) {
      const avgSpacing = totalW / activeBeatMarkers.length;
      const step = avgSpacing < 4 ? Math.max(1, Math.ceil(4 / avgSpacing)) : 1;
      ctx.strokeStyle = snapToBeats ? 'rgba(34, 211, 238, 0.16)' : 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < activeBeatMarkers.length; i += step) {
        const x = pctToX(activeBeatMarkers[i]);
        if (x < -1 || x > cssWidth + 1) continue;
        const px = Math.round(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, cssHeight);
      }
      ctx.stroke();
    }

    const playedX = pctToX(progressPercent);
    const maxAmp = cssHeight * 0.44;
    const envelope = track.waveformEnvelope;

    if (envelope && envelope.length > 0 && !track.isAnalyzingWaveform) {
      const envLen = envelope.length;
      const { mins, maxs, rms } = envelope;
      const startBin = Math.floor(visStartRatio * envLen);
      const endBin = Math.ceil(visEndRatio * envLen);

      for (let px = 0; px < cssWidth; px++) {
        const r0 = visStartRatio + (px / cssWidth) * visSpan;
        const r1 = visStartRatio + ((px + 1) / cssWidth) * visSpan;
        const b0 = clamp(Math.floor(r0 * envLen), startBin, envLen - 1);
        const b1 = clamp(Math.ceil(r1 * envLen), b0 + 1, Math.min(envLen, Math.max(b0 + 1, endBin)));

        let minVal = 0;
        let maxVal = 0;
        let rmsPeak = 0;
        for (let b = b0; b < b1; b++) {
          if (mins[b] < minVal) minVal = mins[b];
          if (maxs[b] > maxVal) maxVal = maxs[b];
          if (rms[b] > rmsPeak) rmsPeak = rms[b];
        }

        const isPlayed = px <= playedX;
        const yTop = midY - maxVal * maxAmp;
        const yBot = midY - minVal * maxAmp;
        const barH = Math.max(1.5, yBot - yTop);

        ctx.fillStyle = isPlayed ? 'rgba(34, 211, 238, 0.42)' : 'rgba(100, 116, 139, 0.35)';
        ctx.fillRect(px, yTop, 1, barH);

        const rmsH = Math.max(1, rmsPeak * maxAmp * 2);
        ctx.fillStyle = isPlayed ? 'rgba(56, 189, 248, 0.9)' : 'rgba(148, 163, 184, 0.65)';
        ctx.fillRect(px, midY - rmsH * 0.5, 1, rmsH);
      }
    } else if (track.waveformPeaks.length > 0) {
      const peaks = track.waveformPeaks;
      const n = peaks.length;
      for (let px = 0; px < cssWidth; px += 2) {
        const r = visStartRatio + (px / cssWidth) * visSpan;
        const idx = clamp(Math.floor(r * n), 0, n - 1);
        const amp = Math.max(0.04, peaks[idx] ?? 0) * maxAmp;
        ctx.fillStyle = px <= playedX ? 'rgba(34, 211, 238, 0.85)' : 'rgba(148, 163, 184, 0.5)';
        ctx.fillRect(px, midY - amp, 1.5, amp * 2);
      }
    }
  }, [
    activeBeatMarkers,
    canvasSize.height,
    canvasSize.width,
    isOpen,
    progressPercent,
    scrollLeft,
    snapToBeats,
    track.audioSections,
    track.duration,
    track.isAnalyzingWaveform,
    track.waveformEnvelope,
    track.waveformPeaks,
    zoom,
  ]);

  const clientXToPercent = useCallback((clientX: number): number => {
    const contentEl = trackContentRef.current;
    if (!contentEl) return 0;
    const rect = contentEl.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
  }, []);

  const handleRulerPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsScrubbingRuler(true);
    const pct = clientXToPercent(event.clientX);
    setHoverPercent(pct);
    onSeek(pct);
  };

  const handleRulerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    const pct = clientXToPercent(event.clientX);
    setHoverPercent(pct);
    if (isScrubbingRuler) {
      onSeek(pct);
    }
  };

  const handleRulerPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbingRuler) {
      setIsScrubbingRuler(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleWaveformPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDisabled || event.button !== 0) return;
    const rawPct = clientXToPercent(event.clientX);
    if (clickTool === 'mark' || event.shiftKey) {
      addMarkerAt(rawPct, event.altKey);
    } else {
      const pct = snapToBeatsIfEnabled(rawPct, activeBeatMarkers, snapToBeats && !event.altKey, snapThresholdPct);
      onSeek(pct);
    }
  };

  const handleWaveformDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    if (clickTool === 'seek') {
      const rawPct = clientXToPercent(event.clientX);
      addMarkerAt(rawPct, event.altKey);
    }
  };

  const handleWaveformWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) {
      handleZoomIn();
    } else {
      handleZoomOut();
    }
  };

  const handleMarkerFlagPointerDown =
    (markerId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      setSelectedMarkerId(markerId);
      setDraggingMarkerId(markerId);
    };

  const handleMarkerFlagPointerMove =
    (markerId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (draggingMarkerId !== markerId) return;
      event.stopPropagation();
      const rawPct = clientXToPercent(event.clientX);
      const snapped = snapToBeatsIfEnabled(
        rawPct,
        activeBeatMarkers,
        snapToBeats && !event.altKey,
        snapThresholdPct,
      );
      setHoverPercent(snapped);
      updateMarker(markerId, { percent: snapped });
    };

  const handleMarkerFlagPointerUp =
    (markerId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (draggingMarkerId === markerId) {
        event.stopPropagation();
        setDraggingMarkerId(null);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }
    };

  const handleMinimapPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const viewport = scrollViewportRef.current;
    const minimap = minimapRef.current;
    if (!viewport || !minimap || zoom <= 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    minimapDragRef.current = {
      originX: event.clientX,
      origScrollLeft: viewport.scrollLeft,
    };
  };

  const handleMinimapPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = minimapDragRef.current;
    const viewport = scrollViewportRef.current;
    const minimap = minimapRef.current;
    if (!drag || !viewport || !minimap) return;
    const rect = minimap.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dxRatio = (event.clientX - drag.originX) / rect.width;
    const nextScroll = clamp(
      drag.origScrollLeft + dxRatio * viewport.scrollWidth,
      0,
      Math.max(0, viewport.scrollWidth - viewport.clientWidth),
    );
    viewport.scrollLeft = nextScroll;
    setScrollLeft(nextScroll);
  };

  const handleMinimapPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (minimapDragRef.current) {
      minimapDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleMinimapClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const viewport = scrollViewportRef.current;
    const minimap = minimapRef.current;
    if (!viewport || !minimap || zoom <= 1) return;
    const rect = minimap.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickRatio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const nextScroll = clamp(
      clickRatio * viewport.scrollWidth - viewport.clientWidth * 0.5,
      0,
      Math.max(0, viewport.scrollWidth - viewport.clientWidth),
    );
    viewport.scrollLeft = nextScroll;
    setScrollLeft(nextScroll);
  };

  // Compute time ruler ticks
  const rulerTicks = useMemo(() => {
    if (track.duration <= 0) return [];
    const targetTicks = Math.max(6, Math.round(10 * zoom));
    const rawStepSec = track.duration / targetTicks;
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const stepSec = niceSteps.find((s) => s >= rawStepSec) ?? 120;
    const ticks: { pct: number; label: string }[] = [];
    for (let t = 0; t <= track.duration + 0.01; t += stepSec) {
      const pct = clamp((t / track.duration) * 100, 0, 100);
      const m = Math.floor(t / 60);
      const s = Math.floor(t % 60);
      ticks.push({
        pct,
        label: `${m}:${s < 10 ? '0' : ''}${s}`,
      });
    }
    return ticks;
  }, [track.duration, zoom]);

  const totalContentWidth = Math.max(1, canvasSize.width * zoom);
  const visibleStartRatio = clamp(scrollLeft / totalContentWidth, 0, 1);
  const visibleSpanRatio = clamp(canvasSize.width / totalContentWidth, 0.02, 1);

  const sectionCount = useMemo(() => {
    if (sortedMarkers.length === 0) return 0;
    const interior = sortedMarkers.filter((m) => m.percent > 0.35 && m.percent < 99.65).length;
    return interior + 1;
  }, [sortedMarkers]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-marker-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-2 sm:p-6 select-none overflow-y-auto"
    >
      <div className="hud-surface w-full max-w-6xl max-h-[94dvh] sm:max-h-[92dvh] rounded-2xl border border-amber-400/35 shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-slate-700/60 bg-slate-950/60">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/45 flex items-center justify-center text-amber-300 shrink-0">
              <Flag className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="audio-marker-modal-title"
                  className="font-display text-sm sm:text-base font-bold tracking-wide text-white truncate"
                >
                  Audio Cue Marker Studio
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-[11px] font-mono-tabular font-semibold text-amber-200 whitespace-nowrap">
                  {sortedMarkers.length} {sortedMarkers.length === 1 ? 'Marker' : 'Markers'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {track.title}
                {track.detectedBpm ? ` · ~${track.detectedBpm} BPM` : track.isLiveLoop ? ' · 138 BPM' : ''}
                <span className="hidden sm:inline">{' · '}Place cue points and click Auto-Align to sync effect changes</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isDisabled}
              onClick={onAutoAlign}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/60 text-xs font-semibold text-cyan-100 transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="sm:hidden">Auto-Align</span>
              <span className="hidden sm:inline">Auto-Align Effects</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Audio Cue Marker Studio"
              className="p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-slate-300 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Body (keeps header & footer pinned on short screens) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
        {/* Transport & Tool Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2 sm:py-2.5 border-b border-slate-800/80 bg-slate-900/50 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isDisabled}
              onClick={onTogglePlay}
              title="Play / Pause (Space)"
              className="w-8 h-8 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0"
            >
              {track.isPlaying ? (
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
              )}
            </button>

            <div className="inline-flex items-center rounded-lg bg-slate-950/80 border border-slate-700/70 p-0.5">
              <button
                type="button"
                disabled={isDisabled || sortedMarkers.length === 0}
                onClick={() => handleJumpMarker('prev')}
                title="Jump to previous marker"
                className="p-1 rounded text-slate-300 hover:text-amber-200 hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="px-2 font-mono-tabular text-[11px] text-cyan-200 whitespace-nowrap">
                {formatTimeDetailed(track.currentTime)} / {formatTimeDetailed(track.duration)}
              </span>
              <button
                type="button"
                disabled={isDisabled || sortedMarkers.length === 0}
                onClick={() => handleJumpMarker('next')}
                title="Jump to next marker"
                className="p-1 rounded text-slate-300 hover:text-amber-200 hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              disabled={isDisabled}
              onClick={() => addMarkerAt(progressPercent, false)}
              title="Drop a marker at the current playhead position (Shortcut: M)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/55 text-[11px] font-semibold text-amber-100 transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mark Playhead</span>
              <kbd className="hidden sm:inline px-1 py-0.2 rounded bg-amber-950/70 border border-amber-400/35 text-[10px] font-mono-tabular text-amber-200">
                M
              </kbd>
            </button>

            {/* Click Tool Mode */}
            <div
              role="group"
              aria-label="Waveform click behavior"
              className="inline-flex items-center rounded-lg bg-slate-950/80 border border-slate-700/70 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setClickTool('mark')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                  clickTool === 'mark'
                    ? 'bg-amber-500/25 text-amber-100 border border-amber-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Flag className="w-3 h-3" aria-hidden="true" />
                <span>Click to Mark</span>
              </button>
              <button
                type="button"
                onClick={() => setClickTool('seek')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                  clickTool === 'seek'
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <MousePointerClick className="w-3 h-3" aria-hidden="true" />
                <span>Click to Seek</span>
              </button>
            </div>

            {/* New Marker Default Type */}
            <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-950/80 border border-slate-700/70 text-[11px] text-slate-300">
              <span className="text-slate-400">New Tag</span>
              <select
                value={defaultKind}
                onChange={(e) => setDefaultKind(e.target.value as AudioCueMarkerKind)}
                className="bg-transparent text-amber-200 font-medium focus:outline-none cursor-pointer"
              >
                {MARKER_KIND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-slate-950 text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Beat Snap */}
            <button
              type="button"
              disabled={(track.beatMarkers?.length ?? 0) === 0}
              onClick={() => setSnapToBeats((prev) => !prev)}
              title="Snap new & dragged markers to detected beats (hold Alt to bypass)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                snapToBeats && (track.beatMarkers?.length ?? 0) > 0
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-950/80 border-slate-700/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Magnet className="w-3 h-3" aria-hidden="true" />
              <span>Beat Snap</span>
            </button>

            <div className="inline-flex items-center rounded-lg bg-slate-950/80 border border-slate-700/70 p-0.5 text-[11px]">
              {BEAT_INTERVALS.map((iv) => (
                <button
                  key={iv}
                  type="button"
                  disabled={(track.beatMarkers?.length ?? 0) === 0}
                  onClick={() => setBeatInterval(iv)}
                  className={`px-1.5 py-0.5 rounded font-mono-tabular transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                    beatInterval === iv
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {iv}b
                </button>
              ))}
            </div>

            {/* Zoom Controls */}
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-slate-700/70 px-1.5 py-0.5 text-[11px]">
              <button
                type="button"
                disabled={zoom <= 1}
                onClick={handleZoomOut}
                aria-label="Zoom out waveform"
                className="p-0.5 rounded text-slate-300 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={Math.log2(clamp(zoom, 1, MAX_ZOOM)) / 5}
                onChange={(e) => {
                  const raw = Math.pow(2, parseFloat(e.target.value) * 5);
                  setZoom(raw < 1.04 ? 1 : clamp(Math.round(raw * 10) / 10, 1, MAX_ZOOM));
                }}
                aria-label="Waveform zoom"
                className="subspace-range w-20"
              />
              <button
                type="button"
                disabled={zoom >= MAX_ZOOM}
                onClick={handleZoomIn}
                aria-label="Zoom in waveform"
                className="p-0.5 rounded text-slate-300 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={zoom <= 1}
                onClick={() => setZoom(1)}
                className="w-10 text-center font-mono-tabular text-cyan-200 disabled:text-slate-500 cursor-pointer disabled:cursor-default"
              >
                {zoom % 1 === 0 ? `${zoom}x` : `${zoom.toFixed(1)}x`}
              </button>
            </div>

            {/* Seed from Detected Audio Sections */}
            <button
              type="button"
              disabled={!track.audioSections || track.audioSections.length === 0}
              onClick={handleImportDetectedSections}
              title="Seed editable markers from detected song sections (drops, breakdowns, buildups)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 hover:border-cyan-400/45 text-[11px] font-medium text-slate-200 hover:text-cyan-200 transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <Wand2 className="w-3 h-3 text-cyan-300" aria-hidden="true" />
              <span>Seed Detected</span>
            </button>

            <button
              type="button"
              disabled={sortedMarkers.length === 0}
              onClick={() => {
                onMarkersChange([]);
                setSelectedMarkerId(null);
              }}
              title="Remove all cue markers"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-rose-500/20 border border-slate-700/70 hover:border-rose-400/50 text-[11px] font-medium text-slate-300 hover:text-rose-200 transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Interactive Waveform Stage */}
        <div className="shrink-0 px-4 sm:px-5 pt-3 pb-2 bg-slate-950/50 border-b border-slate-800/80">
          {isDisabled ? (
            <div className="h-44 rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 flex flex-col items-center justify-center gap-2 text-center px-4">
              <Flag className="w-6 h-6 text-slate-500" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-300">No audio track loaded</p>
              <p className="text-xs text-slate-400">
                Load an audio file or play the demo track first to place cue markers on the waveform.
              </p>
            </div>
          ) : (
            <>
              <div
                ref={scrollViewportRef}
                onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
                onWheel={handleWaveformWheel}
                className="relative w-full overflow-x-auto rounded-xl border border-slate-700/70 bg-slate-950/90"
              >
                <div
                  ref={trackContentRef}
                  style={{ width: `${zoom * 100}%` }}
                  className="relative"
                >
                  {/* Top Time Scrub Ruler */}
                  <div
                    onPointerDown={handleRulerPointerDown}
                    onPointerMove={handleRulerPointerMove}
                    onPointerUp={handleRulerPointerUp}
                    onPointerCancel={handleRulerPointerUp}
                    title="Click or drag ruler to scrub playback"
                    className="relative h-6 border-b border-slate-800 bg-slate-900/90 cursor-ew-resize touch-none overflow-hidden"
                  >
                    {rulerTicks.map((tick, idx) => (
                      <div
                        key={`${idx}-${tick.pct}`}
                        className="pointer-events-none absolute top-0 bottom-0 flex flex-col justify-between"
                        style={{ left: `${tick.pct}%` }}
                      >
                        <span className="pl-1 text-[9px] font-mono-tabular text-slate-400 leading-tight whitespace-nowrap">
                          {tick.label}
                        </span>
                        <span className="w-px h-1.5 bg-slate-600/80" />
                      </div>
                    ))}
                  </div>

                  {/* Waveform Canvas Area */}
                  <div
                    onPointerDown={handleWaveformPointerDown}
                    onPointerMove={(e) => {
                      if (!draggingMarkerId) {
                        setHoverPercent(clientXToPercent(e.clientX));
                      }
                    }}
                    onPointerLeave={() => {
                      if (!draggingMarkerId && !isScrubbingRuler) setHoverPercent(null);
                    }}
                    onDoubleClick={handleWaveformDoubleClick}
                    className={`relative w-full touch-none ${
                      clickTool === 'mark' ? 'cursor-crosshair' : 'cursor-pointer'
                    }`}
                    style={{ height: `${canvasSize.height}px` }}
                  >
                    <canvas
                      ref={canvasRef}
                      style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
                      className="sticky left-0 block pointer-events-none"
                      aria-hidden="true"
                    />

                    {/* Hover Guide */}
                    {hoverPercent !== null && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-300/45 z-10"
                        style={{ left: `${hoverPercent}%` }}
                      >
                        <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-[10px] font-mono-tabular text-amber-200 whitespace-nowrap">
                          {formatTimeDetailed((hoverPercent / 100) * track.duration)}
                        </span>
                      </div>
                    )}

                    {/* User Cue Markers */}
                    {sortedMarkers.map((marker, idx) => {
                      const meta = getKindMeta(marker.kind);
                      const isSelected = marker.id === selectedMarkerId;
                      const markerTime = (marker.percent / 100) * track.duration;
                      return (
                        <div
                          key={marker.id}
                          style={{ left: `${marker.percent}%` }}
                          className={`absolute top-0 bottom-0 z-20 -translate-x-1/2 flex flex-col items-center ${
                            draggingMarkerId === marker.id ? 'z-30' : ''
                          }`}
                        >
                          {/* Draggable Top Flag Handle */}
                          <div
                            role="button"
                            tabIndex={0}
                            onPointerDown={handleMarkerFlagPointerDown(marker.id)}
                            onPointerMove={handleMarkerFlagPointerMove(marker.id)}
                            onPointerUp={handleMarkerFlagPointerUp(marker.id)}
                            onPointerCancel={handleMarkerFlagPointerUp(marker.id)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMarkerId(marker.id);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              deleteMarker(marker.id);
                            }}
                            title={`#${idx + 1} ${marker.label || meta.label} · ${formatTimeDetailed(markerTime)} (Drag to move · Right-click to delete)`}
                            className={`mt-0.5 inline-flex items-center gap-1 px-2 py-1 sm:px-1.5 sm:py-0.5 rounded-md border text-[10px] font-mono-tabular font-bold leading-none whitespace-nowrap touch-none cursor-ew-resize transition shadow-md ${
                              isSelected
                                ? 'bg-amber-400 text-slate-950 border-white ring-2 ring-amber-300/60'
                                : `${meta.badgeClass} bg-slate-950/95 hover:brightness-125`
                            }`}
                          >
                            <span>
                              {idx + 1}
                              {marker.label ? ` · ${marker.label.slice(0, 10)}` : ''}
                            </span>
                          </div>

                          {/* Vertical Cue Line */}
                          <div
                            className="w-0.5 flex-1 pointer-events-none"
                            style={{
                              backgroundColor: isSelected ? '#fde047' : meta.lineColor,
                              boxShadow: isSelected
                                ? '0 0 8px rgba(253, 224, 71, 0.85)'
                                : `0 0 6px ${meta.lineColor}80`,
                            }}
                          />
                        </div>
                      );
                    })}

                    {/* Live Playhead */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] z-30"
                      style={{ left: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Overview Minimap Bar */}
              <div
                ref={minimapRef}
                onClick={handleMinimapClick}
                className="relative mt-2 w-full h-4 rounded-md bg-slate-900/90 border border-slate-800 overflow-hidden cursor-pointer"
              >
                {sortedMarkers.map((marker) => (
                  <div
                    key={`mm-cue-${marker.id}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5"
                    style={{
                      left: `${marker.percent}%`,
                      backgroundColor: getKindMeta(marker.kind).lineColor,
                    }}
                  />
                ))}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/80 z-10"
                  style={{ left: `${progressPercent}%` }}
                />
                <div
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={handleMinimapPointerDown}
                  onPointerMove={handleMinimapPointerMove}
                  onPointerUp={handleMinimapPointerUp}
                  onPointerCancel={handleMinimapPointerUp}
                  className={`absolute top-0 bottom-0 rounded border z-20 touch-none ${
                    zoom > 1
                      ? 'bg-cyan-400/20 border-cyan-400/70 cursor-grab active:cursor-grabbing'
                      : 'bg-slate-700/20 border-slate-600/50 cursor-default'
                  }`}
                  style={{
                    left: `${visibleStartRatio * 100}%`,
                    width: `${visibleSpanRatio * 100}%`,
                    minWidth: '16px',
                  }}
                />
              </div>
            </>
          )}
        </div>

        {/* Marker List / Inspector */}
        <div className="flex-1 min-h-[160px] md:overflow-y-auto px-4 sm:px-5 py-3 bg-slate-950/35">
          {sortedMarkers.length === 0 ? (
            <div className="h-full min-h-[130px] flex flex-col items-center justify-center text-center gap-1.5 text-slate-400">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <Crosshair className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>No audio cue markers yet</span>
              </div>
              <p className="text-[11px] max-w-lg text-slate-400">
                Click anywhere on the waveform to place cue points, or press{' '}
                <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-mono-tabular">
                  Space
                </kbd>{' '}
                to play and tap{' '}
                <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-200 font-mono-tabular">
                  M
                </kbd>{' '}
                on drops, breakdowns, and phrase changes.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-1">
            <div className="flex flex-col gap-1.5 min-w-[540px]">
              <div className="grid grid-cols-[2.2rem_5.4rem_3.8rem_1fr_8.5rem_5.2rem_2rem] items-center gap-2 px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>#</span>
                <span>Time</span>
                <span>Pos</span>
                <span>Label (Optional)</span>
                <span>Section Style</span>
                <span className="text-center">Nudge</span>
                <span />
              </div>

              {sortedMarkers.map((marker, idx) => {
                const isSelected = marker.id === selectedMarkerId;
                const timeSec = (marker.percent / 100) * track.duration;
                const kindMeta = getKindMeta(marker.kind);
                const nudgePct = track.duration > 0 ? (0.1 / track.duration) * 100 : 0.2;

                return (
                  <div
                    key={marker.id}
                    onClick={() => setSelectedMarkerId(marker.id)}
                    className={`grid grid-cols-[2.2rem_5.4rem_3.8rem_1fr_8.5rem_5.2rem_2rem] items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${
                      isSelected
                        ? 'bg-amber-500/12 border-amber-400/50'
                        : 'bg-slate-900/65 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-mono-tabular font-bold text-slate-200">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${kindMeta.dotClass}`} />
                      <span>{idx + 1}</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedMarkerId(marker.id);
                        onSeek(marker.percent);
                      }}
                      title="Jump playhead to this marker"
                      className="text-left font-mono-tabular text-cyan-300 hover:text-cyan-100 hover:underline cursor-pointer"
                    >
                      {formatTimeDetailed(timeSec)}
                    </button>

                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {marker.percent.toFixed(1)}%
                    </span>

                    <input
                      type="text"
                      value={marker.label ?? ''}
                      placeholder={`Cue ${idx + 1}`}
                      maxLength={32}
                      onChange={(e) =>
                        updateMarker(marker.id, {
                          label: e.target.value.trimStart() ? e.target.value : undefined,
                        })
                      }
                      className="w-full min-w-0 bg-slate-950/80 border border-slate-700/70 focus:border-amber-400/60 rounded-lg px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />

                    <select
                      aria-label={`Section style for marker ${idx + 1}`}
                      value={marker.kind ?? 'auto'}
                      onChange={(e) =>
                        updateMarker(marker.id, {
                          kind: e.target.value as AudioCueMarkerKind,
                        })
                      }
                      className="w-full bg-slate-950/90 border border-slate-700/70 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-100 focus:outline-none focus:border-cyan-400/60 cursor-pointer"
                    >
                      {MARKER_KIND_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id} className="bg-slate-950 text-slate-100">
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateMarker(marker.id, {
                            percent: round2(clamp(marker.percent - nudgePct, 0, 100)),
                          });
                        }}
                        title="Nudge earlier by 0.1s"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono-tabular text-slate-200 cursor-pointer"
                      >
                        -0.1s
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateMarker(marker.id, {
                            percent: round2(clamp(marker.percent + nudgePct, 0, 100)),
                          });
                        }}
                        title="Nudge later by 0.1s"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono-tabular text-slate-200 cursor-pointer"
                      >
                        +0.1s
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteMarker(marker.id);
                      }}
                      aria-label={`Delete marker ${idx + 1}`}
                      className="p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition cursor-pointer justify-self-end"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
            </div>
          )}
        </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-slate-700/60 bg-slate-950/70 text-xs">
          <div className="text-slate-400">
            {sortedMarkers.length > 0 ? (
              <span>
                <strong className="text-amber-200">{sortedMarkers.length}</strong> cue{' '}
                {sortedMarkers.length === 1 ? 'marker' : 'markers'} →{' '}
                <strong className="text-cyan-200">{sectionCount}</strong> aligned effect{' '}
                {sectionCount === 1 ? 'section' : 'sections'} when clicking{' '}
                <strong className="text-white">Auto</strong>.
              </span>
            ) : (
              <span>
                No custom markers set — <strong className="text-slate-200">Auto</strong> will use
                automatic audio structure detection.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              Done
            </button>
            <button
              type="button"
              disabled={isDisabled}
              onClick={onAutoAlign}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Auto-Align Timeline</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
