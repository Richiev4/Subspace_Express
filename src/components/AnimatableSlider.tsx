import {
  Activity,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  evaluateParamKeyframes,
  PARAM_KEYFRAME_EASING_OPTIONS,
  SLIDER_ANIMATION_PATTERN_OPTIONS,
  type ParamKeyframe,
  type ParamKeyframeEasing,
  type SliderAnimationConfig,
  type SliderAnimationPattern,
  type TimelineEffectClip,
} from '../types/visualizer';

export interface ClipKeyframeContextValue {
  currentTime: number;
  trackDuration: number;
  onSeek?: (percent: number) => void;
  onSelectParamKeyframeTime?: (clipPct: number | null) => void;
}

export const ClipKeyframeContext = createContext<ClipKeyframeContextValue>({
  currentTime: 0,
  trackDuration: 0,
});

export interface AnimatableSliderProps {
  label: string;
  ariaLabel?: string;
  paramKey: string;
  clip: TimelineEffectClip;
  onUpdateClip: (clipId: string, patch: Partial<TimelineEffectClip>) => void;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue?: number;
  isInteger?: boolean;
  onValueChange?: (nextValue: number) => void;
  onReset?: () => void;
  formatValue: (val: number) => string;
  displayValue?: string;
  variant?: 'pill' | 'stacked';
  sliderWidthClass?: string;
  valueWidthClass?: string;
  accentClass?: string;
  focusRingClass?: string;
  rangeAccentClass?: string;
  labelClass?: string;
  borderClass?: string;
  prefixSlot?: ReactNode;
  suffixSlot?: ReactNode;
}

const MIN_KF_ZOOM = 1;
const MAX_KF_ZOOM = 8;

function makeKfId(): string {
  return `pkf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function snapToStep(
  raw: number,
  min: number,
  max: number,
  step: number,
  isInteger?: boolean,
): number {
  const clamped = Math.max(min, Math.min(max, raw));
  const snapped = min + Math.round((clamped - min) / step) * step;
  const bounded = Math.max(min, Math.min(max, snapped));
  if (isInteger) return Math.round(bounded);
  const decimals = (step.toString().split('.')[1] || '').length;
  return Number(bounded.toFixed(Math.min(4, decimals + 1)));
}

function computeDefaultTarget(
  current: number,
  min: number,
  max: number,
  step: number,
  isInteger?: boolean,
): number {
  const span = max - min;
  const mid = min + span * 0.5;
  const targetRaw = current <= mid ? min + span * 0.85 : min + span * 0.15;
  let target = snapToStep(targetRaw, min, max, step, isInteger);
  if (Math.abs(target - current) < step * 0.5) {
    target = current <= mid ? max : min;
  }
  return target;
}

export function AnimatableSlider({
  label,
  ariaLabel,
  paramKey,
  clip,
  onUpdateClip,
  min,
  max,
  step,
  value,
  defaultValue,
  isInteger,
  onValueChange,
  onReset,
  formatValue,
  displayValue,
  variant = 'pill',
  sliderWidthClass = 'w-20',
  valueWidthClass = 'min-w-8',
  accentClass = 'text-cyan-300',
  focusRingClass = 'focus-visible:outline-2 focus-visible:outline-cyan-300',
  rangeAccentClass = 'accent-cyan-500',
  labelClass = 'text-slate-400 font-sans',
  borderClass = 'border-slate-700/60',
  prefixSlot,
  suffixSlot,
}: AnimatableSliderProps) {
  const kfCtx = useContext(ClipKeyframeContext);
  const existingAnim = clip.paramAnimations?.[paramKey];
  const isAnimated = Boolean(existingAnim?.enabled);
  const pattern: SliderAnimationPattern = existingAnim?.pattern ?? 'ramp';
  const isKeyframeMode = isAnimated && pattern === 'keyframes';

  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [draggingKfId, setDraggingKfId] = useState<string | null>(null);
  const [kfZoom, setKfZoom] = useState(1);
  const kfScrollRef = useRef<HTMLDivElement | null>(null);
  const kfBarRef = useRef<HTMLDivElement | null>(null);

  const rawKfs = useMemo(
    () => (existingAnim?.keyframes ? existingAnim.keyframes : []),
    [existingAnim?.keyframes],
  );
  const sortedKfs = useMemo(
    () => [...rawKfs].sort((a, b) => a.time - b.time),
    [rawKfs],
  );
  const activeKf =
    sortedKfs.length > 0
      ? sortedKfs.find((k) => k.id === selectedKfId) ?? sortedKfs[0]
      : null;
  const activeKfIndex = activeKf ? sortedKfs.findIndex((k) => k.id === activeKf.id) : -1;

  useEffect(() => {
    setSelectedKfId(null);
    setDraggingKfId(null);
    setKfZoom(1);
  }, [clip.id, paramKey]);

  const clipSpan = Math.max(0.001, clip.end - clip.start);
  const playheadGlobalPct =
    kfCtx.trackDuration > 0 ? (kfCtx.currentTime / kfCtx.trackDuration) * 100 : 0;
  const playheadClipPct = Math.max(
    0,
    Math.min(100, ((playheadGlobalPct - clip.start) / clipSpan) * 100),
  );
  const isPlayheadInClip =
    kfCtx.trackDuration > 0 &&
    playheadGlobalPct >= clip.start &&
    playheadGlobalPct <= clip.end;

  const updateAnimation = (nextCfg: SliderAnimationConfig) => {
    onUpdateClip(clip.id, {
      paramAnimations: {
        ...(clip.paramAnimations ?? {}),
        [paramKey]: nextCfg,
      },
    });
  };

  const buildSeedKeyframes = (fromVal: number, toVal: number): ParamKeyframe[] => {
    const startVal = snapToStep(fromVal, min, max, step, isInteger);
    const endVal = snapToStep(toVal, min, max, step, isInteger);
    if (isPlayheadInClip && playheadClipPct > 3 && playheadClipPct < 97) {
      return [
        { id: makeKfId(), time: 0, value: startVal, easing: 'smooth' },
        {
          id: makeKfId(),
          time: Math.round(playheadClipPct * 10) / 10,
          value: endVal,
          easing: 'smooth',
        },
      ];
    }
    return [
      { id: makeKfId(), time: 0, value: startVal, easing: 'smooth' },
      { id: makeKfId(), time: 100, value: endVal, easing: 'smooth' },
    ];
  };

  const handleToggleAnimate = () => {
    if (isAnimated && existingAnim) {
      updateAnimation({ ...existingAnim, enabled: false });
      kfCtx.onSelectParamKeyframeTime?.(null);
      return;
    }
    const baseCfg: SliderAnimationConfig = existingAnim
      ? { ...existingAnim, enabled: true, isInteger: isInteger ?? existingAnim.isInteger }
      : {
          enabled: true,
          from: snapToStep(value, min, max, step, isInteger),
          to: computeDefaultTarget(value, min, max, step, isInteger),
          pattern: 'ramp',
          cycles: 1,
          isInteger,
        };
    updateAnimation(baseCfg);
  };

  const handleEnableKeyframes = () => {
    const existingKfs = existingAnim?.keyframes;
    if (existingAnim && existingKfs && existingKfs.length > 0) {
      updateAnimation({
        ...existingAnim,
        enabled: true,
        pattern: 'keyframes',
        isInteger: isInteger ?? existingAnim.isInteger,
      });
      const first = [...existingKfs].sort((a, b) => a.time - b.time)[0];
      if (first) {
        setSelectedKfId(first.id);
        kfCtx.onSelectParamKeyframeTime?.(first.time);
      }
      return;
    }
    const startVal = snapToStep(existingAnim?.from ?? value, min, max, step, isInteger);
    const endVal = snapToStep(
      existingAnim?.to ?? computeDefaultTarget(startVal, min, max, step, isInteger),
      min,
      max,
      step,
      isInteger,
    );
    const seeded = buildSeedKeyframes(startVal, endVal);
    const nextCfg: SliderAnimationConfig = {
      enabled: true,
      from: startVal,
      to: endVal,
      pattern: 'keyframes',
      cycles: existingAnim?.cycles ?? 1,
      isInteger: isInteger ?? existingAnim?.isInteger,
      keyframes: seeded,
    };
    updateAnimation(nextCfg);
    const focusKf = seeded[seeded.length - 1] ?? seeded[0];
    if (focusKf) {
      setSelectedKfId(focusKf.id);
      kfCtx.onSelectParamKeyframeTime?.(focusKf.time);
    }
  };

  const handleSelectPattern = (nextPattern: SliderAnimationPattern) => {
    if (!existingAnim) return;
    if (nextPattern === 'keyframes') {
      handleEnableKeyframes();
      return;
    }
    updateAnimation({ ...existingAnim, pattern: nextPattern });
    kfCtx.onSelectParamKeyframeTime?.(null);
  };

  const handleStaticChange = (rawStr: string) => {
    const parsed = isInteger ? parseInt(rawStr, 10) : parseFloat(rawStr);
    if (!Number.isFinite(parsed)) return;
    if (onValueChange) {
      onValueChange(parsed);
    } else {
      onUpdateClip(clip.id, { [paramKey]: parsed } as Partial<TimelineEffectClip>);
    }
  };

  // Double-clicking a slider thumb restores its default override state
  const handleResetStatic = (e: MouseEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (onReset) {
      onReset();
      return;
    }
    if (defaultValue !== undefined && onValueChange) {
      onValueChange(defaultValue);
      return;
    }
    onUpdateClip(clip.id, { [paramKey]: undefined } as Partial<TimelineEffectClip>);
  };

  const handleResetFrom = (e: MouseEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (!existingAnim) return;
    const base = snapToStep(defaultValue ?? value, min, max, step, isInteger);
    updateAnimation({ ...existingAnim, from: base });
  };

  const handleResetTo = (e: MouseEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (!existingAnim) return;
    const fromBase = Math.max(min, Math.min(max, existingAnim.from));
    const target = computeDefaultTarget(fromBase, min, max, step, isInteger);
    updateAnimation({ ...existingAnim, to: target });
  };

  const handleResetCycles = (e: MouseEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (!existingAnim) return;
    updateAnimation({ ...existingAnim, cycles: 1 });
  };

  // Keyframe editing helpers
  const selectKeyframe = (kf: ParamKeyframe, shouldSeek = false) => {
    setSelectedKfId(kf.id);
    kfCtx.onSelectParamKeyframeTime?.(kf.time);
    if (shouldSeek && kfCtx.onSeek) {
      kfCtx.onSeek(clip.start + (kf.time / 100) * clipSpan);
    }
  };

  const handleAddKeyframe = (explicitClipPct?: number) => {
    if (!existingAnim) return;
    const targetPct =
      explicitClipPct !== undefined
        ? Math.round(Math.max(0, Math.min(100, explicitClipPct)) * 10) / 10
        : isPlayheadInClip
          ? Math.round(playheadClipPct * 10) / 10
          : sortedKfs.length === 0
            ? 0
            : sortedKfs[sortedKfs.length - 1].time < 95
              ? Math.min(100, Math.round((sortedKfs[sortedKfs.length - 1].time + 25) * 10) / 10)
              : Math.round(((sortedKfs[0].time + sortedKfs[sortedKfs.length - 1].time) / 2) * 10) /
                10;

    const existingAtPos = rawKfs.find((k) => Math.abs(k.time - targetPct) < 0.8);
    if (existingAtPos) {
      selectKeyframe(existingAtPos, true);
      return;
    }

    const sampledVal =
      sortedKfs.length > 0
        ? snapToStep(
            evaluateParamKeyframes(sortedKfs, targetPct / 100, value, isInteger),
            min,
            max,
            step,
            isInteger,
          )
        : snapToStep(value, min, max, step, isInteger);

    const newKf: ParamKeyframe = {
      id: makeKfId(),
      time: targetPct,
      value: sampledVal,
      easing: activeKf?.easing ?? 'smooth',
    };
    updateAnimation({
      ...existingAnim,
      enabled: true,
      pattern: 'keyframes',
      keyframes: [...rawKfs, newKf],
    });
    setSelectedKfId(newKf.id);
    kfCtx.onSelectParamKeyframeTime?.(newKf.time);
  };

  const handleUpdateActiveKeyframe = (patch: Partial<ParamKeyframe>) => {
    if (!existingAnim || !activeKf) return;
    const nextKfs = rawKfs.map((k) => (k.id === activeKf.id ? { ...k, ...patch } : k));
    updateAnimation({ ...existingAnim, keyframes: nextKfs });
    if (patch.time !== undefined) {
      kfCtx.onSelectParamKeyframeTime?.(patch.time);
    }
  };

  const handleDeleteKeyframe = (kfId: string) => {
    if (!existingAnim) return;
    const next = rawKfs.filter((k) => k.id !== kfId);
    if (next.length === 0) {
      updateAnimation({ ...existingAnim, enabled: false, keyframes: undefined });
      setSelectedKfId(null);
      kfCtx.onSelectParamKeyframeTime?.(null);
      return;
    }
    updateAnimation({ ...existingAnim, keyframes: next });
    if (selectedKfId === kfId) {
      const nextSorted = [...next].sort((a, b) => a.time - b.time);
      setSelectedKfId(nextSorted[0]?.id ?? null);
      kfCtx.onSelectParamKeyframeTime?.(nextSorted[0]?.time ?? null);
    }
  };

  const handleKfPointerDown =
    (kf: ParamKeyframe) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      selectKeyframe(kf, true);
      setDraggingKfId(kf.id);
      e.currentTarget.setPointerCapture(e.pointerId);
    };

  const handleKfPointerMove =
    (kfId: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (draggingKfId !== kfId || !kfBarRef.current || !existingAnim) return;
      const rect = kfBarRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const rounded = Math.round(pct * 10) / 10;
      const nextKfs = rawKfs.map((k) => (k.id === kfId ? { ...k, time: rounded } : k));
      updateAnimation({ ...existingAnim, keyframes: nextKfs });
      kfCtx.onSelectParamKeyframeTime?.(rounded);
      if (kfCtx.onSeek) {
        kfCtx.onSeek(clip.start + (rounded / 100) * clipSpan);
      }
    };

  const handleKfPointerUp =
    (kfId: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (draggingKfId === kfId) {
        setDraggingKfId(null);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }
    };

  const formatKfTimeLabel = (clipPct: number) => {
    if (kfCtx.trackDuration > 0) {
      const globalPct = clip.start + (clipPct / 100) * clipSpan;
      const sec = (globalPct / 100) * kfCtx.trackDuration;
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${Math.round(clipPct)}% (${m}:${s < 10 ? '0' : ''}${s})`;
    }
    return `${Math.round(clipPct)}%`;
  };

  // Precompute SVG polyline points for the keyframe curve preview inside the strip
  const curvePolylinePoints = useMemo(() => {
    if (!isKeyframeMode || sortedKfs.length === 0) return '';
    const span = Math.max(0.0001, max - min);
    const samples = 48;
    const pts: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const x = (i / samples) * 100;
      const yVal = evaluateParamKeyframes(sortedKfs, i / samples, value, isInteger);
      const norm = Math.max(0, Math.min(1, (yVal - min) / span));
      const y = 90 - norm * 80;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [isKeyframeMode, sortedKfs, min, max, value, isInteger]);

  const resolvedLabel = ariaLabel ?? label;
  const staticReadout = displayValue ?? formatValue(value);

  const renderKeyframeEditor = (compact: boolean) => {
    const activeVal = activeKf ? Math.max(min, Math.min(max, activeKf.value)) : value;
    const activeEasing: ParamKeyframeEasing = activeKf?.easing ?? 'smooth';

    return (
      <div
        className={
          compact
            ? 'space-y-2 rounded-lg bg-slate-950/75 border border-cyan-500/35 p-2.5'
            : 'flex flex-col gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/85 px-3 py-2.5 rounded-lg border border-cyan-500/40 min-w-[290px] sm:min-w-[340px] max-w-full'
        }
      >
        {/* Top bar: label, navigation, add/delete, toggle */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Diamond className="w-3 h-3 text-cyan-300 shrink-0" aria-hidden="true" />
            <span
              className={
                compact
                  ? 'text-[11px] font-semibold uppercase tracking-wider text-slate-200 truncate'
                  : `${labelClass} whitespace-nowrap`
              }
            >
              {label}
            </span>
            {prefixSlot}
            {activeKf && (
              <span className={`text-[10px] font-mono ${accentClass} whitespace-nowrap`}>
                {formatValue(activeVal)} @ {Math.round(activeKf.time)}%
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {sortedKfs.length > 0 && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={activeKfIndex <= 0}
                  onClick={() => {
                    const prev = sortedKfs[activeKfIndex - 1];
                    if (prev) selectKeyframe(prev, true);
                  }}
                  title="Previous keyframe"
                  aria-label={`Previous ${resolvedLabel} keyframe`}
                  className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                </button>
                <span className="px-1 text-[10px] font-mono text-cyan-200 whitespace-nowrap">
                  {activeKfIndex + 1}/{sortedKfs.length}
                </span>
                <button
                  type="button"
                  disabled={activeKfIndex < 0 || activeKfIndex >= sortedKfs.length - 1}
                  onClick={() => {
                    const next = sortedKfs[activeKfIndex + 1];
                    if (next) selectKeyframe(next, true);
                  }}
                  title="Next keyframe"
                  aria-label={`Next ${resolvedLabel} keyframe`}
                  className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleAddKeyframe()}
              title={
                isPlayheadInClip
                  ? `Add keyframe at playhead (${Math.round(playheadClipPct)}%)`
                  : 'Add keyframe'
              }
              aria-label={`Add ${resolvedLabel} keyframe`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-cyan-400/50 bg-cyan-500/20 hover:bg-cyan-500/30 text-[10px] font-sans font-medium text-cyan-100 transition cursor-pointer"
            >
              <Plus className="w-2.5 h-2.5" aria-hidden="true" />
              <span>KF</span>
            </button>

            {activeKf && (
              <button
                type="button"
                onClick={() => handleDeleteKeyframe(activeKf.id)}
                title="Delete selected keyframe"
                aria-label={`Delete selected ${resolvedLabel} keyframe`}
                className="p-0.5 rounded border border-slate-700/70 bg-slate-900/80 text-slate-400 hover:text-rose-200 hover:border-rose-400/50 transition cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleAnimate}
              aria-pressed={true}
              aria-label={`Disable keyframe animation for ${resolvedLabel}`}
              title={`Keyframing ${label} over time (click to switch back to static slider)`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-cyan-400/60 bg-cyan-500/25 text-[10px] font-sans font-semibold text-cyan-100 hover:bg-cyan-500/35 transition cursor-pointer"
            >
              <Diamond className="w-2.5 h-2.5" aria-hidden="true" />
              <span>KFs</span>
            </button>
          </div>
        </div>

        {/* Zoomable Mini Keyframe Strip with Curve Preview */}
        <div className="flex items-center gap-1.5">
          <div
            ref={kfScrollRef}
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey) return;
              e.preventDefault();
              setKfZoom((z) => {
                const factor = e.deltaY < 0 ? 1.35 : 1 / 1.35;
                return Math.max(MIN_KF_ZOOM, Math.min(MAX_KF_ZOOM, Math.round(z * factor * 100) / 100));
              });
            }}
            className="flex-1 min-w-0 overflow-x-auto pb-0.5"
          >
            <div
              ref={kfBarRef}
              onClick={(e) => {
                if (!kfBarRef.current) return;
                const rect = kfBarRef.current.getBoundingClientRect();
                if (rect.width <= 0) return;
                const localPct = Math.max(
                  0,
                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                );
                kfCtx.onSelectParamKeyframeTime?.(localPct);
                kfCtx.onSeek?.(clip.start + (localPct / 100) * clipSpan);
              }}
              onDoubleClick={(e) => {
                if (!kfBarRef.current) return;
                const rect = kfBarRef.current.getBoundingClientRect();
                if (rect.width <= 0) return;
                const localPct = Math.max(
                  0,
                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                );
                handleAddKeyframe(localPct);
              }}
              title="Click to scrub · Double-click to add keyframe · Drag diamonds to retime · Ctrl/Cmd+scroll to zoom"
              style={{ width: `${Math.round(kfZoom * 100)}%` }}
              className="relative h-7 rounded-md bg-slate-950/90 border border-slate-700/75 cursor-crosshair select-none overflow-hidden"
            >
              {/* Value Curve SVG */}
              {curvePolylinePoints && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 w-full h-full"
                  aria-hidden="true"
                >
                  <polyline
                    fill="none"
                    stroke="rgba(34, 211, 238, 0.55)"
                    strokeWidth="2.2"
                    vectorEffect="non-scaling-stroke"
                    points={curvePolylinePoints}
                  />
                </svg>
              )}

              {/* Playhead indicator */}
              {isPlayheadInClip && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-cyan-300/90 z-10"
                  style={{ left: `${playheadClipPct}%` }}
                />
              )}

              {/* Keyframe diamonds */}
              {sortedKfs.map((kf) => {
                const isSelected = activeKf?.id === kf.id;
                const span = Math.max(0.0001, max - min);
                const normVal = Math.max(0, Math.min(1, (kf.value - min) / span));
                const topPct = 90 - normVal * 80;
                return (
                  <button
                    key={kf.id}
                    type="button"
                    onPointerDown={handleKfPointerDown(kf)}
                    onPointerMove={handleKfPointerMove(kf.id)}
                    onPointerUp={handleKfPointerUp(kf.id)}
                    onPointerCancel={handleKfPointerUp(kf.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectKeyframe(kf, true);
                    }}
                    title={`${formatValue(kf.value)} at ${formatKfTimeLabel(kf.time)} (drag to move)`}
                    aria-label={`Select ${resolvedLabel} keyframe at ${Math.round(kf.time)}%`}
                    style={{
                      left: `${Math.max(2, Math.min(98, kf.time))}%`,
                      top: `${topPct}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition cursor-ew-resize touch-none z-20 ${
                      isSelected
                        ? 'bg-cyan-300 border-white scale-125 shadow-[0_0_8px_rgba(34,211,238,0.85)]'
                        : 'bg-fuchsia-400/90 border-slate-950 hover:scale-115'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Strip zoom controls */}
          <div
            role="group"
            aria-label={`${resolvedLabel} keyframe bar zoom`}
            className="flex items-center gap-0.5 bg-slate-950/75 p-0.5 rounded-md border border-slate-800 shrink-0"
          >
            <button
              type="button"
              disabled={kfZoom <= MIN_KF_ZOOM}
              onClick={() => setKfZoom((z) => Math.max(MIN_KF_ZOOM, Math.round((z / 1.5) * 100) / 100))}
              title="Zoom out keyframe strip"
              aria-label="Zoom out keyframe strip"
              className="p-0.5 rounded text-slate-400 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setKfZoom(1)}
              title="Reset keyframe strip zoom to 1x"
              className="px-1 text-[9px] font-mono text-slate-300 hover:text-cyan-200 cursor-pointer"
            >
              {kfZoom % 1 === 0 ? `${kfZoom}x` : `${kfZoom.toFixed(1)}x`}
            </button>
            <button
              type="button"
              disabled={kfZoom >= MAX_KF_ZOOM}
              onClick={() => setKfZoom((z) => Math.min(MAX_KF_ZOOM, Math.round(z * 1.5 * 100) / 100))}
              title="Zoom in keyframe strip (up to 8x)"
              aria-label="Zoom in keyframe strip"
              className="p-0.5 rounded text-slate-400 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Selected Keyframe Pos, Value & Easing */}
        {activeKf && (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-sans text-slate-400">KF Pos</span>
                <span className="font-mono text-cyan-200">
                  {formatKfTimeLabel(activeKf.time)}
                </span>
              </div>
              <input
                type="range"
                aria-label={`${resolvedLabel} selected keyframe position`}
                min={0}
                max={100}
                step={0.5}
                value={activeKf.time}
                onChange={(e) => {
                  const nextTime = parseFloat(e.target.value);
                  if (!Number.isFinite(nextTime)) return;
                  handleUpdateActiveKeyframe({ time: nextTime });
                  kfCtx.onSeek?.(clip.start + (nextTime / 100) * clipSpan);
                }}
                className={`w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-sans text-slate-400">KF Value</span>
                <span className="font-mono text-fuchsia-300">{formatValue(activeVal)}</span>
              </div>
              <input
                type="range"
                aria-label={`${resolvedLabel} selected keyframe value`}
                title="Double-click to reset keyframe value"
                min={min}
                max={max}
                step={step}
                value={activeVal}
                onChange={(e) => {
                  const next = isInteger
                    ? parseInt(e.target.value, 10)
                    : parseFloat(e.target.value);
                  if (Number.isFinite(next)) {
                    handleUpdateActiveKeyframe({ value: next });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  const resetVal = snapToStep(defaultValue ?? value, min, max, step, isInteger);
                  handleUpdateActiveKeyframe({ value: resetVal });
                }}
                className={`w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
              />
            </label>
          </div>
        )}

        {/* Easing + Pattern switcher */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-800/80">
          <div
            role="group"
            aria-label={`${resolvedLabel} animation pattern`}
            className="inline-flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-md border border-slate-800"
          >
            {SLIDER_ANIMATION_PATTERN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={pattern === opt.id}
                onClick={() => handleSelectPattern(opt.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium transition cursor-pointer ${
                  pattern === opt.id
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {activeKf && (
            <div
              role="group"
              aria-label={`${resolvedLabel} keyframe easing`}
              className="inline-flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-md border border-slate-800"
            >
              {PARAM_KEYFRAME_EASING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.title}
                  aria-pressed={activeEasing === opt.id}
                  onClick={() => handleUpdateActiveKeyframe({ easing: opt.id })}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium transition cursor-pointer ${
                    activeEasing === opt.id
                      ? 'bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-400/45'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (variant === 'stacked') {
    if (!isAnimated || !existingAnim) {
      return (
        <div className="group space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-slate-300">
              {label}
            </label>
            <div className="flex items-center gap-1">
              {suffixSlot}
              <span className={`text-[11px] font-mono ${accentClass}`}>{staticReadout}</span>
              <button
                type="button"
                onClick={handleEnableKeyframes}
                aria-pressed={false}
                aria-label={`Keyframe ${resolvedLabel} over time`}
                title={`Keyframe ${label} with timeline diamonds`}
                className="p-0.5 rounded text-slate-500 opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:text-fuchsia-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
              >
                <Diamond className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleToggleAnimate}
                aria-pressed={false}
                aria-label={`Animate ${resolvedLabel} over time`}
                title={`Animate ${label} over time (Ramp / Wave / Keyframes)`}
                className="p-0.5 rounded text-slate-500 opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:text-cyan-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
              >
                <Activity className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>
          <input
            type="range"
            aria-label={resolvedLabel}
            title="Double-click to reset to default"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => handleStaticChange(e.target.value)}
            onDoubleClick={handleResetStatic}
            className={`w-full h-1.5 bg-slate-800/90 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
          />
        </div>
      );
    }

    if (isKeyframeMode) {
      return renderKeyframeEditor(true);
    }

    const fromVal = Math.max(min, Math.min(max, existingAnim.from));
    const toVal = Math.max(min, Math.min(max, existingAnim.to));
    const cycles = Math.max(0.25, existingAnim.cycles ?? 1);

    return (
      <div className="space-y-1.5 rounded-lg bg-slate-950/70 border border-cyan-500/35 p-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-medium text-slate-200 truncate">
            {label}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <span className={`text-[10px] font-mono ${accentClass} whitespace-nowrap`}>
              {formatValue(fromVal)}→{formatValue(toVal)}
            </span>
            <button
              type="button"
              onClick={() => updateAnimation({ ...existingAnim, from: toVal, to: fromVal })}
              title="Swap Start and End values"
              aria-label={`Swap ${resolvedLabel} start and end values`}
              className="p-0.5 rounded border border-slate-700/70 bg-slate-900/80 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/40 transition cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleToggleAnimate}
              aria-pressed={true}
              aria-label={`Disable time animation for ${resolvedLabel}`}
              title={`Animating ${label} over time (click to switch back to static slider)`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-cyan-400/60 bg-cyan-500/25 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/35 transition cursor-pointer"
            >
              <Activity className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Auto</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400">From</span>
              <span className="font-mono text-cyan-200">{formatValue(fromVal)}</span>
            </div>
            <input
              type="range"
              aria-label={`${resolvedLabel} start value`}
              title="Double-click to reset start value"
              min={min}
              max={max}
              step={step}
              value={fromVal}
              onChange={(e) => {
                const next = isInteger ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
                if (Number.isFinite(next)) {
                  updateAnimation({ ...existingAnim, from: next });
                }
              }}
              onDoubleClick={handleResetFrom}
              className={`w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400">To</span>
              <span className="font-mono text-fuchsia-300">{formatValue(toVal)}</span>
            </div>
            <input
              type="range"
              aria-label={`${resolvedLabel} end value`}
              title="Double-click to reset end value"
              min={min}
              max={max}
              step={step}
              value={toVal}
              onChange={(e) => {
                const next = isInteger ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
                if (Number.isFinite(next)) {
                  updateAnimation({ ...existingAnim, to: next });
                }
              }}
              onDoubleClick={handleResetTo}
              className={`w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-800/80">
          <div
            role="group"
            aria-label={`${resolvedLabel} animation pattern`}
            className="inline-flex items-center gap-0.5 bg-slate-900/90 p-0.5 rounded-md border border-slate-800"
          >
            {SLIDER_ANIMATION_PATTERN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={pattern === opt.id}
                onClick={() => handleSelectPattern(opt.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                  pattern === opt.id
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {pattern !== 'ramp' && (
            <label className="flex items-center gap-1">
              <span className="text-[10px] text-slate-400">Cycles</span>
              <input
                type="range"
                aria-label={`${resolvedLabel} animation cycles`}
                title="Double-click to reset cycles to 1x"
                min={0.5}
                max={8}
                step={0.5}
                value={cycles}
                onChange={(e) => {
                  const next = parseFloat(e.target.value);
                  if (Number.isFinite(next)) {
                    updateAnimation({ ...existingAnim, cycles: next });
                  }
                }}
                onDoubleClick={handleResetCycles}
                className="subspace-range w-14 focus-visible:outline-2 focus-visible:outline-cyan-300"
              />
              <span className="text-[10px] font-mono text-cyan-300 whitespace-nowrap">
                {cycles % 1 === 0 ? `${cycles}x` : `${cycles.toFixed(1)}x`}
              </span>
            </label>
          )}
        </div>
      </div>
    );
  }

  if (!isAnimated || !existingAnim) {
    return (
      <div
        className={`group flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/55 hover:bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-slate-800/90 hover:border-slate-700/80 transition-colors ${borderClass === 'border-slate-700/60' ? '' : borderClass}`}
      >
        <span className={`${labelClass} whitespace-nowrap`}>{label}</span>
        {prefixSlot}
        <input
          type="range"
          aria-label={resolvedLabel}
          title="Double-click to reset to default"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => handleStaticChange(e.target.value)}
          onDoubleClick={handleResetStatic}
          className={`subspace-range ${sliderWidthClass} ${focusRingClass}`}
        />
        <span className={`${valueWidthClass} text-right ${accentClass} whitespace-nowrap`}>
          {staticReadout}
        </span>
        {suffixSlot}
        <div className="flex items-center gap-0.5 shrink-0 pl-0.5 border-l border-slate-800/80">
          <button
            type="button"
            onClick={handleEnableKeyframes}
            aria-pressed={false}
            aria-label={`Keyframe ${resolvedLabel} over time`}
            title={`Keyframe ${label} with timeline diamonds`}
            className="p-1 rounded text-slate-500 opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:text-fuchsia-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
          >
            <Diamond className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleAnimate}
            aria-pressed={false}
            aria-label={`Animate ${resolvedLabel} over time`}
            title={`Animate ${label} over time (Ramp / Wave / Keyframes)`}
            className="p-1 rounded text-slate-500 opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:text-cyan-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  if (isKeyframeMode) {
    return renderKeyframeEditor(false);
  }

  const fromVal = Math.max(min, Math.min(max, existingAnim.from));
  const toVal = Math.max(min, Math.min(max, existingAnim.to));
  const cycles = Math.max(0.25, existingAnim.cycles ?? 1);

  return (
    <div className="flex flex-col gap-1.5 text-xs font-mono-tabular text-slate-200 bg-slate-900/90 px-3 py-2 rounded-lg border border-cyan-500/40">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`${labelClass} whitespace-nowrap`}>{label}</span>
          {prefixSlot}
          <span className={`text-[11px] ${accentClass} whitespace-nowrap`}>
            {formatValue(fromVal)} → {formatValue(toVal)}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => updateAnimation({ ...existingAnim, from: toVal, to: fromVal })}
            title="Swap Start and End values"
            aria-label={`Swap ${resolvedLabel} start and end values`}
            className="p-1 rounded-md border border-slate-700/60 bg-slate-950/70 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/40 transition cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleAnimate}
            aria-pressed={true}
            aria-label={`Disable time animation for ${resolvedLabel}`}
            title={`Animating ${label} over time (click to switch back to static slider)`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-cyan-400/60 bg-cyan-500/25 text-[10px] font-sans font-semibold text-cyan-100 hover:bg-cyan-500/35 transition cursor-pointer"
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
            <span>Auto</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span className="text-[10px] font-sans text-slate-400">From</span>
          <input
            type="range"
            aria-label={`${resolvedLabel} start value`}
            title="Double-click to reset start value"
            min={min}
            max={max}
            step={step}
            value={fromVal}
            onChange={(e) => {
              const next = isInteger ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
              if (Number.isFinite(next)) {
                updateAnimation({ ...existingAnim, from: next });
              }
            }}
            onDoubleClick={handleResetFrom}
            className={`subspace-range w-18 ${focusRingClass}`}
          />
          <span className="min-w-7 text-right text-[11px] text-cyan-200 whitespace-nowrap">
            {formatValue(fromVal)}
          </span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="text-[10px] font-sans text-slate-400">To</span>
          <input
            type="range"
            aria-label={`${resolvedLabel} end value`}
            title="Double-click to reset end value"
            min={min}
            max={max}
            step={step}
            value={toVal}
            onChange={(e) => {
              const next = isInteger ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
              if (Number.isFinite(next)) {
                updateAnimation({ ...existingAnim, to: next });
              }
            }}
            onDoubleClick={handleResetTo}
            className={`subspace-range w-18 ${focusRingClass}`}
          />
          <span className="min-w-7 text-right text-[11px] text-fuchsia-300 whitespace-nowrap">
            {formatValue(toVal)}
          </span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 border-t border-slate-800/80">
        <div
          role="group"
          aria-label={`${resolvedLabel} animation pattern`}
          className="inline-flex items-center gap-0.5 bg-slate-950/75 p-0.5 rounded-lg border border-slate-800"
        >
          {SLIDER_ANIMATION_PATTERN_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.title}
              aria-pressed={pattern === opt.id}
              onClick={() => handleSelectPattern(opt.id)}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-sans font-medium transition cursor-pointer ${
                pattern === opt.id
                  ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/45'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {pattern !== 'ramp' && (
          <label className="flex items-center gap-1.5 ml-auto">
            <span className="text-[10px] font-sans text-slate-400">Cycles</span>
            <input
              type="range"
              aria-label={`${resolvedLabel} animation cycles`}
              title="Double-click to reset cycles to 1x"
              min={0.5}
              max={8}
              step={0.5}
              value={cycles}
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                if (Number.isFinite(next)) {
                  updateAnimation({ ...existingAnim, cycles: next });
                }
              }}
              onDoubleClick={handleResetCycles}
              className="subspace-range w-14 focus-visible:outline-2 focus-visible:outline-cyan-300"
            />
            <span className="min-w-6 text-right text-[10px] text-cyan-300 whitespace-nowrap">
              {cycles % 1 === 0 ? `${cycles}x` : `${cycles.toFixed(1)}x`}
            </span>
          </label>
        )}
      </div>
    </div>
  );
}
