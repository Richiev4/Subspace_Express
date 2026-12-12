import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Gamepad2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Monitor,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  createMazeDemoWorld,
  DEMO_CELL_SIZE,
  type MazeDemoInputState,
  type MazeDemoMapSnapshot,
  type MazeDemoRoomInfo,
  type MazeDemoWorld,
} from '../graphics/mazeDemoWorld';
import {
  BOING_STYLE_OPTIONS,
  CITY_STYLE_OPTIONS,
  COPPER_STYLE_OPTIONS,
  DOOM_MAZE_STYLE_OPTIONS,
  FRACTAL_STYLE_OPTIONS,
  GLENZ_SHAPE_OPTIONS,
  IMAGE_WARP_MODE_OPTIONS,
  LASER_LAYOUT_OPTIONS,
  NEON_ART_STYLE_OPTIONS,
  PARTICLE_SWARM_STYLE_OPTIONS,
  PLASMA_STYLE_OPTIONS,
  SCROLLER_STYLE_OPTIONS,
  SHOCKWAVE_SHAPE_OPTIONS,
  SPECTRUM_STYLE_OPTIONS,
  TESLA_LAYOUT_OPTIONS,
  THEME_PALETTES,
  TUNNEL_TEXTURE_STYLE_OPTIONS,
  VECTOR_BOBS_PATTERN_OPTIONS,
  VU_STYLE_OPTIONS,
  WAVEFORM_STYLE_OPTIONS,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type EffectLayerKey,
  type GpuProfile,
  type ThemeId,
  type TimelineEffectClip,
  type VectorModelDefinition,
  type VisualEffectsConfig,
} from '../types/visualizer';
import { ClipMiniPreview } from './ClipMiniPreview';

interface MazeDemoModalProps {
  isOpen: boolean;
  onClose: () => void;
  audioEngine: AudioEngine;
  trackTitle: string;
  isAudioPlaying: boolean;
  hasAudioLoaded: boolean;
  onTogglePlayAudio: () => void;
  onPlayDemoTrack: () => void;
  defaultTheme: ThemeId;
  defaultEffects: VisualEffectsConfig;
  gpuProfile: GpuProfile;
  customVectorModels: VectorModelDefinition[];
  customMilkdropPresets: CustomMilkdropPreset[];
  customFractalImages: CustomFractalImage[];
  onAddEffectClip: (effectKey: EffectLayerKey) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

interface VariantControlSpec {
  label: string;
  clipField: keyof TimelineEffectClip;
  options: { id: string; label: string }[];
}

const PLANE_STYLE_OPTIONS = [
  { id: 'grid', label: 'Grid' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'horizon', label: 'Horizon' },
  { id: 'dots', label: 'Dots' },
  { id: 'solid', label: 'Solid' },
];

function getVariantControl(effectKey: EffectLayerKey): VariantControlSpec | null {
  switch (effectKey) {
    case 'tunnel':
      return { label: 'Wall Texture', clipField: 'tunnelTextureStyle', options: TUNNEL_TEXTURE_STYLE_OPTIONS };
    case 'plane3d':
      return { label: 'Plane Style', clipField: 'planeStyle', options: PLANE_STYLE_OPTIONS };
    case 'cityFlythrough':
      return { label: 'City Style', clipField: 'cityStyle', options: CITY_STYLE_OPTIONS };
    case 'doomMaze':
      return { label: 'Maze Theme', clipField: 'doomMazeStyle', options: DOOM_MAZE_STYLE_OPTIONS };
    case 'boingBall':
      return { label: 'Ball Style', clipField: 'boingStyle', options: BOING_STYLE_OPTIONS };
    case 'copperBars':
      return { label: 'Bar Style', clipField: 'copperStyle', options: COPPER_STYLE_OPTIONS };
    case 'vectorBobs':
      return { label: 'Pattern', clipField: 'bobsPattern', options: VECTOR_BOBS_PATTERN_OPTIONS };
    case 'plasmaField':
      return { label: 'Plasma Mode', clipField: 'plasmaStyle', options: PLASMA_STYLE_OPTIONS };
    case 'glenzVectors':
      return { label: 'Polyhedron', clipField: 'glenzShape', options: GLENZ_SHAPE_OPTIONS };
    case 'laserBeams':
      return { label: 'Layout', clipField: 'laserLayout', options: LASER_LAYOUT_OPTIONS };
    case 'fractalCore':
      return { label: 'Fractal', clipField: 'fractalStyle', options: FRACTAL_STYLE_OPTIONS };
    case 'particleSwarm':
      return { label: 'Flow Style', clipField: 'swarmStyle', options: PARTICLE_SWARM_STYLE_OPTIONS };
    case 'teslaArcs':
      return { label: 'Arc Layout', clipField: 'teslaLayout', options: TESLA_LAYOUT_OPTIONS };
    case 'neonArt':
      return { label: 'Art Style', clipField: 'neonArtStyle', options: NEON_ART_STYLE_OPTIONS.slice(0, 6) };
    case 'imageWarp':
      return { label: 'Warp Mode', clipField: 'imageWarpMode', options: IMAGE_WARP_MODE_OPTIONS.slice(0, 6) };
    case 'bassShockwaves':
      return { label: 'Shape', clipField: 'shockwaveShape', options: SHOCKWAVE_SHAPE_OPTIONS };
    case 'spectrumAnalyzer':
      return { label: 'Display', clipField: 'spectrumStyle', options: SPECTRUM_STYLE_OPTIONS };
    case 'vuMeters':
      return { label: 'Meter Style', clipField: 'vuStyle', options: VU_STYLE_OPTIONS };
    case 'waveformAnalyzer':
      return { label: 'Scope Style', clipField: 'waveformStyle', options: WAVEFORM_STYLE_OPTIONS };
    case 'amigaScroller':
      return { label: 'Color Style', clipField: 'scrollerStyle', options: SCROLLER_STYLE_OPTIONS };
    default:
      return null;
  }
}

function drawMinimap(
  canvas: HTMLCanvasElement,
  snapshot: MazeDemoMapSnapshot,
  playerX: number,
  playerZ: number,
  playerYaw: number,
  visitedSet: Set<string>,
  currentRoomId: string | null,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(4, 8, 18, 0.94)';
  ctx.fillRect(0, 0, W, H);

  const pad = 10;
  const spanX = Math.max(1, snapshot.maxGx - snapshot.minGx + 1);
  const spanZ = Math.max(1, snapshot.maxGz - snapshot.minGz + 1);
  const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
  const offsetX = (W - spanX * scale) * 0.5;
  const offsetZ = (H - spanZ * scale) * 0.5;

  const toCanvasX = (gx: number) => offsetX + (gx - snapshot.minGx) * scale;
  const toCanvasZ = (gz: number) => offsetZ + (gz - snapshot.minGz) * scale;

  // Draw walkable cells (color-coded for outdoor courtyards, stairs, skybridges, and visited rooms)
  for (const cell of snapshot.cells) {
    const cx = toCanvasX(cell.gx);
    const cz = toCanvasZ(cell.gz);
    const cellPx = Math.max(2, scale - 0.5);
    if (cell.kind === 'stair') {
      ctx.fillStyle = cell.stair?.outdoor ? 'rgba(251, 191, 36, 0.85)' : 'rgba(245, 158, 11, 0.72)';
    } else if (cell.kind === 'corridor') {
      if (cell.tunnelType === 'skybridge') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.58)';
      } else if (cell.tunnelType === 'gothic') {
        ctx.fillStyle = 'rgba(192, 132, 252, 0.5)';
      } else if (cell.tunnelType === 'octagonal') {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.48)';
      } else {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
      }
    } else if (cell.roomId && cell.roomId === currentRoomId) {
      ctx.fillStyle = cell.kind === 'outdoor' ? 'rgba(56, 232, 255, 0.62)' : 'rgba(34, 211, 238, 0.52)';
    } else if (cell.kind === 'outdoor') {
      ctx.fillStyle =
        cell.roomId && visitedSet.has(cell.roomId)
          ? 'rgba(56, 189, 248, 0.44)'
          : 'rgba(30, 64, 96, 0.78)';
    } else if (cell.roomId && visitedSet.has(cell.roomId)) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    } else {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    }
    ctx.fillRect(cx, cz, cellPx, cellPx);
  }

  // Draw room center markers and subtle elevation tint rings
  for (const room of snapshot.rooms) {
    const rx = toCanvasX(room.centerGx + 0.5);
    const rz = toCanvasZ(room.centerGz + 0.5);
    ctx.fillStyle = room.id === currentRoomId ? '#ffffff' : room.accentHex;
    ctx.fillRect(rx - 1.5, rz - 1.5, 3, 3);
    if (room.isOutdoor) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        toCanvasX(room.centerGx - 1),
        toCanvasZ(room.centerGz - 1),
        scale * 3 - 0.5,
        scale * 3 - 0.5,
      );
    }
  }

  // Draw player position and FOV heading cone
  const px = toCanvasX(playerX / DEMO_CELL_SIZE + 0.5);
  const pz = toCanvasZ(playerZ / DEMO_CELL_SIZE + 0.5);
  const dirX = -Math.sin(playerYaw);
  const dirZ = -Math.cos(playerYaw);
  const baseAng = Math.atan2(dirZ, dirX);

  ctx.fillStyle = 'rgba(56, 232, 255, 0.28)';
  ctx.beginPath();
  ctx.moveTo(px, pz);
  ctx.arc(px, pz, 14, baseAng - 0.45, baseAng + 0.45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#38e8ff';
  ctx.beginPath();
  ctx.arc(px, pz, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

export function MazeDemoModal({
  isOpen,
  onClose,
  audioEngine,
  trackTitle,
  isAudioPlaying,
  hasAudioLoaded,
  onTogglePlayAudio,
  onPlayDemoTrack,
  defaultTheme,
  defaultEffects,
  gpuProfile,
  customVectorModels,
  customMilkdropPresets,
  customFractalImages,
  onAddEffectClip,
  isFullscreen = false,
  onToggleFullscreen,
}: MazeDemoModalProps) {
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<MazeDemoWorld | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const [rooms, setRooms] = useState<MazeDemoRoomInfo[]>([]);
  const [currentRoom, setCurrentRoom] = useState<MazeDemoRoomInfo | null>(null);
  const [zoneLabel, setZoneLabel] = useState<string>('Hub');
  const [playerLevel, setPlayerLevel] = useState<number>(0);
  const [isOutdoorZone, setIsOutdoorZone] = useState<boolean>(false);
  const [targetScreenRoom, setTargetScreenRoom] = useState<MazeDemoRoomInfo | null>(null);
  const [visitedCount, setVisitedCount] = useState<number>(1);
  const [activeTerminalRoom, setActiveTerminalRoom] = useState<MazeDemoRoomInfo | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [pointerLocked, setPointerLocked] = useState<boolean>(false);
  const [addedFeedbackKey, setAddedFeedbackKey] = useState<EffectLayerKey | null>(null);
  const [touchControlsVisible, setTouchControlsVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
  });
  const [touchSprint, setTouchSprint] = useState<boolean>(false);

  // Interactive terminal preview state
  const [previewTheme, setPreviewTheme] = useState<ThemeId>(defaultTheme);
  const [previewIntensity, setPreviewIntensity] = useState<number>(1.0);
  const [previewReactivity, setPreviewReactivity] = useState<number>(1.15);
  const [previewPatch, setPreviewPatch] = useState<Partial<TimelineEffectClip>>({});

  // Refs for animation loop so React state updates never recreate WebGL context
  const activeTerminalRef = useRef<MazeDemoRoomInfo | null>(null);
  activeTerminalRef.current = activeTerminalRoom;
  const directoryOpenRef = useRef<boolean>(false);
  directoryOpenRef.current = directoryOpen;
  const targetScreenRef = useRef<MazeDemoRoomInfo | null>(null);
  targetScreenRef.current = targetScreenRoom;
  const audioEngineRef = useRef(audioEngine);
  audioEngineRef.current = audioEngine;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const inputRef = useRef<MazeDemoInputState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
    sprint: false,
  });

  const openRoomTerminal = useCallback((room: MazeDemoRoomInfo) => {
    if (!room.effectKey) return;
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setDirectoryOpen(false);
    setPreviewPatch({});
    setPreviewIntensity(1.0);
    setPreviewReactivity(1.15);
    setAddedFeedbackKey(null);
    setActiveTerminalRoom(room);
  }, []);

  const openRoomTerminalRef = useRef(openRoomTerminal);
  openRoomTerminalRef.current = openRoomTerminal;

  const closeTerminal = useCallback(() => {
    setActiveTerminalRoom(null);
  }, []);

  const handleTeleport = useCallback((room: MazeDemoRoomInfo) => {
    worldRef.current?.teleportToRoom(room.id);
    setDirectoryOpen(false);
    setCurrentRoom(room);
    setPlayerLevel(room.level);
    setIsOutdoorZone(room.isOutdoor);
    setZoneLabel(room.isOutdoor ? 'Outdoor Courtyard' : room.category);
  }, []);

  const effectRooms = useMemo(() => rooms.filter((r) => r.effectKey !== null), [rooms]);

  const handleStepTerminalRoom = useCallback(
    (deltaIdx: number) => {
      if (!activeTerminalRoom || effectRooms.length === 0) return;
      const curIdx = effectRooms.findIndex((r) => r.id === activeTerminalRoom.id);
      const nextIdx = (curIdx + deltaIdx + effectRooms.length) % effectRooms.length;
      const nextRoom = effectRooms[nextIdx];
      worldRef.current?.teleportToRoom(nextRoom.id);
      openRoomTerminal(nextRoom);
    },
    [activeTerminalRoom, effectRooms, openRoomTerminal],
  );

  // Sync theme when modal opens and watch viewport/coarse-pointer changes dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const syncTouchMode = () => {
      setTouchControlsVisible(coarseMq.matches || window.innerWidth < 768);
    };
    syncTouchMode();
    coarseMq.addEventListener?.('change', syncTouchMode);
    window.addEventListener('resize', syncTouchMode);
    return () => {
      coarseMq.removeEventListener?.('change', syncTouchMode);
      window.removeEventListener('resize', syncTouchMode);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPreviewTheme(defaultTheme);
    } else {
      setActiveTerminalRoom(null);
      setDirectoryOpen(false);
      setPointerLocked(false);
      setTouchSprint(false);
    }
  }, [isOpen, defaultTheme]);

  // WebGL 3D Maze scene lifecycle
  useEffect(() => {
    if (!isOpen) return;
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = gpuProfile.isSoftware;
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.tabIndex = 0;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    // Reset any stale movement keys and immediately capture keyboard focus inside the 3D viewport
    inputRef.current = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      turnLeft: false,
      turnRight: false,
      sprint: false,
    };
    window.requestAnimationFrame(() => {
      renderer.domElement.focus({ preventScroll: true });
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b101b);
    const sceneFog = new THREE.FogExp2(0x0f1620, 0.0165);
    scene.fog = sceneFog;

    // Studio reflection environment for realistic metallic bezels & blast doors
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      72,
      (host.clientWidth || window.innerWidth) / Math.max(1, host.clientHeight || window.innerHeight),
      0.25,
      420,
    );
    cameraRef.current = camera;

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
    const world = createMazeDemoWorld(scene, maxAniso);
    worldRef.current = world;
    setRooms(world.rooms);
    setCurrentRoom(world.rooms[0] ?? null);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Auto mouse-look on hover (plus Pointer Lock, gentle edge-turning, touch-drag fallback, and click-to-interact)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let hasLastPointer = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let edgeTurnVelocity = 0;
    let isTouchDragging = false;
    let touchMoved = false;

    const tryOpenScreenAt = (clientX: number, clientY: number) => {
      if (document.pointerLockElement === renderer.domElement) {
        ndc.set(0, 0);
      } else {
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1,
        );
      }
      raycaster.setFromCamera(ndc, camera);
      const picked = world.pickScreenFromRay(raycaster, 15);
      if (picked && picked.effectKey) {
        openRoomTerminalRef.current(picked);
        return;
      }
      if (targetScreenRef.current?.effectKey && document.pointerLockElement === renderer.domElement) {
        openRoomTerminalRef.current(targetScreenRef.current);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (activeTerminalRef.current || directoryOpenRef.current) return;
      if (e.button !== 0) return;
      renderer.domElement.focus({ preventScroll: true });
      if (e.pointerType === 'touch') {
        isTouchDragging = true;
        touchMoved = false;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        return;
      }
      tryOpenScreenAt(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeTerminalRef.current || directoryOpenRef.current) {
        hasLastPointer = false;
        edgeTurnVelocity = 0;
        return;
      }
      if (document.pointerLockElement === renderer.domElement) {
        edgeTurnVelocity = 0;
        world.rotateLook(-e.movementX * 0.0024, -e.movementY * 0.0021);
        return;
      }
      if (e.pointerType === 'touch') {
        if (!isTouchDragging) return;
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          touchMoved = true;
        }
        world.rotateLook(-dx * 0.0034, -dy * 0.0028);
        return;
      }
      if (e.target !== renderer.domElement) {
        hasLastPointer = false;
        edgeTurnVelocity = 0;
        return;
      }
      if (!hasLastPointer) {
        hasLastPointer = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      } else {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (Math.abs(dx) < 250 && Math.abs(dy) < 250) {
          world.rotateLook(-dx * 0.0032, -dy * 0.0025);
        }
      }

      // Gentle continuous yaw near left/right edges so 360° turning works without Pointer Lock
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const edgeZone = 0.14;
      if (nx < edgeZone) {
        const t = (edgeZone - nx) / edgeZone;
        edgeTurnVelocity = 1.85 * t * t;
      } else if (nx > 1 - edgeZone) {
        const t = (nx - (1 - edgeZone)) / edgeZone;
        edgeTurnVelocity = -1.85 * t * t;
      } else {
        edgeTurnVelocity = 0;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      if (activeTerminalRef.current || directoryOpenRef.current) {
        isTouchDragging = false;
        return;
      }
      const wasTap = isTouchDragging && !touchMoved;
      isTouchDragging = false;
      if (wasTap) {
        tryOpenScreenAt(e.clientX, e.clientY);
      }
    };

    const onPointerLeave = () => {
      hasLastPointer = false;
      edgeTurnVelocity = 0;
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      setPointerLocked(locked);
      if (locked) {
        edgeTurnVelocity = 0;
      } else {
        hasLastPointer = false;
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // Keyboard controls (match both physical e.code and layout e.key for full compatibility)
    const setKey = (e: KeyboardEvent, down: boolean): boolean => {
      const inp = inputRef.current;
      const code = e.code;
      const key = e.key.toLowerCase();

      if (code === 'KeyW' || code === 'ArrowUp' || key === 'w' || key === 'arrowup') {
        inp.forward = down;
        return true;
      }
      if (code === 'KeyS' || code === 'ArrowDown' || key === 's' || key === 'arrowdown') {
        inp.backward = down;
        return true;
      }
      if (code === 'KeyA' || key === 'a') {
        inp.left = down;
        return true;
      }
      if (code === 'KeyD' || key === 'd') {
        inp.right = down;
        return true;
      }
      if (code === 'ArrowLeft' || key === 'arrowleft') {
        inp.turnLeft = down;
        return true;
      }
      if (code === 'ArrowRight' || key === 'arrowright') {
        inp.turnRight = down;
        return true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || key === 'shift') {
        inp.sprint = down;
        return true;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isOpenRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (e.code === 'Escape' || key === 'escape') {
        e.preventDefault();
        if (activeTerminalRef.current) {
          setActiveTerminalRoom(null);
        } else if (directoryOpenRef.current) {
          setDirectoryOpen(false);
        } else if (document.pointerLockElement) {
          document.exitPointerLock?.();
        } else {
          onCloseRef.current();
        }
        return;
      }

      if ((e.code === 'KeyM' || key === 'm') && !activeTerminalRef.current) {
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock?.();
        setDirectoryOpen((prev) => !prev);
        return;
      }

      if (
        (e.code === 'KeyE' || key === 'e' || e.code === 'Enter') &&
        !activeTerminalRef.current &&
        !directoryOpenRef.current
      ) {
        if (targetScreenRef.current?.effectKey) {
          e.preventDefault();
          openRoomTerminalRef.current(targetScreenRef.current);
          return;
        }
      }

      const isMoveKey = setKey(e, true);
      if (isMoveKey && !activeTerminalRef.current && !directoryOpenRef.current) {
        if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight' && key !== 'shift') {
          e.preventDefault();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      setKey(e, false);
    };

    const onWindowBlur = () => {
      inputRef.current = {
        forward: false,
        backward: false,
        left: false,
        right: false,
        turnLeft: false,
        turnRight: false,
        sprint: false,
      };
      hasLastPointer = false;
      edgeTurnVelocity = 0;
      isTouchDragging = false;
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onWindowBlur);

    const onResize = () => {
      const w = host.clientWidth || window.innerWidth;
      const h = Math.max(1, host.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation loop with software WebGL pacing guard
    let frameId = 0;
    let disposed = false;
    let lastTs = performance.now();
    let elapsed = 0;
    let lastHudSync = 0;
    let lastRoomId: string | null = null;
    let lastTargetId: string | null = null;
    let lastVisitedCount = 1;
    let lastZoneLabel = '';
    let lastPlayerLevel = 0;
    let lastOutdoor = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;

      // Pause 3D maze renders while the full Effect Screen Terminal is open so GPU stays focused on ClipMiniPreview
      const terminalOpen = Boolean(activeTerminalRef.current);
      if (!terminalOpen) {
        if (!directoryOpenRef.current && edgeTurnVelocity !== 0 && document.pointerLockElement !== renderer.domElement) {
          world.rotateLook(edgeTurnVelocity * dt, 0);
        }
        const metrics = audioEngineRef.current.getMetrics();
        const hud = world.update({
          camera,
          delta: dt,
          elapsed,
          input: inputRef.current,
          metrics,
          controlsEnabled: !directoryOpenRef.current,
          sceneFog,
        });

        renderer.render(scene, camera);

        // Update minimap & React HUD throttled (~12fps for minimap, instant on room/target/zone change)
        if (
          now - lastHudSync > 75 ||
          hud.currentRoom?.id !== lastRoomId ||
          hud.targetScreenRoom?.id !== lastTargetId ||
          hud.zoneLabel !== lastZoneLabel ||
          hud.playerLevel !== lastPlayerLevel
        ) {
          lastHudSync = now;
          if (minimapCanvasRef.current) {
            drawMinimap(
              minimapCanvasRef.current,
              world.mapSnapshot,
              hud.playerX,
              hud.playerZ,
              hud.playerYaw,
              new Set(hud.visitedRoomIds),
              hud.currentRoom?.id ?? null,
            );
          }
          if (hud.currentRoom?.id !== lastRoomId) {
            lastRoomId = hud.currentRoom?.id ?? null;
            setCurrentRoom(hud.currentRoom);
          }
          if (hud.zoneLabel !== lastZoneLabel) {
            lastZoneLabel = hud.zoneLabel;
            setZoneLabel(hud.zoneLabel);
          }
          if (hud.playerLevel !== lastPlayerLevel) {
            lastPlayerLevel = hud.playerLevel;
            setPlayerLevel(hud.playerLevel);
          }
          if (hud.isOutdoor !== lastOutdoor) {
            lastOutdoor = hud.isOutdoor;
            setIsOutdoorZone(hud.isOutdoor);
          }
          if (hud.targetScreenRoom?.id !== lastTargetId) {
            lastTargetId = hud.targetScreenRoom?.id ?? null;
            setTargetScreenRoom(hud.targetScreenRoom);
          }
          if (hud.visitedRoomIds.length !== lastVisitedCount) {
            lastVisitedCount = hud.visitedRoomIds.length;
            setVisitedCount(hud.visitedRoomIds.length);
          }
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      if (document.pointerLockElement === domEl) {
        document.exitPointerLock?.();
      }
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      world.dispose();
      envTex.dispose();
      renderer.dispose();
      worldRef.current = null;
      cameraRef.current = null;
      host.innerHTML = '';
    };
  }, [isOpen, gpuProfile.isSoftware]);

  const handleRequestPointerLock = useCallback(() => {
    const canvas = canvasHostRef.current?.querySelector('canvas');
    if (canvas && canvas.requestPointerLock) {
      try {
        canvas.requestPointerLock();
      } catch {
        // Fallback: drag-to-look already works seamlessly
      }
    }
  }, []);

  const terminalClip = useMemo<TimelineEffectClip | null>(() => {
    if (!activeTerminalRoom?.effectKey) return null;
    return {
      id: `maze-demo-${activeTerminalRoom.effectKey}`,
      trackId: 'maze-demo-track',
      effectKey: activeTerminalRoom.effectKey,
      start: 0,
      end: 100,
      theme: previewTheme,
      intensity: previewIntensity,
      reactivity: previewReactivity,
      ...previewPatch,
    };
  }, [activeTerminalRoom, previewTheme, previewIntensity, previewReactivity, previewPatch]);

  const variantSpec = useMemo(
    () => (activeTerminalRoom?.effectKey ? getVariantControl(activeTerminalRoom.effectKey) : null),
    [activeTerminalRoom],
  );

  const groupedRooms = useMemo(() => {
    const groups = new Map<string, MazeDemoRoomInfo[]>();
    for (const room of rooms) {
      const cat = room.category;
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(room);
    }
    return Array.from(groups.entries());
  }, [rooms]);

  if (!isOpen) return null;

  return (
    <div
      ref={modalRootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="3D Maze Interactive Demo Mode"
      className="fixed inset-0 z-50 bg-slate-950 text-slate-100 select-none overflow-hidden outline-none"
    >
      {/* Dedicated Isolated Three.js WebGL Viewport */}
      <div
        ref={canvasHostRef}
        className={`absolute inset-0 ${!activeTerminalRoom && !directoryOpen ? 'cursor-none' : ''}`}
      />

      {/* Center Reticle (visible while walking) */}
      {!activeTerminalRoom && !directoryOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 flex items-center justify-center z-10"
        >
          <div
            className={`w-2.5 h-2.5 rounded-full border transition-transform ${
              targetScreenRoom
                ? 'scale-125 border-cyan-300 bg-cyan-400/40'
                : 'border-slate-300/60 bg-transparent'
            }`}
          />
        </div>
      )}

      {/* Top Minimal HUD Bar */}
      <header className="pointer-events-none fixed top-0 inset-x-0 z-20 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5 rounded-xl bg-slate-950/90 border border-cyan-500/35 px-2.5 sm:px-3.5 py-1.5 sm:py-2 shadow-lg max-w-[58vw] sm:max-w-none min-w-0">
          <Compass className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
          <div className="leading-tight min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider sm:tracking-widest text-cyan-300 truncate">
              {currentRoom
                ? `Room ${String(currentRoom.index).padStart(2, '0')} · ${currentRoom.category}`
                : 'Passage Transit'}
              <span className="hidden sm:inline">
                {' · '}
                {playerLevel > 0 ? `Level +${playerLevel}` : playerLevel < 0 ? `Level ${playerLevel}` : 'Ground Level'}
                {isOutdoorZone ? ' · Outdoor' : ''}
              </span>
            </div>
            <div className="text-xs sm:text-sm font-bold text-white truncate">
              {currentRoom ? currentRoom.label : zoneLabel}
            </div>
          </div>
          <span className="hidden sm:inline ml-2 pl-2.5 border-l border-slate-700/80 text-[11px] font-mono-tabular text-slate-300 shrink-0">
            {Math.max(0, visitedCount - 1)}/{effectRooms.length} FX
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={hasAudioLoaded ? onTogglePlayAudio : onPlayDemoTrack}
            title={
              hasAudioLoaded
                ? isAudioPlaying
                  ? 'Pause audio'
                  : 'Play audio'
                : 'Start Demo Synth Audio'
            }
            className="flex items-center gap-1.5 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-slate-700/80 hover:border-cyan-400/50 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            {isAudioPlaying ? (
              <Pause className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {hasAudioLoaded ? (isAudioPlaying ? 'Pause Audio' : 'Play Audio') : 'Demo Audio'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (document.pointerLockElement) document.exitPointerLock?.();
              setDirectoryOpen((prev) => !prev);
            }}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-2 text-xs font-medium transition cursor-pointer ${
              directoryOpen
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'bg-slate-950/90 hover:bg-slate-900 border-slate-700/80 text-slate-200'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            <span className="sm:hidden">Rooms</span>
            <span className="hidden sm:inline">Rooms (M)</span>
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-pressed={isFullscreen}
              title={isFullscreen ? 'Exit Fullscreen (F11 / Esc)' : 'Enter Fullscreen (F11)'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className={`flex items-center justify-center rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                isFullscreen
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                  : 'bg-slate-950/90 hover:bg-slate-900 border-slate-700/80 text-slate-200 hover:border-cyan-400/50'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 px-2.5 sm:px-3 py-2 text-xs font-semibold text-rose-100 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sm:hidden">Exit</span>
            <span className="hidden sm:inline">Exit Demo</span>
          </button>
        </div>
      </header>

      {/* Proximity Interactive Screen Prompt */}
      {targetScreenRoom && !activeTerminalRoom && !directoryOpen && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 max-w-[92vw] ${
            touchControlsVisible ? 'bottom-44 sm:bottom-24' : 'bottom-24'
          }`}
        >
          <button
            type="button"
            onClick={() => openRoomTerminal(targetScreenRoom)}
            className="flex items-center gap-2 rounded-xl bg-slate-950/95 hover:bg-slate-900 border border-cyan-400/75 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-white shadow-2xl cursor-pointer transition"
          >
            <Monitor className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
            <span className="truncate">
              <span className="sm:hidden">Tap to preview </span>
              <span className="hidden sm:inline">
                Press <kbd className="px-1.5 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-mono text-xs mx-0.5">E</kbd> or Click to preview{' '}
              </span>
              <span className="text-cyan-300">{targetScreenRoom.label}</span>
            </span>
          </button>
        </div>
      )}

      {/* Virtual Touch Movement & Turn Pads (Mobile / Touchscreens) */}
      {touchControlsVisible && !activeTerminalRoom && !directoryOpen && (
        <>
          <div className="fixed bottom-16 left-3 z-20 flex flex-col items-center gap-1.5 touch-none select-none">
            <button
              type="button"
              aria-label="Move forward"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                inputRef.current.forward = true;
              }}
              onPointerUp={() => {
                inputRef.current.forward = false;
              }}
              onPointerCancel={() => {
                inputRef.current.forward = false;
              }}
              className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
            >
              <ChevronUp className="w-6 h-6" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Strafe left"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inputRef.current.left = true;
                }}
                onPointerUp={() => {
                  inputRef.current.left = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.left = false;
                }}
                className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
              >
                <ChevronLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Move backward"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inputRef.current.backward = true;
                }}
                onPointerUp={() => {
                  inputRef.current.backward = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.backward = false;
                }}
                className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
              >
                <ChevronDown className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Strafe right"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inputRef.current.right = true;
                }}
                onPointerUp={() => {
                  inputRef.current.right = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.right = false;
                }}
                className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
              >
                <ChevronRight className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              aria-pressed={touchSprint}
              onClick={() => {
                setTouchSprint((prev) => {
                  const next = !prev;
                  inputRef.current.sprint = next;
                  return next;
                });
              }}
              className={`px-3 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                touchSprint
                  ? 'bg-cyan-500/30 border-cyan-400/70 text-cyan-100'
                  : 'bg-slate-950/85 border-slate-700/80 text-slate-300'
              }`}
            >
              {touchSprint ? 'Sprint: ON' : 'Sprint'}
            </button>
          </div>

          <div className="fixed bottom-16 right-3 z-20 flex flex-col items-end gap-1.5 touch-none select-none">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Turn camera left"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inputRef.current.turnLeft = true;
                }}
                onPointerUp={() => {
                  inputRef.current.turnLeft = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.turnLeft = false;
                }}
                className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
              >
                <ChevronLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Turn camera right"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inputRef.current.turnRight = true;
                }}
                onPointerUp={() => {
                  inputRef.current.turnRight = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.turnRight = false;
                }}
                className="w-12 h-11 rounded-xl bg-slate-950/85 active:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 flex items-center justify-center touch-none shadow-lg"
              >
                <ChevronRight className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
            <span className="px-2 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-[10px] text-slate-400">
              Drag screen to look
            </span>
          </div>
        </>
      )}

      {/* Corner 2D Maze Minimap */}
      {!activeTerminalRoom && !directoryOpen && (
        <div className="fixed bottom-20 right-4 z-20 hidden sm:flex flex-col items-end gap-1.5">
          <div className="rounded-xl overflow-hidden border border-cyan-500/35 bg-slate-950/95 shadow-xl p-1.5">
            <canvas
              ref={minimapCanvasRef}
              width={148}
              height={148}
              className="block rounded-lg"
            />
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      {!activeTerminalRoom && (
        <div className="fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[94vw]">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="mb-1 flex items-center gap-1 rounded-lg bg-slate-950/90 border border-slate-700/80 px-2.5 py-0.5 text-[10px] font-medium text-slate-300 hover:text-cyan-200 cursor-pointer"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3 h-3" aria-hidden="true" /> Controls
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" aria-hidden="true" /> Hide
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 rounded-xl bg-slate-950/92 border border-slate-700/80 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] text-slate-300 shadow-2xl">
              <span className="hidden md:flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-200 font-mono text-[10px]">
                  WASD
                </kbd>
                Move
              </span>
              <span className="hidden md:flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-200 font-mono text-[10px]">
                  Shift
                </kbd>
                Sprint
              </span>
              <span className="hidden md:flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-200 font-mono text-[10px]">
                  Mouse / ←→
                </kbd>
                Look
              </span>
              <span className="hidden md:flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-200 font-mono text-[10px]">
                  E / Click
                </kbd>
                Screen
              </span>

              <button
                type="button"
                onClick={() => setTouchControlsVisible((prev) => !prev)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  touchControlsVisible
                    ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                <Gamepad2 className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                <span>Touch Pad</span>
              </button>

              <button
                type="button"
                onClick={handleRequestPointerLock}
                className={`hidden md:flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  pointerLocked
                    ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                <MousePointerClick className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                {pointerLocked ? 'Mouse Locked (Esc)' : 'FPS Lock'}
              </button>

              <button
                type="button"
                onClick={() => worldRef.current?.resetToHub()}
                title="Return to Central Hub"
                className="flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                Hub
              </button>
            </div>
          )}
        </div>
      )}

      {/* Room Directory & Quick Teleport Drawer */}
      {directoryOpen && !activeTerminalRoom && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[85dvh] flex flex-col rounded-2xl bg-slate-950 border border-cyan-500/45 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">
                  3D Maze Exhibition Rooms — Teleport or Launch Screen
                </h2>
                <p className="text-xs text-slate-400">
                  Walk through the maze with WASD, or jump directly to any effect room below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDirectoryOpen(false)}
                aria-label="Close room directory"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {groupedRooms.map(([category, catRooms]) => (
                <div key={category}>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-2">
                    {category}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {catRooms.map((room) => {
                      const isHere = currentRoom?.id === room.id;
                      return (
                        <div
                          key={room.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                            isHere
                              ? 'bg-cyan-500/18 border-cyan-400/60'
                              : 'bg-slate-900/90 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleTeleport(room)}
                            className="flex-1 text-left min-w-0 cursor-pointer"
                          >
                            <div className="text-[10px] font-mono text-slate-400">
                              Room {String(room.index).padStart(2, '0')} ·{' '}
                              {room.level > 0 ? `L+${room.level}` : room.level < 0 ? `L${room.level}` : 'L0'}
                              {room.isOutdoor ? ' · Outdoor' : ''}
                              {isHere ? ' · Here' : ''}
                            </div>
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {room.shortLabel}
                            </div>
                          </button>

                          {room.effectKey && (
                            <button
                              type="button"
                              onClick={() => {
                                handleTeleport(room);
                                openRoomTerminal(room);
                              }}
                              title={`Preview ${room.label}`}
                              className="shrink-0 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 px-2 py-1 text-[10px] font-semibold text-cyan-100 cursor-pointer"
                            >
                              Preview
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Room Effect Screen Terminal Modal */}
      {activeTerminalRoom && terminalClip && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/88 p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-slate-950 border border-cyan-400/55 shadow-2xl overflow-hidden">
            {/* Terminal Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-900/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <Monitor className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                    Room {String(activeTerminalRoom.index).padStart(2, '0')} // {activeTerminalRoom.category}
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">
                    {activeTerminalRoom.label}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStepTerminalRoom(-1)}
                  title="Previous Effect Room"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepTerminalRoom(1)}
                  title="Next Effect Room"
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={closeTerminal}
                  className="ml-1 flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Back to Maze
                </button>
              </div>
            </div>

            {/* Live Screen Preview & Interactive Controls */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4 items-start">
              {/* Large Live Audio-Reactive Effect Preview */}
              <div className="w-full">
                <ClipMiniPreview
                  key={terminalClip.effectKey}
                  audioEngine={audioEngine}
                  audioTrackTitle={trackTitle}
                  clip={terminalClip}
                  defaultTheme={previewTheme}
                  defaultTunnelEffects={defaultEffects}
                  customVectorModels={customVectorModels}
                  customMilkdropPresets={customMilkdropPresets}
                  customFractalImages={customFractalImages}
                  previewWidth={640}
                  previewHeight={360}
                  badgeLabel={`LIVE TERMINAL · ${activeTerminalRoom.shortLabel.toUpperCase()}`}
                  containerClassName="relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-cyan-400/45 shadow-2xl"
                />
              </div>

              {/* Interactive Screen Controls */}
              <div className="flex flex-col gap-3 rounded-xl bg-slate-900/75 border border-slate-800 p-3.5">
                {/* Theme Palette */}
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Color Theme
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(THEME_PALETTES) as ThemeId[]).map((tid) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setPreviewTheme(tid)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                          previewTheme === tid
                            ? 'bg-cyan-500/25 border-cyan-400/65 text-cyan-100'
                            : 'bg-slate-950/75 border-slate-700/75 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {THEME_PALETTES[tid].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Effect-Specific Style / Mode Variants */}
                {variantSpec && (
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      {variantSpec.label}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {variantSpec.options.map((opt) => {
                        const currentVal =
                          (previewPatch[variantSpec.clipField] as string | undefined) ??
                          variantSpec.options[0].id;
                        const active = currentVal === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setPreviewPatch((prev) => ({
                                ...prev,
                                [variantSpec.clipField]: opt.id,
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                              active
                                ? 'bg-fuchsia-500/25 border-fuchsia-400/65 text-fuchsia-100'
                                : 'bg-slate-950/75 border-slate-700/75 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Intensity Slider */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-300">Intensity</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {Math.round(previewIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.8}
                    step={0.05}
                    value={previewIntensity}
                    onChange={(e) => setPreviewIntensity(Number(e.target.value))}
                    className="subspace-range w-full"
                  />
                </div>

                {/* Audio Reactivity Slider */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-300">Audio Reactivity</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {Math.round(previewReactivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.2}
                    step={0.05}
                    value={previewReactivity}
                    onChange={(e) => setPreviewReactivity(Number(e.target.value))}
                    className="subspace-range w-full"
                  />
                </div>

                {/* Audio Status + Add to Timeline */}
                <div className="pt-2 border-t border-slate-800 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={hasAudioLoaded ? onTogglePlayAudio : onPlayDemoTrack}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                    {hasAudioLoaded
                      ? isAudioPlaying
                        ? 'Pause Audio Track'
                        : 'Play Audio Track'
                      : 'Play Demo Synth Track'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!activeTerminalRoom.effectKey) return;
                      onAddEffectClip(activeTerminalRoom.effectKey);
                      setAddedFeedbackKey(activeTerminalRoom.effectKey);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/60 px-3 py-2 text-xs font-semibold text-cyan-100 transition cursor-pointer"
                  >
                    {addedFeedbackKey === activeTerminalRoom.effectKey ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                        Added to Timeline
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add Effect to Timeline
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
