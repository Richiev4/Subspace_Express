import {
  Camera,
  ChevronDown,
  ChevronUp,
  Disc3,
  Music,
  Pause,
  Play,
  RotateCw,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  createRobotDjScene,
  ROBOT_FINISH_SPECS,
  type DjActionMode,
  type RobotCameraPreset,
  type RobotDjSceneController,
  type RobotFinishId,
} from '../graphics/robotDjScene';
import type { GpuProfile } from '../types/visualizer';

interface VirtualDjOverlayProps {
  isOpen: boolean;
  audioEngine: AudioEngine;
  gpuProfile: GpuProfile;
  trackTitle: string;
  isAudioPlaying: boolean;
  hasAudioLoaded: boolean;
  onTogglePlayAudio: () => void;
  onPlayDemoTrack: () => void;
  onClose: () => void;
}

const ACTION_OPTIONS: { id: DjActionMode; label: string }[] = [
  { id: 'auto', label: 'Auto Mix' },
  { id: 'scratchLeft', label: 'Scratch A' },
  { id: 'scratchRight', label: 'Scratch B' },
  { id: 'eqTwist', label: 'Twist EQ' },
  { id: 'headphoneCue', label: 'Cue Ear' },
  { id: 'hype', label: 'Hype' },
];

const CAMERA_OPTIONS: { id: RobotCameraPreset; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'decks', label: 'Decks' },
  { id: 'behind', label: 'Behind' },
  { id: 'side', label: 'Side' },
];

const FINISH_OPTIONS: RobotFinishId[] = ['chrome', 'gold', 'pearl'];

export function VirtualDjOverlay({
  isOpen,
  audioEngine,
  gpuProfile,
  trackTitle,
  isAudioPlaying,
  hasAudioLoaded,
  onTogglePlayAudio,
  onPlayDemoTrack,
  onClose,
}: VirtualDjOverlayProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<RobotDjSceneController | null>(null);

  const [actionMode, setActionMode] = useState<DjActionMode>('auto');
  const [cameraPreset, setCameraPreset] = useState<RobotCameraPreset>('front');
  const [finish, setFinish] = useState<RobotFinishId>('chrome');
  const [autoOrbit, setAutoOrbit] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [routineLabel, setRoutineLabel] = useState<string>('Auto Mix · Scratching Deck A');
  const [contextLost, setContextLost] = useState<boolean>(false);

  // Mount Three.js Robot DJ Stage cleanly once when opened
  useEffect(() => {
    if (!isOpen) return;
    const mountEl = mountRef.current;
    if (!mountEl) return;

    setContextLost(false);
    const controller = createRobotDjScene(mountEl, audioEngine, gpuProfile.isSoftware);
    controllerRef.current = controller;

    controller.setActionMode(actionMode);
    controller.setFinish(finish);
    controller.setAutoOrbit(autoOrbit);

    const canvas = mountEl.querySelector('canvas');
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    canvas?.addEventListener('webglcontextlost', handleContextLost);
    canvas?.addEventListener('webglcontextrestored', handleContextRestored);

    const handleResize = () => {
      if (!mountEl) return;
      controller.resize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    const labelTimer = window.setInterval(() => {
      setRoutineLabel(controller.getCurrentRoutineLabel());
    }, 350);

    return () => {
      window.clearInterval(labelTimer);
      window.removeEventListener('resize', handleResize);
      canvas?.removeEventListener('webglcontextlost', handleContextLost);
      canvas?.removeEventListener('webglcontextrestored', handleContextRestored);
      controller.dispose();
      controllerRef.current = null;
    };
    // Intentionally mount/dispose strictly on open state or engine change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, audioEngine, gpuProfile.isSoftware]);

  useEffect(() => {
    controllerRef.current?.setActionMode(actionMode);
  }, [actionMode]);

  useEffect(() => {
    controllerRef.current?.setFinish(finish);
  }, [finish]);

  useEffect(() => {
    controllerRef.current?.setAutoOrbit(autoOrbit);
  }, [autoOrbit]);

  // Keyboard shortcuts (Escape closes, H toggles bottom dock)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectCamera = (preset: RobotCameraPreset) => {
    setCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const handleAudioAction = () => {
    if (hasAudioLoaded) {
      onTogglePlayAudio();
    } else {
      onPlayDemoTrack();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="3D Robot DJ Stage"
      className="fixed inset-0 z-30 bg-[#050812] overflow-hidden select-none"
    >
      {/* Dedicated Isolated WebGL Canvas Mount (100% Unobstructed Center) */}
      <div
        ref={mountRef}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050812]/95 text-slate-200 text-sm">
          WebGL context paused — restoring 3D Robot DJ stage…
        </div>
      )}

      {/* Minimal Top Bar */}
      <header className="pointer-events-none fixed top-0 inset-x-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-6 py-4">
        <div className="pointer-events-auto flex flex-col gap-0.5 rounded-xl bg-[#090d18]/88 border border-slate-800/90 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold tracking-wider text-white whitespace-nowrap">
              Robot <span className="text-cyan-300">DJ Stage</span>
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 whitespace-nowrap">
            Drag to orbit 360° · Scroll to zoom · {routineLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close 3D Robot DJ Stage"
          className="pointer-events-auto min-h-10 min-w-10 px-3 rounded-xl bg-[#090d18]/88 border border-slate-800/90 hover:border-slate-600 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <X className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Exit Stage</span>
        </button>
      </header>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="pointer-events-none fixed bottom-4 inset-x-0 z-20 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          title="Collapse or expand DJ controls (Shortcut: H)"
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-lg bg-[#090d18]/90 border border-slate-800/90 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[960px] rounded-2xl bg-[#090d18]/92 border border-slate-800/95 px-4 py-3 shadow-2xl flex flex-col gap-2.5">
            {/* Row 1: Audio Transport & DJ Choreography Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Audio Controls */}
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleAudioAction}
                  className="min-h-9 px-3.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 hover:bg-cyan-500/30 text-xs font-semibold text-cyan-100 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isAudioPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause Track</span>
                    </>
                  ) : hasAudioLoaded ? (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Track</span>
                    </>
                  ) : (
                    <>
                      <Music className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Demo Groove</span>
                    </>
                  )}
                </button>
                <span
                  className="hidden md:inline text-xs text-slate-400 truncate max-w-[180px]"
                  title={trackTitle}
                >
                  {hasAudioLoaded ? trackTitle : 'No track loaded'}
                </span>
              </div>

              {/* DJ Moves Segmented Bar */}
              <div
                role="group"
                aria-label="Robot DJ moves"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-950/90 border border-slate-800/90 p-1"
              >
                {ACTION_OPTIONS.map((opt) => {
                  const active = actionMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActionMode(opt.id)}
                      className={`min-h-8 px-2.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-slate-800 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Camera Angles, Auto-Orbit & Robot Finish */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
              {/* Camera Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1 mr-1">
                  <Camera className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>View</span>
                </span>
                {CAMERA_OPTIONS.map((cam) => {
                  const active = cameraPreset === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => handleSelectCamera(cam.id)}
                      className={`min-h-8 px-2.5 rounded-md border text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:text-white hover:border-slate-700'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={autoOrbit}
                  onClick={() => setAutoOrbit((prev) => !prev)}
                  className={`min-h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    autoOrbit
                      ? 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:text-white hover:border-slate-700'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Auto Orbit</span>
                </button>
              </div>

              {/* Robot Metallic Finish Selector */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-400">Chassis</span>
                <div className="flex items-center gap-1.5">
                  {FINISH_OPTIONS.map((id) => {
                    const spec = ROBOT_FINISH_SPECS[id];
                    const active = finish === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFinish(id)}
                        className={`min-h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-slate-500 bg-slate-800 text-white'
                            : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: spec.swatch }}
                          aria-hidden="true"
                        />
                        <span>{spec.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
