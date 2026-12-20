import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Eye, EyeOff, MoveHorizontal, Plus, Scissors, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_EFFECT_SENSITIVITY,
  EFFECT_TRACK_META,
  extractPostFxFromClip,
  getClipParamKeyframeTimes,
  getEnabledClipPostFxKeys,
  hasClipCustomSettings,
  isPostFxEffectKey,
  THEME_PALETTES,
  type AudioCueMarker,
  type AudioSection,
  type AudioSectionKind,
  type EffectLayerKey,
  type ThemeId,
  type TimelineAudioMarker,
  type TimelineAudioMarkerKind,
  type TimelineEffectClip,
  type TimelineTrack,
  type VisualCueMode,
  type WaveformEnvelope,
} from '../types/visualizer';
import { EffectPickerMenu } from './EffectPickerMenu';

export type BeatInterval = 1 | 2 | 4 | 8 | 16 | 32;

const DETECTED_MARKER_META: Record<
  TimelineAudioMarkerKind,
  {
    badgeClass: string;
    lineClass: string;
    dotClass: string;
    minimapClass: string;
    guideColor: string;
  }
> = {
  drop: {
    badgeClass: 'bg-cyan-500/25 border-cyan-400/75 text-cyan-100 hover:bg-cyan-500/40',
    lineClass: 'bg-cyan-400/45',
    dotClass: 'bg-cyan-400',
    minimapClass: 'bg-cyan-400/85',
    guideColor: '#22d3ee',
  },
  doubleBeat: {
    badgeClass: 'bg-rose-500/25 border-rose-400/75 text-rose-100 hover:bg-rose-500/40',
    lineClass: 'bg-rose-400/40',
    dotClass: 'bg-rose-400',
    minimapClass: 'bg-rose-400/75',
    guideColor: '#fb7185',
  },
  buildup: {
    badgeClass: 'bg-orange-500/25 border-orange-400/75 text-orange-100 hover:bg-orange-500/40',
    lineClass: 'bg-orange-400/50',
    dotClass: 'bg-orange-400',
    minimapClass: 'bg-orange-400/85',
    guideColor: '#fb923c',
  },
  breakdown: {
    badgeClass: 'bg-fuchsia-500/25 border-fuchsia-400/75 text-fuchsia-100 hover:bg-fuchsia-500/40',
    lineClass: 'bg-fuchsia-400/45',
    dotClass: 'bg-fuchsia-400',
    minimapClass: 'bg-fuchsia-400/80',
    guideColor: '#e879f9',
  },
  fadeIn: {
    badgeClass: 'bg-emerald-500/25 border-emerald-400/75 text-emerald-100 hover:bg-emerald-500/40',
    lineClass: 'bg-emerald-400/40',
    dotClass: 'bg-emerald-400',
    minimapClass: 'bg-emerald-400/75',
    guideColor: '#34d399',
  },
  fadeOut: {
    badgeClass: 'bg-indigo-500/25 border-indigo-400/75 text-indigo-100 hover:bg-indigo-500/40',
    lineClass: 'bg-indigo-400/40',
    dotClass: 'bg-indigo-400',
    minimapClass: 'bg-indigo-400/75',
    guideColor: '#818cf8',
  },
};

const SECTION_WAVEFORM_TINT: Record<AudioSectionKind, string> = {
  silence: 'rgba(15, 23, 42, 0.25)',
  fadeIn: 'rgba(16, 185, 129, 0.08)',
  beat: 'rgba(6, 182, 212, 0.06)',
  breakdown: 'rgba(217, 70, 239, 0.09)',
  buildup: 'rgba(249, 115, 22, 0.11)',
  fadeOut: 'rgba(99, 102, 241, 0.08)',
};

interface WaveformProgressProps {
  peaks: number[];
  waveformEnvelope?: WaveformEnvelope;
  isAnalyzing?: boolean;
  beatMarkers?: number[];
  cueMarkers?: AudioCueMarker[];
  detectedMarkers?: TimelineAudioMarker[];
  audioSections?: AudioSection[];
  showDetectedMarkers?: boolean;
  beatInterval?: BeatInterval;
  snapToBeats?: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  disabled: boolean;
  theme: ThemeId;
  cueMode: VisualCueMode;
  tracks: TimelineTrack[];
  effectClips: TimelineEffectClip[];
  selectedTrackId: string | null;
  selectedTrackIds?: string[];
  editingClipId?: string | null;
  onSeek: (percent: number) => void;
  onSelectTrackLane: (trackId: string, shiftKey?: boolean) => void;
  onAddTrack: () => void;
  onAddEffectClipAt: (trackId: string, effectKey: EffectLayerKey, percent: number) => void;
  onEffectClipsChange: (next: TimelineEffectClip[]) => void;
  onToggleTrackMute: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onMoveTrack?: (trackId: string, direction: 'up' | 'down') => void;
  onTrackSensitivityChange: (trackId: string, sensitivity: number) => void;
  onOpenClipOptions?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onSpanClipFullTrack?: (clipId: string) => void;
  zoom?: number;
  onZoomChange?: (nextZoom: number) => void;
}

type EdgeKind = 'start' | 'end';

interface DragClipSnapshot {
  id: string;
  trackId: string;
  start: number;
  end: number;
}

interface ActiveEffectDrag {
  clipId: string;
  mode: 'start' | 'end' | 'move';
  originClientX: number;
  originTrackId: string;
  origStart: number;
  origEnd: number;
  baseClips: TimelineEffectClip[];
  groupClips: DragClipSnapshot[];
  pendingToggleId?: string;
  pendingCollapseToId?: string;
}

interface LaneInsertMenu {
  trackId: string;
  percent: number;
}

const DEFAULT_PLACEHOLDER_COUNT = 96;
const MIN_EFFECT_SPAN = 0.25;
const DEFAULT_SNAP_THRESHOLD_PERCENT = 1.5;
const MIN_TIMELINE_ZOOM = 1;
const MAX_TIMELINE_ZOOM = 32;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

function collectSnapTargets(
  clips: TimelineEffectClip[],
  excludeClipId: string,
  beatMarkers: number[],
  snapToBeats: boolean,
  cueMarkerPercents: number[] = [],
): number[] {
  const edges: number[] = [];
  for (const clip of clips) {
    if (clip.id === excludeClipId) continue;
    edges.push(clip.start, clip.end);
  }
  if (snapToBeats && beatMarkers.length > 0) {
    for (const beat of beatMarkers) {
      edges.push(beat);
    }
  }
  if (cueMarkerPercents.length > 0) {
    for (const cue of cueMarkerPercents) {
      edges.push(cue);
    }
  }
  return edges;
}

function snapPercentToTargets(
  rawPercent: number,
  targets: number[],
  snapThreshold: number,
): { percent: number; snappedTo: number | null } {
  const clamped = Math.max(0, Math.min(100, rawPercent));
  if (snapThreshold <= 0 || targets.length === 0) {
    return { percent: clamped, snappedTo: null };
  }
  let bestDist = snapThreshold;
  let snappedTo: number | null = null;
  for (const target of targets) {
    const dist = Math.abs(clamped - target);
    if (dist <= bestDist) {
      bestDist = dist;
      snappedTo = target;
    }
  }
  return {
    percent: snappedTo !== null ? Math.round(snappedTo * 100) / 100 : clamped,
    snappedTo: snappedTo !== null ? Math.round(snappedTo * 100) / 100 : null,
  };
}

function getTrackGaps(
  clips: TimelineEffectClip[],
  trackId: string,
  excludeClipId?: string,
): { start: number; end: number; size: number }[] {
  const laneClips = clips
    .filter((c) => c.trackId === trackId && c.id !== excludeClipId)
    .sort((a, b) => a.start - b.start);

  const gaps: { start: number; end: number; size: number }[] = [];
  if (laneClips.length === 0) {
    gaps.push({ start: 0, end: 100, size: 100 });
    return gaps;
  }
  if (laneClips[0].start > 0) {
    gaps.push({ start: 0, end: laneClips[0].start, size: laneClips[0].start });
  }
  for (let i = 0; i < laneClips.length - 1; i++) {
    const gStart = laneClips[i].end;
    const gEnd = laneClips[i + 1].start;
    if (gEnd > gStart) {
      gaps.push({ start: gStart, end: gEnd, size: gEnd - gStart });
    }
  }
  const lastEnd = laneClips[laneClips.length - 1].end;
  if (100 > lastEnd) {
    gaps.push({ start: lastEnd, end: 100, size: 100 - lastEnd });
  }
  return gaps;
}

function updateEffectClipEdge(
  clips: TimelineEffectClip[],
  clipId: string,
  edge: EdgeKind,
  rawPercent: number,
  snapThreshold: number,
  beatMarkers: number[],
  snapToBeats: boolean,
  roundScale = 10,
  cueMarkerPercents: number[] = [],
): { clips: TimelineEffectClip[]; snapPercent: number | null } {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return { clips, snapPercent: null };

  const laneClips = clips
    .filter((c) => c.trackId === target.trackId)
    .sort((a, b) => a.start - b.start);
  const idx = laneClips.findIndex((c) => c.id === clipId);
  if (idx === -1) return { clips, snapPercent: null };

  const minBound = idx > 0 ? laneClips[idx - 1].end : 0;
  const maxBound = idx < laneClips.length - 1 ? laneClips[idx + 1].start : 100;
  const clampedRaw = Math.max(0, Math.min(100, rawPercent));

  let pct = Math.round(clampedRaw * roundScale) / roundScale;
  let snapPercent: number | null = null;

  if (snapThreshold > 0) {
    const minValid = edge === 'start' ? minBound : target.start + MIN_EFFECT_SPAN;
    const maxValid = edge === 'start' ? target.end - MIN_EFFECT_SPAN : maxBound;
    let bestDist = snapThreshold;
    for (const candidateEdge of collectSnapTargets(
      clips,
      clipId,
      beatMarkers,
      snapToBeats,
      cueMarkerPercents,
    )) {
      if (candidateEdge < minValid - 1e-6 || candidateEdge > maxValid + 1e-6) continue;
      const dist = Math.abs(clampedRaw - candidateEdge);
      if (dist <= bestDist) {
        bestDist = dist;
        pct = Math.round(Math.max(minValid, Math.min(maxValid, candidateEdge)) * 100) / 100;
        snapPercent = pct;
      }
    }
  }

  let nextStart = target.start;
  let nextEnd = target.end;
  if (edge === 'start') {
    nextStart = Math.max(minBound, Math.min(target.end - MIN_EFFECT_SPAN, pct));
  } else {
    nextEnd = Math.min(maxBound, Math.max(target.start + MIN_EFFECT_SPAN, pct));
  }

  return {
    clips: clips.map((c) => (c.id === clipId ? { ...c, start: nextStart, end: nextEnd } : c)),
    snapPercent,
  };
}

function moveEffectClip(
  clips: TimelineEffectClip[],
  clipId: string,
  targetTrackId: string,
  origStart: number,
  origEnd: number,
  deltaPercent: number,
  snapThreshold: number,
  beatMarkers: number[],
  snapToBeats: boolean,
  roundScale = 10,
  cueMarkerPercents: number[] = [],
): { clips: TimelineEffectClip[]; snapPercent: number | null } {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return { clips, snapPercent: null };

  const span = origEnd - origStart;
  const desiredRawStart = Math.max(0, Math.min(100 - span, origStart + deltaPercent));
  const desiredCenter = desiredRawStart + span * 0.5;

  let resolvedTrackId = target.trackId;
  let minBound = 0;
  let maxBound = 100;

  if (targetTrackId !== target.trackId) {
    const fittingGaps = getTrackGaps(clips, targetTrackId, clipId).filter(
      (g) => g.size >= span - 0.05,
    );
    if (fittingGaps.length > 0) {
      const chosenGap =
        fittingGaps.find((g) => desiredCenter >= g.start && desiredCenter <= g.end) ??
        fittingGaps.reduce((best, g) => {
          const distG = Math.abs(desiredCenter - (g.start + g.end) * 0.5);
          const distBest = Math.abs(desiredCenter - (best.start + best.end) * 0.5);
          return distG < distBest ? g : best;
        }, fittingGaps[0]);
      resolvedTrackId = targetTrackId;
      minBound = chosenGap.start;
      maxBound = chosenGap.end;
    }
  }

  if (resolvedTrackId === target.trackId) {
    const laneClips = clips
      .filter((c) => c.trackId === target.trackId)
      .sort((a, b) => a.start - b.start);
    const idx = laneClips.findIndex((c) => c.id === clipId);
    if (idx === -1) return { clips, snapPercent: null };
    minBound = idx > 0 ? laneClips[idx - 1].end : 0;
    maxBound = idx < laneClips.length - 1 ? laneClips[idx + 1].start : 100;
  }

  const clampedSpan = Math.min(span, maxBound - minBound);
  const rawStart = Math.max(minBound, Math.min(maxBound - clampedSpan, desiredRawStart));
  const rawEnd = rawStart + clampedSpan;

  let nextStart = Math.round(rawStart * roundScale) / roundScale;
  let nextEnd = Math.round(Math.min(maxBound, nextStart + clampedSpan) * roundScale) / roundScale;
  let snapPercent: number | null = null;

  if (snapThreshold > 0) {
    let bestDist = snapThreshold;
    for (const candidateEdge of collectSnapTargets(
      clips,
      clipId,
      beatMarkers,
      snapToBeats,
      cueMarkerPercents,
    )) {
      const startDist = Math.abs(rawStart - candidateEdge);
      if (
        startDist <= bestDist &&
        candidateEdge >= minBound - 1e-6 &&
        candidateEdge + clampedSpan <= maxBound + 1e-6
      ) {
        bestDist = startDist;
        nextStart = Math.round(Math.max(minBound, candidateEdge) * 100) / 100;
        nextEnd = Math.round(Math.min(maxBound, nextStart + clampedSpan) * 100) / 100;
        snapPercent = nextStart;
      }

      const endDist = Math.abs(rawEnd - candidateEdge);
      if (
        endDist <= bestDist &&
        candidateEdge - clampedSpan >= minBound - 1e-6 &&
        candidateEdge <= maxBound + 1e-6
      ) {
        bestDist = endDist;
        nextEnd = Math.round(Math.min(maxBound, candidateEdge) * 100) / 100;
        nextStart = Math.round(Math.max(minBound, nextEnd - clampedSpan) * 100) / 100;
        snapPercent = nextEnd;
      }
    }
  }

  return {
    clips: clips.map((c) =>
      c.id === clipId ? { ...c, trackId: resolvedTrackId, start: nextStart, end: nextEnd } : c,
    ),
    snapPercent,
  };
}

function moveEffectClipsGroup(
  baseClips: TimelineEffectClip[],
  groupClips: DragClipSnapshot[],
  primaryClipId: string,
  targetTrackId: string,
  deltaPercent: number,
  tracks: TimelineTrack[],
  snapThreshold: number,
  beatMarkers: number[],
  snapToBeats: boolean,
  roundScale = 10,
  cueMarkerPercents: number[] = [],
): { clips: TimelineEffectClip[]; snapPercent: number | null } {
  const primaryOrig = groupClips.find((c) => c.id === primaryClipId);
  if (!primaryOrig) return { clips: baseClips, snapPercent: null };

  const selectedSet = new Set(groupClips.map((c) => c.id));
  const nonSelectedClips = baseClips.filter((c) => !selectedSet.has(c.id));

  const trackIndexById = new Map<string, number>();
  tracks.forEach((t, idx) => trackIndexById.set(t.id, idx));

  const origPrimaryIdx = trackIndexById.get(primaryOrig.trackId) ?? 0;
  const targetPrimaryIdx = trackIndexById.get(targetTrackId) ?? origPrimaryIdx;
  const rawTrackDelta = targetPrimaryIdx - origPrimaryIdx;

  let minTrackIdx = tracks.length;
  let maxTrackIdx = -1;
  for (const c of groupClips) {
    const idx = trackIndexById.get(c.trackId);
    if (idx !== undefined) {
      if (idx < minTrackIdx) minTrackIdx = idx;
      if (idx > maxTrackIdx) maxTrackIdx = idx;
    }
  }

  const clampedTrackDelta =
    minTrackIdx <= maxTrackIdx
      ? Math.max(-minTrackIdx, Math.min(tracks.length - 1 - maxTrackIdx, rawTrackDelta))
      : 0;

  const minGroupStart = Math.min(...groupClips.map((c) => c.start));
  const maxGroupEnd = Math.max(...groupClips.map((c) => c.end));
  const minGlobalDelta = -minGroupStart;
  const maxGlobalDelta = 100 - maxGroupEnd;

  const resolveSnappedDelta = (
    rawDelta: number,
    minDelta: number,
    maxDelta: number,
  ): { delta: number; snapPercent: number | null } => {
    const clamped = Math.max(minDelta, Math.min(maxDelta, rawDelta));
    let nextDelta = Math.round(clamped * roundScale) / roundScale;
    nextDelta = Math.max(minDelta, Math.min(maxDelta, nextDelta));
    let snapPercent: number | null = null;

    if (snapThreshold > 0) {
      const targets = collectSnapTargets(
        nonSelectedClips,
        '',
        beatMarkers,
        snapToBeats,
        cueMarkerPercents,
      );
      let bestDist = snapThreshold;
      const desiredStart = primaryOrig.start + clamped;
      const desiredEnd = primaryOrig.end + clamped;

      for (const candidateEdge of targets) {
        const startDist = Math.abs(desiredStart - candidateEdge);
        const startDelta = candidateEdge - primaryOrig.start;
        if (
          startDist <= bestDist &&
          startDelta >= minDelta - 1e-6 &&
          startDelta <= maxDelta + 1e-6
        ) {
          bestDist = startDist;
          nextDelta = Math.round(Math.max(minDelta, Math.min(maxDelta, startDelta)) * 100) / 100;
          snapPercent = Math.round(candidateEdge * 100) / 100;
        }

        const endDist = Math.abs(desiredEnd - candidateEdge);
        const endDelta = candidateEdge - primaryOrig.end;
        if (
          endDist <= bestDist &&
          endDelta >= minDelta - 1e-6 &&
          endDelta <= maxDelta + 1e-6
        ) {
          bestDist = endDist;
          nextDelta = Math.round(Math.max(minDelta, Math.min(maxDelta, endDelta)) * 100) / 100;
          snapPercent = Math.round(candidateEdge * 100) / 100;
        }
      }
    }

    return { delta: nextDelta, snapPercent };
  };

  let finalTrackDelta = 0;
  let finalResult: { delta: number; snapPercent: number | null } | null = null;

  if (clampedTrackDelta !== 0) {
    const candidate = resolveSnappedDelta(deltaPercent, minGlobalDelta, maxGlobalDelta);
    let canPlaceVertically = true;
    for (const c of groupClips) {
      const origIdx = trackIndexById.get(c.trackId);
      if (origIdx === undefined) {
        canPlaceVertically = false;
        break;
      }
      const destTrack = tracks[origIdx + clampedTrackDelta];
      if (!destTrack) {
        canPlaceVertically = false;
        break;
      }
      const nextStart = c.start + candidate.delta;
      const nextEnd = c.end + candidate.delta;
      const collides = nonSelectedClips.some(
        (other) =>
          other.trackId === destTrack.id &&
          other.start < nextEnd - 0.05 &&
          other.end > nextStart + 0.05,
      );
      if (collides) {
        canPlaceVertically = false;
        break;
      }
    }
    if (canPlaceVertically) {
      finalTrackDelta = clampedTrackDelta;
      finalResult = candidate;
    }
  }

  if (!finalResult) {
    let minSameLaneDelta = minGlobalDelta;
    let maxSameLaneDelta = maxGlobalDelta;

    for (const c of groupClips) {
      let leftBound = 0;
      let rightBound = 100;
      for (const other of nonSelectedClips) {
        if (other.trackId !== c.trackId) continue;
        if (other.end <= c.start + 1e-4 && other.end > leftBound) {
          leftBound = other.end;
        }
        if (other.start >= c.end - 1e-4 && other.start < rightBound) {
          rightBound = other.start;
        }
      }
      minSameLaneDelta = Math.max(minSameLaneDelta, leftBound - c.start);
      maxSameLaneDelta = Math.min(maxSameLaneDelta, rightBound - c.end);
    }

    if (minSameLaneDelta > maxSameLaneDelta) {
      minSameLaneDelta = 0;
      maxSameLaneDelta = 0;
    }

    finalTrackDelta = 0;
    finalResult = resolveSnappedDelta(deltaPercent, minSameLaneDelta, maxSameLaneDelta);
  }

  const movedById = new Map<string, { trackId: string; start: number; end: number }>();
  for (const c of groupClips) {
    const origIdx = trackIndexById.get(c.trackId);
    const destTrackId =
      finalTrackDelta !== 0 && origIdx !== undefined
        ? tracks[origIdx + finalTrackDelta]?.id ?? c.trackId
        : c.trackId;
    const nextStart = Math.round(Math.max(0, c.start + finalResult.delta) * 100) / 100;
    const nextEnd = Math.round(Math.min(100, c.end + finalResult.delta) * 100) / 100;
    movedById.set(c.id, {
      trackId: destTrackId,
      start: nextStart,
      end: nextEnd,
    });
  }

  return {
    clips: baseClips.map((c) => {
      const moved = movedById.get(c.id);
      return moved ? { ...c, ...moved } : c;
    }),
    snapPercent: finalResult.snapPercent,
  };
}

function splitEffectClip(
  clips: TimelineEffectClip[],
  clipId: string,
  playheadPercent: number,
): TimelineEffectClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const span = target.end - target.start;
  if (span < MIN_EFFECT_SPAN * 2) return clips;

  const canSplitAtPlayhead =
    playheadPercent >= target.start + MIN_EFFECT_SPAN &&
    playheadPercent <= target.end - MIN_EFFECT_SPAN;
  const splitPoint =
    Math.round((canSplitAtPlayhead ? playheadPercent : (target.start + target.end) / 2) * 100) /
    100;

  if (splitPoint - target.start < MIN_EFFECT_SPAN || target.end - splitPoint < MIN_EFFECT_SPAN) {
    return clips;
  }

  const firstHalf: TimelineEffectClip = {
    ...target,
    end: splitPoint,
  };
  const secondHalf: TimelineEffectClip = {
    ...target,
    id: `fx-${target.effectKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    start: splitPoint,
  };

  return clips
    .flatMap((c) => (c.id === clipId ? [firstHalf, secondHalf] : [c]))
    .sort((a, b) => a.start - b.start);
}

export function WaveformProgress({
  peaks,
  waveformEnvelope,
  isAnalyzing = false,
  beatMarkers = [],
  cueMarkers = [],
  detectedMarkers = [],
  audioSections = [],
  showDetectedMarkers = true,
  beatInterval = 4,
  snapToBeats = true,
  currentTime,
  duration,
  isPlaying,
  disabled,
  theme,
  cueMode,
  tracks,
  effectClips,
  selectedTrackId,
  selectedTrackIds = [],
  editingClipId = null,
  onSeek,
  onSelectTrackLane,
  onAddTrack,
  onAddEffectClipAt,
  onEffectClipsChange,
  onToggleTrackMute,
  onRemoveTrack,
  onMoveTrack,
  onTrackSensitivityChange,
  onOpenClipOptions,
  onDuplicateClip,
  onSpanClipFullTrack,
  zoom: zoomProp = 1,
  onZoomChange,
}: WaveformProgressProps) {
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const headersScrollRef = useRef<HTMLDivElement | null>(null);
  const fxLanesScrollRef = useRef<HTMLDivElement | null>(null);
  const waveformAreaRef = useRef<HTMLDivElement | null>(null);
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const trackLaneRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const laneMenuRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragDidMoveRef = useRef<boolean>(false);
  const [compactMobileHeaders, setCompactMobileHeaders] = useState(false);

  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapDragRef = useRef<{
    mode: 'pan' | 'left' | 'right';
    originClientX: number;
    origStartRatio: number;
    origEndRatio: number;
  } | null>(null);
  const pendingMinimapScrollRatioRef = useRef<number | null>(null);

  const zoom = Math.max(MIN_TIMELINE_ZOOM, Math.min(MAX_TIMELINE_ZOOM, zoomProp));
  const roundScale = zoom >= 2 ? 100 : 20;

  const activeBeatMarkers = useMemo(
    () => (beatInterval <= 1 ? beatMarkers : beatMarkers.filter((_, i) => i % beatInterval === 0)),
    [beatMarkers, beatInterval],
  );

  const activeDetectedMarkers = useMemo(
    () => (showDetectedMarkers ? detectedMarkers : []),
    [detectedMarkers, showDetectedMarkers],
  );

  const cueMarkerPercents = useMemo(
    () => [
      ...cueMarkers.map((m) => m.percent),
      ...activeDetectedMarkers.map((m) => m.percent),
    ],
    [cueMarkers, activeDetectedMarkers],
  );

  const seekSnapTargets = useMemo(
    () =>
      snapToBeats
        ? [...activeBeatMarkers, ...cueMarkerPercents]
        : cueMarkerPercents,
    [activeBeatMarkers, cueMarkerPercents, snapToBeats],
  );

  const selectedTrackSet = useMemo(
    () =>
      new Set(
        selectedTrackIds.length > 0
          ? selectedTrackIds
          : selectedTrackId
            ? [selectedTrackId]
            : [],
      ),
    [selectedTrackId, selectedTrackIds],
  );

  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 600,
    height: 44,
  });
  const [scrollLeft, setScrollLeft] = useState<number>(0);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [activeEffectDrag, setActiveEffectDrag] = useState<ActiveEffectDrag | null>(null);
  const [postFxDropTargetClipId, setPostFxDropTargetClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [snapGuidePercent, setSnapGuidePercent] = useState<number | null>(null);
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);
  const [laneInsertMenu, setLaneInsertMenu] = useState<LaneInsertMenu | null>(null);

  const selectedClipSet = useMemo(() => new Set(selectedClipIds), [selectedClipIds]);

  useEffect(() => {
    setSelectedClipIds((prev) => {
      if (prev.length === 0) return prev;
      const existing = new Set(effectClips.map((c) => c.id));
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [effectClips]);

  useEffect(() => {
    if (selectedClipIds.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedClipIds([]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedClipIds.length]);

  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const prevZoomRef = useRef<number>(zoom);

  // Store latest sync point for smooth 60fps playhead interpolation between timeupdate ticks
  const syncRef = useRef<{ time: number; timestamp: number }>({
    time: currentTime,
    timestamp: performance.now(),
  });

  useEffect(() => {
    syncRef.current = {
      time: currentTime,
      timestamp: performance.now(),
    };
  }, [currentTime]);

  useEffect(() => {
    if (!laneInsertMenu) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (laneMenuRef.current && !laneMenuRef.current.contains(event.target as Node)) {
        setLaneInsertMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLaneInsertMenu(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [laneInsertMenu]);

  // Keep canvas resolution crisp across resizes and DPR displays (viewport-sized canvas)
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    let rafId = 0;
    const updateSize = () => {
      const rect = viewport.getBoundingClientRect();
      const waveHeight = waveformAreaRef.current?.getBoundingClientRect().height || 44;
      const nextWidth = Math.round(rect.width);
      const nextHeight = Math.round(waveHeight);
      if (nextWidth > 0) {
        setCanvasSize((prev) =>
          prev.width === nextWidth && prev.height === nextHeight
            ? prev
            : { width: nextWidth, height: nextHeight },
        );
      }
    };

    updateSize();
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateSize();
      });
    });
    observer.observe(viewport);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  // Ctrl/Cmd + Wheel zooms centered on the playhead; Shift + Wheel scrolls horizontally
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const handleWheel = (event: WheelEvent) => {
      if ((event.ctrlKey || event.metaKey) && onZoomChange) {
        event.preventDefault();
        const curZoom = zoomRef.current;
        const factor = event.deltaY < 0 ? 1.25 : 0.8;
        let nextZoom = Math.max(
          MIN_TIMELINE_ZOOM,
          Math.min(MAX_TIMELINE_ZOOM, Math.round(curZoom * factor * 100) / 100),
        );
        if (nextZoom < 1.05) {
          nextZoom = 1;
        }
        if (nextZoom !== curZoom) {
          onZoomChange(nextZoom);
        }
        return;
      }

      if (zoomRef.current > 1 && event.shiftKey && Math.abs(event.deltaY) > 0) {
        event.preventDefault();
        viewport.scrollLeft += event.deltaY;
      }
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [onZoomChange]);

  const playbackPosRef = useRef({ currentTime, duration, isPlaying });
  playbackPosRef.current = { currentTime, duration, isPlaying };

  // Keep zoom centered over the playhead (except explicit minimap range drags)
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    const prevZoom = prevZoomRef.current;
    prevZoomRef.current = zoom;
    if (!viewport || prevZoom === zoom) return;

    if (zoom <= 1) {
      if (viewport.scrollLeft !== 0) {
        viewport.scrollLeft = 0;
      }
      setScrollLeft(0);
      return;
    }

    const viewW = viewport.clientWidth || canvasSize.width;
    const newTotalW = viewW * zoom;
    const maxScroll = Math.max(0, newTotalW - viewW);

    if (pendingMinimapScrollRatioRef.current !== null) {
      const targetStartRatio = pendingMinimapScrollRatioRef.current;
      pendingMinimapScrollRatioRef.current = null;
      const nextScroll = Math.max(0, Math.min(maxScroll, targetStartRatio * newTotalW));
      viewport.scrollLeft = nextScroll;
      setScrollLeft(nextScroll);
      return;
    }

    const { currentTime: curT, duration: dur, isPlaying: playing } = playbackPosRef.current;
    let anchorPct: number;

    if (dur > 0) {
      const liveTime = playing
        ? Math.min(
            dur,
            Math.max(0, syncRef.current.time + (performance.now() - syncRef.current.timestamp) / 1000),
          )
        : curT;
      anchorPct = Math.min(100, Math.max(0, (liveTime / dur) * 100));
    } else {
      const prevTotalW = Math.max(1, viewW * prevZoom);
      anchorPct = ((viewport.scrollLeft + viewW * 0.5) / prevTotalW) * 100;
    }

    const nextScroll = Math.max(
      0,
      Math.min(maxScroll, (anchorPct / 100) * newTotalW - viewW * 0.5),
    );
    viewport.scrollLeft = nextScroll;
    setScrollLeft(nextScroll);
  }, [zoom, canvasSize.width]);

  // Page-turn auto-scroll while playing when zoomed in
  useEffect(() => {
    if (!isPlaying || zoom <= 1 || isDraggingSeek || activeEffectDrag || duration <= 0) return;
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    const viewW = viewport.clientWidth;
    if (viewW <= 0) return;
    const totalW = viewW * zoom;
    const playheadX = Math.max(0, Math.min(1, currentTime / duration)) * totalW;
    if (playheadX < viewport.scrollLeft || playheadX > viewport.scrollLeft + viewW - 8) {
      const nextScroll = Math.max(0, Math.min(totalW - viewW, playheadX - viewW * 0.15));
      viewport.scrollLeft = nextScroll;
      setScrollLeft(nextScroll);
    }
  }, [activeEffectDrag, currentTime, duration, isDraggingSeek, isPlaying, zoom]);

  const drawWaveform = useCallback(
    (displayTime: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssWidth = canvasSize.width;
      const cssHeight = canvasSize.height;
      const targetWidth = Math.max(1, Math.floor(cssWidth * dpr));
      const targetHeight = Math.max(1, Math.floor(cssHeight * dpr));

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const palette = THEME_PALETTES[theme];
      const totalWidth = cssWidth * zoom;
      const viewStartPx = scrollLeft;
      const viewEndPx = scrollLeft + cssWidth;
      const hasDuration = Number.isFinite(duration) && duration > 0;
      const progressRatio = hasDuration
        ? Math.max(0, Math.min(1, displayTime / duration))
        : 0;
      const playheadX = progressRatio * totalWidth - viewStartPx;
      const hoverX =
        hoverPercent !== null && !disabled
          ? (Math.max(0, Math.min(100, hoverPercent)) / 100) * totalWidth - viewStartPx
          : null;

      const midY = cssHeight / 2;
      const maxHalfHeight = Math.max(4, cssHeight / 2 - 4);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(0, midY - 0.5, cssWidth, 1);

      const playedGradient = ctx.createLinearGradient(-viewStartPx, 0, totalWidth - viewStartPx, 0);
      playedGradient.addColorStop(0, palette.barStartCss);
      playedGradient.addColorStop(1, palette.barEndCss);

      if (waveformEnvelope && waveformEnvelope.length > 0 && !isAnalyzing) {
        // 1a. Actual high-resolution audio waveform (bipolar min/max envelope + RMS core)
        const envLen = waveformEnvelope.length;
        const { mins, maxs, rms } = waveformEnvelope;
        const cols = Math.max(2, Math.ceil(cssWidth) + 1);
        const topYs = new Float32Array(cols);
        const bottomYs = new Float32Array(cols);
        const rmsTopYs = new Float32Array(cols);
        const rmsBottomYs = new Float32Array(cols);

        for (let c = 0; c < cols; c++) {
          const x = Math.min(cssWidth, c);
          const worldX = viewStartPx + x;
          const bStart = Math.max(0, Math.floor(((worldX - 0.5) / totalWidth) * envLen));
          const bEnd = Math.min(envLen - 1, Math.floor(((worldX + 0.5) / totalWidth) * envLen));

          let minV = 0;
          let maxV = 0;
          let rmsV = 0;

          if (bEnd > bStart) {
            minV = 1;
            maxV = -1;
            let rmsSum = 0;
            let count = 0;
            for (let b = bStart; b <= bEnd; b++) {
              if (mins[b] < minV) minV = mins[b];
              if (maxs[b] > maxV) maxV = maxs[b];
              rmsSum += rms[b];
              count++;
            }
            rmsV = count > 0 ? rmsSum / count : 0;
          } else {
            const bFloat = Math.max(0, Math.min(envLen - 1, (worldX / totalWidth) * (envLen - 1)));
            const b0 = Math.floor(bFloat);
            const b1 = Math.min(envLen - 1, b0 + 1);
            const t = bFloat - b0;
            minV = mins[b0] * (1 - t) + mins[b1] * t;
            maxV = maxs[b0] * (1 - t) + maxs[b1] * t;
            rmsV = rms[b0] * (1 - t) + rms[b1] * t;
          }

          let yTop = midY - maxV * maxHalfHeight;
          let yBot = midY - minV * maxHalfHeight;
          if (yBot - yTop < 1) {
            const yCenter = (yTop + yBot) * 0.5;
            yTop = yCenter - 0.5;
            yBot = yCenter + 0.5;
          }
          topYs[c] = yTop;
          bottomYs[c] = yBot;
          rmsTopYs[c] = midY - rmsV * maxHalfHeight;
          rmsBottomYs[c] = midY + rmsV * maxHalfHeight;
        }

        const peakPath = new Path2D();
        peakPath.moveTo(0, topYs[0]);
        for (let c = 1; c < cols; c++) {
          peakPath.lineTo(Math.min(cssWidth, c), topYs[c]);
        }
        for (let c = cols - 1; c >= 0; c--) {
          peakPath.lineTo(Math.min(cssWidth, c), bottomYs[c]);
        }
        peakPath.closePath();

        const rmsPath = new Path2D();
        rmsPath.moveTo(0, rmsTopYs[0]);
        for (let c = 1; c < cols; c++) {
          rmsPath.lineTo(Math.min(cssWidth, c), rmsTopYs[c]);
        }
        for (let c = cols - 1; c >= 0; c--) {
          rmsPath.lineTo(Math.min(cssWidth, c), rmsBottomYs[c]);
        }
        rmsPath.closePath();

        // Unplayed waveform base
        ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.fill(peakPath);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.fill(rmsPath);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.36)';
        ctx.lineWidth = 0.75;
        ctx.stroke(peakPath);

        // Hover scrub preview slice
        if (hoverX !== null) {
          const hStart = Math.max(0, Math.min(playheadX, hoverX));
          const hEnd = Math.min(cssWidth, Math.max(playheadX, hoverX));
          if (hEnd > hStart) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(hStart, 0, hEnd - hStart, cssHeight);
            ctx.clip();
            ctx.fillStyle = palette.barStartCss;
            ctx.globalAlpha = 0.4;
            ctx.fill(peakPath);
            ctx.globalAlpha = 0.22;
            ctx.fill(rmsPath);
            ctx.restore();
          }
        }

        // Played waveform slice
        if (hasDuration && playheadX > 0) {
          const playedEnd = Math.min(cssWidth, playheadX);
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, playedEnd, cssHeight);
          ctx.clip();
          ctx.fillStyle = playedGradient;
          ctx.globalAlpha = 0.72;
          ctx.fill(peakPath);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = 0.26;
          ctx.fill(rmsPath);
          ctx.strokeStyle = playedGradient;
          ctx.globalAlpha = 0.96;
          ctx.lineWidth = 1;
          ctx.stroke(peakPath);
          ctx.restore();
        }
      } else {
        // 1b. Fallback bar preview while analyzing or before a track is loaded
        const activePeaks =
          peaks.length > 0
            ? peaks
            : Array.from({ length: DEFAULT_PLACEHOLDER_COUNT }, (_, idx) =>
                isAnalyzing ? 0.16 + 0.12 * Math.sin(idx * 0.45) : 0.1,
              );

        const barCount = activePeaks.length;
        const slotWidth = totalWidth / barCount;
        const gap = Math.max(1, Math.min(2, slotWidth * 0.28));
        const barWidth = Math.max(1.25, slotWidth - gap);

        const firstBar = Math.max(0, Math.floor(viewStartPx / slotWidth) - 1);
        const lastBar = Math.min(barCount - 1, Math.ceil(viewEndPx / slotWidth) + 1);

        for (let i = firstBar; i <= lastBar; i++) {
          const x = i * slotWidth + (slotWidth - barWidth) / 2 - viewStartPx;
          const barCenterX = x + barWidth / 2;
          const amp = Math.max(0.06, Math.min(1, activePeaks[i]));
          const halfH = Math.max(2, amp * maxHalfHeight);
          const y = midY - halfH;
          const totalH = halfH * 2;

          const isPlayed = hasDuration && barCenterX <= playheadX;
          const isInHoverPreview =
            hoverX !== null &&
            ((barCenterX > playheadX && barCenterX <= hoverX) ||
              (barCenterX < playheadX && barCenterX >= hoverX));

          if (isPlayed) {
            ctx.fillStyle = playedGradient;
            ctx.globalAlpha = 0.96;
          } else if (isInHoverPreview) {
            ctx.fillStyle = palette.barStartCss;
            ctx.globalAlpha = 0.42;
          } else {
            ctx.fillStyle = isAnalyzing
              ? 'rgba(103, 232, 249, 0.26)'
              : 'rgba(148, 163, 184, 0.28)';
            ctx.globalAlpha = 1;
          }

          const radius = Math.min(barWidth / 2, 2);
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, totalH, radius);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;

      // 2a. Subtle detected section background shading on the waveform
      if (showDetectedMarkers && audioSections.length > 0 && hasDuration) {
        for (const sec of audioSections) {
          const sx0 = (sec.start / 100) * totalWidth - viewStartPx;
          const sx1 = (sec.end / 100) * totalWidth - viewStartPx;
          const clampedX0 = Math.max(0, sx0);
          const clampedX1 = Math.min(cssWidth, sx1);
          if (clampedX1 > clampedX0) {
            ctx.fillStyle = SECTION_WAVEFORM_TINT[sec.kind] ?? 'transparent';
            ctx.fillRect(clampedX0, 0, clampedX1 - clampedX0, cssHeight);
          }
        }
      }

      // 2. Beat markers along the zoomed waveform timeline
      if (activeBeatMarkers.length > 0 && hasDuration) {
        const avgPxSpacing = totalWidth / activeBeatMarkers.length;
        const markerStep = avgPxSpacing < 3 ? Math.max(1, Math.ceil(3 / avgPxSpacing)) : 1;

        for (let i = 0; i < activeBeatMarkers.length; i += markerStep) {
          const bx = (activeBeatMarkers[i] / 100) * totalWidth - viewStartPx;
          if (bx < -2 || bx > cssWidth + 2) continue;

          ctx.fillStyle = snapToBeats
            ? 'rgba(34, 211, 238, 0.28)'
            : 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(bx - 0.5, 0, 1, cssHeight);

          ctx.fillStyle = snapToBeats
            ? 'rgba(103, 232, 249, 0.72)'
            : 'rgba(203, 213, 225, 0.45)';
          ctx.fillRect(bx - 0.5, 0, 1, 4);
          ctx.fillRect(bx - 0.5, cssHeight - 4, 1, 4);
        }
      }

      // 3. Hover scrub hairline
      if (hoverX !== null && hoverX >= -2 && hoverX <= cssWidth + 2) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.fillRect(hoverX - 0.5, 2, 1, cssHeight - 4);
      }

      // 4. Active playhead marker
      if (hasDuration && playheadX >= -4 && playheadX <= cssWidth + 4) {
        const clampedX = Math.max(1, Math.min(cssWidth - 1, playheadX));

        ctx.save();
        ctx.shadowColor = palette.barStartCss;
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(clampedX - 1, 2, 2, cssHeight - 4);
        ctx.restore();

        ctx.fillStyle = palette.barStartCss;
        ctx.beginPath();
        ctx.arc(clampedX, 3, 2.2, 0, Math.PI * 2);
        ctx.arc(clampedX, cssHeight - 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    },
    [
      activeBeatMarkers,
      audioSections,
      canvasSize,
      disabled,
      duration,
      hoverPercent,
      isAnalyzing,
      peaks,
      scrollLeft,
      showDetectedMarkers,
      snapToBeats,
      theme,
      waveformEnvelope,
      zoom,
    ],
  );

  // Render on state change and smoothly animate playhead while playing
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!isPlaying || disabled || duration <= 0 || reducedMotion) {
      drawWaveform(currentTime);
      return;
    }

    let rafId = 0;
    const renderLoop = () => {
      const elapsedSec = (performance.now() - syncRef.current.timestamp) / 1000;
      const estimatedTime = Math.min(duration, Math.max(0, syncRef.current.time + elapsedSec));
      drawWaveform(estimatedTime);
      rafId = window.requestAnimationFrame(renderLoop);
    };

    rafId = window.requestAnimationFrame(renderLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [currentTime, disabled, drawWaveform, duration, isPlaying]);

  const computePercentFromRect = (clientX: number, el: HTMLDivElement | null): number => {
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  };

  const computeDeltaPercentFromLanes = (deltaPx: number): number => {
    const rect = lanesRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return (deltaPx / rect.width) * 100;
  };

  const resolveTrackIdAtClientY = (clientY: number, fallbackTrackId: string): string => {
    for (const track of tracks) {
      const laneEl = trackLaneRefs.current.get(track.id);
      if (!laneEl) continue;
      const rect = laneEl.getBoundingClientRect();
      if (clientY >= rect.top - 2 && clientY <= rect.bottom + 2) {
        return track.id;
      }
    }
    return fallbackTrackId;
  };

  // Waveform seek pointer handlers
  const handleWaveformPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDraggingSeek(true);
    const rawPct = computePercentFromRect(event.clientX, waveformAreaRef.current);
    const pct =
      !event.altKey && seekSnapTargets.length > 0
        ? snapPercentToTargets(rawPct, seekSnapTargets, computeSnapThresholdPercent()).percent
        : rawPct;
    setHoverPercent(pct);
    onSeek(pct);
  };

  const handleWaveformPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const rawPct = computePercentFromRect(event.clientX, waveformAreaRef.current);
    const pct =
      !event.altKey && seekSnapTargets.length > 0
        ? snapPercentToTargets(rawPct, seekSnapTargets, computeSnapThresholdPercent()).percent
        : rawPct;
    setHoverPercent(pct);
    if (isDraggingSeek) {
      onSeek(pct);
    }
  };

  const handleWaveformPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingSeek) {
      setIsDraggingSeek(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleWaveformPointerLeave = () => {
    if (!isDraggingSeek) {
      setHoverPercent(null);
    }
  };

  const handleWaveformKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || duration <= 0) return;
    const currentPct = (currentTime / duration) * 100;
    const step = event.shiftKey ? 10 : 2;

    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onSeek(Math.min(100, currentPct + step));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onSeek(Math.max(0, currentPct - step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onSeek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onSeek(100);
    }
  };

  // NLE Effect Clip drag/trim handlers
  const handleEffectClipPointerDown =
    (clip: TimelineEffectClip, mode: 'start' | 'end' | 'move') =>
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (mode === 'move' && (event.target as HTMLElement).closest('button')) return;
      event.stopPropagation();
      setLaneInsertMenu(null);
      dragDidMoveRef.current = false;

      let nextSelectedIds: string[];
      let pendingToggleId: string | undefined;
      let pendingCollapseToId: string | undefined;

      if (mode === 'move') {
        if (event.shiftKey) {
          if (selectedClipIds.includes(clip.id)) {
            nextSelectedIds = selectedClipIds;
            pendingToggleId = clip.id;
          } else {
            nextSelectedIds = [...selectedClipIds, clip.id];
            setSelectedClipIds(nextSelectedIds);
          }
        } else {
          onSelectTrackLane(clip.trackId);
          if (selectedClipIds.includes(clip.id) && selectedClipIds.length > 1) {
            nextSelectedIds = selectedClipIds;
            pendingCollapseToId = clip.id;
          } else {
            nextSelectedIds = [clip.id];
            setSelectedClipIds(nextSelectedIds);
          }
        }
      } else {
        onSelectTrackLane(clip.trackId);
        nextSelectedIds = [clip.id];
        setSelectedClipIds(nextSelectedIds);
      }

      const selectedSet = new Set(nextSelectedIds);
      const groupClips = effectClips
        .filter((c) => selectedSet.has(c.id))
        .map((c) => ({
          id: c.id,
          trackId: c.trackId,
          start: c.start,
          end: c.end,
        }));

      event.currentTarget.setPointerCapture(event.pointerId);
      setActiveEffectDrag({
        clipId: clip.id,
        mode,
        originClientX: event.clientX,
        originTrackId: clip.trackId,
        origStart: clip.start,
        origEnd: clip.end,
        baseClips: effectClips,
        groupClips:
          groupClips.length > 0
            ? groupClips
            : [{ id: clip.id, trackId: clip.trackId, start: clip.start, end: clip.end }],
        pendingToggleId,
        pendingCollapseToId,
      });
    };

  const computeSnapThresholdPercent = (): number => {
    const rect = lanesRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return DEFAULT_SNAP_THRESHOLD_PERCENT;
    return Math.max(0.05, Math.min(2.5, (10 / rect.width) * 100));
  };

  const handleEffectClipPointerMove =
    (clipId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (!activeEffectDrag || activeEffectDrag.clipId !== clipId) return;
      event.stopPropagation();
      const targetTrackId = resolveTrackIdAtClientY(
        event.clientY,
        activeEffectDrag.originTrackId,
      );
      if (
        !dragDidMoveRef.current &&
        (Math.abs(event.clientX - activeEffectDrag.originClientX) >= 3 ||
          targetTrackId !== activeEffectDrag.originTrackId)
      ) {
        dragDidMoveRef.current = true;
      }

      const snapThreshold = event.altKey ? 0 : computeSnapThresholdPercent();
      if (activeEffectDrag.mode === 'move') {
        const draggedBaseClip =
          activeEffectDrag.groupClips.length === 1
            ? activeEffectDrag.baseClips.find((c) => c.id === clipId)
            : undefined;
        if (draggedBaseClip && isPostFxEffectKey(draggedBaseClip.effectKey)) {
          const pointerPct = computePercentFromRect(event.clientX, lanesRef.current);
          const dropTarget = activeEffectDrag.baseClips.find(
            (c) =>
              c.id !== clipId &&
              c.trackId === targetTrackId &&
              !isPostFxEffectKey(c.effectKey) &&
              pointerPct >= c.start &&
              pointerPct <= c.end,
          );
          if (dropTarget) {
            setPostFxDropTargetClipId(dropTarget.id);
            setSnapGuidePercent(null);
            onEffectClipsChange(activeEffectDrag.baseClips);
            return;
          }
        }
        setPostFxDropTargetClipId(null);

        const deltaPct = computeDeltaPercentFromLanes(event.clientX - activeEffectDrag.originClientX);
        const result =
          activeEffectDrag.groupClips.length > 1
            ? moveEffectClipsGroup(
                activeEffectDrag.baseClips,
                activeEffectDrag.groupClips,
                clipId,
                targetTrackId,
                deltaPct,
                tracks,
                snapThreshold,
                activeBeatMarkers,
                snapToBeats,
                roundScale,
                cueMarkerPercents,
              )
            : moveEffectClip(
                activeEffectDrag.baseClips,
                clipId,
                targetTrackId,
                activeEffectDrag.origStart,
                activeEffectDrag.origEnd,
                deltaPct,
                snapThreshold,
                activeBeatMarkers,
                snapToBeats,
                roundScale,
                cueMarkerPercents,
              );
        setSnapGuidePercent(result.snapPercent);
        onEffectClipsChange(result.clips);
      } else {
        setPostFxDropTargetClipId(null);
        const pct = computePercentFromRect(event.clientX, lanesRef.current);
        const result = updateEffectClipEdge(
          activeEffectDrag.baseClips,
          clipId,
          activeEffectDrag.mode,
          pct,
          snapThreshold,
          activeBeatMarkers,
          snapToBeats,
          roundScale,
          cueMarkerPercents,
        );
        setSnapGuidePercent(result.snapPercent);
        onEffectClipsChange(result.clips);
      }
    };

  const handleEffectClipPointerUp =
    (clipId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (activeEffectDrag?.clipId === clipId) {
        event.stopPropagation();
        if (postFxDropTargetClipId) {
          const draggedClip = activeEffectDrag.baseClips.find((c) => c.id === clipId);
          const targetClip = activeEffectDrag.baseClips.find(
            (c) => c.id === postFxDropTargetClipId,
          );
          if (draggedClip && targetClip && isPostFxEffectKey(draggedClip.effectKey)) {
            const attachedPatch = extractPostFxFromClip(draggedClip);
            const nextClips = activeEffectDrag.baseClips
              .filter((c) => c.id !== draggedClip.id)
              .map((c) =>
                c.id === targetClip.id
                  ? {
                      ...c,
                      postFx: {
                        ...c.postFx,
                        ...attachedPatch,
                      },
                    }
                  : c,
              );
            onEffectClipsChange(nextClips);
            setSelectedClipIds([targetClip.id]);
            onSelectTrackLane(targetClip.trackId);
          }
          setPostFxDropTargetClipId(null);
        } else if (!dragDidMoveRef.current) {
          if (activeEffectDrag.pendingToggleId) {
            const removeId = activeEffectDrag.pendingToggleId;
            setSelectedClipIds((prev) => prev.filter((id) => id !== removeId));
          } else if (activeEffectDrag.pendingCollapseToId) {
            setSelectedClipIds([activeEffectDrag.pendingCollapseToId]);
          }
        }
        dragDidMoveRef.current = false;
        setActiveEffectDrag(null);
        setPostFxDropTargetClipId(null);
        setSnapGuidePercent(null);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }
    };

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const hoverSeconds =
    hoverPercent !== null && duration > 0 ? (hoverPercent / 100) * duration : null;

  const activeEffectClip = activeEffectDrag
    ? effectClips.find((c) => c.id === activeEffectDrag.clipId)
    : undefined;

  const hasTracks = tracks.length > 0;

  const toVisibleViewportPercent = (pct: number): number => {
    const viewW = Math.max(1, canvasSize.width);
    const totalW = viewW * zoom;
    return (((pct / 100) * totalW - scrollLeft) / viewW) * 100;
  };

  const hoverVisiblePercent = hoverPercent !== null ? toVisibleViewportPercent(hoverPercent) : null;

  const visibleSpanRatio = Math.min(1, 1 / zoom);
  const totalViewW = Math.max(1, canvasSize.width * zoom);
  const visibleStartRatio =
    zoom <= 1 ? 0 : Math.max(0, Math.min(1 - visibleSpanRatio, scrollLeft / totalViewW));
  const visibleEndRatio = Math.min(1, visibleStartRatio + visibleSpanRatio);

  const applyMinimapWindow = (nextStartRatio: number, nextEndRatio: number) => {
    const minWindow = 1 / MAX_TIMELINE_ZOOM;
    const clampedStart = Math.max(0, Math.min(1 - minWindow, nextStartRatio));
    const clampedEnd = Math.max(clampedStart + minWindow, Math.min(1, nextEndRatio));
    const span = clampedEnd - clampedStart;
    const rawZoom = Math.max(MIN_TIMELINE_ZOOM, Math.min(MAX_TIMELINE_ZOOM, 1 / span));
    const nextZoom = rawZoom < 1.03 ? 1 : Math.round(rawZoom * 100) / 100;

    if (onZoomChange && Math.abs(nextZoom - zoomRef.current) > 0.005) {
      pendingMinimapScrollRatioRef.current = nextZoom <= 1 ? 0 : clampedStart;
      onZoomChange(nextZoom);
    } else if (scrollViewportRef.current) {
      const viewW = scrollViewportRef.current.clientWidth || canvasSize.width;
      const curTotalW = viewW * zoomRef.current;
      const nextScroll = Math.max(0, Math.min(curTotalW - viewW, clampedStart * curTotalW));
      scrollViewportRef.current.scrollLeft = nextScroll;
      setScrollLeft(nextScroll);
    }
  };

  const handleMinimapPointerDown =
    (mode: 'pan' | 'left' | 'right') => (event: React.PointerEvent<HTMLDivElement>) => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      minimapDragRef.current = {
        mode,
        originClientX: event.clientX,
        origStartRatio: visibleStartRatio,
        origEndRatio: visibleEndRatio,
      };
    };

  const handleMinimapPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = minimapDragRef.current;
    const bar = minimapRef.current;
    if (!drag || !bar) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return;

    const deltaRatio = (event.clientX - drag.originClientX) / rect.width;
    const minWindow = 1 / MAX_TIMELINE_ZOOM;

    if (drag.mode === 'pan') {
      const span = drag.origEndRatio - drag.origStartRatio;
      const nextStart = Math.max(0, Math.min(1 - span, drag.origStartRatio + deltaRatio));
      applyMinimapWindow(nextStart, nextStart + span);
    } else if (drag.mode === 'left') {
      const nextStart = Math.max(
        0,
        Math.min(drag.origEndRatio - minWindow, drag.origStartRatio + deltaRatio),
      );
      applyMinimapWindow(nextStart, drag.origEndRatio);
    } else {
      const nextEnd = Math.min(
        1,
        Math.max(drag.origStartRatio + minWindow, drag.origEndRatio + deltaRatio),
      );
      applyMinimapWindow(drag.origStartRatio, nextEnd);
    }
  };

  const handleMinimapPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (minimapDragRef.current) {
      minimapDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleMinimapTrackClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (minimapDragRef.current || !minimapRef.current) return;
    const rect = minimapRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickRatio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const span = visibleEndRatio - visibleStartRatio;
    if (span >= 0.999) return;
    const nextStart = Math.max(0, Math.min(1 - span, clickRatio - span * 0.5));
    applyMinimapWindow(nextStart, nextStart + span);
  };

  return (
    <div className="relative w-full rounded-xl bg-slate-950/80 border border-slate-700/60 px-2 py-1.5 select-none">
      {/* NLE Multi-Track Grid: Track Header Column + Shared Time-Aligned Track Lanes */}
      <div className="flex items-stretch gap-1.5 sm:gap-2">
        {hasTracks && (
          <div
            className={`${
              compactMobileHeaders ? 'w-12' : 'w-28'
            } sm:w-48 shrink-0 flex flex-col gap-1 transition-[width] duration-150`}
          >
            {/* Detected Audio Event Markers Header Row */}
            {duration > 0 && activeDetectedMarkers.length > 0 && (
              <div className="h-5 px-1.5 rounded bg-slate-900/55 border border-slate-800/70 flex items-center justify-between gap-1 text-[9px] font-medium text-slate-400">
                <span className={`${compactMobileHeaders ? 'hidden sm:inline' : 'truncate'}`}>
                  Events
                </span>
                <span className="font-mono-tabular text-[9px] text-orange-300/85 ml-auto">
                  {activeDetectedMarkers.length}
                </span>
              </div>
            )}

            {/* NLE Track Headers */}
            <div
              ref={headersScrollRef}
              onScroll={(e) => {
                if (fxLanesScrollRef.current) {
                  fxLanesScrollRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              className="flex flex-col gap-1 max-h-40 sm:max-h-36 overflow-y-auto pr-0.5"
            >
              {tracks.map((nleTrack, idx) => {
                const isMuted = Boolean(nleTrack.muted);
                const isSelected = selectedTrackSet.has(nleTrack.id);
                const isMultiTrackMove =
                  selectedTrackSet.size > 1 && selectedTrackSet.has(nleTrack.id);
                const disableMoveUp = isMultiTrackMove
                  ? selectedTrackSet.has(tracks[0].id)
                  : idx === 0;
                const disableMoveDown = isMultiTrackMove
                  ? selectedTrackSet.has(tracks[tracks.length - 1].id)
                  : idx === tracks.length - 1;
                const trackSensitivity = nleTrack.sensitivity ?? DEFAULT_EFFECT_SENSITIVITY;
                return (
                  <div
                    key={nleTrack.id}
                    onClick={(e) => onSelectTrackLane(nleTrack.id, e.shiftKey)}
                    title="Click to select track · Shift+click to select multiple tracks"
                    className={`h-8 sm:h-6 px-1.5 rounded border flex items-center justify-between gap-1 sm:gap-1.5 text-[10px] transition cursor-pointer ${
                      isMuted
                        ? isSelected
                          ? 'bg-slate-900/80 border-cyan-400/50 text-slate-400'
                          : 'bg-slate-950/80 border-slate-800/60 text-slate-500'
                        : isSelected
                          ? 'bg-slate-900/95 border-cyan-400/70 text-cyan-100'
                          : 'bg-slate-900/85 border-slate-700/70 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    <span className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-sm shrink-0 ${
                          isMuted
                            ? isSelected
                              ? 'bg-cyan-500/60'
                              : 'bg-slate-600'
                            : isSelected
                              ? 'bg-cyan-400'
                              : 'bg-emerald-400/80'
                        }`}
                      />
                      <span className="truncate font-semibold tracking-wide" title={nleTrack.name}>
                        {nleTrack.name}
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label={`${nleTrack.name} reactivity`}
                      title={`${nleTrack.name} reactivity (${trackSensitivity.toFixed(1)}x) · Double-click to reset`}
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={trackSensitivity}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onTrackSensitivityChange(nleTrack.id, DEFAULT_EFFECT_SENSITIVITY);
                      }}
                      onChange={(e) =>
                        onTrackSensitivityChange(nleTrack.id, parseFloat(e.target.value))
                      }
                      className="hidden sm:block subspace-range w-13 shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300"
                    />
                    <span
                      className={`${
                        compactMobileHeaders ? 'hidden sm:flex' : 'flex'
                      } items-center gap-0.5 shrink-0`}
                    >
                      {onMoveTrack && tracks.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={disableMoveUp}
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveTrack(nleTrack.id, 'up');
                            }}
                            aria-label={
                              isMultiTrackMove
                                ? `Move ${selectedTrackSet.size} selected tracks up`
                                : `Move ${nleTrack.name} up`
                            }
                            title={
                              isMultiTrackMove
                                ? `Move ${selectedTrackSet.size} selected tracks up together`
                                : 'Move track up (higher priority / render on top)'
                            }
                            className="hidden sm:flex w-4 h-4 rounded items-center justify-center text-slate-400 hover:text-cyan-200 hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none cursor-pointer transition"
                          >
                            <ChevronUp className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={disableMoveDown}
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveTrack(nleTrack.id, 'down');
                            }}
                            aria-label={
                              isMultiTrackMove
                                ? `Move ${selectedTrackSet.size} selected tracks down`
                                : `Move ${nleTrack.name} down`
                            }
                            title={
                              isMultiTrackMove
                                ? `Move ${selectedTrackSet.size} selected tracks down together`
                                : 'Move track down (render behind)'
                            }
                            className="hidden sm:flex w-4 h-4 rounded items-center justify-center text-slate-400 hover:text-cyan-200 hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none cursor-pointer transition"
                          >
                            <ChevronDown className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackMute(nleTrack.id);
                        }}
                        aria-label={isMuted ? `Unmute ${nleTrack.name}` : `Mute ${nleTrack.name}`}
                        title={isMuted ? 'Unmute track' : 'Mute track'}
                        className={`w-5 h-5 sm:w-4 sm:h-4 rounded flex items-center justify-center cursor-pointer transition ${
                          isMuted
                            ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
                            : 'text-slate-400 hover:text-cyan-200 hover:bg-slate-800'
                        }`}
                      >
                        {isMuted ? (
                          <VolumeX className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveTrack(nleTrack.id);
                        }}
                        aria-label={`Remove ${nleTrack.name}`}
                        title="Remove track"
                        className="w-5 h-5 sm:w-4 sm:h-4 rounded flex items-center justify-center text-slate-400 hover:text-rose-200 hover:bg-rose-500/20 cursor-pointer transition"
                      >
                        <X className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Audio Track Header + Quick Add Track + Mobile Width Toggle */}
            <div className="h-11 px-1 sm:px-1.5 rounded bg-slate-900/50 border border-slate-800/70 flex items-center justify-between gap-1 text-[10px] font-medium text-slate-400">
              <span className={`${compactMobileHeaders ? 'hidden sm:inline' : 'truncate'}`}>
                A1 · Audio
              </span>
              <div className="flex items-center gap-1 ml-auto">
                <button
                  type="button"
                  onClick={() => setCompactMobileHeaders((prev) => !prev)}
                  title={compactMobileHeaders ? 'Expand track headers' : 'Compact track headers for more timeline room'}
                  aria-label={compactMobileHeaders ? 'Expand track headers' : 'Compact track headers'}
                  className="sm:hidden w-5 h-5 rounded bg-slate-800/90 border border-slate-700/70 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  {compactMobileHeaders ? (
                    <ChevronRight className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onAddTrack}
                  title="Add another effect track for overlapping effects"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800/90 hover:bg-cyan-500/20 border border-slate-700/70 hover:border-cyan-400/50 text-[10px] font-semibold text-slate-200 hover:text-cyan-200 transition cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                  <span className={compactMobileHeaders ? 'hidden sm:inline' : ''}>Track</span>
                </button>
              </div>
            </div>

            {/* Minimap Row Label */}
            <div className="h-4 px-1 sm:px-1.5 flex items-center justify-between text-[9px] font-mono-tabular text-slate-500">
              <span className={compactMobileHeaders ? 'hidden sm:inline' : ''}>Overview</span>
              <button
                type="button"
                disabled={zoom <= 1 || !onZoomChange}
                onClick={() => onZoomChange?.(1)}
                title={zoom > 1 ? 'Click to reset timeline zoom to 1x' : 'Drag overview edges to zoom'}
                className={`${
                  zoom > 1
                    ? 'text-cyan-300/90 hover:text-cyan-200 cursor-pointer'
                    : 'text-slate-500 cursor-default'
                }`}
              >
                {zoom % 1 === 0 ? `${zoom}x` : `${zoom.toFixed(1)}x`}
              </button>
            </div>
          </div>
        )}

        {/* Time-Aligned Track Lanes Viewport + Unclipped Floating Overlays */}
        <div className="relative flex-1 min-w-0">
          {/* Top Tooltip when dragging/trimming an NLE Effect Clip */}
          {activeEffectDrag && activeEffectClip && (() => {
            const dropTargetClip = postFxDropTargetClipId
              ? effectClips.find((c) => c.id === postFxDropTargetClipId)
              : undefined;
            const anchorPct = dropTargetClip
              ? (dropTargetClip.start + dropTargetClip.end) / 2
              : (activeEffectClip.start + activeEffectClip.end) / 2;
            return (
              <div
                className={`pointer-events-none absolute -top-7 -translate-x-1/2 z-40 px-2 py-0.5 rounded bg-slate-900/95 text-[10px] font-mono-tabular shadow-md whitespace-nowrap ${
                  dropTargetClip
                    ? 'border border-amber-400/80 text-amber-200'
                    : 'border border-emerald-400/60 text-emerald-200'
                }`}
                style={{
                  left: `${Math.min(90, Math.max(10, toVisibleViewportPercent(anchorPct)))}%`,
                }}
              >
                {dropTargetClip ? (
                  <span className="font-sans font-medium">
                    Drop to attach {EFFECT_TRACK_META[activeEffectClip.effectKey].shortLabel} →{' '}
                    {EFFECT_TRACK_META[dropTargetClip.effectKey].shortLabel}
                  </span>
                ) : (
                  <>
                    {activeEffectDrag.groupClips.length > 1 ? (
                      <span>
                        {activeEffectDrag.groupClips.length} clips ·{' '}
                        {EFFECT_TRACK_META[activeEffectClip.effectKey].shortLabel}:{' '}
                      </span>
                    ) : (
                      <span>{EFFECT_TRACK_META[activeEffectClip.effectKey].shortLabel}: </span>
                    )}
                    {zoom > 1 ? activeEffectClip.start.toFixed(1) : Math.round(activeEffectClip.start)}%–
                    {zoom > 1 ? activeEffectClip.end.toFixed(1) : Math.round(activeEffectClip.end)}%
                    {duration > 0 && (
                      <span className="text-emerald-300/80 ml-1">
                        ({formatTime((activeEffectClip.start / 100) * duration)}–
                        {formatTime((activeEffectClip.end / 100) * duration)})
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {/* Inline Effect Picker Popover when clicking empty space on a track lane */}
          {laneInsertMenu && (
            <EffectPickerMenu
              menuRef={laneMenuRef}
              align="center"
              getAnchorRect={() => {
                const laneEl = trackLaneRefs.current.get(laneInsertMenu.trackId);
                if (!laneEl) return null;
                const laneRect = laneEl.getBoundingClientRect();
                const rawX = laneRect.left + (laneInsertMenu.percent / 100) * laneRect.width;
                const viewportRect = scrollViewportRef.current?.getBoundingClientRect();
                const clampedX = viewportRect
                  ? Math.max(viewportRect.left, Math.min(viewportRect.right, rawX))
                  : rawX;
                return {
                  left: clampedX,
                  right: clampedX,
                  top: laneRect.top,
                  bottom: laneRect.bottom,
                };
              }}
              title={`Add to ${tracks.find((t) => t.id === laneInsertMenu.trackId)?.name ?? 'Track'}`}
              subtitle={
                zoom > 1
                  ? `${laneInsertMenu.percent.toFixed(1)}%`
                  : `${Math.round(laneInsertMenu.percent)}%`
              }
              onSelectEffect={(effectKey) => {
                onAddEffectClipAt(
                  laneInsertMenu.trackId,
                  effectKey,
                  laneInsertMenu.percent,
                );
                setLaneInsertMenu(null);
              }}
              onClose={() => setLaneInsertMenu(null)}
            />
          )}

          {/* Hover Scrub Time Tooltip */}
          {hoverVisiblePercent !== null &&
            hoverVisiblePercent >= -2 &&
            hoverVisiblePercent <= 102 &&
            hoverSeconds !== null &&
            !disabled && (
              <div
                className="pointer-events-none absolute bottom-12 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900/95 border border-cyan-400/40 text-[10px] font-mono-tabular text-cyan-200 shadow-md whitespace-nowrap z-30"
                style={{
                  left: `${Math.min(96, Math.max(4, hoverVisiblePercent))}%`,
                }}
              >
                {formatTime(hoverSeconds)}
              </div>
            )}

          <div
            ref={scrollViewportRef}
            onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
            className={`w-full ${zoom > 1 ? 'overflow-x-auto pb-1' : 'overflow-x-hidden'}`}
          >
            <div
              ref={lanesRef}
              style={{ width: zoom > 1 ? `${zoom * 100}%` : '100%' }}
              className="relative flex flex-col gap-1"
            >
              {/* Detected Audio Event Marker Strip (Drops, Double Beats, Buildups, Breakdowns, Fades) */}
              {duration > 0 && activeDetectedMarkers.length > 0 && (
                <div
                  aria-label="Detected audio event markers"
                  className="relative w-full h-5 rounded bg-slate-900/70 border border-slate-800/80 overflow-hidden z-20"
                >
                  {activeDetectedMarkers.map((marker) => {
                    const meta = DETECTED_MARKER_META[marker.kind];
                    const markerSec = (marker.percent / 100) * duration;
                    const compactDouble = marker.kind === 'doubleBeat' && zoom < 2;
                    const edgeAlignClass =
                      marker.percent < 2.5
                        ? 'translate-x-0'
                        : marker.percent > 97.5
                          ? '-translate-x-full'
                          : '-translate-x-1/2';
                    return (
                      <button
                        key={marker.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!disabled) onSeek(marker.percent);
                        }}
                        title={`${marker.label} · ${formatTime(markerSec)} (Click to jump · Clips & playhead snap here)`}
                        style={{ left: `${marker.percent}%` }}
                        className={`absolute top-0.5 bottom-0.5 ${edgeAlignClass} inline-flex items-center gap-0.5 rounded border text-[8px] font-mono-tabular font-bold leading-none whitespace-nowrap cursor-pointer transition ${
                          compactDouble ? 'px-1' : 'px-1.5'
                        } ${meta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
                        {!compactDouble && <span>{marker.shortLabel}</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* FX1..FXn: Generic NLE Effect Tracks */}
              {hasTracks && (
                <div
                  ref={fxLanesScrollRef}
                  onWheel={(e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                    const headersEl = headersScrollRef.current;
                    if (headersEl && headersEl.scrollHeight > headersEl.clientHeight) {
                      headersEl.scrollTop += e.deltaY;
                    }
                  }}
                  className="flex flex-col gap-1 max-h-40 sm:max-h-36 overflow-y-hidden"
                >
              {tracks.map((nleTrack) => {
                const isTrackMuted = Boolean(nleTrack.muted);
                const isSelected = selectedTrackSet.has(nleTrack.id);
                const laneClips = effectClips.filter((c) => c.trackId === nleTrack.id);

                return (
                  <div
                    key={nleTrack.id}
                    ref={(el) => {
                      if (el) {
                        trackLaneRefs.current.set(nleTrack.id, el);
                      } else {
                        trackLaneRefs.current.delete(nleTrack.id);
                      }
                    }}
                    aria-label={`${nleTrack.name} track lane`}
                    onClick={(e) => {
                      if (!e.shiftKey) {
                        setSelectedClipIds([]);
                      }
                      const rawPct = computePercentFromRect(e.clientX, e.currentTarget);
                      const pct =
                        !e.altKey && seekSnapTargets.length > 0
                          ? snapPercentToTargets(rawPct, seekSnapTargets, computeSnapThresholdPercent()).percent
                          : rawPct;
                      onSelectTrackLane(nleTrack.id, e.shiftKey);
                      setLaneInsertMenu((prev) =>
                        prev && prev.trackId === nleTrack.id && Math.abs(prev.percent - pct) < 1
                          ? null
                          : { trackId: nleTrack.id, percent: pct },
                      );
                    }}
                    title={`Click empty space on ${nleTrack.name} to add an effect clip`}
                    className={`relative w-full h-8 sm:h-6 rounded bg-slate-900/75 border touch-none cursor-crosshair transition ${
                      isSelected ? 'border-cyan-500/40' : 'border-slate-800/80'
                    }`}
                  >
                    {laneClips.length === 0 && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] text-slate-500/80 px-2 truncate">
                        <span className="sm:hidden">Tap {nleTrack.name} to add FX</span>
                        <span className="hidden sm:inline">Click anywhere on {nleTrack.name} to add an effect clip</span>
                      </span>
                    )}

                    {laneClips.map((clip) => {
                      const meta = EFFECT_TRACK_META[clip.effectKey];
                      const width = Math.max(0, clip.end - clip.start);
                      const isClipMuted = Boolean(clip.muted);
                      const isMuted = isTrackMuted || isClipMuted;
                      const isClipHovered = hoveredClipId === clip.id;
                      const isClipEditing = editingClipId === clip.id;
                      const isClipSelected = selectedClipSet.has(clip.id);
                      const isPostFxDropTarget = postFxDropTargetClipId === clip.id;
                      const attachedPostFxKeys = getEnabledClipPostFxKeys(clip.postFx);
                      const hasCustomClipSettings = hasClipCustomSettings(clip);
                      const canSplit = width >= MIN_EFFECT_SPAN * 2;
                      const fadeInPct =
                        width > 0 && clip.fadeIn
                          ? Math.min(100, Math.max(0, (clip.fadeIn / width) * 100))
                          : 0;
                      const fadeOutPct =
                        width > 0 && clip.fadeOut
                          ? Math.min(100, Math.max(0, (clip.fadeOut / width) * 100))
                          : 0;

                      const clipLeftPx = (clip.start / 100) * totalViewW;
                      const clipRightPx = (clip.end / 100) * totalViewW;
                      const clipWidthPx = Math.max(4, clipRightPx - clipLeftPx);
                      const viewportRightPx = scrollLeft + canvasSize.width;
                      const visibleLeftPx = Math.max(clipLeftPx, scrollLeft);
                      const visibleRightPx = Math.min(clipRightPx, viewportRightPx);
                      const hasVisibleSlice = visibleRightPx > visibleLeftPx;
                      const stickyLeftInsetPx =
                        zoom > 1 && hasVisibleSlice
                          ? Math.min(clipWidthPx, Math.max(0, visibleLeftPx - clipLeftPx))
                          : 0;
                      const stickyRightInsetPx =
                        zoom > 1 && hasVisibleSlice
                          ? Math.min(
                              Math.max(0, clipWidthPx - stickyLeftInsetPx),
                              Math.max(0, clipRightPx - visibleRightPx),
                            )
                          : 0;
                      const visibleWidthPct =
                        zoom > 1
                          ? (Math.max(0, visibleRightPx - visibleLeftPx) /
                              Math.max(1, canvasSize.width)) *
                            100
                          : width * zoom;

                      return (
                        <div
                          key={clip.id}
                          onMouseEnter={() => setHoveredClipId(clip.id)}
                          onMouseLeave={() =>
                            setHoveredClipId((prev) => (prev === clip.id ? null : prev))
                          }
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onOpenClipOptions?.(clip.id);
                          }}
                          onPointerDown={handleEffectClipPointerDown(clip, 'move')}
                          onPointerMove={handleEffectClipPointerMove(clip.id)}
                          onPointerUp={handleEffectClipPointerUp(clip.id)}
                          onPointerCancel={handleEffectClipPointerUp(clip.id)}
                          title={
                            isPostFxEffectKey(clip.effectKey)
                              ? `Drag to move ${meta.shortLabel} clip, or drop directly onto another clip to apply it only to that clip · Double-click to edit`
                              : `Drag to move ${meta.shortLabel} clip (${clip.start.toFixed(1)}%–${clip.end.toFixed(1)}%)${
                                  attachedPostFxKeys.length > 0
                                    ? ` · Post-FX: ${attachedPostFxKeys.map((k) => EFFECT_TRACK_META[k].shortLabel).join(', ')}`
                                    : ''
                                } · Double-click to edit · Shift+click to multi-select`
                          }
                          className={`absolute top-0.5 bottom-0.5 rounded overflow-hidden cursor-grab active:cursor-grabbing transition-colors ${
                            cueMode === 'timeline' && !isMuted
                              ? meta.barActiveClass
                              : meta.barInactiveClass
                          } ${isMuted ? 'opacity-45' : ''} ${
                            isPostFxDropTarget
                              ? 'ring-2 ring-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.65)] z-30'
                              : isClipEditing
                                ? 'ring-1 ring-white/85'
                                : isClipSelected
                                  ? 'ring-2 ring-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.45)]'
                                  : ''
                          }`}
                          style={{
                            left: `${clip.start}%`,
                            width: `${width}%`,
                            minWidth: '4px',
                          }}
                        >
                          {/* Visual Fade-In / Fade-Out Ramps */}
                          {fadeInPct > 0 && (
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute left-0 top-0 bottom-0 h-full z-10"
                              style={{ width: `${fadeInPct}%` }}
                            >
                              <polygon points="0,0 100,0 0,100" fill="rgba(2, 6, 23, 0.62)" />
                              <line
                                x1="0"
                                y1="100"
                                x2="100"
                                y2="0"
                                stroke="rgba(255, 255, 255, 0.55)"
                                strokeWidth="3"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          )}
                          {fadeOutPct > 0 && (
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute right-0 top-0 bottom-0 h-full z-10"
                              style={{ width: `${fadeOutPct}%` }}
                            >
                              <polygon points="0,0 100,0 100,100" fill="rgba(2, 6, 23, 0.62)" />
                              <line
                                x1="0"
                                y1="0"
                                x2="100"
                                y2="100"
                                stroke="rgba(255, 255, 255, 0.55)"
                                strokeWidth="3"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          )}

                          {/* Keyframe Markers (Tunnel Path + All Parameter Keyframes) */}
                          {(() => {
                            const tunnelKfs =
                              (clip.effectKey === 'tunnel' || clip.effectKey === 'tunnelRings') &&
                              clip.tunnelPathKeyframes &&
                              clip.tunnelPathKeyframes.length > 0
                                ? clip.tunnelPathKeyframes
                                : null;
                            const paramKfTimes = getClipParamKeyframeTimes(clip);
                            if (!tunnelKfs && paramKfTimes.length === 0) return null;
                            return (
                              <div className="pointer-events-none absolute inset-x-0 bottom-0.5 h-2 z-15">
                                {tunnelKfs?.map((kf) => (
                                  <span
                                    key={kf.id}
                                    className={`absolute bottom-0 w-1.5 h-1.5 -translate-x-1/2 rotate-45 border ${
                                      kf.mode === 'manual'
                                        ? 'bg-cyan-300 border-slate-950'
                                        : 'bg-amber-300 border-slate-950'
                                    }`}
                                    style={{ left: `${Math.max(1, Math.min(99, kf.time))}%` }}
                                  />
                                ))}
                                {paramKfTimes.map((t, idx) => (
                                  <span
                                    key={`pkf-${idx}-${t}`}
                                    className="absolute bottom-0 w-1.5 h-1.5 -translate-x-1/2 rotate-45 border bg-fuchsia-300 border-slate-950"
                                    style={{ left: `${Math.max(1, Math.min(99, t))}%` }}
                                  />
                                ))}
                              </div>
                            );
                          })()}

                          {/* Left Trim Handle */}
                          <div
                            onPointerDown={handleEffectClipPointerDown(clip, 'start')}
                            onPointerMove={handleEffectClipPointerMove(clip.id)}
                            onPointerUp={handleEffectClipPointerUp(clip.id)}
                            onPointerCancel={handleEffectClipPointerUp(clip.id)}
                            title="Trim clip start"
                            className={`absolute left-0 top-0 bottom-0 w-3 sm:w-1.5 touch-none cursor-ew-resize z-20 ${meta.handleClass}`}
                          />

                          {/* Viewport-Pinned Clip Label & Controls */}
                          <div
                            className="pointer-events-none absolute inset-y-0 flex items-center justify-between gap-1 px-2 sm:px-1.5 overflow-hidden z-15"
                            style={{
                              left: `${stickyLeftInsetPx}px`,
                              right: `${stickyRightInsetPx}px`,
                            }}
                          >
                            <div className="flex items-center gap-1 min-w-0">
                              {onOpenClipOptions && visibleWidthPct >= 3 && (
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenClipOptions(clip.id);
                                  }}
                                  aria-label={`Edit ${meta.shortLabel} clip settings (${Math.round(clip.start)}% to ${Math.round(clip.end)}%)`}
                                  title={`Edit ${meta.shortLabel} clip settings${hasCustomClipSettings ? ' (customized)' : ''}`}
                                  className={`pointer-events-auto relative shrink-0 w-5 h-5 sm:w-3.5 sm:h-3.5 rounded flex items-center justify-center transition cursor-pointer z-30 focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                                    isClipEditing
                                      ? 'bg-cyan-400 text-slate-950'
                                      : hasCustomClipSettings
                                        ? 'bg-slate-950/90 text-cyan-300 border border-cyan-400/60 hover:bg-cyan-500/30'
                                        : 'bg-slate-950/75 text-slate-200 hover:bg-slate-800 hover:text-cyan-200'
                                  }`}
                                >
                                  <SlidersHorizontal className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                                </button>
                              )}

                              {visibleWidthPct >= 6 && (
                                <span
                                  className={`text-[9px] font-medium truncate pointer-events-none ${meta.textClass}`}
                                >
                                  {meta.shortLabel}
                                </span>
                              )}

                              {attachedPostFxKeys.length > 0 && visibleWidthPct >= 6 && (
                                <span
                                  className="shrink-0 inline-flex items-center gap-0.5 px-1 py-px rounded bg-slate-950/85 border border-amber-400/50 text-[8px] font-semibold text-amber-200 pointer-events-none"
                                  title={`Attached Post-FX: ${attachedPostFxKeys.map((k) => EFFECT_TRACK_META[k].shortLabel).join(', ')}`}
                                >
                                  {attachedPostFxKeys.map((k) => (
                                    <span
                                      key={k}
                                      className={`w-1.5 h-1.5 rounded-full ${EFFECT_TRACK_META[k].dotClass}`}
                                    />
                                  ))}
                                  {visibleWidthPct >= 14 && (
                                    <span>
                                      {attachedPostFxKeys.length === 1
                                        ? attachedPostFxKeys[0] === 'bloomGlow'
                                          ? 'Bloom'
                                          : attachedPostFxKeys[0] === 'warpAberration'
                                            ? 'Warp'
                                            : 'CRT'
                                        : `FX×${attachedPostFxKeys.length}`}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>

                            {(((isClipHovered || isClipSelected || isClipEditing) && visibleWidthPct >= 9) ||
                              (isClipMuted && visibleWidthPct >= 6)) && (
                              <div className="pointer-events-auto flex items-center gap-0.5 shrink-0 z-30">
                                {(isClipHovered || isClipSelected || isClipEditing) &&
                                  visibleWidthPct >= 9 &&
                                  onSpanClipFullTrack &&
                                  !(clip.start <= 0 && clip.end >= 100) && (
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSpanClipFullTrack(clip.id);
                                      }}
                                      title="Span clip to full track length (0%–100%)"
                                      aria-label={`Span ${meta.shortLabel} clip to full track length`}
                                      className="w-5 h-5 sm:w-3.5 sm:h-3.5 rounded bg-slate-950/80 hover:bg-cyan-500/80 text-slate-200 flex items-center justify-center cursor-pointer"
                                    >
                                      <MoveHorizontal className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                    </button>
                                  )}
                                {(isClipHovered || isClipSelected || isClipEditing) && visibleWidthPct >= 9 && onDuplicateClip && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDuplicateClip(clip.id);
                                    }}
                                    title={`Duplicate ${meta.shortLabel} clip`}
                                    aria-label={`Duplicate ${meta.shortLabel} clip`}
                                    className="w-5 h-5 sm:w-3.5 sm:h-3.5 rounded bg-slate-950/80 hover:bg-cyan-500/80 text-slate-200 flex items-center justify-center cursor-pointer"
                                  >
                                    <Copy className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                  </button>
                                )}
                                {(isClipHovered || isClipSelected || isClipEditing) && visibleWidthPct >= 9 && canSplit && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEffectClipsChange(
                                        splitEffectClip(effectClips, clip.id, progressPercent),
                                      );
                                    }}
                                    title="Split clip at playhead"
                                    aria-label={`Split ${meta.shortLabel} clip`}
                                    className="w-5 h-5 sm:w-3.5 sm:h-3.5 rounded bg-slate-950/80 hover:bg-cyan-500/80 text-slate-200 flex items-center justify-center cursor-pointer"
                                  >
                                    <Scissors className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEffectClipsChange(
                                      effectClips.map((c) =>
                                        c.id === clip.id
                                          ? { ...c, muted: !isClipMuted || undefined }
                                          : c,
                                      ),
                                    );
                                  }}
                                  title={
                                    isClipMuted
                                      ? `Show / enable ${meta.shortLabel} clip`
                                      : `Hide / disable ${meta.shortLabel} clip`
                                  }
                                  aria-label={
                                    isClipMuted
                                      ? `Enable ${meta.shortLabel} clip`
                                      : `Disable ${meta.shortLabel} clip`
                                  }
                                  aria-pressed={isClipMuted}
                                  className={`w-5 h-5 sm:w-3.5 sm:h-3.5 rounded flex items-center justify-center cursor-pointer transition ${
                                    isClipMuted
                                      ? 'bg-amber-500/85 hover:bg-amber-400 text-slate-950'
                                      : 'bg-slate-950/80 hover:bg-amber-500/80 text-slate-200'
                                  }`}
                                >
                                  {isClipMuted ? (
                                    <EyeOff className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                  ) : (
                                    <Eye className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                  )}
                                </button>
                                {(isClipHovered || isClipSelected || isClipEditing) && visibleWidthPct >= 9 && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEffectClipsChange(
                                        effectClips.filter((c) => c.id !== clip.id),
                                      );
                                    }}
                                    title={`Remove ${meta.shortLabel} clip`}
                                    aria-label={`Remove ${meta.shortLabel} clip`}
                                    className="w-5 h-5 sm:w-3.5 sm:h-3.5 rounded bg-slate-950/80 hover:bg-rose-500/80 text-slate-200 flex items-center justify-center cursor-pointer"
                                  >
                                    <X className="w-2.5 h-2.5 sm:w-2 sm:h-2" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Right Trim Handle */}
                          <div
                            onPointerDown={handleEffectClipPointerDown(clip, 'end')}
                            onPointerMove={handleEffectClipPointerMove(clip.id)}
                            onPointerUp={handleEffectClipPointerUp(clip.id)}
                            onPointerCancel={handleEffectClipPointerUp(clip.id)}
                            title="Trim clip end"
                            className={`absolute right-0 top-0 bottom-0 w-3 sm:w-1.5 touch-none cursor-ew-resize z-20 ${meta.handleClass}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {/* A1: Interactive Waveform Scrub Canvas */}
          <div
            ref={waveformAreaRef}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label="Track waveform progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressPercent)}
            aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
            aria-disabled={disabled}
            onPointerDown={handleWaveformPointerDown}
            onPointerMove={handleWaveformPointerMove}
            onPointerUp={handleWaveformPointerUp}
            onPointerCancel={handleWaveformPointerUp}
            onPointerLeave={handleWaveformPointerLeave}
            onKeyDown={handleWaveformKeyDown}
            className={`relative w-full h-11 rounded-lg touch-none transition ${
              disabled
                ? 'opacity-50 cursor-not-allowed'
                : 'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300'
            }`}
          >
            <canvas
              ref={canvasRef}
              style={{ width: `${canvasSize.width}px` }}
              className="sticky left-0 h-full block pointer-events-none"
              aria-hidden="true"
            />
          </div>

          {/* Beat Grid Vertical Guides across FX Lanes */}
          {duration > 0 && hasTracks && activeBeatMarkers.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-12 left-0 right-0 overflow-hidden z-10"
            >
              {(() => {
                const avgPxSpacing = (canvasSize.width * zoom) / activeBeatMarkers.length;
                const markerStep = avgPxSpacing < 3 ? Math.max(1, Math.ceil(3 / avgPxSpacing)) : 1;
                return activeBeatMarkers.map((beatPct, idx) => {
                  if (idx % markerStep !== 0) return null;
                  return (
                    <div
                      key={`${idx}-${beatPct}`}
                      className={`absolute top-0 bottom-0 w-px ${
                        snapToBeats ? 'bg-cyan-400/20' : 'bg-slate-400/15'
                      }`}
                      style={{ left: `${beatPct}%` }}
                    />
                  );
                });
              })()}
            </div>
          )}

          {/* Detected Audio Event Vertical Guides across FX Lanes & Waveform */}
          {duration > 0 && activeDetectedMarkers.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 bottom-0 left-0 right-0 overflow-hidden z-10"
            >
              {activeDetectedMarkers.map((marker) => {
                const meta = DETECTED_MARKER_META[marker.kind];
                return (
                  <div
                    key={`det-guide-${marker.id}`}
                    className={`absolute top-0 bottom-0 w-px ${meta.lineClass}`}
                    style={{
                      left: `${marker.percent}%`,
                      opacity: marker.kind === 'doubleBeat' ? 0.55 : 0.85,
                    }}
                  />
                );
              })}
            </div>
          )}

          {/* User Audio Cue Marker Pins & Vertical Guides */}
          {duration > 0 && cueMarkers.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 right-0 overflow-hidden z-20"
            >
              {cueMarkers.map((marker) => (
                <div
                  key={`cue-guide-${marker.id}`}
                  className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${marker.percent}%` }}
                >
                  <span className="w-2 h-2 rotate-45 bg-amber-400 border border-slate-950/90 -mt-0.5 shrink-0 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                  <span className="w-px flex-1 bg-amber-400/65" />
                </div>
              ))}
            </div>
          )}

          {/* Magnetic Edge Snap Alignment Guide */}
          {activeEffectDrag && snapGuidePercent !== null && (() => {
            const snappedDetected = activeDetectedMarkers.find(
              (m) => Math.abs(m.percent - snapGuidePercent) <= 0.08,
            );
            const snapColor = snappedDetected
              ? DETECTED_MARKER_META[snappedDetected.kind].guideColor
              : '#67e8f9';
            return (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-px z-30"
                style={{
                  left: `${snapGuidePercent}%`,
                  backgroundColor: snapColor,
                  boxShadow: `0 0 8px ${snapColor}`,
                }}
              >
                {snappedDetected && (
                  <span
                    className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-slate-950/95 border text-[8px] font-mono-tabular font-bold leading-none whitespace-nowrap"
                    style={{ borderColor: snapColor, color: snapColor }}
                  >
                    {snappedDetected.shortLabel}
                  </span>
                )}
              </div>
            );
          })()}

          {/* Continuous NLE Vertical Playhead Guide across all tracks */}
          {duration > 0 && hasTracks && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/65 z-20"
              style={{ left: `${progressPercent}%` }}
            />
          )}
            </div>
          </div>

          {/* Interactive Zoomable Overview Minimap Scrollbar */}
          <div
            ref={minimapRef}
            onClick={handleMinimapTrackClick}
            onDoubleClick={() => onZoomChange?.(1)}
            title={
              zoom > 1
                ? 'Drag window to pan · Drag left/right edges to zoom (1x–32x) · Double-click to reset'
                : 'Drag left/right edges to zoom into timeline (1x–32x)'
            }
            className="relative mt-1 w-full h-4 rounded bg-slate-900/90 border border-slate-800/90 overflow-hidden touch-none cursor-pointer"
          >
            {/* Full-track clip overview ticks */}
            {effectClips.map((clip) => (
              <div
                key={`mm-${clip.id}`}
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 rounded-[1px] bg-cyan-400/20"
                style={{
                  left: `${clip.start}%`,
                  width: `${Math.max(0.25, clip.end - clip.start)}%`,
                }}
              />
            ))}

            {/* Detected audio event markers on overview */}
            {activeDetectedMarkers.map((marker) => (
              <div
                key={`mm-det-${marker.id}`}
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 bottom-0 w-px z-10 ${DETECTED_MARKER_META[marker.kind].minimapClass}`}
                style={{ left: `${marker.percent}%` }}
              />
            ))}

            {/* User cue markers on overview */}
            {cueMarkers.map((marker) => (
              <div
                key={`mm-cue-${marker.id}`}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-amber-400/85 z-10"
                style={{ left: `${marker.percent}%` }}
              />
            ))}

            {/* Playhead indicator on overview */}
            {duration > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/75 z-10"
                style={{ left: `${progressPercent}%` }}
              />
            )}

            {/* Visible Viewport Window with Left/Right Zoom Handles */}
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleMinimapPointerDown('pan')}
              onPointerMove={handleMinimapPointerMove}
              onPointerUp={handleMinimapPointerUp}
              onPointerCancel={handleMinimapPointerUp}
              className={`absolute top-0 bottom-0 rounded border transition-colors z-20 ${
                zoom > 1
                  ? 'bg-cyan-400/20 border-cyan-400/70 hover:bg-cyan-400/28 cursor-grab active:cursor-grabbing'
                  : 'bg-slate-700/25 border-slate-600/60 hover:border-cyan-400/50 cursor-default'
              }`}
              style={{
                left: `${visibleStartRatio * 100}%`,
                width: `${visibleSpanRatio * 100}%`,
                minWidth: '14px',
              }}
            >
              <div
                onPointerDown={handleMinimapPointerDown('left')}
                onPointerMove={handleMinimapPointerMove}
                onPointerUp={handleMinimapPointerUp}
                onPointerCancel={handleMinimapPointerUp}
                title="Drag to zoom/adjust visible start"
                className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize flex items-center justify-center group"
              >
                <span className="w-0.5 h-2 rounded-full bg-cyan-300/80 group-hover:bg-cyan-200" />
              </div>
              <div
                onPointerDown={handleMinimapPointerDown('right')}
                onPointerMove={handleMinimapPointerMove}
                onPointerUp={handleMinimapPointerUp}
                onPointerCancel={handleMinimapPointerUp}
                title="Drag to zoom/adjust visible end"
                className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize flex items-center justify-center group"
              >
                <span className="w-0.5 h-2 rounded-full bg-cyan-300/80 group-hover:bg-cyan-200" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
