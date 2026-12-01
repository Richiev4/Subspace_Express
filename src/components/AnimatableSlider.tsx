import { Activity, ArrowLeftRight } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import {
  SLIDER_ANIMATION_PATTERN_OPTIONS,
  type SliderAnimationConfig,
  type SliderAnimationPattern,
  type TimelineEffectClip,
} from '../types/visualizer';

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
  const existingAnim = clip.paramAnimations?.[paramKey];
  const isAnimated = Boolean(existingAnim?.enabled);

  const updateAnimation = (nextCfg: SliderAnimationConfig) => {
    onUpdateClip(clip.id, {
      paramAnimations: {
        ...(clip.paramAnimations ?? {}),
        [paramKey]: nextCfg,
      },
    });
  };

  const handleToggleAnimate = () => {
    if (isAnimated && existingAnim) {
      updateAnimation({ ...existingAnim, enabled: false });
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

  const resolvedLabel = ariaLabel ?? label;
  const staticReadout = displayValue ?? formatValue(value);

  if (variant === 'stacked') {
    if (!isAnimated || !existingAnim) {
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              {label}
            </label>
            <div className="flex items-center gap-1.5">
              {suffixSlot}
              <span className={`text-[11px] font-mono ${accentClass}`}>{staticReadout}</span>
              <button
                type="button"
                onClick={handleToggleAnimate}
                aria-pressed={false}
                aria-label={`Animate ${resolvedLabel} over time`}
                title={`Animate ${label} over time`}
                className="p-0.5 rounded border border-slate-700/70 bg-slate-900/80 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/50 transition cursor-pointer shrink-0"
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
            className={`w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer ${rangeAccentClass}`}
          />
        </div>
      );
    }

    const fromVal = Math.max(min, Math.min(max, existingAnim.from));
    const toVal = Math.max(min, Math.min(max, existingAnim.to));
    const pattern: SliderAnimationPattern = existingAnim.pattern ?? 'ramp';
    const cycles = Math.max(0.25, existingAnim.cycles ?? 1);

    return (
      <div className="space-y-1.5 rounded-lg bg-slate-950/75 border border-cyan-400/45 p-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 truncate">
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
                onClick={() => updateAnimation({ ...existingAnim, pattern: opt.id })}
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
        className={`flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border ${borderClass}`}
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
        <button
          type="button"
          onClick={handleToggleAnimate}
          aria-pressed={false}
          aria-label={`Animate ${resolvedLabel} over time`}
          title={`Animate ${label} over time`}
          className="p-1 rounded-md border border-slate-700/60 bg-slate-950/70 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/50 transition cursor-pointer shrink-0"
        >
          <Activity className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const fromVal = Math.max(min, Math.min(max, existingAnim.from));
  const toVal = Math.max(min, Math.min(max, existingAnim.to));
  const pattern: SliderAnimationPattern = existingAnim.pattern ?? 'ramp';
  const cycles = Math.max(0.25, existingAnim.cycles ?? 1);

  return (
    <div className="flex flex-col gap-1.5 text-xs font-mono-tabular text-slate-200 bg-slate-900/95 px-2.5 py-1.5 rounded-xl border border-cyan-400/55 shadow-sm shadow-cyan-500/10">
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
              onClick={() => updateAnimation({ ...existingAnim, pattern: opt.id })}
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
