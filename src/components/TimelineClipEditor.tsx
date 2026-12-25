import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Diamond,
  ExternalLink,
  Flag,
  ImagePlus,
  MoveHorizontal,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  getAllMilkdropPresets,
  getDefaultMilkdropPresetId,
  MILKDROP_PRESET_DOWNLOAD_LINKS,
} from '../graphics/milkdropPresetDecoder';
import { BUILTIN_FRACTAL_IMAGES } from '../graphics/imageWarpSystem';
import { ensureGoogleFontLoaded } from '../graphics/amigaScrollerSystem';
import {
  PLANE_3D_STYLE_OPTIONS,
  readPlaneImageAsDataUrl,
} from '../graphics/plane3dSystem';
import {
  SPIKE_BALL_BAND_OPTIONS,
  SPIKE_BALL_STYLE_OPTIONS,
} from '../graphics/spikeBallSystem';
import { getAllAvailableVectorModels } from '../graphics/vectorModelSystem';
import {
  ABERRATION_DRIVE_OPTIONS,
  AUDIO_BAND_OPTIONS,
  DEFAULT_BOBS_CUSTOM_PATH,
  DEFAULT_SCROLLER_TEXT,
  SCROLLER_TRACK_TOKEN,
  formatScrollerTrackName,
  DEFAULT_STREAK_CUSTOM_COLORS,
  EFFECT_TRACK_META,
  getDefaultEffectMarkerTriggerAction,
  getEffectMarkerTriggerOptions,
  getEnabledClipPostFxKeys,
  hasClipCustomSettings,
  isPostFxEffectKey,
  MAX_NUP_INSTANCES,
  MAX_STREAK_CUSTOM_COLORS,
  MOTION_DIRECTION_PRESETS,
  POST_FX_EFFECT_KEYS,
  resolveInstanceBands,
  resolveInstanceNumbers,
  resolveMotionAngles,
  resolveRingMorphShapes,
  resolveScrollerFontMeta,
  resolveStreakCustomColors,
  RING_COLOR_MODE_OPTIONS,
  RING_FOLLOW_TARGET_OPTIONS,
  RING_SHAPE_OPTIONS,
  SCROLLER_ALIGN_OPTIONS,
  SCROLLER_AUDIO_TARGET_OPTIONS,
  SCROLLER_FONT_OPTIONS,
  SCROLLER_MOTION_OPTIONS,
  SCROLLER_STYLE_OPTIONS,
  SHOCKWAVE_SHAPE_OPTIONS,
  SHOCKWAVE_TRIGGER_OPTIONS,
  SPECTRUM_STYLE_OPTIONS,
  STAR_COLOR_MODE_OPTIONS,
  STAR_RENDER_STYLE_OPTIONS,
  STREAK_COLOR_MODE_OPTIONS,
  THEME_PALETTES,
  TUNNEL_COLOR_MODE_OPTIONS,
  TUNNEL_COLOR_PRESETS,
  TUNNEL_TEXTURE_STYLE_OPTIONS,
  PARAM_KEYFRAME_EASING_OPTIONS,
  evaluateTunnelColorKeyframes,
  VECTOR_MOTION_OPTIONS,
  VECTOR_RENDER_STYLE_OPTIONS,
  VU_LAYOUT_OPTIONS,
  VU_STYLE_OPTIONS,
  WAVEFORM_STYLE_OPTIONS,
  BOING_STYLE_OPTIONS,
  COPPER_STYLE_OPTIONS,
  VECTOR_BOBS_PATTERN_OPTIONS,
  PLASMA_STYLE_OPTIONS,
  NEON_ART_STYLE_OPTIONS,
  NEON_ART_PALETTE_OPTIONS,
  NEON_ART_BLEND_MODE_OPTIONS,
  GLENZ_SHAPE_OPTIONS,
  resolveGlenzMorphShapes,
  LASER_LAYOUT_OPTIONS,
  LASER_DIRECTION_OPTIONS,
  FRACTAL_STYLE_OPTIONS,
  PARTICLE_SWARM_STYLE_OPTIONS,
  TESLA_LAYOUT_OPTIONS,
  CITY_STYLE_OPTIONS,
  CITY_FLIGHT_MODE_OPTIONS,
  CITY_TURN_BEATS_OPTIONS,
  CITY_TURN_DIRECTION_OPTIONS,
  CITY_PULSE_BEATS_OPTIONS,
  CITY_TRAFFIC_HAND_OPTIONS,
  CITY_COMPANION_OPTIONS,
  DOOM_MAZE_STYLE_OPTIONS,
  DOOM_MAZE_WALL_LIGHT_MODE_OPTIONS,
  DOOM_MAZE_WALL_LIGHT_RATE_OPTIONS,
  MILKDROP_BLEND_MODE_OPTIONS,
  DEFAULT_IMAGE_WARP_SHOWCASE_MODES,
  IMAGE_WARP_MODE_OPTIONS,
  IMAGE_WARP_COLOR_MODE_OPTIONS,
  IMAGE_WARP_BLEND_MODE_OPTIONS,
  ROBOT_DJ_ACTION_OPTIONS,
  ROBOT_DJ_CAMERA_OPTIONS,
  ROBOT_DJ_FINISH_OPTIONS,
  type AberrationDriveMode,
  type AudioBandAssignment,
  type AudioCueMarker,
  type ClipPostFxSettings,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type DoomMazeStyle,
  type EffectMarkerTriggerAction,
  type FaceTextureMirrorMode,
  type ImageWarpBlendMode,
  type ImageWarpColorMode,
  type ImageWarpMode,
  type MilkdropBlendMode,
  type Plane3dStyle,
  type PostFxEffectKey,
  type RobotDjActionMode,
  type RobotDjCameraMode,
  type RobotDjFinish,
  type ScrollerAudioTarget,
  type ScrollerColorStyle,
  type ScrollerFontCategory,
  type ScrollerMotionMode,
  type ScrollerTextAlign,
  type ShockwaveShape,
  type ShockwaveTriggerBand,
  type SpectrumStyle,
  type SpikeBallBand,
  type SpikeBallStyle,
  type StarColorMode,
  type StarRenderStyle,
  type StreakColorMode,
  type ThemeId,
  type TimelineEffectClip,
  type ParamKeyframeEasing,
  type TunnelColorKeyframe,
  type TunnelColorMode,
  type TunnelPathKeyframe,
  type TunnelRingColorMode,
  type TunnelRingFollowTarget,
  type TunnelRingShape,
  type TunnelTextureStyle,
  type VectorModelDefinition,
  type VectorModelMotionMode,
  type VectorModelRenderStyle,
  type VisualEffectsConfig,
  type VuMeterLayout,
  type VuMeterStyle,
  type WaveformStyle,
  type BoingBallStyle,
  type CopperBarStyle,
  type VectorBobsPattern,
  type PlasmaFieldStyle,
  type GlenzShape,
  type LaserLayout,
  type LaserDirection,
  type FractalCoreStyle,
  type ParticleSwarmStyle,
  type TeslaArcLayout,
  type CityFlythroughStyle,
  type CityFlightMode,
  type CityTurnBeats,
  type CityTurnDirection,
  type CityPulseBeats,
  type CityCompanionEffect,
} from '../types/visualizer';
import { AnimatableSlider, ClipKeyframeContext } from './AnimatableSlider';
import { ClipMiniPreview } from './ClipMiniPreview';

interface TimelineClipEditorProps {
  audioEngine?: AudioEngine;
  editingClip: TimelineEffectClip | null;
  allClips: TimelineEffectClip[];
  audioMarkers?: AudioCueMarker[];
  trackName?: string;
  audioTrackTitle?: string;
  trackDuration?: number;
  currentTime?: number;
  defaultTheme?: ThemeId;
  defaultTunnelEffects?: VisualEffectsConfig;
  customVectorModels?: VectorModelDefinition[];
  customMilkdropPresets?: CustomMilkdropPreset[];
  milkdropFavouriteIds?: string[];
  onToggleMilkdropFavourite?: (presetId: string) => void;
  onImportMilkdropPresets?: (files: FileList | File[], targetClipId?: string) => void;
  onDeleteMilkdropPreset?: (presetId: string) => void;
  customFractalImages?: CustomFractalImage[];
  onImportFractalImages?: (files: FileList | File[], targetClipId?: string) => void;
  onDeleteFractalImage?: (imageId: string) => void;
  onOpenVectorBuilder?: (modelId?: string) => void;
  onOpenMarkerModal?: () => void;
  onOpenMazeDemo?: () => void;
  onSeek?: (percent: number) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineEffectClip>) => void;
  onResetClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onSpanFullTrack: (clipId: string) => void;
  onClose: () => void;
}

const FALLBACK_TUNNEL_EFFECTS: VisualEffectsConfig = {
  tunnel: true,
  tunnelRings: true,
  warpPortals: false,
  solidTunnel: true,
  tunnelTextureStyle: 'hex',
  tunnelWallRotation: false,
  tunnelWallRotationSpeed: 0.8,
  starfield: true,
  plane3d: false,
  cityFlythrough: false,
  doomMaze: false,
  cloudFlythrough: false,
  milkyWaySky: true,
  nebulaClouds: false,
  speedStreaks: true,
  bloomGlow: true,
  warpAberration: true,
  bassShockwaves: true,
  vectorModels: false,
  robotDj: false,
  spikeBall: false,
  boingBall: false,
  copperBars: false,
  vectorBobs: false,
  plasmaField: false,
  glenzVectors: false,
  laserBeams: false,
  fractalCore: false,
  particleSwarm: false,
  crtGlitch: false,
  teslaArcs: false,
  milkdrop: false,
  imageWarp: false,
  neonArt: false,
  amigaScroller: false,
  spectrumAnalyzer: false,
  vuMeters: false,
  waveformAnalyzer: false,
};

const MIN_CLIP_SPAN = 0.25;
const MIN_KF_ZOOM = 1;
const MAX_KF_ZOOM = 8;
const FONT_CATEGORIES: ('All' | ScrollerFontCategory)[] = [
  'All',
  'Sci-Fi',
  'Retro',
  'Mono',
  'Sans',
];

export function TimelineClipEditor({
  audioEngine,
  editingClip,
  allClips,
  audioMarkers = [],
  trackName,
  audioTrackTitle,
  trackDuration = 0,
  currentTime = 0,
  defaultTheme = 'cyberpunk',
  defaultTunnelEffects = FALLBACK_TUNNEL_EFFECTS,
  customVectorModels = [],
  customMilkdropPresets = [],
  milkdropFavouriteIds: controlledMilkdropFavouriteIds,
  onToggleMilkdropFavourite,
  onImportMilkdropPresets,
  onDeleteMilkdropPreset,
  customFractalImages = [],
  onImportFractalImages,
  onDeleteFractalImage,
  onOpenVectorBuilder,
  onOpenMarkerModal,
  onOpenMazeDemo,
  onSeek,
  onUpdateClip,
  onResetClip,
  onDeleteClip,
  onDuplicateClip,
  onSpanFullTrack,
  onClose,
}: TimelineClipEditorProps) {
  const [activeTab, setActiveTab] = useState<'effect' | 'path' | 'timing' | 'postfx'>('effect');
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [fontCategory, setFontCategory] = useState<'All' | ScrollerFontCategory>('All');
  const [milkdropSearch, setMilkdropSearch] = useState('');
  const [milkdropSourceFilter, setMilkdropSourceFilter] = useState<
    'all' | 'favourites' | 'custom' | 'builtin'
  >('all');
  const [localMilkdropFavouriteIds, setLocalMilkdropFavouriteIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('subspace_milkdrop_favourites');
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const milkdropFavouriteIds = controlledMilkdropFavouriteIds ?? localMilkdropFavouriteIds;
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [selectedColorKfId, setSelectedColorKfId] = useState<string | null>(null);
  const [selectedParamKfTime, setSelectedParamKfTime] = useState<number | null>(null);
  const [draggingKfId, setDraggingKfId] = useState<string | null>(null);
  const [draggingColorKfId, setDraggingColorKfId] = useState<string | null>(null);
  const [kfZoom, setKfZoom] = useState<number>(1);
  const [isDrawingBobPath, setIsDrawingBobPath] = useState(false);
  const fontPickerRef = useRef<HTMLDivElement | null>(null);
  const fontPickerButtonRef = useRef<HTMLButtonElement | null>(null);
  const fontPickerPopupRef = useRef<HTMLDivElement | null>(null);
  const [fontPickerPos, setFontPickerPos] = useState<{
    left: number;
    top: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 8, top: 8, maxHeight: 340, ready: false });
  const scrollerTextInputRef = useRef<HTMLInputElement | null>(null);
  const milkdropFileInputRef = useRef<HTMLInputElement | null>(null);
  const fractalImageInputRef = useRef<HTMLInputElement | null>(null);
  const kfBarRef = useRef<HTMLDivElement | null>(null);
  const colorKfBarRef = useRef<HTMLDivElement | null>(null);
  const kfScrollRef = useRef<HTMLDivElement | null>(null);
  const bobPathPadRef = useRef<SVGSVGElement | null>(null);
  const bobDraftPointsRef = useRef<[number, number][]>([]);

  const allMilkdropPresets = useMemo(
    () => getAllMilkdropPresets(customMilkdropPresets),
    [customMilkdropPresets],
  );

  const milkdropFavouriteSet = useMemo(
    () => new Set(milkdropFavouriteIds),
    [milkdropFavouriteIds],
  );

  useEffect(() => {
    if (controlledMilkdropFavouriteIds !== undefined) return;
    try {
      window.localStorage.setItem(
        'subspace_milkdrop_favourites',
        JSON.stringify(localMilkdropFavouriteIds),
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [controlledMilkdropFavouriteIds, localMilkdropFavouriteIds]);

  const toggleMilkdropFavourite = (presetId: string) => {
    if (onToggleMilkdropFavourite) {
      onToggleMilkdropFavourite(presetId);
      return;
    }
    setLocalMilkdropFavouriteIds((prev) =>
      prev.includes(presetId)
        ? prev.filter((id) => id !== presetId)
        : [presetId, ...prev],
    );
  };

  useEffect(() => {
    if (!fontPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        fontPickerRef.current &&
        !fontPickerRef.current.contains(target) &&
        (!fontPickerPopupRef.current || !fontPickerPopupRef.current.contains(target))
      ) {
        setFontPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFontPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [fontPickerOpen]);

  useLayoutEffect(() => {
    if (!fontPickerOpen) return;
    const updateFontPos = () => {
      const btn = fontPickerButtonRef.current;
      const popup = fontPickerPopupRef.current;
      if (!btn || !popup) return;
      const pad = 8;
      const gap = 6;
      const vv = window.visualViewport;
      const vpLeft = vv?.offsetLeft ?? 0;
      const vpTop = vv?.offsetTop ?? 0;
      const vpWidth = vv?.width ?? window.innerWidth;
      const vpHeight = vv?.height ?? window.innerHeight;
      const rect = btn.getBoundingClientRect();
      const maxWidth = Math.max(200, vpWidth - pad * 2);
      const width = Math.min(popup.offsetWidth || 320, maxWidth);
      const maxVpH = Math.max(140, vpHeight - pad * 2);
      const desiredH = Math.min(360, popup.scrollHeight || 320);
      const spaceAbove = rect.top - gap - (vpTop + pad);
      const spaceBelow = vpTop + vpHeight - pad - (rect.bottom + gap);
      let maxHeight = Math.min(360, maxVpH);
      let top = vpTop + pad;
      if (spaceAbove >= Math.min(desiredH, maxVpH) || spaceAbove >= spaceBelow) {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(200, maxVpH), spaceAbove));
        const usedH = Math.min(desiredH, maxHeight);
        top = Math.max(vpTop + pad, rect.top - gap - usedH);
      } else {
        maxHeight = Math.min(maxVpH, Math.max(Math.min(200, maxVpH), spaceBelow));
        const usedH = Math.min(desiredH, maxHeight);
        top = Math.max(vpTop + pad, Math.min(vpTop + vpHeight - pad - usedH, rect.bottom + gap));
      }
      const minLeft = vpLeft + pad;
      const maxLeft = Math.max(minLeft, vpLeft + vpWidth - pad - width);
      const left = Math.max(minLeft, Math.min(maxLeft, rect.left));
      setFontPickerPos({ left, top, maxHeight, ready: true });
    };
    updateFontPos();
    window.addEventListener('resize', updateFontPos);
    window.addEventListener('scroll', updateFontPos, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateFontPos);
    vv?.addEventListener('scroll', updateFontPos);
    return () => {
      window.removeEventListener('resize', updateFontPos);
      window.removeEventListener('scroll', updateFontPos, true);
      vv?.removeEventListener('resize', updateFontPos);
      vv?.removeEventListener('scroll', updateFontPos);
    };
  }, [fontPickerOpen, fontCategory, fontSearch]);

  useEffect(() => {
    if (!fontPickerOpen) return;
    for (const opt of SCROLLER_FONT_OPTIONS) {
      ensureGoogleFontLoaded(opt.id);
    }
  }, [fontPickerOpen]);

  useEffect(() => {
    if (editingClip?.effectKey === 'amigaScroller' && editingClip.scrollerFont) {
      ensureGoogleFontLoaded(editingClip.scrollerFont);
    }
  }, [editingClip?.effectKey, editingClip?.scrollerFont]);

  useEffect(() => {
    setActiveTab('effect');
    setSelectedParamKfTime(null);
    setSelectedColorKfId(null);
  }, [editingClip?.id]);

  const kfContextValue = useMemo(
    () => ({
      currentTime,
      trackDuration,
      onSeek,
      onSelectParamKeyframeTime: setSelectedParamKfTime,
    }),
    [currentTime, trackDuration, onSeek],
  );

  if (!editingClip) {
    return null;
  }

  const meta = EFFECT_TRACK_META[editingClip.effectKey];
    const intensity = editingClip.intensity ?? 1.0;
    const reactivity = editingClip.reactivity ?? 1.0;
    const clipSpan = Math.max(MIN_CLIP_SPAN, editingClip.end - editingClip.start);
    const fadeIn = Math.min(clipSpan, Math.max(0, editingClip.fadeIn ?? 0));
    const fadeOut = Math.min(clipSpan, Math.max(0, editingClip.fadeOut ?? 0));
    const isMuted = Boolean(editingClip.muted);
    const supportsSurface =
      editingClip.effectKey === 'tunnel' || editingClip.effectKey === 'warpPortals';
    const isTunnelClip = editingClip.effectKey === 'tunnel';
    const isRingsClip = editingClip.effectKey === 'tunnelRings';
    const isPortalsClip = editingClip.effectKey === 'warpPortals';
    const isStarfieldClip = editingClip.effectKey === 'starfield';
    const isMilkyWayClip = editingClip.effectKey === 'milkyWaySky';
    const isNebulaClip = editingClip.effectKey === 'nebulaClouds';
    const isStreaksClip = editingClip.effectKey === 'speedStreaks';
    const isShockwaveClip = editingClip.effectKey === 'bassShockwaves';
    const isBloomClip = editingClip.effectKey === 'bloomGlow';
    const isAberrationClip = editingClip.effectKey === 'warpAberration';
    const isVectorClip = editingClip.effectKey === 'vectorModels';
    const isPlaneClip = editingClip.effectKey === 'plane3d';
    const isCityClip = editingClip.effectKey === 'cityFlythrough';
    const isDoomMazeClip = editingClip.effectKey === 'doomMaze';
    const isCloudClip = editingClip.effectKey === 'cloudFlythrough';
    const isRobotDjClip = editingClip.effectKey === 'robotDj';
    const isSpikeBallClip = editingClip.effectKey === 'spikeBall';
    const isScrollerClip = editingClip.effectKey === 'amigaScroller';
    const isSpectrumClip = editingClip.effectKey === 'spectrumAnalyzer';
    const isVuMetersClip = editingClip.effectKey === 'vuMeters';
    const isWaveformClip = editingClip.effectKey === 'waveformAnalyzer';
    const isBoingClip = editingClip.effectKey === 'boingBall';
    const isCopperClip = editingClip.effectKey === 'copperBars';
    const isBobsClip = editingClip.effectKey === 'vectorBobs';
    const isPlasmaClip = editingClip.effectKey === 'plasmaField';
    const isGlenzClip = editingClip.effectKey === 'glenzVectors';
    const isLaserClip = editingClip.effectKey === 'laserBeams';
    const isFractalClip = editingClip.effectKey === 'fractalCore';
    const isSwarmClip = editingClip.effectKey === 'particleSwarm';
    const isCrtClip = editingClip.effectKey === 'crtGlitch';
    const isTeslaClip = editingClip.effectKey === 'teslaArcs';
    const isMilkdropClip = editingClip.effectKey === 'milkdrop';
    const isImageWarpClip = editingClip.effectKey === 'imageWarp';
    const availableVectorModels =
      isVectorClip || (isCityClip && (editingClip.cityCompanionEffect ?? 'none') === 'vectorModels')
        ? getAllAvailableVectorModels(customVectorModels)
        : [];
    const rawTunnelKfs =
      isTunnelClip || isRingsClip ? (editingClip.tunnelPathKeyframes ?? []) : [];
    const sortedTunnelKfs = [...rawTunnelKfs].sort((a, b) => a.time - b.time);
    const activeTunnelKf =
      sortedTunnelKfs.length > 0
        ? sortedTunnelKfs.find((k) => k.id === selectedKfId) ?? sortedTunnelKfs[0]
        : null;

    const laneClips = allClips
      .filter((c) => c.trackId === editingClip.trackId)
      .sort((a, b) => a.start - b.start);
    const laneIdx = laneClips.findIndex((c) => c.id === editingClip.id);
    const minBound = laneIdx > 0 ? laneClips[laneIdx - 1].end : 0;
    const maxBound = laneIdx >= 0 && laneIdx < laneClips.length - 1 ? laneClips[laneIdx + 1].start : 100;

    const handleStartChange = (raw: number) => {
      if (!Number.isFinite(raw)) return;
      const clamped = Math.max(minBound, Math.min(editingClip.end - MIN_CLIP_SPAN, raw));
      onUpdateClip(editingClip.id, { start: Math.round(clamped * 100) / 100 });
    };

    const handleEndChange = (raw: number) => {
      if (!Number.isFinite(raw)) return;
      const clamped = Math.min(maxBound, Math.max(editingClip.start + MIN_CLIP_SPAN, raw));
      onUpdateClip(editingClip.id, { end: Math.round(clamped * 100) / 100 });
    };

    const handleFadeInChange = (raw: number) => {
      if (!Number.isFinite(raw)) return;
      const nextIn = Math.round(Math.max(0, Math.min(clipSpan, raw)) * 10) / 10;
      const patch: Partial<TimelineEffectClip> = {
        fadeIn: nextIn <= 0.05 ? undefined : nextIn,
      };
      if (nextIn + fadeOut > clipSpan) {
        const clampedOut = Math.round(Math.max(0, clipSpan - nextIn) * 10) / 10;
        patch.fadeOut = clampedOut <= 0.05 ? undefined : clampedOut;
      }
      onUpdateClip(editingClip.id, patch);
    };

    const handleFadeOutChange = (raw: number) => {
      if (!Number.isFinite(raw)) return;
      const nextOut = Math.round(Math.max(0, Math.min(clipSpan, raw)) * 10) / 10;
      const patch: Partial<TimelineEffectClip> = {
        fadeOut: nextOut <= 0.05 ? undefined : nextOut,
      };
      if (fadeIn + nextOut > clipSpan) {
        const clampedIn = Math.round(Math.max(0, clipSpan - nextOut) * 10) / 10;
        patch.fadeIn = clampedIn <= 0.05 ? undefined : clampedIn;
      }
      onUpdateClip(editingClip.id, patch);
    };

    const formatFadeValue = (pct: number) => {
      if (trackDuration > 0 && pct > 0) {
        const sec = (pct / 100) * trackDuration;
        return `${pct.toFixed(0)}% (${sec.toFixed(1)}s)`;
      }
      return `${pct.toFixed(0)}%`;
    };

    const hasOverrides = hasClipCustomSettings(editingClip);
    const hasPathTab = isTunnelClip || isRingsClip;
    const hasPostFxTab = !isPostFxEffectKey(editingClip.effectKey);
    const effectiveTab =
      activeTab === 'path' && !hasPathTab
        ? 'effect'
        : activeTab === 'postfx' && !hasPostFxTab
          ? 'effect'
          : activeTab;
    const activePostFxCount = getEnabledClipPostFxKeys(editingClip.postFx ?? {}).length;
    const activeMarkerTriggerCount = (editingClip.markerTriggerIds ?? []).filter((id) =>
      audioMarkers.some((m) => m.id === id),
    ).length;
    const activePathKfCount = rawTunnelKfs.length;
    const timingBadgeCount =
      activeMarkerTriggerCount +
      (fadeIn > 0.05 ? 1 : 0) +
      (fadeOut > 0.05 ? 1 : 0) +
      (editingClip.beatSync || editingClip.spikeBallBeatSync ? 1 : 0);

    return (
      <section
        aria-label={`Edit ${meta.label} clip settings`}
        className="fixed inset-x-2 top-12 bottom-2 z-40 sm:static sm:inset-auto sm:z-auto w-auto sm:w-full sm:mb-2 hud-surface rounded-2xl p-3 sm:p-4 text-slate-100 flex flex-col flex-1 min-h-0 sm:max-h-[52dvh] overflow-hidden"
      >
        {/* Clean Studio Inspector Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
            <h2 className="text-xs sm:text-sm font-semibold text-white truncate">
              {meta.label}
            </h2>
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {trackName && (
                <>
                  <span>{trackName}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-mono-tabular text-slate-300">
                {Number(editingClip.start.toFixed(1))}%–{Number(editingClip.end.toFixed(1))}%
              </span>
            </div>
          </div>

          {/* Section Tabs */}
          <div
            role="tablist"
            aria-label={`${meta.label} settings sections`}
            className="order-3 sm:order-2 w-full sm:w-auto flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/80 border border-slate-800/90 overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'effect'}
              onClick={() => setActiveTab('effect')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                effectiveTab === 'effect'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Effect
            </button>

            {hasPathTab && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'path'}
                onClick={() => setActiveTab('path')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  effectiveTab === 'path'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Path</span>
                {activePathKfCount > 0 && (
                  <span className="ml-1 font-mono-tabular text-[10px] text-cyan-300">
                    · {activePathKfCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'timing'}
              onClick={() => setActiveTab('timing')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                effectiveTab === 'timing'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Mix &amp; Timing</span>
              {timingBadgeCount > 0 && (
                <span className="ml-1 font-mono-tabular text-[10px] text-cyan-300">
                  · {timingBadgeCount}
                </span>
              )}
            </button>

            {hasPostFxTab && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'postfx'}
                onClick={() => setActiveTab('postfx')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  effectiveTab === 'postfx'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Post-FX</span>
                {activePostFxCount > 0 && (
                  <span className="ml-1 font-mono-tabular text-[10px] text-amber-300">
                    · {activePostFxCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Compact Clip Actions */}
          <div className="order-2 sm:order-3 flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateClip(editingClip.id, { muted: !isMuted })}
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                isMuted
                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              {isMuted ? (
                <VolumeX className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{isMuted ? 'Muted' : 'Active'}</span>
            </button>

            {hasOverrides && (
              <button
                type="button"
                onClick={() => onResetClip(editingClip.id)}
                title="Reset clip settings to defaults"
                aria-label="Reset clip settings"
                className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-cyan-200 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {onDuplicateClip && (
              <button
                type="button"
                onClick={() => onDuplicateClip(editingClip.id)}
                title="Duplicate effect clip"
                aria-label={`Duplicate ${meta.label} clip`}
                className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-cyan-200 transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteClip(editingClip.id)}
              title="Delete clip"
              aria-label={`Delete ${meta.label} clip`}
              className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-rose-500/20 border border-slate-800 hover:border-rose-400/40 text-slate-400 hover:text-rose-200 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close clip settings"
              className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex-1 min-h-0 flex flex-col md:flex-row md:items-stretch gap-4 overflow-hidden">
          <div className="shrink-0 flex flex-col items-center md:items-start md:self-start pb-2.5 md:pb-0 border-b border-slate-800/80 md:border-b-0 md:border-r md:pr-4">
            <ClipMiniPreview
              audioEngine={audioEngine}
              audioTrackTitle={audioTrackTitle}
              clip={editingClip}
              defaultTheme={defaultTheme}
              defaultTunnelEffects={defaultTunnelEffects}
              selectedKeyframe={activeTunnelKf}
              selectedParamKeyframeTime={selectedParamKfTime}
              customVectorModels={customVectorModels}
              customMilkdropPresets={customMilkdropPresets}
              customFractalImages={customFractalImages}
            />
            <p className="hidden md:block mt-2 text-[10px] text-slate-500">
              Live preview · Main canvas paused
            </p>
          </div>

          <ClipKeyframeContext.Provider value={kfContextValue}>
          <div className="flex-1 min-w-0 min-h-0 max-h-full w-full overflow-y-auto pr-1">
          {effectiveTab === 'timing' && (
            <div className="w-full divide-y divide-slate-800/80 pb-2">
              {/* Section 1: Audio & Palette */}
              <div className="pb-3.5 space-y-2.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Audio &amp; Palette
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <AnimatableSlider
                    label="Intensity"
                    ariaLabel={`${meta.label} intensity`}
                    paramKey="intensity"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    value={intensity}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    sliderWidthClass="w-24"
                    valueWidthClass="w-8"
                  />

                  {(!isScrollerClip || (editingClip.scrollerAudioTarget ?? 'none') !== 'none') && (
                    <>
                      <AnimatableSlider
                        label="Reactivity"
                        ariaLabel={`${meta.label} audio reactivity`}
                        paramKey="reactivity"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        value={reactivity}
                        formatValue={(v) => `${v.toFixed(1)}x`}
                        sliderWidthClass="w-24"
                        valueWidthClass="w-8"
                      />

                      {(() => {
                        const isBeatSynced = Boolean(
                          editingClip.beatSync || editingClip.spikeBallBeatSync,
                        );
                        return (
                          <button
                            type="button"
                            aria-pressed={isBeatSynced}
                            onClick={() =>
                              onUpdateClip(editingClip.id, {
                                beatSync: isBeatSynced ? undefined : true,
                                ...(editingClip.spikeBallBeatSync !== undefined
                                  ? { spikeBallBeatSync: undefined }
                                  : {}),
                              })
                            }
                            title={`Sync ${meta.label} pulses and reactions to the track beat`}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                              isBeatSynced
                                ? 'bg-pink-500/20 text-pink-200 border-pink-400/45'
                                : 'bg-slate-900/55 text-slate-300 border-slate-800/90 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Beat Sync</span>
                          </button>
                        );
                      })()}
                    </>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-300 bg-slate-900/55 px-2.5 py-1.5 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400">Palette</span>
                    <select
                      aria-label={`${meta.label} color palette`}
                      value={editingClip.theme ?? 'inherit'}
                      onChange={(e) => {
                        const val = e.target.value;
                        onUpdateClip(editingClip.id, {
                          theme: val === 'inherit' ? undefined : (val as ThemeId),
                        });
                      }}
                      className="bg-transparent text-cyan-200 text-xs font-medium focus-visible:outline-none cursor-pointer"
                    >
                      <option value="inherit" className="bg-slate-950 text-slate-100">
                        Scene Default
                      </option>
                      {Object.values(THEME_PALETTES).map((p) => (
                        <option key={p.id} value={p.id} className="bg-slate-950 text-slate-100">
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Section 2: Clip Timing & Fades */}
              <div className="py-3.5 space-y-2.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Timing &amp; Fades
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-slate-300 bg-slate-900/55 px-2.5 py-1.5 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 font-sans">Span</span>
                    <input
                      type="number"
                      aria-label="Clip start percentage"
                      min={Number(minBound.toFixed(2))}
                      max={Number((editingClip.end - MIN_CLIP_SPAN).toFixed(2))}
                      step={0.1}
                      value={Number(editingClip.start.toFixed(2))}
                      onChange={(e) => handleStartChange(parseFloat(e.target.value))}
                      className="w-13 bg-slate-950/90 border border-slate-800 rounded px-1 py-0.5 text-center text-cyan-200 focus-visible:outline-1 focus-visible:outline-cyan-300"
                    />
                    <span className="text-slate-500">%–</span>
                    <input
                      type="number"
                      aria-label="Clip end percentage"
                      min={Number((editingClip.start + MIN_CLIP_SPAN).toFixed(2))}
                      max={Number(maxBound.toFixed(2))}
                      step={0.1}
                      value={Number(editingClip.end.toFixed(2))}
                      onChange={(e) => handleEndChange(parseFloat(e.target.value))}
                      className="w-13 bg-slate-950/90 border border-slate-800 rounded px-1 py-0.5 text-center text-cyan-200 focus-visible:outline-1 focus-visible:outline-cyan-300"
                    />
                    <span className="text-slate-500">%</span>
                    <button
                      type="button"
                      disabled={editingClip.start <= 0 && editingClip.end >= 100}
                      onClick={() => onSpanFullTrack(editingClip.id)}
                      title="Span this effect across the full track length (0%–100%)"
                      aria-label={`Span ${meta.label} to full track length`}
                      className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/90 hover:bg-cyan-500/20 border border-slate-700/70 hover:border-cyan-400/50 text-[10px] font-sans font-medium text-slate-200 hover:text-cyan-200 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
                    >
                      <MoveHorizontal className="w-3 h-3" aria-hidden="true" />
                      <span>Full</span>
                    </button>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/55 px-2.5 py-1.5 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 font-sans">Fade In</span>
                    <input
                      type="range"
                      aria-label={`${meta.label} fade in`}
                      title="Double-click to reset to default (0)"
                      min={0}
                      max={Math.round(clipSpan * 100) / 100}
                      step={0.1}
                      value={fadeIn}
                      onChange={(e) => handleFadeInChange(parseFloat(e.target.value))}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleFadeInChange(0);
                      }}
                      className="subspace-range w-20 focus-visible:outline-2 focus-visible:outline-cyan-300"
                    />
                    <span className="min-w-8 text-right text-cyan-300 whitespace-nowrap">
                      {formatFadeValue(fadeIn)}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/55 px-2.5 py-1.5 rounded-lg border border-slate-800/90">
                    <span className="text-slate-400 font-sans">Fade Out</span>
                    <input
                      type="range"
                      aria-label={`${meta.label} fade out`}
                      title="Double-click to reset to default (0)"
                      min={0}
                      max={Math.round(clipSpan * 100) / 100}
                      step={0.1}
                      value={fadeOut}
                      onChange={(e) => handleFadeOutChange(parseFloat(e.target.value))}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleFadeOutChange(0);
                      }}
                      className="subspace-range w-20 focus-visible:outline-2 focus-visible:outline-cyan-300"
                    />
                    <span className="min-w-8 text-right text-cyan-300 whitespace-nowrap">
                      {formatFadeValue(fadeOut)}
                    </span>
                  </label>
                </div>
              </div>

              {/* Section 3: Per-Effect Marker Triggers */}
              {(() => {
                const sortedMarkers = [...audioMarkers].sort((a, b) => a.percent - b.percent);
                const triggerOptions = getEffectMarkerTriggerOptions(editingClip.effectKey);
                const resolvedAction =
                  editingClip.markerTriggerAction ??
                  getDefaultEffectMarkerTriggerAction(editingClip.effectKey);
                const selectedIds = editingClip.markerTriggerIds ?? [];
                const validSelectedIds = selectedIds.filter((id) =>
                  sortedMarkers.some((m) => m.id === id),
                );
                const hasActiveTriggers = validSelectedIds.length > 0;

                const toggleMarkerTrigger = (markerId: string) => {
                  const exists = validSelectedIds.includes(markerId);
                  const nextIds = exists
                    ? validSelectedIds.filter((id) => id !== markerId)
                    : [...validSelectedIds, markerId];
                  onUpdateClip(editingClip.id, {
                    markerTriggerIds: nextIds.length > 0 ? nextIds : undefined,
                    markerTriggerAction:
                      nextIds.length > 0
                        ? editingClip.markerTriggerAction ??
                          getDefaultEffectMarkerTriggerAction(editingClip.effectKey)
                        : undefined,
                  });
                };

                const formatMarkerTime = (pct: number) => {
                  if (trackDuration <= 0) return `${pct.toFixed(1)}%`;
                  const sec = (pct / 100) * trackDuration;
                  const m = Math.floor(sec / 60);
                  const s = Math.floor(sec % 60);
                  const tenths = Math.floor((sec % 1) * 10);
                  return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
                };

                return (
                  <div
                    role="group"
                    aria-label={`${meta.label} marker triggers`}
                    className="pt-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2">
                        <Zap
                          className={`w-3.5 h-3.5 ${
                            hasActiveTriggers ? 'text-fuchsia-300' : 'text-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-medium text-slate-400">
                          Marker Triggers
                        </span>
                        {triggerOptions.length > 1 ? (
                          <select
                            aria-label={`${meta.label} marker trigger action`}
                            value={resolvedAction}
                            onChange={(e) =>
                              onUpdateClip(editingClip.id, {
                                markerTriggerAction: e.target.value as EffectMarkerTriggerAction,
                              })
                            }
                            className="bg-slate-900/80 border border-slate-800 rounded-md px-2 py-0.5 text-[11px] font-medium text-fuchsia-200 focus:outline-none focus:border-fuchsia-400/60 cursor-pointer"
                          >
                            {triggerOptions.map((opt) => (
                              <option key={opt.id} value={opt.id} className="bg-slate-950 text-slate-100">
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-fuchsia-200/85">
                            · {triggerOptions[0].label}
                          </span>
                        )}
                      </div>

                      {sortedMarkers.length > 0 && (
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const allIds = sortedMarkers.map((m) => m.id);
                              onUpdateClip(editingClip.id, {
                                markerTriggerIds: allIds,
                                markerTriggerAction:
                                  editingClip.markerTriggerAction ??
                                  getDefaultEffectMarkerTriggerAction(editingClip.effectKey),
                              });
                            }}
                            disabled={validSelectedIds.length === sortedMarkers.length}
                            className="px-2 py-0.5 rounded bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-[10px] font-medium text-slate-300 hover:text-fuchsia-200 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
                          >
                            All
                          </button>
                          {hasActiveTriggers && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, {
                                  markerTriggerIds: undefined,
                                  markerTriggerAction: undefined,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-slate-900/70 hover:bg-rose-500/20 border border-slate-800 text-[10px] font-medium text-slate-300 hover:text-rose-200 transition cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {sortedMarkers.length === 0 ? (
                      <div className="flex items-center gap-2.5 text-xs text-slate-400">
                        <span>No cue markers placed on this track yet.</span>
                        {onOpenMarkerModal && (
                          <button
                            type="button"
                            onClick={onOpenMarkerModal}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[11px] font-medium text-amber-200 transition cursor-pointer"
                          >
                            <Flag className="w-3 h-3" aria-hidden="true" />
                            <span>Add Markers</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sortedMarkers.map((marker, idx) => {
                          const isSelected = validSelectedIds.includes(marker.id);
                          const inClipSpan =
                            marker.percent >= editingClip.start - 0.05 &&
                            marker.percent <= editingClip.end + 0.05;
                          const labelText = marker.label?.trim()
                            ? `#${idx + 1} ${marker.label.trim().slice(0, 14)}`
                            : `#${idx + 1}`;
                          return (
                            <button
                              key={marker.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => toggleMarkerTrigger(marker.id)}
                              title={`${labelText} at ${formatMarkerTime(marker.percent)} (${marker.percent.toFixed(1)}%)${
                                inClipSpan ? '' : ' · Outside current clip span'
                              }`}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-mono-tabular font-medium transition cursor-pointer ${
                                isSelected
                                  ? 'bg-fuchsia-500/25 border-fuchsia-400/60 text-fuchsia-100'
                                  : inClipSpan
                                    ? 'bg-slate-900/65 border-slate-800 text-slate-300 hover:border-fuchsia-400/50 hover:text-fuchsia-200'
                                    : 'bg-slate-950/40 border-slate-800/70 text-slate-500 hover:border-slate-700 hover:text-slate-300'
                              }`}
                            >
                              <span>{labelText}</span>
                              <span className="text-[10px] opacity-65">
                                {formatMarkerTime(marker.percent)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {(effectiveTab === 'effect' || effectiveTab === 'path') && (
          <div className="w-full flex flex-wrap items-start gap-2.5 pb-2">
          {effectiveTab === 'effect' && (
          <>
          {/* Surface Material / Texture Style for Tunnel & Portal Clips */}
          {supportsSurface && (
            <div
              role="group"
              aria-label="Clip surface material and texture pattern"
              className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(editingClip.id, {
                    solidTunnel: undefined,
                    tunnelTextureStyle: undefined,
                  })
                }
                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  editingClip.solidTunnel === undefined &&
                  editingClip.tunnelTextureStyle === undefined
                    ? 'bg-slate-700/80 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Auto
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(editingClip.id, {
                    solidTunnel: false,
                  })
                }
                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  editingClip.solidTunnel === false
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Wire
              </button>
              {TUNNEL_TEXTURE_STYLE_OPTIONS.map((opt) => {
                const active =
                  editingClip.solidTunnel === true &&
                  editingClip.tunnelTextureStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        solidTunnel: true,
                        tunnelTextureStyle: opt.id as TunnelTextureStyle,
                      })
                    }
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(editingClip.id, {
                    solidTunnel: true,
                    tunnelTextureStyle: 'image',
                    tunnelImageMirror: editingClip.tunnelImageMirror ?? true,
                    tunnelImageId:
                      editingClip.tunnelImageId ??
                      customFractalImages[0]?.id ??
                      BUILTIN_FRACTAL_IMAGES[0].id,
                  })
                }
                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  editingClip.solidTunnel === true &&
                  editingClip.tunnelTextureStyle === 'image'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Image
              </button>
            </div>
          )}

          {/* Tunnel Wall Image Picker & Mapping Controls */}
          {supportsSurface &&
            editingClip.solidTunnel === true &&
            editingClip.tunnelTextureStyle === 'image' && (() => {
              const activeTunnelImgId =
                editingClip.tunnelImageId ??
                customFractalImages[0]?.id ??
                BUILTIN_FRACTAL_IMAGES[0].id;
              return (
                <div className="w-full bg-slate-950/60 border border-cyan-500/25 rounded-lg p-2.5 flex flex-col gap-2">
                  <input
                    ref={fractalImageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0 && onImportFractalImages) {
                        onImportFractalImages(e.target.files, editingClip.id);
                      }
                      e.target.value = '';
                    }}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-cyan-200">
                        Tunnel Wall Image
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {customFractalImages.length > 0
                          ? `${customFractalImages.length} uploaded · select an image or drop one on canvas`
                          : 'Upload PNG/JPG/WebP or pick a built-in artwork'}
                      </span>
                    </div>

                    {onImportFractalImages && (
                      <button
                        type="button"
                        onClick={() => fractalImageInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[11px] font-medium text-cyan-100 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        Upload Image
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {customFractalImages.map((img) => {
                      const selected = activeTunnelImgId === img.id;
                      return (
                        <div
                          key={img.id}
                          className={`relative group shrink-0 w-24 rounded-lg overflow-hidden border transition ${
                            selected
                              ? 'border-cyan-400 ring-1 ring-cyan-400/50 bg-cyan-950/40'
                              : 'border-slate-700/70 hover:border-slate-500 bg-slate-900/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateClip(editingClip.id, {
                                solidTunnel: true,
                                tunnelTextureStyle: 'image',
                                tunnelImageId: img.id,
                              })
                            }
                            className="w-full text-left cursor-pointer block"
                            title={`Map "${img.name}" (${img.width}×${img.height}) onto tunnel walls`}
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.name}
                              className="w-full h-12 object-cover bg-slate-950"
                            />
                            <div className="px-1.5 py-0.5 text-[10px] truncate text-slate-200">
                              {img.name}
                            </div>
                          </button>
                          {onDeleteFractalImage && (
                            <button
                              type="button"
                              onClick={() => onDeleteFractalImage(img.id)}
                              title={`Remove ${img.name}`}
                              aria-label={`Remove ${img.name}`}
                              className="absolute top-0.5 right-0.5 p-0.5 rounded bg-slate-950/80 text-slate-300 hover:text-rose-300 hover:bg-rose-950/90 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {BUILTIN_FRACTAL_IMAGES.map((entry) => {
                      const selected = activeTunnelImgId === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              solidTunnel: true,
                              tunnelTextureStyle: 'image',
                              tunnelImageId: entry.id,
                            })
                          }
                          className={`shrink-0 px-2.5 py-2 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between h-[68px] w-28 ${
                            selected
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                              : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="text-[9px] uppercase tracking-wider text-cyan-300/80 font-semibold">
                            Built-in
                          </span>
                          <span className="text-[11px] font-medium leading-tight">
                            {entry.name.replace(' (Built-in)', '')}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <AnimatableSlider
                      label="Length Tile"
                      ariaLabel="Tunnel image repeat along length"
                      paramKey="tunnelImageRepeatU"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={1}
                      max={24}
                      step={0.5}
                      value={editingClip.tunnelImageRepeatU ?? 8}
                      formatValue={(v) => `${v.toFixed(1)}×`}
                      sliderWidthClass="w-20"
                      valueWidthClass="w-10"
                    />
                    {(() => {
                      const isMirrorEdges = editingClip.tunnelImageMirror !== false;
                      const wrapStep = isMirrorEdges ? 2 : 1;
                      const rawWrap = editingClip.tunnelImageRepeatV ?? 2;
                      const displayWrap = isMirrorEdges
                        ? Math.max(2, Math.round(rawWrap / 2) * 2)
                        : Math.max(1, Math.round(rawWrap));
                      return (
                        <>
                          <AnimatableSlider
                            label="Wrap Tile"
                            ariaLabel="Tunnel image repeat around walls"
                            paramKey="tunnelImageRepeatV"
                            clip={editingClip}
                            onUpdateClip={onUpdateClip}
                            min={wrapStep}
                            max={8}
                            step={wrapStep}
                            value={displayWrap}
                            formatValue={(v) => `${Math.round(v)}×`}
                            sliderWidthClass="w-20"
                            valueWidthClass="w-8"
                          />
                          <AnimatableSlider
                            label="Brightness"
                            ariaLabel="Tunnel image wall brightness"
                            paramKey="tunnelImageBrightness"
                            clip={editingClip}
                            onUpdateClip={onUpdateClip}
                            min={0.2}
                            max={2.5}
                            step={0.05}
                            value={editingClip.tunnelImageBrightness ?? 1.0}
                            formatValue={(v) => `${Math.round(v * 100)}%`}
                            sliderWidthClass="w-20"
                            valueWidthClass="w-10"
                          />
                          <div
                            role="group"
                            aria-label="Tunnel image edge wrapping mode"
                            className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                          >
                            <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Edges</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, { tunnelImageMirror: true })
                              }
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                isMirrorEdges
                                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              Mirror
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, { tunnelImageMirror: false })
                              }
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                !isMirrorEdges
                                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              Tile
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })()}

          {/* Wall Rotation & Speed for Tunnel Walls Clips */}
          {isTunnelClip && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Tunnel wall rotation mode"
                className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
              >
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Wall Spin</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelWallRotation: undefined,
                      tunnelWallRotationSpeed: undefined,
                    })
                  }
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    editingClip.tunnelWallRotation === undefined
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelWallRotation: false,
                    })
                  }
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    editingClip.tunnelWallRotation === false
                      ? 'bg-slate-700/80 text-slate-100 border border-slate-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Off
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelWallRotation: true,
                      tunnelWallRotationSpeed: editingClip.tunnelWallRotationSpeed ?? 0.8,
                    })
                  }
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    editingClip.tunnelWallRotation === true
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Rotate
                </button>
              </div>

              <div
                role="group"
                aria-label="Tunnel wall built-in light rings"
                className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
              >
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Light Rings</span>
                <button
                  type="button"
                  aria-pressed={editingClip.tunnelLightRings !== false}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelLightRings: undefined,
                    })
                  }
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    editingClip.tunnelLightRings !== false
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  On
                </button>
                <button
                  type="button"
                  aria-pressed={editingClip.tunnelLightRings === false}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelLightRings: false,
                    })
                  }
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    editingClip.tunnelLightRings === false
                      ? 'bg-slate-700/80 text-slate-100 border border-slate-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Off
                </button>
              </div>

              {editingClip.tunnelWallRotation === true && (
                <AnimatableSlider
                  label="Speed"
                  ariaLabel="Tunnel wall rotation speed"
                  paramKey="tunnelWallRotationSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-3.0}
                  max={3.0}
                  step={0.1}
                  value={editingClip.tunnelWallRotationSpeed ?? 0.8}
                  onValueChange={(val) => onUpdateClip(editingClip.id, { tunnelWallRotation: true, tunnelWallRotationSpeed: val })}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                  sliderWidthClass="w-24"
                  valueWidthClass="w-12"
                />
              )}

              {/* Tunnel Geometry, Speed, Twist & Colour Overrides */}
              <div className="w-full flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Shape"
                  ariaLabel="Tunnel cross-section roundness"
                  paramKey="tunnelRoundness"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={1}
                  step={0.05}
                  value={editingClip.tunnelRoundness ?? 0.35}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  displayValue={editingClip.tunnelRoundness === undefined ? 'Auto' : undefined}
                  valueWidthClass="w-10"
                  prefixSlot={<button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          tunnelRoundness: undefined,
                          ...(editingClip.paramAnimations?.tunnelRoundness
                            ? {
                                paramAnimations: {
                                  ...editingClip.paramAnimations,
                                  tunnelRoundness: { ...editingClip.paramAnimations.tunnelRoundness, enabled: false },
                                },
                              }
                            : {}),
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium transition cursor-pointer ${
                        editingClip.tunnelRoundness === undefined && !editingClip.paramAnimations?.tunnelRoundness?.enabled
                          ? 'bg-slate-700/80 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Auto
                    </button>}
                />

                <AnimatableSlider
                  label="Width"
                  ariaLabel="Tunnel radius"
                  paramKey="tunnelRadius"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={5.0}
                  max={12.0}
                  step={0.2}
                  value={editingClip.tunnelRadius ?? 7.5}
                  formatValue={(v) => `${v.toFixed(1)}m`}
                  displayValue={editingClip.tunnelRadius === undefined ? 'Auto' : undefined}
                  valueWidthClass="w-9"
                  prefixSlot={<button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          tunnelRadius: undefined,
                          ...(editingClip.paramAnimations?.tunnelRadius
                            ? {
                                paramAnimations: {
                                  ...editingClip.paramAnimations,
                                  tunnelRadius: { ...editingClip.paramAnimations.tunnelRadius, enabled: false },
                                },
                              }
                            : {}),
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium transition cursor-pointer ${
                        editingClip.tunnelRadius === undefined && !editingClip.paramAnimations?.tunnelRadius?.enabled
                          ? 'bg-slate-700/80 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Auto
                    </button>}
                />

                <AnimatableSlider
                  label="Flight"
                  ariaLabel="Tunnel flight speed"
                  paramKey="tunnelFlightSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={editingClip.tunnelFlightSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  sliderWidthClass="w-18"
                  valueWidthClass="w-9"
                />

                <button
                  type="button"
                  aria-pressed={Boolean(editingClip.tunnelReverse)}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      tunnelReverse: editingClip.tunnelReverse ? undefined : true,
                    })
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.tunnelReverse
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/40'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reverse
                </button>

                <AnimatableSlider
                  label="Tex Scroll"
                  ariaLabel="Tunnel texture scroll speed"
                  paramKey="tunnelScrollSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-2.0}
                  max={3.0}
                  step={0.1}
                  value={editingClip.tunnelScrollSpeed ?? 1.0}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                  sliderWidthClass="w-18"
                  valueWidthClass="w-9"
                />

                <AnimatableSlider
                  label="Twist"
                  ariaLabel="Tunnel twist roll rate"
                  paramKey="tunnelTwistRate"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-0.6}
                  max={0.6}
                  step={0.02}
                  value={editingClip.tunnelTwistRate ?? 0}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                  displayValue={editingClip.tunnelTwistRate === undefined ? 'Auto' : undefined}
                  sliderWidthClass="w-18"
                  valueWidthClass="w-10"
                  prefixSlot={<button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          tunnelTwistRate: undefined,
                          ...(editingClip.paramAnimations?.tunnelTwistRate
                            ? {
                                paramAnimations: {
                                  ...editingClip.paramAnimations,
                                  tunnelTwistRate: { ...editingClip.paramAnimations.tunnelTwistRate, enabled: false },
                                },
                              }
                            : {}),
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium transition cursor-pointer ${
                        editingClip.tunnelTwistRate === undefined && !editingClip.paramAnimations?.tunnelTwistRate?.enabled
                          ? 'bg-slate-700/80 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Auto
                    </button>}
                />

                {(() => {
                  const rawColorKfs = editingClip.tunnelColorKeyframes ?? [];
                  const sortedColorKfs = [...rawColorKfs].sort((a, b) => a.time - b.time);
                  const hasColorKfs = sortedColorKfs.length > 0;
                  const activeColorKf = hasColorKfs
                    ? sortedColorKfs.find((k) => k.id === selectedColorKfId) ?? sortedColorKfs[0]
                    : null;
                  const activeColorKfIdx = activeColorKf
                    ? sortedColorKfs.findIndex((k) => k.id === activeColorKf.id)
                    : -1;

                  const playheadGlobalPct =
                    trackDuration > 0 ? (currentTime / trackDuration) * 100 : 0;
                  const playheadClipPct = Math.max(
                    0,
                    Math.min(100, ((playheadGlobalPct - editingClip.start) / clipSpan) * 100),
                  );
                  const isPlayheadInClip =
                    trackDuration > 0 &&
                    playheadGlobalPct >= editingClip.start &&
                    playheadGlobalPct <= editingClip.end;

                  const defaultPal = THEME_PALETTES[editingClip.theme ?? defaultTheme];
                  const fallbackPrimary = `#${defaultPal.tunnelHex.toString(16).padStart(6, '0')}`;
                  const fallbackAccent = `#${defaultPal.accentHex.toString(16).padStart(6, '0')}`;

                  const curColorMode: TunnelColorMode = activeColorKf
                    ? activeColorKf.colorMode
                    : editingClip.tunnelColorMode ??
                      (editingClip.tunnelPrimaryColor ||
                      editingClip.tunnelAccentColor ||
                      editingClip.tunnelWallBaseColor
                        ? 'custom'
                        : 'theme');
                  const curPrimary = activeColorKf
                    ? activeColorKf.primaryColor
                    : editingClip.tunnelPrimaryColor ?? fallbackPrimary;
                  const curAccent = activeColorKf
                    ? activeColorKf.accentColor
                    : editingClip.tunnelAccentColor ?? fallbackAccent;
                  const curWallBase = activeColorKf
                    ? activeColorKf.wallBaseColor
                    : editingClip.tunnelWallBaseColor ?? '#ffffff';
                  const curHueShift = activeColorKf
                    ? activeColorKf.hueShift
                    : editingClip.tunnelHueShift ?? 0;

                  const updateActiveColor = (
                    patch: Partial<Omit<TunnelColorKeyframe, 'id' | 'time'>> & {
                      resetPrimary?: boolean;
                      resetAccent?: boolean;
                      resetWallBase?: boolean;
                    },
                  ) => {
                    if (activeColorKf) {
                      const nextKfs = rawColorKfs.map((k) =>
                        k.id === activeColorKf.id
                          ? {
                              ...k,
                              colorMode: patch.colorMode ?? k.colorMode,
                              primaryColor: patch.resetPrimary
                                ? fallbackPrimary
                                : (patch.primaryColor ?? k.primaryColor),
                              accentColor: patch.resetAccent
                                ? fallbackAccent
                                : (patch.accentColor ?? k.accentColor),
                              wallBaseColor: patch.resetWallBase
                                ? '#ffffff'
                                : (patch.wallBaseColor ?? k.wallBaseColor),
                              hueShift: patch.hueShift ?? k.hueShift,
                              easing: patch.easing ?? k.easing,
                            }
                          : k,
                      );
                      onUpdateClip(editingClip.id, { tunnelColorKeyframes: nextKfs });
                    } else {
                      const clipPatch: Partial<TimelineEffectClip> = {};
                      if (patch.colorMode !== undefined) {
                        clipPatch.tunnelColorMode =
                          patch.colorMode === 'theme' ? undefined : patch.colorMode;
                      }
                      if (patch.resetPrimary) {
                        clipPatch.tunnelPrimaryColor = undefined;
                      } else if (patch.primaryColor !== undefined) {
                        clipPatch.tunnelPrimaryColor = patch.primaryColor;
                        if (!editingClip.tunnelColorMode && patch.colorMode === undefined) {
                          clipPatch.tunnelColorMode = 'custom';
                        }
                      }
                      if (patch.resetAccent) {
                        clipPatch.tunnelAccentColor = undefined;
                      } else if (patch.accentColor !== undefined) {
                        clipPatch.tunnelAccentColor = patch.accentColor;
                        if (!editingClip.tunnelColorMode && patch.colorMode === undefined) {
                          clipPatch.tunnelColorMode = 'custom';
                        }
                      }
                      if (patch.resetWallBase) {
                        clipPatch.tunnelWallBaseColor = undefined;
                      } else if (patch.wallBaseColor !== undefined) {
                        clipPatch.tunnelWallBaseColor = patch.wallBaseColor;
                        if (!editingClip.tunnelColorMode && patch.colorMode === undefined) {
                          clipPatch.tunnelColorMode = 'custom';
                        }
                      }
                      if (patch.hueShift !== undefined) {
                        clipPatch.tunnelHueShift =
                          Math.abs(patch.hueShift) < 0.5 ? undefined : patch.hueShift;
                      }
                      onUpdateClip(editingClip.id, clipPatch);
                    }
                  };

                  const selectColorKf = (kf: TunnelColorKeyframe) => {
                    setSelectedColorKfId(kf.id);
                    setSelectedParamKfTime(kf.time);
                    onSeek?.(editingClip.start + (kf.time / 100) * clipSpan);
                  };

                  const handleAddColorKeyframe = (explicitClipPct?: number) => {
                    const targetPct =
                      explicitClipPct !== undefined
                        ? Math.round(Math.max(0, Math.min(100, explicitClipPct)) * 10) / 10
                        : isPlayheadInClip
                          ? Math.round(playheadClipPct * 10) / 10
                          : !hasColorKfs
                            ? 0
                            : sortedColorKfs[sortedColorKfs.length - 1].time < 95
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (sortedColorKfs[sortedColorKfs.length - 1].time + 25) * 10,
                                  ) / 10,
                                )
                              : Math.round(
                                  ((sortedColorKfs[0].time +
                                    sortedColorKfs[sortedColorKfs.length - 1].time) /
                                    2) *
                                    10,
                                ) / 10;

                    const makeId = () =>
                      `ckf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

                    if (!hasColorKfs) {
                      const baseMode: TunnelColorMode =
                        curColorMode === 'theme' ? 'custom' : curColorMode;
                      const baseSettings = {
                        colorMode: baseMode,
                        primaryColor: curPrimary,
                        accentColor: curAccent,
                        wallBaseColor: curWallBase,
                        hueShift: curHueShift,
                        easing: 'smooth' as ParamKeyframeEasing,
                      };
                      if (targetPct > 3) {
                        const kfStart: TunnelColorKeyframe = {
                          id: makeId(),
                          time: 0,
                          ...baseSettings,
                        };
                        const kfNow: TunnelColorKeyframe = {
                          id: makeId(),
                          time: targetPct,
                          ...baseSettings,
                          primaryColor: curAccent,
                          accentColor: curPrimary,
                        };
                        onUpdateClip(editingClip.id, { tunnelColorKeyframes: [kfStart, kfNow] });
                        setSelectedColorKfId(kfNow.id);
                        setSelectedParamKfTime(kfNow.time);
                      } else {
                        const kfStart: TunnelColorKeyframe = {
                          id: makeId(),
                          time: targetPct,
                          ...baseSettings,
                        };
                        const kfEnd: TunnelColorKeyframe = {
                          id: makeId(),
                          time: 100,
                          ...baseSettings,
                          primaryColor: curAccent,
                          accentColor: curPrimary,
                        };
                        onUpdateClip(editingClip.id, { tunnelColorKeyframes: [kfStart, kfEnd] });
                        setSelectedColorKfId(kfStart.id);
                        setSelectedParamKfTime(kfStart.time);
                      }
                      return;
                    }

                    const existing = rawColorKfs.find((k) => Math.abs(k.time - targetPct) < 0.8);
                    if (existing) {
                      selectColorKf(existing);
                      return;
                    }

                    const sampled = evaluateTunnelColorKeyframes(rawColorKfs, targetPct / 100);
                    const newKf: TunnelColorKeyframe = {
                      id: makeId(),
                      time: targetPct,
                      colorMode: sampled?.colorMode ?? curColorMode,
                      primaryColor: sampled?.primaryColor ?? curPrimary,
                      accentColor: sampled?.accentColor ?? curAccent,
                      wallBaseColor: sampled?.wallBaseColor ?? curWallBase,
                      hueShift: Math.round(sampled?.hueShift ?? curHueShift),
                      easing: 'smooth',
                    };
                    onUpdateClip(editingClip.id, {
                      tunnelColorKeyframes: [...rawColorKfs, newKf],
                    });
                    setSelectedColorKfId(newKf.id);
                    setSelectedParamKfTime(newKf.time);
                  };

                  const handleDeleteColorKf = (kfId: string) => {
                    const next = rawColorKfs.filter((k) => k.id !== kfId);
                    onUpdateClip(editingClip.id, {
                      tunnelColorKeyframes: next.length > 0 ? next : undefined,
                    });
                    if (selectedColorKfId === kfId) {
                      const nextSel = next[0] ?? null;
                      setSelectedColorKfId(nextSel?.id ?? null);
                      setSelectedParamKfTime(nextSel ? nextSel.time : null);
                    }
                  };

                  const handleColorKfPointerDown =
                    (kf: TunnelColorKeyframe) =>
                    (e: React.PointerEvent<HTMLButtonElement>) => {
                      e.stopPropagation();
                      setSelectedColorKfId(kf.id);
                      setSelectedParamKfTime(kf.time);
                      setDraggingColorKfId(kf.id);
                      onSeek?.(editingClip.start + (kf.time / 100) * clipSpan);
                      e.currentTarget.setPointerCapture(e.pointerId);
                    };

                  const handleColorKfPointerMove =
                    (kfId: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
                      if (draggingColorKfId !== kfId || !colorKfBarRef.current) return;
                      const rect = colorKfBarRef.current.getBoundingClientRect();
                      if (rect.width <= 0) return;
                      const pct = Math.max(
                        0,
                        Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                      );
                      const rounded = Math.round(pct * 10) / 10;
                      const nextKfs = rawColorKfs.map((k) =>
                        k.id === kfId ? { ...k, time: rounded } : k,
                      );
                      onUpdateClip(editingClip.id, { tunnelColorKeyframes: nextKfs });
                      setSelectedParamKfTime(rounded);
                      onSeek?.(editingClip.start + (rounded / 100) * clipSpan);
                    };

                  const handleColorKfPointerUp =
                    (kfId: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
                      if (draggingColorKfId === kfId) {
                        setDraggingColorKfId(null);
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      }
                    };

                  const gradientPreviewBg =
                    sortedColorKfs.length >= 2
                      ? `linear-gradient(to right, ${sortedColorKfs
                          .map((k) => `${k.primaryColor} ${k.time}%`)
                          .join(', ')})`
                      : sortedColorKfs.length === 1
                        ? sortedColorKfs[0].primaryColor
                        : undefined;

                  return (
                    <div className="basis-full flex flex-col gap-2 bg-slate-900/65 p-2.5 rounded-xl border border-slate-700/60">
                      {/* Row 1: Colour Mode + Presets */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="group"
                          aria-label="Tunnel wall colour mode"
                          className="flex flex-wrap items-center gap-1 bg-slate-950/75 p-1 rounded-xl border border-slate-700/60"
                        >
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 pl-1.5 pr-1">
                            <Palette className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                            <span>Wall Colour</span>
                          </span>
                          {TUNNEL_COLOR_MODE_OPTIONS.map((opt) => {
                            const active = curColorMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateActiveColor({ colorMode: opt.id })}
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                  active
                                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/45'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        <div
                          role="group"
                          aria-label="Tunnel wall colour presets"
                          className="flex flex-wrap items-center gap-1"
                        >
                          {TUNNEL_COLOR_PRESETS.map((preset) => {
                            const isMatch =
                              curPrimary.toLowerCase() === preset.primaryColor.toLowerCase() &&
                              curAccent.toLowerCase() === preset.accentColor.toLowerCase();
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateActiveColor({
                                    colorMode: preset.mode,
                                    primaryColor: preset.primaryColor,
                                    accentColor: preset.accentColor,
                                    wallBaseColor: preset.wallBaseColor,
                                  })
                                }
                                title={`${preset.label} (${preset.mode})`}
                                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-medium border transition cursor-pointer ${
                                  isMatch
                                    ? 'bg-slate-800 text-white border-cyan-400/55'
                                    : 'bg-slate-950/70 text-slate-300 border-slate-700/60 hover:border-slate-500 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                                  style={{
                                    background: `linear-gradient(135deg, ${preset.primaryColor} 50%, ${preset.accentColor} 50%)`,
                                  }}
                                />
                                <span>{preset.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Row 2: Colour Pickers + Hue Shift + Cycle Speed */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-200 bg-slate-950/75 px-2.5 py-1 rounded-xl border border-slate-700/60">
                          <span className="text-slate-400">Primary</span>
                          {!hasColorKfs && (
                            <button
                              type="button"
                              onClick={() => updateActiveColor({ resetPrimary: true })}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                                editingClip.tunnelPrimaryColor === undefined
                                  ? 'bg-slate-700/80 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Auto
                            </button>
                          )}
                          <input
                            type="color"
                            aria-label="Tunnel primary glow color"
                            value={curPrimary}
                            onChange={(e) =>
                              updateActiveColor({ primaryColor: e.target.value })
                            }
                            className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                          />

                          <span className="text-slate-400 ml-1">Accent</span>
                          {!hasColorKfs && (
                            <button
                              type="button"
                              onClick={() => updateActiveColor({ resetAccent: true })}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                                editingClip.tunnelAccentColor === undefined
                                  ? 'bg-slate-700/80 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Auto
                            </button>
                          )}
                          <input
                            type="color"
                            aria-label="Tunnel accent color"
                            value={curAccent}
                            onChange={(e) =>
                              updateActiveColor({ accentColor: e.target.value })
                            }
                            className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                          />

                          <span className="text-slate-400 ml-1">Wall Tint</span>
                          {!hasColorKfs && (
                            <button
                              type="button"
                              onClick={() => updateActiveColor({ resetWallBase: true })}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                                editingClip.tunnelWallBaseColor === undefined
                                  ? 'bg-slate-700/80 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Auto
                            </button>
                          )}
                          <input
                            type="color"
                            aria-label="Tunnel wall surface base tint"
                            value={curWallBase}
                            onChange={(e) =>
                              updateActiveColor({ wallBaseColor: e.target.value })
                            }
                            className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                          />
                        </div>

                        {hasColorKfs ? (
                          <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-950/75 px-2.5 py-1.5 rounded-xl border border-cyan-500/30">
                            <span className="text-cyan-300 font-sans">Hue Shift</span>
                            <input
                              type="range"
                              aria-label="Keyframe tunnel hue shift"
                              min={-180}
                              max={180}
                              step={5}
                              value={Math.round(curHueShift)}
                              onChange={(e) =>
                                updateActiveColor({ hueShift: parseFloat(e.target.value) })
                              }
                              className="w-20 accent-cyan-400 cursor-pointer"
                            />
                            <span className="w-10 text-right text-cyan-200">
                              {curHueShift >= 0 ? '+' : ''}
                              {Math.round(curHueShift)}°
                            </span>
                          </label>
                        ) : (
                          <AnimatableSlider
                            label="Hue Shift"
                            ariaLabel="Tunnel wall hue shift"
                            paramKey="tunnelHueShift"
                            clip={editingClip}
                            onUpdateClip={onUpdateClip}
                            min={-180}
                            max={180}
                            step={5}
                            value={editingClip.tunnelHueShift ?? 0}
                            isInteger
                            formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}°`}
                            sliderWidthClass="w-20"
                            valueWidthClass="w-10"
                          />
                        )}

                        {(curColorMode === 'gradient' || curColorMode === 'rainbow') && (
                          <AnimatableSlider
                            label="Cycle Speed"
                            ariaLabel="Tunnel wall colour cycle speed"
                            paramKey="tunnelColorCycleSpeed"
                            clip={editingClip}
                            onUpdateClip={onUpdateClip}
                            min={0.1}
                            max={4.0}
                            step={0.1}
                            value={editingClip.tunnelColorCycleSpeed ?? 1.0}
                            formatValue={(v) => `${v.toFixed(1)}x`}
                            sliderWidthClass="w-18"
                            valueWidthClass="w-8"
                          />
                        )}
                      </div>

                      {/* Row 3: Colour Keyframes Strip */}
                      <div className="flex flex-wrap items-center gap-2 bg-slate-950/75 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Diamond className="w-3 h-3 text-fuchsia-300" aria-hidden="true" />
                          <span className="text-[11px] font-medium text-slate-300">
                            Colour Keyframes
                          </span>
                        </div>

                        {hasColorKfs && (
                          <>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={activeColorKfIdx <= 0}
                                onClick={() => {
                                  const prev = sortedColorKfs[activeColorKfIdx - 1];
                                  if (prev) selectColorKf(prev);
                                }}
                                title="Previous colour keyframe"
                                aria-label="Previous colour keyframe"
                                className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <span className="px-1.5 text-[11px] font-mono-tabular text-fuchsia-200 whitespace-nowrap">
                                {activeColorKfIdx + 1}/{sortedColorKfs.length}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  activeColorKfIdx < 0 ||
                                  activeColorKfIdx >= sortedColorKfs.length - 1
                                }
                                onClick={() => {
                                  const next = sortedColorKfs[activeColorKfIdx + 1];
                                  if (next) selectColorKf(next);
                                }}
                                title="Next colour keyframe"
                                aria-label="Next colour keyframe"
                                className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                              >
                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>

                            <div
                              ref={colorKfBarRef}
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0) return;
                                const localPct = Math.max(
                                  0,
                                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                                );
                                setSelectedParamKfTime(Math.round(localPct * 10) / 10);
                                onSeek?.(editingClip.start + (localPct / 100) * clipSpan);
                              }}
                              onDoubleClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0) return;
                                const localPct = Math.max(
                                  0,
                                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                                );
                                handleAddColorKeyframe(localPct);
                              }}
                              title="Click to scrub · Double-click to add colour keyframe · Drag diamonds to retime"
                              className="relative flex-1 min-w-[140px] h-5 rounded-md bg-slate-900/95 border border-slate-700/70 cursor-pointer select-none overflow-visible"
                            >
                              {gradientPreviewBg && (
                                <div
                                  className="pointer-events-none absolute inset-x-0 top-1.5 bottom-1.5 rounded-sm opacity-60"
                                  style={{ background: gradientPreviewBg }}
                                />
                              )}
                              {isPlayheadInClip && (
                                <div
                                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/85 z-10"
                                  style={{ left: `${playheadClipPct}%` }}
                                />
                              )}
                              {sortedColorKfs.map((kf) => {
                                const isSelected = activeColorKf?.id === kf.id;
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    onPointerDown={handleColorKfPointerDown(kf)}
                                    onPointerMove={handleColorKfPointerMove(kf.id)}
                                    onPointerUp={handleColorKfPointerUp(kf.id)}
                                    onPointerCancel={handleColorKfPointerUp(kf.id)}
                                    onClick={(e) => e.stopPropagation()}
                                    title={`${kf.colorMode} (${kf.primaryColor}) @ ${Math.round(kf.time)}%`}
                                    aria-label={`Select colour keyframe at ${Math.round(kf.time)}%`}
                                    style={{
                                      left: `${kf.time}%`,
                                      backgroundColor: kf.primaryColor,
                                    }}
                                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition cursor-ew-resize z-20 ${
                                      isSelected
                                        ? 'scale-125 border-white shadow-[0_0_8px_rgba(255,255,255,0.85)]'
                                        : 'border-slate-950 hover:scale-110'
                                    }`}
                                  />
                                );
                              })}
                            </div>

                            {activeColorKf && (
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <label className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-200 bg-slate-900/80 px-2 py-0.5 rounded-lg border border-fuchsia-500/30">
                                  <span className="text-fuchsia-300 font-sans">Pos</span>
                                  <input
                                    type="range"
                                    aria-label="Selected colour keyframe position"
                                    min={0}
                                    max={100}
                                    step={0.5}
                                    value={activeColorKf.time}
                                    onChange={(e) => {
                                      const nextTime = parseFloat(e.target.value);
                                      const nextKfs = rawColorKfs.map((k) =>
                                        k.id === activeColorKf.id
                                          ? { ...k, time: nextTime }
                                          : k,
                                      );
                                      onUpdateClip(editingClip.id, {
                                        tunnelColorKeyframes: nextKfs,
                                      });
                                      setSelectedParamKfTime(nextTime);
                                      onSeek?.(
                                        editingClip.start + (nextTime / 100) * clipSpan,
                                      );
                                    }}
                                    className="w-14 accent-fuchsia-400 cursor-pointer"
                                  />
                                  <span className="w-8 text-right text-fuchsia-200">
                                    {Math.round(activeColorKf.time)}%
                                  </span>
                                </label>

                                <select
                                  aria-label="Colour keyframe easing"
                                  value={activeColorKf.easing ?? 'smooth'}
                                  onChange={(e) =>
                                    updateActiveColor({
                                      easing: e.target.value as ParamKeyframeEasing,
                                    })
                                  }
                                  className="bg-slate-900/90 border border-slate-700/70 rounded-lg px-1.5 py-0.5 text-[11px] text-fuchsia-200 focus-visible:outline-none cursor-pointer"
                                >
                                  {PARAM_KEYFRAME_EASING_OPTIONS.map((opt) => (
                                    <option
                                      key={opt.id}
                                      value={opt.id}
                                      className="bg-slate-950 text-slate-100"
                                    >
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </>
                        )}

                        <div className="flex items-center gap-1.5 ml-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAddColorKeyframe()}
                            title={
                              isPlayheadInClip
                                ? `Add colour keyframe at playhead (${Math.round(playheadClipPct)}%)`
                                : 'Add tunnel wall colour keyframe'
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 text-[11px] font-medium text-fuchsia-200 transition cursor-pointer"
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            <span>{hasColorKfs ? 'Add KF' : 'Enable Keyframes'}</span>
                          </button>
                          {activeColorKf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteColorKf(activeColorKf.id)}
                                title="Delete selected colour keyframe"
                                aria-label="Delete selected colour keyframe"
                                className="px-1.5 py-0.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/25 border border-slate-700/70 hover:border-rose-400/45 text-[11px] text-slate-300 hover:text-rose-200 transition cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateClip(editingClip.id, {
                                    tunnelColorKeyframes: undefined,
                                  });
                                  setSelectedColorKfId(null);
                                  setSelectedParamKfTime(null);
                                }}
                                title="Remove all colour keyframes"
                                className="px-1.5 py-0.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-[11px] text-slate-400 hover:text-slate-200 transition cursor-pointer"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Tunnel Light Rings Controls */}
          {isRingsClip &&
            (() => {
              const activeMorphShapes = resolveRingMorphShapes(
                editingClip.ringShape,
                editingClip.ringMorphShapes,
              );
              const isMorphing = activeMorphShapes.length >= 2;
              const morphableOptions = RING_SHAPE_OPTIONS.filter((o) => o.id !== 'auto');
              const allMorphSelected =
                morphableOptions.every((o) => activeMorphShapes.includes(o.id)) &&
                activeMorphShapes.length >= morphableOptions.length;

              const handleToggleRingShape = (shapeId: TunnelRingShape) => {
                const exists = activeMorphShapes.includes(shapeId);
                let nextShapes: TunnelRingShape[];
                if (exists) {
                  if (activeMorphShapes.length <= 1) return;
                  nextShapes = activeMorphShapes.filter((s) => s !== shapeId);
                } else {
                  nextShapes = [...activeMorphShapes, shapeId];
                }
                onUpdateClip(editingClip.id, {
                  ringShape: nextShapes[0] === 'auto' && nextShapes.length === 1 ? undefined : nextShapes[0],
                  ringMorphShapes: nextShapes.length > 1 ? nextShapes : undefined,
                });
              };

              return (
                <div className="w-full flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Light ring shape and morph sequence"
                    className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                  >
                    <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">
                      {isMorphing ? `Morph (${activeMorphShapes.length})` : 'Shape'}
                    </span>
                    {RING_SHAPE_OPTIONS.map((opt) => {
                      const orderIdx = activeMorphShapes.indexOf(opt.id);
                      const active = orderIdx !== -1;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleToggleRingShape(opt.id)}
                          title={
                            active && isMorphing
                              ? `Morph step #${orderIdx + 1} (click to remove)`
                              : 'Click to toggle shape in morph sequence'
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer inline-flex items-center gap-1 ${
                            active
                              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isMorphing && active && (
                            <span className="px-1 rounded bg-sky-400/25 text-[9px] font-mono-tabular text-sky-200">
                              {orderIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        if (allMorphSelected || isMorphing) {
                          const single = activeMorphShapes[0] ?? 'auto';
                          onUpdateClip(editingClip.id, {
                            ringShape: single === 'auto' ? undefined : single,
                            ringMorphShapes: undefined,
                          });
                        } else {
                          const allShapes: TunnelRingShape[] = [
                            'circle',
                            'hex',
                            'triangle',
                            'diamond',
                          ];
                          onUpdateClip(editingClip.id, {
                            ringShape: allShapes[0],
                            ringMorphShapes: allShapes,
                          });
                        }
                      }}
                      title={
                        isMorphing
                          ? 'Reset to single static shape'
                          : 'Cycle through Circle, Hexagon, Triangle, and Diamond'
                      }
                      className="px-2 py-0.5 rounded-lg text-[10px] font-semibold text-sky-300 hover:text-sky-100 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 transition cursor-pointer ml-0.5"
                    >
                      {isMorphing ? 'Single' : 'Morph All'}
                    </button>
                  </div>

                  {isMorphing && (
                    <AnimatableSlider
                      label="Morph Speed"
                      ariaLabel="Light ring shape morph speed"
                      paramKey="ringMorphSpeed"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.2}
                      max={3.0}
                      step={0.1}
                      value={editingClip.ringMorphSpeed ?? 1.0}
                      formatValue={(v) => `${v.toFixed(1)}x`}
                      valueWidthClass="w-8"
                      accentClass="text-sky-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                      borderClass="border-sky-500/35"
                      labelClass="text-sky-300 font-sans"
                    />
                  )}

                  <AnimatableSlider
                    label="Count"
                    ariaLabel="Tunnel ring count"
                    paramKey="ringCount"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={6}
                    max={52}
                    step={1}
                    value={editingClip.ringCount ?? 52}
                    isInteger
                    formatValue={(v) => `${v}`}
                    valueWidthClass="w-7"
                    accentClass="text-sky-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                  />

                  <AnimatableSlider
                    label="Thickness"
                    ariaLabel="Tunnel ring thickness"
                    paramKey="ringThickness"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={2.8}
                    step={0.1}
                    value={editingClip.ringThickness ?? 1.0}
                    formatValue={(v) => `${v.toFixed(1)}x`}
                    valueWidthClass="w-8"
                    accentClass="text-sky-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                  />

                  <AnimatableSlider
                    label="Pulse Speed"
                    ariaLabel="Tunnel ring wave speed"
                    paramKey="ringWaveSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.2}
                    max={3.0}
                    step={0.1}
                    value={editingClip.ringWaveSpeed ?? 1.0}
                    formatValue={(v) => `${v.toFixed(1)}x`}
                    valueWidthClass="w-8"
                    accentClass="text-sky-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                  />

                  <AnimatableSlider
                    label="Flight Speed"
                    ariaLabel="Light ring flight speed along path"
                    paramKey="tunnelFlightSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.3}
                    max={2.8}
                    step={0.1}
                    value={editingClip.tunnelFlightSpeed ?? 1.0}
                    formatValue={(v) => `${v.toFixed(1)}x`}
                    valueWidthClass="w-8"
                    accentClass="text-sky-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                  />

                  <button
                    type="button"
                    aria-pressed={Boolean(editingClip.ringReverse)}
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        ringReverse: editingClip.ringReverse ? undefined : true,
                      })
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                      editingClip.ringReverse
                        ? 'bg-sky-500/25 text-sky-200 border-sky-400/40'
                        : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reverse
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60">
                    <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Colour</span>
                    {RING_COLOR_MODE_OPTIONS.map((opt) => {
                      const active = (editingClip.ringColorMode ?? 'alternating') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              ringColorMode:
                                opt.id === 'alternating'
                                  ? undefined
                                  : (opt.id as TunnelRingColorMode),
                            })
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {(editingClip.ringColorMode ?? 'alternating') === 'custom' && (
                      <input
                        type="color"
                        aria-label="Custom light ring color"
                        value={editingClip.ringCustomColor ?? '#00f0ff'}
                        onChange={(e) =>
                          onUpdateClip(editingClip.id, { ringCustomColor: e.target.value })
                        }
                        className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0 mx-1"
                      />
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Light rings follow effect path"
                    className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                  >
                    <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Follow</span>
                    {RING_FOLLOW_TARGET_OPTIONS.map((opt) => {
                      const active = (editingClip.ringFollowTarget ?? 'none') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              ringFollowTarget:
                                opt.id === 'none'
                                  ? undefined
                                  : (opt.id as TunnelRingFollowTarget),
                            })
                          }
                          title={
                            opt.id === 'none'
                              ? 'Follow the tunnel / ring path'
                              : opt.id === 'auto'
                                ? 'Automatically follow active Cloud Gaps, City Route, or 3D Plane'
                                : `Follow active ${opt.label} path when layered together`
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </>
          )}

          {/* Tunnel & Light Rings Path Mode & Timeline Keyframes */}
          {effectiveTab === 'path' && (isTunnelClip || isRingsClip) &&
            (() => {
                const rawKfs = rawTunnelKfs;
                const sortedKfs = sortedTunnelKfs;
                const hasKeyframes = sortedKfs.length > 0;
                const activeKf = activeTunnelKf;
                const activeKfIndex = activeKf
                  ? sortedKfs.findIndex((k) => k.id === activeKf.id)
                  : -1;

                const playheadGlobalPct =
                  trackDuration > 0 ? (currentTime / trackDuration) * 100 : 0;
                const playheadClipPct = Math.max(
                  0,
                  Math.min(100, ((playheadGlobalPct - editingClip.start) / clipSpan) * 100),
                );
                const isPlayheadInClip =
                  trackDuration > 0 &&
                  playheadGlobalPct >= editingClip.start &&
                  playheadGlobalPct <= editingClip.end;

                const curMode = activeKf
                  ? activeKf.mode
                  : editingClip.tunnelPathMode ?? 'auto';
                const curStraight = activeKf
                  ? activeKf.straightLength
                  : editingClip.tunnelStraightLength ?? 28;
                const curTurnLen = activeKf
                  ? activeKf.turnLength
                  : editingClip.tunnelTurnLength ?? 36;
                const curTurnDir = activeKf
                  ? activeKf.turnDirection
                  : editingClip.tunnelTurnDirection ?? 0;
                const curTurnAmount = activeKf
                  ? activeKf.turnAmount
                  : editingClip.tunnelTurnAmount ?? 1.0;

                const updateActivePath = (patch: Partial<TunnelPathKeyframe>) => {
                  if (activeKf) {
                    const nextKfs = rawKfs.map((k) =>
                      k.id === activeKf.id ? { ...k, ...patch } : k,
                    );
                    onUpdateClip(editingClip.id, { tunnelPathKeyframes: nextKfs });
                  } else {
                    const clipPatch: Partial<TimelineEffectClip> = {};
                    if (patch.mode !== undefined) {
                      clipPatch.tunnelPathMode = patch.mode === 'auto' ? undefined : 'manual';
                    }
                    if (patch.straightLength !== undefined) {
                      clipPatch.tunnelStraightLength = patch.straightLength;
                    }
                    if (patch.turnLength !== undefined) {
                      clipPatch.tunnelTurnLength = patch.turnLength;
                    }
                    if (patch.turnDirection !== undefined) {
                      clipPatch.tunnelTurnDirection = patch.turnDirection;
                    }
                    if (patch.turnAmount !== undefined) {
                      clipPatch.tunnelTurnAmount = patch.turnAmount;
                    }
                    onUpdateClip(editingClip.id, clipPatch);
                  }
                };

                const handleAddKeyframe = (explicitClipPct?: number) => {
                  const targetPct =
                    explicitClipPct !== undefined
                      ? Math.round(Math.max(0, Math.min(100, explicitClipPct)) * 10) / 10
                      : isPlayheadInClip
                        ? Math.round(playheadClipPct * 10) / 10
                        : !hasKeyframes
                          ? 0
                          : sortedKfs[sortedKfs.length - 1].time < 95
                            ? Math.min(100, Math.round((sortedKfs[sortedKfs.length - 1].time + 25) * 10) / 10)
                            : Math.round(((sortedKfs[0].time + sortedKfs[sortedKfs.length - 1].time) / 2) * 10) / 10;

                  const makeId = () =>
                    `kf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

                  if (!hasKeyframes) {
                    const baseSettings = {
                      mode: editingClip.tunnelPathMode ?? 'manual',
                      straightLength: editingClip.tunnelStraightLength ?? 28,
                      turnLength: editingClip.tunnelTurnLength ?? 36,
                      turnDirection: editingClip.tunnelTurnDirection ?? 0,
                      turnAmount: editingClip.tunnelTurnAmount ?? 1.0,
                    };
                    if (targetPct > 3) {
                      const kfStart: TunnelPathKeyframe = {
                        id: makeId(),
                        time: 0,
                        ...baseSettings,
                      };
                      const kfNow: TunnelPathKeyframe = {
                        id: makeId(),
                        time: targetPct,
                        ...baseSettings,
                      };
                      onUpdateClip(editingClip.id, { tunnelPathKeyframes: [kfStart, kfNow] });
                      setSelectedKfId(kfNow.id);
                    } else {
                      const kfStart: TunnelPathKeyframe = {
                        id: makeId(),
                        time: targetPct,
                        ...baseSettings,
                      };
                      onUpdateClip(editingClip.id, { tunnelPathKeyframes: [kfStart] });
                      setSelectedKfId(kfStart.id);
                    }
                    return;
                  }

                  // Sample values from nearest/active keyframe
                  const refKf =
                    sortedKfs.reduce((best, k) =>
                      Math.abs(k.time - targetPct) < Math.abs(best.time - targetPct) ? k : best,
                    sortedKfs[0]);
                  const existing = rawKfs.find((k) => Math.abs(k.time - targetPct) < 0.8);
                  if (existing) {
                    setSelectedKfId(existing.id);
                    return;
                  }
                  const newKf: TunnelPathKeyframe = {
                    id: makeId(),
                    time: targetPct,
                    mode: refKf.mode,
                    straightLength: refKf.straightLength,
                    turnLength: refKf.turnLength,
                    turnDirection: refKf.turnDirection,
                    turnAmount: refKf.turnAmount,
                  };
                  onUpdateClip(editingClip.id, {
                    tunnelPathKeyframes: [...rawKfs, newKf],
                  });
                  setSelectedKfId(newKf.id);
                };

                const handleDeleteKeyframe = (kfId: string) => {
                  const next = rawKfs.filter((k) => k.id !== kfId);
                  onUpdateClip(editingClip.id, {
                    tunnelPathKeyframes: next.length > 0 ? next : undefined,
                  });
                  if (selectedKfId === kfId) {
                    setSelectedKfId(next[0]?.id ?? null);
                  }
                };

                const formatKfTimeLabel = (clipPct: number) => {
                  if (trackDuration > 0) {
                    const globalPct = editingClip.start + (clipPct / 100) * clipSpan;
                    const sec = (globalPct / 100) * trackDuration;
                    const m = Math.floor(sec / 60);
                    const s = Math.floor(sec % 60);
                    return `${Math.round(clipPct)}% (${m}:${s < 10 ? '0' : ''}${s})`;
                  }
                  return `${Math.round(clipPct)}%`;
                };

                const handleKfPointerDown =
                  (kf: TunnelPathKeyframe) => (e: React.PointerEvent<HTMLButtonElement>) => {
                    e.stopPropagation();
                    setSelectedKfId(kf.id);
                    setDraggingKfId(kf.id);
                    if (onSeek) {
                      onSeek(editingClip.start + (kf.time / 100) * clipSpan);
                    }
                    e.currentTarget.setPointerCapture(e.pointerId);
                  };

                const handleKfPointerMove =
                  (kfId: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
                    if (draggingKfId !== kfId || !kfBarRef.current) return;
                    const rect = kfBarRef.current.getBoundingClientRect();
                    if (rect.width <= 0) return;
                    const pct = Math.max(
                      0,
                      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                    );
                    const rounded = Math.round(pct * 10) / 10;
                    const nextKfs = rawKfs.map((k) =>
                      k.id === kfId ? { ...k, time: rounded } : k,
                    );
                    onUpdateClip(editingClip.id, { tunnelPathKeyframes: nextKfs });
                    if (onSeek) {
                      onSeek(editingClip.start + (rounded / 100) * clipSpan);
                    }
                  };

                const handleKfPointerUp =
                  (kfId: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
                    if (draggingKfId === kfId) {
                      setDraggingKfId(null);
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    }
                  };

                return (
                  <div className="flex flex-col gap-2 basis-full">
                    {/* Keyframe Strip */}
                    <div className="flex flex-wrap items-center gap-2 bg-slate-900/75 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Diamond className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-slate-300">
                          Path Keyframes
                        </span>
                      </div>

                      {hasKeyframes && (
                        <>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={activeKfIndex <= 0}
                              onClick={() => {
                                const prev = sortedKfs[activeKfIndex - 1];
                                if (prev) {
                                  setSelectedKfId(prev.id);
                                  onSeek?.(editingClip.start + (prev.time / 100) * clipSpan);
                                }
                              }}
                              title="Previous keyframe"
                              aria-label="Previous keyframe"
                              className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="px-1.5 text-[11px] font-mono-tabular text-cyan-200 whitespace-nowrap">
                              {activeKfIndex + 1}/{sortedKfs.length}
                            </span>
                            <button
                              type="button"
                              disabled={activeKfIndex < 0 || activeKfIndex >= sortedKfs.length - 1}
                              onClick={() => {
                                const next = sortedKfs[activeKfIndex + 1];
                                if (next) {
                                  setSelectedKfId(next.id);
                                  onSeek?.(editingClip.start + (next.time / 100) * clipSpan);
                                }
                              }}
                              title="Next keyframe"
                              aria-label="Next keyframe"
                              className="p-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-35 cursor-pointer"
                            >
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {/* Mini Keyframe Bar (scrollable & zoomable 1x-8x) */}
                          <div
                            ref={kfScrollRef}
                            onWheel={(e) => {
                              if (e.ctrlKey || e.metaKey) {
                                e.preventDefault();
                                setKfZoom((prev) => {
                                  const factor = e.deltaY < 0 ? 1.25 : 0.8;
                                  const next = Math.max(
                                    MIN_KF_ZOOM,
                                    Math.min(MAX_KF_ZOOM, Math.round(prev * factor * 10) / 10),
                                  );
                                  return next < 1.08 ? 1 : next;
                                });
                              } else if (kfZoom > 1 && e.shiftKey && kfScrollRef.current) {
                                e.preventDefault();
                                kfScrollRef.current.scrollLeft += e.deltaY;
                              }
                            }}
                            className={`flex-1 min-w-[140px] rounded-md bg-slate-950/90 border border-slate-700/70 ${
                              kfZoom > 1 ? 'overflow-x-auto' : 'overflow-x-hidden'
                            }`}
                          >
                            <div
                              ref={kfBarRef}
                              style={{ width: kfZoom > 1 ? `${kfZoom * 100}%` : '100%' }}
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0 || !onSeek) return;
                                const localPct = Math.max(
                                  0,
                                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                                );
                                onSeek(editingClip.start + (localPct / 100) * clipSpan);
                              }}
                              onDoubleClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width <= 0) return;
                                const localPct = Math.max(
                                  0,
                                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                                );
                                handleAddKeyframe(localPct);
                              }}
                              title="Click to scrub inside clip · Double-click to add keyframe · Drag diamonds to retime · Ctrl/Cmd+scroll to zoom"
                              className="relative h-5 cursor-pointer select-none"
                            >
                              {/* Playhead line */}
                              {isPlayheadInClip && (
                                <div
                                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/80 z-10"
                                  style={{ left: `${playheadClipPct}%` }}
                                />
                              )}
                              {/* Keyframe diamonds */}
                              {sortedKfs.map((kf) => {
                                const isSelected = activeKf?.id === kf.id;
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    onPointerDown={handleKfPointerDown(kf)}
                                    onPointerMove={handleKfPointerMove(kf.id)}
                                    onPointerUp={handleKfPointerUp(kf.id)}
                                    onPointerCancel={handleKfPointerUp(kf.id)}
                                    onClick={(e) => e.stopPropagation()}
                                    title={`${kf.mode === 'manual' ? `Manual (${Math.round(kf.turnDirection)}°)` : 'Auto'} @ ${formatKfTimeLabel(kf.time)}`}
                                    aria-label={`Select keyframe at ${Math.round(kf.time)}%`}
                                    style={{ left: `${kf.time}%` }}
                                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition cursor-ew-resize z-20 ${
                                      isSelected
                                        ? 'scale-125 bg-cyan-300 border-white shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                                        : kf.mode === 'manual'
                                          ? 'bg-cyan-500/80 border-slate-950 hover:bg-cyan-300'
                                          : 'bg-amber-400/90 border-slate-950 hover:bg-amber-300'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>

                          {/* Keyframe Strip Zoom Controls */}
                          <div
                            role="group"
                            aria-label="Keyframe bar zoom"
                            className="inline-flex items-center gap-0.5 rounded-md bg-slate-950/80 border border-slate-700/60 px-1 py-0.5 text-[10px] shrink-0"
                          >
                            <button
                              type="button"
                              disabled={kfZoom <= MIN_KF_ZOOM}
                              onClick={() =>
                                setKfZoom((z) => Math.max(MIN_KF_ZOOM, Math.round((z / 1.5) * 10) / 10 < 1.1 ? 1 : Math.round((z / 1.5) * 10) / 10))
                              }
                              title="Zoom out keyframe strip"
                              aria-label="Zoom out keyframe strip"
                              className="p-0.5 rounded text-slate-300 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
                            >
                              <ZoomOut className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={kfZoom <= MIN_KF_ZOOM}
                              onClick={() => setKfZoom(1)}
                              title="Reset keyframe strip zoom to 1x"
                              className={`px-1 font-mono-tabular ${
                                kfZoom > 1 ? 'text-cyan-200 cursor-pointer' : 'text-slate-400 cursor-default'
                              }`}
                            >
                              {kfZoom % 1 === 0 ? `${kfZoom}x` : `${kfZoom.toFixed(1)}x`}
                            </button>
                            <button
                              type="button"
                              disabled={kfZoom >= MAX_KF_ZOOM}
                              onClick={() =>
                                setKfZoom((z) => Math.min(MAX_KF_ZOOM, Math.round(z * 1.5 * 10) / 10))
                              }
                              title="Zoom in keyframe strip (up to 8x)"
                              aria-label="Zoom in keyframe strip"
                              className="p-0.5 rounded text-slate-300 hover:text-cyan-200 disabled:opacity-35 cursor-pointer"
                            >
                              <ZoomIn className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}

                      <div className="flex items-center gap-1.5 ml-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddKeyframe()}
                          title={
                            isPlayheadInClip
                              ? `Add keyframe at playhead (${Math.round(playheadClipPct)}%)`
                              : 'Add tunnel path keyframe'
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[11px] font-medium text-cyan-200 transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                          <span>{hasKeyframes ? 'Add KF' : 'Enable Keyframes'}</span>
                        </button>
                        {activeKf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDeleteKeyframe(activeKf.id)}
                              title="Delete selected keyframe"
                              aria-label="Delete selected keyframe"
                              className="px-1.5 py-0.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/25 border border-slate-700/70 hover:border-rose-400/45 text-[11px] text-slate-300 hover:text-rose-200 transition cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateClip(editingClip.id, { tunnelPathKeyframes: undefined });
                                setSelectedKfId(null);
                              }}
                              title="Remove all keyframes and use a single clip path"
                              className="px-1.5 py-0.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-[11px] text-slate-400 hover:text-slate-200 transition cursor-pointer"
                            >
                              Clear
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Path Mode & Parameters (edits selected keyframe when keyframes exist, or clip directly otherwise) */}
                    <div className="flex flex-wrap items-center gap-2">
                      {activeKf && (
                        <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-cyan-500/30">
                          <span className="text-cyan-300 font-sans">KF Pos</span>
                          <input
                            type="range"
                            aria-label="Selected keyframe position"
                            min={0}
                            max={100}
                            step={0.5}
                            value={activeKf.time}
                            onChange={(e) => {
                              const nextTime = parseFloat(e.target.value);
                              updateActivePath({ time: nextTime });
                              onSeek?.(editingClip.start + (nextTime / 100) * clipSpan);
                            }}
                            className="subspace-range w-20 focus-visible:outline-2 focus-visible:outline-cyan-300"
                          />
                          <span className="text-right text-cyan-200 whitespace-nowrap">
                            {formatKfTimeLabel(activeKf.time)}
                          </span>
                        </label>
                      )}

                      <div
                        role="group"
                        aria-label="Tunnel path mode"
                        className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Path</span>
                        <button
                          type="button"
                          onClick={() => updateActivePath({ mode: 'auto' })}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            curMode === 'auto'
                              ? 'bg-slate-700/80 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Auto
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateActivePath({
                              mode: 'manual',
                              straightLength: curStraight,
                              turnLength: curTurnLen,
                              turnDirection: curTurnDir,
                              turnAmount: curTurnAmount,
                            })
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            curMode === 'manual'
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          Manual
                        </button>
                      </div>

                      {curMode === 'manual' && (
                        <>
                          <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                            <span className="text-slate-400 font-sans">Straight</span>
                            <input
                              type="range"
                              aria-label="Tunnel straight length"
                              title="Double-click to reset to default (28)"
                              min={0}
                              max={80}
                              step={2}
                              value={curStraight}
                              onChange={(e) =>
                                updateActivePath({
                                  mode: 'manual',
                                  straightLength: parseFloat(e.target.value),
                                })
                              }
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                updateActivePath({
                                  mode: 'manual',
                                  straightLength: 28,
                                });
                              }}
                              className="subspace-range w-20 focus-visible:outline-2 focus-visible:outline-cyan-300"
                            />
                            <span className="w-8 text-right text-cyan-300">
                              {Math.round(curStraight) === 0 ? 'Off' : `${Math.round(curStraight)}`}
                            </span>
                          </label>

                          <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                            <span className="text-slate-400 font-sans">Turn Len</span>
                            <input
                              type="range"
                              aria-label="Tunnel turn length"
                              title="Double-click to reset to default (36)"
                              min={6}
                              max={80}
                              step={1}
                              value={curTurnLen}
                              onChange={(e) =>
                                updateActivePath({
                                  mode: 'manual',
                                  turnLength: parseFloat(e.target.value),
                                })
                              }
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                updateActivePath({
                                  mode: 'manual',
                                  turnLength: 36,
                                });
                              }}
                              className="subspace-range w-20 focus-visible:outline-2 focus-visible:outline-cyan-300"
                            />
                            <span className="w-7 text-right text-cyan-300">
                              {Math.round(curTurnLen)}
                            </span>
                          </label>

                          <label className="flex items-center gap-2 text-xs font-mono-tabular text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                            <span className="text-slate-400 font-sans">Bend</span>
                            <input
                              type="range"
                              aria-label="Tunnel turn sharpness"
                              title="Double-click to reset to default (1.00×)"
                              min={0.2}
                              max={4.0}
                              step={0.05}
                              value={curTurnAmount}
                              onChange={(e) =>
                                updateActivePath({
                                  mode: 'manual',
                                  turnAmount: parseFloat(e.target.value),
                                })
                              }
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                updateActivePath({
                                  mode: 'manual',
                                  turnAmount: 1.0,
                                });
                              }}
                              className="subspace-range w-16 focus-visible:outline-2 focus-visible:outline-cyan-300"
                            />
                            <span className="w-9 text-right text-cyan-300">
                              {curTurnAmount.toFixed(2)}×
                            </span>
                          </label>

                          <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/80 px-2 py-1 rounded-xl border border-slate-700/60">
                            <span className="text-[11px] text-slate-400 pr-0.5">Turn Dir</span>
                            {(
                              [
                                { label: 'Up', deg: 0 },
                                { label: 'Right', deg: 90 },
                                { label: 'Down', deg: 180 },
                                { label: 'Left', deg: 270 },
                              ] as const
                            ).map((preset) => {
                              const normalizedCur = ((Math.round(curTurnDir) % 360) + 360) % 360;
                              const active = normalizedCur === preset.deg;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() =>
                                    updateActivePath({
                                      mode: 'manual',
                                      turnDirection: preset.deg,
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                                    active
                                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                            <input
                              type="range"
                              aria-label="Tunnel turn direction angle"
                              title="Double-click to reset to default (0°)"
                              min={0}
                              max={360}
                              step={5}
                              value={curTurnDir}
                              onChange={(e) =>
                                updateActivePath({
                                  mode: 'manual',
                                  turnDirection: parseFloat(e.target.value),
                                })
                              }
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                updateActivePath({
                                  mode: 'manual',
                                  turnDirection: 0,
                                });
                              }}
                              className="subspace-range w-24 mx-1 focus-visible:outline-2 focus-visible:outline-cyan-300"
                            />
                            <span
                              className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-cyan-300 shrink-0"
                              title={`Direction: ${Math.round(curTurnDir)}°`}
                            >
                              <svg
                                viewBox="0 0 16 16"
                                className="w-3.5 h-3.5"
                                style={{
                                  transform: `rotate(${curTurnDir}deg)`,
                                }}
                                aria-hidden="true"
                              >
                                <path d="M8 2 L12 7 H9.5 V14 H6.5 V7 H4 Z" fill="currentColor" />
                              </svg>
                            </span>
                            <span className="w-9 text-right text-[11px] font-mono-tabular text-cyan-300">
                              {Math.round(curTurnDir)}°
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

          {effectiveTab === 'effect' && (
          <>
          {/* Distant Warp Portals Controls */}
          {isPortalsClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <AnimatableSlider
                label="Portals"
                ariaLabel="Warp portal count"
                paramKey="portalCount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={1}
                max={10}
                step={1}
                value={editingClip.portalCount ?? 10}
                isInteger
                formatValue={(v) => `${v}`}
                valueWidthClass="w-6"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />

              <AnimatableSlider
                label="Scale"
                ariaLabel="Warp portal scale"
                paramKey="portalScale"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.5}
                max={2.2}
                step={0.05}
                value={editingClip.portalScale ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                valueWidthClass="w-9"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />

              <AnimatableSlider
                label="Wave Depth"
                ariaLabel="Portal ring wave depth"
                paramKey="portalWaveAmp"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.5}
                step={0.1}
                value={editingClip.portalWaveAmp ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />

              <AnimatableSlider
                label="Wave Speed"
                ariaLabel="Portal wave speed"
                paramKey="portalWaveSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={3.0}
                step={0.1}
                value={editingClip.portalWaveSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />

              <AnimatableSlider
                label="Spin"
                ariaLabel="Portal spin speed"
                paramKey="portalSpinSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-3.0}
                max={3.0}
                step={0.1}
                value={editingClip.portalSpinSpeed ?? 1.0}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                valueWidthClass="w-9"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />

              <AnimatableSlider
                label="Drift"
                ariaLabel="Portal float amplitude"
                paramKey="portalFloatAmp"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.5}
                step={0.1}
                value={editingClip.portalFloatAmp ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-8"
                accentClass="text-fuchsia-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-fuchsia-300"
              />
            </div>
          )}

          {/* 3D Starfield Controls */}
          {isStarfieldClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Colour</span>
                {STAR_COLOR_MODE_OPTIONS.map((opt) => {
                  const active = (editingClip.starColorMode ?? 'spectral') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          starColorMode:
                            opt.id === 'spectral' ? undefined : (opt.id as StarColorMode),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {(editingClip.starColorMode ?? 'spectral') === 'custom' && (
                  <input
                    type="color"
                    aria-label="Starfield custom color"
                    value={editingClip.starCustomColor ?? '#ffffff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { starCustomColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0 mx-1"
                  />
                )}
              </div>

              <div
                role="group"
                aria-label="Starfield sprite style"
                className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
              >
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                {STAR_RENDER_STYLE_OPTIONS.map((opt) => {
                  const active = (editingClip.starRenderStyle ?? 'auto') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          starRenderStyle:
                            opt.id === 'auto' ? undefined : (opt.id as StarRenderStyle),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <AnimatableSlider
                label="Size"
                ariaLabel="Star point size"
                paramKey="starSize"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.5}
                step={0.05}
                value={editingClip.starSize ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                valueWidthClass="w-8"
                accentClass="text-indigo-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-indigo-300"
              />

              <AnimatableSlider
                label="Density"
                ariaLabel="Starfield density"
                paramKey="starDensity"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.1}
                max={1.0}
                step={0.05}
                value={editingClip.starDensity ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                valueWidthClass="w-9"
                accentClass="text-indigo-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-indigo-300"
              />

              <AnimatableSlider
                label="Cruise Speed"
                ariaLabel="Starfield cruise speed"
                paramKey="starSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={3.0}
                step={0.1}
                value={editingClip.starSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-indigo-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-indigo-300"
              />

              {(() => {
                const { yaw: starYaw, pitch: starPitch } = resolveMotionAngles(
                  editingClip.starDirectionYaw,
                  editingClip.starDirectionPitch,
                  editingClip.starReverse,
                );
                const applyStarDirection = (nextYaw: number, nextPitch: number) => {
                  const isDefaultIn = Math.abs(nextYaw) < 0.01 && Math.abs(nextPitch) < 0.01;
                  onUpdateClip(editingClip.id, {
                    starDirectionYaw: isDefaultIn ? undefined : nextYaw,
                    starDirectionPitch: isDefaultIn ? undefined : nextPitch,
                    starReverse: undefined,
                  });
                };
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="group"
                      aria-label="3D Starfield direction presets"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Direction</span>
                      {MOTION_DIRECTION_PRESETS.map((preset) => {
                        const active =
                          Math.abs(starYaw - preset.yaw) < 1 &&
                          Math.abs(starPitch - preset.pitch) < 1;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={preset.title}
                            aria-pressed={active}
                            onClick={() => applyStarDirection(preset.yaw, preset.pitch)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <AnimatableSlider
                      label="Yaw"
                      ariaLabel="Starfield horizontal direction angle"
                      paramKey="starDirectionYaw"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-180}
                      max={180}
                      step={5}
                      value={starYaw}
                      defaultValue={0}
                      onValueChange={(val) => applyStarDirection(val, starPitch)}
                      onReset={() => applyStarDirection(0, starPitch)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      valueWidthClass="w-10"
                      accentClass="text-indigo-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-indigo-300"
                    />

                    <AnimatableSlider
                      label="Pitch"
                      ariaLabel="Starfield vertical direction angle"
                      paramKey="starDirectionPitch"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-90}
                      max={90}
                      step={5}
                      value={starPitch}
                      defaultValue={0}
                      onValueChange={(val) => applyStarDirection(starYaw, val)}
                      onReset={() => applyStarDirection(starYaw, 0)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      sliderWidthClass="w-18"
                      valueWidthClass="w-9"
                      accentClass="text-indigo-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-indigo-300"
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {/* Milky Way Sky Controls */}
          {isMilkyWayClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <AnimatableSlider
                label="Tilt"
                ariaLabel="Galactic plane tilt angle"
                paramKey="milkyWayTilt"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-90}
                max={90}
                step={1}
                value={editingClip.milkyWayTilt ?? 33}
                formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
                valueWidthClass="w-8"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Roll"
                ariaLabel="Galactic plane roll angle"
                paramKey="milkyWayRoll"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-90}
                max={90}
                step={1}
                value={editingClip.milkyWayRoll ?? 19}
                formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
                valueWidthClass="w-8"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Band Width"
                ariaLabel="Milky Way band width"
                paramKey="milkyWayBandWidth"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.4}
                step={0.05}
                value={editingClip.milkyWayBandWidth ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Core Glow"
                ariaLabel="Milky Way core brightness"
                paramKey="milkyWayCoreBrightness"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.2}
                step={0.05}
                value={editingClip.milkyWayCoreBrightness ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Dust Lanes"
                ariaLabel="Milky Way dust lane contrast"
                paramKey="milkyWayDustContrast"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.0}
                step={0.05}
                value={editingClip.milkyWayDustContrast ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Backdrop Stars"
                ariaLabel="Milky Way sky star density"
                paramKey="milkyWayStarDensity"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.0}
                step={0.05}
                value={editingClip.milkyWayStarDensity ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="Shimmer"
                ariaLabel="Milky Way drift speed"
                paramKey="milkyWayDriftSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={3.0}
                step={0.1}
                value={editingClip.milkyWayDriftSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                sliderWidthClass="w-16"
                valueWidthClass="w-8"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />

              <AnimatableSlider
                label="React Speed"
                ariaLabel="Milky Way react speed"
                paramKey="milkyWayReactSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.05}
                max={2.0}
                step={0.05}
                value={editingClip.milkyWayReactSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-violet-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
              />
            </div>
          )}

          {/* Cosmic Nebula Clouds Controls */}
          {isNebulaClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <AnimatableSlider
                label="Clouds"
                ariaLabel="Nebula cloud count"
                paramKey="nebulaCount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={2}
                max={24}
                step={1}
                value={editingClip.nebulaCount ?? 24}
                isInteger
                formatValue={(v) => `${v}`}
                valueWidthClass="w-6"
                accentClass="text-purple-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-purple-300"
              />

              <AnimatableSlider
                label="Size"
                ariaLabel="Nebula cloud scale"
                paramKey="nebulaScale"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.4}
                step={0.05}
                value={editingClip.nebulaScale ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                valueWidthClass="w-8"
                accentClass="text-purple-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-purple-300"
              />

              <AnimatableSlider
                label="Swirl Speed"
                ariaLabel="Nebula drift speed"
                paramKey="nebulaDriftSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-3.0}
                max={3.0}
                step={0.1}
                value={editingClip.nebulaDriftSpeed ?? 1.0}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-purple-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-purple-300"
              />

              <AnimatableSlider
                label="Spread"
                ariaLabel="Nebula spatial spread"
                paramKey="nebulaSpread"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.0}
                step={0.05}
                value={editingClip.nebulaSpread ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                valueWidthClass="w-8"
                accentClass="text-purple-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-purple-300"
              />

              <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                <span className="text-slate-400">Tint</span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(editingClip.id, { nebulaCustomColor: undefined })}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                    editingClip.nebulaCustomColor === undefined
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Auto
                </button>
                <input
                  type="color"
                  aria-label="Nebula custom color"
                  value={editingClip.nebulaCustomColor ?? '#8a2be2'}
                  onChange={(e) =>
                    onUpdateClip(editingClip.id, { nebulaCustomColor: e.target.value })
                  }
                  className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                />
              </div>
            </div>
          )}

          {/* 3D Cloud & Storm Flythrough Controls */}
          {isCloudClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={Boolean(editingClip.cloudCitySkyLink)}
                onClick={() =>
                  onUpdateClip(editingClip.id, {
                    cloudCitySkyLink: editingClip.cloudCitySkyLink ? undefined : true,
                  })
                }
                title="Lock sky & clouds to 3D City world space with the Sun fixed in the South so turns rotate naturally beneath the sky"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  editingClip.cloudCitySkyLink
                    ? 'bg-sky-500/25 text-sky-100 border-sky-400/50'
                    : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                }`}
              >
                <span>Link 3D City Sky (South Sun)</span>
              </button>

              {!editingClip.cloudCitySkyLink && (
                <div
                  role="group"
                  aria-label="Cloud flight path mode"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Flight</span>
                  {(
                    [
                      { id: 'gaps', label: 'Seek Gaps' },
                      { id: 'straight', label: 'Fly Straight' },
                    ] as const
                  ).map((opt) => {
                    const active = (editingClip.cloudFlightMode ?? 'gaps') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cloudFlightMode: opt.id === 'gaps' ? undefined : 'straight',
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-sky-500/25 text-sky-100 border border-sky-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {editingClip.cloudCitySkyLink && (
                <AnimatableSlider
                  label="Sun Height"
                  ariaLabel="Southern sun elevation angle"
                  paramKey="cloudSunElevation"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={5}
                  max={65}
                  step={1}
                  isInteger
                  value={editingClip.cloudSunElevation ?? 22}
                  formatValue={(v) => `${Math.round(v)}° S`}
                  valueWidthClass="w-10"
                  accentClass="text-amber-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-amber-300"
                />
              )}

              <AnimatableSlider
                label="Weather"
                ariaLabel="Cloud weather from calm to stormy"
                paramKey="cloudStorminess"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={1}
                step={0.02}
                value={editingClip.cloudStorminess ?? 0.35}
                formatValue={(v) => {
                  if (v < 0.2) return `Calm ${Math.round(v * 100)}%`;
                  if (v < 0.45) return `Breezy ${Math.round(v * 100)}%`;
                  if (v < 0.7) return `Overcast ${Math.round(v * 100)}%`;
                  if (v < 0.9) return `Stormy ${Math.round(v * 100)}%`;
                  return `Tempest ${Math.round(v * 100)}%`;
                }}
                valueWidthClass="w-20"
                sliderWidthClass="w-28"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              <AnimatableSlider
                label="Rain"
                ariaLabel="Rain intensity"
                paramKey="cloudRain"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.0}
                step={0.05}
                value={editingClip.cloudRain ?? 1.0}
                formatValue={(v) => (v <= 0.01 ? 'Off' : `${Math.round(v * 100)}%`)}
                valueWidthClass="w-9"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              <AnimatableSlider
                label="Lightning"
                ariaLabel="Lightning frequency and intensity"
                paramKey="cloudLightning"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.0}
                step={0.05}
                value={editingClip.cloudLightning ?? 1.0}
                formatValue={(v) => (v <= 0.01 ? 'Off' : `${Math.round(v * 100)}%`)}
                valueWidthClass="w-9"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              <AnimatableSlider
                label="Flight Speed"
                ariaLabel="Cloud flight speed"
                paramKey="cloudSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={3.0}
                step={0.05}
                value={editingClip.cloudSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                valueWidthClass="w-9"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              <AnimatableSlider
                label="Density"
                ariaLabel="Cloud bank density"
                paramKey="cloudDensity"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.3}
                max={2.0}
                step={0.05}
                value={editingClip.cloudDensity ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                valueWidthClass="w-9"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              <AnimatableSlider
                label="Turbulence"
                ariaLabel="Wind sway and cloud turbulence"
                paramKey="cloudTurbulence"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.0}
                step={0.05}
                value={editingClip.cloudTurbulence ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                valueWidthClass="w-9"
                accentClass="text-sky-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
              />

              {!editingClip.cloudCitySkyLink && (editingClip.cloudFlightMode ?? 'gaps') === 'gaps' && (
                <AnimatableSlider
                  label="Gap Weaving"
                  ariaLabel="Autonomous cloud gap seeking and banking agility"
                  paramKey="cloudGapSeek"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={editingClip.cloudGapSeek ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  valueWidthClass="w-10"
                  accentClass="text-sky-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                />
              )}

              <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                <span className="text-slate-400">Cloud Tint</span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(editingClip.id, { cloudColor: undefined })}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                    editingClip.cloudColor === undefined
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Natural
                </button>
                <input
                  type="color"
                  aria-label="Cloud custom tint color"
                  value={editingClip.cloudColor ?? '#93c5fd'}
                  onChange={(e) =>
                    onUpdateClip(editingClip.id, { cloudColor: e.target.value })
                  }
                  className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                <span className="text-slate-400">Bolt</span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(editingClip.id, { cloudLightningColor: undefined })}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                    editingClip.cloudLightningColor === undefined
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Auto
                </button>
                <input
                  type="color"
                  aria-label="Lightning bolt custom color"
                  value={editingClip.cloudLightningColor ?? '#cce8ff'}
                  onChange={(e) =>
                    onUpdateClip(editingClip.id, { cloudLightningColor: e.target.value })
                  }
                  className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                />
              </div>
            </div>
          )}

          {/* Warp Speed Streaks Controls */}
          {isStreaksClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <AnimatableSlider
                label="Length"
                ariaLabel="Speed streak tail length"
                paramKey="streakLength"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.3}
                max={3.0}
                step={0.1}
                value={editingClip.streakLength ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-emerald-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
              />

              <AnimatableSlider
                label="Velocity"
                ariaLabel="Speed streak velocity"
                paramKey="streakSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={3.0}
                step={0.1}
                value={editingClip.streakSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-emerald-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
              />

              {(() => {
                const { yaw: streakYaw, pitch: streakPitch } = resolveMotionAngles(
                  editingClip.streakDirectionYaw,
                  editingClip.streakDirectionPitch,
                  editingClip.streakReverse,
                );
                const applyStreakDirection = (nextYaw: number, nextPitch: number) => {
                  const isDefaultIn = Math.abs(nextYaw) < 0.01 && Math.abs(nextPitch) < 0.01;
                  onUpdateClip(editingClip.id, {
                    streakDirectionYaw: isDefaultIn ? undefined : nextYaw,
                    streakDirectionPitch: isDefaultIn ? undefined : nextPitch,
                    streakReverse: undefined,
                  });
                };
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="group"
                      aria-label="Warp speed streaks direction presets"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Direction</span>
                      {MOTION_DIRECTION_PRESETS.map((preset) => {
                        const active =
                          Math.abs(streakYaw - preset.yaw) < 1 &&
                          Math.abs(streakPitch - preset.pitch) < 1;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={preset.title}
                            aria-pressed={active}
                            onClick={() => applyStreakDirection(preset.yaw, preset.pitch)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <AnimatableSlider
                      label="Yaw"
                      ariaLabel="Speed streaks horizontal direction angle"
                      paramKey="streakDirectionYaw"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-180}
                      max={180}
                      step={5}
                      value={streakYaw}
                      defaultValue={0}
                      onValueChange={(val) => applyStreakDirection(val, streakPitch)}
                      onReset={() => applyStreakDirection(0, streakPitch)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      valueWidthClass="w-10"
                      accentClass="text-emerald-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                    />

                    <AnimatableSlider
                      label="Pitch"
                      ariaLabel="Speed streaks vertical direction angle"
                      paramKey="streakDirectionPitch"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-90}
                      max={90}
                      step={5}
                      value={streakPitch}
                      defaultValue={0}
                      onValueChange={(val) => applyStreakDirection(streakYaw, val)}
                      onReset={() => applyStreakDirection(streakYaw, 0)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      sliderWidthClass="w-18"
                      valueWidthClass="w-9"
                      accentClass="text-emerald-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                    />
                  </div>
                );
              })()}

              <AnimatableSlider
                label="Density"
                ariaLabel="Speed streak density"
                paramKey="streakDensity"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.1}
                max={1.0}
                step={0.05}
                value={editingClip.streakDensity ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                valueWidthClass="w-9"
                accentClass="text-emerald-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
              />

              <AnimatableSlider
                label="Spread"
                ariaLabel="Speed streak radial spread"
                paramKey="streakSpread"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.0}
                step={0.05}
                value={editingClip.streakSpread ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-8"
                accentClass="text-emerald-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
              />

              <div className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Colour</span>
                {STREAK_COLOR_MODE_OPTIONS.map((opt) => {
                  const active = (editingClip.streakColorMode ?? 'auto') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          streakColorMode:
                            opt.id === 'auto' ? undefined : (opt.id as StreakColorMode),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {(editingClip.streakColorMode ?? 'auto') === 'custom' &&
                  (() => {
                    const customColors = resolveStreakCustomColors(
                      editingClip.streakCustomColors,
                      editingClip.streakCustomColor,
                    );
                    const applyColors = (nextColors: string[]) => {
                      const clamped = nextColors.slice(0, MAX_STREAK_CUSTOM_COLORS);
                      onUpdateClip(editingClip.id, {
                        streakCustomColors: clamped,
                        streakCustomColor: clamped[0],
                      });
                    };
                    return (
                      <div className="flex items-center gap-1 mx-1">
                        {customColors.map((hex, idx) => (
                          <div key={idx} className="relative group flex items-center">
                            <input
                              type="color"
                              aria-label={`Speed streaks custom color ${idx + 1}`}
                              value={hex}
                              onChange={(e) => {
                                const next = [...customColors];
                                next[idx] = e.target.value;
                                applyColors(next);
                              }}
                              className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                            />
                            {customColors.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove custom color ${idx + 1}`}
                                title={`Remove color ${idx + 1}`}
                                onClick={() =>
                                  applyColors(customColors.filter((_, i) => i !== idx))
                                }
                                className=" -ml-1.5 -mt-3.5 w-3.5 h-3.5 rounded-full bg-slate-900 border border-slate-600 text-slate-300 hover:text-rose-300 hover:border-rose-400 flex items-center justify-center text-[9px] leading-none cursor-pointer opacity-80 group-hover:opacity-100 transition"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                        {customColors.length < MAX_STREAK_CUSTOM_COLORS && (
                          <button
                            type="button"
                            aria-label="Add custom streak color"
                            title={`Add colour (${customColors.length}/${MAX_STREAK_CUSTOM_COLORS})`}
                            onClick={() => {
                              const nextColor =
                                DEFAULT_STREAK_CUSTOM_COLORS[
                                  customColors.length % DEFAULT_STREAK_CUSTOM_COLORS.length
                                ];
                              applyColors([...customColors, nextColor]);
                            }}
                            className="w-5 h-5 rounded border border-slate-600/80 bg-slate-800/80 hover:bg-emerald-500/20 hover:border-emerald-400/50 text-slate-300 hover:text-emerald-200 flex items-center justify-center transition cursor-pointer"
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>
          )}

          {/* Colour, Shape, Speed, Rotation, Trigger, Thickness & Max Radius for Bass Shockwaves Clips */}
          {isShockwaveClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              {/* Custom Colour */}
              <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                <span className="text-slate-400">Colour</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(editingClip.id, { shockwaveColor: undefined })
                  }
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                    editingClip.shockwaveColor === undefined
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Auto
                </button>
                <input
                  type="color"
                  aria-label="Shockwave custom colour"
                  value={editingClip.shockwaveColor ?? '#00f0ff'}
                  onChange={(e) =>
                    onUpdateClip(editingClip.id, { shockwaveColor: e.target.value })
                  }
                  className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                />
              </div>

              {/* Shape */}
              <div
                role="group"
                aria-label="Shockwave shape"
                className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
              >
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Shape</span>
                {SHOCKWAVE_SHAPE_OPTIONS.map((opt) => {
                  const active = (editingClip.shockwaveShape ?? 'ring') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          shockwaveShape:
                            opt.id === 'ring' ? undefined : (opt.id as ShockwaveShape),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* N-Up Count & Band Triggers */}
              {(() => {
                const shockCount = Math.max(
                  1,
                  Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.shockwaveCount ?? 1)),
                );
                const fallbackBand: AudioBandAssignment =
                  editingClip.shockwaveTriggerBand === 'mid' ||
                  editingClip.shockwaveTriggerBand === 'high'
                    ? editingClip.shockwaveTriggerBand
                    : 'bass';
                const shockBands = resolveInstanceBands(
                  shockCount,
                  editingClip.shockwaveBands,
                  fallbackBand,
                );
                const shockAngles = resolveInstanceNumbers(
                  shockCount,
                  editingClip.shockwaveAngles,
                  editingClip.shockwaveAngle ?? 0,
                );
                const shockTilts = resolveInstanceNumbers(
                  shockCount,
                  editingClip.shockwaveTilts,
                  editingClip.shockwaveTilt ?? 0,
                );
                const shockYaws = resolveInstanceNumbers(
                  shockCount,
                  editingClip.shockwaveYaws,
                  editingClip.shockwaveYaw ?? 0,
                );
                const updateShockInstanceAngle = (
                  field: 'shockwaveAngles' | 'shockwaveTilts' | 'shockwaveYaws',
                  currentValues: number[],
                  slotIdx: number,
                  nextVal: number,
                ) => {
                  const nextArr = [...currentValues];
                  nextArr[slotIdx] = nextVal;
                  const allZero = nextArr.every((v) => v === 0);
                  const singleField =
                    field === 'shockwaveAngles'
                      ? 'shockwaveAngle'
                      : field === 'shockwaveTilts'
                        ? 'shockwaveTilt'
                        : 'shockwaveYaw';
                  onUpdateClip(editingClip.id, {
                    [field]: allZero ? undefined : nextArr,
                    ...(allZero ? { [singleField]: undefined } : {}),
                  });
                };
                return (
                  <>
                    <div
                      role="group"
                      aria-label="Shockwave N-up count"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">N-Up</span>
                      {Array.from({ length: MAX_NUP_INSTANCES }, (_, idx) => {
                        const n = idx + 1;
                        const active = shockCount === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              const nextBands = resolveInstanceBands(
                                n,
                                editingClip.shockwaveBands,
                                fallbackBand,
                              );
                              const nextAngles = resolveInstanceNumbers(
                                n,
                                editingClip.shockwaveAngles,
                                editingClip.shockwaveAngle ?? 0,
                              );
                              const nextTilts = resolveInstanceNumbers(
                                n,
                                editingClip.shockwaveTilts,
                                editingClip.shockwaveTilt ?? 0,
                              );
                              const nextYaws = resolveInstanceNumbers(
                                n,
                                editingClip.shockwaveYaws,
                                editingClip.shockwaveYaw ?? 0,
                              );
                              onUpdateClip(editingClip.id, {
                                shockwaveCount: n <= 1 ? undefined : n,
                                shockwaveBands: n <= 1 ? undefined : nextBands,
                                shockwaveAngle:
                                  n <= 1
                                    ? nextAngles[0] !== 0
                                      ? nextAngles[0]
                                      : undefined
                                    : editingClip.shockwaveAngle,
                                shockwaveTilt:
                                  n <= 1
                                    ? nextTilts[0] !== 0
                                      ? nextTilts[0]
                                      : undefined
                                    : editingClip.shockwaveTilt,
                                shockwaveYaw:
                                  n <= 1
                                    ? nextYaws[0] !== 0
                                      ? nextYaws[0]
                                      : undefined
                                    : editingClip.shockwaveYaw,
                                shockwaveAngles:
                                  n <= 1 || nextAngles.every((v) => v === 0)
                                    ? undefined
                                    : nextAngles,
                                shockwaveTilts:
                                  n <= 1 || nextTilts.every((v) => v === 0)
                                    ? undefined
                                    : nextTilts,
                                shockwaveYaws:
                                  n <= 1 || nextYaws.every((v) => v === 0)
                                    ? undefined
                                    : nextYaws,
                              });
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>

                    {shockCount === 1 && (
                      <>
                        <div
                          role="group"
                          aria-label="Shockwave audio trigger band"
                          className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                        >
                          <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Trigger</span>
                          <button
                            type="button"
                            aria-pressed={editingClip.shockwaveBands?.[0] === 'all'}
                            onClick={() =>
                              onUpdateClip(editingClip.id, {
                                shockwaveTriggerBand: undefined,
                                shockwaveBands: ['all'],
                              })
                            }
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              editingClip.shockwaveBands?.[0] === 'all'
                                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            Full Mix
                          </button>
                          {SHOCKWAVE_TRIGGER_OPTIONS.map((opt) => {
                            const active =
                              editingClip.shockwaveBands?.[0] !== 'all' &&
                              (editingClip.shockwaveTriggerBand ?? 'bass') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onUpdateClip(editingClip.id, {
                                    shockwaveTriggerBand:
                                      opt.id === 'bass'
                                        ? undefined
                                        : (opt.id as ShockwaveTriggerBand),
                                    shockwaveBands: undefined,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                  active
                                    ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        <AnimatableSlider
                          label="Angle"
                          ariaLabel="Shockwave roll angle"
                          paramKey="shockwaveAngle"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={-180}
                          max={180}
                          step={5}
                          value={editingClip.shockwaveAngle ?? 0}
                          defaultValue={0}
                          formatValue={(v) => `${Math.round(v)}°`}
                          sliderWidthClass="w-16"
                          valueWidthClass="w-10"
                          accentClass="text-rose-300"
                          focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                        />

                        <AnimatableSlider
                          label="Tilt"
                          ariaLabel="Shockwave 3D pitch tilt angle"
                          paramKey="shockwaveTilt"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={-90}
                          max={90}
                          step={5}
                          value={editingClip.shockwaveTilt ?? 0}
                          defaultValue={0}
                          formatValue={(v) => `${Math.round(v)}°`}
                          sliderWidthClass="w-16"
                          valueWidthClass="w-9"
                          accentClass="text-rose-300"
                          focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                        />

                        <AnimatableSlider
                          label="Yaw"
                          ariaLabel="Shockwave 3D yaw angle"
                          paramKey="shockwaveYaw"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={-90}
                          max={90}
                          step={5}
                          value={editingClip.shockwaveYaw ?? 0}
                          defaultValue={0}
                          formatValue={(v) => `${Math.round(v)}°`}
                          sliderWidthClass="w-16"
                          valueWidthClass="w-9"
                          accentClass="text-rose-300"
                          focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                        />
                      </>
                    )}

                    {shockCount > 1 && (
                      <>
                        <AnimatableSlider
                          label="Spread"
                          ariaLabel="Shockwave N-up spacing"
                          paramKey="shockwaveSpread"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={0.3}
                          max={2.5}
                          step={0.05}
                          value={editingClip.shockwaveSpread ?? 1.0}
                          formatValue={(v) => `${v.toFixed(2)}x`}
                          sliderWidthClass="w-16"
                          valueWidthClass="w-10"
                          accentClass="text-rose-300"
                          focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                        />

                        <div className="w-full flex flex-wrap gap-1.5">
                          {shockBands.map((assignedBand, slotIdx) => (
                            <div
                              key={slotIdx}
                              role="group"
                              aria-label={`Shockwave emitter #${slotIdx + 1} settings`}
                              className="flex flex-wrap items-center gap-1.5 bg-slate-900/75 p-1.5 rounded-xl border border-slate-700/60"
                            >
                              <div className="flex items-center gap-0.5 bg-slate-950/60 p-0.5 rounded-lg border border-slate-800/80">
                                <span className="text-[10px] font-mono-tabular text-rose-300/90 pl-1.5 pr-1">
                                  #{slotIdx + 1}
                                </span>
                                {AUDIO_BAND_OPTIONS.map((opt) => {
                                  const active = assignedBand === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={active}
                                      title={`Assign Shockwave #${slotIdx + 1} to ${opt.label}`}
                                      onClick={() => {
                                        const nextBands = [...shockBands];
                                        nextBands[slotIdx] = opt.id;
                                        onUpdateClip(editingClip.id, {
                                          shockwaveBands: nextBands,
                                        });
                                      }}
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer ${
                                        active
                                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                      }`}
                                    >
                                      {opt.shortLabel}
                                    </button>
                                  );
                                })}
                              </div>

                              <AnimatableSlider
                                label="Angle"
                                ariaLabel={`Shockwave #${slotIdx + 1} roll angle`}
                                paramKey={`shockwaveAngle_${slotIdx}`}
                                clip={editingClip}
                                onUpdateClip={onUpdateClip}
                                min={-180}
                                max={180}
                                step={5}
                                value={shockAngles[slotIdx] ?? 0}
                                defaultValue={0}
                                onValueChange={(val) =>
                                  updateShockInstanceAngle(
                                    'shockwaveAngles',
                                    shockAngles,
                                    slotIdx,
                                    val,
                                  )
                                }
                                onReset={() =>
                                  updateShockInstanceAngle(
                                    'shockwaveAngles',
                                    shockAngles,
                                    slotIdx,
                                    0,
                                  )
                                }
                                formatValue={(v) => `${Math.round(v)}°`}
                                sliderWidthClass="w-14"
                                valueWidthClass="w-9"
                                accentClass="text-rose-300"
                                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                              />

                              <AnimatableSlider
                                label="Tilt"
                                ariaLabel={`Shockwave #${slotIdx + 1} 3D pitch tilt angle`}
                                paramKey={`shockwaveTilt_${slotIdx}`}
                                clip={editingClip}
                                onUpdateClip={onUpdateClip}
                                min={-90}
                                max={90}
                                step={5}
                                value={shockTilts[slotIdx] ?? 0}
                                defaultValue={0}
                                onValueChange={(val) =>
                                  updateShockInstanceAngle(
                                    'shockwaveTilts',
                                    shockTilts,
                                    slotIdx,
                                    val,
                                  )
                                }
                                onReset={() =>
                                  updateShockInstanceAngle(
                                    'shockwaveTilts',
                                    shockTilts,
                                    slotIdx,
                                    0,
                                  )
                                }
                                formatValue={(v) => `${Math.round(v)}°`}
                                sliderWidthClass="w-14"
                                valueWidthClass="w-8"
                                accentClass="text-rose-300"
                                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                              />

                              <AnimatableSlider
                                label="Yaw"
                                ariaLabel={`Shockwave #${slotIdx + 1} 3D yaw angle`}
                                paramKey={`shockwaveYaw_${slotIdx}`}
                                clip={editingClip}
                                onUpdateClip={onUpdateClip}
                                min={-90}
                                max={90}
                                step={5}
                                value={shockYaws[slotIdx] ?? 0}
                                defaultValue={0}
                                onValueChange={(val) =>
                                  updateShockInstanceAngle(
                                    'shockwaveYaws',
                                    shockYaws,
                                    slotIdx,
                                    val,
                                  )
                                }
                                onReset={() =>
                                  updateShockInstanceAngle(
                                    'shockwaveYaws',
                                    shockYaws,
                                    slotIdx,
                                    0,
                                  )
                                }
                                formatValue={(v) => `${Math.round(v)}°`}
                                sliderWidthClass="w-14"
                                valueWidthClass="w-8"
                                accentClass="text-rose-300"
                                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
                              />
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}

              {/* Speed */}
              <AnimatableSlider
                label="Speed"
                ariaLabel="Shockwave speed"
                paramKey="shockwaveSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.5}
                step={0.1}
                value={editingClip.shockwaveSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
              />

              <button
                type="button"
                aria-pressed={Boolean(editingClip.shockwaveReverse)}
                onClick={() =>
                  onUpdateClip(editingClip.id, {
                    shockwaveReverse: editingClip.shockwaveReverse ? undefined : true,
                  })
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  editingClip.shockwaveReverse
                    ? 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                    : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reverse
              </button>

              {/* Rotation */}
              <AnimatableSlider
                label="Rotation"
                ariaLabel="Shockwave rotation speed"
                paramKey="shockwaveRotation"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-4.0}
                max={4.0}
                step={0.2}
                value={editingClip.shockwaveRotation ?? 0}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                valueWidthClass="w-12"
              />

              {/* Trigger Threshold */}
              <AnimatableSlider
                label="Threshold"
                ariaLabel="Shockwave trigger threshold"
                paramKey="shockwaveThreshold"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.35}
                max={0.95}
                step={0.02}
                value={editingClip.shockwaveThreshold ?? 0.72}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-rose-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
              />

              {/* Cooldown */}
              <AnimatableSlider
                label="Cooldown"
                ariaLabel="Shockwave cooldown seconds"
                paramKey="shockwaveCooldown"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.15}
                max={1.2}
                step={0.05}
                value={editingClip.shockwaveCooldown ?? 0.42}
                formatValue={(v) => `${v.toFixed(2)}s`}
                sliderWidthClass="w-18"
                valueWidthClass="w-9"
                accentClass="text-rose-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
              />

              {/* Thickness */}
              <AnimatableSlider
                label="Thickness"
                ariaLabel="Shockwave ring thickness"
                paramKey="shockwaveThickness"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.6}
                step={0.1}
                value={editingClip.shockwaveThickness ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-8"
                accentClass="text-rose-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
              />

              {/* Max Radius */}
              <AnimatableSlider
                label="Max Reach"
                ariaLabel="Shockwave expansion reach"
                paramKey="shockwaveMaxRadius"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.5}
                max={2.2}
                step={0.1}
                value={editingClip.shockwaveMaxRadius ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                sliderWidthClass="w-18"
                valueWidthClass="w-8"
                accentClass="text-rose-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-rose-300"
              />
            </div>
          )}

          {/* Neon Bloom Glow Controls */}
          {isBloomClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <AnimatableSlider
                label="Threshold"
                ariaLabel="Bloom brightness threshold"
                paramKey="bloomThreshold"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={0.98}
                step={0.02}
                value={editingClip.bloomThreshold ?? 0.76}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                sliderWidthClass="w-24"
                valueWidthClass="w-9"
                accentClass="text-amber-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-amber-300"
              />

              <AnimatableSlider
                label="Halo Radius"
                ariaLabel="Bloom halo radius"
                paramKey="bloomRadius"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.05}
                max={1.2}
                step={0.02}
                value={editingClip.bloomRadius ?? 0.38}
                formatValue={(v) => `${v.toFixed(2)}`}
                sliderWidthClass="w-24"
                valueWidthClass="w-9"
                accentClass="text-amber-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-amber-300"
              />

              <AnimatableSlider
                label="Drop Boost"
                ariaLabel="Bloom drop flash boost"
                paramKey="bloomDropBoost"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.5}
                step={0.1}
                value={editingClip.bloomDropBoost ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-amber-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-amber-300"
              />
            </div>
          )}

          {/* Warp Aberration Controls */}
          {isAberrationClip && (
            <div className="w-full flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Warp aberration audio drive source"
                className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
              >
                <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Drive</span>
                {ABERRATION_DRIVE_OPTIONS.map((opt) => {
                  const active = (editingClip.aberrationDrive ?? 'bass') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          aberrationDrive:
                            opt.id === 'bass' ? undefined : (opt.id as AberrationDriveMode),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-teal-500/25 text-teal-200 border border-teal-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <AnimatableSlider
                label="RGB Split"
                ariaLabel="Chromatic aberration split amount"
                paramKey="aberrationAmount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.8}
                step={0.1}
                value={editingClip.aberrationAmount ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-teal-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-teal-300"
              />

              <AnimatableSlider
                label="Vignette"
                ariaLabel="Warp vignette strength"
                paramKey="aberrationVignette"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={2.5}
                step={0.1}
                value={editingClip.aberrationVignette ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                valueWidthClass="w-8"
                accentClass="text-teal-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-teal-300"
              />

              <AnimatableSlider
                label="Edge Blur"
                ariaLabel="Radial warp edge blur"
                paramKey="aberrationEdgeBlur"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={0.8}
                step={0.05}
                value={editingClip.aberrationEdgeBlur ?? 0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                valueWidthClass="w-9"
                accentClass="text-teal-300"
                focusRingClass="focus-visible:outline-2 focus-visible:outline-teal-300"
              />
            </div>
          )}

          {/* Modern Hi-Res Amiga Scroller / Caption Controls */}
          {isScrollerClip && (
            <div className="w-full flex flex-col gap-2.5 pt-2 border-t border-slate-700/40">
              {/* Caption Text Input + Track Name Controls */}
              <div className="w-full flex flex-wrap items-center gap-2 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                <label className="flex-1 min-w-[180px] flex items-center gap-2">
                  <span className="text-orange-300 font-semibold whitespace-nowrap">Text</span>
                  <input
                    ref={scrollerTextInputRef}
                    type="text"
                    aria-label="Scroller caption text"
                    placeholder={DEFAULT_SCROLLER_TEXT.trim()}
                    value={editingClip.scrollerText ?? ''}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, {
                        scrollerText: e.target.value.length > 0 ? e.target.value : undefined,
                      })
                    }
                    className="flex-1 min-w-0 bg-slate-950/80 border border-slate-700/70 rounded-lg px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus-visible:outline-1 focus-visible:outline-orange-300"
                  />
                </label>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-pressed={Boolean(editingClip.scrollerIncludeTrackName)}
                    title={
                      formatScrollerTrackName(audioTrackTitle)
                        ? `Automatically include "${formatScrollerTrackName(audioTrackTitle)}" in the scroller text`
                        : 'Automatically include the loaded audio track name in the scroller text'
                    }
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        scrollerIncludeTrackName: editingClip.scrollerIncludeTrackName
                          ? undefined
                          : true,
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                      editingClip.scrollerIncludeTrackName
                        ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                        : 'bg-slate-950/70 text-slate-300 hover:text-white border border-slate-700/70 hover:border-slate-500'
                    }`}
                  >
                    + Track Name
                  </button>

                  <button
                    type="button"
                    title={`Insert ${SCROLLER_TRACK_TOKEN} placeholder at cursor so the active track name appears inline`}
                    onClick={() => {
                      const current = editingClip.scrollerText ?? '';
                      const input = scrollerTextInputRef.current;
                      const start = input?.selectionStart ?? current.length;
                      const end = input?.selectionEnd ?? current.length;
                      const next =
                        current.slice(0, start) + SCROLLER_TRACK_TOKEN + current.slice(end);
                      onUpdateClip(editingClip.id, { scrollerText: next });
                      requestAnimationFrame(() => {
                        if (input) {
                          const caret = start + SCROLLER_TRACK_TOKEN.length;
                          input.focus();
                          input.setSelectionRange(caret, caret);
                        }
                      });
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-mono bg-slate-950/70 text-cyan-200 hover:text-cyan-100 border border-slate-700/70 hover:border-cyan-400/50 transition cursor-pointer whitespace-nowrap"
                  >
                    {SCROLLER_TRACK_TOKEN}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Motion Mode */}
                <div
                  role="group"
                  aria-label="Scroller motion mode"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Motion</span>
                  {SCROLLER_MOTION_OPTIONS.map((opt) => {
                    const active = (editingClip.scrollerMode ?? 'scroll') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            scrollerMode:
                              opt.id === 'scroll' ? undefined : (opt.id as ScrollerMotionMode),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Color / Raster Style */}
                <div
                  role="group"
                  aria-label="Scroller raster color style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {SCROLLER_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.scrollerStyle ?? 'copper') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            scrollerStyle:
                              opt.id === 'copper' ? undefined : (opt.id as ScrollerColorStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Typography (Google Fonts Chooser) */}
                {(() => {
                  const activeFontMeta = resolveScrollerFontMeta(editingClip.scrollerFont);
                  const trimmedQuery = fontSearch.trim();
                  const filteredFonts = SCROLLER_FONT_OPTIONS.filter((opt) => {
                    const matchesCategory =
                      fontCategory === 'All' || opt.category === fontCategory;
                    const matchesQuery =
                      trimmedQuery.length === 0 ||
                      opt.label.toLowerCase().includes(trimmedQuery.toLowerCase()) ||
                      opt.family.toLowerCase().includes(trimmedQuery.toLowerCase()) ||
                      opt.category.toLowerCase().includes(trimmedQuery.toLowerCase());
                    return matchesCategory && matchesQuery;
                  });
                  const exactMatch = SCROLLER_FONT_OPTIONS.some(
                    (opt) =>
                      opt.family.toLowerCase() === trimmedQuery.toLowerCase() ||
                      opt.id.toLowerCase() === trimmedQuery.toLowerCase(),
                  );
                  const selectFont = (fontId: string) => {
                    const normalized = fontId.trim();
                    const isDefault =
                      normalized === 'display' || normalized.toLowerCase() === 'orbitron';
                    if (!isDefault) {
                      ensureGoogleFontLoaded(normalized);
                    }
                    onUpdateClip(editingClip.id, {
                      scrollerFont: isDefault ? undefined : normalized,
                    });
                    setFontPickerOpen(false);
                  };

                  return (
                    <div ref={fontPickerRef} className="relative">
                      <button
                        ref={fontPickerButtonRef}
                        type="button"
                        onClick={() => setFontPickerOpen((prev) => !prev)}
                        aria-expanded={fontPickerOpen}
                        aria-haspopup="listbox"
                        aria-label="Choose Google Font for scroller"
                        className="flex items-center gap-1.5 bg-slate-900/80 hover:bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700/60 hover:border-cyan-400/50 text-xs text-slate-200 transition cursor-pointer"
                      >
                        <Type className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                        <span className="text-slate-400">Font</span>
                        <span
                          className="text-cyan-200 font-medium max-w-[130px] truncate"
                          style={{ fontFamily: `"${activeFontMeta.family}", ${activeFontMeta.fallback}` }}
                        >
                          {activeFontMeta.label}
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                            fontPickerOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {fontPickerOpen &&
                        typeof document !== 'undefined' &&
                        createPortal(
                          <div
                            ref={fontPickerPopupRef}
                            role="dialog"
                            aria-label="Google Fonts chooser"
                            style={{
                              position: 'fixed',
                              left: `${fontPickerPos.left}px`,
                              top: `${fontPickerPos.top}px`,
                              maxHeight: `${fontPickerPos.maxHeight}px`,
                              visibility: fontPickerPos.ready ? 'visible' : 'hidden',
                            }}
                            className="w-[calc(100vw-16px)] max-w-72 sm:max-w-80 rounded-xl bg-slate-950/95 border border-cyan-500/35 shadow-2xl p-2.5 z-50 flex flex-col gap-2 overflow-y-auto backdrop-blur-md"
                          >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Google Fonts
                            </span>
                            <span className="text-[10px] text-slate-500">
                              Pick or type any family
                            </span>
                          </div>

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (trimmedQuery.length > 0) {
                                selectFont(trimmedQuery);
                              }
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <div className="relative flex-1 min-w-0">
                              <Search
                                className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                type="text"
                                aria-label="Search or enter custom Google Font name"
                                placeholder="Search or type Google Font..."
                                value={fontSearch}
                                onChange={(e) => setFontSearch(e.target.value)}
                                className="w-full bg-slate-900/90 border border-slate-700/70 rounded-lg pl-7 pr-2 py-1 text-xs text-white placeholder:text-slate-500 focus-visible:outline-1 focus-visible:outline-cyan-300"
                              />
                            </div>
                            {trimmedQuery.length > 0 && !exactMatch && (
                              <button
                                type="submit"
                                className="px-2 py-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-[11px] font-semibold text-cyan-100 whitespace-nowrap cursor-pointer transition"
                              >
                                Use
                              </button>
                            )}
                          </form>

                          <div
                            role="tablist"
                            aria-label="Font categories"
                            className="flex items-center gap-1 overflow-x-auto"
                          >
                            {FONT_CATEGORIES.map((cat) => (
                              <button
                                key={cat}
                                type="button"
                                role="tab"
                                aria-selected={fontCategory === cat}
                                onClick={() => setFontCategory(cat)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap transition cursor-pointer ${
                                  fontCategory === cat
                                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>

                          <div
                            role="listbox"
                            aria-label="Available Google Fonts"
                            className="max-h-52 overflow-y-auto flex flex-col gap-0.5 pr-0.5"
                          >
                            {filteredFonts.map((opt) => {
                              const isSelected =
                                activeFontMeta.family.toLowerCase() === opt.family.toLowerCase();
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => selectFont(opt.id)}
                                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                                    isSelected
                                      ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/45'
                                      : 'text-slate-200 hover:bg-slate-800/90 border border-transparent'
                                  }`}
                                >
                                  <span
                                    className="truncate text-sm"
                                    style={{ fontFamily: `"${opt.family}", ${opt.fallback}` }}
                                  >
                                    {opt.label}
                                  </span>
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {opt.category}
                                  </span>
                                </button>
                              );
                            })}
                            {filteredFonts.length === 0 && (
                              <div className="px-2 py-3 text-center text-[11px] text-slate-400">
                                Press <span className="text-cyan-300 font-semibold">Use</span> or
                                Enter to load &ldquo;{trimmedQuery}&rdquo; from Google Fonts.
                              </div>
                            )}
                          </div>
                        </div>,
                          document.body,
                        )}
                    </div>
                  );
                })()}

                {/* Custom Primary Colour */}
                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Colour</span>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { scrollerColor: undefined })}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.scrollerColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Scroller custom colour"
                    value={editingClip.scrollerColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { scrollerColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Scroll / Motion Speed */}
                <AnimatableSlider
                  label="Speed"
                  ariaLabel="Scroller speed"
                  paramKey="scrollerSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-3.0}
                  max={3.0}
                  step={0.1}
                  value={editingClip.scrollerSpeed ?? 1.0}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}x`}
                  valueWidthClass="w-9"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Sine Wave Amplitude */}
                <AnimatableSlider
                  label="Sine Wave"
                  ariaLabel="Scroller sine wave amplitude"
                  paramKey="scrollerWaveAmp"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={100}
                  step={2}
                  value={editingClip.scrollerWaveAmp ?? 28}
                  formatValue={(v) => `${Math.round(v)}`}
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Sine Wave Cycles / Frequency */}
                <AnimatableSlider
                  label="Cycles"
                  ariaLabel="Scroller sine wave frequency"
                  paramKey="scrollerWaveFreq"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.5}
                  max={4.0}
                  step={0.1}
                  value={editingClip.scrollerWaveFreq ?? 1.5}
                  formatValue={(v) => `${v.toFixed(1)}`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Text Size */}
                <AnimatableSlider
                  label="Size"
                  ariaLabel="Scroller font size"
                  paramKey="scrollerFontSize"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={20}
                  max={120}
                  step={2}
                  value={editingClip.scrollerFontSize ?? 56}
                  formatValue={(v) => `${Math.round(v)}`}
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Letter Spacing */}
                <AnimatableSlider
                  label="Spacing"
                  ariaLabel="Scroller letter spacing"
                  paramKey="scrollerLetterSpacing"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-2}
                  max={24}
                  step={1}
                  value={editingClip.scrollerLetterSpacing ?? 3}
                  formatValue={(v) => `${Math.round(v)}`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-7"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Vertical Position */}
                <AnimatableSlider
                  label="Y Pos"
                  ariaLabel="Scroller vertical position"
                  paramKey="scrollerPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={10}
                  max={92}
                  step={1}
                  value={editingClip.scrollerPosY ?? 78}
                  formatValue={(v) => `${Math.round(v)}%`}
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Neon Glow */}
                <AnimatableSlider
                  label="Glow"
                  ariaLabel="Scroller glow intensity"
                  paramKey="scrollerGlow"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.0}
                  step={0.1}
                  value={editingClip.scrollerGlow ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {/* Raster Bars & 3D Shadow Toggles */}
                <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        scrollerShowBars: !(editingClip.scrollerShowBars ?? true),
                      })
                    }
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      (editingClip.scrollerShowBars ?? true)
                        ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Raster Bars
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        scrollerShadow: !(editingClip.scrollerShadow ?? true),
                      })
                    }
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      (editingClip.scrollerShadow ?? true)
                        ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    3D Shadow
                  </button>
                  {(editingClip.scrollerMode ?? 'scroll') === 'typewriter' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          scrollerShowCursor: !(editingClip.scrollerShowCursor ?? true),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        (editingClip.scrollerShowCursor ?? true)
                          ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Cursor
                    </button>
                  )}
                </div>

                {/* Audio Pulse Target */}
                <div
                  role="group"
                  aria-label="Scroller audio reactive target"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Audio</span>
                  {SCROLLER_AUDIO_TARGET_OPTIONS.map((opt) => {
                    const active = (editingClip.scrollerAudioTarget ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            scrollerAudioTarget:
                              opt.id === 'none' ? undefined : (opt.id as ScrollerAudioTarget),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-orange-500/25 text-orange-200 border border-orange-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Text Alignment & Max Width */}
                {(editingClip.scrollerMode === 'static' ||
                  editingClip.scrollerMode === 'typewriter' ||
                  editingClip.scrollerMode === 'bounce') && (
                  <div
                    role="group"
                    aria-label="Scroller horizontal alignment"
                    className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                  >
                    <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Align</span>
                    {SCROLLER_ALIGN_OPTIONS.map((opt) => {
                      const active = (editingClip.scrollerAlign ?? 'center') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              scrollerAlign:
                                opt.id === 'center' ? undefined : (opt.id as ScrollerTextAlign),
                            })
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <AnimatableSlider
                  label="Box Width"
                  ariaLabel="Scroller wrap max width percentage"
                  paramKey="scrollerMaxWidth"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={40}
                  max={98}
                  step={2}
                  value={editingClip.scrollerMaxWidth ?? 88}
                  formatValue={(v) => `${Math.round(v)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                <AnimatableSlider
                  label="Backdrop"
                  ariaLabel="Scroller backdrop scrim opacity"
                  paramKey="scrollerBackdropOpacity"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={editingClip.scrollerBackdropOpacity ?? 0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-orange-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                />

                {(editingClip.scrollerShowBars ?? true) && (
                  <>
                    <AnimatableSlider
                      label="Bar Size"
                      ariaLabel="Scroller raster bar thickness"
                      paramKey="scrollerBarHeight"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={1}
                      max={8}
                      step={0.5}
                      value={editingClip.scrollerBarHeight ?? 2.5}
                      formatValue={(v) => `${v.toFixed(1)}`}
                      sliderWidthClass="w-16"
                      valueWidthClass="w-8"
                      accentClass="text-orange-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                    />

                    <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400">Bar Colour</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, { scrollerBarColor: undefined })
                        }
                        className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                          editingClip.scrollerBarColor === undefined
                            ? 'bg-slate-700/80 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Auto
                      </button>
                      <input
                        type="color"
                        aria-label="Scroller raster bar custom color"
                        value={editingClip.scrollerBarColor ?? '#00f0ff'}
                        onChange={(e) =>
                          onUpdateClip(editingClip.id, { scrollerBarColor: e.target.value })
                        }
                        className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                      />
                    </div>
                  </>
                )}

                {(editingClip.scrollerMode ?? 'scroll') === 'typewriter' && (
                  <AnimatableSlider
                    label="Hold"
                    ariaLabel="Typewriter loop hold delay seconds"
                    paramKey="scrollerLoopDelay"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.2}
                    max={4.0}
                    step={0.2}
                    value={editingClip.scrollerLoopDelay ?? 1.4}
                    formatValue={(v) => `${v.toFixed(1)}s`}
                    sliderWidthClass="w-16"
                    valueWidthClass="w-8"
                    accentClass="text-orange-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-orange-300"
                  />
                )}
              </div>
            </div>
          )}

          {/* 3D Vector Models Controls */}
          {isVectorClip && (
            <div className="w-full flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1.5 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Model</span>
                  <select
                    aria-label="3D vector model preset or custom model"
                    value={editingClip.vectorModelId ?? availableVectorModels[0]?.id ?? 'preset-starfighter'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { vectorModelId: e.target.value })
                    }
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5 text-xs text-lime-200"
                  >
                    {availableVectorModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.category === 'custom' ? 'Custom' : 'Preset'})
                      </option>
                    ))}
                  </select>
                </label>

                {onOpenVectorBuilder && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenVectorBuilder(
                        editingClip.vectorModelId ?? availableVectorModels[0]?.id,
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-lime-500/20 hover:bg-lime-500/30 border border-lime-400/50 text-xs font-semibold text-lime-100 transition cursor-pointer"
                  >
                    Open in 3D Builder
                  </button>
                )}

                <div
                  role="group"
                  aria-label="3D vector model motion mode"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Motion</span>
                  {VECTOR_MOTION_OPTIONS.map((opt) => {
                    const active = (editingClip.vectorMotionMode ?? 'fly') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            vectorMotionMode: opt.id as VectorModelMotionMode,
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-lime-500/25 text-lime-200 border border-lime-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="3D vector render style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {VECTOR_RENDER_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.vectorRenderStyle ?? 'part') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            vectorRenderStyle:
                              opt.id === 'part' ? undefined : (opt.id as VectorModelRenderStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Scale"
                  paramKey="vectorScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={3.0}
                  step={0.1}
                  value={editingClip.vectorScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-lime-300"
                />

                <AnimatableSlider
                  label="Count"
                  paramKey="vectorCount"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={1}
                  max={6}
                  step={1}
                  value={editingClip.vectorCount ?? 1}
                  isInteger
                  formatValue={(v) => `${v}`}
                  sliderWidthClass="w-14"
                  valueWidthClass="w-5"
                  accentClass="text-lime-300"
                />

                <AnimatableSlider
                  label="Speed"
                  paramKey="vectorSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={editingClip.vectorSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-lime-300"
                />

                <AnimatableSlider
                  label="Distance"
                  paramKey="vectorDistance"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={editingClip.vectorDistance ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-lime-300"
                />

                <AnimatableSlider
                  label="Beat Pulse"
                  paramKey="vectorAudioPulse"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={editingClip.vectorAudioPulse ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-lime-300"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Edge</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { vectorEdgeColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.vectorEdgeColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Vector edge override color"
                    value={editingClip.vectorEdgeColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { vectorEdgeColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                {(() => {
                  const selectedModel = availableVectorModels.find(
                    (m) =>
                      m.id ===
                      (editingClip.vectorModelId ??
                        availableVectorModels[0]?.id ??
                        'preset-starfighter'),
                  );
                  const isFaceCameraActive =
                    editingClip.vectorFaceCamera ?? selectedModel?.faceCamera ?? false;
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          vectorFaceCamera: !isFaceCameraActive,
                        })
                      }
                      title="Point the model's designated Front Point toward the camera"
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        isFaceCameraActive
                          ? 'bg-lime-500/25 border-lime-400/50 text-lime-200'
                          : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Face Camera: {isFaceCameraActive ? 'On' : 'Off'}
                    </button>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 3D Horizon Plane Controls */}
          {isPlaneClip && (
            <div className="w-full flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="3D plane surface style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {PLANE_3D_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.planeStyle ?? 'grid') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            planeStyle: opt.id as Plane3dStyle,
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={Boolean(editingClip.planeMirror)}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      planeMirror: editingClip.planeMirror ? undefined : true,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.planeMirror
                      ? 'bg-blue-500/25 text-blue-200 border-blue-400/40'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                  }`}
                >
                  Dual Mirror
                </button>


                {(editingClip.planeStyle ?? 'grid') === 'textured' && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                    {editingClip.planeTextureUrl && (
                      <img
                        src={editingClip.planeTextureUrl}
                        alt="Loaded plane graphic"
                        className="w-6 h-6 rounded object-cover border border-slate-600/80 shrink-0"
                      />
                    )}
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/45 text-[11px] font-medium text-blue-100 transition cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{editingClip.planeTextureUrl ? 'Change Graphic' : 'Load Graphic'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const dataUrl = await readPlaneImageAsDataUrl(file, 1024);
                            onUpdateClip(editingClip.id, { planeTextureUrl: dataUrl });
                          } catch {
                            // Ignore unreadable image files
                          }
                        }}
                        className="sr-only"
                      />
                    </label>
                    {editingClip.planeTextureUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            planeTextureUrl: undefined,
                            planeTextureMirror: undefined,
                          })
                        }
                        title="Clear loaded graphic"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-200 hover:bg-rose-500/15 transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}

                    <div
                      role="group"
                      aria-label="Graphic tiling wrap mode"
                      className="flex items-center gap-0.5 pl-1 border-l border-slate-700/70"
                    >
                      {(
                        [
                          { id: 'none', label: 'Tile' },
                          { id: 'mirrorX', label: 'Mir X' },
                          { id: 'mirrorY', label: 'Mir Y' },
                          { id: 'mirrorXY', label: '2×2' },
                        ] as { id: FaceTextureMirrorMode; label: string }[]
                      ).map((opt) => {
                        const active = (editingClip.planeTextureMirror ?? 'none') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateClip(editingClip.id, {
                                planeTextureMirror: opt.id === 'none' ? undefined : opt.id,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const { yaw: planeYaw, pitch: planePitch } = resolveMotionAngles(
                  editingClip.planeDirectionYaw,
                  editingClip.planeDirectionPitch,
                  editingClip.planeReverse,
                );
                const applyPlaneDirection = (nextYaw: number, nextPitch: number) => {
                  const isDefaultIn = Math.abs(nextYaw) < 0.01 && Math.abs(nextPitch) < 0.01;
                  onUpdateClip(editingClip.id, {
                    planeDirectionYaw: isDefaultIn ? undefined : nextYaw,
                    planeDirectionPitch: isDefaultIn ? undefined : nextPitch,
                    planeReverse: undefined,
                  });
                };
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="group"
                      aria-label="3D plane direction presets"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Direction</span>
                      {MOTION_DIRECTION_PRESETS.map((preset) => {
                        const active =
                          Math.abs(planeYaw - preset.yaw) < 1 &&
                          Math.abs(planePitch - preset.pitch) < 1;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={preset.title}
                            aria-pressed={active}
                            onClick={() => applyPlaneDirection(preset.yaw, preset.pitch)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <AnimatableSlider
                      label="Yaw"
                      ariaLabel="3D plane horizontal direction angle"
                      paramKey="planeDirectionYaw"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-180}
                      max={180}
                      step={5}
                      value={planeYaw}
                      defaultValue={0}
                      onValueChange={(val) => applyPlaneDirection(val, planePitch)}
                      onReset={() => applyPlaneDirection(0, planePitch)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      valueWidthClass="w-10"
                      accentClass="text-blue-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-blue-300"
                    />

                    <AnimatableSlider
                      label="Pitch"
                      ariaLabel="3D plane vertical pitch angle"
                      paramKey="planeDirectionPitch"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-90}
                      max={90}
                      step={5}
                      value={planePitch}
                      defaultValue={0}
                      onValueChange={(val) => applyPlaneDirection(planeYaw, val)}
                      onReset={() => applyPlaneDirection(planeYaw, 0)}
                      formatValue={(v) => `${Math.round(v)}°`}
                      sliderWidthClass="w-18"
                      valueWidthClass="w-9"
                      accentClass="text-blue-300"
                      focusRingClass="focus-visible:outline-2 focus-visible:outline-blue-300"
                    />
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Speed"
                  ariaLabel="3D plane scroll speed"
                  paramKey="planeSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={editingClip.planeSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Height"
                  ariaLabel="3D plane vertical offset"
                  paramKey="planeElevation"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={2.5}
                  max={18.0}
                  step={0.5}
                  value={editingClip.planeElevation ?? 7.5}
                  formatValue={(v) => `${v.toFixed(1)}m`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Distance"
                  ariaLabel="3D plane camera distance"
                  paramKey="planeDistance"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={editingClip.planeDistance ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Tilt"
                  ariaLabel="3D plane roll tilt"
                  paramKey="planeTilt"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-35}
                  max={35}
                  step={1}
                  value={editingClip.planeTilt ?? 0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Grid Scale"
                  ariaLabel="3D plane grid density"
                  paramKey="planeGridScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={editingClip.planeGridScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Wave Amp"
                  ariaLabel="3D plane wave amplitude"
                  paramKey="planeWaveAmp"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={3.0}
                  step={0.1}
                  value={editingClip.planeWaveAmp ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Wave Freq"
                  ariaLabel="3D plane wave frequency"
                  paramKey="planeWaveFreq"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={editingClip.planeWaveFreq ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <AnimatableSlider
                  label="Surface"
                  ariaLabel="3D plane surface fill opacity"
                  paramKey="planeFillOpacity"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={editingClip.planeFillOpacity ?? 0.35}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-blue-300"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Primary</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { planePrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.planePrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="3D plane primary color"
                    value={editingClip.planePrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { planePrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Accent</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { planeAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.planeAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="3D plane accent color"
                    value={editingClip.planeAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { planeAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3D Procedural City Flythrough Controls */}
          {isCityClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="City visual style"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">City Style</span>
                  {CITY_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.cityStyle ?? 'neonCyber') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cityStyle:
                              opt.id === 'neonCyber'
                                ? undefined
                                : (opt.id as CityFlythroughStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="City flight mode"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Flight</span>
                  {CITY_FLIGHT_MODE_OPTIONS.map((opt) => {
                    const active = (editingClip.cityFlightMode ?? 'avenue') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cityFlightMode:
                              opt.id === 'avenue' ? undefined : (opt.id as CityFlightMode),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={editingClip.cityTraffic ?? true}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      cityTraffic: (editingClip.cityTraffic ?? true) ? false : undefined,
                    })
                  }
                  title="Toggle flying neon hover-traffic drones along the boulevard"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.cityTraffic ?? true
                      ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-100'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Hover Traffic {(editingClip.cityTraffic ?? true) ? 'On' : 'Off'}
                </button>

                {(editingClip.cityTraffic ?? true) && (
                  <div
                    className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    title="Choose Left-hand or Right-hand hover-traffic lanes"
                  >
                    <span className="px-1.5 text-[11px] text-slate-400">Traffic Hand</span>
                    {CITY_TRAFFIC_HAND_OPTIONS.map((opt) => {
                      const active = (editingClip.cityTrafficHand ?? 'right') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              cityTrafficHand: opt.id === 'right' ? undefined : opt.id,
                            })
                          }
                          title={
                            opt.id === 'left'
                              ? 'Left-hand traffic (forward flow on left lane)'
                              : 'Right-hand traffic (forward flow on right lane)'
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  aria-pressed={Boolean(editingClip.cityCloudSky)}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      cityCloudSky: editingClip.cityCloudSky ? undefined : true,
                    })
                  }
                  title="Link the 3D Cloud Sky with a fixed Southern Sun above the city (customize weather with a Cloud Flight clip)"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.cityCloudSky
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-100'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cloud Sky {editingClip.cityCloudSky ? 'On' : 'Off'}
                </button>

                <button
                  type="button"
                  aria-pressed={Boolean(editingClip.cityReverse)}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      cityReverse: editingClip.cityReverse ? undefined : true,
                    })
                  }
                  title="Fly backward through the procedural city corridor"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.cityReverse
                      ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-100'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reverse
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Beat-synced corner interval"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-indigo-500/35"
                >
                  <span className="text-[11px] text-indigo-300 pl-1.5 pr-0.5 font-medium">
                    Beat Turns
                  </span>
                  {CITY_TURN_BEATS_OPTIONS.map((opt) => {
                    const active = (editingClip.cityTurnBeats ?? 16) === opt.id;
                    return (
                      <button
                        key={String(opt.id)}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cityTurnBeats:
                              opt.id === 16 ? undefined : (opt.id as CityTurnBeats),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-indigo-500/30 text-indigo-100 border border-indigo-400/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {(editingClip.cityTurnBeats ?? 16) !== 0 && (
                  <div
                    role="group"
                    aria-label="Beat turn direction pattern"
                    className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                  >
                    <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Turn Dir</span>
                    {CITY_TURN_DIRECTION_OPTIONS.map((opt) => {
                      const active = (editingClip.cityTurnDirection ?? 'alternate') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              cityTurnDirection:
                                opt.id === 'alternate'
                                  ? undefined
                                  : (opt.id as CityTurnDirection),
                            })
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Building beat pulse interval"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-indigo-500/35"
                >
                  <span className="text-[11px] text-indigo-300 pl-1.5 pr-0.5 font-medium">
                    Bldg Pulse
                  </span>
                  {CITY_PULSE_BEATS_OPTIONS.map((opt) => {
                    const active = (editingClip.cityPulseBeats ?? 0) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cityPulseBeats:
                              opt.id === 0 ? undefined : (opt.id as CityPulseBeats),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-indigo-500/30 text-indigo-100 border border-indigo-400/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Companion 3D effect"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-indigo-500/35"
                >
                  <span className="text-[11px] text-indigo-300 pl-1.5 pr-0.5 font-medium">
                    3D Companion
                  </span>
                  {CITY_COMPANION_OPTIONS.map((opt) => {
                    const active = (editingClip.cityCompanionEffect ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            cityCompanionEffect:
                              opt.id === 'none' ? undefined : (opt.id as CityCompanionEffect),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-indigo-500/30 text-indigo-100 border border-indigo-400/50'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {(editingClip.cityCompanionEffect ?? 'none') === 'vectorModels' && (
                  <label className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-indigo-500/40">
                    <span className="text-slate-400">Model</span>
                    <select
                      aria-label="Companion vector model"
                      value={editingClip.cityCompanionModelId ?? 'preset-starfighter'}
                      onChange={(e) =>
                        onUpdateClip(editingClip.id, { cityCompanionModelId: e.target.value })
                      }
                      className="bg-slate-950/90 text-indigo-200 text-xs rounded-lg px-2 py-0.5 border border-slate-700/70 focus:outline-none cursor-pointer"
                    >
                      {availableVectorModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {(editingClip.cityCompanionEffect ?? 'none') !== 'none' && (
                  <>
                    <AnimatableSlider
                      label="Comp. Scale"
                      ariaLabel="Companion 3D effect scale"
                      paramKey="cityCompanionScale"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.4}
                      max={2.5}
                      step={0.1}
                      value={editingClip.cityCompanionScale ?? 1.0}
                      formatValue={(v) => `${v.toFixed(1)}x`}
                      sliderWidthClass="w-16"
                      valueWidthClass="w-8"
                      accentClass="text-indigo-300"
                    />

                    <AnimatableSlider
                      label="Lead Dist"
                      ariaLabel="Companion 3D effect distance"
                      paramKey="cityCompanionDistance"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.5}
                      max={2.2}
                      step={0.1}
                      value={editingClip.cityCompanionDistance ?? 1.0}
                      formatValue={(v) => `${v.toFixed(1)}x`}
                      sliderWidthClass="w-16"
                      valueWidthClass="w-8"
                      accentClass="text-indigo-300"
                    />
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Speed"
                  ariaLabel="City flythrough speed"
                  paramKey="citySpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={editingClip.citySpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-indigo-300"
                />

                <AnimatableSlider
                  label="Density"
                  ariaLabel="City building density"
                  paramKey="cityDensity"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={1.5}
                  step={0.05}
                  value={editingClip.cityDensity ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-indigo-300"
                />

                <AnimatableSlider
                  label="Height"
                  ariaLabel="City skyscraper height"
                  paramKey="cityBuildingHeight"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={editingClip.cityBuildingHeight ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-indigo-300"
                />

                <AnimatableSlider
                  label="Avenue"
                  ariaLabel="City street width"
                  paramKey="cityStreetWidth"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.6}
                  max={1.8}
                  step={0.1}
                  value={editingClip.cityStreetWidth ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-indigo-300"
                />

                <AnimatableSlider
                  label="Pulse"
                  ariaLabel="City audio pulse"
                  paramKey="cityAudioPulse"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={editingClip.cityAudioPulse ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-indigo-300"
                />

                {(editingClip.cityTraffic ?? true) && (
                  <>
                    <AnimatableSlider
                      label="Traffic"
                      ariaLabel="Hover traffic density"
                      paramKey="cityTrafficDensity"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.1}
                      max={3.0}
                      step={0.1}
                      value={editingClip.cityTrafficDensity ?? 1.0}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      sliderWidthClass="w-16"
                      valueWidthClass="w-9"
                      accentClass="text-indigo-300"
                    />

                    <AnimatableSlider
                      label="Traffic Colour"
                      ariaLabel="Hover traffic colour randomness"
                      paramKey="cityTrafficColorRandom"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0}
                      max={1.0}
                      step={0.05}
                      value={editingClip.cityTrafficColorRandom ?? 0}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      sliderWidthClass="w-16"
                      valueWidthClass="w-9"
                      accentClass="text-indigo-300"
                    />
                  </>
                )}

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Primary</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { cityPrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.cityPrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="City primary neon color"
                    value={editingClip.cityPrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { cityPrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Accent</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { cityAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.cityAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="City accent neon color"
                    value={editingClip.cityAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { cityAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3D Maze Controls */}
          {isDoomMazeClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="3D Maze architectural style"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Theme</span>
                  {DOOM_MAZE_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.doomMazeStyle ?? 'techbase') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            doomMazeStyle:
                              opt.id === 'techbase'
                                ? undefined
                                : (opt.id as DoomMazeStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      doomMazeSeed: Math.floor(1 + Math.random() * 99),
                    })
                  }
                  title="Generate a new random maze layout of corridors, doors, rooms, and courtyards"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border bg-slate-900/80 border-slate-700/60 text-amber-200 hover:bg-amber-500/20 hover:border-amber-400/50 transition cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                  New Maze #{editingClip.doomMazeSeed ?? 1}
                </button>

                {onOpenMazeDemo && (
                  <button
                    type="button"
                    onClick={onOpenMazeDemo}
                    title="Walk through the 3D Maze with WASD and interact with each room's effect screen"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border bg-cyan-500/20 border-cyan-400/55 text-cyan-100 hover:bg-cyan-500/30 hover:border-cyan-300 transition cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                    Walkable Demo Mode
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Speed"
                  ariaLabel="Maze walk speed"
                  paramKey="doomMazeSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={editingClip.doomMazeSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-amber-300"
                />

                <AnimatableSlider
                  label="Doors"
                  ariaLabel="Random sliding door frequency"
                  paramKey="doomMazeDoorFreq"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={editingClip.doomMazeDoorFreq ?? 0.65}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-amber-300"
                />

                <AnimatableSlider
                  label="Big Rooms"
                  ariaLabel="Big pillared room frequency"
                  paramKey="doomMazeRoomRatio"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={editingClip.doomMazeRoomRatio ?? 0.5}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-amber-300"
                />

                <AnimatableSlider
                  label="Outside"
                  ariaLabel="Open-sky outdoor courtyard frequency"
                  paramKey="doomMazeOutdoorRatio"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={editingClip.doomMazeOutdoorRatio ?? 0.35}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-amber-300"
                />

                <div
                  role="group"
                  aria-label="3D Maze head bob options"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <button
                    type="button"
                    aria-pressed={editingClip.doomMazeHeadBobEnabled !== false}
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        doomMazeHeadBobEnabled:
                          editingClip.doomMazeHeadBobEnabled === false ? undefined : false,
                      })
                    }
                    title="Toggle first-person walking head bob on or off"
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      editingClip.doomMazeHeadBobEnabled !== false
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Head Bob {editingClip.doomMazeHeadBobEnabled !== false ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={
                      editingClip.doomMazeHeadBobEnabled !== false &&
                      Boolean(editingClip.doomMazeHeadBobBeatSync)
                    }
                    onClick={() => {
                      const nextBeat = !editingClip.doomMazeHeadBobBeatSync;
                      onUpdateClip(editingClip.id, {
                        doomMazeHeadBobBeatSync: nextBeat ? true : undefined,
                        ...(nextBeat ? { doomMazeHeadBobEnabled: undefined } : {}),
                      });
                    }}
                    title="Sync head bob in time with the music beat"
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      editingClip.doomMazeHeadBobEnabled !== false &&
                      editingClip.doomMazeHeadBobBeatSync
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    On Beat
                  </button>
                </div>

                {editingClip.doomMazeHeadBobEnabled !== false && (
                  <AnimatableSlider
                    label="Bob Depth"
                    ariaLabel="First-person walking head bob depth"
                    paramKey="doomMazeHeadBob"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={editingClip.doomMazeHeadBob ?? 0.65}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    sliderWidthClass="w-16"
                    valueWidthClass="w-9"
                    accentClass="text-amber-300"
                  />
                )}

                <AnimatableSlider
                  label="Pulse"
                  ariaLabel="Maze lighting audio pulse"
                  paramKey="doomMazeAudioPulse"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.0}
                  step={0.1}
                  value={editingClip.doomMazeAudioPulse ?? 1.0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-amber-300"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Lights</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { doomMazePrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.doomMazePrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Maze primary light color"
                    value={editingClip.doomMazePrimaryColor ?? '#38e8ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { doomMazePrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Beacons</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { doomMazeAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.doomMazeAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Maze accent beacon color"
                    value={editingClip.doomMazeAccentColor ?? '#ff9f2e'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { doomMazeAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/70">
                <div
                  role="group"
                  aria-label="3D Maze wall light mode"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 px-1.5">Wall Lights</span>
                  {DOOM_MAZE_WALL_LIGHT_MODE_OPTIONS.map((opt) => {
                    const active = (editingClip.doomMazeWallLightMode ?? 'steady') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            doomMazeWallLightMode: opt.id === 'steady' ? undefined : opt.id,
                          })
                        }
                        title={`Set wall light timing mode to ${opt.label}`}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {(editingClip.doomMazeWallLightMode ?? 'steady') !== 'steady' && (
                  <div
                    role="group"
                    aria-label="Wall light beat rate"
                    className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                  >
                    <span className="text-[11px] text-slate-400 px-1">Rate</span>
                    {DOOM_MAZE_WALL_LIGHT_RATE_OPTIONS.map((opt) => {
                      const active = (editingClip.doomMazeWallLightRate ?? 1) === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              doomMazeWallLightRate: opt.value === 1 ? undefined : opt.value,
                            })
                          }
                          title={`Sync wall lights at ${opt.label} beat speed`}
                          className={`px-1.5 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Wall light forward colour cycle"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <button
                    type="button"
                    aria-pressed={Boolean(editingClip.doomMazeWallColorCycle)}
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        doomMazeWallColorCycle: editingClip.doomMazeWallColorCycle
                          ? undefined
                          : true,
                      })
                    }
                    title="Cycle wall light colours forwards along the maze corridor"
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      editingClip.doomMazeWallColorCycle
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Colour Cycle {editingClip.doomMazeWallColorCycle ? 'Fwd' : 'Off'}
                  </button>
                </div>

                {editingClip.doomMazeWallColorCycle && (
                  <AnimatableSlider
                    label="Cycle"
                    ariaLabel="Wall light forward colour cycle speed"
                    paramKey="doomMazeWallColorCycleSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.2}
                    max={3.0}
                    step={0.1}
                    value={editingClip.doomMazeWallColorCycleSpeed ?? 1.0}
                    formatValue={(v) => `${v.toFixed(1)}×`}
                    sliderWidthClass="w-16"
                    valueWidthClass="w-9"
                    accentClass="text-amber-300"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/70">
                <div
                  role="group"
                  aria-label="3D Maze wall screen visualizers"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 px-1.5">Wall Screens</span>
                  {(
                    [
                      {
                        key: 'doomMazeWallSpectrum' as const,
                        label: 'Spectrum',
                        active: editingClip.doomMazeWallSpectrum !== false,
                      },
                      {
                        key: 'doomMazeWallVu' as const,
                        label: 'VU Meters',
                        active: editingClip.doomMazeWallVu !== false,
                      },
                      {
                        key: 'doomMazeWallWaveform' as const,
                        label: 'Waveform',
                        active: editingClip.doomMazeWallWaveform !== false,
                      },
                      {
                        key: 'doomMazeWallScroller' as const,
                        label: 'Scroller',
                        active: editingClip.doomMazeWallScroller !== false,
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={item.active}
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          [item.key]: item.active ? false : undefined,
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                        item.active
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <AnimatableSlider
                  label="Screens"
                  ariaLabel="Wall screen frequency"
                  paramKey="doomMazeWallScreenFreq"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={editingClip.doomMazeWallScreenFreq ?? 0.22}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-amber-300"
                />

                {editingClip.doomMazeWallScroller !== false && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60 flex-1 min-w-[180px] max-w-[320px]">
                    <span className="text-slate-400 shrink-0">Text</span>
                    <input
                      type="text"
                      aria-label="Wall scroller text"
                      placeholder="Track name / default..."
                      value={editingClip.doomMazeWallScrollerText ?? ''}
                      onChange={(e) =>
                        onUpdateClip(editingClip.id, {
                          doomMazeWallScrollerText: e.target.value || undefined,
                        })
                      }
                      className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3D Robot DJ Controls */}
          {isRobotDjClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Robot DJ routine"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Routine</span>
                  {ROBOT_DJ_ACTION_OPTIONS.map((opt) => {
                    const active = (editingClip.robotDjAction ?? 'auto') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            robotDjAction:
                              opt.id === 'auto' ? undefined : (opt.id as RobotDjActionMode),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Robot chassis finish"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Finish</span>
                  {ROBOT_DJ_FINISH_OPTIONS.map((opt) => {
                    const active = (editingClip.robotDjFinish ?? 'chrome') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            robotDjFinish:
                              opt.id === 'chrome' ? undefined : (opt.id as RobotDjFinish),
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full border border-white/30"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Robot DJ camera angle"
                  className="flex flex-wrap items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Camera</span>
                  {ROBOT_DJ_CAMERA_OPTIONS.map((opt) => {
                    const active = (editingClip.robotDjCameraMode ?? 'orbit') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            robotDjCameraMode:
                              opt.id === 'orbit' ? undefined : (opt.id as RobotDjCameraMode),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={editingClip.robotDjShowStage !== false}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      robotDjShowStage: editingClip.robotDjShowStage === false ? undefined : false,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                    editingClip.robotDjShowStage !== false
                      ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Stage &amp; Speakers
                </button>

                <button
                  type="button"
                  aria-pressed={editingClip.robotDjSyncWorld !== false}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      robotDjSyncWorld: editingClip.robotDjSyncWorld === false ? undefined : false,
                    })
                  }
                  title="Orbit simultaneous 3D timeline effects together with the Robot DJ camera"
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                    editingClip.robotDjSyncWorld !== false
                      ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Rotate Scene
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(editingClip.robotDjCameraMode ?? 'orbit') === 'orbit' && (
                  <AnimatableSlider
                    label="Orbit"
                    ariaLabel="Robot DJ orbit speed"
                    paramKey="robotDjOrbitSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={-1.6}
                    max={1.6}
                    step={0.05}
                    value={editingClip.robotDjOrbitSpeed ?? 0.45}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                    sliderWidthClass="w-16"
                    valueWidthClass="w-10"
                    accentClass="text-cyan-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-cyan-300"
                  />
                )}

                <AnimatableSlider
                  label="Size"
                  ariaLabel="Robot DJ scale"
                  paramKey="robotDjScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={editingClip.robotDjScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-cyan-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-cyan-300"
                />

                <AnimatableSlider
                  label="Distance"
                  ariaLabel="Robot DJ camera distance"
                  paramKey="robotDjDistance"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.6}
                  max={2.0}
                  step={0.05}
                  value={editingClip.robotDjDistance ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-cyan-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-cyan-300"
                />

                <AnimatableSlider
                  label="Pos X"
                  ariaLabel="Robot DJ horizontal position"
                  paramKey="robotDjPosX"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={editingClip.robotDjPosX ?? 0}
                  onValueChange={(val) =>
                    onUpdateClip(editingClip.id, {
                      robotDjPosX: Math.abs(val) < 0.01 ? undefined : val,
                    })
                  }
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-cyan-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-cyan-300"
                />

                <AnimatableSlider
                  label="Pos Y"
                  ariaLabel="Robot DJ vertical position"
                  paramKey="robotDjPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={editingClip.robotDjPosY ?? 0}
                  onValueChange={(val) =>
                    onUpdateClip(editingClip.id, {
                      robotDjPosY: Math.abs(val) < 0.01 ? undefined : val,
                    })
                  }
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-cyan-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-cyan-300"
                />

                {(editingClip.robotDjPosX !== undefined ||
                  editingClip.robotDjPosY !== undefined) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        robotDjPosX: undefined,
                        robotDjPosY: undefined,
                      })
                    }
                    title="Center Robot DJ in viewport"
                    className="px-2 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 text-xs font-medium text-slate-300 hover:text-cyan-200 transition cursor-pointer"
                  >
                    Center
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Audio Spike Ball Controls */}
          {isSpikeBallClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Spike ball render style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {SPIKE_BALL_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.spikeBallStyle ?? 'solid') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            spikeBallStyle: opt.id === 'solid' ? undefined : (opt.id as SpikeBallStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const spikeCount = Math.max(
                    1,
                    Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.spikeBallCount ?? 1)),
                  );
                  const spikeBands = resolveInstanceBands(
                    spikeCount,
                    editingClip.spikeBallBands,
                    editingClip.spikeBallBand ?? 'all',
                  );

                  const handleSetSpikeCount = (nextCount: number) => {
                    const nextBands = resolveInstanceBands(
                      nextCount,
                      editingClip.spikeBallBands,
                      editingClip.spikeBallBand ?? 'all',
                    );
                    onUpdateClip(editingClip.id, {
                      spikeBallCount: nextCount <= 1 ? undefined : nextCount,
                      spikeBallBands: nextCount <= 1 ? undefined : nextBands,
                      spikeBallSpinMode: nextCount <= 1 ? undefined : editingClip.spikeBallSpinMode,
                      spikeBallBand:
                        nextCount <= 1
                          ? nextBands[0] === 'all'
                            ? undefined
                            : nextBands[0]
                          : editingClip.spikeBallBand,
                    });
                  };

                  const handleSetSpikeSlotBand = (slotIdx: number, nextBand: AudioBandAssignment) => {
                    const nextBands = [...spikeBands];
                    nextBands[slotIdx] = nextBand;
                    onUpdateClip(editingClip.id, {
                      spikeBallBand:
                        slotIdx === 0 ? (nextBand === 'all' ? undefined : nextBand) : editingClip.spikeBallBand,
                      spikeBallBands: spikeCount <= 1 ? undefined : nextBands,
                    });
                  };

                  return (
                    <>
                      <div
                        role="group"
                        aria-label="Spike ball N-up count"
                        className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">N-Up</span>
                        {Array.from({ length: MAX_NUP_INSTANCES }, (_, idx) => {
                          const n = idx + 1;
                          const active = spikeCount === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={active}
                              onClick={() => handleSetSpikeCount(n)}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {n}
                            </button>
                          );
                        })}
                      </div>

                      {spikeCount === 1 && (
                        <div
                          role="group"
                          aria-label="Spike ball frequency band"
                          className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                        >
                          <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Band</span>
                          {SPIKE_BALL_BAND_OPTIONS.map((opt) => {
                            const active = spikeBands[0] === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => handleSetSpikeSlotBand(0, opt.id)}
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                  active
                                    ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {spikeCount > 1 && (
                        <div
                          role="group"
                          aria-label="Spike ball N-up spin mode"
                          className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                        >
                          <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Spin</span>
                          {(
                            [
                              { id: 'same', label: 'Same' },
                              { id: 'varied', label: 'Varied' },
                            ] as const
                          ).map((opt) => {
                            const active = (editingClip.spikeBallSpinMode ?? 'same') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                title={
                                  opt.id === 'same'
                                    ? 'All spike balls rotate in the same direction'
                                    : 'Each spike ball rotates in a different direction'
                                }
                                onClick={() =>
                                  onUpdateClip(editingClip.id, {
                                    spikeBallSpinMode: opt.id === 'same' ? undefined : opt.id,
                                  })
                                }
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                  active
                                    ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}

                <button
                  type="button"
                  aria-pressed={Boolean(editingClip.spikeBallFollowTunnel)}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      spikeBallFollowTunnel: editingClip.spikeBallFollowTunnel ? undefined : true,
                    })
                  }
                  title="Follow the curved tunnel spine as the spike ball zooms in and recedes out"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    editingClip.spikeBallFollowTunnel
                      ? 'bg-pink-500/25 text-pink-200 border-pink-400/40'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700/60 hover:text-white'
                  }`}
                >
                  <span>Follow Tunnel</span>
                </button>
              </div>

              {(editingClip.spikeBallCount ?? 1) > 1 && (() => {
                const spikeCount = Math.max(
                  1,
                  Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.spikeBallCount ?? 1)),
                );
                const spikeBands = resolveInstanceBands(
                  spikeCount,
                  editingClip.spikeBallBands,
                  editingClip.spikeBallBand ?? 'all',
                );
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {spikeBands.map((assignedBand, slotIdx) => (
                      <div
                        key={slotIdx}
                        role="group"
                        aria-label={`Spike ball #${slotIdx + 1} band`}
                        className="flex items-center gap-0.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[10px] font-mono-tabular text-pink-300/90 pl-1 pr-1">
                          #{slotIdx + 1}
                        </span>
                        {AUDIO_BAND_OPTIONS.map((opt) => {
                          const active = assignedBand === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              title={`Assign Ball #${slotIdx + 1} to ${opt.label}`}
                              onClick={() => {
                                const nextBands = [...spikeBands];
                                nextBands[slotIdx] = opt.id;
                                onUpdateClip(editingClip.id, {
                                  spikeBallBands: nextBands,
                                  ...(slotIdx === 0
                                    ? { spikeBallBand: opt.id === 'all' ? undefined : opt.id }
                                    : {}),
                                });
                              }}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Spike Height"
                  ariaLabel="Spike ball spike height"
                  paramKey="spikeBallHeight"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={2.5}
                  step={0.1}
                  value={editingClip.spikeBallHeight ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  valueWidthClass="w-8"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Density"
                  ariaLabel="Spike ball spike density"
                  paramKey="spikeBallDensity"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={editingClip.spikeBallDensity ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                {(editingClip.spikeBallCount ?? 1) > 1 && (
                  <AnimatableSlider
                    label="Spread"
                    ariaLabel="Spike ball N-up spacing"
                    paramKey="spikeBallSpread"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    value={editingClip.spikeBallSpread ?? 1.0}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    sliderWidthClass="w-16"
                    valueWidthClass="w-10"
                    accentClass="text-pink-300"
                    focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                  />
                )}

                <AnimatableSlider
                  label="Size"
                  ariaLabel="Spike ball size"
                  paramKey="spikeBallScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={editingClip.spikeBallScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Spin Dir"
                  ariaLabel="Spike ball rotation direction"
                  paramKey="spikeBallSpinDir"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-180}
                  max={180}
                  step={5}
                  value={editingClip.spikeBallSpinDir ?? 0}
                  onValueChange={(val) => onUpdateClip(editingClip.id, { spikeBallSpinDir: val === 0 ? undefined : val })}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
                  valueWidthClass="w-10"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Spin Speed"
                  ariaLabel="Spike ball rotation speed"
                  paramKey="spikeBallSpin"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={3.0}
                  step={0.1}
                  value={Math.abs(editingClip.spikeBallSpin ?? 1.0)}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Distance"
                  ariaLabel="Spike ball camera distance"
                  paramKey="spikeBallDistance"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={editingClip.spikeBallDistance ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Pos X"
                  ariaLabel="Spike ball horizontal position"
                  paramKey="spikeBallPosX"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={editingClip.spikeBallPosX ?? 0}
                  onValueChange={(val) => onUpdateClip(editingClip.id, { spikeBallPosX: Math.abs(val) < 0.01 ? undefined : val })}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                <AnimatableSlider
                  label="Pos Y"
                  ariaLabel="Spike ball vertical position"
                  paramKey="spikeBallPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={editingClip.spikeBallPosY ?? 0}
                  onValueChange={(val) => onUpdateClip(editingClip.id, { spikeBallPosY: Math.abs(val) < 0.01 ? undefined : val })}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-10"
                  accentClass="text-pink-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-pink-300"
                />

                {(editingClip.spikeBallPosX !== undefined || editingClip.spikeBallPosY !== undefined) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        spikeBallPosX: undefined,
                        spikeBallPosY: undefined,
                      })
                    }
                    title="Center spike ball in viewport"
                    className="px-2 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 text-xs font-medium text-slate-300 hover:text-pink-200 transition cursor-pointer"
                  >
                    Center
                  </button>
                )}

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Core</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { spikeBallPrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.spikeBallPrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Spike ball core color"
                    value={editingClip.spikeBallPrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { spikeBallPrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Tips</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { spikeBallAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.spikeBallAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Spike ball tip color"
                    value={editingClip.spikeBallAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { spikeBallAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Spectrum Analyser Controls */}
          {isSpectrumClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Spectrum analyser style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {SPECTRUM_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.spectrumStyle ?? 'bars') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            spectrumStyle: opt.id === 'bars' ? undefined : (opt.id as SpectrumStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={editingClip.spectrumPeakHold ?? true}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      spectrumPeakHold: !(editingClip.spectrumPeakHold ?? true),
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                    (editingClip.spectrumPeakHold ?? true)
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Peak Hold
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Bands"
                  ariaLabel="Spectrum band count"
                  paramKey="spectrumBarCount"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={16}
                  max={96}
                  step={4}
                  value={editingClip.spectrumBarCount ?? 48}
                  isInteger
                  formatValue={(v) => `${v}`}
                  valueWidthClass="w-7"
                />

                <AnimatableSlider
                  label="Height"
                  ariaLabel="Spectrum height"
                  paramKey="spectrumHeight"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.2}
                  step={0.1}
                  value={editingClip.spectrumHeight ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                />

                <AnimatableSlider
                  label="Width"
                  ariaLabel="Spectrum width"
                  paramKey="spectrumWidth"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={30}
                  max={98}
                  step={2}
                  value={editingClip.spectrumWidth ?? 78}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                />

                <AnimatableSlider
                  label="Pos Y"
                  ariaLabel="Spectrum vertical position"
                  paramKey="spectrumPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={15}
                  max={92}
                  step={1}
                  value={editingClip.spectrumPosY ?? 82}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                />

                <AnimatableSlider
                  label="Glow"
                  ariaLabel="Spectrum glow"
                  paramKey="spectrumGlow"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={editingClip.spectrumGlow ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Base</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { spectrumPrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.spectrumPrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Spectrum base color"
                    value={editingClip.spectrumPrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { spectrumPrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Peak</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { spectrumAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.spectrumAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Spectrum peak color"
                    value={editingClip.spectrumAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { spectrumAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* VU Meters Controls */}
          {isVuMetersClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="VU meter style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {VU_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.vuStyle ?? 'analog') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            vuStyle: opt.id === 'analog' ? undefined : (opt.id as VuMeterStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-yellow-500/25 text-yellow-200 border border-yellow-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="VU meter channels"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Mode</span>
                  {VU_LAYOUT_OPTIONS.map((opt) => {
                    const active = (editingClip.vuLayout ?? 'stereo') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            vuLayout: opt.id === 'stereo' ? undefined : (opt.id as VuMeterLayout),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-yellow-500/25 text-yellow-200 border border-yellow-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={editingClip.vuPeakHold ?? true}
                  onClick={() =>
                    onUpdateClip(editingClip.id, {
                      vuPeakHold: !(editingClip.vuPeakHold ?? true),
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                    (editingClip.vuPeakHold ?? true)
                      ? 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200'
                      : 'bg-slate-900/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Peak Hold
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Size"
                  ariaLabel="VU meter scale"
                  paramKey="vuScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={editingClip.vuScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-yellow-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-yellow-300"
                />

                <AnimatableSlider
                  label="Pos X"
                  ariaLabel="VU meter horizontal position"
                  paramKey="vuPosX"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={15}
                  max={85}
                  step={1}
                  value={editingClip.vuPosX ?? 50}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-yellow-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-yellow-300"
                />

                <AnimatableSlider
                  label="Pos Y"
                  ariaLabel="VU meter vertical position"
                  paramKey="vuPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={15}
                  max={88}
                  step={1}
                  value={editingClip.vuPosY ?? 78}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-yellow-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-yellow-300"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Primary</span>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { vuPrimaryColor: undefined })}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.vuPrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="VU meter primary color"
                    value={editingClip.vuPrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { vuPrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Clip</span>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { vuAccentColor: undefined })}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.vuAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="VU meter clip color"
                    value={editingClip.vuAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { vuAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Waveform Analyser Controls */}
          {isWaveformClip && (
            <div className="w-full flex flex-col gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Waveform analyser style"
                  className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                >
                  <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">Style</span>
                  {WAVEFORM_STYLE_OPTIONS.map((opt) => {
                    const active = (editingClip.waveformStyle ?? 'oscilloscope') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateClip(editingClip.id, {
                            waveformStyle:
                              opt.id === 'oscilloscope' ? undefined : (opt.id as WaveformStyle),
                          })
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AnimatableSlider
                  label="Thickness"
                  ariaLabel="Waveform trace thickness"
                  paramKey="waveformThickness"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={3.0}
                  step={0.1}
                  value={editingClip.waveformThickness ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <AnimatableSlider
                  label="Amp"
                  ariaLabel="Waveform amplitude"
                  paramKey="waveformHeight"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={editingClip.waveformHeight ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <AnimatableSlider
                  label="Width"
                  ariaLabel="Waveform width"
                  paramKey="waveformWidth"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={30}
                  max={98}
                  step={2}
                  value={editingClip.waveformWidth ?? 86}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <AnimatableSlider
                  label="Pos X"
                  ariaLabel="Waveform horizontal position"
                  paramKey="waveformPosX"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={100}
                  step={1}
                  value={editingClip.waveformPosX ?? 50}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <AnimatableSlider
                  label="Pos Y"
                  ariaLabel="Waveform vertical position"
                  paramKey="waveformPosY"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={100}
                  step={1}
                  value={editingClip.waveformPosY ?? 50}
                  isInteger
                  formatValue={(v) => `${v}%`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-9"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <AnimatableSlider
                  label="Glow"
                  ariaLabel="Waveform glow"
                  paramKey="waveformGlow"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={editingClip.waveformGlow ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  sliderWidthClass="w-16"
                  valueWidthClass="w-8"
                  accentClass="text-emerald-300"
                  focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                />

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Trace</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { waveformPrimaryColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.waveformPrimaryColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Waveform primary color"
                    value={editingClip.waveformPrimaryColor ?? '#00f0ff'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { waveformPrimaryColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-200 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-700/60">
                  <span className="text-slate-400">Aura</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, { waveformAccentColor: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                      editingClip.waveformAccentColor === undefined
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                  <input
                    type="color"
                    aria-label="Waveform accent color"
                    value={editingClip.waveformAccentColor ?? '#ff007f'}
                    onChange={(e) =>
                      onUpdateClip(editingClip.id, { waveformAccentColor: e.target.value })
                    }
                    className="w-6 h-5 rounded border border-slate-600/80 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
          )}

          {isBoingClip && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Boing Style
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {BOING_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { boingStyle: opt.id as BoingBallStyle })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.boingStyle ?? 'classic') === opt.id
                          ? 'bg-red-500/20 text-red-200 border-red-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Ball Scale"
                paramKey="boingScale"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.2}
                step={0.05}
                value={editingClip.boingScale ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-red-300"
                rangeAccentClass="accent-red-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Bounce Speed"
                paramKey="boingSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.boingSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-red-300"
                rangeAccentClass="accent-red-500"
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Grid Floor & Colors
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { boingFloorGrid: !(editingClip.boingFloorGrid ?? true) })}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                      (editingClip.boingFloorGrid ?? true)
                        ? 'bg-red-500/20 text-red-200 border-red-400/50'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800'
                    }`}
                  >
                    Floor {(editingClip.boingFloorGrid ?? true) ? 'ON' : 'OFF'}
                  </button>
                  <input
                    type="color"
                    aria-label="Boing Primary Color"
                    value={editingClip.boingPrimaryColor ?? '#ef4444'}
                    onChange={(e) => onUpdateClip(editingClip.id, { boingPrimaryColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="color"
                    aria-label="Boing Secondary Color"
                    value={editingClip.boingAccentColor ?? '#ffffff'}
                    onChange={(e) => onUpdateClip(editingClip.id, { boingAccentColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {isCopperClip && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Copper Palette
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {COPPER_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { copperStyle: opt.id as CopperBarStyle })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.copperStyle ?? 'classic') === opt.id
                          ? 'bg-orange-500/20 text-orange-200 border-orange-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Bar Count"
                paramKey="copperCount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={4}
                max={28}
                step={1}
                value={editingClip.copperCount ?? 12}
                isInteger
                formatValue={(v) => `${v}`}
                accentClass="text-orange-300"
                rangeAccentClass="accent-orange-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Wave Speed"
                paramKey="copperSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.copperSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-orange-300"
                rangeAccentClass="accent-orange-500"
              />
            </div>
          )}

          {isBobsClip && (
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Motion Pattern
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {VECTOR_BOBS_PATTERN_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateClip(editingClip.id, { bobsPattern: opt.id as VectorBobsPattern })}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate cursor-pointer ${
                          (editingClip.bobsPattern ?? 'lissajous') === opt.id
                            ? 'bg-pink-500/20 text-pink-200 border-pink-400/50'
                            : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <AnimatableSlider
                  variant="stacked"
                  label="Bob Count"
                  paramKey="bobsCount"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={12}
                  max={80}
                  step={2}
                  value={editingClip.bobsCount ?? 36}
                  isInteger
                  formatValue={(v) => `${v}`}
                  accentClass="text-pink-300"
                  rangeAccentClass="accent-pink-500"
                />
                <AnimatableSlider
                  variant="stacked"
                  label="Orbit Speed"
                  paramKey="bobsSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={editingClip.bobsSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  accentClass="text-pink-300"
                  rangeAccentClass="accent-pink-500"
                />
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Bob Tint Color
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { bobsPrimaryColor: undefined })}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                        !editingClip.bobsPrimaryColor
                          ? 'bg-pink-500/20 text-pink-200 border-pink-400/50'
                          : 'bg-slate-900/70 text-slate-400 border-slate-800'
                      }`}
                    >
                      Rainbow
                    </button>
                    <input
                      type="color"
                      aria-label="Vector Bobs Color"
                      value={editingClip.bobsPrimaryColor ?? '#ec4899'}
                      onChange={(e) => onUpdateClip(editingClip.id, { bobsPrimaryColor: e.target.value })}
                      className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Custom Path Drawing Canvas */}
              <div className="p-2.5 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-pink-300">
                      Draw Custom Bob Line
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Click &amp; drag below to sketch a path for the bobs to follow
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          bobsPattern: 'customPath',
                          bobsShowPathLine: !(editingClip.bobsShowPathLine ?? true),
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                        (editingClip.bobsShowPathLine ?? true)
                          ? 'bg-pink-500/20 text-pink-200 border-pink-400/50'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {(editingClip.bobsShowPathLine ?? true) ? '3D Line: Shown' : '3D Line: Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const pts =
                          editingClip.bobsCustomPath && editingClip.bobsCustomPath.length >= 2
                            ? editingClip.bobsCustomPath
                            : DEFAULT_BOBS_CUSTOM_PATH;
                        const first = pts[0];
                        const last = pts[pts.length - 1];
                        if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.02) {
                          onUpdateClip(editingClip.id, {
                            bobsPattern: 'customPath',
                            bobsCustomPath: [...pts, [first[0], first[1]]],
                          });
                        }
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 transition cursor-pointer"
                    >
                      Close Loop
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(editingClip.id, {
                          bobsPattern: 'customPath',
                          bobsCustomPath: DEFAULT_BOBS_CUSTOM_PATH,
                        })
                      }
                      className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 transition cursor-pointer"
                    >
                      Reset Wave
                    </button>
                  </div>
                </div>

                {(() => {
                  const activePath =
                    editingClip.bobsCustomPath && editingClip.bobsCustomPath.length >= 2
                      ? editingClip.bobsCustomPath
                      : DEFAULT_BOBS_CUSTOM_PATH;

                  const toNormPoint = (clientX: number, clientY: number): [number, number] | null => {
                    const svg = bobPathPadRef.current;
                    if (!svg) return null;
                    const rect = svg.getBoundingClientRect();
                    if (rect.width <= 0 || rect.height <= 0) return null;
                    const nx = Math.max(-0.96, Math.min(0.96, ((clientX - rect.left) / rect.width) * 2 - 1));
                    const ny = Math.max(-0.94, Math.min(0.94, 1 - ((clientY - rect.top) / rect.height) * 2));
                    return [Math.round(nx * 1000) / 1000, Math.round(ny * 1000) / 1000];
                  };

                  const simplifyPoints = (pts: [number, number][], maxCount = 56): [number, number][] => {
                    if (pts.length <= maxCount) return pts;
                    const res: [number, number][] = [pts[0]];
                    const step = (pts.length - 1) / (maxCount - 1);
                    for (let i = 1; i < maxCount - 1; i++) {
                      res.push(pts[Math.round(i * step)]);
                    }
                    res.push(pts[pts.length - 1]);
                    return res;
                  };

                  const svgPointsAttr = activePath
                    .map(([px, py]) => `${((px + 1) * 0.5 * 320).toFixed(1)},${((1 - py) * 0.5 * 120).toFixed(1)}`)
                    .join(' ');

                  return (
                    <svg
                      ref={bobPathPadRef}
                      viewBox="0 0 320 120"
                      className={`w-full h-28 rounded-lg bg-slate-900/95 border select-none touch-none cursor-crosshair transition ${
                        (editingClip.bobsPattern ?? 'lissajous') === 'customPath'
                          ? 'border-pink-500/60 shadow-[0_0_15px_rgba(236,72,153,0.15)]'
                          : 'border-slate-800 hover:border-slate-700'
                      }`}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const pt = toNormPoint(e.clientX, e.clientY);
                        if (!pt) return;
                        bobDraftPointsRef.current = [pt, pt];
                        setIsDrawingBobPath(true);
                        onUpdateClip(editingClip.id, {
                          bobsPattern: 'customPath',
                          bobsCustomPath: [pt, pt],
                        });
                      }}
                      onPointerMove={(e) => {
                        if (!isDrawingBobPath) return;
                        const pt = toNormPoint(e.clientX, e.clientY);
                        if (!pt) return;
                        const draft = bobDraftPointsRef.current;
                        const last = draft[draft.length - 1];
                        if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.035) {
                          const next = [...draft, pt];
                          bobDraftPointsRef.current = next;
                          onUpdateClip(editingClip.id, {
                            bobsPattern: 'customPath',
                            bobsCustomPath: simplifyPoints(next),
                          });
                        }
                      }}
                      onPointerUp={() => {
                        setIsDrawingBobPath(false);
                      }}
                      onPointerCancel={() => {
                        setIsDrawingBobPath(false);
                      }}
                    >
                      {/* Subtle grid lines */}
                      <line x1="0" y1="60" x2="320" y2="60" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
                      <line x1="160" y1="0" x2="160" y2="120" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
                      {/* Drawn polyline glow & core */}
                      <polyline
                        fill="none"
                        stroke="#ec4899"
                        strokeOpacity="0.3"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={svgPointsAttr}
                      />
                      <polyline
                        fill="none"
                        stroke="#f472b6"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={svgPointsAttr}
                      />
                      {/* Sample bob preview dots along the line */}
                      {activePath.map(([px, py], idx) => (
                        <circle
                          key={idx}
                          cx={((px + 1) * 0.5 * 320).toFixed(1)}
                          cy={((1 - py) * 0.5 * 120).toFixed(1)}
                          r={idx === 0 || idx === activePath.length - 1 ? 3.8 : 2.2}
                          fill={idx === 0 ? '#22d3ee' : idx === activePath.length - 1 ? '#f43f5e' : '#fbcfe8'}
                        />
                      ))}
                    </svg>
                  );
                })()}
              </div>
            </div>
          )}

          {isPlasmaClip && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Plasma Shader Mode
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {PLASMA_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { plasmaStyle: opt.id as PlasmaFieldStyle })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.plasmaStyle ?? 'sine') === opt.id
                          ? 'bg-purple-500/20 text-purple-200 border-purple-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <AnimatableSlider
                  variant="stacked"
                  label="Wall Size"
                  ariaLabel="Plasma wall size"
                  paramKey="plasmaSize"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.15}
                  max={1.0}
                  step={0.01}
                  value={editingClip.plasmaSize ?? 0.8}
                  formatValue={(v) => (v >= 0.995 ? 'Full' : `${Math.round(v * 100)}%`)}
                  accentClass="text-purple-300"
                  rangeAccentClass="accent-purple-500"
                />
                <AnimatableSlider
                  variant="stacked"
                  label="Pattern Scale"
                  paramKey="plasmaScale"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={editingClip.plasmaScale ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  accentClass="text-purple-300"
                  rangeAccentClass="accent-purple-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <AnimatableSlider
                  variant="stacked"
                  label="Flow Speed"
                  ariaLabel="Plasma flow speed"
                  paramKey="plasmaSpeed"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={editingClip.plasmaSpeed ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  accentClass="text-purple-300"
                  rangeAccentClass="accent-purple-500"
                />
                <AnimatableSlider
                  variant="stacked"
                  label="Complexity"
                  ariaLabel="Plasma wave complexity"
                  paramKey="plasmaComplexity"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={editingClip.plasmaComplexity ?? 1.0}
                  formatValue={(v) => `${v.toFixed(1)}x`}
                  accentClass="text-purple-300"
                  rangeAccentClass="accent-purple-500"
                />
              </div>
            </div>
          )}

          {isGlenzClip && (() => {
            const activeMorphShapes = resolveGlenzMorphShapes(
              editingClip.glenzShape,
              editingClip.glenzMorphShapes,
            );
            const isMorphing = activeMorphShapes.length >= 2;
            const allSelected = activeMorphShapes.length === GLENZ_SHAPE_OPTIONS.length;

            const handleToggleGlenzShape = (shapeId: GlenzShape) => {
              const exists = activeMorphShapes.includes(shapeId);
              let nextShapes: GlenzShape[];
              if (exists) {
                if (activeMorphShapes.length <= 1) return;
                nextShapes = activeMorphShapes.filter((s) => s !== shapeId);
              } else {
                nextShapes = [...activeMorphShapes, shapeId];
              }
              onUpdateClip(editingClip.id, {
                glenzShape: nextShapes[0],
                glenzMorphShapes: nextShapes,
              });
            };

            return (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      {isMorphing ? `Morph Shapes (${activeMorphShapes.length})` : 'Crystal Geometry'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextShapes: GlenzShape[] = allSelected
                          ? [activeMorphShapes[0] ?? 'icosa']
                          : GLENZ_SHAPE_OPTIONS.map((o) => o.id);
                        onUpdateClip(editingClip.id, {
                          glenzShape: nextShapes[0],
                          glenzMorphShapes: nextShapes,
                        });
                      }}
                      className="text-[10px] font-medium text-sky-300 hover:text-sky-200 transition cursor-pointer"
                    >
                      {allSelected ? 'Single' : 'Morph All'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {GLENZ_SHAPE_OPTIONS.map((opt) => {
                      const orderIdx = activeMorphShapes.indexOf(opt.id);
                      const isSelected = orderIdx !== -1;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleToggleGlenzShape(opt.id)}
                          title={
                            isSelected && activeMorphShapes.length > 1
                              ? `Morph step #${orderIdx + 1} (click to remove from morph sequence)`
                              : 'Click to toggle shape in morph sequence'
                          }
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left flex items-center justify-between gap-1 cursor-pointer ${
                            isSelected
                              ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {isMorphing && isSelected && (
                            <span className="text-[9px] font-mono-tabular text-sky-300 shrink-0">
                              {orderIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Select 2+ shapes to morph in sequence
                  </p>
                </div>
                <div className="space-y-2">
                  <AnimatableSlider
                    variant="stacked"
                    label="Crystal Scale"
                    paramKey="glenzScale"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={editingClip.glenzScale ?? 1.0}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    accentClass="text-sky-300"
                    rangeAccentClass="accent-sky-500"
                  />
                  {isMorphing && (
                    <AnimatableSlider
                      variant="stacked"
                      label="Morph Speed"
                      paramKey="glenzMorphSpeed"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.2}
                      max={3.0}
                      step={0.05}
                      value={editingClip.glenzMorphSpeed ?? 1.0}
                      formatValue={(v) => `${v.toFixed(2)}x`}
                      accentClass="text-sky-300"
                      rangeAccentClass="accent-sky-500"
                    />
                  )}
                </div>
                <AnimatableSlider
                  variant="stacked"
                  label="Spin Speed"
                  paramKey="glenzSpin"
                  clip={editingClip}
                  onUpdateClip={onUpdateClip}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={editingClip.glenzSpin ?? 1.0}
                  formatValue={(v) => `${v.toFixed(2)}x`}
                  accentClass="text-sky-300"
                  rangeAccentClass="accent-sky-500"
                />
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Facet Colors
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Glenz Primary Color"
                      value={editingClip.glenzPrimaryColor ?? '#38bdf8'}
                      onChange={(e) =>
                        onUpdateClip(editingClip.id, { glenzPrimaryColor: e.target.value })
                      }
                      className="w-8 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                    <input
                      type="color"
                      aria-label="Glenz Secondary Color"
                      value={editingClip.glenzAccentColor ?? '#f43f5e'}
                      onChange={(e) =>
                        onUpdateClip(editingClip.id, { glenzAccentColor: e.target.value })
                      }
                      className="w-8 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                {(() => {
                  const glenzCount = Math.max(
                    1,
                    Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.glenzCount ?? 1)),
                  );
                  const glenzBands = resolveInstanceBands(glenzCount, editingClip.glenzBands);
                  return (
                    <div className="md:col-span-4 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/60">
                      <div
                        role="group"
                        aria-label="Glenz Vectors N-up count"
                        className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">N-Up</span>
                        {Array.from({ length: MAX_NUP_INSTANCES }, (_, idx) => {
                          const n = idx + 1;
                          const active = glenzCount === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                const nextBands = resolveInstanceBands(n, editingClip.glenzBands);
                                onUpdateClip(editingClip.id, {
                                  glenzCount: n <= 1 ? undefined : n,
                                  glenzBands:
                                    n <= 1 && nextBands[0] === 'all' ? undefined : nextBands,
                                });
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {n}
                            </button>
                          );
                        })}
                      </div>

                      {glenzCount > 1 && (
                        <AnimatableSlider
                          label="Spread"
                          ariaLabel="Glenz Vectors N-up spacing"
                          paramKey="glenzSpread"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={0.3}
                          max={2.5}
                          step={0.05}
                          value={editingClip.glenzSpread ?? 1.0}
                          formatValue={(v) => `${v.toFixed(2)}x`}
                          sliderWidthClass="w-16"
                          valueWidthClass="w-10"
                          accentClass="text-sky-300"
                          focusRingClass="focus-visible:outline-2 focus-visible:outline-sky-300"
                        />
                      )}

                      {glenzBands.map((assignedBand, slotIdx) => (
                        <div
                          key={slotIdx}
                          role="group"
                          aria-label={
                            glenzCount === 1
                              ? 'Glenz Vectors frequency band'
                              : `Glenz crystal #${slotIdx + 1} band`
                          }
                          className="flex items-center gap-0.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                        >
                          <span className="text-[10px] font-mono-tabular text-sky-300/90 pl-1.5 pr-1">
                            {glenzCount === 1 ? 'Band' : `#${slotIdx + 1}`}
                          </span>
                          {AUDIO_BAND_OPTIONS.map((opt) => {
                            const active = assignedBand === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                title={`Assign Glenz ${glenzCount === 1 ? 'crystal' : `#${slotIdx + 1}`} to ${opt.label}`}
                                onClick={() => {
                                  const nextBands = [...glenzBands];
                                  nextBands[slotIdx] = opt.id;
                                  onUpdateClip(editingClip.id, {
                                    glenzBands:
                                      glenzCount === 1 && opt.id === 'all'
                                        ? undefined
                                        : nextBands,
                                  });
                                }}
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer ${
                                  active
                                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                }`}
                              >
                                {glenzCount === 1 ? opt.label : opt.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          {isLaserClip && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Laser Projector Rig
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {LASER_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { laserLayout: opt.id as LaserLayout })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate cursor-pointer ${
                        (editingClip.laserLayout ?? 'fan') === opt.id
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Beam Direction
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {LASER_DIRECTION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { laserDirection: opt.id as LaserDirection })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-center truncate cursor-pointer ${
                        (editingClip.laserDirection ?? 'outwards') === opt.id
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Laser Beams"
                paramKey="laserCount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={4}
                max={24}
                step={2}
                value={editingClip.laserCount ?? 16}
                isInteger
                formatValue={(v) => `${v}`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Sweep Speed"
                paramKey="laserSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.laserSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Beam Spread"
                paramKey="laserSpread"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.25}
                max={2.5}
                step={0.05}
                value={editingClip.laserSpread ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Distance"
                paramKey="laserDistance"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.3}
                max={2.5}
                step={0.05}
                value={editingClip.laserDistance ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Location X"
                paramKey="laserPosX"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-1}
                max={1}
                step={0.02}
                value={editingClip.laserPosX ?? 0}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
                suffixSlot={(editingClip.laserPosX ?? 0) !== 0 ? (
                    <button
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { laserPosX: 0 })}
                      className="text-[10px] text-slate-400 hover:text-emerald-300 transition cursor-pointer"
                    >
                      Center
                    </button>
                  ) : undefined}
              />
              <AnimatableSlider
                variant="stacked"
                label="Location Y"
                paramKey="laserPosY"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={-1}
                max={1}
                step={0.02}
                value={editingClip.laserPosY ?? 0}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                accentClass="text-emerald-300"
                rangeAccentClass="accent-emerald-500"
                suffixSlot={(editingClip.laserPosY ?? 0) !== 0 ? (
                    <button
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { laserPosY: 0 })}
                      className="text-[10px] text-slate-400 hover:text-emerald-300 transition cursor-pointer"
                    >
                      Center
                    </button>
                  ) : undefined}
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Beam Colors
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(editingClip.id, {
                        laserPrimaryColor: undefined,
                        laserAccentColor: undefined,
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                      !editingClip.laserPrimaryColor && !editingClip.laserAccentColor
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800'
                    }`}
                  >
                    Theme
                  </button>
                  <input
                    type="color"
                    aria-label="Laser Primary Beam Color"
                    title="Primary Beam Color"
                    value={editingClip.laserPrimaryColor ?? '#10b981'}
                    onChange={(e) => onUpdateClip(editingClip.id, { laserPrimaryColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="color"
                    aria-label="Laser Accent Beam Color"
                    title="Secondary Beam Color"
                    value={editingClip.laserAccentColor ?? '#06b6d4'}
                    onChange={(e) => onUpdateClip(editingClip.id, { laserAccentColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
              {(() => {
                const laserNupCount = Math.max(
                  1,
                  Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.laserNupCount ?? 1)),
                );
                const laserBands = resolveInstanceBands(laserNupCount, editingClip.laserBands);
                return (
                  <div className="md:col-span-4 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/60">
                    <div
                      role="group"
                      aria-label="Laser Beams N-up count"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">N-Up</span>
                      {Array.from({ length: MAX_NUP_INSTANCES }, (_, idx) => {
                        const n = idx + 1;
                        const active = laserNupCount === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              const nextBands = resolveInstanceBands(n, editingClip.laserBands);
                              onUpdateClip(editingClip.id, {
                                laserNupCount: n <= 1 ? undefined : n,
                                laserBands:
                                  n <= 1 && nextBands[0] === 'all' ? undefined : nextBands,
                              });
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>

                    {laserNupCount > 1 && (
                      <AnimatableSlider
                        label="N-Up Spread"
                        ariaLabel="Laser Beams N-up spacing"
                        paramKey="laserNupSpread"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={editingClip.laserNupSpread ?? 1.0}
                        formatValue={(v) => `${v.toFixed(2)}x`}
                        sliderWidthClass="w-16"
                        valueWidthClass="w-10"
                        accentClass="text-emerald-300"
                        focusRingClass="focus-visible:outline-2 focus-visible:outline-emerald-300"
                      />
                    )}

                    {laserBands.map((assignedBand, slotIdx) => (
                      <div
                        key={slotIdx}
                        role="group"
                        aria-label={
                          laserNupCount === 1
                            ? 'Laser Beams frequency band'
                            : `Laser rig #${slotIdx + 1} band`
                        }
                        className="flex items-center gap-0.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[10px] font-mono-tabular text-emerald-300/90 pl-1.5 pr-1">
                          {laserNupCount === 1 ? 'Band' : `#${slotIdx + 1}`}
                        </span>
                        {AUDIO_BAND_OPTIONS.map((opt) => {
                          const active = assignedBand === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              title={`Assign Laser ${laserNupCount === 1 ? 'rig' : `#${slotIdx + 1}`} to ${opt.label}`}
                              onClick={() => {
                                const nextBands = [...laserBands];
                                nextBands[slotIdx] = opt.id;
                                onUpdateClip(editingClip.id, {
                                  laserBands:
                                    laserNupCount === 1 && opt.id === 'all'
                                      ? undefined
                                      : nextBands,
                                });
                              }}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {laserNupCount === 1 ? opt.label : opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {isFractalClip && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Raymarch Attractor
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {FRACTAL_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { fractalStyle: opt.id as FractalCoreStyle })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.fractalStyle ?? 'mandelbulb') === opt.id
                          ? 'bg-violet-500/20 text-violet-200 border-violet-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Core Scale"
                paramKey="fractalScale"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.4}
                max={2.2}
                step={0.05}
                value={editingClip.fractalScale ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-violet-300"
                rangeAccentClass="accent-violet-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Morph Speed"
                paramKey="fractalMorph"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.fractalMorph ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-violet-300"
                rangeAccentClass="accent-violet-500"
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Core Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Fractal Core Color"
                    value={editingClip.fractalPrimaryColor ?? '#8b5cf6'}
                    onChange={(e) => onUpdateClip(editingClip.id, { fractalPrimaryColor: e.target.value })}
                    className="w-8 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
              {(() => {
                const fractalCount = Math.max(
                  1,
                  Math.min(MAX_NUP_INSTANCES, Math.round(editingClip.fractalCount ?? 1)),
                );
                const fractalBands = resolveInstanceBands(fractalCount, editingClip.fractalBands);
                return (
                  <div className="md:col-span-4 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/60">
                    <div
                      role="group"
                      aria-label="Fractal Core N-up count"
                      className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                    >
                      <span className="text-[11px] text-slate-400 pl-1.5 pr-0.5">N-Up</span>
                      {Array.from({ length: MAX_NUP_INSTANCES }, (_, idx) => {
                        const n = idx + 1;
                        const active = fractalCount === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              const nextBands = resolveInstanceBands(n, editingClip.fractalBands);
                              onUpdateClip(editingClip.id, {
                                fractalCount: n <= 1 ? undefined : n,
                                fractalBands:
                                  n <= 1 && nextBands[0] === 'all' ? undefined : nextBands,
                              });
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>

                    {fractalCount > 1 && (
                      <AnimatableSlider
                        label="Spread"
                        ariaLabel="Fractal Core N-up spacing"
                        paramKey="fractalSpread"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={editingClip.fractalSpread ?? 1.0}
                        formatValue={(v) => `${v.toFixed(2)}x`}
                        sliderWidthClass="w-16"
                        valueWidthClass="w-10"
                        accentClass="text-violet-300"
                        focusRingClass="focus-visible:outline-2 focus-visible:outline-violet-300"
                      />
                    )}

                    {fractalBands.map((assignedBand, slotIdx) => (
                      <div
                        key={slotIdx}
                        role="group"
                        aria-label={
                          fractalCount === 1
                            ? 'Fractal Core frequency band'
                            : `Fractal core #${slotIdx + 1} band`
                        }
                        className="flex items-center gap-0.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60"
                      >
                        <span className="text-[10px] font-mono-tabular text-violet-300/90 pl-1.5 pr-1">
                          {fractalCount === 1 ? 'Band' : `#${slotIdx + 1}`}
                        </span>
                        {AUDIO_BAND_OPTIONS.map((opt) => {
                          const active = assignedBand === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              title={`Assign Fractal ${fractalCount === 1 ? 'core' : `#${slotIdx + 1}`} to ${opt.label}`}
                              onClick={() => {
                                const nextBands = [...fractalBands];
                                nextBands[slotIdx] = opt.id;
                                onUpdateClip(editingClip.id, {
                                  fractalBands:
                                    fractalCount === 1 && opt.id === 'all'
                                      ? undefined
                                      : nextBands,
                                });
                              }}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {fractalCount === 1 ? opt.label : opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {isSwarmClip && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Swarm Field Mode
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {PARTICLE_SWARM_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { swarmStyle: opt.id as ParticleSwarmStyle })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.swarmStyle ?? 'curl') === opt.id
                          ? 'bg-teal-500/20 text-teal-200 border-teal-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Swarm Density"
                paramKey="swarmDensity"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.25}
                max={2.0}
                step={0.05}
                value={editingClip.swarmDensity ?? 1.0}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                accentClass="text-teal-300"
                rangeAccentClass="accent-teal-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Turbulence Speed"
                paramKey="swarmSpeed"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.swarmSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-teal-300"
                rangeAccentClass="accent-teal-500"
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Swarm Tint
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { swarmPrimaryColor: undefined })}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                      !editingClip.swarmPrimaryColor
                        ? 'bg-teal-500/20 text-teal-200 border-teal-400/50'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800'
                    }`}
                  >
                    Multi
                  </button>
                  <input
                    type="color"
                    aria-label="Particle Swarm Color"
                    value={editingClip.swarmPrimaryColor ?? '#14b8a6'}
                    onChange={(e) => onUpdateClip(editingClip.id, { swarmPrimaryColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {isCrtClip && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
              <AnimatableSlider
                variant="stacked"
                label="Scanline Density"
                paramKey="crtScanlines"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={1.0}
                step={0.05}
                value={editingClip.crtScanlines ?? 0.65}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                accentClass="text-lime-300"
                rangeAccentClass="accent-lime-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Glitch Tear Amount"
                paramKey="crtGlitchAmount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={1.5}
                step={0.05}
                value={editingClip.crtGlitchAmount ?? 0.5}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                accentClass="text-lime-300"
                rangeAccentClass="accent-lime-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="CRT Tube Curvature"
                paramKey="crtCurvature"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0}
                max={1.0}
                step={0.05}
                value={editingClip.crtCurvature ?? 0.35}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                accentClass="text-lime-300"
                rangeAccentClass="accent-lime-500"
              />
            </div>
          )}

          {isTeslaClip && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Arc Discharge Pattern
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {TESLA_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(editingClip.id, { teslaLayout: opt.id as TeslaArcLayout })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border text-left truncate ${
                        (editingClip.teslaLayout ?? 'radial') === opt.id
                          ? 'bg-blue-500/20 text-blue-200 border-blue-400/50'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <AnimatableSlider
                variant="stacked"
                label="Arc Bolt Count"
                paramKey="teslaCount"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={4}
                max={32}
                step={1}
                value={editingClip.teslaCount ?? 14}
                isInteger
                formatValue={(v) => `${v}`}
                accentClass="text-blue-300"
                rangeAccentClass="accent-blue-500"
              />
              <AnimatableSlider
                variant="stacked"
                label="Voltage Jitter"
                paramKey="teslaJitter"
                clip={editingClip}
                onUpdateClip={onUpdateClip}
                min={0.2}
                max={2.5}
                step={0.05}
                value={editingClip.teslaJitter ?? 1.0}
                formatValue={(v) => `${v.toFixed(2)}x`}
                accentClass="text-blue-300"
                rangeAccentClass="accent-blue-500"
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Lightning Color
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateClip(editingClip.id, { teslaPrimaryColor: undefined })}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                      !editingClip.teslaPrimaryColor
                        ? 'bg-blue-500/20 text-blue-200 border-blue-400/50'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800'
                    }`}
                  >
                    Electric
                  </button>
                  <input
                    type="color"
                    aria-label="Tesla Arc Color"
                    value={editingClip.teslaPrimaryColor ?? '#60a5fa'}
                    onChange={(e) => onUpdateClip(editingClip.id, { teslaPrimaryColor: e.target.value })}
                    className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {isMilkdropClip && (() => {
            const activePresetId = editingClip.milkdropPresetId || getDefaultMilkdropPresetId();
            const activePresetIdx = Math.max(
              0,
              allMilkdropPresets.findIndex((p) => p.id === activePresetId),
            );
            const activePreset = allMilkdropPresets[activePresetIdx];
            const isActivePresetFavourite = activePreset
              ? milkdropFavouriteSet.has(activePreset.id)
              : false;
            const favouritePresetsCount = allMilkdropPresets.reduce(
              (count, p) => (milkdropFavouriteSet.has(p.id) ? count + 1 : count),
              0,
            );
            const query = milkdropSearch.trim().toLowerCase();
            const filteredPresets = allMilkdropPresets.filter((p) => {
              if (milkdropSourceFilter === 'favourites') {
                if (!milkdropFavouriteSet.has(p.id)) return false;
              } else if (milkdropSourceFilter !== 'all' && p.source !== milkdropSourceFilter) {
                return false;
              }
              if (!query) return true;
              return p.name.toLowerCase().includes(query);
            });

            const stepPreset = (delta: number) => {
              if (allMilkdropPresets.length === 0) return;
              const nextIdx =
                (activePresetIdx + delta + allMilkdropPresets.length) % allMilkdropPresets.length;
              onUpdateClip(editingClip.id, {
                milkdropPresetId: allMilkdropPresets[nextIdx].id,
              });
            };

            const pickRandomPreset = () => {
              if (allMilkdropPresets.length <= 1) return;
              let nextIdx = activePresetIdx;
              for (let tries = 0; tries < 6 && nextIdx === activePresetIdx; tries++) {
                nextIdx = Math.floor(Math.random() * allMilkdropPresets.length);
              }
              onUpdateClip(editingClip.id, {
                milkdropPresetId: allMilkdropPresets[nextIdx].id,
              });
            };

            return (
              <div className="w-full space-y-3 pt-2.5 border-t border-slate-800/80">
                {/* Hidden file picker for importing .milk and Butterchurn .json files */}
                <input
                  ref={milkdropFileInputRef}
                  type="file"
                  accept=".milk,.json,text/plain,application/json"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0 && onImportMilkdropPresets) {
                      onImportMilkdropPresets(e.target.files, editingClip.id);
                    }
                    e.target.value = '';
                  }}
                />

                {/* Top row: Active preset header + transport & import actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-fuchsia-300 shrink-0">
                      MilkDrop Preset
                    </span>
                    <span className="text-slate-600 text-[10px]" aria-hidden="true">·</span>
                    <span
                      className="text-xs font-medium text-slate-100 truncate max-w-[260px] sm:max-w-[360px]"
                      title={activePreset?.name ?? 'Default Preset'}
                    >
                      {activePreset?.name ?? 'Default Preset'}
                    </span>
                    {activePreset?.source === 'custom' && (
                      <span className="text-[10px] text-cyan-300 shrink-0">Imported</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {activePreset && (
                      <button
                        type="button"
                        onClick={() => toggleMilkdropFavourite(activePreset.id)}
                        title={
                          isActivePresetFavourite
                            ? 'Remove from Favourites'
                            : 'Add to Favourites'
                        }
                        aria-label={
                          isActivePresetFavourite
                            ? `Remove ${activePreset.name} from Favourites`
                            : `Add ${activePreset.name} to Favourites`
                        }
                        aria-pressed={isActivePresetFavourite}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer ${
                          isActivePresetFavourite
                            ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200'
                            : 'bg-slate-900/80 hover:bg-slate-800 border-slate-700/70 text-slate-200'
                        }`}
                      >
                        <Star
                          className={`w-3 h-3 ${
                            isActivePresetFavourite
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-amber-300'
                          }`}
                          aria-hidden="true"
                        />
                        {isActivePresetFavourite ? 'Favourited' : 'Add to Favourites'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => stepPreset(-1)}
                      title="Previous preset"
                      aria-label="Previous MilkDrop preset"
                      className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={pickRandomPreset}
                      title="Random preset"
                      aria-label="Random MilkDrop preset"
                      className="px-2 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-[11px] font-medium text-slate-200 flex items-center gap-1 transition cursor-pointer"
                    >
                      <Shuffle className="w-3 h-3 text-fuchsia-300" aria-hidden="true" />
                      Random
                    </button>
                    <button
                      type="button"
                      onClick={() => stepPreset(1)}
                      title="Next preset"
                      aria-label="Next MilkDrop preset"
                      className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {onImportMilkdropPresets && (
                      <button
                        type="button"
                        onClick={() => milkdropFileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/50 text-[11px] font-medium text-fuchsia-100 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        Import .milk / .json
                      </button>
                    )}
                  </div>
                </div>

                {activePreset?.shaderFallback && (
                  <div className="text-[11px] text-amber-200/90 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    This imported `.milk` file used advanced DirectX HLSL syntax; equations and motion are running with MilkDrop&apos;s classic warp/composite fallback.
                  </div>
                )}

                {/* Preset browser + Controls grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  {/* Left: Searchable Preset Catalog */}
                  <div className="lg:col-span-6 flex flex-col gap-1.5 bg-slate-950/65 border border-slate-800/80 rounded-lg p-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="relative flex-1 min-w-[130px]">
                        <Search
                          className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={milkdropSearch}
                          onChange={(e) => setMilkdropSearch(e.target.value)}
                          placeholder={`Search ${allMilkdropPresets.length} presets...`}
                          aria-label="Search MilkDrop presets"
                          className="w-full bg-slate-900/90 border border-slate-700/70 focus:border-fuchsia-400/60 rounded-md pl-7 pr-6 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
                        />
                        {milkdropSearch && (
                          <button
                            type="button"
                            onClick={() => setMilkdropSearch('')}
                            aria-label="Clear preset search"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 bg-slate-900/90 p-0.5 rounded-md border border-slate-800 shrink-0">
                        {(
                          [
                            { id: 'all', label: `All (${allMilkdropPresets.length})` },
                            { id: 'favourites', label: `Favourites (${favouritePresetsCount})` },
                            { id: 'custom', label: `Imported (${customMilkdropPresets.length})` },
                            { id: 'builtin', label: 'Built-in' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setMilkdropSourceFilter(tab.id)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer flex items-center gap-1 ${
                              milkdropSourceFilter === tab.id
                                ? tab.id === 'favourites'
                                  ? 'bg-amber-500/25 text-amber-200'
                                  : 'bg-fuchsia-500/25 text-fuchsia-100'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {tab.id === 'favourites' && (
                              <Star
                                className={`w-2.5 h-2.5 ${
                                  milkdropSourceFilter === 'favourites'
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-amber-300/80'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="max-h-36 overflow-y-auto pr-0.5 space-y-0.5">
                      {filteredPresets.length === 0 ? (
                        <div className="py-5 text-center text-[11px] text-slate-400">
                          {milkdropSourceFilter === 'favourites'
                            ? 'No favourite presets yet. Click the star on any preset to add it to Favourites.'
                            : milkdropSourceFilter === 'custom'
                              ? 'No .milk presets imported yet. Click "Import .milk / .json" or drop a .milk file anywhere.'
                              : 'No matching presets found.'}
                        </div>
                      ) : (
                        filteredPresets.map((preset) => {
                          const isSelected = preset.id === activePresetId;
                          const isFavourite = milkdropFavouriteSet.has(preset.id);
                          return (
                            <div
                              key={preset.id}
                              className={`flex items-center gap-1 rounded px-1.5 py-1 text-[11px] transition ${
                                isSelected
                                  ? 'bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-400/45'
                                  : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleMilkdropFavourite(preset.id)}
                                title={
                                  isFavourite
                                    ? 'Remove from Favourites'
                                    : 'Add to Favourites'
                                }
                                aria-label={
                                  isFavourite
                                    ? `Remove ${preset.name} from Favourites`
                                    : `Add ${preset.name} to Favourites`
                                }
                                aria-pressed={isFavourite}
                                className={`p-0.5 rounded transition cursor-pointer shrink-0 ${
                                  isFavourite
                                    ? 'text-amber-400 hover:text-amber-300'
                                    : 'text-slate-500 hover:text-amber-300'
                                }`}
                              >
                                <Star
                                  className={`w-3 h-3 ${isFavourite ? 'fill-amber-400' : ''}`}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateClip(editingClip.id, { milkdropPresetId: preset.id })
                                }
                                className="flex-1 min-w-0 text-left truncate cursor-pointer"
                                title={preset.name}
                              >
                                {preset.name}
                              </button>
                              {preset.source === 'custom' && (
                                <span className="text-[9px] text-cyan-300 shrink-0">.milk</span>
                              )}
                              {preset.source === 'custom' && onDeleteMilkdropPreset && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteMilkdropPreset(preset.id)}
                                  title="Remove imported preset"
                                  aria-label={`Remove ${preset.name}`}
                                  className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 transition cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right: MilkDrop Blend, Cycle, Speed & Spatial Controls */}
                  <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start">
                    <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950/55 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-slate-300">Blend Mode</span>
                        <div className="flex items-center gap-1">
                          {MILKDROP_BLEND_MODE_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, {
                                  milkdropBlendMode: opt.id as MilkdropBlendMode,
                                })
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                                (editingClip.milkdropBlendMode ?? 'opaque') === opt.id
                                  ? 'bg-fuchsia-500/25 text-fuchsia-100 border-fuchsia-400/50'
                                  : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(editingClip.milkdropAutoCycle)}
                          onChange={(e) =>
                            onUpdateClip(editingClip.id, { milkdropAutoCycle: e.target.checked })
                          }
                          className="accent-fuchsia-500 rounded cursor-pointer"
                        />
                        Auto-Cycle
                      </label>
                    </div>

                    <AnimatableSlider
                      variant="stacked"
                      label="Crossfade"
                      paramKey="milkdropBlendSeconds"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0}
                      max={6}
                      step={0.2}
                      value={editingClip.milkdropBlendSeconds ?? 2.2}
                      formatValue={(v) => `${v.toFixed(1)}s`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                    <AnimatableSlider
                      variant="stacked"
                      label="Cycle Every"
                      paramKey="milkdropCycleSeconds"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={4}
                      max={60}
                      step={1}
                      isInteger
                      value={editingClip.milkdropCycleSeconds ?? 14}
                      formatValue={(v) => `${v}s`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                    <AnimatableSlider
                      variant="stacked"
                      label="Motion Speed"
                      paramKey="milkdropSpeed"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={editingClip.milkdropSpeed ?? 1.0}
                      formatValue={(v) => `${v.toFixed(2)}x`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                    <AnimatableSlider
                      variant="stacked"
                      label="Frame Scale"
                      paramKey="milkdropScale"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.35}
                      max={1.0}
                      step={0.05}
                      value={editingClip.milkdropScale ?? 1.0}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                    <AnimatableSlider
                      variant="stacked"
                      label="Layer Depth"
                      paramKey="milkdropDistance"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0.4}
                      max={1.8}
                      step={0.05}
                      value={editingClip.milkdropDistance ?? 1.0}
                      formatValue={(v) => `${v.toFixed(2)}x`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                  </div>
                </div>

                {/* Curated External Links to Download More .milk Presets */}
                <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-semibold text-slate-200">
                      Get More MilkDrop (.milk) Presets
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Download any `.milk` file and import or drag-and-drop it here
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {MILKDROP_PRESET_DOWNLOAD_LINKS.map((link) => (
                      <a
                        key={link.id}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex flex-col gap-0.5 rounded-md bg-slate-900/75 hover:bg-slate-800/90 border border-slate-800 hover:border-fuchsia-400/45 px-2.5 py-1.5 transition"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-medium text-fuchsia-200 group-hover:text-white truncate">
                            {link.label}
                          </span>
                          <ExternalLink
                            className="w-3 h-3 text-slate-400 group-hover:text-fuchsia-300 shrink-0"
                            aria-hidden="true"
                          />
                        </div>
                        <span className="text-[10px] text-slate-400 line-clamp-2">
                          {link.description}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Fractal / Image Warp Controls */}
          {isImageWarpClip && (() => {
            const activeMode: ImageWarpMode = editingClip.imageWarpMode ?? 'kaleidoscope';
            const activeColorMode: ImageWarpColorMode = editingClip.imageWarpColorMode ?? 'hueCycle';
            const activeBlendMode: ImageWarpBlendMode = editingClip.imageWarpBlendMode ?? 'lumaKey';
            const defaultImgId =
              customFractalImages.length > 0
                ? customFractalImages[0].id
                : BUILTIN_FRACTAL_IMAGES[0].id;
            const activeImageId = editingClip.imageWarpImageId ?? defaultImgId;
            const isReliefMode = activeMode === 'relief3d' || activeMode === 'hybrid';
            const isKaleidoMode = activeMode === 'kaleidoscope' || activeMode === 'hybrid';

            return (
              <div className="w-full flex flex-col gap-3 pt-1">
                <input
                  ref={fractalImageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0 && onImportFractalImages) {
                      onImportFractalImages(e.target.files, editingClip.id);
                    }
                    e.target.value = '';
                  }}
                />

                {/* Top Row: Image Gallery & Upload */}
                <div className="bg-slate-950/60 border border-pink-500/25 rounded-lg p-2.5 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-pink-200">
                        Fractal Image Gallery
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {customFractalImages.length > 0
                          ? `${customFractalImages.length} uploaded · click to select or enable Auto-Cycle / Beat Switch`
                          : 'Upload PNG/JPG/WebP fractals (or drag & drop anywhere)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fractalImageInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-md bg-pink-500/20 hover:bg-pink-500/30 border border-pink-400/50 text-[11px] font-medium text-pink-100 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        Import Image(s)
                      </button>
                    </div>
                  </div>

                  {/* Gallery Thumbnails (Uploaded Custom Images + Built-in Procedural Fractals) */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {customFractalImages.map((img) => {
                      const selected = activeImageId === img.id;
                      return (
                        <div
                          key={img.id}
                          className={`relative group shrink-0 w-24 rounded-lg overflow-hidden border transition ${
                            selected
                              ? 'border-pink-400 ring-1 ring-pink-400/50 bg-pink-950/40'
                              : 'border-slate-700/70 hover:border-slate-500 bg-slate-900/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateClip(editingClip.id, {
                                imageWarpImageId: img.id,
                                imageWarpAutoCycle: false,
                                imageWarpBeatSwitch: false,
                              })
                            }
                            className="w-full text-left cursor-pointer block"
                            title={`Select "${img.name}" (${img.width}×${img.height})`}
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.name}
                              className="w-full h-12 object-cover bg-slate-950"
                            />
                            <div className="px-1.5 py-0.5 text-[10px] truncate text-slate-200">
                              {img.name}
                            </div>
                          </button>
                          {onDeleteFractalImage && (
                            <button
                              type="button"
                              onClick={() => onDeleteFractalImage(img.id)}
                              title={`Remove ${img.name}`}
                              aria-label={`Remove ${img.name}`}
                              className="absolute top-0.5 right-0.5 p-0.5 rounded bg-slate-950/80 text-slate-300 hover:text-rose-300 hover:bg-rose-950/90 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {BUILTIN_FRACTAL_IMAGES.map((entry) => {
                      const selected = activeImageId === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              imageWarpImageId: entry.id,
                              imageWarpAutoCycle: false,
                              imageWarpBeatSwitch: false,
                            })
                          }
                          className={`shrink-0 px-2.5 py-2 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between h-[68px] w-28 ${
                            selected
                              ? 'border-pink-400 bg-pink-500/20 text-pink-100'
                              : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="text-[9px] uppercase tracking-wider text-pink-300/80 font-semibold">
                            Procedural
                          </span>
                          <span className="text-[10px] font-medium leading-tight line-clamp-2">
                            {entry.name.replace(' (Built-in)', '')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Amiga Demo Showcase ("Reveal Original -> Cycle FX") Bar */}
                {(() => {
                  const isShowcase = Boolean(editingClip.imageWarpShowcase);
                  const activeShowcaseModes: ImageWarpMode[] =
                    editingClip.imageWarpShowcaseModes &&
                    editingClip.imageWarpShowcaseModes.length > 0
                      ? editingClip.imageWarpShowcaseModes
                      : DEFAULT_IMAGE_WARP_SHOWCASE_MODES;
                  const amigaModes = IMAGE_WARP_MODE_OPTIONS.filter((o) => o.group === 'amiga');
                  const fractalModes = IMAGE_WARP_MODE_OPTIONS.filter(
                    (o) => o.group === 'fractal' && o.id !== 'canvas',
                  );

                  const toggleShowcaseMode = (modeId: ImageWarpMode) => {
                    const exists = activeShowcaseModes.includes(modeId);
                    if (exists && activeShowcaseModes.length <= 1) return;
                    const next = exists
                      ? activeShowcaseModes.filter((m) => m !== modeId)
                      : [...activeShowcaseModes, modeId];
                    onUpdateClip(editingClip.id, { imageWarpShowcaseModes: next });
                  };

                  return (
                    <div
                      className={`rounded-lg border px-2.5 py-2 flex flex-col gap-2 transition ${
                        isShowcase
                          ? 'bg-amber-950/25 border-amber-400/45'
                          : 'bg-slate-950/55 border-slate-800/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isShowcase}
                            onChange={(e) =>
                              onUpdateClip(editingClip.id, {
                                imageWarpShowcase: e.target.checked,
                              })
                            }
                            className="accent-amber-400 rounded cursor-pointer"
                          />
                          <span>Amiga Demo Showcase (Reveal Clean Image → Cycle FX)</span>
                        </label>

                        {isShowcase && (
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, {
                                  imageWarpShowcaseModes: [...DEFAULT_IMAGE_WARP_SHOWCASE_MODES],
                                })
                              }
                              className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-900/80 hover:bg-amber-500/20 text-slate-300 hover:text-amber-100 border border-slate-700/80 transition cursor-pointer"
                            >
                              All FX
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, {
                                  imageWarpShowcaseModes: amigaModes.map((m) => m.id),
                                })
                              }
                              className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-900/80 hover:bg-amber-500/20 text-slate-300 hover:text-amber-100 border border-slate-700/80 transition cursor-pointer"
                            >
                              Amiga Classics
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(editingClip.id, {
                                  imageWarpShowcaseModes: fractalModes.map((m) => m.id),
                                })
                              }
                              className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-900/80 hover:bg-pink-500/20 text-slate-300 hover:text-pink-100 border border-slate-700/80 transition cursor-pointer"
                            >
                              Fractal FX
                            </button>
                          </div>
                        )}
                      </div>

                      {isShowcase && (
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap gap-1">
                            {IMAGE_WARP_MODE_OPTIONS.filter((o) => o.id !== 'canvas').map((opt) => {
                              const included = activeShowcaseModes.includes(opt.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => toggleShowcaseMode(opt.id)}
                                  className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                                    included
                                      ? opt.group === 'amiga'
                                        ? 'bg-amber-500/25 text-amber-100 border-amber-400/55'
                                        : 'bg-pink-500/25 text-pink-100 border-pink-400/55'
                                      : 'bg-slate-900/60 text-slate-500 border-slate-800 hover:text-slate-300'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <AnimatableSlider
                              variant="stacked"
                              label="Clean Reveal Hold"
                              paramKey="imageWarpShowcaseHold"
                              clip={editingClip}
                              onUpdateClip={onUpdateClip}
                              min={0}
                              max={10}
                              step={0.5}
                              value={editingClip.imageWarpShowcaseHold ?? 3.0}
                              formatValue={(v) => `${v.toFixed(1)}s`}
                              accentClass="text-amber-300"
                              rangeAccentClass="accent-amber-400"
                            />
                            <AnimatableSlider
                              variant="stacked"
                              label="FX Step Duration"
                              paramKey="imageWarpShowcaseStepSeconds"
                              clip={editingClip}
                              onUpdateClip={onUpdateClip}
                              min={1.5}
                              max={20}
                              step={0.5}
                              value={editingClip.imageWarpShowcaseStepSeconds ?? 5.0}
                              formatValue={(v) => `${v.toFixed(1)}s`}
                              accentClass="text-amber-300"
                              rangeAccentClass="accent-amber-400"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Manipulation Mode, Color Remapping & Blend Mode Selectors */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                  <div className="bg-slate-950/55 border border-slate-800/80 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {editingClip.imageWarpShowcase
                        ? 'Single Mode (Showcase Active)'
                        : 'Warp Mode (Amiga + Fractal)'}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {IMAGE_WARP_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              imageWarpMode: opt.id,
                              imageWarpShowcase: false,
                            })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                            !editingClip.imageWarpShowcase && activeMode === opt.id
                              ? opt.group === 'amiga'
                                ? 'bg-amber-500/25 text-amber-100 border-amber-400/55'
                                : 'bg-pink-500/25 text-pink-100 border-pink-400/50'
                              : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-950/55 border border-slate-800/80 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Color Cycle & Palette
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {IMAGE_WARP_COLOR_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, { imageWarpColorMode: opt.id })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                            activeColorMode === opt.id
                              ? 'bg-cyan-500/25 text-cyan-100 border-cyan-400/50'
                              : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-950/55 border border-slate-800/80 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Layering & Gallery Morph
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {IMAGE_WARP_BLEND_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, { imageWarpBlendMode: opt.id })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                            activeBlendMode === opt.id
                              ? 'bg-fuchsia-500/25 text-fuchsia-100 border-fuchsia-400/50'
                              : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(editingClip.imageWarpAutoCycle)}
                          onChange={(e) =>
                            onUpdateClip(editingClip.id, { imageWarpAutoCycle: e.target.checked })
                          }
                          className="accent-pink-500 rounded cursor-pointer"
                        />
                        Auto-Cycle
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(editingClip.imageWarpBeatSwitch)}
                          onChange={(e) =>
                            onUpdateClip(editingClip.id, { imageWarpBeatSwitch: e.target.checked })
                          }
                          className="accent-pink-500 rounded cursor-pointer"
                        />
                        Beat Morph
                      </label>
                    </div>
                  </div>
                </div>

                {/* Parameter Sliders Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {activeColorMode !== 'original' && (
                    <AnimatableSlider
                      variant="stacked"
                      label="Color Cycle Speed"
                      paramKey="imageWarpColorCycleSpeed"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0}
                      max={3}
                      step={0.05}
                      value={editingClip.imageWarpColorCycleSpeed ?? 0.55}
                      formatValue={(v) => `${v.toFixed(2)}x`}
                      accentClass="text-cyan-300"
                      rangeAccentClass="accent-cyan-500"
                    />
                  )}

                  {isKaleidoMode && (
                    <AnimatableSlider
                      variant="stacked"
                      label="Kaleido Slices"
                      paramKey="imageWarpKaleidoSegments"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={2}
                      max={16}
                      step={1}
                      isInteger
                      value={editingClip.imageWarpKaleidoSegments ?? 6}
                      formatValue={(v) => `${v}`}
                      accentClass="text-pink-300"
                      rangeAccentClass="accent-pink-500"
                    />
                  )}

                  <AnimatableSlider
                    variant="stacked"
                    label="Warp / Swirl"
                    paramKey="imageWarpWarpAmount"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={2}
                    step={0.05}
                    value={editingClip.imageWarpWarpAmount ?? 0.55}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-pink-300"
                    rangeAccentClass="accent-pink-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Zoom / Tunnel"
                    paramKey="imageWarpZoomSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={-2}
                    max={2}
                    step={0.05}
                    value={editingClip.imageWarpZoomSpeed ?? 0.45}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                    accentClass="text-pink-300"
                    rangeAccentClass="accent-pink-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Spin Speed"
                    paramKey="imageWarpSpinSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={-2}
                    max={2}
                    step={0.05}
                    value={editingClip.imageWarpSpinSpeed ?? 0.25}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                    accentClass="text-pink-300"
                    rangeAccentClass="accent-pink-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Beat Ripple"
                    paramKey="imageWarpBeatRipple"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={2}
                    step={0.05}
                    value={editingClip.imageWarpBeatRipple ?? 0.85}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-pink-300"
                    rangeAccentClass="accent-pink-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="RGB Split"
                    paramKey="imageWarpRgbSplit"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={2}
                    step={0.05}
                    value={editingClip.imageWarpRgbSplit ?? 0.45}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-pink-300"
                    rangeAccentClass="accent-pink-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="3D Relief Depth"
                    paramKey="imageWarpReliefHeight"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={editingClip.imageWarpReliefHeight ?? (isReliefMode ? 0.95 : 0)}
                    formatValue={(v) => `${v.toFixed(2)}`}
                    accentClass="text-violet-300"
                    rangeAccentClass="accent-violet-500"
                  />

                  {isReliefMode && (
                    <AnimatableSlider
                      variant="stacked"
                      label="3D Tilt / Orbit"
                      paramKey="imageWarpReliefTilt"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={-1}
                      max={1}
                      step={0.05}
                      value={editingClip.imageWarpReliefTilt ?? 0.35}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      accentClass="text-violet-300"
                      rangeAccentClass="accent-violet-500"
                    />
                  )}

                  <AnimatableSlider
                    variant="stacked"
                    label="Contour / Wire"
                    paramKey="imageWarpWireframe"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={1}
                    step={0.05}
                    value={editingClip.imageWarpWireframe ?? 0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-violet-300"
                    rangeAccentClass="accent-violet-500"
                  />

                  {activeBlendMode === 'lumaKey' && (
                    <AnimatableSlider
                      variant="stacked"
                      label="Black Cutoff"
                      paramKey="imageWarpLumaKey"
                      clip={editingClip}
                      onUpdateClip={onUpdateClip}
                      min={0}
                      max={0.8}
                      step={0.02}
                      value={editingClip.imageWarpLumaKey ?? 0.14}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      accentClass="text-fuchsia-300"
                      rangeAccentClass="accent-fuchsia-500"
                    />
                  )}

                  <AnimatableSlider
                    variant="stacked"
                    label="Frame Scale"
                    paramKey="imageWarpScale"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.3}
                    max={1.4}
                    step={0.05}
                    value={editingClip.imageWarpScale ?? 1.0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Layer Depth"
                    paramKey="imageWarpDistance"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={editingClip.imageWarpDistance ?? 1.0}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  {(editingClip.imageWarpAutoCycle || editingClip.imageWarpBeatSwitch) && (
                    <>
                      <AnimatableSlider
                        variant="stacked"
                        label="Morph Blend"
                        paramKey="imageWarpBlendSeconds"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.2}
                        max={6}
                        step={0.2}
                        value={editingClip.imageWarpBlendSeconds ?? 1.8}
                        formatValue={(v) => `${v.toFixed(1)}s`}
                        accentClass="text-pink-300"
                        rangeAccentClass="accent-pink-500"
                      />
                      {editingClip.imageWarpAutoCycle && (
                        <AnimatableSlider
                          variant="stacked"
                          label="Cycle Every"
                          paramKey="imageWarpCycleSeconds"
                          clip={editingClip}
                          onUpdateClip={onUpdateClip}
                          min={3}
                          max={60}
                          step={1}
                          isInteger
                          value={editingClip.imageWarpCycleSeconds ?? 12}
                          formatValue={(v) => `${v}s`}
                          accentClass="text-pink-300"
                          rangeAccentClass="accent-pink-500"
                        />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {editingClip.effectKey === 'neonArt' && (() => {
            const activeStyle = editingClip.neonArtStyle ?? 'fluidSilk';
            const activePalette = editingClip.neonArtPalette ?? 'dolbyPrism';
            const activeBlend = editingClip.neonArtBlendMode ?? 'screen';
            const autoCycle = Boolean(editingClip.neonArtAutoCycle);

            return (
              <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-fuchsia-300 uppercase tracking-wider">
                    Neon Art HDR Showcase
                  </span>
                  <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoCycle}
                      onChange={(e) =>
                        onUpdateClip(editingClip.id, { neonArtAutoCycle: e.target.checked })
                      }
                      className="rounded border-slate-600 bg-slate-900 accent-fuchsia-500"
                    />
                    <span>Auto-Cycle Showcase</span>
                  </label>
                </div>

                {/* 8 Neon Art HDR Scenes */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400">Neon Art Scene</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                    {NEON_ART_STYLE_OPTIONS.map((opt) => {
                      const isActive = activeStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, {
                              neonArtStyle: opt.id,
                              neonArtAutoCycle: false,
                            })
                          }
                          className={`px-2 py-1 rounded text-[10px] font-medium transition cursor-pointer truncate ${
                            isActive
                              ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/60'
                              : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* HDR Wide-Gamut Palette */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400">HDR Color Palette</span>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                    {NEON_ART_PALETTE_OPTIONS.map((opt) => {
                      const isActive = activePalette === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, { neonArtPalette: opt.id })
                          }
                          className={`px-1.5 py-1 rounded text-[10px] font-medium transition cursor-pointer truncate ${
                            isActive
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/60'
                              : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom colors when Theme Match is selected */}
                {activePalette === 'theme' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-lg px-2 py-1">
                      <span className="text-[10px] text-slate-300">Primary Neon</span>
                      <input
                        type="color"
                        value={editingClip.neonArtPrimaryColor ?? '#00f0ff'}
                        onChange={(e) =>
                          onUpdateClip(editingClip.id, { neonArtPrimaryColor: e.target.value })
                        }
                        className="w-6 h-4 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-lg px-2 py-1">
                      <span className="text-[10px] text-slate-300">Accent Neon</span>
                      <input
                        type="color"
                        value={editingClip.neonArtAccentColor ?? '#ff007f'}
                        onChange={(e) =>
                          onUpdateClip(editingClip.id, { neonArtAccentColor: e.target.value })
                        }
                        className="w-6 h-4 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {/* Blend Mode */}
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400">Layer Blend</span>
                  <div className="grid grid-cols-3 gap-1">
                    {NEON_ART_BLEND_MODE_OPTIONS.map((opt) => {
                      const isActive = activeBlend === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(editingClip.id, { neonArtBlendMode: opt.id })
                          }
                          className={`px-2 py-1 rounded text-[10px] font-medium transition cursor-pointer ${
                            isActive
                              ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/60'
                              : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Animatable Sliders */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <AnimatableSlider
                    variant="stacked"
                    label="Flow Speed"
                    paramKey="neonArtSpeed"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.15}
                    max={2.5}
                    step={0.05}
                    value={editingClip.neonArtSpeed ?? 1.0}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Complexity"
                    paramKey="neonArtComplexity"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={2.0}
                    step={0.05}
                    value={editingClip.neonArtComplexity ?? 1.0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="HDR Glow"
                    paramKey="neonArtHdrGlow"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={editingClip.neonArtHdrGlow ?? 1.15}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-cyan-300"
                    rangeAccentClass="accent-cyan-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Color Shift"
                    paramKey="neonArtColorShift"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0}
                    max={2.0}
                    step={0.05}
                    value={editingClip.neonArtColorShift ?? 0.65}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    accentClass="text-cyan-300"
                    rangeAccentClass="accent-cyan-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="OLED Contrast"
                    paramKey="neonArtContrast"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={editingClip.neonArtContrast ?? 1.15}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Frame Scale"
                    paramKey="neonArtScale"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.3}
                    max={1.4}
                    step={0.05}
                    value={editingClip.neonArtScale ?? 1.0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  <AnimatableSlider
                    variant="stacked"
                    label="Layer Depth"
                    paramKey="neonArtDistance"
                    clip={editingClip}
                    onUpdateClip={onUpdateClip}
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={editingClip.neonArtDistance ?? 1.0}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    accentClass="text-fuchsia-300"
                    rangeAccentClass="accent-fuchsia-500"
                  />

                  {autoCycle && (
                    <>
                      <AnimatableSlider
                        variant="stacked"
                        label="Cycle Every"
                        paramKey="neonArtCycleSeconds"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={3}
                        max={45}
                        step={1}
                        isInteger
                        value={editingClip.neonArtCycleSeconds ?? 12}
                        formatValue={(v) => `${v}s`}
                        accentClass="text-cyan-300"
                        rangeAccentClass="accent-cyan-500"
                      />
                      <AnimatableSlider
                        variant="stacked"
                        label="Crossfade"
                        paramKey="neonArtBlendSeconds"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.4}
                        max={5.0}
                        step={0.2}
                        value={editingClip.neonArtBlendSeconds ?? 2.0}
                        formatValue={(v) => `${v.toFixed(1)}s`}
                        accentClass="text-cyan-300"
                        rangeAccentClass="accent-cyan-500"
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          </>
          )}
          </div>
          )}

          {/* Per-Clip Post-FX Attachments (NLE-style clip effects) */}
          {effectiveTab === 'postfx' && !isPostFxEffectKey(editingClip.effectKey) && (() => {
            const clipPostFx: ClipPostFxSettings = editingClip.postFx ?? {};
            const activeKeys = getEnabledClipPostFxKeys(clipPostFx);

            const updateClipPostFx = (nextPostFx: ClipPostFxSettings) => {
              const hasAny = Boolean(
                nextPostFx.bloomGlow?.enabled ||
                  nextPostFx.warpAberration?.enabled ||
                  nextPostFx.crtGlitch?.enabled,
              );
              onUpdateClip(editingClip.id, {
                postFx: hasAny ? nextPostFx : undefined,
              });
            };

            const toggleClipPostFx = (fxKey: PostFxEffectKey) => {
              if (fxKey === 'bloomGlow') {
                const currentlyEnabled = Boolean(clipPostFx.bloomGlow?.enabled);
                updateClipPostFx({
                  ...clipPostFx,
                  bloomGlow: currentlyEnabled
                    ? undefined
                    : {
                        enabled: true,
                        intensity: 1.0,
                        reactivity: 1.0,
                        bloomThreshold: 0.65,
                        bloomRadius: 0.42,
                        bloomDropBoost: 1.0,
                      },
                });
              } else if (fxKey === 'warpAberration') {
                const currentlyEnabled = Boolean(clipPostFx.warpAberration?.enabled);
                updateClipPostFx({
                  ...clipPostFx,
                  warpAberration: currentlyEnabled
                    ? undefined
                    : {
                        enabled: true,
                        intensity: 1.0,
                        reactivity: 1.0,
                        aberrationAmount: 1.2,
                        aberrationVignette: 0.4,
                        aberrationEdgeBlur: 0.0,
                        aberrationDrive: 'bass',
                      },
                });
              } else {
                const currentlyEnabled = Boolean(clipPostFx.crtGlitch?.enabled);
                updateClipPostFx({
                  ...clipPostFx,
                  crtGlitch: currentlyEnabled
                    ? undefined
                    : {
                        enabled: true,
                        intensity: 1.0,
                        reactivity: 1.0,
                        crtScanlines: 1.0,
                        crtGlitchAmount: 1.0,
                        crtCurvature: 0.35,
                        crtRgbShift: 1.0,
                      },
                });
              }
            };

            return (
              <div className="w-full space-y-3 pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium text-slate-200">
                      Clip Post-FX
                    </span>
                    <span className="text-[11px] text-slate-500">
                      · Applies only to this clip
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {POST_FX_EFFECT_KEYS.map((fxKey) => {
                      const fxMeta = EFFECT_TRACK_META[fxKey];
                      const isOn = activeKeys.includes(fxKey);
                      return (
                        <button
                          key={fxKey}
                          type="button"
                          aria-pressed={isOn}
                          onClick={() => toggleClipPostFx(fxKey)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                            isOn
                              ? 'bg-amber-500/20 border-amber-400/55 text-amber-100'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${fxMeta.dotClass}`} />
                          <span>{isOn ? fxMeta.shortLabel : `+ ${fxMeta.shortLabel}`}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeKeys.length === 0 && (
                  <p className="py-4 text-xs text-slate-400">
                    No clip Post-FX enabled yet. Toggle an effect above or drag any Post-FX clip directly onto this clip on the timeline.
                  </p>
                )}

                {clipPostFx.bloomGlow?.enabled && (
                  <div className="rounded-xl bg-slate-950/65 border border-amber-500/35 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                        Bloom Glow (Clip Only)
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleClipPostFx('bloomGlow')}
                        aria-label="Remove Bloom Glow from clip"
                        className="p-0.5 rounded text-slate-400 hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <AnimatableSlider
                        label="Strength"
                        ariaLabel="Clip Bloom strength"
                        paramKey="postFx.bloomGlow.intensity"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.1}
                        max={2.5}
                        step={0.05}
                        value={clipPostFx.bloomGlow.intensity ?? 1.0}
                        defaultValue={1.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, intensity: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, intensity: undefined },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-amber-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Threshold"
                        ariaLabel="Clip Bloom threshold"
                        paramKey="postFx.bloomGlow.bloomThreshold"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={1.0}
                        step={0.02}
                        value={clipPostFx.bloomGlow.bloomThreshold ?? 0.65}
                        defaultValue={0.65}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, bloomThreshold: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, bloomThreshold: undefined },
                          })
                        }
                        formatValue={(v) => v.toFixed(2)}
                        accentClass="text-amber-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Radius"
                        ariaLabel="Clip Bloom radius"
                        paramKey="postFx.bloomGlow.bloomRadius"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.05}
                        max={1.0}
                        step={0.02}
                        value={clipPostFx.bloomGlow.bloomRadius ?? 0.42}
                        defaultValue={0.42}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, bloomRadius: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, bloomRadius: undefined },
                          })
                        }
                        formatValue={(v) => v.toFixed(2)}
                        accentClass="text-amber-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="React"
                        ariaLabel="Clip Bloom reactivity"
                        paramKey="postFx.bloomGlow.reactivity"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={2.0}
                        step={0.05}
                        value={clipPostFx.bloomGlow.reactivity ?? 1.0}
                        defaultValue={1.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, reactivity: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            bloomGlow: { ...clipPostFx.bloomGlow!, reactivity: undefined },
                          })
                        }
                        formatValue={(v) => `${v.toFixed(1)}x`}
                        accentClass="text-amber-200"
                        sliderWidthClass="w-16"
                        valueWidthClass="w-7"
                      />
                    </div>
                  </div>
                )}

                {clipPostFx.warpAberration?.enabled && (
                  <div className="rounded-xl bg-slate-950/65 border border-teal-500/35 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-200">
                        <span className="w-2 h-2 rounded-full bg-teal-400" />
                        Warp Aberration (Clip Only)
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleClipPostFx('warpAberration')}
                        aria-label="Remove Warp Aberration from clip"
                        className="p-0.5 rounded text-slate-400 hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <AnimatableSlider
                        label="Amount"
                        ariaLabel="Clip Warp Aberration amount"
                        paramKey="postFx.warpAberration.aberrationAmount"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.2}
                        max={3.0}
                        step={0.05}
                        value={clipPostFx.warpAberration.aberrationAmount ?? 1.2}
                        defaultValue={1.2}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationAmount: nextVal,
                            },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationAmount: undefined,
                            },
                          })
                        }
                        formatValue={(v) => `${v.toFixed(1)}x`}
                        accentClass="text-teal-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Edge Blur"
                        ariaLabel="Clip Warp Aberration edge blur"
                        paramKey="postFx.warpAberration.aberrationEdgeBlur"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={1.0}
                        step={0.05}
                        value={clipPostFx.warpAberration.aberrationEdgeBlur ?? 0.0}
                        defaultValue={0.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationEdgeBlur: nextVal,
                            },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationEdgeBlur: undefined,
                            },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-teal-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Vignette"
                        ariaLabel="Clip Warp Aberration vignette"
                        paramKey="postFx.warpAberration.aberrationVignette"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={1.5}
                        step={0.05}
                        value={clipPostFx.warpAberration.aberrationVignette ?? 0.4}
                        defaultValue={0.4}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationVignette: nextVal,
                            },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            warpAberration: {
                              ...clipPostFx.warpAberration!,
                              aberrationVignette: undefined,
                            },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-teal-200"
                        sliderWidthClass="w-16"
                        valueWidthClass="w-8"
                      />
                      <div className="flex items-center gap-1 bg-slate-900/80 p-0.5 rounded-lg border border-slate-700/60">
                        <span className="text-[10px] text-slate-400 pl-1.5 pr-0.5">Drive</span>
                        {ABERRATION_DRIVE_OPTIONS.map((opt) => {
                          const active = (clipPostFx.warpAberration?.aberrationDrive ?? 'bass') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateClipPostFx({
                                  ...clipPostFx,
                                  warpAberration: {
                                    ...clipPostFx.warpAberration!,
                                    aberrationDrive: opt.id as AberrationDriveMode,
                                  },
                                })
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-teal-500/25 text-teal-200 border border-teal-400/40'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {clipPostFx.crtGlitch?.enabled && (
                  <div className="rounded-xl bg-slate-950/65 border border-rose-500/35 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-200">
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                        CRT Glitch (Clip Only)
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleClipPostFx('crtGlitch')}
                        aria-label="Remove CRT Glitch from clip"
                        className="p-0.5 rounded text-slate-400 hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <AnimatableSlider
                        label="Glitch"
                        ariaLabel="Clip CRT glitch amount"
                        paramKey="postFx.crtGlitch.crtGlitchAmount"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={2.5}
                        step={0.05}
                        value={clipPostFx.crtGlitch.crtGlitchAmount ?? 1.0}
                        defaultValue={1.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtGlitchAmount: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtGlitchAmount: undefined },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-rose-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Scanlines"
                        ariaLabel="Clip CRT scanlines"
                        paramKey="postFx.crtGlitch.crtScanlines"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={2.0}
                        step={0.05}
                        value={clipPostFx.crtGlitch.crtScanlines ?? 1.0}
                        defaultValue={1.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtScanlines: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtScanlines: undefined },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-rose-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="RGB Split"
                        ariaLabel="Clip CRT RGB split"
                        paramKey="postFx.crtGlitch.crtRgbShift"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={2.5}
                        step={0.05}
                        value={clipPostFx.crtGlitch.crtRgbShift ?? 1.0}
                        defaultValue={1.0}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtRgbShift: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtRgbShift: undefined },
                          })
                        }
                        formatValue={(v) => `${v.toFixed(1)}x`}
                        accentClass="text-rose-200"
                        sliderWidthClass="w-20"
                        valueWidthClass="w-8"
                      />
                      <AnimatableSlider
                        label="Curve"
                        ariaLabel="Clip CRT curvature"
                        paramKey="postFx.crtGlitch.crtCurvature"
                        clip={editingClip}
                        onUpdateClip={onUpdateClip}
                        min={0.0}
                        max={1.0}
                        step={0.05}
                        value={clipPostFx.crtGlitch.crtCurvature ?? 0.35}
                        defaultValue={0.35}
                        onValueChange={(nextVal) =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtCurvature: nextVal },
                          })
                        }
                        onReset={() =>
                          updateClipPostFx({
                            ...clipPostFx,
                            crtGlitch: { ...clipPostFx.crtGlitch!, crtCurvature: undefined },
                          })
                        }
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        accentClass="text-rose-200"
                        sliderWidthClass="w-16"
                        valueWidthClass="w-8"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          </div>
          </ClipKeyframeContext.Provider>
        </div>
      </section>
    );
}
