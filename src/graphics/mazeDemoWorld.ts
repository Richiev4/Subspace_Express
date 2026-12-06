import * as THREE from 'three';
import {
  EFFECT_TRACK_META,
  EFFECT_TRACK_ORDER,
  type AudioMetrics,
  type DoomMazeStyle,
  type EffectLayerKey,
  type EffectTrackMeta,
} from '../types/visualizer';
import {
  createStairCeilingGeometry,
  createStairFlightGeometry,
  createStairNoseGeometry,
  createStairParapetGeometry,
  createWallBlockGeometry,
  type MazeTunnelProfile,
} from './doomMazeCurves';
import {
  ALL_MAZE_STYLES,
  computeDoorRetractTransform,
  createMazeStyleTextures,
  createMazeTunnelGeometryKit,
  createSkybridgeGlassMaterial,
  MAZE_CELL_SIZE,
  MAZE_CORR_HEIGHT,
  MAZE_EYE_Y,
  MAZE_LEVEL_STEP,
  MAZE_SKYBRIDGE_PARAPET_H,
  MAZE_STYLE_PALETTES,
  MAZE_TUNNEL_WIDTH_SCALE,
  MAZE_WALL_THICK,
  SOLID_TUNNEL_PROFILES,
  type MazeStyleTextures,
  type SolidTunnelProfile,
} from './mazeSharedAssets';

export const DEMO_CELL_SIZE = MAZE_CELL_SIZE;
export const DEMO_LEVEL_STEP = MAZE_LEVEL_STEP;

const H_ROOM = 8.4;
const H_CORR = MAZE_CORR_HEIGHT;
const H_OUTDOOR_WALL = 5.6;
const WALL_THICK = MAZE_WALL_THICK;
const SKYBRIDGE_PARAPET_H = MAZE_SKYBRIDGE_PARAPET_H;
const DOOR_WALL_CLEAR = 0.015;
const DOOR_LINTEL_H = 0.64;
const DOOR_JAMB_W = 0.78;
const DOOR_JAMB_DEPTH = 1.24;
const DOOR_LINTEL_DEPTH = 1.38;
const DOOR_LINTEL_BOTTOM = H_CORR - DOOR_WALL_CLEAR - DOOR_LINTEL_H;
const EYE_Y = MAZE_EYE_Y;
const PLAYER_RADIUS = 1.35;

export type MazeDemoTunnelType = 'flat' | 'arch' | 'octagonal' | 'gothic' | 'skybridge';
type DirIdx = 0 | 1 | 2 | 3; // 0:N (0,-1), 1:E (1,0), 2:S (0,1), 3:W (-1,0)

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;
const DIR_UP_ROT_Y = [0, -Math.PI * 0.5, Math.PI, Math.PI * 0.5] as const;

export const TUNNEL_TYPE_LABELS: Record<MazeDemoTunnelType, string> = {
  flat: 'Bulkhead Corridor',
  arch: 'Barrel-Vault Tunnel',
  octagonal: 'Octagonal Conduit',
  gothic: 'Gothic Arch Tunnel',
  skybridge: 'Glass Skybridge',
};

export interface MazeDemoStairInfo {
  upDir: DirIdx;
  rise: number;
  outdoor: boolean;
}

export interface MazeDemoRoomInfo {
  id: string;
  index: number;
  slotCol: number;
  slotRow: number;
  centerGx: number;
  centerGz: number;
  worldX: number;
  worldZ: number;
  level: number;
  floorY: number;
  isOutdoor: boolean;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  effectKey: EffectLayerKey | null;
  label: string;
  shortLabel: string;
  category: EffectTrackMeta['category'] | 'Hub';
  style: DoomMazeStyle;
  accentHex: string;
  screenWorldPos: THREE.Vector3;
  screenNormal: THREE.Vector3;
}

export interface MazeDemoDoorInfo {
  gx: number;
  gz: number;
  axis: 'ns' | 'ew';
  worldX: number;
  worldZ: number;
  floorY: number;
  style: DoomMazeStyle;
  openAmount: number;
}

export interface MazeDemoCellInfo {
  gx: number;
  gz: number;
  kind: 'room' | 'corridor' | 'hub' | 'outdoor' | 'stair';
  style: DoomMazeStyle;
  roomId: string | null;
  level: number;
  floorY: number;
  tunnelType?: MazeDemoTunnelType;
  axis?: 'ns' | 'ew';
  stair?: MazeDemoStairInfo;
}

export interface MazeDemoMapSnapshot {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  cells: MazeDemoCellInfo[];
  rooms: MazeDemoRoomInfo[];
  doors: { gx: number; gz: number; axis: 'ns' | 'ew' }[];
}

export interface MazeDemoHudState {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  playerLevel: number;
  isOutdoor: boolean;
  zoneLabel: string;
  activeTunnelType: MazeDemoTunnelType | null;
  currentRoom: MazeDemoRoomInfo | null;
  targetScreenRoom: MazeDemoRoomInfo | null;
  targetScreenDistance: number;
  visitedRoomIds: string[];
}

export interface MazeDemoInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  sprint: boolean;
}

export interface MazeDemoWorld {
  group: THREE.Group;
  mapSnapshot: MazeDemoMapSnapshot;
  rooms: MazeDemoRoomInfo[];
  screenHitMeshes: THREE.Mesh[];
  getPlayerState: () => { x: number; y: number; z: number; yaw: number; pitch: number };
  rotateLook: (deltaYaw: number, deltaPitch: number) => void;
  teleportToRoom: (roomId: string) => void;
  resetToHub: () => void;
  pickScreenFromRay: (raycaster: THREE.Raycaster, maxDistance?: number) => MazeDemoRoomInfo | null;
  update: (params: {
    camera: THREE.PerspectiveCamera;
    delta: number;
    elapsed: number;
    input: MazeDemoInputState;
    metrics: AudioMetrics;
    controlsEnabled: boolean;
    sceneFog?: THREE.FogExp2 | null;
  }) => MazeDemoHudState;
  dispose: () => void;
}

const CATEGORY_STYLE_MAP: Record<EffectTrackMeta['category'] | 'Hub', DoomMazeStyle> = {
  Hub: 'techbase',
  Geometry: 'techbase',
  'Retro Amiga': 'hellstone',
  'Modern FX': 'cyberlabyrinth',
  Space: 'cyberlabyrinth',
  Reactive: 'hellstone',
  'Post-FX': 'catacomb',
  Overlay: 'catacomb',
};

const CATEGORY_ACCENT_CSS: Record<EffectTrackMeta['category'] | 'Hub', string> = {
  Hub: '#38e8ff',
  Geometry: '#38bdf8',
  'Retro Amiga': '#f97316',
  'Modern FX': '#e879f9',
  Space: '#818cf8',
  Reactive: '#fb7185',
  'Post-FX': '#fbbf24',
  Overlay: '#34d399',
};

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _toScreen = new THREE.Vector3();
const _fogTarget = new THREE.Color();
const _skyTarget = new THREE.Color();
const _groundTarget = new THREE.Color();
const _torchTarget = new THREE.Color();

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function hash2(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface ScreenCanvasEntry {
  room: MazeDemoRoomInfo;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  screenMesh: THREE.Mesh;
  frameMat: THREE.MeshBasicMaterial;
  lastRedrawAt: number;
}

function formatLevelTag(level: number): string {
  if (level > 0) return `L+${level}`;
  if (level < 0) return `L${level}`;
  return 'L0';
}

function drawRoomScreenCanvas(
  ctx: CanvasRenderingContext2D,
  room: MazeDemoRoomInfo,
  elapsed: number,
  metrics: AudioMetrics,
  isHighlighted: boolean,
) {
  const W = 512;
  const H = 288;
  const accent = room.accentHex;

  // Deep OLED terminal backdrop
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 24, W * 0.5, H * 0.5, W * 0.65);
  bg.addColorStop(0, isHighlighted ? '#132544' : '#0b1428');
  bg.addColorStop(1, '#03060f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle perspective grid lines
  ctx.strokeStyle = isHighlighted ? 'rgba(56, 232, 255, 0.16)' : 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  for (let gx = 32; gx < W; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 44);
    ctx.lineTo(gx, H - 44);
    ctx.stroke();
  }
  for (let gy = 56; gy < H - 44; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(20, gy);
    ctx.lineTo(W - 20, gy);
    ctx.stroke();
  }

  // Animated effect-category artwork emblem in center
  const cx = W * 0.5;
  const cy = H * 0.54;
  const pulse = 1 + metrics.bassEnergy * 0.22 + metrics.overallEnergy * 0.12;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineWidth = 2.4;

  if (room.category === 'Geometry' || room.category === 'Hub') {
    for (let r = 0; r < 5; r++) {
      const rad = (18 + r * 14 + ((elapsed * 18) % 14)) * pulse;
      ctx.globalAlpha = Math.max(0.12, 0.85 - r * 0.16);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + elapsed * 0.35 + r * 0.15;
        const px = Math.cos(ang) * rad * 1.45;
        const py = Math.sin(ang) * rad * 0.72;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  } else if (room.category === 'Retro Amiga') {
    for (let b = -3; b <= 3; b++) {
      const by = b * 12 + Math.sin(elapsed * 3.1 + b * 0.7) * 8;
      ctx.globalAlpha = 0.25 + (1 - Math.abs(b) / 4) * 0.55;
      ctx.fillRect(-170, by - 3, 340, 6);
    }
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(Math.sin(elapsed * 2.2) * 58, Math.cos(elapsed * 3.4) * 14, 24 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  } else if (room.category === 'Modern FX') {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2 + elapsed * 0.65;
      const len = (36 + Math.sin(elapsed * 3.4 + k * 1.1) * 20) * pulse;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * len * 1.6, Math.sin(ang) * len * 0.85);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  } else if (room.category === 'Space') {
    for (let s = 0; s < 28; s++) {
      const ang = s * 2.39996 + elapsed * 0.12;
      const dist = ((s * 9.5 + elapsed * 24) % 92) * pulse;
      const sx = Math.cos(ang) * dist * 1.75;
      const sy = Math.sin(ang) * dist * 0.75;
      ctx.globalAlpha = Math.min(1, dist / 65);
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
  } else if (room.category === 'Reactive' || room.category === 'Post-FX') {
    for (let r = 0; r < 4; r++) {
      const rad = ((r * 22 + elapsed * 38) % 88) * pulse;
      ctx.globalAlpha = Math.max(0.08, 1 - rad / 96);
      ctx.beginPath();
      ctx.ellipse(0, 0, rad * 1.6, rad * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    const bars = 20;
    for (let i = 0; i < bars; i++) {
      const bx = -160 + i * 16;
      const bh =
        (14 + Math.abs(Math.sin(elapsed * 4.5 + i * 0.45)) * 48) *
        (0.75 + metrics.overallEnergy * 0.8);
      ctx.globalAlpha = 0.82;
      ctx.fillRect(bx, 34 - bh, 11, bh);
    }
  }
  ctx.restore();

  // Dark legibility plate behind title
  ctx.fillStyle = 'rgba(4, 9, 20, 0.74)';
  ctx.fillRect(24, 52, W - 48, 66);

  // Header strip
  ctx.fillStyle = 'rgba(7, 14, 28, 0.92)';
  ctx.fillRect(10, 10, W - 20, 32);
  ctx.fillStyle = accent;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `ROOM ${String(room.index).padStart(2, '0')} · ${formatLevelTag(room.level)} · ${room.isOutdoor ? 'OUTDOOR' : room.category.toUpperCase()}`,
    22,
    26,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isHighlighted ? '#ffffff' : 'rgba(226, 232, 240, 0.75)';
  ctx.fillText(room.effectKey ? 'INTERACTIVE TERMINAL' : 'EXHIBITION HUB', W - 22, 26);

  // Main effect title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px "Orbitron", system-ui, sans-serif';
  ctx.fillText(room.label.toUpperCase(), W * 0.5, 85, W - 64);

  // Bottom action banner
  ctx.fillStyle = isHighlighted ? accent : 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(24, H - 52, W - 48, 34);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(24, H - 52, W - 48, 34);

  ctx.fillStyle = isHighlighted ? '#040814' : '#e2e8f0';
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText(
    room.effectKey
      ? isHighlighted
        ? 'PRESS [E] OR CLICK TO PREVIEW EFFECT'
        : 'WALK UP & PRESS [E] OR CLICK TO INTERACT'
      : 'EXPLORE STAIRS, OUTDOOR DECKS & TUNNELS',
    W * 0.5,
    H - 35,
  );

  // Outer monitor bezel border
  ctx.strokeStyle = isHighlighted ? '#ffffff' : accent;
  ctx.lineWidth = isHighlighted ? 4 : 2.5;
  ctx.strokeRect(8, 8, W - 16, H - 16);

  // Subtle CRT scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  for (let y = 0; y < H; y += 4) {
    ctx.fillRect(0, y, W, 1.5);
  }
}

export function createMazeDemoWorld(scene: THREE.Scene, maxAnisotropy = 4): MazeDemoWorld {
  const group = new THREE.Group();
  scene.add(group);

  // Lighting rig (warm sun/key + cool hemisphere fill + player headlamp)
  const hemiLight = new THREE.HemisphereLight(0x99bce0, 0x22262e, 1.0);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffdfb8, 1.25);
  keyLight.position.set(34, 68, 26);
  group.add(keyLight);

  const torchLight = new THREE.PointLight(0xd8f0ff, 3.4, 44, 1.35);
  group.add(torchLight);

  // Build curated 6x6 multi-level gallery maze (1 Hub + 33 Effect Rooms)
  // SLOT_STRIDE = 6 gives 3x3 rooms separated by 3-cell passages (22.8m tunnels & stairways!)
  const GRID_COLS = 6;
  const GRID_ROWS = 6;
  const SLOT_STRIDE = 6;

  const orderedEffects: EffectLayerKey[] = [...EFFECT_TRACK_ORDER];
  const rooms: MazeDemoRoomInfo[] = [];
  const slotRoomMap = new Map<string, MazeDemoRoomInfo>();

  const hubCol = 2;
  const hubRow = 2;
  let effectCursor = 0;
  let roomNumber = 1;

  const slots: { col: number; row: number }[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (col === hubCol && row === hubRow) continue;
      slots.push({ col, row });
    }
  }
  // Sort slots by angle around hub so each category forms a cohesive wing
  slots.sort((a, b) => {
    const angA = Math.atan2(a.row - hubRow, a.col - hubCol);
    const angB = Math.atan2(b.row - hubRow, b.col - hubCol);
    if (Math.abs(angA - angB) > 0.12) return angA - angB;
    const dA = Math.hypot(a.col - hubCol, a.row - hubRow);
    const dB = Math.hypot(b.col - hubCol, b.row - hubRow);
    return dA - dB;
  });

  // Assign initial target elevation tier (-1..+2) & outdoor status per grid slot
  const pickInitialLevel = (col: number, row: number): number => {
    if (col === hubCol && row === hubRow) return 0;
    // Guaranteed immediate variety right around the Central Hub:
    if (col === hubCol && row === hubRow - 1) return 1; // North: climb UP!
    if (col === hubCol && row === hubRow + 1) return -1; // South: descend DOWN!
    if (col === hubCol + 1 && row === hubRow) return 0; // East: Skybridge to Outdoor Courtyard
    if (col === hubCol - 1 && row === hubRow) return 0; // West: Octagonal Conduit

    // Terraced multi-level topography: northern terraces rise to +1/+2, southern vaults dip to -1
    if (row === 0) return hash2(col + 5, row + 11) > 0.35 ? 2 : 1;
    if (row === 1) return hash2(col + 3, row + 7) > 0.55 ? 1 : 0;
    if (row === 4 || row === 5) return hash2(col + 9, row + 13) > 0.45 ? -1 : 0;
    const r = hash2(col * 7 + 2, row * 11 + 5);
    if (r > 0.68) return 1;
    if (r < 0.32) return -1;
    return 0;
  };

  const makeRoom = (
    col: number,
    row: number,
    effectKey: EffectLayerKey | null,
    index: number,
  ): MazeDemoRoomInfo => {
    const centerGx = col * SLOT_STRIDE + 1;
    const centerGz = row * SLOT_STRIDE + 1;
    const worldX = centerGx * DEMO_CELL_SIZE;
    const worldZ = centerGz * DEMO_CELL_SIZE;
    const meta = effectKey ? EFFECT_TRACK_META[effectKey] : null;
    const category = meta ? meta.category : 'Hub';
    const style = CATEGORY_STYLE_MAP[category];
    const accentHex = CATEGORY_ACCENT_CSS[category];
    const level = pickInitialLevel(col, row);
    const floorY = level * DEMO_LEVEL_STEP;

    const screenWorldPos = new THREE.Vector3(
      worldX,
      floorY + EYE_Y + 0.55,
      (centerGz - 1) * DEMO_CELL_SIZE - DEMO_CELL_SIZE * 0.5 + 0.24,
    );
    const screenNormal = new THREE.Vector3(0, 0, 1);

    return {
      id: effectKey ? `room-${effectKey}` : `room-hub-${col}-${row}`,
      index,
      slotCol: col,
      slotRow: row,
      centerGx,
      centerGz,
      worldX,
      worldZ,
      level,
      floorY,
      isOutdoor: false,
      spawnX: worldX,
      spawnZ: worldZ + DEMO_CELL_SIZE * 0.45,
      spawnYaw: 0,
      effectKey,
      label: meta ? meta.label : 'Subspace Central Hub',
      shortLabel: meta ? meta.shortLabel : 'Central Hub',
      category,
      style,
      accentHex,
      screenWorldPos,
      screenNormal,
    };
  };

  const hubRoom = makeRoom(hubCol, hubRow, null, 0);
  rooms.push(hubRoom);
  slotRoomMap.set(`${hubCol},${hubRow}`, hubRoom);

  for (const { col, row } of slots) {
    if (effectCursor >= orderedEffects.length) break;
    const effectKey = orderedEffects[effectCursor++];
    const r = makeRoom(col, row, effectKey, roomNumber++);
    rooms.push(r);
    slotRoomMap.set(`${col},${row}`, r);
  }

  // Build room-to-room graph (spanning tree + ~28% strategic loop shortcuts) first
  // so we can relax adjacent levels to guarantee |levelA - levelB| <= 1 across every passage!
  interface RoomEdge {
    a: MazeDemoRoomInfo;
    b: MazeDemoRoomInfo;
  }
  const roomEdges: RoomEdge[] = [];
  const edgeSet = new Set<string>();
  const roomConnections = new Map<string, Set<'N' | 'S' | 'E' | 'W'>>();
  for (const room of rooms) {
    roomConnections.set(room.id, new Set());
  }

  const addRoomEdge = (a: MazeDemoRoomInfo, b: MazeDemoRoomInfo) => {
    const edgeId = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    if (edgeSet.has(edgeId)) return;
    edgeSet.add(edgeId);
    roomEdges.push({ a, b });

    const dc = b.slotCol - a.slotCol;
    const dr = b.slotRow - a.slotRow;
    if (dc === 1 && dr === 0) {
      roomConnections.get(a.id)!.add('E');
      roomConnections.get(b.id)!.add('W');
    } else if (dc === -1 && dr === 0) {
      roomConnections.get(a.id)!.add('W');
      roomConnections.get(b.id)!.add('E');
    } else if (dr === 1 && dc === 0) {
      roomConnections.get(a.id)!.add('S');
      roomConnections.get(b.id)!.add('N');
    } else if (dr === -1 && dc === 0) {
      roomConnections.get(a.id)!.add('N');
      roomConnections.get(b.id)!.add('S');
    }
  };

  const cardinalDirs = [
    { dc: 0, dr: -1 },
    { dc: 1, dr: 0 },
    { dc: 0, dr: 1 },
    { dc: -1, dr: 0 },
  ];

  // Connect Hub to all 4 cardinal neighbours so the player sees stairs, outdoor views, and tunnels immediately
  for (const d of cardinalDirs) {
    const nb = slotRoomMap.get(`${hubCol + d.dc},${hubRow + d.dr}`);
    if (nb) addRoomEdge(hubRoom, nb);
  }

  const visitedSlots = new Set<string>([`${hubCol},${hubRow}`]);
  const stack: { col: number; row: number }[] = [{ col: hubCol, row: hubRow }];
  let rngStep = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const curRoom = slotRoomMap.get(`${cur.col},${cur.row}`)!;
    const unvisited = cardinalDirs
      .map((d) => ({ col: cur.col + d.dc, row: cur.row + d.dr }))
      .filter(
        (n) => slotRoomMap.has(`${n.col},${n.row}`) && !visitedSlots.has(`${n.col},${n.row}`),
      );
    if (unvisited.length === 0) {
      stack.pop();
      continue;
    }
    const pickIdx = Math.floor(hash2(cur.col + rngStep * 3, cur.row + rngStep * 7) * unvisited.length);
    rngStep++;
    const next = unvisited[pickIdx % unvisited.length];
    const nextRoom = slotRoomMap.get(`${next.col},${next.row}`)!;
    visitedSlots.add(`${next.col},${next.row}`);
    addRoomEdge(curRoom, nextRoom);
    stack.push(next);
  }

  // Add ~28% extra loop passages so exploration flows freely without long dead-end backtracking
  for (const room of rooms) {
    const rightNb = slotRoomMap.get(`${room.slotCol + 1},${room.slotRow}`);
    if (rightNb && hash2(room.slotCol * 11, room.slotRow * 17) > 0.7) {
      addRoomEdge(room, rightNb);
    }
    const downNb = slotRoomMap.get(`${room.slotCol},${room.slotRow + 1}`);
    if (downNb && hash2(room.slotCol * 23, room.slotRow * 29) > 0.7) {
      addRoomEdge(room, downNb);
    }
  }

  // Relax room elevations so EVERY connected pair differs by at most 1 level (|levelA - levelB| <= 1)
  const lockedHubIds = new Set<string>([
    hubRoom.id,
    slotRoomMap.get(`${hubCol},${hubRow - 1}`)?.id ?? '',
    slotRoomMap.get(`${hubCol},${hubRow + 1}`)?.id ?? '',
    slotRoomMap.get(`${hubCol + 1},${hubRow}`)?.id ?? '',
    slotRoomMap.get(`${hubCol - 1},${hubRow}`)?.id ?? '',
  ]);
  for (let pass = 0; pass < 14; pass++) {
    let changed = false;
    for (const { a, b } of roomEdges) {
      const diff = b.level - a.level;
      if (Math.abs(diff) <= 1) continue;
      if (!lockedHubIds.has(b.id)) {
        b.level = a.level + Math.sign(diff);
        changed = true;
      } else if (!lockedHubIds.has(a.id)) {
        a.level = b.level - Math.sign(diff);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Finalize room floorY & designate ~32% of non-subterranean rooms as Open-Sky Outdoor Courtyards
  for (const room of rooms) {
    room.floorY = room.level * DEMO_LEVEL_STEP;
    if (room.id === hubRoom.id) {
      room.isOutdoor = false;
    } else if (
      (room.slotCol === hubCol && room.slotRow === hubRow - 1) ||
      (room.slotCol === hubCol + 1 && room.slotRow === hubRow)
    ) {
      // North upper terrace and East ground plaza right beside the Hub are guaranteed outdoor courtyards!
      room.isOutdoor = true;
    } else if (room.level >= 0) {
      const outdoorChance = room.level >= 1 ? 0.56 : 0.28;
      room.isOutdoor = hash2(room.slotCol * 19 + 3, room.slotRow * 31 + 7) < outdoorChance;
    } else {
      room.isOutdoor = false;
    }
  }

  // Carve walkable grid cells for each room (3x3 cells)
  const cells = new Map<string, MazeDemoCellInfo>();
  for (const room of rooms) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const gx = room.centerGx + dx;
        const gz = room.centerGz + dz;
        cells.set(cellKey(gx, gz), {
          gx,
          gz,
          kind: room.effectKey === null ? 'hub' : room.isOutdoor ? 'outdoor' : 'room',
          style: room.style,
          roomId: room.id,
          level: room.level,
          floorY: room.floorY,
        });
      }
    }
  }

  // Carve 3-cell connecting passages (distinct tunnel types on flat runs, climbable stairs on level changes)
  const doors: MazeDemoDoorInfo[] = [];
  const flatTunnelCycle: MazeDemoTunnelType[] = ['arch', 'octagonal', 'gothic', 'flat', 'skybridge'];
  const undergroundTunnelCycle: MazeDemoTunnelType[] = ['arch', 'gothic', 'octagonal', 'flat'];
  let flatEdgeCounter = 0;

  for (const { a, b } of roomEdges) {
    const dc = b.slotCol - a.slotCol;
    const dr = b.slotRow - a.slotRow;
    let dx = 0;
    let dz = 0;
    let dirAB: DirIdx = 0;
    let axis: 'ns' | 'ew' = 'ns';

    if (dc === 1 && dr === 0) {
      dx = 1;
      dirAB = 1;
      axis = 'ew';
    } else if (dc === -1 && dr === 0) {
      dx = -1;
      dirAB = 3;
      axis = 'ew';
    } else if (dr === 1 && dc === 0) {
      dz = 1;
      dirAB = 2;
      axis = 'ns';
    } else if (dr === -1 && dc === 0) {
      dz = -1;
      dirAB = 0;
      axis = 'ns';
    } else {
      continue;
    }

    const p0Gx = a.centerGx + dx * 2;
    const p0Gz = a.centerGz + dz * 2;
    const p1Gx = a.centerGx + dx * 3;
    const p1Gz = a.centerGz + dz * 3;
    const p2Gx = a.centerGx + dx * 4;
    const p2Gz = a.centerGz + dz * 4;

    if (a.level !== b.level) {
      // Multi-level up/down staircase passage!
      const goingUpAB = b.level > a.level;
      const upDir: DirIdx = goingUpAB ? dirAB : (((dirAB + 2) & 3) as DirIdx);
      const lowLevel = Math.min(a.level, b.level);
      const lowFloorY = lowLevel * DEMO_LEVEL_STEP;
      const stairOutdoor = a.isOutdoor || b.isOutdoor;

      // Landing 0 (adjacent to Room A)
      const land0Outdoor = a.isOutdoor && stairOutdoor;
      cells.set(cellKey(p0Gx, p0Gz), {
        gx: p0Gx,
        gz: p0Gz,
        kind: land0Outdoor ? 'outdoor' : 'corridor',
        style: a.style,
        roomId: null,
        level: a.level,
        floorY: a.floorY,
        tunnelType: land0Outdoor ? undefined : 'flat',
        axis,
      });

      // Center cell: Climbable Staircase Flight
      cells.set(cellKey(p1Gx, p1Gz), {
        gx: p1Gx,
        gz: p1Gz,
        kind: 'stair',
        style: goingUpAB ? b.style : a.style,
        roomId: null,
        level: lowLevel,
        floorY: lowFloorY,
        axis,
        stair: {
          upDir,
          rise: DEMO_LEVEL_STEP,
          outdoor: stairOutdoor,
        },
      });

      // Landing 2 (adjacent to Room B)
      const land2Outdoor = b.isOutdoor && stairOutdoor;
      cells.set(cellKey(p2Gx, p2Gz), {
        gx: p2Gx,
        gz: p2Gz,
        kind: land2Outdoor ? 'outdoor' : 'corridor',
        style: b.style,
        roomId: null,
        level: b.level,
        floorY: b.floorY,
        tunnelType: land2Outdoor ? undefined : 'flat',
        axis,
      });

      // Place a sliding hydraulic blast door on an indoor landing (skip on Hub's direct North view so stairs shine!)
      const isHubNorth =
        (a.id === hubRoom.id && dr === -1) || (b.id === hubRoom.id && dr === 1);
      if (!isHubNorth) {
        if (!land0Outdoor) {
          doors.push({
            gx: p0Gx,
            gz: p0Gz,
            axis,
            worldX: p0Gx * DEMO_CELL_SIZE,
            worldZ: p0Gz * DEMO_CELL_SIZE,
            floorY: a.floorY,
            style: a.style,
            openAmount: 0,
          });
        } else if (!land2Outdoor) {
          doors.push({
            gx: p2Gx,
            gz: p2Gz,
            axis,
            worldX: p2Gx * DEMO_CELL_SIZE,
            worldZ: p2Gz * DEMO_CELL_SIZE,
            floorY: b.floorY,
            style: b.style,
            openAmount: 0,
          });
        }
      }
    } else {
      // Same-level 3-cell tunnel showcasing all 5 tunnel types!
      let tunnelType: MazeDemoTunnelType;
      const connectsHubEast =
        (a.id === hubRoom.id && dc === 1) || (b.id === hubRoom.id && dc === -1);
      const connectsHubWest =
        (a.id === hubRoom.id && dc === -1) || (b.id === hubRoom.id && dc === 1);

      if (connectsHubEast) {
        tunnelType = 'skybridge';
      } else if (connectsHubWest) {
        tunnelType = 'octagonal';
      } else if ((a.isOutdoor || b.isOutdoor) && a.level >= 0) {
        tunnelType =
          hash2(p1Gx * 5 + 3, p1Gz * 7 + 1) < 0.68
            ? 'skybridge'
            : hash2(p1Gx + 13, p1Gz + 9) < 0.5
              ? 'arch'
              : 'gothic';
      } else if (a.level < 0) {
        tunnelType = undergroundTunnelCycle[flatEdgeCounter % undergroundTunnelCycle.length];
      } else {
        tunnelType = flatTunnelCycle[flatEdgeCounter % flatTunnelCycle.length];
      }
      flatEdgeCounter++;

      const pts: [number, number][] = [
        [p0Gx, p0Gz],
        [p1Gx, p1Gz],
        [p2Gx, p2Gz],
      ];
      for (let i = 0; i < pts.length; i++) {
        const [gx, gz] = pts[i];
        cells.set(cellKey(gx, gz), {
          gx,
          gz,
          kind: 'corridor',
          style: i === 2 ? b.style : a.style,
          roomId: null,
          level: a.level,
          floorY: a.floorY,
          tunnelType,
          axis,
        });
      }

      // Flat bulkhead corridors feature a classic hydraulic blast door in the middle cell
      if (tunnelType === 'flat') {
        doors.push({
          gx: p1Gx,
          gz: p1Gz,
          axis,
          worldX: p1Gx * DEMO_CELL_SIZE,
          worldZ: p1Gz * DEMO_CELL_SIZE,
          floorY: a.floorY,
          style: a.style,
          openAmount: 0,
        });
      }
    }
  }

  // Pick a solid (door-free) wall for every room's Interactive Effect Screen Console!
  const screenPlacements = new Map<
    string,
    { pos: THREE.Vector3; rotY: number; normal: THREE.Vector3; spawnX: number; spawnZ: number; spawnYaw: number }
  >();
  for (const room of rooms) {
    const conns = roomConnections.get(room.id)!;
    const halfRoom = DEMO_CELL_SIZE * 1.5 - 0.28;
    const screenY = room.floorY + EYE_Y + 0.65;

    let pos: THREE.Vector3;
    let rotY: number;
    let normal: THREE.Vector3;
    let spawnX = room.worldX;
    let spawnZ = room.worldZ;
    let spawnYaw = 0;

    if (!conns.has('N')) {
      pos = new THREE.Vector3(room.worldX, screenY, room.worldZ - halfRoom);
      rotY = 0;
      normal = new THREE.Vector3(0, 0, 1);
      spawnX = room.worldX;
      spawnZ = room.worldZ + 1.8;
      spawnYaw = 0;
    } else if (!conns.has('E')) {
      pos = new THREE.Vector3(room.worldX + halfRoom, screenY, room.worldZ);
      rotY = -Math.PI * 0.5;
      normal = new THREE.Vector3(-1, 0, 0);
      spawnX = room.worldX - 1.8;
      spawnZ = room.worldZ;
      spawnYaw = -Math.PI * 0.5;
    } else if (!conns.has('S')) {
      pos = new THREE.Vector3(room.worldX, screenY, room.worldZ + halfRoom);
      rotY = Math.PI;
      normal = new THREE.Vector3(0, 0, -1);
      spawnX = room.worldX;
      spawnZ = room.worldZ - 1.8;
      spawnYaw = Math.PI;
    } else if (!conns.has('W')) {
      pos = new THREE.Vector3(room.worldX - halfRoom, screenY, room.worldZ);
      rotY = Math.PI * 0.5;
      normal = new THREE.Vector3(1, 0, 0);
      spawnX = room.worldX + 1.8;
      spawnZ = room.worldZ;
      spawnYaw = Math.PI * 0.5;
    } else {
      // All 4 cardinal passages open (Central Hub): mount screen on the NE wall segment right of the North staircase
      pos = new THREE.Vector3(room.worldX + DEMO_CELL_SIZE * 0.96, screenY, room.worldZ - halfRoom);
      rotY = 0;
      normal = new THREE.Vector3(0, 0, 1);
      spawnX = room.worldX;
      spawnZ = room.worldZ + 2.4;
      spawnYaw = 0;
    }

    room.screenWorldPos.copy(pos);
    room.screenNormal.copy(normal);
    room.spawnX = spawnX;
    room.spawnZ = spawnZ;
    room.spawnYaw = spawnYaw;
    screenPlacements.set(room.id, { pos, rotY, normal, spawnX, spawnZ, spawnYaw });
  }

  // Build style materials & textures from the shared maze asset library
  const styleTextures = new Map<DoomMazeStyle, MazeStyleTextures>();
  const styleMats = new Map<
    DoomMazeStyle,
    {
      wall: THREE.MeshStandardMaterial;
      floor: THREE.MeshStandardMaterial;
      outdoorFloor: THREE.MeshStandardMaterial;
      ceiling: THREE.MeshStandardMaterial;
      door: THREE.MeshStandardMaterial;
      trim: THREE.MeshStandardMaterial;
      accentGlow: THREE.MeshBasicMaterial;
    }
  >();

  for (const style of ALL_MAZE_STYLES) {
    const tex = createMazeStyleTextures(style, maxAnisotropy);
    const pal = MAZE_STYLE_PALETTES[style];
    styleTextures.set(style, tex);
    styleMats.set(style, {
      wall: new THREE.MeshStandardMaterial({
        map: tex.wallMap,
        emissiveMap: tex.wallEmissive,
        emissive: new THREE.Color(pal.defaultPrimaryHex),
        emissiveIntensity: 0.95,
        roughness: 0.62,
        metalness: 0.28,
      }),
      floor: new THREE.MeshStandardMaterial({
        map: tex.floorMap,
        roughness: 0.48,
        metalness: 0.38,
      }),
      outdoorFloor: new THREE.MeshStandardMaterial({
        map: tex.outdoorFloorMap,
        roughness: 0.84,
        metalness: 0.08,
      }),
      ceiling: new THREE.MeshStandardMaterial({
        map: tex.ceilingMap,
        emissiveMap: tex.ceilingEmissive,
        emissive: new THREE.Color(0xdceeff),
        emissiveIntensity: 0.85,
        roughness: 0.58,
        metalness: 0.3,
      }),
      door: new THREE.MeshStandardMaterial({
        map: tex.doorMap,
        emissiveMap: tex.doorEmissive,
        emissive: new THREE.Color(pal.defaultPrimaryHex),
        emissiveIntensity: 1.0,
        roughness: 0.4,
        metalness: 0.65,
      }),
      trim: new THREE.MeshStandardMaterial({
        color: new THREE.Color(pal.wallTrim),
        roughness: 0.35,
        metalness: 0.72,
      }),
      accentGlow: new THREE.MeshBasicMaterial({
        color: new THREE.Color(pal.defaultPrimaryHex),
      }),
    });
  }

  // Atmospheric procedural Sky Dome (visible from all outdoor courtyards, outdoor stairs & glass skybridges)
  const skyGeo = new THREE.SphereGeometry(320, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: styleTextures.get(hubRoom.style)!.skyMap,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // Translucent tinted glass material for skybridge canopies
  const skybridgeGlassMat = createSkybridgeGlassMaterial();

  // Shared Geometries
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallBlockGeo = createWallBlockGeometry();
  const pillarGeo = new THREE.CylinderGeometry(0.42, 0.48, 1, 10);
  const stairFlightGeo = createStairFlightGeometry(DEMO_CELL_SIZE, DEMO_LEVEL_STEP, 8);
  const stairNoseGeo = createStairNoseGeometry(DEMO_CELL_SIZE, DEMO_LEVEL_STEP, 8);
  const stairCeilingGeo = createStairCeilingGeometry(DEMO_CELL_SIZE, DEMO_LEVEL_STEP, H_CORR);
  const stairParapetGeo = createStairParapetGeometry(DEMO_CELL_SIZE, DEMO_LEVEL_STEP, 1.35, 0.42);
  const tunnelKit = createMazeTunnelGeometryKit();

  // Per-style instance matrix buckets
  const floorMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const outdoorFloorMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const ceilMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const wallMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const pillarMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const frameMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const stairFlightMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const stairNoseMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const stairCeilingMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const stairParapetMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const accentStripMatrices = new Map<DoomMazeStyle, THREE.Matrix4[]>();
  const skybridgeGlassMatrices: THREE.Matrix4[] = [];

  const tunnelVaultMatrices = new Map<DoomMazeStyle, Record<SolidTunnelProfile, THREE.Matrix4[]>>();
  const tunnelRibMatrices = new Map<DoomMazeStyle, Record<MazeTunnelProfile, THREE.Matrix4[]>>();
  const tunnelPortalMatrices = new Map<DoomMazeStyle, Record<MazeTunnelProfile, THREE.Matrix4[]>>();

  for (const style of ALL_MAZE_STYLES) {
    floorMatrices.set(style, []);
    outdoorFloorMatrices.set(style, []);
    ceilMatrices.set(style, []);
    wallMatrices.set(style, []);
    pillarMatrices.set(style, []);
    frameMatrices.set(style, []);
    stairFlightMatrices.set(style, []);
    stairNoseMatrices.set(style, []);
    stairCeilingMatrices.set(style, []);
    stairParapetMatrices.set(style, []);
    accentStripMatrices.set(style, []);
    tunnelVaultMatrices.set(style, { arch: [], octagonal: [], gothic: [] });
    tunnelRibMatrices.set(style, { arch: [], octagonal: [], gothic: [], skybridge: [] });
    tunnelPortalMatrices.set(style, { arch: [], octagonal: [], gothic: [], skybridge: [] });
  }

  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGz = Infinity;
  let maxGz = -Infinity;
  let globalMinY = Infinity;
  for (const cell of cells.values()) {
    minGx = Math.min(minGx, cell.gx);
    maxGx = Math.max(maxGx, cell.gx);
    minGz = Math.min(minGz, cell.gz);
    maxGz = Math.max(maxGz, cell.gz);
    globalMinY = Math.min(globalMinY, cell.floorY);
  }
  const foundationY = globalMinY - 1.2;

  const pushThickWall = (
    style: DoomMazeStyle,
    cx: number,
    yBot: number,
    yTop: number,
    cz: number,
    rotY: number,
    width: number,
    thick = WALL_THICK,
  ) => {
    const h = yTop - yBot;
    if (h <= 0.05) return;
    const panels = Math.max(1, Math.ceil(h / (H_CORR + 1.4)));
    const panelH = h / panels;
    for (let p = 0; p < panels; p++) {
      _pos.set(cx, yBot + (p + 0.5) * panelH, cz);
      _euler.set(0, rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(width, panelH, thick);
      wallMatrices.get(style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    }
  };

  const pushRoofSlab = (style: DoomMazeStyle, wx: number, roofY: number, wz: number) => {
    _pos.set(wx, roofY, wz);
    _euler.set(-Math.PI * 0.5, 0, 0);
    _quat.setFromEuler(_euler);
    _scale.set(DEMO_CELL_SIZE, DEMO_CELL_SIZE, 1);
    outdoorFloorMatrices.get(style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
  };

  const sideChecks: [number, number, number, number, number][] = [
    [0, -1, 0, -DEMO_CELL_SIZE * 0.5, 0], // North wall, inward faces +Z
    [0, 1, 0, DEMO_CELL_SIZE * 0.5, Math.PI], // South wall, inward faces -Z
    [1, 0, DEMO_CELL_SIZE * 0.5, 0, -Math.PI * 0.5], // East wall, inward faces -X
    [-1, 0, -DEMO_CELL_SIZE * 0.5, 0, Math.PI * 0.5], // West wall, inward faces +X
  ];

  // Computes exact per-end wall span along the wall's tangent axis to seal outer corners
  // without overlapping collinear neighbor walls or room flanking walls at inner L-corners.
  const computeBoundaryWallSpan = (
    cell: MazeDemoCellInfo,
    dx: number,
    dz: number,
    allowOuterExtend: boolean,
  ): { width: number; shiftX: number; shiftZ: number } => {
    const tx = -dz;
    const tz = dx;
    let extNeg = 0;
    let extPos = 0;

    for (const side of [-1, 1] as const) {
      const sideNb = cells.get(cellKey(cell.gx + side * tx, cell.gz + side * tz));
      const diagNb = cells.get(cellKey(cell.gx + dx + side * tx, cell.gz + dz + side * tz));
      let ext = 0;

      if (!sideNb && !diagNb) {
        if (allowOuterExtend && dz !== 0) {
          ext = WALL_THICK;
        }
      } else if (sideNb && diagNb && !cell.roomId && diagNb.roomId !== null) {
        ext = -WALL_THICK;
      }

      if (side === -1) extNeg = ext;
      else extPos = ext;
    }

    const width = Math.max(0.2, DEMO_CELL_SIZE + extNeg + extPos);
    const centerShift = (extPos - extNeg) * 0.5;
    return {
      width,
      shiftX: tx * centerShift,
      shiftZ: tz * centerShift,
    };
  };

  const getCellCeilingH = (cell: MazeDemoCellInfo): number => {
    if (cell.kind === 'room' || cell.kind === 'hub') return H_ROOM;
    if (cell.kind === 'outdoor') return H_OUTDOOR_WALL;
    return H_CORR;
  };

  const getNeighborOpeningTopY = (nb: MazeDemoCellInfo, fromGx: number, fromGz: number): number => {
    if (nb.stair) {
      const upDx = DIR_DX[nb.stair.upDir];
      const upDz = DIR_DZ[nb.stair.upDir];
      const atTop = fromGx === nb.gx + upDx && fromGz === nb.gz + upDz;
      const edgeFloor = atTop ? nb.floorY + nb.stair.rise : nb.floorY;
      return edgeFloor + H_CORR;
    }
    return nb.floorY + getCellCeilingH(nb);
  };

  for (const cell of cells.values()) {
    const wx = cell.gx * DEMO_CELL_SIZE;
    const wz = cell.gz * DEMO_CELL_SIZE;
    const baseY = cell.floorY;

    // 1. Staircase Cell (climbable up/down flight)
    if (cell.stair) {
      const stairRotY = DIR_UP_ROT_Y[cell.stair.upDir];
      const topY = baseY + cell.stair.rise;
      _pos.set(wx, baseY, wz);
      _euler.set(0, stairRotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      const stairMat = new THREE.Matrix4().compose(_pos, _quat, _scale);

      stairFlightMatrices.get(cell.style)!.push(stairMat.clone());
      stairNoseMatrices.get(cell.style)!.push(stairMat.clone());

      if (cell.stair.outdoor) {
        stairParapetMatrices.get(cell.style)!.push(stairMat.clone());
        // Masonry substructure under elevated outdoor stairs so nothing floats
        if (baseY > foundationY + 0.1) {
          for (const [dx, dz, ox, oz, rotY] of sideChecks) {
            const nb = cells.get(cellKey(cell.gx + dx, cell.gz + dz));
            if (!nb) {
              pushThickWall(cell.style, wx + ox, foundationY, baseY, wz + oz, rotY, DEMO_CELL_SIZE);
            }
          }
        }
      } else {
        // Indoor enclosed staircase with sloped ceiling & roof deck
        stairCeilingMatrices.get(cell.style)!.push(stairMat.clone());
        const stairRoofTop = topY + H_CORR + 0.3;
        for (const [dx, dz, ox, oz, rotY] of sideChecks) {
          const nb = cells.get(cellKey(cell.gx + dx, cell.gz + dz));
          if (!nb) {
            pushThickWall(
              cell.style,
              wx + ox,
              foundationY,
              stairRoofTop,
              wz + oz,
              rotY,
              DEMO_CELL_SIZE,
            );
          } else {
            const nbTop = getNeighborOpeningTopY(nb, cell.gx, cell.gz);
            if (stairRoofTop > nbTop + 0.2) {
              pushThickWall(cell.style, wx + ox, nbTop, stairRoofTop, wz + oz, rotY, DEMO_CELL_SIZE);
            }
          }
        }
        pushRoofSlab(cell.style, wx, stairRoofTop, wz);

        // Overhead glowing light bar centered in stairwell
        const isNs = cell.stair.upDir === 0 || cell.stair.upDir === 2;
        _pos.set(wx, baseY + cell.stair.rise * 0.5 + H_CORR - 0.18, wz);
        _quat.identity();
        _scale.set(isNs ? 2.1 : 0.45, 0.14, isNs ? 0.45 : 2.1);
        accentStripMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
      }
      continue;
    }

    // 2. Floor tile (outdoor pavers vs indoor metal deck)
    _pos.set(wx, baseY, wz);
    _euler.set(-Math.PI * 0.5, 0, 0);
    _quat.setFromEuler(_euler);
    _scale.set(DEMO_CELL_SIZE, DEMO_CELL_SIZE, 1);
    if (cell.kind === 'outdoor') {
      outdoorFloorMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    } else {
      floorMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    }

    // 3. Shaped Tunnels (Barrel-Vault Arch, Octagonal Conduit, Gothic Arch, Glass Skybridge)
    const tType = cell.tunnelType;
    if (cell.kind === 'corridor' && tType && tType !== 'flat' && cell.axis) {
      const rotY = cell.axis === 'ns' ? 0 : Math.PI * 0.5;
      const ends =
        cell.axis === 'ns'
          ? [
              { dx: 0, dz: -1 },
              { dx: 0, dz: 1 },
            ]
          : [
              { dx: -1, dz: 0 },
              { dx: 1, dz: 0 },
            ];

      if (tType === 'skybridge') {
        // Glass canopy overhead
        _pos.set(wx, baseY, wz);
        _euler.set(0, rotY, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        skybridgeGlassMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

        // Curved structural arch ribs overhead against the open sky
        for (const offset of [-DEMO_CELL_SIZE * 0.25, DEMO_CELL_SIZE * 0.25]) {
          _pos.set(
            cell.axis === 'ew' ? wx + offset : wx,
            baseY,
            cell.axis === 'ns' ? wz + offset : wz,
          );
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          tunnelRibMatrices
            .get(cell.style)!
            .skybridge.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
        }

        // Low waist-high armored side parapets + glowing handrail strips + foundation walls
        for (const [dx, dz, ox, oz, wRotY] of sideChecks) {
          if (!cells.has(cellKey(cell.gx + dx, cell.gz + dz))) {
            const span = computeBoundaryWallSpan(cell, dx, dz, false);
            pushThickWall(
              cell.style,
              wx + ox + span.shiftX,
              baseY,
              baseY + SKYBRIDGE_PARAPET_H,
              wz + oz + span.shiftZ,
              wRotY,
              span.width,
              0.44,
            );
            if (baseY > foundationY + 0.1) {
              pushThickWall(
                cell.style,
                wx + ox + span.shiftX,
                foundationY,
                baseY,
                wz + oz + span.shiftZ,
                wRotY,
                span.width,
                0.44,
              );
            }
            // Glowing handrail accent along top of parapet
            const alongX = dz !== 0;
            const railLen = Math.max(0.2, span.width - 0.2);
            _pos.set(
              wx + ox + span.shiftX - dx * 0.18,
              baseY + SKYBRIDGE_PARAPET_H + 0.06,
              wz + oz + span.shiftZ - dz * 0.18,
            );
            _quat.identity();
            _scale.set(alongX ? railLen : 0.1, 0.08, alongX ? 0.1 : railLen);
            accentStripMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
          }
        }

        // Arched bulkhead portal caps where skybridge meets rooms
        for (const end of ends) {
          const nb = cells.get(cellKey(cell.gx + end.dx, cell.gz + end.dz));
          if (!nb || nb.tunnelType !== 'skybridge') {
            _pos.set(wx + end.dx * DEMO_CELL_SIZE * 0.5, baseY, wz + end.dz * DEMO_CELL_SIZE * 0.5);
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            tunnelPortalMatrices
              .get(cell.style)!
              .skybridge.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
          }
        }
      } else {
        // Solid profiled tunnel (arch | octagonal | gothic)
        const prof: SolidTunnelProfile = tType;
        _pos.set(wx, baseY, wz);
        _euler.set(0, rotY, 0);
        _quat.setFromEuler(_euler);
        _scale.set(MAZE_TUNNEL_WIDTH_SCALE, 1, 1);
        tunnelVaultMatrices
          .get(cell.style)!
          [prof].push(new THREE.Matrix4().compose(_pos, _quat, _scale));

        // Two structural interior ribs per cell
        for (const offset of [-DEMO_CELL_SIZE * 0.25, DEMO_CELL_SIZE * 0.25]) {
          _pos.set(
            cell.axis === 'ew' ? wx + offset : wx,
            baseY,
            cell.axis === 'ns' ? wz + offset : wz,
          );
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(MAZE_TUNNEL_WIDTH_SCALE, 1, 1);
          tunnelRibMatrices
            .get(cell.style)!
            [prof].push(new THREE.Matrix4().compose(_pos, _quat, _scale));
        }

        // Crown light strip along tunnel apex
        const apexY = prof === 'gothic' ? baseY + H_CORR - 0.28 : baseY + H_CORR - 0.16;
        _pos.set(wx, apexY, wz);
        _quat.identity();
        _scale.set(cell.axis === 'ns' ? 0.42 : 3.2, 0.12, cell.axis === 'ns' ? 3.2 : 0.42);
        accentStripMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

        // Matching portal bulkhead caps at ends meeting a room or other passage
        for (const end of ends) {
          const nb = cells.get(cellKey(cell.gx + end.dx, cell.gz + end.dz));
          if (!nb || nb.tunnelType !== prof) {
            _pos.set(wx + end.dx * DEMO_CELL_SIZE * 0.5, baseY, wz + end.dz * DEMO_CELL_SIZE * 0.5);
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            tunnelPortalMatrices
              .get(cell.style)!
              [prof].push(new THREE.Matrix4().compose(_pos, _quat, _scale));
          }
        }

        // Solid exterior shell & roof so tunnels look architectural from outdoor courtyards
        const extTop = baseY + H_CORR + 0.3;
        for (const [dx, dz, ox, oz, wRotY] of sideChecks) {
          if (!cells.has(cellKey(cell.gx + dx, cell.gz + dz))) {
            const span = computeBoundaryWallSpan(cell, dx, dz, false);
            pushThickWall(
              cell.style,
              wx + ox + dx * 0.04 + span.shiftX,
              foundationY,
              extTop,
              wz + oz + dz * 0.04 + span.shiftZ,
              wRotY,
              span.width,
            );
          }
        }
        pushRoofSlab(cell.style, wx, extTop, wz);
      }
      continue;
    }

    // 4. Indoor Ceiling + Exterior Roof Slab (ONLY indoor non-tunnel cells; outdoor cells stay open to sky!)
    const h = getCellCeilingH(cell);
    const myTop = baseY + h;
    if (cell.kind !== 'outdoor') {
      _pos.set(wx, myTop, wz);
      _euler.set(Math.PI * 0.5, 0, 0);
      _quat.setFromEuler(_euler);
      _scale.set(DEMO_CELL_SIZE, DEMO_CELL_SIZE, 1);
      ceilMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

      pushRoofSlab(cell.style, wx, myTop + 0.3, wz);
    }

    // 5. Solid Thick Boundary Walls & Upper Transom Headers
    const wallTop = cell.kind !== 'outdoor' ? myTop + 0.3 : myTop;
    for (const [dx, dz, ox, oz, rotY] of sideChecks) {
      const nb = cells.get(cellKey(cell.gx + dx, cell.gz + dz));
      if (!nb) {
        const span = computeBoundaryWallSpan(cell, dx, dz, true);
        pushThickWall(
          cell.style,
          wx + ox + span.shiftX,
          foundationY,
          wallTop,
          wz + oz + span.shiftZ,
          rotY,
          span.width,
        );

        // Glowing trim strip along top of outdoor courtyard parapet walls
        if (cell.kind === 'outdoor') {
          const alongX = dz !== 0;
          const trimLen = Math.max(0.2, span.width - 0.6);
          _pos.set(wx + ox + span.shiftX - dx * 0.04, myTop + 0.08, wz + oz + span.shiftZ - dz * 0.04);
          _quat.identity();
          _scale.set(alongX ? trimLen : 0.14, 0.1, alongX ? 0.14 : trimLen);
          accentStripMatrices.get(cell.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
        }
      } else {
        // Transom header above lower openings (e.g., tall 8.4m room meeting 5.4m corridor/tunnel/stair)
        const nbOpenTop = getNeighborOpeningTopY(nb, cell.gx, cell.gz);
        if (cell.kind !== 'outdoor' && myTop > nbOpenTop + 0.15) {
          pushThickWall(cell.style, wx + ox, nbOpenTop, wallTop, wz + oz, rotY, DEMO_CELL_SIZE);
        }
      }
    }
  }

  // Corner architectural pillars inside every room (outdoor rooms get illuminated obelisk corner columns)
  for (const room of rooms) {
    const cornerOff = DEMO_CELL_SIZE * 1.32;
    const pillarH = room.isOutdoor ? H_OUTDOOR_WALL + 0.8 : H_ROOM - 0.02;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = room.worldX + sx * cornerOff;
        const pz = room.worldZ + sz * cornerOff;
        _pos.set(px, room.floorY + pillarH * 0.5, pz);
        _quat.identity();
        _scale.set(1, pillarH, 1);
        pillarMatrices.get(room.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

        if (room.isOutdoor) {
          _pos.set(px, room.floorY + pillarH + 0.22, pz);
          _quat.identity();
          _scale.set(0.68, 0.34, 0.68);
          accentStripMatrices.get(room.style)!.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
        }
      }
    }
  }

  // Door frames (positioned at each door's elevation floorY)
  const jambH = DOOR_LINTEL_BOTTOM - 0.008;
  const lintelSpan = DEMO_CELL_SIZE - DOOR_WALL_CLEAR * 2;
  const halfSpan = DEMO_CELL_SIZE * 0.5 - DOOR_WALL_CLEAR - DOOR_JAMB_W * 0.5;

  for (const door of doors) {
    const jambCenterY = door.floorY + 0.004 + jambH * 0.5;
    const lintelCenterY = door.floorY + DOOR_LINTEL_BOTTOM + DOOR_LINTEL_H * 0.5;
    _quat.identity();
    if (door.axis === 'ns') {
      _scale.set(DOOR_JAMB_W, jambH, DOOR_JAMB_DEPTH);
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX - halfSpan, jambCenterY, door.worldZ), _quat, _scale));
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX + halfSpan, jambCenterY, door.worldZ), _quat, _scale));
      _scale.set(lintelSpan, DOOR_LINTEL_H, DOOR_LINTEL_DEPTH);
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX, lintelCenterY, door.worldZ), _quat, _scale));
    } else {
      _scale.set(DOOR_JAMB_DEPTH, jambH, DOOR_JAMB_W);
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX, jambCenterY, door.worldZ - halfSpan), _quat, _scale));
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX, jambCenterY, door.worldZ + halfSpan), _quat, _scale));
      _scale.set(DOOR_LINTEL_DEPTH, DOOR_LINTEL_H, lintelSpan);
      frameMatrices
        .get(door.style)!
        .push(new THREE.Matrix4().compose(_pos.set(door.worldX, lintelCenterY, door.worldZ), _quat, _scale));
    }
  }

  // Build InstancedMeshes
  const staticMeshes: THREE.InstancedMesh[] = [];
  const doorSlabMeshes = new Map<DoomMazeStyle, THREE.InstancedMesh>();

  const buildInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    renderOrder = 0,
  ) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) {
      im.setMatrixAt(i, mats[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    if (renderOrder !== 0) im.renderOrder = renderOrder;
    group.add(im);
    staticMeshes.push(im);
  };

  for (const style of ALL_MAZE_STYLES) {
    const mats = styleMats.get(style)!;
    buildInstanced(unitPlaneGeo, mats.floor, floorMatrices.get(style)!);
    buildInstanced(unitPlaneGeo, mats.outdoorFloor, outdoorFloorMatrices.get(style)!);
    buildInstanced(unitPlaneGeo, mats.ceiling, ceilMatrices.get(style)!);
    buildInstanced(wallBlockGeo, mats.wall, wallMatrices.get(style)!);
    buildInstanced(pillarGeo, mats.trim, pillarMatrices.get(style)!);
    buildInstanced(unitBoxGeo, mats.trim, frameMatrices.get(style)!);
    buildInstanced(stairFlightGeo, mats.floor, stairFlightMatrices.get(style)!);
    buildInstanced(stairNoseGeo, mats.accentGlow, stairNoseMatrices.get(style)!);
    buildInstanced(stairCeilingGeo, mats.ceiling, stairCeilingMatrices.get(style)!);
    buildInstanced(stairParapetGeo, mats.wall, stairParapetMatrices.get(style)!);
    buildInstanced(unitBoxGeo, mats.accentGlow, accentStripMatrices.get(style)!);

    for (const prof of SOLID_TUNNEL_PROFILES) {
      buildInstanced(tunnelKit.vaults[prof], mats.wall, tunnelVaultMatrices.get(style)![prof]);
      buildInstanced(tunnelKit.ribs[prof], mats.trim, tunnelRibMatrices.get(style)![prof]);
      buildInstanced(tunnelKit.portals[prof], mats.trim, tunnelPortalMatrices.get(style)![prof]);
    }
    buildInstanced(tunnelKit.ribs.skybridge, mats.trim, tunnelRibMatrices.get(style)!.skybridge);
    buildInstanced(
      tunnelKit.portals.skybridge,
      mats.trim,
      tunnelPortalMatrices.get(style)!.skybridge,
    );

    const doorCountForStyle = doors.filter((d) => d.style === style).length;
    if (doorCountForStyle > 0) {
      const slabMesh = new THREE.InstancedMesh(unitBoxGeo, mats.door, doorCountForStyle);
      slabMesh.frustumCulled = false;
      slabMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(slabMesh);
      doorSlabMeshes.set(style, slabMesh);
    }
  }

  // Translucent skybridge glass canopy mesh (rendered after opaque architecture)
  buildInstanced(tunnelKit.skybridgeCanopy, skybridgeGlassMat, skybridgeGlassMatrices, 4);

  // Door lintel beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
  const doorBeaconMesh = new THREE.InstancedMesh(
    unitBoxGeo,
    beaconMat,
    Math.max(1, doors.length * 2),
  );
  doorBeaconMesh.frustumCulled = false;
  doorBeaconMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < Math.max(1, doors.length * 2); i++) {
    doorBeaconMesh.setColorAt(i, new THREE.Color(0x38e8ff));
  }
  group.add(doorBeaconMesh);

  // Build composite 3D Interactive Effect Screen Consoles in every room!
  const screenBezelMat = new THREE.MeshStandardMaterial({
    color: 0x101725,
    roughness: 0.32,
    metalness: 0.82,
  });
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x1a2335,
    roughness: 0.44,
    metalness: 0.65,
  });
  const screenPlaneGeo = new THREE.PlaneGeometry(5.1, 2.86);
  const bezelBoxGeo = new THREE.BoxGeometry(5.55, 3.28, 0.34);
  const frameStripGeo = new THREE.BoxGeometry(5.68, 3.4, 0.14);
  const canopyHoodGeo = new THREE.BoxGeometry(5.9, 0.18, 1.45);
  const podiumBaseGeo = new THREE.BoxGeometry(2.2, 1.05, 0.9);
  const podiumDeskGeo = new THREE.BoxGeometry(2.35, 0.14, 1.05);
  const deskGlowGeo = new THREE.BoxGeometry(1.7, 0.05, 0.42);

  const screenEntries: ScreenCanvasEntry[] = [];
  const screenHitMeshes: THREE.Mesh[] = [];
  const screenMaterials: THREE.Material[] = [];

  const zeroMetrics: AudioMetrics = {
    bassEnergy: 0.25,
    midEnergy: 0.2,
    highEnergy: 0.15,
    overallEnergy: 0.22,
    rollingBassAvg: 0.22,
  };

  for (const room of rooms) {
    const placement = screenPlacements.get(room.id)!;
    const consoleGroup = new THREE.Group();
    consoleGroup.position.copy(placement.pos);
    consoleGroup.rotation.y = placement.rotY;

    // 1. Armored bezel housing
    const bezel = new THREE.Mesh(bezelBoxGeo, screenBezelMat);
    bezel.position.set(0, 0, -0.05);
    consoleGroup.add(bezel);

    // 2. Illuminated accent surround frame
    const frameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(room.accentHex) });
    screenMaterials.push(frameMat);
    const frame = new THREE.Mesh(frameStripGeo, frameMat);
    frame.position.set(0, 0, -0.14);
    consoleGroup.add(frame);

    // 2b. Weatherproof overhanging visor hood on outdoor courtyard kiosks
    if (room.isOutdoor) {
      const hood = new THREE.Mesh(canopyHoodGeo, screenBezelMat);
      hood.position.set(0, 1.76, 0.42);
      hood.rotation.x = 0.12;
      consoleGroup.add(hood);
    }

    // 3. Procedural animated display screen
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext('2d')!;
    drawRoomScreenCanvas(ctx, room, 0, zeroMetrics, false);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.anisotropy = maxAnisotropy;

    const screenMat = new THREE.MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    screenMaterials.push(screenMat);

    const screenMesh = new THREE.Mesh(screenPlaneGeo, screenMat);
    screenMesh.position.set(0, 0, 0.14);
    screenMesh.userData.demoRoom = room;
    consoleGroup.add(screenMesh);
    screenHitMeshes.push(screenMesh);

    // 4. Grounded floor control podium directly beneath screen (relative to room.floorY)
    const floorOffsetY = room.floorY - placement.pos.y;
    const podiumBase = new THREE.Mesh(podiumBaseGeo, podiumMat);
    podiumBase.position.set(0, floorOffsetY + 0.525, 1.05);
    consoleGroup.add(podiumBase);

    const podiumDesk = new THREE.Mesh(podiumDeskGeo, screenBezelMat);
    podiumDesk.position.set(0, floorOffsetY + 1.08, 1.08);
    podiumDesk.rotation.x = 0.26;
    consoleGroup.add(podiumDesk);

    const deskGlow = new THREE.Mesh(deskGlowGeo, frameMat);
    deskGlow.position.set(0, floorOffsetY + 1.15, 1.08);
    deskGlow.rotation.x = 0.26;
    consoleGroup.add(deskGlow);

    group.add(consoleGroup);
    screenEntries.push({
      room,
      canvas,
      ctx,
      texture,
      screenMesh,
      frameMat,
      lastRedrawAt: -10,
    });
  }

  // Player state (starts in the Central Hub facing North toward the elevated upper-terrace stairs)
  let playerX = hubRoom.spawnX;
  let playerFloorY = hubRoom.floorY;
  let playerZ = hubRoom.spawnZ;
  let playerYaw = hubRoom.spawnYaw;
  let playerPitch = 0;
  let walkBobPhase = 0;
  let smoothedBobY = 0;
  let smoothedOutdoorMix = 0;
  let activeStyle: DoomMazeStyle = hubRoom.style;
  let activeSkyStyle: DoomMazeStyle = hubRoom.style;
  const visitedRoomIds = new Set<string>([hubRoom.id]);

  // Smooth continuous floor height sampling across rooms, corridors, and sloped staircases
  const getFloorHeightAt = (x: number, z: number, fallbackY: number): number => {
    const gx = Math.round(x / DEMO_CELL_SIZE);
    const gz = Math.round(z / DEMO_CELL_SIZE);
    const cell = cells.get(cellKey(gx, gz));
    if (!cell) return fallbackY;
    if (!cell.stair) return cell.floorY;

    const wx = cell.gx * DEMO_CELL_SIZE;
    const wz = cell.gz * DEMO_CELL_SIZE;
    const localX = x - wx;
    const localZ = z - wz;
    const upDir = cell.stair.upDir;
    const along = localX * DIR_DX[upDir] + localZ * DIR_DZ[upDir];
    const t = THREE.MathUtils.clamp((along + DEMO_CELL_SIZE * 0.5) / DEMO_CELL_SIZE, 0, 1);
    return cell.floorY + t * cell.stair.rise;
  };

  // Helper: check if circle (x, z, PLAYER_RADIUS) stays inside walkable grid cells
  const canStandAt = (x: number, z: number): boolean => {
    const r = PLAYER_RADIUS;
    const samples: [number, number][] = [
      [x - r, z - r],
      [x + r, z - r],
      [x - r, z + r],
      [x + r, z + r],
      [x, z - r],
      [x, z + r],
      [x - r, z],
      [x + r, z],
    ];
    for (const [sx, sz] of samples) {
      const gx = Math.round(sx / DEMO_CELL_SIZE);
      const gz = Math.round(sz / DEMO_CELL_SIZE);
      if (!cells.has(cellKey(gx, gz))) {
        return false;
      }
    }
    return true;
  };

  const mapSnapshot: MazeDemoMapSnapshot = {
    minGx,
    maxGx,
    minGz,
    maxGz,
    cells: Array.from(cells.values()),
    rooms,
    doors: doors.map((d) => ({ gx: d.gx, gz: d.gz, axis: d.axis })),
  };

  return {
    group,
    mapSnapshot,
    rooms,
    screenHitMeshes,

    getPlayerState() {
      return { x: playerX, y: playerFloorY, z: playerZ, yaw: playerYaw, pitch: playerPitch };
    },

    rotateLook(deltaYaw: number, deltaPitch: number) {
      playerYaw += deltaYaw;
      playerPitch = THREE.MathUtils.clamp(playerPitch + deltaPitch, -0.82, 0.82);
    },

    teleportToRoom(roomId: string) {
      const room = rooms.find((r) => r.id === roomId);
      if (!room) return;
      playerX = room.spawnX;
      playerFloorY = room.floorY;
      playerZ = room.spawnZ;
      playerYaw = room.spawnYaw;
      playerPitch = 0;
      visitedRoomIds.add(room.id);
    },

    resetToHub() {
      playerX = hubRoom.spawnX;
      playerFloorY = hubRoom.floorY;
      playerZ = hubRoom.spawnZ;
      playerYaw = hubRoom.spawnYaw;
      playerPitch = 0;
    },

    pickScreenFromRay(raycaster: THREE.Raycaster, maxDistance = 16): MazeDemoRoomInfo | null {
      const hits = raycaster.intersectObjects(screenHitMeshes, false);
      if (hits.length === 0 || hits[0].distance > maxDistance) return null;
      return (hits[0].object.userData.demoRoom as MazeDemoRoomInfo | undefined) ?? null;
    },

    update({ camera, delta, elapsed, input, metrics, controlsEnabled, sceneFog }): MazeDemoHudState {
      const dt = Math.min(Math.max(delta, 0.001), 0.08);

      // Keyboard yaw turning (ArrowLeft / ArrowRight)
      if (controlsEnabled) {
        const turnSpeed = 2.15;
        if (input.turnLeft) playerYaw += turnSpeed * dt;
        if (input.turnRight) playerYaw -= turnSpeed * dt;
      }

      // WASD horizontal movement with smooth wall sliding
      _fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      _right.set(Math.cos(playerYaw), 0, -Math.sin(playerYaw));
      _move.set(0, 0, 0);

      if (controlsEnabled) {
        if (input.forward) _move.add(_fwd);
        if (input.backward) _move.sub(_fwd);
        if (input.right) _move.add(_right);
        if (input.left) _move.sub(_right);
      }

      let isMoving = false;
      if (_move.lengthSq() > 1e-4) {
        isMoving = true;
        _move.normalize();
        const moveSpeed = input.sprint ? 17.2 : 10.6;
        const stepX = _move.x * moveSpeed * dt;
        const stepZ = _move.z * moveSpeed * dt;

        if (canStandAt(playerX + stepX, playerZ)) {
          playerX += stepX;
        }
        if (canStandAt(playerX, playerZ + stepZ)) {
          playerZ += stepZ;
        }
        walkBobPhase += moveSpeed * dt * 0.82;
      }

      // Smooth vertical elevation climbing / descending across stairs and terraces
      const targetFloorY = getFloorHeightAt(playerX, playerZ, playerFloorY);
      playerFloorY = THREE.MathUtils.damp(playerFloorY, targetFloorY, 18, dt);

      const targetBobY = isMoving ? Math.sin(walkBobPhase * 2) * 0.1 : 0;
      smoothedBobY = THREE.MathUtils.damp(smoothedBobY, targetBobY, 14, dt);

      const eyeWorldY = playerFloorY + EYE_Y + smoothedBobY;
      camera.position.set(playerX, eyeWorldY, playerZ);
      _euler.set(playerPitch, playerYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(_euler);

      // Keep sky dome centered on player so the horizon and distant mountain range stay grounded
      skyMesh.position.set(playerX, playerFloorY, playerZ);

      // Determine current cell, room, elevation level, outdoor state & tunnel type
      const curGx = Math.round(playerX / DEMO_CELL_SIZE);
      const curGz = Math.round(playerZ / DEMO_CELL_SIZE);
      const curCell = cells.get(cellKey(curGx, curGz));
      let currentRoom: MazeDemoRoomInfo | null = null;
      let isOutdoor = false;
      let activeTunnelType: MazeDemoTunnelType | null = null;
      let zoneLabel = 'Exhibition Corridor';

      if (curCell) {
        activeStyle = curCell.style;
        if (curCell.roomId) {
          currentRoom = rooms.find((r) => r.id === curCell.roomId) ?? null;
          if (currentRoom) {
            visitedRoomIds.add(currentRoom.id);
            isOutdoor = currentRoom.isOutdoor;
            zoneLabel = currentRoom.isOutdoor ? 'Outdoor Courtyard' : currentRoom.category;
          }
        } else if (curCell.kind === 'stair' && curCell.stair) {
          isOutdoor = curCell.stair.outdoor;
          zoneLabel = curCell.stair.outdoor ? 'Open-Air Staircase' : 'Indoor Staircase';
        } else if (curCell.kind === 'outdoor') {
          isOutdoor = true;
          zoneLabel = 'Outdoor Terrace';
        } else if (curCell.tunnelType) {
          activeTunnelType = curCell.tunnelType;
          isOutdoor = curCell.tunnelType === 'skybridge';
          zoneLabel = TUNNEL_TYPE_LABELS[curCell.tunnelType];
        }
      }

      const playerLevel = Math.round(playerFloorY / DEMO_LEVEL_STEP);

      // Update sky dome texture when crossing into a new style wing
      if (activeStyle !== activeSkyStyle) {
        activeSkyStyle = activeStyle;
        skyMat.map = styleTextures.get(activeStyle)!.skyMap;
        skyMat.needsUpdate = true;
      }

      // Smoothly transition atmosphere between cozy indoor lighting and crisp open-sky outdoor vistas
      const targetOutdoorMix = isOutdoor ? (activeTunnelType === 'skybridge' ? 0.72 : 1) : 0;
      smoothedOutdoorMix = THREE.MathUtils.damp(smoothedOutdoorMix, targetOutdoorMix, 4.5, dt);

      const pal = MAZE_STYLE_PALETTES[activeStyle];
      const blend = 1 - Math.exp(-4.2 * dt);
      _skyTarget.setHex(pal.hemiSkyHex);
      _groundTarget.setHex(pal.hemiGroundHex);
      _torchTarget.setHex(pal.torchHex);
      hemiLight.color.lerp(_skyTarget, blend);
      hemiLight.groundColor.lerp(_groundTarget, blend);
      hemiLight.intensity = THREE.MathUtils.lerp(0.95, 1.42, smoothedOutdoorMix);
      keyLight.intensity = THREE.MathUtils.lerp(1.05, 1.55, smoothedOutdoorMix);
      keyLight.position.set(playerX + 32, playerFloorY + 64, playerZ + 22);

      torchLight.color.lerp(_torchTarget, blend);
      torchLight.position.set(playerX, eyeWorldY + 0.45, playerZ);
      torchLight.intensity =
        THREE.MathUtils.lerp(3.4, 1.55, smoothedOutdoorMix) + metrics.bassEnergy * 1.0;

      if (sceneFog) {
        _fogTarget.setHex(smoothedOutdoorMix > 0.4 ? pal.outdoorFogHex : pal.fogHex);
        sceneFog.color.lerp(_fogTarget, blend);
        sceneFog.density = THREE.MathUtils.lerp(0.0145, 0.0062, smoothedOutdoorMix);
      }

      // Animate hydraulic sliding doors when player approaches (at matching floor elevation)
      const slabSpan = DEMO_CELL_SIZE - (DOOR_WALL_CLEAR + DOOR_JAMB_W) * 2 + 0.06;
      const slabMaxH = DOOR_LINTEL_BOTTOM - 0.016;
      const beaconOffset = DOOR_LINTEL_DEPTH * 0.5 + 0.045;
      const styleCounts: Record<DoomMazeStyle, number> = {
        techbase: 0,
        cyberlabyrinth: 0,
        hellstone: 0,
        catacomb: 0,
      };
      let beaconIdx = 0;

      for (const door of doors) {
        const dist = Math.hypot(
          door.worldX - playerX,
          door.worldZ - playerZ,
          (door.floorY - playerFloorY) * 1.5,
        );
        const targetOpen = dist < DEMO_CELL_SIZE * 1.55 ? 1 : 0;
        door.openAmount = THREE.MathUtils.damp(
          door.openAmount,
          targetOpen,
          targetOpen > door.openAmount ? 8.5 : 3.8,
          dt,
        );

        const { visibleH, centerY: slabCenterY } = computeDoorRetractTransform(
          door.floorY,
          slabMaxH,
          door.openAmount,
          0.012,
        );
        const slabMesh = doorSlabMeshes.get(door.style);
        if (slabMesh) {
          _pos.set(door.worldX, slabCenterY, door.worldZ);
          _quat.identity();
          if (door.axis === 'ns') {
            _scale.set(slabSpan, visibleH, 0.52);
          } else {
            _scale.set(0.52, visibleH, slabSpan);
          }
          _mat.compose(_pos, _quat, _scale);
          slabMesh.setMatrixAt(styleCounts[door.style]++, _mat);
        }

        const beaconY = door.floorY + DOOR_LINTEL_BOTTOM + DOOR_LINTEL_H * 0.5;
        const beaconCol =
          door.openAmount > 0.25 ? 0x34d399 : MAZE_STYLE_PALETTES[door.style].defaultPrimaryHex;
        _fogTarget.setHex(beaconCol);
        for (const side of [-1, 1]) {
          if (door.axis === 'ns') {
            _pos.set(door.worldX, beaconY, door.worldZ + side * beaconOffset);
            _scale.set(2.3, 0.16, 0.08);
          } else {
            _pos.set(door.worldX + side * beaconOffset, beaconY, door.worldZ);
            _scale.set(0.08, 0.16, 2.3);
          }
          _quat.identity();
          _mat.compose(_pos, _quat, _scale);
          doorBeaconMesh.setMatrixAt(beaconIdx, _mat);
          doorBeaconMesh.setColorAt(beaconIdx, _fogTarget);
          beaconIdx++;
        }
      }

      for (const [style, slabMesh] of doorSlabMeshes.entries()) {
        slabMesh.count = styleCounts[style];
        slabMesh.instanceMatrix.needsUpdate = true;
      }
      doorBeaconMesh.count = beaconIdx;
      doorBeaconMesh.instanceMatrix.needsUpdate = true;
      if (doorBeaconMesh.instanceColor) doorBeaconMesh.instanceColor.needsUpdate = true;

      // Find nearest interactive effect screen within 3D interaction range & view cone
      let targetScreenRoom: MazeDemoRoomInfo | null = null;
      let targetScreenDistance = Infinity;
      for (const entry of screenEntries) {
        const dx = entry.room.screenWorldPos.x - playerX;
        const dy = entry.room.floorY - playerFloorY;
        const dz = entry.room.screenWorldPos.z - playerZ;
        const dist = Math.hypot(dx, dy, dz);

        if (entry.room.effectKey && Math.abs(dy) < 2.2 && dist < 11.5) {
          _toScreen.set(dx, 0, dz).normalize();
          const lookDot = _toScreen.dot(_fwd);
          if (lookDot > 0.42 && dist < targetScreenDistance) {
            targetScreenDistance = dist;
            targetScreenRoom = entry.room;
          }
        }
      }

      // Redraw nearby screens smoothly (~18fps for nearby screens)
      for (const entry of screenEntries) {
        const dist = Math.hypot(
          entry.room.screenWorldPos.x - playerX,
          entry.room.floorY - playerFloorY,
          entry.room.screenWorldPos.z - playerZ,
        );
        const isHighlighted = targetScreenRoom?.id === entry.room.id;
        entry.frameMat.color.set(isHighlighted ? '#ffffff' : entry.room.accentHex);

        if (dist < 34 && elapsed - entry.lastRedrawAt >= (isHighlighted ? 0.045 : 0.12)) {
          entry.lastRedrawAt = elapsed;
          drawRoomScreenCanvas(entry.ctx, entry.room, elapsed, metrics, isHighlighted);
          entry.texture.needsUpdate = true;
        }
      }

      return {
        playerX,
        playerY: playerFloorY,
        playerZ,
        playerYaw,
        playerLevel,
        isOutdoor,
        zoneLabel,
        activeTunnelType,
        currentRoom,
        targetScreenRoom,
        targetScreenDistance,
        visitedRoomIds: Array.from(visitedRoomIds),
      };
    },

    dispose() {
      for (const tex of styleTextures.values()) tex.dispose();
      for (const mats of styleMats.values()) {
        mats.wall.dispose();
        mats.floor.dispose();
        mats.outdoorFloor.dispose();
        mats.ceiling.dispose();
        mats.door.dispose();
        mats.trim.dispose();
        mats.accentGlow.dispose();
      }
      for (const entry of screenEntries) {
        entry.texture.dispose();
      }
      for (const m of screenMaterials) m.dispose();
      skyMat.dispose();
      skyGeo.dispose();
      skybridgeGlassMat.dispose();
      screenBezelMat.dispose();
      podiumMat.dispose();
      beaconMat.dispose();
      unitPlaneGeo.dispose();
      unitBoxGeo.dispose();
      wallBlockGeo.dispose();
      pillarGeo.dispose();
      stairFlightGeo.dispose();
      stairNoseGeo.dispose();
      stairCeilingGeo.dispose();
      stairParapetGeo.dispose();
      tunnelKit.dispose();
      screenPlaneGeo.dispose();
      bezelBoxGeo.dispose();
      frameStripGeo.dispose();
      canopyHoodGeo.dispose();
      podiumBaseGeo.dispose();
      podiumDeskGeo.dispose();
      deskGlowGeo.dispose();
      scene.remove(group);
    },
  };
}
