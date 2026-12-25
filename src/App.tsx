import { Compass, Cpu, Disc3, Eye, EyeOff, Layers, Maximize2, Minimize2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from './audio/AudioEngine';
import { buildAutoTimelineFromStructure } from './audio/audioStructureAnalyzer';
import { AudioMarkerModal } from './components/AudioMarkerModal';
import { ControlDock } from './components/ControlDock';
import { DragDropOverlay } from './components/DragDropOverlay';
import { MazeDemoModal } from './components/MazeDemoModal';
import { SubspaceCanvas } from './components/SubspaceCanvas';
import { VectorBuilderModal } from './components/VectorBuilderModal';
import { VirtualDjOverlay } from './components/VirtualDjOverlay';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import {
  resolveExportSize,
  VideoExporter,
  type VideoExportFps,
  type VideoExportMode,
  type VideoExportResolution,
  type VideoExportSize,
} from './export/VideoExporter';
import { detectGpuProfile } from './graphics/detectGpuProfile';
import { decodeMilkdropPresetFile } from './graphics/milkdropPresetDecoder';
import { type BeatInterval } from './components/WaveformProgress';
import {
  cloneTimelineEffectClip,
  createDefaultEnvironmentSettings,
  EFFECT_TRACK_META,
  EFFECT_TRACK_ORDER,
  getActiveEffectLayers,
  getEnabledClipPostFxKeys,
  resolveActiveEnvironment,
  type AudioCueMarker,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type EffectLayerKey,
  type EnvironmentSettingsMap,
  type GpuProfile,
  type JourneyMode,
  type TimelineEffectClip,
  type TimelineTrack,
  type TrackStatus,
  type VectorModelDefinition,
  type VisualCueMode,
  type VisualState,
  type VisualizerProjectFile,
} from './types/visualizer';

const MILKDROP_FAVOURITES_STORAGE_KEY = 'subspace_milkdrop_favourites';
const VALID_BEAT_INTERVALS = new Set<BeatInterval>([1, 2, 4, 8, 16, 32]);
const VALID_VIDEO_RESOLUTIONS = new Set<VideoExportResolution>([
  'viewport',
  '720p',
  '1080p',
  '4k',
]);

const DEMO_TRACK_TITLE = 'Procedural Progressive Trance Journey';

const MIN_EFFECT_CLIP_SPAN = 0.25;

function createNextTimelineTrack(existingTracks: TimelineTrack[]): TimelineTrack {
  let num = existingTracks.length + 1;
  const usedNames = new Set(existingTracks.map((t) => t.name));
  while (usedNames.has(`FX ${num}`)) {
    num++;
  }
  return {
    id: `nle-trk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `FX ${num}`,
  };
}

function insertEffectClipInTrack(
  clips: TimelineEffectClip[],
  trackId: string,
  effectKey: EffectLayerKey,
  targetPercent: number,
  requireAtTarget = true,
): TimelineEffectClip[] | null {
  const laneClips = clips
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => a.start - b.start);

  const gaps: { start: number; end: number; size: number }[] = [];
  if (laneClips.length === 0) {
    gaps.push({ start: 0, end: 100, size: 100 });
  } else {
    if (laneClips[0].start >= MIN_EFFECT_CLIP_SPAN) {
      gaps.push({ start: 0, end: laneClips[0].start, size: laneClips[0].start });
    }
    for (let i = 0; i < laneClips.length - 1; i++) {
      const gStart = laneClips[i].end;
      const gEnd = laneClips[i + 1].start;
      if (gEnd - gStart >= MIN_EFFECT_CLIP_SPAN) {
        gaps.push({ start: gStart, end: gEnd, size: gEnd - gStart });
      }
    }
    const lastEnd = laneClips[laneClips.length - 1].end;
    if (100 - lastEnd >= MIN_EFFECT_CLIP_SPAN) {
      gaps.push({ start: lastEnd, end: 100, size: 100 - lastEnd });
    }
  }

  if (gaps.length === 0) return null;

  const clampedTarget = Math.max(0, Math.min(100, targetPercent));
  const targetGap = gaps.find((g) => clampedTarget >= g.start && clampedTarget <= g.end);
  if (requireAtTarget && !targetGap) {
    return null;
  }
  const chosenGap =
    targetGap ??
    gaps.reduce((best, g) => (g.size > best.size ? g : best), gaps[0]);

  const desiredWidth = Math.min(20, chosenGap.size);
  let start =
    clampedTarget >= chosenGap.start && clampedTarget <= chosenGap.end
      ? clampedTarget - desiredWidth * 0.25
      : chosenGap.start;
  start = Math.max(chosenGap.start, Math.min(chosenGap.end - desiredWidth, start));
  start = Math.round(start * 100) / 100;
  const end =
    Math.round(Math.min(chosenGap.end, start + Math.max(MIN_EFFECT_CLIP_SPAN, desiredWidth)) * 100) /
    100;

  if (end - start < MIN_EFFECT_CLIP_SPAN - 1e-6) return null;

  const newClip: TimelineEffectClip = {
    id: `fx-${effectKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    trackId,
    effectKey,
    start,
    end,
  };

  return [...clips, newClip].sort((a, b) => a.start - b.start);
}



export default function App() {
  const audioEngineRef = useRef<AudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new AudioEngine();
  }
  const audioEngine = audioEngineRef.current;

  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const visualizerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoExporterRef = useRef<VideoExporter | null>(null);
  const pendingFullExportStopRef = useRef<boolean>(false);
  const isStartingExportRef = useRef<boolean>(false);
  const promptAudioInputRef = useRef<HTMLInputElement | null>(null);
  const autoAudioInputRef = useRef<HTMLInputElement | null>(null);

  const [gpuProfile] = useState<GpuProfile>(() => detectGpuProfile());
  const [environmentSettings, setEnvironmentSettings] = useState<EnvironmentSettingsMap>(() =>
    createDefaultEnvironmentSettings(gpuProfile.recommendedEffects),
  );

  const [visualState, setVisualState] = useState<VisualState>('BREAKDOWN');
  const [journeyMode, setJourneyMode] = useState<JourneyMode>('tunnel');
  const [cueMode, setCueMode] = useState<VisualCueMode>('timeline');
  const [tracks, setTracks] = useState<TimelineTrack[]>([]);
  const [effectClips, setEffectClips] = useState<TimelineEffectClip[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [volume, setVolume] = useState<number>(0.85);
  const [animationPaused, setAnimationPaused] = useState<boolean>(false);
  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  });
  const [immersiveFallback, setImmersiveFallback] = useState<boolean>(false);
  const [showGpuIndicator, setShowGpuIndicator] = useState<boolean>(false);
  const [showActiveEffects, setShowActiveEffects] = useState<boolean>(false);
  const [newlyStartedEffects, setNewlyStartedEffects] = useState<string[]>([]);
  const prevRunningEffectIdsRef = useRef<Set<string>>(new Set());
  const newlyStartedTimersRef = useRef<Record<string, number>>({});
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [customVectorModels, setCustomVectorModels] = useState<VectorModelDefinition[]>([]);
  const [customMilkdropPresets, setCustomMilkdropPresets] = useState<CustomMilkdropPreset[]>([]);
  const [customFractalImages, setCustomFractalImages] = useState<CustomFractalImage[]>([]);
  const [milkdropFavouriteIds, setMilkdropFavouriteIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(MILKDROP_FAVOURITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const [vectorBuilderOpen, setVectorBuilderOpen] = useState<boolean>(false);
  const [vectorBuilderModelId, setVectorBuilderModelId] = useState<string | undefined>(undefined);
  const [audioMarkers, setAudioMarkers] = useState<AudioCueMarker[]>([]);
  const [markerModalOpen, setMarkerModalOpen] = useState<boolean>(false);
  const [mazeDemoOpen, setMazeDemoOpen] = useState<boolean>(false);
  const [virtualDjOpen, setVirtualDjOpen] = useState<boolean>(false);
  const [showWelcome, setShowWelcome] = useState<boolean>(true);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [autoConfigModalOpen, setAutoConfigModalOpen] = useState<boolean>(false);
  const [autoRandomness, setAutoRandomness] = useState<number>(0.55);
  const [autoTrackCount, setAutoTrackCount] = useState<1 | 2 | 3 | 4>(4);
  const [autoAllowCompleteGaps, setAutoAllowCompleteGaps] = useState<boolean>(false);
  const [snapToBeats, setSnapToBeats] = useState<boolean>(true);
  const [beatInterval, setBeatInterval] = useState<BeatInterval>(4);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [autoAudioPromptOpen, setAutoAudioPromptOpen] = useState<boolean>(false);
  const [pendingAutoPopulate, setPendingAutoPopulate] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadAudioPrompt, setLoadAudioPrompt] = useState<{ trackTitle?: string } | null>(null);
  const [isRecordingVideo, setIsRecordingVideo] = useState<boolean>(false);
  const [videoExportMode, setVideoExportMode] = useState<VideoExportMode>('full');
  const [exportFps, setExportFps] = useState<VideoExportFps>(30);
  const [exportResolution, setExportResolution] = useState<VideoExportResolution>('1080p');
  const [videoExportElapsed, setVideoExportElapsed] = useState<number>(0);
  const [activeExportSize, setActiveExportSize] = useState<VideoExportSize | null>(null);
  const [viewportSize, setViewportSize] = useState<VideoExportSize>(() => {
    const dpr = gpuProfile.isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    return {
      width: Math.round(window.innerWidth * dpr),
      height: Math.round(window.innerHeight * dpr),
    };
  });

  const [track, setTrack] = useState<TrackStatus>({
    sourceType: null,
    title: 'No Track Loaded',
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    isLiveLoop: false,
    waveformPeaks: [],
    waveformEnvelope: undefined,
    isAnalyzingWaveform: false,
    beatMarkers: [],
    detectedBpm: undefined,
    audioSections: undefined,
    detectedMarkers: [],
  });

  useEffect(() => {
    audioEngine.updateCallbacks({
      onVisualStateChange: (nextState) => {
        setVisualState(nextState);
      },
      onCueJourneyModeChange: (nextMode) => {
        setJourneyMode(nextMode);
      },
      onPlaybackChange: (isPlaying) => {
        setTrack((prev) => ({ ...prev, isPlaying }));
      },
      onTrackLoaded: ({
        sourceType,
        title,
        duration,
        isLiveLoop,
        waveformPeaks,
        waveformEnvelope,
        isAnalyzingWaveform,
        beatMarkers,
        detectedBpm,
        audioSections,
        detectedMarkers,
      }) => {
        setShowWelcome(false);
        setErrorMessage(null);
        setTrack((prev) => ({
          ...prev,
          sourceType,
          title,
          duration,
          currentTime: 0,
          isLiveLoop,
          waveformPeaks,
          waveformEnvelope,
          isAnalyzingWaveform,
          beatMarkers: beatMarkers ?? [],
          detectedBpm,
          audioSections,
          detectedMarkers: detectedMarkers ?? [],
        }));
      },
      onWaveformReady: (
        peaks,
        beatMarkers,
        detectedBpm,
        waveformEnvelope,
        audioSections,
        detectedMarkers,
      ) => {
        setTrack((prev) => ({
          ...prev,
          waveformPeaks: peaks,
          waveformEnvelope: waveformEnvelope ?? prev.waveformEnvelope,
          isAnalyzingWaveform: false,
          beatMarkers: beatMarkers ?? [],
          detectedBpm,
          audioSections: audioSections ?? prev.audioSections,
          detectedMarkers: detectedMarkers ?? prev.detectedMarkers,
        }));
      },
      onTimeUpdate: (currentTime, duration) => {
        setTrack((prev) => ({
          ...prev,
          currentTime,
          duration,
        }));
      },
      onTrackEnded: () => {
        if (pendingFullExportStopRef.current) {
          pendingFullExportStopRef.current = false;
          videoExporterRef.current?.stop();
        }
      },
      onDemoLoopComplete: () => {
        if (pendingFullExportStopRef.current) {
          pendingFullExportStopRef.current = false;
          videoExporterRef.current?.stop();
          audioEngine.pause();
        }
      },
      onError: (message) => {
        setPendingAutoPopulate(false);
        setErrorMessage(message);
      },
    });
  }, [audioEngine]);

  const activeEnvironment = resolveActiveEnvironment(journeyMode, visualState);
  const activeSensitivity = environmentSettings[activeEnvironment].sensitivity;

  interface RunningEffectExtra {
    id: string;
    label: string;
    dotClass: string;
    textClass: string;
  }

  interface RunningEffectEntry {
    id: string;
    trackId?: string;
    clipId?: string;
    trackName?: string;
    effectKey: EffectLayerKey;
    extras: RunningEffectExtra[];
  }

  const runningEffects = useMemo<RunningEffectEntry[]>(() => {
    if (cueMode === 'auto') {
      return getActiveEffectLayers(environmentSettings[activeEnvironment].effects).map(
        (effectKey) => ({
          id: `auto:${effectKey}`,
          effectKey,
          extras: [],
        }),
      );
    }

    const pct =
      track.duration > 0
        ? Math.max(0, Math.min(100, (track.currentTime / track.duration) * 100))
        : 0;
    const entries: RunningEffectEntry[] = [];

    for (let t = 0; t < tracks.length; t++) {
      const lane = tracks[t];
      if (lane.muted) continue;
      for (let c = 0; c < effectClips.length; c++) {
        const clip = effectClips[c];
        if (clip.trackId !== lane.id || clip.muted) continue;
        if (pct >= clip.start && (pct < clip.end || (clip.end >= 99.9 && pct <= 100))) {
          const extras: RunningEffectExtra[] = [];
          const seenExtraIds = new Set<string>();
          const pushExtra = (extra: RunningEffectExtra) => {
            if (!seenExtraIds.has(extra.id)) {
              seenExtraIds.add(extra.id);
              extras.push(extra);
            }
          };

          for (const postFxKey of getEnabledClipPostFxKeys(clip.postFx)) {
            const postMeta = EFFECT_TRACK_META[postFxKey];
            pushExtra({
              id: `postfx:${postFxKey}`,
              label: postMeta.shortLabel,
              dotClass: postMeta.dotClass,
              textClass: postMeta.textClass,
            });
          }

          if (
            clip.effectKey === 'cityFlythrough' &&
            clip.cityCompanionEffect &&
            clip.cityCompanionEffect !== 'none'
          ) {
            const compMeta = EFFECT_TRACK_META[clip.cityCompanionEffect];
            pushExtra({
              id: `companion:${clip.cityCompanionEffect}`,
              label: compMeta.shortLabel,
              dotClass: compMeta.dotClass,
              textClass: compMeta.textClass,
            });
          }

          if (clip.effectKey === 'cityFlythrough' && clip.cityCloudSky) {
            pushExtra({
              id: 'toggle:cityCloudSky',
              label: 'Cloud Sky',
              dotClass: EFFECT_TRACK_META.cloudFlythrough.dotClass,
              textClass: EFFECT_TRACK_META.cloudFlythrough.textClass,
            });
          }

          if (clip.effectKey === 'cloudFlythrough' && clip.cloudCitySkyLink) {
            pushExtra({
              id: 'toggle:cloudCitySkyLink',
              label: 'City Sky Link',
              dotClass: EFFECT_TRACK_META.cityFlythrough.dotClass,
              textClass: EFFECT_TRACK_META.cityFlythrough.textClass,
            });
          }

          if (clip.effectKey === 'tunnel' && clip.tunnelWallRotation) {
            pushExtra({
              id: 'toggle:tunnelWallRotation',
              label: 'Wall Spin',
              dotClass: 'bg-cyan-300',
              textClass: 'text-cyan-200',
            });
          }

          if (clip.effectKey === 'plane3d' && clip.planeMirror) {
            pushExtra({
              id: 'toggle:planeMirror',
              label: 'Mirror',
              dotClass: 'bg-blue-300',
              textClass: 'text-blue-200',
            });
          }

          if (clip.effectKey === 'doomMaze' && clip.doomMazeWallColorCycle) {
            pushExtra({
              id: 'toggle:doomMazeWallColorCycle',
              label: 'Colour Cycle',
              dotClass: 'bg-amber-300',
              textClass: 'text-amber-200',
            });
          }

          if (clip.beatSync || clip.spikeBallBeatSync) {
            pushExtra({
              id: 'toggle:beatSync',
              label: 'Beat Sync',
              dotClass: 'bg-emerald-400',
              textClass: 'text-emerald-200',
            });
          }

          entries.push({
            id: `track:${lane.id}:${clip.id}`,
            trackId: lane.id,
            clipId: clip.id,
            trackName: lane.name,
            effectKey: clip.effectKey,
            extras,
          });
          break;
        }
      }
    }

    return entries;
  }, [
    activeEnvironment,
    cueMode,
    effectClips,
    environmentSettings,
    track.currentTime,
    track.duration,
    tracks,
  ]);

  useEffect(() => {
    const prevSet = prevRunningEffectIdsRef.current;
    const currentIds = runningEffects.map((entry) => entry.id);
    const startedNow = currentIds.filter((id) => !prevSet.has(id));
    const currentSet = new Set(currentIds);
    prevRunningEffectIdsRef.current = currentSet;

    // Immediately drop any effects that stopped running
    setNewlyStartedEffects((prev) => {
      const stillRunning = prev.filter((id) => currentSet.has(id));
      if (startedNow.length === 0) {
        return stillRunning.length === prev.length ? prev : stillRunning;
      }
      const next = [...stillRunning];
      for (const id of startedNow) {
        if (!next.includes(id)) next.push(id);
      }
      return next;
    });

    for (const id of startedNow) {
      const existingTimer = newlyStartedTimersRef.current[id];
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      newlyStartedTimersRef.current[id] = window.setTimeout(() => {
        delete newlyStartedTimersRef.current[id];
        setNewlyStartedEffects((prev) => prev.filter((k) => k !== id));
      }, 1500);
    }
  }, [runningEffects]);

  useEffect(() => {
    return () => {
      for (const timerId of Object.values(newlyStartedTimersRef.current)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const editingClip =
    editingClipId !== null ? effectClips.find((c) => c.id === editingClipId) ?? null : null;

  const handleEditRunningEffect = useCallback(
    (entry: RunningEffectEntry) => {
      if (!entry.clipId) return;
      if (entry.trackId) {
        setSelectedTrackId(entry.trackId);
        setSelectedTrackIds([entry.trackId]);
      }
      setDockCollapsed(false);
      setEditingClipId((prev) => (!dockCollapsed && prev === entry.clipId ? null : entry.clipId!));
    },
    [dockCollapsed],
  );

  useEffect(() => {
    audioEngine.setSensitivity(activeSensitivity);
  }, [audioEngine, activeSensitivity]);

  useEffect(() => {
    const mutedTrackIds = tracks.filter((t) => t.muted).map((t) => t.id);
    audioEngine.setVisualCueConfig(cueMode, effectClips, mutedTrackIds);
  }, [audioEngine, cueMode, effectClips, tracks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        MILKDROP_FAVOURITES_STORAGE_KEY,
        JSON.stringify(milkdropFavouriteIds),
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [milkdropFavouriteIds]);

  const handleToggleMilkdropFavourite = useCallback((presetId: string) => {
    setMilkdropFavouriteIds((prev) =>
      prev.includes(presetId)
        ? prev.filter((id) => id !== presetId)
        : [presetId, ...prev],
    );
  }, []);

  useEffect(() => {
    if (!isRecordingVideo) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setVideoExportElapsed((Date.now() - startedAt) / 1000);
    }, 250);
    return () => window.clearInterval(timer);
  }, [isRecordingVideo]);

  useEffect(() => {
    const syncViewportSize = () => {
      if (activeExportSize) return;
      const canvas = visualizerCanvasRef.current;
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        setViewportSize((prev) =>
          prev.width === canvas.width && prev.height === canvas.height
            ? prev
            : { width: canvas.width, height: canvas.height },
        );
      } else {
        const dpr = gpuProfile.isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.round(window.innerWidth * dpr);
        const height = Math.round(window.innerHeight * dpr);
        setViewportSize((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height },
        );
      }
    };

    const rafId = window.requestAnimationFrame(syncViewportSize);
    const handleResize = () => {
      window.requestAnimationFrame(syncViewportSize);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [activeExportSize, gpuProfile.isSoftware]);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      setIsNativeFullscreen(active);
      if (active) {
        setImmersiveFallback(false);
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const isFullscreen = isNativeFullscreen || immersiveFallback;

  const handleToggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    const activeNative = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    if (activeNative) {
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore exit errors
      }
      setImmersiveFallback(false);
      return;
    }

    if (immersiveFallback) {
      setImmersiveFallback(false);
      setHudVisible(true);
      return;
    }

    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        return;
      }
      if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
        return;
      }
    } catch {
      // Native fullscreen blocked or unsupported (e.g. iOS Safari or restricted iframe)
    }

    setImmersiveFallback(true);
    if (!mazeDemoOpen) {
      setHudVisible(false);
    }
    try {
      window.scrollTo(0, 1);
    } catch {
      // Ignore scroll errors
    }
  }, [immersiveFallback, mazeDemoOpen]);

  useEffect(() => {
    return () => {
      videoExporterRef.current?.cancel();
      audioEngine.dispose();
    };
  }, [audioEngine]);

  const handlePlayDemo = useCallback(() => {
    setErrorMessage(null);
    audioEngine.playDemoTrack();
  }, [audioEngine]);

  const handleFileSelected = useCallback(
    (file: File) => {
      setErrorMessage(null);
      setLoadAudioPrompt(null);
      audioEngine.loadUserAudioFile(file, false);
    },
    [audioEngine],
  );

  const handleImportMilkdropPresets = useCallback(
    async (files: FileList | File[], targetClipId?: string) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const imported: CustomMilkdropPreset[] = [];
      const errors: string[] = [];

      for (const file of fileArray) {
        try {
          const text = await file.text();
          const { preset } = decodeMilkdropPresetFile(file.name, text);
          imported.push(preset);
        } catch (err) {
          errors.push(
            err instanceof Error ? err.message : `Failed to decode "${file.name}".`,
          );
        }
      }

      if (imported.length > 0) {
        setCustomMilkdropPresets((prev) => [...imported, ...prev]);
        const firstPresetId = imported[0].id;
        setShowWelcome(false);

        if (targetClipId) {
          setEffectClips((prev) =>
            prev.map((c) =>
              c.id === targetClipId ? { ...c, milkdropPresetId: firstPresetId } : c,
            ),
          );
        } else {
          // Apply to an existing MilkDrop clip or create one on the timeline so dropped .milk presets show right away
          setEffectClips((prevClips) => {
            const existing = prevClips.find((c) => c.effectKey === 'milkdrop');
            if (existing) {
              setEditingClipId(existing.id);
              return prevClips.map((c) =>
                c.id === existing.id ? { ...c, milkdropPresetId: firstPresetId } : c,
              );
            }
            const nextTrack = createNextTimelineTrack(tracks);
            const newClip: TimelineEffectClip = {
              id: `fx-milkdrop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              trackId: nextTrack.id,
              effectKey: 'milkdrop',
              start: 0,
              end: 100,
              milkdropPresetId: firstPresetId,
              milkdropBlendMode: 'opaque',
            };
            setTracks((prevTracks) => [...prevTracks, nextTrack]);
            setSelectedTrackId(nextTrack.id);
            setSelectedTrackIds([nextTrack.id]);
            setCueMode('timeline');
            setEditingClipId(newClip.id);
            return [...prevClips, newClip];
          });
        }
      }

      if (errors.length > 0) {
        setErrorMessage(
          imported.length > 0
            ? `Imported ${imported.length} preset(s); skipped ${errors.length}: ${errors[0]}`
            : errors[0],
        );
      } else {
        setErrorMessage(null);
      }
    },
    [tracks],
  );

  const handleDeleteMilkdropPreset = useCallback((presetId: string) => {
    setCustomMilkdropPresets((prev) => prev.filter((p) => p.id !== presetId));
    setEffectClips((prev) =>
      prev.map((c) =>
        c.milkdropPresetId === presetId ? { ...c, milkdropPresetId: undefined } : c,
      ),
    );
  }, []);

  const handleImportFractalImages = useCallback(
    async (files: FileList | File[], targetClipId?: string) => {
      const fileArray = Array.from(files).filter(
        (f) =>
          f.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name),
      );
      if (fileArray.length === 0) return;

      const imported: CustomFractalImage[] = [];
      const errors: string[] = [];

      const readImageFile = (file: File): Promise<CustomFractalImage> =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
          reader.onload = () => {
            const rawUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!rawUrl) {
              reject(new Error(`Empty image data in "${file.name}".`));
              return;
            }
            const img = new Image();
            img.onerror = () => reject(new Error(`Unsupported image format: "${file.name}".`));
            img.onload = () => {
              const maxDim = 1536;
              let w = img.naturalWidth || 512;
              let h = img.naturalHeight || 512;
              let dataUrl = rawUrl;

              if (w > maxDim || h > maxDim) {
                const scale = maxDim / Math.max(w, h);
                w = Math.max(1, Math.round(w * scale));
                h = Math.max(1, Math.round(h * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(img, 0, 0, w, h);
                  try {
                    dataUrl = canvas.toDataURL('image/webp', 0.9);
                    if (!dataUrl.startsWith('data:image/webp')) {
                      dataUrl = canvas.toDataURL('image/jpeg', 0.9);
                    }
                  } catch {
                    dataUrl = rawUrl;
                  }
                }
              }

              const cleanName = file.name.replace(/\.[^/.]+$/, '').trim() || 'Fractal Image';
              resolve({
                id: `fimg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                name: cleanName,
                dataUrl,
                width: w,
                height: h,
              });
            };
            img.src = rawUrl;
          };
          reader.readAsDataURL(file);
        });

      for (const file of fileArray) {
        try {
          const item = await readImageFile(file);
          imported.push(item);
        } catch (err) {
          errors.push(
            err instanceof Error ? err.message : `Failed to load "${file.name}".`,
          );
        }
      }

      if (imported.length > 0) {
        setCustomFractalImages((prev) => [...imported, ...prev]);
        const firstImageId = imported[0].id;
        setShowWelcome(false);

        if (targetClipId) {
          setEffectClips((prev) =>
            prev.map((c) => {
              if (c.id !== targetClipId) return c;
              if (c.effectKey === 'tunnel' || c.effectKey === 'warpPortals') {
                return {
                  ...c,
                  solidTunnel: true,
                  tunnelTextureStyle: 'image',
                  tunnelImageId: firstImageId,
                };
              }
              return {
                ...c,
                imageWarpImageId: firstImageId,
                imageWarpAutoCycle: imported.length > 1 ? true : c.imageWarpAutoCycle,
              };
            }),
          );
        } else {
          setEffectClips((prevClips) => {
            const existing = prevClips.find((c) => c.effectKey === 'imageWarp');
            if (existing) {
              setEditingClipId(existing.id);
              return prevClips.map((c) =>
                c.id === existing.id
                  ? {
                      ...c,
                      imageWarpImageId: firstImageId,
                      imageWarpAutoCycle: imported.length > 1 ? true : c.imageWarpAutoCycle,
                    }
                  : c,
              );
            }
            const nextTrack = createNextTimelineTrack(tracks);
            const newClip: TimelineEffectClip = {
              id: `fx-imageWarp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              trackId: nextTrack.id,
              effectKey: 'imageWarp',
              start: 0,
              end: 100,
              imageWarpImageId: firstImageId,
              imageWarpMode: 'kaleidoscope',
              imageWarpColorMode: 'hueCycle',
              imageWarpBlendMode: 'lumaKey',
              imageWarpAutoCycle: imported.length > 1,
            };
            setTracks((prevTracks) => [...prevTracks, nextTrack]);
            setSelectedTrackId(nextTrack.id);
            setSelectedTrackIds([nextTrack.id]);
            setCueMode('timeline');
            setEditingClipId(newClip.id);
            return [...prevClips, newClip];
          });
        }
      }

      if (errors.length > 0) {
        setErrorMessage(
          imported.length > 0
            ? `Imported ${imported.length} image(s); skipped ${errors.length}: ${errors[0]}`
            : errors[0],
        );
      } else {
        setErrorMessage(null);
      }
    },
    [tracks],
  );

  const handleDeleteFractalImage = useCallback((imageId: string) => {
    setCustomFractalImages((prev) => prev.filter((img) => img.id !== imageId));
    setEffectClips((prev) =>
      prev.map((c) => {
        if (c.imageWarpImageId !== imageId && c.tunnelImageId !== imageId) return c;
        return {
          ...c,
          ...(c.imageWarpImageId === imageId ? { imageWarpImageId: undefined } : {}),
          ...(c.tunnelImageId === imageId ? { tunnelImageId: undefined } : {}),
        };
      }),
    );
  }, []);

  const handleTogglePlay = useCallback(() => {
    audioEngine.togglePlayback();
  }, [audioEngine]);

  const handleToggleAnimation = useCallback(() => {
    setAnimationPaused((prev) => !prev);
  }, []);

  const handleCloseEditor = useCallback(() => {
    setEditingClipId(null);
  }, []);

  const handleOpenClipOptions = useCallback((clipId: string) => {
    setEditingClipId((prev) => (prev === clipId ? null : clipId));
  }, []);

  const handleToggleDockCollapse = useCallback(() => {
    setDockCollapsed((prev) => {
      const next = !prev;
      if (next) {
        setEditingClipId(null);
      }
      return next;
    });
  }, []);

  const handleSeek = useCallback(
    (percent: number) => {
      audioEngine.seekPercent(percent);
    },
    [audioEngine],
  );

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      setVolume(nextVolume);
      audioEngine.setVolume(nextVolume);
    },
    [audioEngine],
  );

  const handleSensitivityChange = useCallback(
    (nextSensitivity: number) => {
      setEnvironmentSettings((prev) => ({
        ...prev,
        [activeEnvironment]: {
          ...prev[activeEnvironment],
          sensitivity: nextSensitivity,
        },
      }));
    },
    [activeEnvironment],
  );

  const handleTrackSensitivityChange = useCallback(
    (trackId: string, nextSensitivity: number) => {
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, sensitivity: nextSensitivity } : t)),
      );
    },
    [],
  );

  const handleCueModeChange = useCallback((nextMode: VisualCueMode) => {
    setCueMode(nextMode);
  }, []);

  const clearTimelineNow = useCallback(() => {
    setTracks([]);
    setEffectClips([]);
    setSelectedTrackId(null);
    setSelectedTrackIds([]);
    setEditingClipId(null);
    setCueMode('timeline');
    setConfirmClearAll(false);
  }, []);

  const handleClearTimeline = useCallback(() => {
    if (tracks.length > 0 || effectClips.length > 0) {
      setConfirmClearAll(true);
      return;
    }
    clearTimelineNow();
  }, [clearTimelineNow, effectClips.length, tracks.length]);

  const handleConfirmClearAll = useCallback(() => {
    clearTimelineNow();
  }, [clearTimelineNow]);

  const handleCancelClearAll = useCallback(() => {
    setConfirmClearAll(false);
  }, []);

  const populateAutoTimeline = useCallback(() => {
    const { tracks: autoTracks, clips: autoClips } = buildAutoTimelineFromStructure(
      track.audioSections,
      track.waveformPeaks,
      track.beatMarkers ?? [],
      gpuProfile.recommendedEffects,
      customVectorModels,
      audioMarkers,
      {
        randomness: autoRandomness,
        trackCount: autoTrackCount,
        allowCompleteGaps: autoAllowCompleteGaps,
        customMilkdropPresets,
        customFractalImages,
      },
    );
    setTracks(autoTracks);
    setEffectClips(autoClips);
    const firstId = autoTracks[0]?.id ?? null;
    setSelectedTrackId(firstId);
    setSelectedTrackIds(firstId ? [firstId] : []);
    setEditingClipId(null);
    setCueMode('timeline');
    setAutoConfigModalOpen(false);
    setShowWelcome(false);
  }, [
    audioMarkers,
    autoAllowCompleteGaps,
    autoRandomness,
    autoTrackCount,
    customFractalImages,
    customMilkdropPresets,
    customVectorModels,
    gpuProfile.recommendedEffects,
    track.audioSections,
    track.beatMarkers,
    track.waveformPeaks,
  ]);

  const handleAutoPopulateClick = useCallback(() => {
    if (track.sourceType === null) {
      setAutoAudioPromptOpen(true);
      return;
    }
    if (track.isAnalyzingWaveform) {
      setPendingAutoPopulate(true);
      return;
    }
    setAutoConfigModalOpen(true);
  }, [track.isAnalyzingWaveform, track.sourceType]);

  const handleAutoAlignFromMarkerModal = useCallback(() => {
    setMarkerModalOpen(false);
    if (track.sourceType === null) {
      setAutoAudioPromptOpen(true);
      return;
    }
    if (track.isAnalyzingWaveform) {
      setPendingAutoPopulate(true);
      return;
    }
    setAutoConfigModalOpen(true);
  }, [track.isAnalyzingWaveform, track.sourceType]);

  useEffect(() => {
    if (!pendingAutoPopulate) return;
    if (track.sourceType === null || track.isAnalyzingWaveform) return;
    setPendingAutoPopulate(false);
    setAutoConfigModalOpen(true);
  }, [pendingAutoPopulate, track.isAnalyzingWaveform, track.sourceType]);

  const handleAutoPromptFileSelected = useCallback(
    (file: File) => {
      setAutoAudioPromptOpen(false);
      setPendingAutoPopulate(true);
      handleFileSelected(file);
    },
    [handleFileSelected],
  );

  const handleAutoPromptUseDemo = useCallback(() => {
    setAutoAudioPromptOpen(false);
    setPendingAutoPopulate(true);
    handlePlayDemo();
  }, [handlePlayDemo]);

  const handleConfirmAutoGenerate = useCallback(() => {
    populateAutoTimeline();
  }, [populateAutoTimeline]);

  const handleCancelAutoConfig = useCallback(() => {
    setAutoConfigModalOpen(false);
  }, []);

  const handleSelectTrackLane = useCallback(
    (trackId: string, shiftKey = false) => {
      if (!shiftKey) {
        setSelectedTrackId(trackId);
        setSelectedTrackIds([trackId]);
        return;
      }

      setSelectedTrackIds((prev) => {
        const base =
          prev.length > 0 ? prev : selectedTrackId ? [selectedTrackId] : [];
        if (base.includes(trackId)) {
          if (base.length <= 1) {
            setSelectedTrackId(trackId);
            return base;
          }
          const next = base.filter((id) => id !== trackId);
          setSelectedTrackId((cur) => (cur === trackId ? next[next.length - 1] ?? null : cur));
          return next;
        }
        setSelectedTrackId(trackId);
        return [...base, trackId];
      });
    },
    [selectedTrackId],
  );

  const handleAddTrack = useCallback(() => {
    setTracks((prev) => {
      const nextTrack = createNextTimelineTrack(prev);
      setSelectedTrackId(nextTrack.id);
      setSelectedTrackIds([nextTrack.id]);
      return [nextTrack, ...prev];
    });
    setCueMode('timeline');
    setShowWelcome(false);
  }, []);

  const handleAddEffectClip = useCallback(
    (effectKey: EffectLayerKey) => {
      setShowWelcome(false);
      const playheadPct =
        track.duration > 0
          ? Math.min(100, Math.max(0, (track.currentTime / track.duration) * 100))
          : 0;

      if (tracks.length === 0) {
        const firstTrack = createNextTimelineTrack([]);
        const nextClips = insertEffectClipInTrack(effectClips, firstTrack.id, effectKey, playheadPct);
        setTracks([firstTrack]);
        setSelectedTrackId(firstTrack.id);
        setSelectedTrackIds([firstTrack.id]);
        if (nextClips) setEffectClips(nextClips);
        setCueMode('timeline');
        return;
      }

      const preferredTrack =
        tracks.find((t) => t.id === selectedTrackId) ?? tracks[tracks.length - 1];
      const nextOnPreferred = insertEffectClipInTrack(
        effectClips,
        preferredTrack.id,
        effectKey,
        playheadPct,
      );
      if (nextOnPreferred) {
        setSelectedTrackId(preferredTrack.id);
        setSelectedTrackIds([preferredTrack.id]);
        setEffectClips(nextOnPreferred);
        setCueMode('timeline');
        return;
      }

      for (const candidateTrack of tracks) {
        if (candidateTrack.id === preferredTrack.id) continue;
        const nextOnCandidate = insertEffectClipInTrack(
          effectClips,
          candidateTrack.id,
          effectKey,
          playheadPct,
        );
        if (nextOnCandidate) {
          setSelectedTrackId(candidateTrack.id);
          setSelectedTrackIds([candidateTrack.id]);
          setEffectClips(nextOnCandidate);
          setCueMode('timeline');
          return;
        }
      }

      const overflowTrack = createNextTimelineTrack(tracks);
      const nextOnOverflow = insertEffectClipInTrack(
        effectClips,
        overflowTrack.id,
        effectKey,
        playheadPct,
      );
      setTracks((prev) => [overflowTrack, ...prev]);
      setSelectedTrackId(overflowTrack.id);
      setSelectedTrackIds([overflowTrack.id]);
      if (nextOnOverflow) setEffectClips(nextOnOverflow);
      setCueMode('timeline');
    },
    [effectClips, selectedTrackId, track.currentTime, track.duration, tracks],
  );

  const handleAddEffectClipAt = useCallback(
    (trackId: string, effectKey: EffectLayerKey, percent: number) => {
      const nextOnTrack = insertEffectClipInTrack(
        effectClips,
        trackId,
        effectKey,
        percent,
        true,
      );
      if (nextOnTrack) {
        setSelectedTrackId(trackId);
        setSelectedTrackIds([trackId]);
        setEffectClips(nextOnTrack);
        setCueMode('timeline');
        return;
      }

      const overflowTrack = createNextTimelineTrack(tracks);
      const nextOnOverflow = insertEffectClipInTrack(
        effectClips,
        overflowTrack.id,
        effectKey,
        percent,
        true,
      );
      setTracks((prev) => [overflowTrack, ...prev]);
      setSelectedTrackId(overflowTrack.id);
      setSelectedTrackIds([overflowTrack.id]);
      if (nextOnOverflow) setEffectClips(nextOnOverflow);
      setCueMode('timeline');
    },
    [effectClips, tracks],
  );

  const handleMoveTrack = useCallback(
    (trackId: string, direction: 'up' | 'down') => {
      setTracks((prev) => {
        const idx = prev.findIndex((t) => t.id === trackId);
        if (idx === -1) return prev;

        const moveSet =
          selectedTrackIds.length > 1 && selectedTrackIds.includes(trackId)
            ? new Set(selectedTrackIds)
            : new Set([trackId]);

        const next = [...prev];
        if (direction === 'up') {
          if (moveSet.has(next[0].id)) return prev;
          for (let i = 1; i < next.length; i++) {
            if (moveSet.has(next[i].id) && !moveSet.has(next[i - 1].id)) {
              [next[i], next[i - 1]] = [next[i - 1], next[i]];
            }
          }
        } else {
          if (moveSet.has(next[next.length - 1].id)) return prev;
          for (let i = next.length - 2; i >= 0; i--) {
            if (moveSet.has(next[i].id) && !moveSet.has(next[i + 1].id)) {
              [next[i], next[i + 1]] = [next[i + 1], next[i]];
            }
          }
        }
        return next;
      });
    },
    [selectedTrackIds],
  );

  const handleEffectClipsChange = useCallback((nextClips: TimelineEffectClip[]) => {
    setEffectClips(nextClips);
    setEditingClipId((prev) => (prev && !nextClips.some((c) => c.id === prev) ? null : prev));
    setCueMode('timeline');
  }, []);

  const handleUpdateEffectClip = useCallback(
    (clipId: string, patch: Partial<TimelineEffectClip>) => {
      setEffectClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)));
      setCueMode('timeline');
    },
    [],
  );

  const handleResetEffectClip = useCallback((clipId: string) => {
    setEffectClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        return {
          id: c.id,
          trackId: c.trackId,
          effectKey: c.effectKey,
          start: c.start,
          end: c.end,
        };
      }),
    );
    setCueMode('timeline');
  }, []);

  const handleDeleteEffectClip = useCallback((clipId: string) => {
    setEffectClips((prev) => prev.filter((c) => c.id !== clipId));
    setEditingClipId((prev) => (prev === clipId ? null : prev));
    setCueMode('timeline');
  }, []);

  const handleDuplicateEffectClip = useCallback(
    (clipId: string) => {
      const target = effectClips.find((c) => c.id === clipId);
      if (!target) return;

      const span = Math.max(MIN_EFFECT_CLIP_SPAN, target.end - target.start);
      const newClipId = `fx-${target.effectKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const getLaneGaps = (laneTrackId: string) => {
        const laneClips = effectClips
          .filter((c) => c.trackId === laneTrackId)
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
      };

      const cloneWithRange = (
        destTrackId: string,
        nextStart: number,
        nextEnd: number,
      ): TimelineEffectClip =>
        cloneTimelineEffectClip(
          target,
          {
            id: newClipId,
            trackId: destTrackId,
            start: Math.round(nextStart * 10) / 10,
            end: Math.round(nextEnd * 10) / 10,
          },
          true,
        );

      const sameTrackGaps = getLaneGaps(target.trackId).filter((g) => g.size >= span - 0.05);
      const afterGap = sameTrackGaps.find(
        (g) => Math.abs(g.start - target.end) < 0.1 && g.end - target.end >= span - 0.05,
      );
      const beforeGap = sameTrackGaps.find(
        (g) => Math.abs(g.end - target.start) < 0.1 && target.start - g.start >= span - 0.05,
      );
      const anySameGap = sameTrackGaps[0];

      let duplicatedClip: TimelineEffectClip;
      let destTrackId = target.trackId;

      if (afterGap) {
        const s = target.end;
        const e = Math.min(afterGap.end, s + span);
        duplicatedClip = cloneWithRange(target.trackId, s, e);
      } else if (beforeGap) {
        const e = target.start;
        const s = Math.max(beforeGap.start, e - span);
        duplicatedClip = cloneWithRange(target.trackId, s, e);
      } else if (anySameGap) {
        const s = anySameGap.start;
        const e = Math.min(anySameGap.end, s + span);
        duplicatedClip = cloneWithRange(target.trackId, s, e);
      } else {
        const fittingOtherTrack = tracks.find(
          (t) =>
            t.id !== target.trackId &&
            !effectClips.some(
              (c) =>
                c.trackId === t.id &&
                c.start < target.end - 0.05 &&
                c.end > target.start + 0.05,
            ),
        );

        if (fittingOtherTrack) {
          destTrackId = fittingOtherTrack.id;
          duplicatedClip = cloneWithRange(destTrackId, target.start, target.end);
        } else {
          const newTrack = createNextTimelineTrack(tracks);
          destTrackId = newTrack.id;
          setTracks((prev) => [newTrack, ...prev]);
          duplicatedClip = cloneWithRange(destTrackId, target.start, target.end);
        }
      }

      setSelectedTrackId(destTrackId);
      setSelectedTrackIds([destTrackId]);
      setEffectClips((prev) => [...prev, duplicatedClip].sort((a, b) => a.start - b.start));
      setEditingClipId((prev) => (prev === clipId ? newClipId : prev));
      setCueMode('timeline');
    },
    [effectClips, tracks],
  );

  const handleSpanClipFullTrack = useCallback(
    (clipId: string) => {
      const target = effectClips.find((c) => c.id === clipId);
      if (!target) return;

      const hasOtherClipsOnTrack = effectClips.some(
        (c) => c.trackId === target.trackId && c.id !== clipId,
      );

      if (!hasOtherClipsOnTrack) {
        setEffectClips((prev) =>
          prev.map((c) => (c.id === clipId ? { ...c, start: 0, end: 100 } : c)),
        );
        setCueMode('timeline');
        return;
      }

      const emptyTrack = tracks.find(
        (t) => t.id !== target.trackId && !effectClips.some((c) => c.trackId === t.id),
      );
      if (emptyTrack) {
        setSelectedTrackId(emptyTrack.id);
        setSelectedTrackIds([emptyTrack.id]);
        setEffectClips((prev) =>
          prev.map((c) =>
            c.id === clipId ? { ...c, trackId: emptyTrack.id, start: 0, end: 100 } : c,
          ),
        );
        setCueMode('timeline');
        return;
      }

      const newTrack = createNextTimelineTrack(tracks);
      setTracks((prev) => [newTrack, ...prev]);
      setSelectedTrackId(newTrack.id);
      setSelectedTrackIds([newTrack.id]);
      setEffectClips((prev) =>
        prev.map((c) =>
          c.id === clipId ? { ...c, trackId: newTrack.id, start: 0, end: 100 } : c,
        ),
      );
      setCueMode('timeline');
    },
    [effectClips, tracks],
  );

  const handleToggleTrackMute = useCallback((trackId: string) => {
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)));
    setCueMode('timeline');
  }, []);

  const handleRemoveTrack = useCallback((trackId: string) => {
    setTracks((prev) => {
      const remainingTracks = prev.filter((t) => t.id !== trackId);
      setSelectedTrackId((cur) => (cur === trackId ? (remainingTracks[0]?.id ?? null) : cur));
      setSelectedTrackIds((cur) => {
        const next = cur.filter((id) => id !== trackId);
        if (next.length > 0) return next;
        return remainingTracks[0]?.id ? [remainingTracks[0].id] : [];
      });
      return remainingTracks;
    });
    setEffectClips((prev) => {
      const remaining = prev.filter((c) => c.trackId !== trackId);
      setEditingClipId((cur) => (cur && !remaining.some((c) => c.id === cur) ? null : cur));
      return remaining;
    });
  }, []);

  const handleAudioMarkersChange = useCallback((nextMarkers: AudioCueMarker[]) => {
    setAudioMarkers(nextMarkers);
    const validIds = new Set(nextMarkers.map((m) => m.id));
    setEffectClips((prev) => {
      let changed = false;
      const updated = prev.map((clip) => {
        if (!clip.markerTriggerIds || clip.markerTriggerIds.length === 0) return clip;
        const filtered = clip.markerTriggerIds.filter((id) => validIds.has(id));
        if (filtered.length === clip.markerTriggerIds.length) return clip;
        changed = true;
        return {
          ...clip,
          markerTriggerIds: filtered.length > 0 ? filtered : undefined,
          markerTriggerAction: filtered.length > 0 ? clip.markerTriggerAction : undefined,
        };
      });
      return changed ? updated : prev;
    });
  }, []);

  const handleOpenVectorBuilder = useCallback((modelId?: string) => {
    setVectorBuilderModelId(modelId);
    setVectorBuilderOpen(true);
  }, []);

  const handleSaveCustomVectorModel = useCallback((model: VectorModelDefinition) => {
    setCustomVectorModels((prev) => {
      const idx = prev.findIndex((m) => m.id === model.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = model;
        return next;
      }
      return [...prev, model];
    });
  }, []);

  const handleDeleteCustomVectorModel = useCallback((modelId: string) => {
    setCustomVectorModels((prev) => prev.filter((m) => m.id !== modelId));
  }, []);

  const handleApplyVectorModelToVisualizer = useCallback(
    (modelId: string) => {
      if (editingClip && editingClip.effectKey === 'vectorModels') {
        setEffectClips((prev) =>
          prev.map((c) =>
            c.id === editingClip.id ? { ...c, vectorModelId: modelId } : c,
          ),
        );
        setCueMode('timeline');
        return;
      }

      const newClipId = `fx-vectorModels-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTrack = createNextTimelineTrack(tracks);
      const newClip: TimelineEffectClip = {
        id: newClipId,
        trackId: newTrack.id,
        effectKey: 'vectorModels',
        start: 0,
        end: 100,
        vectorModelId: modelId,
        vectorMotionMode: 'fly',
      };
      setTracks((prev) => [newTrack, ...prev]);
      setSelectedTrackId(newTrack.id);
      setSelectedTrackIds([newTrack.id]);
      setEffectClips((prev) => [...prev, newClip]);
      setEditingClipId(newClipId);
      setCueMode('timeline');
    },
    [editingClip, tracks],
  );

  const handleExportProject = useCallback(() => {
    const project: VisualizerProjectFile = {
      version: 2,
      savedAt: new Date().toISOString(),
      trackTitle: track.title,
      cueMode,
      journeyMode,
      volume,
      environmentSettings,
      tracks,
      effectClips: effectClips.map((c) => cloneTimelineEffectClip(c)),
      vectorModels: customVectorModels.length > 0 ? customVectorModels : undefined,
      milkdropPresets: customMilkdropPresets.length > 0 ? customMilkdropPresets : undefined,
      milkdropFavouriteIds:
        milkdropFavouriteIds.length > 0 ? [...milkdropFavouriteIds] : undefined,
      fractalImages: customFractalImages.length > 0 ? customFractalImages : undefined,
      cueMarkers: audioMarkers.length > 0 ? audioMarkers : undefined,
      autoTimelineConfig: {
        randomness: autoRandomness,
        trackCount: autoTrackCount,
        allowCompleteGaps: autoAllowCompleteGaps,
      },
      timelineSettings: {
        snapToBeats,
        beatInterval,
        zoom: timelineZoom,
      },
      videoExportSettings: {
        fps: exportFps,
        resolution: exportResolution,
        mode: videoExportMode,
      },
    };

    const slug = (track.title || 'subspace-project')
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'subspace-project';

    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [
    audioMarkers,
    autoAllowCompleteGaps,
    autoRandomness,
    autoTrackCount,
    beatInterval,
    cueMode,
    customFractalImages,
    customMilkdropPresets,
    customVectorModels,
    effectClips,
    environmentSettings,
    exportFps,
    exportResolution,
    journeyMode,
    milkdropFavouriteIds,
    snapToBeats,
    timelineZoom,
    track.title,
    tracks,
    videoExportMode,
    volume,
  ]);

  const handleImportProject = useCallback(
    async (file: File) => {
      try {
        const raw = await file.text();
        const parsed = JSON.parse(raw) as Partial<VisualizerProjectFile>;
        if (!parsed || typeof parsed !== 'object' || (parsed.version !== 1 && parsed.version !== 2)) {
          setErrorMessage('Invalid project file: unsupported format or version.');
          return;
        }

        const validKeys = new Set<EffectLayerKey>(EFFECT_TRACK_ORDER);
        let nextTracks: TimelineTrack[] = [];
        let nextClips: TimelineEffectClip[] = [];

        if (Array.isArray(parsed.tracks)) {
          nextTracks = parsed.tracks
            .filter(
              (t): t is TimelineTrack =>
                Boolean(t) && typeof t.id === 'string' && typeof t.name === 'string',
            )
            .map((t) => ({
              id: t.id,
              name: t.name,
              muted: Boolean(t.muted),
              sensitivity:
                typeof t.sensitivity === 'number' && Number.isFinite(t.sensitivity)
                  ? Math.max(0.5, Math.min(2.5, t.sensitivity))
                  : undefined,
            }));

          const validTrackIds = new Set(nextTracks.map((t) => t.id));
          nextClips = Array.isArray(parsed.effectClips)
            ? parsed.effectClips
                .filter(
                  (c): c is TimelineEffectClip =>
                    Boolean(c) &&
                    typeof c.id === 'string' &&
                    typeof c.trackId === 'string' &&
                    validKeys.has(c.effectKey) &&
                    typeof c.start === 'number' &&
                    typeof c.end === 'number' &&
                    c.end > c.start,
                )
                .map((c) => cloneTimelineEffectClip(c))
            : [];

          for (const clip of nextClips) {
            if (!validTrackIds.has(clip.trackId)) {
              const fallbackTrack = createNextTimelineTrack(nextTracks);
              fallbackTrack.id = clip.trackId;
              nextTracks.push(fallbackTrack);
              validTrackIds.add(clip.trackId);
            }
          }
        } else {
          // Backward-compatible import of v1 per-effect-key tracks
          const legacyTracks = Array.isArray(parsed.effectTracks)
            ? parsed.effectTracks.filter((k): k is EffectLayerKey =>
                validKeys.has(k as EffectLayerKey),
              )
            : [];
          const legacyMuted = new Set(
            Array.isArray(parsed.mutedEffectTracks) ? parsed.mutedEffectTracks : [],
          );
          const legacySens = parsed.effectSensitivities ?? {};
          const keyToTrackId = new Map<EffectLayerKey, string>();

          legacyTracks.forEach((effectKey, index) => {
            const trackId = `nle-trk-import-${index}-${effectKey}`;
            keyToTrackId.set(effectKey, trackId);
            const rawSens = legacySens[effectKey];
            nextTracks.push({
              id: trackId,
              name: `FX ${legacyTracks.length - index}`,
              muted: legacyMuted.has(effectKey),
              sensitivity:
                typeof rawSens === 'number' && Number.isFinite(rawSens)
                  ? Math.max(0.5, Math.min(2.5, rawSens))
                  : undefined,
            });
          });

          const rawClips = Array.isArray(parsed.effectClips) ? parsed.effectClips : [];
          for (const c of rawClips) {
            if (
              !c ||
              typeof c.id !== 'string' ||
              !validKeys.has(c.effectKey) ||
              typeof c.start !== 'number' ||
              typeof c.end !== 'number' ||
              c.end <= c.start
            ) {
              continue;
            }
            let trackId = keyToTrackId.get(c.effectKey);
            if (!trackId) {
              const created = createNextTimelineTrack(nextTracks);
              trackId = created.id;
              keyToTrackId.set(c.effectKey, trackId);
              nextTracks.push(created);
            }
            nextClips.push(cloneTimelineEffectClip(c, { trackId }));
          }
        }

        const defaults = createDefaultEnvironmentSettings(gpuProfile.recommendedEffects);
        const importedEnvs = parsed.environmentSettings;
        const nextEnvs: EnvironmentSettingsMap = {
          tunnel: {
            ...defaults.tunnel,
            ...(importedEnvs?.tunnel ?? {}),
            effects: {
              ...defaults.tunnel.effects,
              ...(importedEnvs?.tunnel?.effects ?? {}),
            },
          },
          universe: {
            ...defaults.universe,
            ...(importedEnvs?.universe ?? {}),
            effects: {
              ...defaults.universe.effects,
              ...(importedEnvs?.universe?.effects ?? {}),
            },
          },
          starfield: {
            ...defaults.starfield,
            ...(importedEnvs?.starfield ?? {}),
            effects: {
              ...defaults.starfield.effects,
              ...(importedEnvs?.starfield?.effects ?? {}),
            },
          },
        };

        setEnvironmentSettings(nextEnvs);
        setTracks(nextTracks);
        setEffectClips(nextClips);
        setCustomVectorModels(
          Array.isArray(parsed.vectorModels)
            ? parsed.vectorModels.filter(
                (m): m is VectorModelDefinition =>
                  Boolean(m) &&
                  typeof m.id === 'string' &&
                  typeof m.name === 'string' &&
                  Array.isArray(m.parts),
              )
            : [],
        );
        setCustomMilkdropPresets(
          Array.isArray(parsed.milkdropPresets)
            ? parsed.milkdropPresets.filter(
                (p): p is CustomMilkdropPreset =>
                  Boolean(p) &&
                  typeof p.id === 'string' &&
                  typeof p.name === 'string' &&
                  Boolean(p.data && typeof p.data === 'object' && p.data.baseVals),
              )
            : [],
        );
        if (Array.isArray(parsed.milkdropFavouriteIds)) {
          const validFavs = Array.from(
            new Set(
              parsed.milkdropFavouriteIds.filter(
                (id): id is string => typeof id === 'string' && id.trim().length > 0,
              ),
            ),
          );
          setMilkdropFavouriteIds(validFavs);
        }
        setCustomFractalImages(
          Array.isArray(parsed.fractalImages)
            ? parsed.fractalImages.filter(
                (img): img is CustomFractalImage =>
                  Boolean(img) &&
                  typeof img.id === 'string' &&
                  typeof img.name === 'string' &&
                  typeof img.dataUrl === 'string' &&
                  img.dataUrl.startsWith('data:image/'),
              )
            : [],
        );
        setAudioMarkers(
          Array.isArray(parsed.cueMarkers)
            ? parsed.cueMarkers
                .filter(
                  (m): m is AudioCueMarker =>
                    Boolean(m) &&
                    typeof m.id === 'string' &&
                    typeof m.percent === 'number' &&
                    Number.isFinite(m.percent),
                )
                .map((m) => ({
                  id: m.id,
                  percent: Math.max(0, Math.min(100, Math.round(m.percent * 100) / 100)),
                  kind: m.kind,
                  trigger:
                    m.trigger === 'glenzPulse' ||
                    m.trigger === 'fractalPulse' ||
                    m.trigger === 'pulseAll' ||
                    m.trigger === 'tunnelReverse' ||
                    m.trigger === 'tunnelTurn'
                      ? m.trigger
                      : undefined,
                  label: typeof m.label === 'string' ? m.label : undefined,
                }))
                .sort((a, b) => a.percent - b.percent)
            : [],
        );

        if (parsed.journeyMode === 'tunnel' || parsed.journeyMode === 'starfield') {
          setJourneyMode(parsed.journeyMode);
        }
        if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
          const nextVol = Math.max(0, Math.min(1, parsed.volume));
          setVolume(nextVol);
          audioEngine.setVolume(nextVol);
        }
        if (parsed.autoTimelineConfig && typeof parsed.autoTimelineConfig === 'object') {
          const cfg = parsed.autoTimelineConfig;
          if (typeof cfg.randomness === 'number' && Number.isFinite(cfg.randomness)) {
            setAutoRandomness(Math.max(0, Math.min(1, cfg.randomness)));
          }
          if (
            cfg.trackCount === 1 ||
            cfg.trackCount === 2 ||
            cfg.trackCount === 3 ||
            cfg.trackCount === 4
          ) {
            setAutoTrackCount(cfg.trackCount);
          }
          if (typeof cfg.allowCompleteGaps === 'boolean') {
            setAutoAllowCompleteGaps(cfg.allowCompleteGaps);
          }
        }
        if (parsed.timelineSettings && typeof parsed.timelineSettings === 'object') {
          const ts = parsed.timelineSettings;
          if (typeof ts.snapToBeats === 'boolean') {
            setSnapToBeats(ts.snapToBeats);
          }
          if (VALID_BEAT_INTERVALS.has(ts.beatInterval as BeatInterval)) {
            setBeatInterval(ts.beatInterval as BeatInterval);
          }
          if (typeof ts.zoom === 'number' && Number.isFinite(ts.zoom)) {
            setTimelineZoom(Math.max(1, Math.min(32, ts.zoom)));
          }
        }
        if (parsed.videoExportSettings && typeof parsed.videoExportSettings === 'object') {
          const ves = parsed.videoExportSettings;
          if (ves.fps === 30 || ves.fps === 60) {
            setExportFps(ves.fps);
          }
          if (VALID_VIDEO_RESOLUTIONS.has(ves.resolution as VideoExportResolution)) {
            setExportResolution(ves.resolution as VideoExportResolution);
          }
          if (ves.mode === 'full' || ves.mode === 'live') {
            setVideoExportMode(ves.mode);
          }
        }

        const firstImportedTrackId = nextTracks[0]?.id ?? null;
        setSelectedTrackId(firstImportedTrackId);
        setSelectedTrackIds(firstImportedTrackId ? [firstImportedTrackId] : []);
        setCueMode(parsed.cueMode === 'auto' ? 'auto' : 'timeline');
        setEditingClipId(null);
        setShowWelcome(false);
        setErrorMessage(null);
        const importedTrackTitle =
          typeof parsed.trackTitle === 'string' &&
          parsed.trackTitle.trim() &&
          parsed.trackTitle !== 'No Track Loaded'
            ? parsed.trackTitle.trim()
            : undefined;
        setLoadAudioPrompt({ trackTitle: importedTrackTitle });
      } catch {
        setErrorMessage('Could not load project file: invalid JSON.');
      }
    },
    [audioEngine, gpuProfile.recommendedEffects],
  );

  const resetVideoExportState = useCallback(() => {
    pendingFullExportStopRef.current = false;
    isStartingExportRef.current = false;
    videoExporterRef.current = null;
    setIsRecordingVideo(false);
    setVideoExportElapsed(0);
    setActiveExportSize(null);
  }, []);

  const handleStopVideoExport = useCallback(() => {
    pendingFullExportStopRef.current = false;
    isStartingExportRef.current = false;
    videoExporterRef.current?.stop();
  }, []);

  const handleCancelVideoExport = useCallback(() => {
    videoExporterRef.current?.cancel();
    resetVideoExportState();
  }, [resetVideoExportState]);

  const handleStartVideoExport = useCallback(
    (mode: VideoExportMode, fps: VideoExportFps, resolution: VideoExportResolution) => {
      if (isRecordingVideo || isStartingExportRef.current) return;
      const canvas = visualizerCanvasRef.current;
      if (!canvas || !VideoExporter.isSupported(canvas)) {
        setErrorMessage('Video export is not supported in this browser.');
        return;
      }

      setErrorMessage(null);
      setAnimationPaused(false);
      isStartingExportRef.current = true;
      const targetSize = resolveExportSize(resolution);
      setActiveExportSize(targetSize);

      const beginCapture = () => {
        if (!isStartingExportRef.current) return;
        const activeCanvas = visualizerCanvasRef.current;
        if (!activeCanvas) {
          resetVideoExportState();
          return;
        }

        if (!track.sourceType) {
          audioEngine.playDemoTrack();
        } else if (mode === 'full') {
          audioEngine.seekPercent(0);
          if (!audioEngine.getIsPlaying()) {
            audioEngine.play();
          }
        } else if (!audioEngine.getIsPlaying()) {
          audioEngine.play();
        }

        const audioStream = audioEngine.getAudioCaptureStream();
        const exporter = new VideoExporter();
        pendingFullExportStopRef.current = mode === 'full';

        const started = exporter.start({
          canvas: activeCanvas,
          audioStream,
          fps,
          resolution,
          title: track.sourceType ? track.title : DEMO_TRACK_TITLE,
          onComplete: () => {
            resetVideoExportState();
          },
          onError: (message) => {
            resetVideoExportState();
            setErrorMessage(message);
          },
        });

        isStartingExportRef.current = false;
        if (started) {
          videoExporterRef.current = exporter;
          setVideoExportMode(mode);
          setVideoExportElapsed(0);
          setIsRecordingVideo(true);
        } else {
          resetVideoExportState();
        }
      };

      if (targetSize) {
        // Wait two frames so SubspaceCanvas commits and renders at the locked output dimensions before captureStream starts
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(beginCapture);
        });
      } else {
        beginCapture();
      }
    },
    [audioEngine, isRecordingVideo, resetVideoExportState, track.sourceType, track.title],
  );

  // Global keyboard shortcuts: H toggles HUD, Space toggles playback, P toggles animation
  useEffect(() => {
    if (markerModalOpen || mazeDemoOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName;
      if (
        tagName === 'INPUT' ||
        tagName === 'SELECT' ||
        tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.key === 'h' || event.key === 'H') {
        setHudVisible((prev) => !prev);
      } else if (event.key === 'p' || event.key === 'P') {
        setAnimationPaused((prev) => !prev);
      } else if (event.code === 'Space') {
        event.preventDefault();
        audioEngine.togglePlayback();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [audioEngine, markerModalOpen, mazeDemoOpen]);

  // Fullscreen drag-and-drop listeners
  useEffect(() => {
    let dragDepth = 0;

    const handleDragEnter = (event: DragEvent) => {
      event.preventDefault();
      dragDepth++;
      setIsDraggingFile(true);
    };
    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
    };
    const handleDragLeave = (event: DragEvent) => {
      event.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        setIsDraggingFile(false);
      }
    };
    const handleDrop = (event: DragEvent) => {
      event.preventDefault();
      dragDepth = 0;
      setIsDraggingFile(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;

      const milkFiles = files.filter((f) => f.name.toLowerCase().endsWith('.milk'));
      if (milkFiles.length > 0) {
        void handleImportMilkdropPresets(
          milkFiles,
          editingClip?.effectKey === 'milkdrop' ? editingClip.id : undefined,
        );
        return;
      }

      const imageFiles = files.filter(
        (f) =>
          f.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name),
      );
      if (imageFiles.length > 0) {
        void handleImportFractalImages(
          imageFiles,
          editingClip?.effectKey === 'imageWarp' ||
            editingClip?.effectKey === 'tunnel' ||
            editingClip?.effectKey === 'warpPortals'
            ? editingClip.id
            : undefined,
        );
        return;
      }

      const file = files[0];
      if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') {
        void file
          .text()
          .then((text) => {
            try {
              const parsed = JSON.parse(text) as Record<string, unknown>;
              if (parsed && typeof parsed === 'object' && 'baseVals' in parsed && !('version' in parsed)) {
                void handleImportMilkdropPresets(
                  [file],
                  editingClip?.effectKey === 'milkdrop' ? editingClip.id : undefined,
                );
                return;
              }
            } catch {
              // Let handleImportProject report invalid JSON cleanly
            }
            void handleImportProject(file);
          })
          .catch(() => {
            void handleImportProject(file);
          });
      } else {
        handleFileSelected(file);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [
    editingClip,
    handleFileSelected,
    handleImportFractalImages,
    handleImportMilkdropPresets,
    handleImportProject,
  ]);

  return (
    <main className="relative w-full h-dvh overflow-hidden select-none bg-[#030308]">
      {/* Isolated 3D WebGL Viewport */}
      <SubspaceCanvas
        audioEngine={audioEngine}
        trackTitle={track.title}
        journeyMode={journeyMode}
        environmentSettings={environmentSettings}
        cueMode={cueMode}
        tracks={tracks}
        effectClips={effectClips}
        audioMarkers={audioMarkers}
        customVectorModels={customVectorModels}
        customMilkdropPresets={customMilkdropPresets}
        customFractalImages={customFractalImages}
        gpuProfile={gpuProfile}
        paused={Boolean(
          !isRecordingVideo &&
            activeExportSize === null &&
            (animationPaused ||
              (!dockCollapsed && editingClip) ||
              vectorBuilderOpen ||
              markerModalOpen ||
              mazeDemoOpen ||
              virtualDjOpen),
        )}
        spectrumCanvasRef={spectrumCanvasRef}
        canvasRef={visualizerCanvasRef}
        exportResolution={activeExportSize}
      />

      {/* Drag & Drop Audio Overlay */}
      <DragDropOverlay visible={isDraggingFile} />

      {/* Main HUD Overlay */}
      <div
        className={`fixed inset-0 z-20 pointer-events-none flex flex-col justify-between gap-1.5 sm:gap-2 p-2 sm:p-6 overflow-hidden transition-opacity duration-200 ${
          hudVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 pointer-events-auto shrink-0">
          <div className="flex items-center gap-3 shrink-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-wider text-white whitespace-nowrap shrink-0">
              Subspace <span className="text-cyan-300 font-semibold">Express</span>
            </h1>

            <button
              type="button"
              onClick={() => {
                setShowWelcome(false);
                setMazeDemoOpen(true);
              }}
              title="Explore the walkable 3D Maze Demo (WASD + interactive effect screens)"
              className="hud-pill-surface px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 hover:bg-slate-800/90 text-xs font-medium text-slate-200 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              <Compass className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              <span className="sm:hidden">Maze</span>
              <span className="hidden sm:inline">3D Maze</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowWelcome(false);
                setVirtualDjOpen(true);
              }}
              aria-pressed={virtualDjOpen}
              title="Open 3D Robot DJ Stage (orbit 360° around the robot playing vinyl decks)"
              className={`hud-pill-surface px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                virtualDjOpen
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                  : 'hover:bg-slate-800/90 text-slate-200 hover:text-white'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              <span className="sm:hidden">DJ</span>
              <span className="hidden sm:inline">Robot DJ</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 min-w-0">
            {animationPaused && !isRecordingVideo && (
              <button
                type="button"
                onClick={handleToggleAnimation}
                title="3D animation paused to save battery — click or press P to resume"
                className="hud-pill-surface px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 border border-amber-400/45 text-xs font-medium text-amber-200 hover:border-amber-300 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <span>Anim Paused</span>
              </button>
            )}

            {showGpuIndicator && (
              <div
                aria-live="polite"
                title={`GPU: ${gpuProfile.rendererName}\nVendor: ${gpuProfile.vendorName}\nTier: ${gpuProfile.tierLabel}\nWebGL: ${gpuProfile.webglVersion > 0 ? `v${gpuProfile.webglVersion}` : 'Unavailable'}\nMax Texture: ${gpuProfile.maxTextureSize}px`}
                className="hud-pill-surface px-2.5 py-1 rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0 max-w-[240px] sm:max-w-[300px]"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    gpuProfile.tier === 'high'
                      ? 'bg-emerald-400'
                      : gpuProfile.tier === 'mid'
                        ? 'bg-cyan-400'
                        : gpuProfile.tier === 'low'
                          ? 'bg-amber-400'
                          : 'bg-rose-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="flex flex-col leading-tight min-w-0">
                  <span className="text-[11px] font-medium text-slate-100 truncate">
                    {gpuProfile.rendererName}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">
                    {gpuProfile.tierLabel}
                    {gpuProfile.webglVersion > 0 ? ` · WebGL ${gpuProfile.webglVersion}` : ''}
                  </span>
                </div>
              </div>
            )}

            <div className="hud-pill-surface inline-flex items-center rounded-lg divide-x divide-slate-800/90 overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setShowActiveEffects((prev) => !prev)}
                aria-pressed={showActiveEffects}
                title={showActiveEffects ? 'Hide Running Effects' : 'Show Running Effects'}
                aria-label={showActiveEffects ? 'Hide Running Effects' : 'Show Running Effects'}
                className={`min-w-9 min-h-9 p-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300 ${
                  showActiveEffects
                    ? 'bg-slate-800/90 text-cyan-300'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setShowGpuIndicator((prev) => !prev)}
                aria-pressed={showGpuIndicator}
                title={showGpuIndicator ? 'Hide GPU Indicator' : 'Show GPU Indicator'}
                aria-label={showGpuIndicator ? 'Hide GPU Indicator' : 'Show GPU Indicator'}
                className={`min-w-9 min-h-9 p-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300 ${
                  showGpuIndicator
                    ? 'bg-slate-800/90 text-cyan-300'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Cpu className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setHudVisible(false)}
                title="Hide HUD (Shortcut: H)"
                aria-label="Hide HUD"
                className="min-w-9 min-h-9 p-2 text-slate-300 hover:text-white hover:bg-slate-800/60 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300"
              >
                <Eye className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleToggleFullscreen();
                }}
                aria-pressed={isFullscreen}
                title={isFullscreen ? 'Exit Fullscreen (F11 / Esc)' : 'Enter Fullscreen (F11)'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className={`min-w-9 min-h-9 p-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300 ${
                  isFullscreen
                    ? 'bg-slate-800/90 text-cyan-300'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Live Running Effects Readout */}
        {showActiveEffects && (
          <div
            aria-live="polite"
            aria-label="Currently running effects"
            className="pointer-events-auto self-end w-fit min-w-[170px] max-w-[calc(100vw-1rem)] sm:max-w-[260px] max-h-[30dvh] sm:max-h-[45vh] overflow-y-auto hud-pill-surface rounded-xl border border-slate-700/60 p-2 flex flex-col gap-1 shrink-0"
          >
            {runningEffects.length === 0 ? (
              <div className="px-1.5 py-0.5 text-[11px] font-medium text-slate-400">
                No Active FX
              </div>
            ) : (
              runningEffects.map((entry) => {
                const meta = EFFECT_TRACK_META[entry.effectKey];
                const isStarting = newlyStartedEffects.includes(entry.id);
                const isEditing = Boolean(entry.clipId && editingClipId === entry.clipId && !dockCollapsed);
                const isClickable = Boolean(entry.clipId);
                const rowClassName = `w-full text-left rounded-lg px-2 py-1 border transition-all duration-300 ${
                  isEditing
                    ? 'border-cyan-400/90 bg-cyan-500/20 ring-1 ring-cyan-400/50'
                    : isStarting
                      ? 'border-cyan-300/90 bg-cyan-500/20 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                      : isClickable
                        ? 'border-slate-700/40 bg-slate-900/45 hover:border-cyan-400/60 hover:bg-slate-800/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-300'
                        : 'border-slate-700/40 bg-slate-900/45'
                }`;
                const content = (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                          {isStarting && (
                            <span
                              className={`absolute inline-flex h-full w-full rounded-sm opacity-80 animate-ping ${meta.dotClass}`}
                            />
                          )}
                          <span className={`relative inline-flex h-2 w-2 rounded-sm ${meta.dotClass}`} />
                        </span>
                        <span
                          className={`text-[11px] font-semibold tracking-wide truncate ${
                            isStarting || isEditing ? 'text-white' : meta.textClass
                          }`}
                        >
                          {meta.shortLabel}
                        </span>
                      </div>
                      {entry.trackName && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {entry.trackName}
                        </span>
                      )}
                    </div>

                    {entry.extras.length > 0 && (
                      <div className="mt-1 ml-1 pl-2 border-l border-slate-600/60 flex flex-col gap-0.5">
                        {entry.extras.map((extra) => (
                          <div key={extra.id} className="flex items-center gap-1.5 py-0.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${extra.dotClass}`}
                              aria-hidden="true"
                            />
                            <span
                              className={`text-[10px] font-medium truncate ${extra.textClass}`}
                            >
                              {extra.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );

                return isClickable ? (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleEditRunningEffect(entry)}
                    aria-pressed={isEditing}
                    title={`Click to edit ${meta.shortLabel}${entry.trackName ? ` (${entry.trackName})` : ''}`}
                    className={rowClassName}
                  >
                    {content}
                  </button>
                ) : (
                  <div key={entry.id} className={rowClassName}>
                    {content}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Error Toast if audio fails to load */}
        {errorMessage && (
          <div
            role="alert"
            className="pointer-events-auto self-center max-w-md w-full hud-surface border-rose-500/50 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-slate-800 text-rose-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Initial Launch Splash Screen */}
        {showWelcome ? (
          <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
            <WelcomeOverlay onDismiss={() => setShowWelcome(false)} />
          </div>
        ) : (
          <div className="flex-1 min-h-0" aria-hidden="true" />
        )}

        {/* Collapsible Bottom Control Dock */}
        <ControlDock
          audioEngine={audioEngine}
          track={track}
          volume={volume}
          activeEnvironment={activeEnvironment}
          environmentSettings={environmentSettings}
          cueMode={cueMode}
          tracks={tracks}
          effectClips={effectClips}
          selectedTrackId={selectedTrackId}
          selectedTrackIds={selectedTrackIds}
          isCollapsed={dockCollapsed}
          editingClip={editingClip}
          audioMarkers={audioMarkers}
          customVectorModels={customVectorModels}
          customMilkdropPresets={customMilkdropPresets}
          milkdropFavouriteIds={milkdropFavouriteIds}
          onToggleMilkdropFavourite={handleToggleMilkdropFavourite}
          onImportMilkdropPresets={handleImportMilkdropPresets}
          onDeleteMilkdropPreset={handleDeleteMilkdropPreset}
          customFractalImages={customFractalImages}
          onImportFractalImages={handleImportFractalImages}
          onDeleteFractalImage={handleDeleteFractalImage}
          spectrumCanvasRef={spectrumCanvasRef}
          onOpenVectorBuilder={handleOpenVectorBuilder}
          onOpenMarkerModal={() => setMarkerModalOpen(true)}
          onOpenMazeDemo={() => {
            setShowWelcome(false);
            setMazeDemoOpen(true);
          }}
          onToggleCollapse={handleToggleDockCollapse}
          onTogglePlay={handleTogglePlay}
          animationPaused={animationPaused}
          onToggleAnimation={handleToggleAnimation}
          onSeek={handleSeek}
          onVolumeChange={handleVolumeChange}
          onPlayDemo={handlePlayDemo}
          onSensitivityChange={handleSensitivityChange}
          onTrackSensitivityChange={handleTrackSensitivityChange}
          onCueModeChange={handleCueModeChange}
          onAutoPopulateTimeline={handleAutoPopulateClick}
          onClearTimeline={handleClearTimeline}
          onSelectTrackLane={handleSelectTrackLane}
          onAddTrack={handleAddTrack}
          onAddEffectClip={handleAddEffectClip}
          onAddEffectClipAt={handleAddEffectClipAt}
          onEffectClipsChange={handleEffectClipsChange}
          onToggleTrackMute={handleToggleTrackMute}
          onRemoveTrack={handleRemoveTrack}
          onMoveTrack={handleMoveTrack}
          onOpenClipOptions={handleOpenClipOptions}
          onUpdateEffectClip={handleUpdateEffectClip}
          onResetEffectClip={handleResetEffectClip}
          onDeleteEffectClip={handleDeleteEffectClip}
          onDuplicateEffectClip={handleDuplicateEffectClip}
          onSpanClipFullTrack={handleSpanClipFullTrack}
          onCloseEditor={handleCloseEditor}
          onFileSelected={handleFileSelected}
          onExportProject={handleExportProject}
          onImportProject={handleImportProject}
          snapToBeats={snapToBeats}
          onSnapToBeatsChange={setSnapToBeats}
          beatInterval={beatInterval}
          onBeatIntervalChange={setBeatInterval}
          timelineZoom={timelineZoom}
          onTimelineZoomChange={setTimelineZoom}
          exportFps={exportFps}
          onExportFpsChange={setExportFps}
          exportResolution={exportResolution}
          onExportResolutionChange={setExportResolution}
          isRecordingVideo={isRecordingVideo}
          videoExportElapsed={videoExportElapsed}
          videoExportMode={videoExportMode}
          viewportSize={viewportSize}
          onStartVideoExport={handleStartVideoExport}
          onStopVideoExport={handleStopVideoExport}
          onCancelVideoExport={handleCancelVideoExport}
        />
      </div>

      {/* Prompt to Load Audio Before Auto-Populating */}
      {autoAudioPromptOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auto-audio-prompt-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
        >
          <input
            ref={autoAudioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) {
                handleAutoPromptFileSelected(file);
              }
            }}
          />
          <div className="hud-surface max-w-sm w-full max-h-[90dvh] overflow-y-auto my-auto rounded-2xl border border-cyan-500/40 p-5 text-slate-100 shadow-2xl">
            <h2 id="auto-audio-prompt-title" className="text-sm font-semibold text-white">
              Load Audio for Auto Timeline
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              No audio track is loaded yet. Choose an audio file so Auto can analyze its beats and sections to build your FX timeline.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAutoAudioPromptOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAutoPromptUseDemo}
                className="px-3 py-1.5 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/50 text-xs font-medium text-fuchsia-100 transition cursor-pointer"
              >
                Use Demo Track
              </button>
              <button
                type="button"
                onClick={() => autoAudioInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-xs font-semibold text-cyan-100 transition cursor-pointer"
              >
                Load Audio File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto Timeline Configuration Modal */}
      {autoConfigModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auto-config-dialog-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
        >
          <div className="hud-surface max-w-md w-full max-h-[90dvh] overflow-y-auto my-auto rounded-2xl p-5 text-slate-100 shadow-2xl">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800/90">
              <div>
                <h2 id="auto-config-dialog-title" className="text-sm font-semibold text-white">
                  Auto-Populate Timeline
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {audioMarkers.length > 0
                    ? `Aligned to your ${audioMarkers.length} custom cue markers.`
                    : 'Tune variation, layer count, and blank gaps before generating.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelAutoConfig}
                aria-label="Close auto timeline settings"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-slate-800/80">
              {/* Randomness Slider */}
              <div className="py-4">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="auto-randomness-slider" className="font-medium text-slate-200">
                    Randomness
                  </label>
                  <span className="font-mono-tabular text-cyan-300 font-medium">
                    {autoRandomness <= 0.15
                      ? 'Simple'
                      : autoRandomness <= 0.4
                        ? 'Structured'
                        : autoRandomness <= 0.65
                          ? 'Balanced'
                          : autoRandomness <= 0.85
                            ? 'Wild'
                            : 'Very Random'}{' '}
                    · {Math.round(autoRandomness * 100)}%
                  </span>
                </div>
                <input
                  id="auto-randomness-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(autoRandomness * 100)}
                  onChange={(e) => setAutoRandomness(Number(e.target.value) / 100)}
                  className="subspace-range w-full mt-3 focus-visible:outline-2 focus-visible:outline-cyan-300"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Simple</span>
                  <span>Balanced</span>
                  <span>Very Random</span>
                </div>
              </div>

              {/* Number of Tracks Selector */}
              <div className="py-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">FX Tracks</span>
                  <div
                    role="radiogroup"
                    aria-label="Number of FX tracks to use"
                    className="inline-grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-slate-950/80 border border-slate-800"
                  >
                    {([1, 2, 3, 4] as const).map((count) => {
                      const active = autoTrackCount === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setAutoTrackCount(count)}
                          className={`min-w-8 px-2.5 py-1 rounded-md text-xs font-mono-tabular font-medium transition cursor-pointer ${
                            active
                              ? 'bg-slate-800 text-cyan-200'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {count}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  {autoTrackCount === 1
                    ? 'Single hero FX track across the song.'
                    : autoTrackCount === 2
                      ? 'Atmosphere backdrop + hero 3D visual layer.'
                      : autoTrackCount === 3
                        ? 'Backdrop + hero 3D + reactive midground accents.'
                        : 'Full 4-track stack including post-FX & shockwave hits.'}
                </p>
              </div>

              {/* Complete Blank Gaps Toggle */}
              <div className="py-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-medium text-slate-200">Complete Blank Gaps</span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {autoAllowCompleteGaps
                        ? 'All tracks may drop completely blank for silent/dramatic pauses.'
                        : 'Keep at least one FX track active with no all-track blank gaps.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAllowCompleteGaps}
                    onClick={() => setAutoAllowCompleteGaps((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                      autoAllowCompleteGaps
                        ? 'bg-cyan-500/35 border-cyan-400/70'
                        : 'bg-slate-800 border-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full transition-transform ${
                        autoAllowCompleteGaps
                          ? 'translate-x-5.5 bg-cyan-200'
                          : 'translate-x-1 bg-slate-400'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {(tracks.length > 0 || effectClips.length > 0) && (
              <p className="mt-1 rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-200">
                Your existing timeline tracks and clips will be replaced.
              </p>
            )}

            <div className="mt-4 pt-3 border-t border-slate-800/90 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelAutoConfig}
                className="px-3 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAutoGenerate}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-semibold text-cyan-100 transition cursor-pointer"
              >
                {tracks.length > 0 || effectClips.length > 0
                  ? 'Replace & Auto-Populate'
                  : 'Auto-Populate Timeline'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear All Timeline FX */}
      {confirmClearAll && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-all-dialog-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
        >
          <div className="hud-surface max-w-sm w-full max-h-[90dvh] overflow-y-auto my-auto rounded-2xl border border-rose-500/40 p-5 text-slate-100 shadow-2xl">
            <h2 id="clear-all-dialog-title" className="text-sm font-semibold text-white">
              Clear All Timeline FX?
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              This will remove all timeline tracks and effect clips and reset to a blank canvas.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelClearAll}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/50 text-xs font-semibold text-rose-100 transition cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prompt to Load Accompanying Audio After Project Import */}
      {loadAudioPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="load-audio-prompt-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
        >
          <input
            ref={promptAudioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) {
                handleFileSelected(file);
              }
            }}
          />
          <div className="hud-surface max-w-sm w-full max-h-[90dvh] overflow-y-auto my-auto rounded-2xl border border-cyan-500/40 p-5 text-slate-100 shadow-2xl">
            <h2 id="load-audio-prompt-title" className="text-sm font-semibold text-white">
              Load Accompanying Audio?
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              Project loaded. Would you like to load the audio file that goes with it?
            </p>
            {loadAudioPrompt.trackTitle && (
              <div className="mt-2.5 rounded-lg bg-slate-900/80 border border-slate-700/70 px-3 py-2 text-xs text-cyan-200 truncate" title={loadAudioPrompt.trackTitle}>
                {loadAudioPrompt.trackTitle}
              </div>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLoadAudioPrompt(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => promptAudioInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-xs font-semibold text-cyan-100 transition cursor-pointer"
              >
                Load Audio File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3D Vector Model Builder Studio */}
      <VectorBuilderModal
        isOpen={vectorBuilderOpen}
        customModels={customVectorModels}
        initialModelId={vectorBuilderModelId}
        onSaveCustomModel={handleSaveCustomVectorModel}
        onDeleteCustomModel={handleDeleteCustomVectorModel}
        onApplyModelToVisualizer={handleApplyVectorModelToVisualizer}
        onClose={() => setVectorBuilderOpen(false)}
      />

      {/* Audio Cue Marker Studio */}
      <AudioMarkerModal
        isOpen={markerModalOpen}
        track={track}
        markers={audioMarkers}
        onMarkersChange={handleAudioMarkersChange}
        onSeek={handleSeek}
        onTogglePlay={handleTogglePlay}
        onAutoAlign={handleAutoAlignFromMarkerModal}
        onClose={() => setMarkerModalOpen(false)}
      />

      {/* Walkable 3D Maze Exhibition Demo Mode */}
      <MazeDemoModal
        isOpen={mazeDemoOpen}
        onClose={() => setMazeDemoOpen(false)}
        audioEngine={audioEngine}
        trackTitle={track.title}
        isAudioPlaying={track.isPlaying}
        hasAudioLoaded={track.sourceType !== null}
        onTogglePlayAudio={handleTogglePlay}
        onPlayDemoTrack={handlePlayDemo}
        defaultTheme={environmentSettings[activeEnvironment].theme}
        defaultEffects={environmentSettings[activeEnvironment].effects}
        gpuProfile={gpuProfile}
        customVectorModels={customVectorModels}
        customMilkdropPresets={customMilkdropPresets}
        customFractalImages={customFractalImages}
        onAddEffectClip={handleAddEffectClip}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => {
          void handleToggleFullscreen();
        }}
      />

      {/* 3D Robot DJ Stage */}
      <VirtualDjOverlay
        isOpen={virtualDjOpen}
        audioEngine={audioEngine}
        gpuProfile={gpuProfile}
        trackTitle={track.title}
        isAudioPlaying={track.isPlaying}
        hasAudioLoaded={track.sourceType !== null}
        onTogglePlayAudio={handleTogglePlay}
        onPlayDemoTrack={handlePlayDemo}
        onClose={() => setVirtualDjOpen(false)}
      />

      {/* Floating Re-enable HUD / Exit Immersive Fullscreen Button when hidden */}
      {!hudVisible && (
        <div className="fixed top-3 right-3 sm:top-6 sm:right-6 z-30 pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setHudVisible(true);
              if (immersiveFallback) {
                setImmersiveFallback(false);
              }
            }}
            title="Show HUD (Shortcut: H)"
            aria-label="Show HUD"
            className="hud-pill-surface min-w-10 min-h-10 p-2.5 rounded-xl text-cyan-300 border border-cyan-500/40 hover:border-cyan-300 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              void handleToggleFullscreen();
            }}
            aria-pressed={isFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className={`hud-pill-surface min-w-10 min-h-10 p-2.5 rounded-xl border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
              isFullscreen
                ? 'text-cyan-300 border-cyan-400/60'
                : 'text-slate-300 border-slate-700/60 hover:text-cyan-200 hover:border-cyan-400/50'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </main>
  );
}
