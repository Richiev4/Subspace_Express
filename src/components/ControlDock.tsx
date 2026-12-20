import {
  Box,
  ChevronDown,
  ChevronUp,
  Flag,
  FolderOpen,
  Layers,
  Magnet,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Square,
  Trash2,
  Video,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  VIDEO_RESOLUTION_OPTIONS,
  type VideoExportFps,
  type VideoExportMode,
  type VideoExportResolution,
  type VideoExportSize,
} from '../export/VideoExporter';
import {
  DEFAULT_EFFECT_SENSITIVITY,
  VISUAL_ENVIRONMENT_META,
  type AudioCueMarker,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type EffectLayerKey,
  type EnvironmentSettingsMap,
  type TimelineEffectClip,
  type TimelineTrack,
  type TrackStatus,
  type VectorModelDefinition,
  type VisualCueMode,
  type VisualEnvironmentKey,
} from '../types/visualizer';
import { EffectPickerMenu } from './EffectPickerMenu';
import { MiniTimeline } from './MiniTimeline';
import { TimelineClipEditor } from './TimelineClipEditor';
import { type BeatInterval, WaveformProgress } from './WaveformProgress';

const BEAT_INTERVAL_OPTIONS: BeatInterval[] = [1, 2, 4, 8, 16, 32];

interface ControlDockProps {
  audioEngine: AudioEngine;
  track: TrackStatus;
  volume: number;
  activeEnvironment: VisualEnvironmentKey;
  environmentSettings: EnvironmentSettingsMap;
  cueMode: VisualCueMode;
  tracks: TimelineTrack[];
  effectClips: TimelineEffectClip[];
  selectedTrackId: string | null;
  selectedTrackIds: string[];
  isCollapsed: boolean;
  editingClip: TimelineEffectClip | null;
  audioMarkers: AudioCueMarker[];
  customVectorModels?: VectorModelDefinition[];
  customMilkdropPresets?: CustomMilkdropPreset[];
  milkdropFavouriteIds?: string[];
  onToggleMilkdropFavourite?: (presetId: string) => void;
  onImportMilkdropPresets?: (files: FileList | File[], targetClipId?: string) => void;
  onDeleteMilkdropPreset?: (presetId: string) => void;
  customFractalImages?: CustomFractalImage[];
  onImportFractalImages?: (files: FileList | File[], targetClipId?: string) => void;
  onDeleteFractalImage?: (imageId: string) => void;
  spectrumCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onOpenVectorBuilder: (modelId?: string) => void;
  onOpenMarkerModal: () => void;
  onOpenMazeDemo?: () => void;
  onToggleCollapse: () => void;
  onTogglePlay: () => void;
  animationPaused: boolean;
  onToggleAnimation: () => void;
  onSeek: (percent: number) => void;
  onVolumeChange: (volume: number) => void;
  onPlayDemo: () => void;
  onSensitivityChange: (sensitivity: number) => void;
  onTrackSensitivityChange: (trackId: string, sensitivity: number) => void;
  onCueModeChange: (mode: VisualCueMode) => void;
  onAutoPopulateTimeline: () => void;
  onClearTimeline: () => void;
  onSelectTrackLane: (trackId: string, shiftKey?: boolean) => void;
  onAddTrack: () => void;
  onAddEffectClip: (effectKey: EffectLayerKey) => void;
  onAddEffectClipAt: (trackId: string, effectKey: EffectLayerKey, percent: number) => void;
  onEffectClipsChange: (next: TimelineEffectClip[]) => void;
  onToggleTrackMute: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, direction: 'up' | 'down') => void;
  onOpenClipOptions: (clipId: string) => void;
  onUpdateEffectClip: (clipId: string, patch: Partial<TimelineEffectClip>) => void;
  onResetEffectClip: (clipId: string) => void;
  onDeleteEffectClip: (clipId: string) => void;
  onDuplicateEffectClip: (clipId: string) => void;
  onSpanClipFullTrack: (clipId: string) => void;
  onCloseEditor: () => void;
  onFileSelected: (file: File) => void;
  onExportProject: () => void;
  onImportProject: (file: File) => void;
  snapToBeats: boolean;
  onSnapToBeatsChange: React.Dispatch<React.SetStateAction<boolean>>;
  beatInterval: BeatInterval;
  onBeatIntervalChange: React.Dispatch<React.SetStateAction<BeatInterval>>;
  timelineZoom: number;
  onTimelineZoomChange: React.Dispatch<React.SetStateAction<number>>;
  exportFps: VideoExportFps;
  onExportFpsChange: React.Dispatch<React.SetStateAction<VideoExportFps>>;
  exportResolution: VideoExportResolution;
  onExportResolutionChange: React.Dispatch<React.SetStateAction<VideoExportResolution>>;
  isRecordingVideo: boolean;
  videoExportElapsed: number;
  videoExportMode: VideoExportMode;
  viewportSize: VideoExportSize;
  onStartVideoExport: (
    mode: VideoExportMode,
    fps: VideoExportFps,
    resolution: VideoExportResolution,
  ) => void;
  onStopVideoExport: () => void;
  onCancelVideoExport: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export function ControlDock({
  audioEngine,
  track,
  volume,
  activeEnvironment,
  environmentSettings,
  cueMode,
  tracks,
  effectClips,
  selectedTrackId,
  selectedTrackIds,
  isCollapsed,
  editingClip,
  audioMarkers,
  customVectorModels = [],
  customMilkdropPresets = [],
  milkdropFavouriteIds,
  onToggleMilkdropFavourite,
  onImportMilkdropPresets,
  onDeleteMilkdropPreset,
  customFractalImages = [],
  onImportFractalImages,
  onDeleteFractalImage,
  spectrumCanvasRef,
  onOpenVectorBuilder,
  onOpenMarkerModal,
  onOpenMazeDemo,
  onToggleCollapse,
  onTogglePlay,
  animationPaused,
  onToggleAnimation,
  onSeek,
  onVolumeChange,
  onPlayDemo,
  onSensitivityChange,
  onTrackSensitivityChange,
  onCueModeChange,
  onAutoPopulateTimeline,
  onClearTimeline,
  onSelectTrackLane,
  onAddTrack,
  onAddEffectClip,
  onAddEffectClipAt,
  onEffectClipsChange,
  onToggleTrackMute,
  onRemoveTrack,
  onMoveTrack,
  onOpenClipOptions,
  onUpdateEffectClip,
  onResetEffectClip,
  onDeleteEffectClip,
  onDuplicateEffectClip,
  onSpanClipFullTrack,
  onCloseEditor,
  onFileSelected,
  onExportProject,
  onImportProject,
  snapToBeats,
  onSnapToBeatsChange: setSnapToBeats,
  beatInterval,
  onBeatIntervalChange: setBeatInterval,
  timelineZoom,
  onTimelineZoomChange: setTimelineZoom,
  exportFps,
  onExportFpsChange: setExportFps,
  exportResolution,
  onExportResolutionChange: setExportResolution,
  isRecordingVideo,
  videoExportElapsed,
  videoExportMode,
  viewportSize,
  onStartVideoExport,
  onStopVideoExport,
  onCancelVideoExport,
}: ControlDockProps) {
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showDetectedMarkers, setShowDetectedMarkers] = useState(true);
  const layerMenuRef = useRef<HTMLDivElement | null>(null);
  const layerButtonRef = useRef<HTMLButtonElement | null>(null);
  const layerMenuPopupRef = useRef<HTMLDivElement | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const toolsButtonRef = useRef<HTMLButtonElement | null>(null);
  const toolsMenuPopupRef = useRef<HTMLDivElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const projectButtonRef = useRef<HTMLButtonElement | null>(null);
  const projectMenuPopupRef = useRef<HTMLDivElement | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [toolsMenuPos, setToolsMenuPos] = useState<{
    left: number;
    top: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 8, top: 8, maxHeight: 420, ready: false });
  const [projectMenuPos, setProjectMenuPos] = useState<{
    left: number;
    top: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 8, top: 8, maxHeight: 420, ready: false });

  useEffect(() => {
    if (editingClip?.id && !isCollapsed) {
      setIsMinimized(false);
    }
  }, [editingClip?.id, isCollapsed]);

  const handleToggleMinimize = () => {
    setLayerMenuOpen(false);
    setToolsMenuOpen(false);
    setProjectMenuOpen(false);
    setExportMenuOpen(false);
    if (isCollapsed) {
      setIsMinimized(true);
      onCloseEditor();
      onToggleCollapse();
      return;
    }
    setIsMinimized((prev) => {
      const next = !prev;
      if (next) {
        onCloseEditor();
      }
      return next;
    });
  };

  const handleToggleHide = () => {
    setLayerMenuOpen(false);
    setToolsMenuOpen(false);
    setProjectMenuOpen(false);
    setExportMenuOpen(false);
    if (isCollapsed) {
      setIsMinimized(false);
    }
    onToggleCollapse();
  };

  const MAX_TIMELINE_ZOOM = 32;
  const TIMELINE_ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];
  const handleZoomIn = () => {
    setTimelineZoom((prev) => {
      const next = TIMELINE_ZOOM_STEPS.find((step) => step > prev + 0.05);
      return next ?? MAX_TIMELINE_ZOOM;
    });
  };
  const handleZoomOut = () => {
    setTimelineZoom((prev) => {
      const next = [...TIMELINE_ZOOM_STEPS].reverse().find((step) => step < prev - 0.05);
      return next ?? 1;
    });
  };

  useEffect(() => {
    if (isCollapsed || isMinimized) return;
    const handleZoomKeys = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setTimelineZoom((prev) => {
          const next = TIMELINE_ZOOM_STEPS.find((step) => step > prev + 0.05);
          return next ?? MAX_TIMELINE_ZOOM;
        });
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setTimelineZoom((prev) => {
          const next = [...TIMELINE_ZOOM_STEPS].reverse().find((step) => step < prev - 0.05);
          return next ?? 1;
        });
      } else if (event.key === '0') {
        event.preventDefault();
        setTimelineZoom(1);
      }
    };
    window.addEventListener('keydown', handleZoomKeys);
    return () => window.removeEventListener('keydown', handleZoomKeys);
  }, [isCollapsed, isMinimized, setTimelineZoom]);

  useEffect(() => {
    if (!layerMenuOpen && !toolsMenuOpen && !projectMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        layerMenuRef.current &&
        !layerMenuRef.current.contains(target) &&
        (!layerMenuPopupRef.current || !layerMenuPopupRef.current.contains(target))
      ) {
        setLayerMenuOpen(false);
      }
      if (
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(target) &&
        (!toolsMenuPopupRef.current || !toolsMenuPopupRef.current.contains(target))
      ) {
        setToolsMenuOpen(false);
      }
      if (
        projectMenuRef.current &&
        !projectMenuRef.current.contains(target) &&
        (!projectMenuPopupRef.current || !projectMenuPopupRef.current.contains(target))
      ) {
        setProjectMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLayerMenuOpen(false);
        setToolsMenuOpen(false);
        setProjectMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown as EventListener);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown as EventListener);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [layerMenuOpen, toolsMenuOpen, projectMenuOpen]);

  useLayoutEffect(() => {
    if (!toolsMenuOpen) return;
    const updatePos = () => {
      const btn = toolsButtonRef.current;
      const popup = toolsMenuPopupRef.current;
      if (!btn || !popup) return;
      const pad = 8;
      const gap = 6;
      const vv = window.visualViewport;
      const vpLeft = vv?.offsetLeft ?? 0;
      const vpTop = vv?.offsetTop ?? 0;
      const vpWidth = vv?.width ?? window.innerWidth;
      const vpHeight = vv?.height ?? window.innerHeight;
      const rect = btn.getBoundingClientRect();
      const maxWidth = Math.max(220, vpWidth - pad * 2);
      const width = Math.min(popup.offsetWidth || 272, maxWidth);
      const maxVpH = Math.max(140, vpHeight - pad * 2);
      const naturalH = popup.scrollHeight || 260;
      const spaceAbove = rect.top - gap - (vpTop + pad);
      const spaceBelow = vpTop + vpHeight - pad - (rect.bottom + gap);
      let maxHeight = maxVpH;
      let top = vpTop + pad;
      if (spaceAbove >= Math.min(naturalH, maxVpH) || spaceAbove >= spaceBelow) {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(180, maxVpH), spaceAbove));
        const usedH = Math.min(naturalH, maxHeight);
        top = Math.max(vpTop + pad, rect.top - gap - usedH);
      } else {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(180, maxVpH), spaceBelow));
        const usedH = Math.min(naturalH, maxHeight);
        top = Math.max(vpTop + pad, Math.min(vpTop + vpHeight - pad - usedH, rect.bottom + gap));
      }
      const minLeft = vpLeft + pad;
      const maxLeft = Math.max(minLeft, vpLeft + vpWidth - pad - width);
      const left = Math.max(minLeft, Math.min(maxLeft, rect.right - width));
      setToolsMenuPos({ left, top, maxHeight, ready: true });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updatePos);
    vv?.addEventListener('scroll', updatePos);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      vv?.removeEventListener('resize', updatePos);
      vv?.removeEventListener('scroll', updatePos);
    };
  }, [toolsMenuOpen, snapToBeats, beatInterval, showDetectedMarkers, audioMarkers.length]);

  useLayoutEffect(() => {
    if (!projectMenuOpen) return;
    const updatePos = () => {
      const btn = projectButtonRef.current;
      const popup = projectMenuPopupRef.current;
      if (!btn || !popup) return;
      const pad = 8;
      const gap = 6;
      const vv = window.visualViewport;
      const vpLeft = vv?.offsetLeft ?? 0;
      const vpTop = vv?.offsetTop ?? 0;
      const vpWidth = vv?.width ?? window.innerWidth;
      const vpHeight = vv?.height ?? window.innerHeight;
      const rect = btn.getBoundingClientRect();
      const maxWidth = Math.max(180, vpWidth - pad * 2);
      const width = Math.min(popup.offsetWidth || (exportMenuOpen ? 256 : 192), maxWidth);
      const maxVpH = Math.max(120, vpHeight - pad * 2);
      const naturalH = popup.scrollHeight || 220;
      const spaceAbove = rect.top - gap - (vpTop + pad);
      const spaceBelow = vpTop + vpHeight - pad - (rect.bottom + gap);
      let maxHeight = maxVpH;
      let top = vpTop + pad;
      if (spaceAbove >= Math.min(naturalH, maxVpH) || spaceAbove >= spaceBelow) {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(180, maxVpH), spaceAbove));
        const usedH = Math.min(naturalH, maxHeight);
        top = Math.max(vpTop + pad, rect.top - gap - usedH);
      } else {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(180, maxVpH), spaceBelow));
        const usedH = Math.min(naturalH, maxHeight);
        top = Math.max(vpTop + pad, Math.min(vpTop + vpHeight - pad - usedH, rect.bottom + gap));
      }
      const minLeft = vpLeft + pad;
      const maxLeft = Math.max(minLeft, vpLeft + vpWidth - pad - width);
      const left = Math.max(minLeft, Math.min(maxLeft, rect.right - width));
      setProjectMenuPos({ left, top, maxHeight, ready: true });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updatePos);
    vv?.addEventListener('scroll', updatePos);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      vv?.removeEventListener('resize', updatePos);
      vv?.removeEventListener('scroll', updatePos);
    };
  }, [projectMenuOpen, exportMenuOpen, isRecordingVideo, tracks.length, effectClips.length]);

  const activeSettings = environmentSettings[activeEnvironment];
  const activeEnvLabel = VISUAL_ENVIRONMENT_META[activeEnvironment].shortLabel;
  const theme = activeSettings.theme;
  const sensitivity = activeSettings.sensitivity;

  const isTimelineDisabled = track.sourceType === null || track.duration <= 0;
  const isBlankTimeline = tracks.length === 0 && effectClips.length === 0;
  const selectedTrackName =
    tracks.find((t) => t.id === selectedTrackId)?.name ?? tracks[0]?.name ?? 'FX 1';
  const editingClipTrackName = editingClip
    ? tracks.find((t) => t.id === editingClip.trackId)?.name
    : undefined;

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    event.target.value = '';
  };

  const handleProjectImportChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportProject(file);
    }
    event.target.value = '';
  };

  return (
    <div className="pointer-events-auto w-full mx-auto flex flex-col items-center min-h-0 max-h-[calc(100dvh-4.25rem)] sm:max-h-[calc(100dvh-5rem)]">
      {!isCollapsed && !isMinimized && editingClip && (
        <TimelineClipEditor
          audioEngine={audioEngine}
          editingClip={editingClip}
          allClips={effectClips}
          audioMarkers={audioMarkers}
          trackName={editingClipTrackName}
          audioTrackTitle={track.title}
          trackDuration={track.duration}
          currentTime={track.currentTime}
          defaultTheme={theme}
          defaultTunnelEffects={environmentSettings.tunnel.effects}
          customVectorModels={customVectorModels}
          customMilkdropPresets={customMilkdropPresets}
          milkdropFavouriteIds={milkdropFavouriteIds}
          onToggleMilkdropFavourite={onToggleMilkdropFavourite}
          onImportMilkdropPresets={onImportMilkdropPresets}
          onDeleteMilkdropPreset={onDeleteMilkdropPreset}
          customFractalImages={customFractalImages}
          onImportFractalImages={onImportFractalImages}
          onDeleteFractalImage={onDeleteFractalImage}
          onOpenVectorBuilder={onOpenVectorBuilder}
          onOpenMarkerModal={onOpenMarkerModal}
          onOpenMazeDemo={onOpenMazeDemo}
          onSeek={onSeek}
          onUpdateClip={onUpdateEffectClip}
          onResetClip={onResetEffectClip}
          onDeleteClip={onDeleteEffectClip}
          onDuplicateClip={onDuplicateEffectClip}
          onSpanFullTrack={onSpanClipFullTrack}
          onClose={onCloseEditor}
        />
      )}

      <div className="shrink-0 mb-1.5 inline-flex items-center rounded-lg hud-pill-surface divide-x divide-slate-800/90 overflow-hidden">
        <button
          type="button"
          onClick={handleToggleMinimize}
          aria-expanded={!isCollapsed && !isMinimized}
          className="px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300"
        >
          {!isCollapsed && isMinimized ? (
            <>
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              <span>Expand</span>
            </>
          ) : (
            <>
              <Minimize2 className="w-3 h-3" aria-hidden="true" />
              <span>Compact</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleHide}
          aria-expanded={!isCollapsed}
          className="px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300"
        >
          {isCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
              <span>Show Dock</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
              <span>Hide</span>
            </>
          )}
        </button>
      </div>

      {!isCollapsed && (
        <div
          className={`w-full hud-surface rounded-2xl overflow-y-auto ${
            isMinimized
              ? 'px-3 sm:px-3.5 py-2 shrink-0 max-h-[38dvh]'
              : editingClip
                ? 'p-2.5 sm:p-4 shrink-0 max-h-[42dvh] sm:max-h-[45dvh]'
                : 'p-2.5 sm:p-4 min-h-0 max-h-[calc(100dvh-7.5rem)] sm:max-h-[calc(100dvh-8.5rem)]'
          }`}
        >
          {isMinimized && (
            <div className="mb-2">
              <MiniTimeline
                peaks={track.waveformPeaks}
                waveformEnvelope={track.waveformEnvelope}
                isAnalyzing={track.isAnalyzingWaveform}
                cueMarkers={audioMarkers}
                currentTime={track.currentTime}
                duration={track.duration}
                disabled={isTimelineDisabled}
                theme={theme}
                tracks={tracks}
                effectClips={effectClips}
                onSeek={onSeek}
              />
            </div>
          )}

          {/* Waveform Timeline & Track Info */}
          {!isMinimized && (
            <div className="mb-3">
            <div className="flex flex-wrap justify-between items-center gap-2 text-xs mb-2">
              <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0 w-full sm:w-auto">
                <span className="truncate font-semibold text-white max-w-[170px] sm:max-w-[240px]">
                  {track.title}
                </span>

                <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-400 shrink-0 whitespace-nowrap">
                  {track.isAnalyzingWaveform ? (
                    <span className="text-cyan-300/80">Analyzing…</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline text-slate-600" aria-hidden="true">·</span>
                      {track.isLiveLoop ? (
                        <span className="hidden sm:inline text-slate-400">138 BPM ·</span>
                      ) : track.detectedBpm ? (
                        <span className="hidden sm:inline text-slate-400">~{track.detectedBpm} BPM ·</span>
                      ) : null}
                      <span className="text-slate-300">
                        {formatTime(track.currentTime)} / {formatTime(track.duration)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
                {/* Add New NLE Track */}
                <button
                  type="button"
                  onClick={onAddTrack}
                  title="Add a new NLE track for overlapping effects"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-[11px] font-medium text-slate-200 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Track</span>
                </button>

                {/* Add Effect Clip onto Selected/Available Track */}
                <div ref={layerMenuRef} className="relative">
                  <button
                    ref={layerButtonRef}
                    type="button"
                    onClick={() => setLayerMenuOpen((prev) => !prev)}
                    aria-expanded={layerMenuOpen}
                    aria-haspopup="menu"
                    title="Add an effect clip to the active NLE track"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-[11px] font-medium text-emerald-200 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-300"
                  >
                    <Layers className="w-3 h-3" aria-hidden="true" />
                    <span>+ Effect</span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${layerMenuOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  {layerMenuOpen && (
                    <EffectPickerMenu
                      title="Add Effect Clip"
                      subtitle={selectedTrackName}
                      anchorEl={layerButtonRef.current}
                      align="right"
                      menuRef={layerMenuPopupRef}
                      onSelectEffect={(key) => {
                        onAddEffectClip(key);
                        setLayerMenuOpen(false);
                      }}
                      onClose={() => setLayerMenuOpen(false)}
                    />
                  )}
                </div>

                {/* Auto vs Timeline Cue Mode Switcher */}
                <div
                  role="group"
                  aria-label="Visual phase trigger mode"
                  className="inline-flex items-center rounded-lg bg-slate-950/80 border border-slate-800 p-0.5 text-[11px] shrink-0"
                >
                  <button
                    type="button"
                    onClick={onAutoPopulateTimeline}
                    title={
                      audioMarkers.length > 0
                        ? `Auto-populate up to 4 FX tracks aligned to your ${audioMarkers.length} audio cue markers`
                        : 'Auto-populate up to 4 FX tracks synced to the track'
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap ${
                      cueMode === 'auto'
                        ? 'bg-slate-800 text-cyan-200'
                        : 'text-slate-400 hover:text-cyan-200'
                    }`}
                  >
                    <span>Auto</span>
                    {audioMarkers.length > 0 && (
                      <span className="font-mono-tabular text-[10px] text-amber-300">
                        · {audioMarkers.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCueModeChange('timeline')}
                    className={`px-2 py-0.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap ${
                      cueMode === 'timeline'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Timeline
                  </button>
                </div>

                {/* Compact Grid & Studio Tools Popover */}
                <div ref={toolsMenuRef} className="relative">
                  <button
                    ref={toolsButtonRef}
                    type="button"
                    onClick={() => setToolsMenuOpen((prev) => !prev)}
                    aria-expanded={toolsMenuOpen}
                    aria-haspopup="dialog"
                    title="Timeline grid, beat snapping, markers, and 3D Vector Builder"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                      toolsMenuOpen
                        ? 'bg-slate-800 border-cyan-400/45 text-cyan-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                    <span>Tools</span>
                    {snapToBeats && (track.beatMarkers?.length ?? 0) > 0 && (
                      <span className="hidden md:inline font-mono-tabular text-[10px] text-cyan-300/90">
                        · {beatInterval}b
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${toolsMenuOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  {toolsMenuOpen &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        ref={toolsMenuPopupRef}
                        role="dialog"
                        aria-label="Timeline grid and studio tools"
                        style={{
                          position: 'fixed',
                          left: `${toolsMenuPos.left}px`,
                          top: `${toolsMenuPos.top}px`,
                          maxHeight: `${toolsMenuPos.maxHeight}px`,
                          visibility: toolsMenuPos.ready ? 'visible' : 'hidden',
                        }}
                        className="w-68 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl bg-slate-950/96 border border-slate-700/70 shadow-2xl p-3 z-50 divide-y divide-slate-800/90"
                      >
                        {/* Section 1: Grid & Snapping */}
                        <div className="pb-3 space-y-2.5">
                          <div className="text-[11px] font-medium text-slate-400">
                            Grid &amp; Snapping
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              aria-pressed={snapToBeats}
                              disabled={(track.beatMarkers?.length ?? 0) === 0}
                              onClick={() => setSnapToBeats((prev) => !prev)}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                                snapToBeats && (track.beatMarkers?.length ?? 0) > 0
                                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                                  : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              <Magnet className="w-3 h-3" aria-hidden="true" />
                              <span>Beat Snap</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={showDetectedMarkers}
                              disabled={(track.detectedMarkers?.length ?? 0) === 0}
                              onClick={() => setShowDetectedMarkers((prev) => !prev)}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                                showDetectedMarkers && (track.detectedMarkers?.length ?? 0) > 0
                                  ? 'bg-orange-500/20 border-orange-400/50 text-orange-100'
                                  : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              <Flag className="w-3 h-3" aria-hidden="true" />
                              <span>
                                Events
                                {(track.detectedMarkers?.length ?? 0) > 0
                                  ? ` · ${track.detectedMarkers!.length}`
                                  : ''}
                              </span>
                            </button>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[10px] text-slate-500">Beat Interval</span>
                            <div
                              role="group"
                              aria-label="Beat marker interval"
                              className="grid grid-cols-6 gap-1 rounded-lg bg-slate-900/80 border border-slate-800 p-0.5 text-[11px]"
                            >
                              {BEAT_INTERVAL_OPTIONS.map((interval) => (
                                <button
                                  key={interval}
                                  type="button"
                                  disabled={(track.beatMarkers?.length ?? 0) === 0}
                                  aria-pressed={beatInterval === interval}
                                  onClick={() => setBeatInterval(interval)}
                                  className={`py-1 rounded-md font-mono-tabular font-medium transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                                    beatInterval === interval
                                      ? 'bg-cyan-500/25 text-cyan-100'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {interval}b
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Section 2: Studio Editors */}
                        <div className="pt-3 space-y-1.5">
                          <div className="text-[11px] font-medium text-slate-400">
                            Studio Tools
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              onOpenMarkerModal();
                            }}
                            className="w-full px-2.5 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800 text-left text-xs font-medium text-slate-200 hover:text-amber-200 flex items-center justify-between gap-2 transition cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Flag className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                              <span>Audio Cue Markers</span>
                            </span>
                            {audioMarkers.length > 0 && (
                              <span className="font-mono-tabular text-[11px] text-amber-300">
                                {audioMarkers.length}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              onOpenVectorBuilder(
                                editingClip?.effectKey === 'vectorModels'
                                  ? editingClip.vectorModelId
                                  : undefined,
                              );
                            }}
                            className="w-full px-2.5 py-2 rounded-lg bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800 text-left text-xs font-medium text-slate-200 hover:text-lime-200 flex items-center gap-2 transition cursor-pointer"
                          >
                            <Box className="w-3.5 h-3.5 text-lime-300" aria-hidden="true" />
                            <span>3D Vector Builder</span>
                          </button>
                        </div>
                      </div>,
                      document.body,
                    )}
                </div>

                {/* Timeline Zoom Controls */}
                <div
                  role="group"
                  aria-label="Timeline zoom"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900/70 border border-slate-800 px-1 py-0.5 text-[11px] shrink-0"
                >
                  <button
                    type="button"
                    disabled={timelineZoom <= 1}
                    onClick={handleZoomOut}
                    title="Zoom out timeline (Shortcut: -)"
                    aria-label="Zoom out timeline"
                    className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <ZoomOut className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.005}
                    value={Math.log2(Math.max(1, Math.min(MAX_TIMELINE_ZOOM, timelineZoom))) / 5}
                    onChange={(e) => {
                      const t = parseFloat(e.target.value);
                      const raw = Math.pow(2, t * 5);
                      const next = raw < 1.04 ? 1 : Math.round(raw * 10) / 10;
                      setTimelineZoom(Math.max(1, Math.min(MAX_TIMELINE_ZOOM, next)));
                    }}
                    title="Slide to zoom timeline (1x–32x · Shortcuts: +, -, 0)"
                    aria-label="Timeline zoom slider"
                    className="subspace-range w-14 sm:w-18 focus-visible:outline-2 focus-visible:outline-cyan-300"
                  />
                  <button
                    type="button"
                    disabled={timelineZoom >= MAX_TIMELINE_ZOOM}
                    onClick={handleZoomIn}
                    title="Zoom in timeline for precision positioning (Shortcut: +)"
                    aria-label="Zoom in timeline"
                    className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <ZoomIn className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={timelineZoom <= 1}
                    onClick={() => setTimelineZoom(1)}
                    title={
                      timelineZoom > 1
                        ? 'Reset timeline zoom to 1x (Shortcut: 0 · Ctrl/Cmd + scroll to zoom)'
                        : 'Timeline zoom (Shortcuts: +, -, 0 · Ctrl/Cmd + scroll to zoom)'
                    }
                    aria-label={`Timeline zoom ${timelineZoom % 1 === 0 ? timelineZoom : timelineZoom.toFixed(1)}x`}
                    className={`w-10 shrink-0 text-center py-0.5 rounded font-mono-tabular whitespace-nowrap transition cursor-pointer disabled:cursor-default ${
                      timelineZoom > 1 ? 'text-cyan-200 hover:bg-slate-800' : 'text-slate-400'
                    }`}
                  >
                    {timelineZoom % 1 === 0 ? `${timelineZoom}x` : `${timelineZoom.toFixed(1)}x`}
                  </button>
                </div>

                <div ref={projectMenuRef} className="relative">
                  <button
                    ref={projectButtonRef}
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen((prev) => {
                        if (prev) setExportMenuOpen(false);
                        return !prev;
                      });
                    }}
                    aria-expanded={projectMenuOpen}
                    aria-haspopup="menu"
                    title="Project actions: Save, Load, Video, and Clear All"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300"
                  >
                    <FolderOpen className="w-3 h-3" aria-hidden="true" />
                    <span>Project</span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${projectMenuOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  <input
                    ref={projectFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleProjectImportChange}
                    className="sr-only"
                    tabIndex={-1}
                  />

                  {projectMenuOpen &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        ref={projectMenuPopupRef}
                        role="menu"
                        aria-label="Project menu"
                        style={{
                          position: 'fixed',
                          left: `${projectMenuPos.left}px`,
                          top: `${projectMenuPos.top}px`,
                          maxHeight: `${projectMenuPos.maxHeight}px`,
                          visibility: projectMenuPos.ready ? 'visible' : 'hidden',
                        }}
                        className={`${
                          exportMenuOpen ? 'w-64 max-w-[calc(100vw-16px)]' : 'w-48 max-w-[calc(100vw-16px)]'
                        } overflow-y-auto rounded-xl bg-slate-950/95 border border-cyan-500/35 shadow-2xl p-1.5 z-50 flex flex-col gap-0.5 backdrop-blur-md`}
                      >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProjectMenuOpen(false);
                          setExportMenuOpen(false);
                          onExportProject();
                        }}
                        title="Save project settings and timeline as a .json file"
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800/90 text-[11px] font-medium text-slate-200 hover:text-cyan-200 flex items-center gap-2 cursor-pointer transition"
                      >
                        <Save className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                        <span>Save</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProjectMenuOpen(false);
                          setExportMenuOpen(false);
                          projectFileInputRef.current?.click();
                        }}
                        title="Load project settings and timeline from a .json file"
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800/90 text-[11px] font-medium text-slate-200 hover:text-cyan-200 flex items-center gap-2 cursor-pointer transition"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                        <span>Load</span>
                      </button>

                      {isRecordingVideo ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProjectMenuOpen(false);
                            setExportMenuOpen(false);
                            onStopVideoExport();
                          }}
                          title="Stop recording and save video"
                          className="w-full text-left px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-200 flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <span className="flex items-center gap-2">
                            <Square className="w-3 h-3 fill-current text-rose-400 shrink-0" aria-hidden="true" />
                            <span>Stop & Save Video</span>
                          </span>
                          <span className="font-mono-tabular text-[10px]">
                            {formatTime(videoExportElapsed)}
                          </span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            aria-expanded={exportMenuOpen}
                            onClick={() => setExportMenuOpen((prev) => !prev)}
                            title="Export visualizer and audio to a video file"
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-between gap-2 cursor-pointer transition ${
                              exportMenuOpen
                                ? 'bg-slate-800/90 text-cyan-200'
                                : 'hover:bg-slate-800/90 text-slate-200 hover:text-cyan-200'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Video className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                              <span>Video</span>
                            </span>
                            <ChevronDown
                              className={`w-3 h-3 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`}
                              aria-hidden="true"
                            />
                          </button>

                          {exportMenuOpen && (
                            <div className="mt-1 mb-0.5 rounded-lg bg-slate-900/75 border border-slate-800 p-2 flex flex-col gap-2">
                              <div className="flex flex-col gap-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Resolution
                                </span>
                                <div className="grid grid-cols-2 gap-1">
                                  {VIDEO_RESOLUTION_OPTIONS.map((opt) => {
                                    const detailText =
                                      opt.id === 'viewport'
                                        ? `${viewportSize.width}×${viewportSize.height}`
                                        : opt.detail;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setExportResolution(opt.id)}
                                        className={`px-2 py-1 rounded-md text-left transition cursor-pointer ${
                                          exportResolution === opt.id
                                            ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/50'
                                            : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-700/70'
                                        }`}
                                      >
                                        <div className="text-[11px] font-semibold leading-tight">
                                          {opt.label}
                                        </div>
                                        <div className="text-[9px] font-mono-tabular text-slate-400 leading-tight">
                                          {detailText}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Frame Rate
                                </span>
                                <div className="inline-flex rounded-md bg-slate-900 border border-slate-700/70 p-0.5 text-[10px]">
                                  {([30, 60] as VideoExportFps[]).map((fpsOption) => (
                                    <button
                                      key={fpsOption}
                                      type="button"
                                      onClick={() => setExportFps(fpsOption)}
                                      className={`px-1.5 py-0.5 rounded font-mono-tabular transition cursor-pointer ${
                                        exportFps === fpsOption
                                          ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                      }`}
                                    >
                                      {fpsOption} FPS
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setExportMenuOpen(false);
                                  setProjectMenuOpen(false);
                                  onStartVideoExport('full', exportFps, exportResolution);
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[11px] text-cyan-100 transition cursor-pointer"
                              >
                                <div className="font-semibold">Export Full Track</div>
                                <div className="text-[10px] text-cyan-200/70">
                                  Rewinds to 0:00 and saves on track end
                                </div>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setExportMenuOpen(false);
                                  setProjectMenuOpen(false);
                                  onStartVideoExport('live', exportFps, exportResolution);
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-[11px] text-slate-200 transition cursor-pointer"
                              >
                                <div className="font-semibold">Record Live Capture</div>
                                <div className="text-[10px] text-slate-400">
                                  Captures from current position until stopped
                                </div>
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      {!isBlankTimeline && (
                        <>
                          <div className="my-0.5 border-t border-slate-800" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setProjectMenuOpen(false);
                              setExportMenuOpen(false);
                              onClearTimeline();
                            }}
                            title="Clear all timeline effect tracks to reset to a blank canvas"
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-[11px] font-medium text-slate-300 hover:text-rose-200 flex items-center gap-2 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                            <span>Clear All</span>
                          </button>
                        </>
                      )}
                    </div>,
                      document.body,
                    )}
                </div>

                {isRecordingVideo && (
                  <div className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 border border-rose-400/60 px-2 py-0.5 text-[11px] font-medium text-rose-100 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse shrink-0" aria-hidden="true" />
                    <span className="font-mono-tabular">
                      REC {formatTime(videoExportElapsed)}
                    </span>
                    <button
                      type="button"
                      onClick={onStopVideoExport}
                      title={
                        videoExportMode === 'full'
                          ? 'Finish recording early and save video'
                          : 'Stop recording and save video'
                      }
                      className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/35 hover:bg-rose-500/55 text-white font-semibold transition cursor-pointer"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={onCancelVideoExport}
                      title="Cancel video export"
                      aria-label="Cancel video export"
                      className="p-0.5 rounded hover:bg-rose-500/30 text-rose-200 transition cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <WaveformProgress
              peaks={track.waveformPeaks}
              waveformEnvelope={track.waveformEnvelope}
              isAnalyzing={track.isAnalyzingWaveform}
              beatMarkers={track.beatMarkers}
              cueMarkers={audioMarkers}
              detectedMarkers={track.detectedMarkers}
              audioSections={track.audioSections}
              showDetectedMarkers={showDetectedMarkers}
              beatInterval={beatInterval}
              snapToBeats={snapToBeats}
              currentTime={track.currentTime}
              duration={track.duration}
              isPlaying={track.isPlaying}
              disabled={isTimelineDisabled}
              theme={theme}
              cueMode={cueMode}
              tracks={tracks}
              effectClips={effectClips}
              selectedTrackId={selectedTrackId}
              selectedTrackIds={selectedTrackIds}
              editingClipId={editingClip?.id ?? null}
              onSeek={onSeek}
              onSelectTrackLane={onSelectTrackLane}
              onAddTrack={onAddTrack}
              onAddEffectClipAt={onAddEffectClipAt}
              onEffectClipsChange={onEffectClipsChange}
              onToggleTrackMute={onToggleTrackMute}
              onRemoveTrack={onRemoveTrack}
              onMoveTrack={onMoveTrack}
              onTrackSensitivityChange={onTrackSensitivityChange}
              onOpenClipOptions={onOpenClipOptions}
              onDuplicateClip={onDuplicateEffectClip}
              onSpanClipFullTrack={onSpanClipFullTrack}
              zoom={timelineZoom}
              onZoomChange={setTimelineZoom}
            />
            </div>
          )}

          {/* Primary Transport, Spectrum, Sensitivity & Upload */}
          <div className={`flex flex-wrap items-center justify-between gap-2 ${isMinimized ? '' : 'pt-1'}`}>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={track.isPlaying ? 'Pause audio' : 'Play audio'}
                title={track.isPlaying ? 'Pause audio (Shortcut: Space)' : 'Play audio (Shortcut: Space)'}
                className="w-9 h-9 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center transition duration-150 active:scale-95 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
              >
                {track.isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleAnimation}
                disabled={isRecordingVideo}
                aria-pressed={animationPaused}
                aria-label={animationPaused ? 'Resume animation' : 'Pause animation'}
                title={
                  isRecordingVideo
                    ? 'Animation stays active while recording video'
                    : animationPaused
                      ? 'Resume 3D animation (Shortcut: P)'
                      : 'Pause 3D animation to save battery (Shortcut: P)'
                }
                className={`min-h-9 px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition duration-150 active:scale-95 cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                  animationPaused
                    ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                    : 'bg-slate-900/60 hover:bg-slate-800 border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {animationPaused ? (
                  <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                ) : (
                  <Pause className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                )}
                <span>{animationPaused ? 'Anim Paused' : 'Anim'}</span>
              </button>

              <label className="flex items-center gap-2 bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-800 min-h-9">
                <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="sr-only">Volume</span>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="subspace-range w-14 sm:w-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                />
              </label>

              {isMinimized && (
                <div className="flex flex-col min-w-0 pl-1">
                  <span className="truncate text-[11px] sm:text-xs font-semibold text-white max-w-[100px] sm:max-w-[160px] md:max-w-[200px]">
                    {track.title}
                  </span>
                  <span className="text-[10px] sm:text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap">
                    {formatTime(track.currentTime)} / {formatTime(track.duration)}
                  </span>
                </div>
              )}
            </div>

            <div className="hidden lg:flex items-center justify-center bg-slate-950/70 px-3 py-1 rounded-lg border border-slate-800/80">
              <canvas
                ref={spectrumCanvasRef}
                width={132}
                height={24}
                aria-label="Live frequency spectrum"
                className="w-[132px] h-[24px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <label
                className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-800 min-h-9"
                title={`Audio reactivity sensitivity for ${activeEnvLabel} · Double-click slider to reset`}
              >
                <span className="text-slate-400 font-sans whitespace-nowrap">Sens</span>
                <input
                  type="range"
                  aria-label={`Audio reactivity sensitivity for ${activeEnvLabel}`}
                  title={`Double-click to reset to default (${DEFAULT_EFFECT_SENSITIVITY.toFixed(1)}x)`}
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={sensitivity}
                  onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSensitivityChange(DEFAULT_EFFECT_SENSITIVITY);
                  }}
                  className="subspace-range w-14 sm:w-16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                />
              </label>

              {track.sourceType === 'user' && (
                <button
                  type="button"
                  onClick={onPlayDemo}
                  title="Switch to the procedural demo synth"
                  className="min-h-9 px-2.5 py-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer border border-slate-800 hover:border-slate-700 transition flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                >
                  <Music className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                  <span>Demo</span>
                </button>
              )}

              <label
                className="min-h-9 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 text-cyan-100 cursor-pointer border border-slate-700/80 transition flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-cyan-300"
                title="Load a local audio file"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Load Audio</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

