import * as THREE from 'three';
import type {
  AudioMetrics,
  DoomMazeStyle,
  DoomMazeWallLightMode,
  PaletteConfig,
} from '../types/visualizer';
import {
  createDoomWallScreenSystem,
  DOOM_WALL_SCREEN_KINDS,
  type DoomWallScreenKind,
} from './doomWallScreenSystem';
import {
  createCeilingCoveGeometry,
  createCornerFilletGeometry,
  createStairCeilingGeometry,
  createStairFlightGeometry,
  createStairNoseGeometry,
  createStairParapetGeometry,
  createWallBlockGeometry,
  type MazeTunnelProfile,
} from './doomMazeCurves';
import {
  ALL_MAZE_STYLES,
  ALL_TUNNEL_PROFILES,
  MAZE_CELL_SIZE,
  MAZE_CORR_HEIGHT,
  MAZE_EYE_Y,
  MAZE_LEVEL_STEP,
  MAZE_SKYBRIDGE_PARAPET_H,
  MAZE_STYLE_PALETTES,
  MAZE_TUNNEL_WIDTH_SCALE,
  MAZE_WALL_THICK,
  SOLID_TUNNEL_PROFILES,
  computeDoorRetractTransform,
  createMazeStyleTextures,
  createMazeTunnelGeometryKit,
  createSkybridgeGlassMaterial,
  type MazeStyleTextures,
  type SolidTunnelProfile,
} from './mazeSharedAssets';

export interface DoomMazeUpdateParams {
  enabled: boolean;
  camera: THREE.PerspectiveCamera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  isPlaying?: boolean;
  frequencyData?: Uint8Array;
  timeDomainData?: Uint8Array;
  leftTimeDomainData?: Float32Array;
  rightTimeDomainData?: Float32Array;
  style?: DoomMazeStyle;
  speed?: number;
  doorFrequency?: number;
  roomRatio?: number;
  outdoorRatio?: number;
  headBob?: number;
  headBobEnabled?: boolean;
  headBobBeatSync?: boolean;
  beatPosition?: number;
  beatEnv?: number;
  audioPulse?: number;
  seed?: number;
  primaryColor?: string;
  accentColor?: string;
  wallScreenFrequency?: number;
  wallSpectrum?: boolean;
  wallVuMeters?: boolean;
  wallWaveform?: boolean;
  wallScroller?: boolean;
  wallScrollerText?: string;
  wallLightMode?: DoomMazeWallLightMode;
  wallLightRate?: number;
  wallColorCycle?: boolean;
  wallColorCycleSpeed?: number;
  intensity?: number;
  reactivity?: number;
  renderOrder?: number;
  depthTest?: boolean;
  skipCameraUpdate?: boolean;
  externalSkyActive?: boolean;
}

export interface DoomMazeUpdateResult {
  active: boolean;
  speedMultiplier: number;
  targetFov: number;
  isOutdoor: boolean;
  fogColor: THREE.Color;
  fogDensity: number;
}

export interface DoomMazeSystem {
  group: THREE.Group;
  update: (params: DoomMazeUpdateParams) => DoomMazeUpdateResult;
  dispose: () => void;
}

type CellKind = 'corridor' | 'room' | 'outdoor';

interface StairInfo {
  /** Cardinal heading pointing uphill along the flight (0:N, 1:E, 2:S, 3:W) */
  upDir: DirIdx;
  rise: number;
  outdoor: boolean;
}

interface MazeCell {
  gx: number;
  gz: number;
  kind: CellKind;
  sectorId: number;
  style: DoomMazeStyle;
  /** Base floor elevation in world units (for stair cells, this is the lower landing elevation) */
  floorY: number;
  stair?: StairInfo;
  tunnelProfile?: MazeTunnelProfile;
  hasPillar?: boolean;
  hasProp?: boolean;
  hasLight?: boolean;
}

interface MazeDoor {
  gx: number;
  gz: number;
  /** 'ns' means player walks along Z through a door spanning X; 'ew' means player walks along X through a door spanning Z */
  axis: 'ns' | 'ew';
  worldX: number;
  worldZ: number;
  floorY: number;
  sectorId: number;
  style: DoomMazeStyle;
  nextStyle: DoomMazeStyle;
  decorative: boolean;
  openAmount: number;
  targetOpen: number;
  crossed: boolean;
  changesTheme: boolean;
  themeRoll: number;
}

interface PathNode {
  x: number;
  y: number;
  z: number;
  kind: CellKind;
  sectorId: number;
  style: DoomMazeStyle;
  isSkybridge?: boolean;
}

interface PathSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx?: number;
  cy?: number;
  cz?: number;
  isCurve: boolean;
  length: number;
  startS: number;
  endS: number;
  kind: CellKind;
  sectorId: number;
  style: DoomMazeStyle;
  isSkybridge?: boolean;
}

const STYLE_PALETTES = MAZE_STYLE_PALETTES;

const CELL = MAZE_CELL_SIZE;
const H_CORR = MAZE_CORR_HEIGHT;
const H_ROOM = 10.6;
const H_OUTDOOR_WALL = 7.0;
const WALL_THICK = MAZE_WALL_THICK;
const EYE_Y = MAZE_EYE_Y;
const LEVEL_STEP = MAZE_LEVEL_STEP;
const SKYBRIDGE_PARAPET_H = MAZE_SKYBRIDGE_PARAPET_H;
const MIN_FLOOR_Y = -LEVEL_STEP * 2;
const MAX_FLOOR_Y = LEVEL_STEP * 3;

const MAX_WALLS = 6000;
const MAX_FLOORS = 2200;
const MAX_CEILINGS = 900;
const MAX_PILLARS = 220;
const MAX_LIGHTS = 700;
const MAX_DOORS = 84;
const MAX_PROPS = 800;
const MAX_WALL_SCREENS = 140;
const MAX_TUNNELS = 320;
const MAX_CORNER_FILLETS = 640;
const MAX_CEILING_COVES = 1100;
const MAX_STAIRS = 96;
const WALL_CYCLE_SPATIAL = 0.018;

interface WallLightShaderUniforms {
  uWallColorCycle: { value: number };
  uWallCyclePhase: { value: number };
  uWallCycleSpatial: { value: number };
  uWallLightIntensity: { value: number };
  uWallLightFxMode: { value: number };
}

interface LightStripMeta {
  style: DoomMazeStyle;
  useAccent: boolean;
  pathS: number;
}

interface StairNoseMeta {
  style: DoomMazeStyle;
  pathS: number;
}

function createPathSGeometry(
  baseGeo: THREE.BufferGeometry,
  maxCount: number,
): { geo: THREE.BufferGeometry; attr: THREE.InstancedBufferAttribute } {
  const geo = new THREE.BufferGeometry();
  for (const name of Object.keys(baseGeo.attributes)) {
    geo.setAttribute(name, baseGeo.attributes[name]);
  }
  if (baseGeo.index) geo.setIndex(baseGeo.index);
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(maxCount * 3), 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPathS', attr);
  return { geo, attr };
}

function attachWallLightShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: WallLightShaderUniforms,
): void {
  mat.customProgramCacheKey = () => 'doom-maze-wall-lights-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWallColorCycle = uniforms.uWallColorCycle;
    shader.uniforms.uWallCyclePhase = uniforms.uWallCyclePhase;
    shader.uniforms.uWallCycleSpatial = uniforms.uWallCycleSpatial;
    shader.uniforms.uWallLightIntensity = uniforms.uWallLightIntensity;
    shader.uniforms.uWallLightFxMode = uniforms.uWallLightFxMode;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aPathS;
varying float vWallPathS;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vWallPathS = aPathS.x + position.x * aPathS.y + position.z * aPathS.z;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWallColorCycle;
uniform float uWallCyclePhase;
uniform float uWallCycleSpatial;
uniform float uWallLightIntensity;
uniform float uWallLightFxMode;
varying float vWallPathS;

vec3 doomWallHue2Rgb(float h) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  rgb = rgb * rgb * (3.0 - 2.0 * rgb);
  return rgb * rgb;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_EMISSIVEMAP
  if ( uWallLightFxMode > 0.5 || uWallColorCycle > 0.5 ) {
    float wallStripMask = texture2D( emissiveMap, vEmissiveMapUv ).r;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.03 ), wallStripMask * 0.94 );
  }
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
  if ( uWallColorCycle > 0.5 ) {
    float waveHue = fract( vWallPathS * uWallCycleSpatial - uWallCyclePhase );
    vec3 cycleCol = doomWallHue2Rgb( waveHue );
    cycleCol = mix( cycleCol, vec3( 1.0 ), 0.08 );
    float wallStripMask = texture2D( emissiveMap, vEmissiveMapUv ).r;
    totalEmissiveRadiance = cycleCol * wallStripMask * uWallLightIntensity;
  }
#endif`,
      );
  };
}

type DirIdx = 0 | 1 | 2 | 3; // 0: North (0,-1), 1: East (1,0), 2: South (0,1), 3: West (-1,0)
const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;
/** Y-rotation aligning canonical -Z uphill stair geometry to each DirIdx */
const DIR_UP_ROT_Y = [0, -Math.PI * 0.5, Math.PI, Math.PI * 0.5] as const;
const turnLeft = (d: DirIdx): DirIdx => ((d + 3) & 3) as DirIdx;
const turnRight = (d: DirIdx): DirIdx => ((d + 1) & 3) as DirIdx;
const oppositeDir = (d: DirIdx): DirIdx => ((d + 2) & 3) as DirIdx;
const dirAxis = (d: DirIdx): 'ns' | 'ew' => (d === 0 || d === 2 ? 'ns' : 'ew');

// Reusable module-scope math temporaries (zero per-frame GC)
const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _camPos = new THREE.Vector3();
const _lookPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _primaryCol = new THREE.Color();
const _accentCol = new THREE.Color();
const _tmpCol = new THREE.Color();
const _targetCol = new THREE.Color();
const _fogCol = new THREE.Color();

function hash2(a: number, b: number, seed: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123;
  return x - Math.floor(x);
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function createDoomMazeSystem(
  scene: THREE.Scene,
  maxAnisotropy = 4,
): DoomMazeSystem {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Lazy texture cache per style so style switches in editor are instantaneous
  const textureCache = new Map<DoomMazeStyle, MazeStyleTextures>();
  const getTextures = (style: DoomMazeStyle): MazeStyleTextures => {
    let cached = textureCache.get(style);
    if (!cached) {
      cached = createMazeStyleTextures(style, maxAnisotropy);
      textureCache.set(style, cached);
    }
    return cached;
  };

  let activeStyle: DoomMazeStyle = 'techbase';
  let activeSkyStyle: DoomMazeStyle = 'techbase';
  let genStyle: DoomMazeStyle = 'techbase';
  let lastRequestedStyle: DoomMazeStyle = 'techbase';
  const initTex = getTextures(activeStyle);
  const initPal = STYLE_PALETTES[activeStyle];

  // Lighting rig dedicated to the Doom maze (disabled automatically when group.visible = false)
  const hemiLight = new THREE.HemisphereLight(
    initPal.hemiSkyHex,
    initPal.hemiGroundHex,
    0.85,
  );
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(initPal.sunHex, 1.35);
  sunLight.position.set(28, 62, 22);
  group.add(sunLight);

  const torchLight = new THREE.PointLight(initPal.torchHex, 3.2, 42, 1.45);
  group.add(torchLight);

  const curFogCol = new THREE.Color(initPal.fogHex);

  // Sky Dome (visible whenever looking out through outdoor courtyards)
  const skyGeo = new THREE.SphereGeometry(280, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: initTex.skyMap,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    transparent: true,
    opacity: 1,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // Shared Geometries & Per-Instance-Color Emissive Meshes
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallBlockGeo = createWallBlockGeometry();
  const pillarShaftGeo = new THREE.CylinderGeometry(0.45, 0.5, 1, 10);
  const pillarCapGeo = new THREE.BoxGeometry(1.22, 1, 1.22);
  const tunnelKit = createMazeTunnelGeometryKit();
  const cornerFilletGeo = createCornerFilletGeometry(1.15, 10);
  const ceilingCoveGeo = createCeilingCoveGeometry(CELL, 0.82, 8);
  const stairFlightGeo = createStairFlightGeometry(CELL, LEVEL_STEP, 8);
  const stairNoseGeo = createStairNoseGeometry(CELL, LEVEL_STEP, 8);
  const stairCeilingGeo = createStairCeilingGeometry(CELL, LEVEL_STEP, H_CORR);
  const stairParapetGeo = createStairParapetGeometry(CELL, LEVEL_STEP, 1.35, 0.42);

  const skybridgeGlassMat = createSkybridgeGlassMaterial();
  const skybridgeGlassMesh = new THREE.InstancedMesh(
    tunnelKit.skybridgeCanopy,
    skybridgeGlassMat,
    MAX_TUNNELS,
  );
  skybridgeGlassMesh.frustumCulled = false;
  skybridgeGlassMesh.count = 0;
  skybridgeGlassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(skybridgeGlassMesh);

  const lightEmissiveMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });

  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
  });

  const lightStripMesh = new THREE.InstancedMesh(unitBoxGeo, lightEmissiveMat, MAX_LIGHTS);
  const doorBeaconMesh = new THREE.InstancedMesh(unitBoxGeo, beaconMat, MAX_DOORS * 2);
  const stairNoseMesh = new THREE.InstancedMesh(stairNoseGeo, lightEmissiveMat, MAX_STAIRS);
  const initCol = new THREE.Color(0xffffff);
  for (const im of [lightStripMesh, doorBeaconMesh, stairNoseMesh]) {
    im.frustumCulled = false;
    im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(im);
  }
  const lightStripMeta: LightStripMeta[] = [];
  const stairNoseMeta: StairNoseMeta[] = [];
  for (let i = 0; i < MAX_LIGHTS; i++) lightStripMesh.setColorAt(i, initCol);
  for (let i = 0; i < MAX_DOORS * 2; i++) doorBeaconMesh.setColorAt(i, initCol);
  for (let i = 0; i < MAX_STAIRS; i++) stairNoseMesh.setColorAt(i, initCol);

  // Live audio-reactive wall monitors (Spectrum, VU Meters, Waveform, Scroller)
  const wallScreenSystem = createDoomWallScreenSystem(maxAnisotropy);
  const wallScreenBezelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x141a24),
    roughness: 0.36,
    metalness: 0.78,
    transparent: true,
    opacity: 1,
  });
  const wallScreenBezelMesh = new THREE.InstancedMesh(
    unitBoxGeo,
    wallScreenBezelMat,
    MAX_WALL_SCREENS,
  );
  wallScreenBezelMesh.frustumCulled = false;
  wallScreenBezelMesh.count = 0;
  wallScreenBezelMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(wallScreenBezelMesh);

  const wallScreenMats = {} as Record<DoomWallScreenKind, THREE.MeshStandardMaterial>;
  const wallScreenMeshes = {} as Record<DoomWallScreenKind, THREE.InstancedMesh>;
  const wallScreenCounts: Record<DoomWallScreenKind, number> = {
    spectrum: 0,
    vu: 0,
    waveform: 0,
    scroller: 0,
  };
  for (const kind of DOOM_WALL_SCREEN_KINDS) {
    const tex = wallScreenSystem.textures[kind];
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.0,
      roughness: 0.24,
      metalness: 0.14,
      transparent: true,
      opacity: 1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.InstancedMesh(unitPlaneGeo, mat, MAX_WALL_SCREENS);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    wallScreenMats[kind] = mat;
    wallScreenMeshes[kind] = mesh;
  }

  // Per-theme render buckets so adjacent rooms separated by a doorway can display different themes simultaneously
  interface StyleRenderBucket {
    style: DoomMazeStyle;
    wallMat: THREE.MeshStandardMaterial;
    wallLightUniforms: WallLightShaderUniforms;
    floorMat: THREE.MeshStandardMaterial;
    outdoorFloorMat: THREE.MeshStandardMaterial;
    ceilingMat: THREE.MeshStandardMaterial;
    doorMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    pillarShaftMat: THREE.MeshStandardMaterial;
    materials: THREE.MeshStandardMaterial[];
    wallMesh: THREE.InstancedMesh;
    indoorFloorMesh: THREE.InstancedMesh;
    outdoorFloorMesh: THREE.InstancedMesh;
    ceilingMesh: THREE.InstancedMesh;
    pillarShaftMesh: THREE.InstancedMesh;
    pillarCapMesh: THREE.InstancedMesh;
    doorFrameMesh: THREE.InstancedMesh;
    doorSlabMesh: THREE.InstancedMesh;
    propMesh: THREE.InstancedMesh;
    tunnelVaultMeshes: Record<SolidTunnelProfile, THREE.InstancedMesh>;
    tunnelRibMeshes: Record<MazeTunnelProfile, THREE.InstancedMesh>;
    tunnelPortalMeshes: Record<MazeTunnelProfile, THREE.InstancedMesh>;
    cornerFilletMesh: THREE.InstancedMesh;
    ceilingCoveMesh: THREE.InstancedMesh;
    stairFlightMesh: THREE.InstancedMesh;
    stairCeilingMesh: THREE.InstancedMesh;
    stairParapetMesh: THREE.InstancedMesh;
    wallPathAttr: THREE.InstancedBufferAttribute;
    tunnelPathAttrs: Record<SolidTunnelProfile, THREE.InstancedBufferAttribute>;
    filletPathAttr: THREE.InstancedBufferAttribute;
    stairParapetPathAttr: THREE.InstancedBufferAttribute;
    pathGeos: THREE.BufferGeometry[];
    meshes: THREE.InstancedMesh[];
    wallCount: number;
    inFloorCount: number;
    outFloorCount: number;
    ceilCount: number;
    pillarCount: number;
    capCount: number;
    frameCount: number;
    slabCount: number;
    propCount: number;
    tunnelCounts: Record<SolidTunnelProfile, number>;
    ribCounts: Record<MazeTunnelProfile, number>;
    portalCounts: Record<MazeTunnelProfile, number>;
    filletCount: number;
    coveCount: number;
    stairFlightCount: number;
    stairCeilingCount: number;
    stairParapetCount: number;
  }

  const styleBuckets = new Map<DoomMazeStyle, StyleRenderBucket>();

  const getBucket = (style: DoomMazeStyle): StyleRenderBucket => {
    let bucket = styleBuckets.get(style);
    if (bucket) return bucket;

    const tex = getTextures(style);
    const pal = STYLE_PALETTES[style];

    const wallLightUniforms: WallLightShaderUniforms = {
      uWallColorCycle: { value: 0 },
      uWallCyclePhase: { value: 0 },
      uWallCycleSpatial: { value: WALL_CYCLE_SPATIAL },
      uWallLightIntensity: { value: 0.9 },
      uWallLightFxMode: { value: 0 },
    };

    const wallMat = new THREE.MeshStandardMaterial({
      map: tex.wallMap,
      emissiveMap: tex.wallEmissive,
      emissive: new THREE.Color(pal.defaultPrimaryHex),
      emissiveIntensity: 0.9,
      roughness: 0.62,
      metalness: 0.28,
      transparent: true,
      opacity: 1,
    });
    attachWallLightShader(wallMat, wallLightUniforms);

    const floorMat = new THREE.MeshStandardMaterial({
      map: tex.floorMap,
      roughness: 0.52,
      metalness: 0.35,
      transparent: true,
      opacity: 1,
    });

    const outdoorFloorMat = new THREE.MeshStandardMaterial({
      map: tex.outdoorFloorMap,
      roughness: 0.85,
      metalness: 0.08,
      transparent: true,
      opacity: 1,
    });

    const ceilingMat = new THREE.MeshStandardMaterial({
      map: tex.ceilingMap,
      emissiveMap: tex.ceilingEmissive,
      emissive: new THREE.Color(0xdbefff),
      emissiveIntensity: 0.85,
      roughness: 0.58,
      metalness: 0.32,
      transparent: true,
      opacity: 1,
    });

    const doorMat = new THREE.MeshStandardMaterial({
      map: tex.doorMap,
      emissiveMap: tex.doorEmissive,
      emissive: new THREE.Color(pal.defaultPrimaryHex),
      emissiveIntensity: 1.0,
      roughness: 0.42,
      metalness: 0.62,
      transparent: true,
      opacity: 1,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(pal.wallTrim),
      roughness: 0.38,
      metalness: 0.72,
      transparent: true,
      opacity: 1,
    });

    const pillarShaftMat = new THREE.MeshStandardMaterial({
      map: tex.pillarMap,
      roughness: 0.56,
      metalness: 0.36,
      transparent: true,
      opacity: 1,
    });

    const wallGeoInst = createPathSGeometry(wallBlockGeo, MAX_WALLS);
    const filletGeoInst = createPathSGeometry(cornerFilletGeo, MAX_CORNER_FILLETS);
    const stairParapetGeoInst = createPathSGeometry(stairParapetGeo, MAX_STAIRS);

    const tunnelGeoInsts: Record<
      SolidTunnelProfile,
      { geo: THREE.BufferGeometry; attr: THREE.InstancedBufferAttribute }
    > = {
      arch: createPathSGeometry(tunnelKit.vaults.arch, MAX_TUNNELS),
      octagonal: createPathSGeometry(tunnelKit.vaults.octagonal, MAX_TUNNELS),
      gothic: createPathSGeometry(tunnelKit.vaults.gothic, MAX_TUNNELS),
    };

    const wallMesh = new THREE.InstancedMesh(wallGeoInst.geo, wallMat, MAX_WALLS);
    const indoorFloorMesh = new THREE.InstancedMesh(unitPlaneGeo, floorMat, MAX_FLOORS);
    const outdoorFloorMesh = new THREE.InstancedMesh(unitPlaneGeo, outdoorFloorMat, MAX_FLOORS);
    const ceilingMesh = new THREE.InstancedMesh(unitPlaneGeo, ceilingMat, MAX_CEILINGS);
    const pillarShaftMesh = new THREE.InstancedMesh(pillarShaftGeo, pillarShaftMat, MAX_PILLARS);
    const pillarCapMesh = new THREE.InstancedMesh(pillarCapGeo, trimMat, MAX_PILLARS * 2);
    const doorFrameMesh = new THREE.InstancedMesh(unitBoxGeo, trimMat, MAX_DOORS * 3);
    const doorSlabMesh = new THREE.InstancedMesh(unitBoxGeo, doorMat, MAX_DOORS);
    const propMesh = new THREE.InstancedMesh(unitBoxGeo, trimMat, MAX_PROPS);

    const tunnelVaultMeshes: Record<SolidTunnelProfile, THREE.InstancedMesh> = {
      arch: new THREE.InstancedMesh(tunnelGeoInsts.arch.geo, wallMat, MAX_TUNNELS),
      octagonal: new THREE.InstancedMesh(tunnelGeoInsts.octagonal.geo, wallMat, MAX_TUNNELS),
      gothic: new THREE.InstancedMesh(tunnelGeoInsts.gothic.geo, wallMat, MAX_TUNNELS),
    };
    const tunnelPathAttrs: Record<SolidTunnelProfile, THREE.InstancedBufferAttribute> = {
      arch: tunnelGeoInsts.arch.attr,
      octagonal: tunnelGeoInsts.octagonal.attr,
      gothic: tunnelGeoInsts.gothic.attr,
    };
    const tunnelRibMeshes: Record<MazeTunnelProfile, THREE.InstancedMesh> = {
      arch: new THREE.InstancedMesh(tunnelKit.ribs.arch, trimMat, MAX_TUNNELS * 2),
      octagonal: new THREE.InstancedMesh(tunnelKit.ribs.octagonal, trimMat, MAX_TUNNELS * 2),
      gothic: new THREE.InstancedMesh(tunnelKit.ribs.gothic, trimMat, MAX_TUNNELS * 2),
      skybridge: new THREE.InstancedMesh(tunnelKit.ribs.skybridge, trimMat, MAX_TUNNELS * 2),
    };
    const tunnelPortalMeshes: Record<MazeTunnelProfile, THREE.InstancedMesh> = {
      arch: new THREE.InstancedMesh(tunnelKit.portals.arch, trimMat, MAX_TUNNELS),
      octagonal: new THREE.InstancedMesh(tunnelKit.portals.octagonal, trimMat, MAX_TUNNELS),
      gothic: new THREE.InstancedMesh(tunnelKit.portals.gothic, trimMat, MAX_TUNNELS),
      skybridge: new THREE.InstancedMesh(tunnelKit.portals.skybridge, trimMat, MAX_TUNNELS),
    };

    const cornerFilletMesh = new THREE.InstancedMesh(filletGeoInst.geo, wallMat, MAX_CORNER_FILLETS);
    const ceilingCoveMesh = new THREE.InstancedMesh(ceilingCoveGeo, trimMat, MAX_CEILING_COVES);
    const stairFlightMesh = new THREE.InstancedMesh(stairFlightGeo, floorMat, MAX_STAIRS);
    const stairCeilingMesh = new THREE.InstancedMesh(stairCeilingGeo, ceilingMat, MAX_STAIRS);
    const stairParapetMesh = new THREE.InstancedMesh(stairParapetGeoInst.geo, wallMat, MAX_STAIRS);

    const meshes: THREE.InstancedMesh[] = [
      wallMesh,
      indoorFloorMesh,
      outdoorFloorMesh,
      ceilingMesh,
      pillarShaftMesh,
      pillarCapMesh,
      doorFrameMesh,
      doorSlabMesh,
      propMesh,
      ...SOLID_TUNNEL_PROFILES.map((p) => tunnelVaultMeshes[p]),
      ...ALL_TUNNEL_PROFILES.map((p) => tunnelRibMeshes[p]),
      ...ALL_TUNNEL_PROFILES.map((p) => tunnelPortalMeshes[p]),
      cornerFilletMesh,
      ceilingCoveMesh,
      stairFlightMesh,
      stairCeilingMesh,
      stairParapetMesh,
    ];
    for (const im of meshes) {
      im.frustumCulled = false;
      im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(im);
    }

    bucket = {
      style,
      wallMat,
      wallLightUniforms,
      floorMat,
      outdoorFloorMat,
      ceilingMat,
      doorMat,
      trimMat,
      pillarShaftMat,
      materials: [
        wallMat,
        floorMat,
        outdoorFloorMat,
        ceilingMat,
        doorMat,
        trimMat,
        pillarShaftMat,
      ],
      wallMesh,
      indoorFloorMesh,
      outdoorFloorMesh,
      ceilingMesh,
      pillarShaftMesh,
      pillarCapMesh,
      doorFrameMesh,
      doorSlabMesh,
      propMesh,
      tunnelVaultMeshes,
      tunnelRibMeshes,
      tunnelPortalMeshes,
      cornerFilletMesh,
      ceilingCoveMesh,
      stairFlightMesh,
      stairCeilingMesh,
      stairParapetMesh,
      wallPathAttr: wallGeoInst.attr,
      tunnelPathAttrs,
      filletPathAttr: filletGeoInst.attr,
      stairParapetPathAttr: stairParapetGeoInst.attr,
      pathGeos: [
        wallGeoInst.geo,
        tunnelGeoInsts.arch.geo,
        tunnelGeoInsts.octagonal.geo,
        tunnelGeoInsts.gothic.geo,
        filletGeoInst.geo,
        stairParapetGeoInst.geo,
      ],
      meshes,
      wallCount: 0,
      inFloorCount: 0,
      outFloorCount: 0,
      ceilCount: 0,
      pillarCount: 0,
      capCount: 0,
      frameCount: 0,
      slabCount: 0,
      propCount: 0,
      tunnelCounts: { arch: 0, octagonal: 0, gothic: 0 },
      ribCounts: { arch: 0, octagonal: 0, gothic: 0, skybridge: 0 },
      portalCounts: { arch: 0, octagonal: 0, gothic: 0, skybridge: 0 },
      filletCount: 0,
      coveCount: 0,
      stairFlightCount: 0,
      stairCeilingCount: 0,
      stairParapetCount: 0,
    };
    styleBuckets.set(style, bucket);
    return bucket;
  };

  // Pre-create the initial style bucket
  getBucket(activeStyle);

  // World Streaming State
  const cells = new Map<string, MazeCell>();
  const doors: MazeDoor[] = [];
  const pathNodes: PathNode[] = [];
  let pathSegments: PathSegment[] = [];
  let totalPathLength = 0;

  let cursorGx = 0;
  let cursorGz = 0;
  let cursorDir: DirIdx = 0;
  let cursorFloorY = 0;
  let nextSectorId = 0;
  let lastBuiltSector = -999;
  let lastConfigSig = '';
  let lastColorSig = '';
  let lastWallScreenSig = '';
  let curWallScreenFreq = 0.22;
  let curWallEnabledKinds: DoomWallScreenKind[] = [...DOOM_WALL_SCREEN_KINDS];
  let lastSectorKind: CellKind = 'corridor';
  let lastArchetype = '';
  let sameKindStreak = 0;

  // Stateful Mulberry32 PRNG so long continuous maze runs stay varied and never loop
  let rngState = 1;
  const rand = (): number => {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seedRng = (s: number) => {
    rngState = (s >>> 0) || 1;
    for (let i = 0; i < 8; i++) rand();
  };
  const randInt = (min: number, max: number): number =>
    min + Math.floor(rand() * (max - min + 1));

  let travelS = 0;
  let walkPhase = 0;
  let smoothedPitch = 0;
  let smoothedRoll = 0;
  let smoothedOutdoor = 0;
  let smoothedSkySlow = 0;
  let smoothedSkyVisibility = 1;
  let smoothedBobY = 0;
  let smoothedBobX = 0;
  let wasEnabled = false;
  let wallCyclePhase = 0;
  let dynamicLightColorsActive = false;

  // Latest color/palette overrides for per-style emissive & light strip resolution
  let curPaletteTunnelHex = initPal.defaultPrimaryHex;
  let curPaletteAccentHex = initPal.defaultAccentHex;
  let curPrimaryColor: string | undefined;
  let curAccentColor: string | undefined;

  const resolveStyleColors = (
    style: DoomMazeStyle,
    outPrimary: THREE.Color,
    outAccent: THREE.Color,
  ) => {
    const pal = STYLE_PALETTES[style];
    if (curPrimaryColor) {
      outPrimary.set(curPrimaryColor);
    } else if (style === 'cyberlabyrinth') {
      outPrimary.setHex(curPaletteTunnelHex);
    } else {
      outPrimary.setHex(pal.defaultPrimaryHex);
    }
    if (curAccentColor) {
      outAccent.set(curAccentColor);
    } else if (style === 'cyberlabyrinth') {
      outAccent.setHex(curPaletteAccentHex);
    } else {
      outAccent.setHex(pal.defaultAccentHex);
    }
  };

  // Config params stored for world generation
  let genSeed = 1;
  let genDoorFreq = 0.65;
  let genRoomRatio = 0.5;
  let genOutdoorRatio = 0.35;

  let tunnelProfileCounter = 0;
  const pickTunnelProfile = (allowSkybridge: boolean): MazeTunnelProfile => {
    if (allowSkybridge && cursorFloorY >= -0.01 && genOutdoorRatio > 0.05 && rand() < 0.34) {
      return 'skybridge';
    }
    const idx = (tunnelProfileCounter++ + Math.floor(rand() * 2)) % SOLID_TUNNEL_PROFILES.length;
    return SOLID_TUNNEL_PROFILES[idx];
  };

  const setCell = (
    gx: number,
    gz: number,
    kind: CellKind,
    sectorId: number,
    opts?: {
      hasPillar?: boolean;
      hasProp?: boolean;
      hasLight?: boolean;
      tunnelProfile?: MazeTunnelProfile;
      floorY?: number;
      stair?: StairInfo;
    },
  ) => {
    const k = cellKey(gx, gz);
    const existing = cells.get(k);
    const cellFloorY = opts?.floorY ?? cursorFloorY;
    if (!existing) {
      cells.set(k, {
        gx,
        gz,
        kind,
        sectorId,
        style: genStyle,
        floorY: cellFloorY,
        stair: opts?.stair,
        tunnelProfile: opts?.stair ? undefined : opts?.tunnelProfile,
        hasPillar: opts?.hasPillar,
        hasProp: opts?.hasProp,
        hasLight: opts?.hasLight,
      });
    } else if (existing.kind === 'corridor' && kind !== 'corridor' && !existing.stair) {
      existing.kind = kind;
      existing.tunnelProfile = undefined;
      existing.sectorId = Math.max(existing.sectorId, sectorId);
      existing.style = genStyle;
    }
  };

  let realDoorsSinceShift = 0;

  const addDoor = (
    gx: number,
    gz: number,
    axis: 'ns' | 'ew',
    sectorId: number,
    decorative = false,
  ) => {
    const hostCell = cells.get(cellKey(gx, gz));
    if (hostCell?.stair) return;
    // Avoid duplicate doors in the same cell
    for (let i = 0; i < doors.length; i++) {
      if (doors[i].gx === gx && doors[i].gz === gz) return;
    }
    const doorStyle = genStyle;
    let nextStyle = genStyle;
    let changesTheme = false;
    const themeRoll = rand();
    if (!decorative) {
      realDoorsSinceShift++;
      // Shift theme at varied intervals (~2–5 real walkthrough doors) so the next room uses a fresh style
      if (
        realDoorsSinceShift >= 2 &&
        (realDoorsSinceShift >= 5 || rand() < 0.36)
      ) {
        changesTheme = true;
        realDoorsSinceShift = 0;
        const candidates = ALL_MAZE_STYLES.filter((s) => s !== genStyle);
        nextStyle =
          candidates[Math.floor(themeRoll * candidates.length) % candidates.length];
        genStyle = nextStyle;
      }
    }
    doors.push({
      gx,
      gz,
      axis,
      worldX: gx * CELL,
      worldZ: gz * CELL,
      floorY: hostCell ? hostCell.floorY : cursorFloorY,
      sectorId,
      style: doorStyle,
      nextStyle,
      decorative,
      openAmount: 0,
      targetOpen: 0,
      crossed: false,
      changesTheme,
      themeRoll,
    });
  };

  const pushPathPoint = (
    wx: number,
    wz: number,
    y: number,
    kind: CellKind,
    sectorId: number,
    isSkybridge = false,
  ) => {
    const prev = pathNodes[pathNodes.length - 1];
    if (
      prev &&
      Math.abs(prev.x - wx) < 0.01 &&
      Math.abs(prev.z - wz) < 0.01 &&
      Math.abs(prev.y - y) < 0.01
    ) {
      return;
    }
    pathNodes.push({ x: wx, y, z: wz, kind, sectorId, style: genStyle, isSkybridge });
  };

  const pushPathGrid = (
    gx: number,
    gz: number,
    kind: CellKind,
    sectorId: number,
    y = cursorFloorY,
    isSkybridge = false,
  ) => {
    pushPathPoint(gx * CELL, gz * CELL, y, kind, sectorId, isSkybridge);
  };

  /** Rebuilds the smooth filleted spline segments from `pathNodes`. */
  const rebuildPathSegments = () => {
    pathSegments = [];
    totalPathLength = 0;
    if (pathNodes.length < 2) return;

    // Filter out collinear flat intermediate points so corners & stair inflection vertices stay exact
    const verts: PathNode[] = [pathNodes[0]];
    for (let i = 1; i < pathNodes.length - 1; i++) {
      const a = verts[verts.length - 1];
      const b = pathNodes[i];
      const c = pathNodes[i + 1];
      const dx1 = Math.sign(b.x - a.x);
      const dz1 = Math.sign(b.z - a.z);
      const dx2 = Math.sign(c.x - b.x);
      const dz2 = Math.sign(c.z - b.z);
      if (
        dx1 !== dx2 ||
        dz1 !== dz2 ||
        Math.abs(b.y - a.y) > 0.01 ||
        Math.abs(c.y - b.y) > 0.01 ||
        b.kind !== a.kind ||
        b.kind !== c.kind ||
        b.style !== a.style ||
        b.style !== c.style ||
        Boolean(b.isSkybridge) !== Boolean(a.isSkybridge) ||
        Boolean(b.isSkybridge) !== Boolean(c.isSkybridge)
      ) {
        verts.push(b);
      }
    }
    verts.push(pathNodes[pathNodes.length - 1]);

    const cornerRadius = CELL * 0.42;
    let curX = verts[0].x;
    let curY = verts[0].y;
    let curZ = verts[0].z;

    for (let i = 1; i < verts.length; i++) {
      const v = verts[i];
      const hasNext = i < verts.length - 1;
      const dx = v.x - curX;
      const dy = v.y - curY;
      const dz = v.z - curZ;
      const segDist = Math.hypot(dx, dz);

      let isCorner = false;
      let nextDx = 0;
      let nextDy = 0;
      let nextDz = 0;
      let nextDist = 0;
      if (hasNext) {
        const nxt = verts[i + 1];
        nextDx = nxt.x - v.x;
        nextDy = nxt.y - v.y;
        nextDz = nxt.z - v.z;
        nextDist = Math.hypot(nextDx, nextDz);
        if (segDist > 0.1 && nextDist > 0.1) {
          const dot = (dx * nextDx + dz * nextDz) / (segDist * nextDist);
          isCorner = dot < 0.92;
        }
      }

      if (isCorner) {
        const trim = Math.min(cornerRadius, segDist * 0.44, nextDist * 0.44);
        const ux = dx / segDist;
        const uz = dz / segDist;
        const nux = nextDx / nextDist;
        const nuz = nextDz / nextDist;

        const entryX = v.x - ux * trim;
        const entryZ = v.z - uz * trim;
        const entryY = v.y - (dy / segDist) * trim;
        const exitX = v.x + nux * trim;
        const exitZ = v.z + nuz * trim;
        const exitY = v.y + (nextDy / nextDist) * trim;

        const straightLen = Math.hypot(entryX - curX, entryY - curY, entryZ - curZ);
        if (straightLen > 0.05) {
          pathSegments.push({
            ax: curX,
            ay: curY,
            az: curZ,
            bx: entryX,
            by: entryY,
            bz: entryZ,
            isCurve: false,
            length: straightLen,
            startS: totalPathLength,
            endS: totalPathLength + straightLen,
            kind: verts[i - 1].kind,
            sectorId: verts[i - 1].sectorId,
            style: verts[i - 1].style,
            isSkybridge: verts[i - 1].isSkybridge,
          });
          totalPathLength += straightLen;
        }

        // Quadratic Bezier corner fillet centered on vertex `v`
        const curveLen = trim * 1.62;
        pathSegments.push({
          ax: entryX,
          ay: entryY,
          az: entryZ,
          bx: exitX,
          by: exitY,
          bz: exitZ,
          cx: v.x,
          cy: v.y,
          cz: v.z,
          isCurve: true,
          length: curveLen,
          startS: totalPathLength,
          endS: totalPathLength + curveLen,
          kind: v.kind,
          sectorId: v.sectorId,
          style: v.style,
          isSkybridge: v.isSkybridge,
        });
        totalPathLength += curveLen;

        curX = exitX;
        curY = exitY;
        curZ = exitZ;
      } else {
        const segLen3D = Math.hypot(dx, dy, dz);
        if (segLen3D > 0.05) {
          pathSegments.push({
            ax: curX,
            ay: curY,
            az: curZ,
            bx: v.x,
            by: v.y,
            bz: v.z,
            isCurve: false,
            length: segLen3D,
            startS: totalPathLength,
            endS: totalPathLength + segLen3D,
            kind: verts[i - 1].kind,
            sectorId: verts[i - 1].sectorId,
            style: verts[i - 1].style,
            isSkybridge: verts[i - 1].isSkybridge,
          });
          totalPathLength += segLen3D;
        }
        curX = v.x;
        curY = v.y;
        curZ = v.z;
      }
    }
  };

  /** Checks if a candidate cell (gx, gz) is free and doesn't orthogonally touch any older sector except optional anchor (connX, connZ). */
  const isCellClear = (
    gx: number,
    gz: number,
    sid: number,
    connX?: number,
    connZ?: number,
  ): boolean => {
    const existing = cells.get(cellKey(gx, gz));
    if (existing && existing.sectorId !== sid) return false;
    for (let d = 0; d < 4; d++) {
      const nx = gx + DIR_DX[d];
      const nz = gz + DIR_DZ[d];
      if (nx === connX && nz === connZ) continue;
      const nb = cells.get(cellKey(nx, nz));
      if (nb && nb.sectorId !== sid) return false;
    }
    return true;
  };

  /** Maps local (fwd, right) coordinates relative to an origin and cardinal heading to world grid coordinates. */
  const localToGrid = (
    ox: number,
    oz: number,
    dir: DirIdx,
    fwd: number,
    right: number,
  ): [number, number] => {
    const rDir = turnRight(dir);
    return [
      ox + DIR_DX[dir] * fwd + DIR_DX[rDir] * right,
      oz + DIR_DZ[dir] * fwd + DIR_DZ[rDir] * right,
    ];
  };

  /** Checks whether an entire local bounding box (fwd in [1..depth], right in [minR..maxR]) is free of collisions. */
  const isLocalBoxClear = (
    ox: number,
    oz: number,
    dir: DirIdx,
    minFwd: number,
    maxFwd: number,
    minRight: number,
    maxRight: number,
    sid: number,
  ): boolean => {
    for (let f = minFwd; f <= maxFwd; f++) {
      for (let r = minRight; r <= maxRight; r++) {
        const [gx, gz] = localToGrid(ox, oz, dir, f, r);
        const allowAnchor = f === 1 && r === 0;
        if (!isCellClear(gx, gz, sid, allowAnchor ? ox : undefined, allowAnchor ? oz : undefined)) {
          return false;
        }
      }
    }
    return true;
  };

  /** Measures how many open steps exist ahead in a given direction to keep the random walk from boxing itself in. */
  const measureOpenRay = (ox: number, oz: number, dir: DirIdx, sid: number, maxSteps = 12): number => {
    let score = 0;
    for (let step = 1; step <= maxSteps; step++) {
      const [gx, gz] = localToGrid(ox, oz, dir, step, 0);
      if (!isCellClear(gx, gz, sid, step === 1 ? ox : undefined, step === 1 ? oz : undefined)) {
        break;
      }
      score++;
    }
    return score;
  };

  /** Picks a randomized valid heading (preferring open space and avoiding immediate reversal). */
  const pickNextHeading = (
    ox: number,
    oz: number,
    curDir: DirIdx,
    sid: number,
    allowStraight: boolean,
  ): DirIdx => {
    const candidates: DirIdx[] = allowStraight
      ? [curDir, turnLeft(curDir), turnRight(curDir)]
      : [turnLeft(curDir), turnRight(curDir), curDir];

    const scored = candidates
      .map((d) => ({
        dir: d,
        space: measureOpenRay(ox, oz, d, sid, 12),
        jitter: rand() * 5.5,
      }))
      .filter((c) => c.space >= 2);

    if (scored.length === 0) {
      // Fallback: pick whichever non-reverse direction has any space
      const fallback = candidates.map((d) => ({
        dir: d,
        space: measureOpenRay(ox, oz, d, sid, 8),
      }));
      fallback.sort((a, b) => b.space - a.space);
      return fallback[0].dir;
    }

    // Weight by open space + generous random jitter so turns feel unpredictable yet never trap the camera
    scored.sort((a, b) => b.space * 0.75 + b.jitter - (a.space * 0.75 + a.jitter));
    return scored[0].dir;
  };

  /** Carves a straight corridor leg in `dir`, stopping safely if blocked, and returns actual steps carved. */
  const carveCorridorLeg = (
    dir: DirIdx,
    targetSteps: number,
    sid: number,
    opts?: {
      allowDoor?: boolean;
      allowAlcove?: boolean;
      lightParity?: number;
      tunnelProfile?: MazeTunnelProfile;
    },
  ): number => {
    const startGx = cursorGx;
    const startGz = cursorGz;
    let carved = 0;
    const tunnelProfile = opts?.tunnelProfile;
    const isTunnelLeg = Boolean(tunnelProfile);
    const isSkybridgeLeg = tunnelProfile === 'skybridge';
    const doorStep =
      !isSkybridgeLeg && opts?.allowDoor && targetSteps >= 3 && rand() < genDoorFreq
        ? randInt(1, Math.max(1, targetSteps - 2))
        : -1;
    const alcoveStep =
      !isTunnelLeg && opts?.allowAlcove && targetSteps >= 3 && rand() < 0.58
        ? randInt(1, Math.max(1, targetSteps - 2))
        : -1;
    const lightParity = opts?.lightParity ?? (rand() < 0.5 ? 0 : 1);

    for (let i = 0; i < targetSteps; i++) {
      const nx = cursorGx + DIR_DX[dir];
      const nz = cursorGz + DIR_DZ[dir];
      if (!isCellClear(nx, nz, sid, cursorGx, cursorGz)) {
        break;
      }
      cursorGx = nx;
      cursorGz = nz;
      carved++;
      setCell(cursorGx, cursorGz, 'corridor', sid, {
        hasLight: (i + lightParity) % 2 === 0,
        tunnelProfile,
      });
      pushPathGrid(cursorGx, cursorGz, 'corridor', sid, cursorFloorY, isSkybridgeLeg);

      if (i === doorStep && i < targetSteps - 1) {
        addDoor(cursorGx, cursorGz, dirAxis(dir), sid);
      }

      if (i === alcoveStep && i !== doorStep) {
        const sideDir = rand() < 0.5 ? turnLeft(dir) : turnRight(dir);
        const ax = cursorGx + DIR_DX[sideDir];
        const az = cursorGz + DIR_DZ[sideDir];
        if (isCellClear(ax, az, sid, cursorGx, cursorGz)) {
          setCell(ax, az, 'corridor', sid, { hasLight: true });
          if (rand() < 0.55) {
            addDoor(ax, az, dirAxis(sideDir), sid, true);
          } else {
            // Deeper 2-cell blind side passage for authentic maze depth
            const ax2 = ax + DIR_DX[sideDir];
            const az2 = az + DIR_DZ[sideDir];
            if (isCellClear(ax2, az2, sid, ax, az)) {
              setCell(ax2, az2, 'corridor', sid, { hasLight: false });
              if (rand() < 0.65) {
                addDoor(ax2, az2, dirAxis(sideDir), sid, true);
              }
            }
          }
        }
      }
    }

    if (carved === 0 && cursorGx === startGx && cursorGz === startGz) {
      return 0;
    }
    cursorDir = dir;
    return carved;
  };

  /**
   * Carves a straight 1- or 2-flight staircase ascending (`goUp = true`) or descending (`goUp = false`),
   * updating `cursorFloorY` and pushing exact entry/exit step-boundary spline vertices so camera elevation
   * tracks the stairs smoothly. Returns the number of stair flights actually carved.
   */
  const carveStaircase = (
    dir: DirIdx,
    requestedFlights: number,
    goUp: boolean,
    outdoor: boolean,
    sid: number,
  ): number => {
    const stepSign = goUp ? 1 : -1;
    let maxAllowed = 0;
    for (let f = 1; f <= requestedFlights; f++) {
      const nextY = cursorFloorY + stepSign * LEVEL_STEP * f;
      if (nextY >= MIN_FLOOR_Y - 0.01 && nextY <= MAX_FLOOR_Y + 0.01) {
        maxAllowed = f;
      }
    }
    if (maxAllowed === 0) return 0;

    // Require all stair cells PLUS a flat landing cell immediately after to be clear
    let clearFlights = 0;
    for (let f = maxAllowed; f >= 1; f--) {
      if (isLocalBoxClear(cursorGx, cursorGz, dir, 1, f + 1, 0, 0, sid)) {
        clearFlights = f;
        break;
      }
    }
    if (clearFlights === 0) return 0;

    const stairKind: CellKind = outdoor ? 'outdoor' : 'corridor';
    const upDir: DirIdx = goUp ? dir : oppositeDir(dir);

    // Push exact bottom/top entry boundary before the first step so climb/descent begins right on step 0
    const firstNx = cursorGx + DIR_DX[dir];
    const firstNz = cursorGz + DIR_DZ[dir];
    pushPathPoint(
      firstNx * CELL - DIR_DX[dir] * CELL * 0.5,
      firstNz * CELL - DIR_DZ[dir] * CELL * 0.5,
      cursorFloorY,
      stairKind,
      sid,
    );

    for (let f = 0; f < clearFlights; f++) {
      cursorGx += DIR_DX[dir];
      cursorGz += DIR_DZ[dir];
      const cellFloorY = goUp ? cursorFloorY : cursorFloorY - LEVEL_STEP;
      cursorFloorY += stepSign * LEVEL_STEP;

      setCell(cursorGx, cursorGz, stairKind, sid, {
        floorY: cellFloorY,
        hasLight: !outdoor,
        stair: { upDir, rise: LEVEL_STEP, outdoor },
      });

      pushPathPoint(
        cursorGx * CELL + DIR_DX[dir] * CELL * 0.5,
        cursorGz * CELL + DIR_DZ[dir] * CELL * 0.5,
        cursorFloorY,
        stairKind,
        sid,
      );
    }

    cursorDir = dir;
    return clearFlights;
  };

  /** Generates the next non-overlapping, multi-directional architectural sector with rich random variation. */
  const generateNextSector = () => {
    const sid = nextSectorId++;

    // Choose sector type with anti-streak bias so rooms, corridors, and courtyards mix organically
    let sectorType: CellKind = 'corridor';
    if (sid === 0) {
      sectorType = 'corridor';
    } else {
      const outdoorWeight = genOutdoorRatio * 0.48;
      const roomWeight = genRoomRatio * 0.52;
      const specialSum = outdoorWeight + roomWeight;
      const totalSpecial = Math.min(0.86, specialSum);
      const rKind = rand();

      if (specialSum > 0.001 && rKind < totalSpecial) {
        const outProb = (outdoorWeight / specialSum) * totalSpecial;
        sectorType = rKind < outProb ? 'outdoor' : 'room';
      } else {
        sectorType = 'corridor';
      }

      // Prevent long monotone streaks of identical zone kinds when other kinds are enabled
      if (sectorType === lastSectorKind && sameKindStreak >= 2) {
        if (sectorType === 'corridor' && specialSum > 0.15) {
          sectorType = rand() < outdoorWeight / specialSum ? 'outdoor' : 'room';
        } else if (sectorType !== 'corridor') {
          sectorType = 'corridor';
        }
      }
    }

    // Attempt to place room or outdoor courtyard (trying current or turned heading if tight); fall back to corridor if boxed
    const tryPlaceRoomOrOutdoor = (kind: 'room' | 'outdoor'): boolean => {
      // Try current direction first, then randomized left/right turns if space is tighter ahead
      const headingOrder: DirIdx[] =
        rand() < 0.7
          ? [cursorDir, turnLeft(cursorDir), turnRight(cursorDir)]
          : [cursorDir, turnRight(cursorDir), turnLeft(cursorDir)];

      const archetypes =
        kind === 'room'
          ? (['pillared_hall', 'turn_rotunda', 'cross_chamber', 'stepped_sanctum'] as const)
          : (['open_plaza', 'fortress_causeway', 'cloister_yard', 'scenic_bend'] as const);
      const filtered = archetypes.filter((a) => a !== lastArchetype);
      const archetype = filtered[Math.floor(rand() * filtered.length)] ?? archetypes[0];

      for (const dir of headingOrder) {
        // Need 1-cell entry vestibule + room interior + 1-cell exit vestibule
        let halfW = kind === 'outdoor' ? randInt(2, 3) : randInt(1, 2);
        let depth = randInt(4, 7);
        if (archetype === 'fortress_causeway') {
          halfW = 1;
          depth = randInt(5, 8);
        } else if (archetype === 'turn_rotunda' || archetype === 'cloister_yard') {
          halfW = 2;
          depth = 5;
        } else if (archetype === 'cross_chamber') {
          halfW = 2;
          depth = 5;
        }

        // Check total footprint including entry vestibule (fwd=1) and exit margin (fwd=depth+2)
        if (
          !isLocalBoxClear(
            cursorGx,
            cursorGz,
            dir,
            1,
            1,
            0,
            0,
            sid,
          ) ||
          !isLocalBoxClear(
            cursorGx,
            cursorGz,
            dir,
            2,
            depth + 2,
            -(halfW + 1),
            halfW + 1,
            sid,
          )
        ) {
          continue;
        }

        // Entry vestibule (with sliding blast door)
        const originGx = cursorGx;
        const originGz = cursorGz;
        const [vestGx, vestGz] = localToGrid(originGx, originGz, dir, 1, 0);
        setCell(vestGx, vestGz, 'corridor', sid, { hasLight: true });
        pushPathGrid(vestGx, vestGz, 'corridor', sid);
        const minEntryDoorProb = kind === 'outdoor' ? 0.45 : 0.35;
        if (rand() < Math.max(minEntryDoorProb, genDoorFreq)) {
          addDoor(vestGx, vestGz, dirAxis(dir), sid);
        }

        // Room/courtyard interior starts at fwd = 2 .. depth + 1
        const startF = 2;
        const endF = depth + 1;
        const midF = startF + Math.floor(depth / 2);

        // Decide exit wall: straight ahead (0), turn left (-1), or turn right (+1)
        const exitOptions: (-1 | 0 | 1)[] =
          archetype === 'turn_rotunda' || archetype === 'scenic_bend'
            ? rand() < 0.5
              ? [-1, 1]
              : [1, -1]
            : archetype === 'fortress_causeway'
              ? [0]
              : [-1, 0, 1];
        // Pick the exit direction that has solid clearance ahead
        let exitTurn: -1 | 0 | 1 = exitOptions[Math.floor(rand() * exitOptions.length)];
        let exitDir: DirIdx =
          exitTurn === -1 ? turnLeft(dir) : exitTurn === 1 ? turnRight(dir) : dir;
        let exitOffsetR = 0;

        if (exitTurn === 0) {
          if (halfW >= 2 && archetype !== 'fortress_causeway' && rand() < 0.58) {
            exitOffsetR = rand() < 0.5 ? halfW : -halfW;
            if (halfW === 3 && rand() < 0.5) exitOffsetR = Math.sign(exitOffsetR) * 2;
          }
        }

        // Verify the exit vestibule cell is clear; otherwise default to straight exit
        const computeExitVestibule = (turn: -1 | 0 | 1, offR: number): [number, number] => {
          if (turn === -1) return localToGrid(originGx, originGz, dir, midF, -(halfW + 1));
          if (turn === 1) return localToGrid(originGx, originGz, dir, midF, halfW + 1);
          return localToGrid(originGx, originGz, dir, endF + 1, offR);
        };
        let [exGx, exGz] = computeExitVestibule(exitTurn, exitOffsetR);
        if (!isCellClear(exGx, exGz, sid)) {
          exitTurn = 0;
          exitDir = dir;
          exitOffsetR = 0;
          [exGx, exGz] = computeExitVestibule(0, 0);
        }

        // Carve interior cells
        for (let f = startF; f <= endF; f++) {
          for (let r = -halfW; r <= halfW; r++) {
            // Cross chamber trims corners for a distinctive cruciform floorplan
            if (
              archetype === 'cross_chamber' &&
              Math.abs(r) === halfW &&
              (f === startF || f === endF)
            ) {
              continue;
            }
            const [gx, gz] = localToGrid(originGx, originGz, dir, f, r);
            const isCenterMonument =
              (archetype === 'turn_rotunda' || archetype === 'cloister_yard') &&
              f === midF &&
              r === 0;
            const isColonnade =
              (archetype === 'pillared_hall' || archetype === 'stepped_sanctum') &&
              halfW >= 2 &&
              Math.abs(r) === 1 &&
              f !== midF &&
              (f === startF + 1 || f === endF - 1);
            const isOutdoorProp =
              kind === 'outdoor' &&
              (isCenterMonument ||
                (archetype === 'open_plaza' &&
                  halfW >= 2 &&
                  Math.abs(r) === halfW - 1 &&
                  f !== midF &&
                  r !== exitOffsetR &&
                  (f === startF + 1 || f === endF - 1)) ||
                (archetype === 'fortress_causeway' &&
                  Math.abs(r) === 1 &&
                  (f - startF) % 2 === 1));

            const isLightCell =
              kind === 'room' &&
              ((r === 0 && (f === startF + 1 || f === endF - 1)) ||
                (archetype === 'cross_chamber' && f === midF && Math.abs(r) === halfW - 1));

            setCell(gx, gz, kind, sid, {
              hasPillar: kind === 'room' && (isColonnade || isCenterMonument),
              hasProp: isOutdoorProp,
              hasLight: isLightCell,
            });
          }
        }

        // Optional recessed decorative side alcoves on unused side walls
        if (kind === 'room' && halfW >= 2 && archetype !== 'cross_chamber') {
          if (exitTurn !== -1 && rand() < 0.65) {
            const [lx, lz] = localToGrid(originGx, originGz, dir, midF, -(halfW + 1));
            if (isCellClear(lx, lz, sid)) {
              setCell(lx, lz, 'corridor', sid, { hasLight: true });
              addDoor(lx, lz, dirAxis(turnLeft(dir)), sid, true);
            }
          }
          if (exitTurn !== 1 && rand() < 0.65) {
            const [rx, rz] = localToGrid(originGx, originGz, dir, midF, halfW + 1);
            if (isCellClear(rx, rz, sid)) {
              setCell(rx, rz, 'corridor', sid, { hasLight: true });
              addDoor(rx, rz, dirAxis(turnRight(dir)), sid, true);
            }
          }
        }

        // Build scenic camera path through the room or courtyard
        const pushLocal = (f: number, r: number) => {
          const [px, pz] = localToGrid(originGx, originGz, dir, f, r);
          pushPathGrid(px, pz, kind, sid);
        };

        pushLocal(startF, 0);
        if (archetype === 'turn_rotunda' || archetype === 'cloister_yard') {
          // Sweep smoothly around the central monument!
          const skirtR = exitTurn === -1 ? -2 : exitTurn === 1 ? 2 : rand() < 0.5 ? 2 : -2;
          pushLocal(startF, skirtR);
          pushLocal(midF, skirtR);
          if (exitTurn === 0) {
            pushLocal(endF, skirtR);
            pushLocal(endF, exitOffsetR);
          }
        } else if (exitTurn === -1) {
          pushLocal(midF, 0);
          pushLocal(midF, -halfW);
        } else if (exitTurn === 1) {
          pushLocal(midF, 0);
          pushLocal(midF, halfW);
        } else if (exitOffsetR !== 0) {
          pushLocal(midF, 0);
          pushLocal(midF, exitOffsetR);
          pushLocal(endF, exitOffsetR);
        } else {
          pushLocal(midF, 0);
          pushLocal(endF, 0);
        }

        // Exit transition: from outdoor courtyards, frequently climb an open-air staircase up to a visible raised upper level!
        let placedOutdoorStair = false;
        if (kind === 'outdoor') {
          const [lastRoomGx, lastRoomGz] = [exGx - DIR_DX[exitDir], exGz - DIR_DZ[exitDir]];
          const canGoUp = cursorFloorY + LEVEL_STEP <= MAX_FLOOR_Y + 0.01;
          const canGoDown = cursorFloorY - LEVEL_STEP >= MIN_FLOOR_Y - 0.01;
          const preferUp = canGoUp && (cursorFloorY <= 0.1 || rand() < 0.72);
          const wantOutdoorStair = (preferUp && rand() < 0.76) || (!preferUp && canGoDown && rand() < 0.45);

          if (wantOutdoorStair) {
            const goUp = preferUp;
            const flights = goUp && cursorFloorY + LEVEL_STEP * 2 <= MAX_FLOOR_Y + 0.01 && rand() < 0.42 ? 2 : 1;
            const prevGx = cursorGx;
            const prevGz = cursorGz;
            const prevDir = cursorDir;
            cursorGx = lastRoomGx;
            cursorGz = lastRoomGz;
            cursorDir = exitDir;

            // Check clearance for the stair flight(s) + raised upper landing & optional 3-wide upper bastion facade
            if (isLocalBoxClear(cursorGx, cursorGz, exitDir, 1, flights + 2, 0, 0, sid)) {
              const carvedFlights = carveStaircase(exitDir, flights, goUp, true, sid);
              if (carvedFlights > 0) {
                placedOutdoorStair = true;
                // Carve raised upper-level landing directly visible from the lower courtyard
                const landKind: CellKind = goUp && rand() < 0.65 ? 'room' : 'corridor';
                const landGx = cursorGx + DIR_DX[exitDir];
                const landGz = cursorGz + DIR_DZ[exitDir];
                setCell(landGx, landGz, landKind, sid, { hasLight: true, floorY: cursorFloorY });
                pushPathGrid(landGx, landGz, landKind, sid, cursorFloorY);

                // When ascending from outside, flank the upper landing with raised bastion wings so the upper story looms solidly ahead
                if (goUp) {
                  for (const sideDir of [turnLeft(exitDir), turnRight(exitDir)]) {
                    const wingGx = landGx + DIR_DX[sideDir];
                    const wingGz = landGz + DIR_DZ[sideDir];
                    if (isCellClear(wingGx, wingGz, sid, landGx, landGz)) {
                      setCell(wingGx, wingGz, landKind, sid, {
                        hasLight: true,
                        floorY: cursorFloorY,
                      });
                    }
                  }
                }

                // Exit throat cell 1 step beyond the upper landing so the next sector can branch freely
                const exitThroatGx = landGx + DIR_DX[exitDir];
                const exitThroatGz = landGz + DIR_DZ[exitDir];
                if (isCellClear(exitThroatGx, exitThroatGz, sid, landGx, landGz)) {
                  cursorGx = exitThroatGx;
                  cursorGz = exitThroatGz;
                  cursorDir = exitDir;
                  setCell(cursorGx, cursorGz, 'corridor', sid, {
                    hasLight: true,
                    floorY: cursorFloorY,
                  });
                  pushPathGrid(cursorGx, cursorGz, 'corridor', sid, cursorFloorY);
                  if (rand() < Math.max(0.35, genDoorFreq)) {
                    addDoor(cursorGx, cursorGz, dirAxis(exitDir), sid);
                  }
                } else {
                  cursorGx = landGx;
                  cursorGz = landGz;
                  cursorDir = exitDir;
                }
              }
            }
            if (!placedOutdoorStair) {
              cursorGx = prevGx;
              cursorGz = prevGz;
              cursorDir = prevDir;
            }
          }
        }

        if (!placedOutdoorStair) {
          // Standard flat exit vestibule with optional blast door
          cursorGx = exGx;
          cursorGz = exGz;
          cursorDir = exitDir;
          setCell(cursorGx, cursorGz, 'corridor', sid, { hasLight: true });
          pushPathGrid(cursorGx, cursorGz, 'corridor', sid);
          if (rand() < Math.max(kind === 'outdoor' ? 0.4 : 0.25, genDoorFreq)) {
            addDoor(cursorGx, cursorGz, dirAxis(exitDir), sid);
          }
        }

        lastArchetype = archetype;
        sameKindStreak = lastSectorKind === kind ? sameKindStreak + 1 : 1;
        lastSectorKind = kind;
        return true;
      }

      return false;
    };

    let placedSpecial = false;
    if (sectorType === 'room' || sectorType === 'outdoor') {
      placedSpecial = tryPlaceRoomOrOutdoor(sectorType);
    }

    if (!placedSpecial) {
      // CORRIDOR SECTOR with 8 randomized archetypes (bulkhead halls, arch/octagonal/gothic tunnels, glass skybridges, & staircases)
      if (sid === 0) {
        // Clean opening runway heading North before branching freely
        const startLen = randInt(4, 5);
        carveCorridorLeg(cursorDir, startLen, sid, {
          allowDoor: true,
          allowAlcove: false,
          tunnelProfile: rand() < 0.6 ? pickTunnelProfile(false) : undefined,
        });
        lastArchetype = 'intro';
      } else {
        const corridorArchetypes = [
          'staircase',
          'staircase',
          'profiled_tunnel',
          'profiled_tunnel',
          'glass_skybridge',
          'winding',
          'straight_run',
          'chicane',
          'wide_gallery',
          't_junction_branch',
        ] as const;
        const pool = corridorArchetypes.filter((a) => a !== lastArchetype);
        const archetype = pool[Math.floor(rand() * pool.length)] ?? 'winding';

        if (archetype === 'staircase') {
          const dir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          // Short flat approach into the stairwell
          carveCorridorLeg(dir, randInt(1, 2), sid, {
            allowDoor: false,
            allowAlcove: false,
          });
          // Choose up or down biased gently toward keeping levels varied across [-6.4, +9.6]
          let goUp = rand() < 0.54 - cursorFloorY * 0.045;
          if (cursorFloorY <= MIN_FLOOR_Y + 0.01) goUp = true;
          if (cursorFloorY >= MAX_FLOOR_Y - 0.01) goUp = false;
          const flights = rand() < 0.45 ? 2 : 1;
          const carvedFlights = carveStaircase(dir, flights, goUp, false, sid);
          if (carvedFlights > 0) {
            // Flat landing corridor on the new level, then optional turn
            carveCorridorLeg(dir, randInt(2, 3), sid, {
              allowDoor: true,
              allowAlcove: true,
              tunnelProfile: rand() < 0.4 ? pickTunnelProfile(true) : undefined,
            });
            if (rand() < 0.5) {
              const turnDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
              carveCorridorLeg(turnDir, randInt(2, 4), sid, {
                allowDoor: false,
                allowAlcove: false,
                tunnelProfile: rand() < 0.45 ? pickTunnelProfile(true) : undefined,
              });
            }
          } else {
            // Tight space fallback
            const fallbackDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
            carveCorridorLeg(fallbackDir, randInt(3, 5), sid, {
              allowDoor: true,
              allowAlcove: true,
            });
          }
        } else if (archetype === 'glass_skybridge') {
          const dir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          const canSkybridge = cursorFloorY >= -0.01 && genOutdoorRatio > 0.05;
          const prof: MazeTunnelProfile = canSkybridge ? 'skybridge' : pickTunnelProfile(false);
          carveCorridorLeg(dir, randInt(4, 6), sid, {
            allowDoor: prof !== 'skybridge',
            allowAlcove: false,
            tunnelProfile: prof,
          });
          if (rand() < 0.45) {
            const turnDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
            carveCorridorLeg(turnDir, randInt(2, 4), sid, {
              allowDoor: true,
              allowAlcove: false,
              tunnelProfile: rand() < 0.5 ? pickTunnelProfile(false) : undefined,
            });
          }
        } else if (archetype === 'profiled_tunnel') {
          const dir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          const len = randInt(5, 8);
          const prof = pickTunnelProfile(false);
          carveCorridorLeg(dir, len, sid, {
            allowDoor: true,
            allowAlcove: false,
            tunnelProfile: prof,
          });
          // Optional second profiled tunnel leg after a rounded-corner turn
          if (rand() < 0.55) {
            const turnDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
            carveCorridorLeg(turnDir, randInt(3, 6), sid, {
              allowDoor: false,
              allowAlcove: false,
              tunnelProfile: pickTunnelProfile(true),
            });
          }
        } else if (archetype === 'straight_run') {
          const dir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          const len = randInt(5, 8);
          carveCorridorLeg(dir, len, sid, {
            allowDoor: true,
            allowAlcove: true,
            tunnelProfile: rand() < 0.5 ? pickTunnelProfile(true) : undefined,
          });
        } else if (archetype === 'wide_gallery') {
          const dir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          const len = randInt(4, 6);
          if (isLocalBoxClear(cursorGx, cursorGz, dir, 2, len, -1, 1, sid)) {
            const ox = cursorGx;
            const oz = cursorGz;
            // Entry cell
            const [eGx, eGz] = localToGrid(ox, oz, dir, 1, 0);
            setCell(eGx, eGz, 'corridor', sid, { hasLight: true });
            pushPathGrid(eGx, eGz, 'corridor', sid);
            if (rand() < genDoorFreq) addDoor(eGx, eGz, dirAxis(dir), sid);

            // 3-wide vaulted gallery corridor
            for (let f = 2; f <= len; f++) {
              for (let r = -1; r <= 1; r++) {
                const [gx, gz] = localToGrid(ox, oz, dir, f, r);
                setCell(gx, gz, 'corridor', sid, {
                  hasLight: r === 0 && f % 2 === 0,
                });
              }
            }
            const [midX, midZ] = localToGrid(ox, oz, dir, len, 0);
            pushPathGrid(midX, midZ, 'corridor', sid);
            cursorGx = midX;
            cursorGz = midZ;
            cursorDir = dir;
            // Exit step
            const exitDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
            carveCorridorLeg(exitDir, randInt(2, 3), sid, { allowDoor: false, allowAlcove: false });
          } else {
            const fallbackDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
            carveCorridorLeg(fallbackDir, randInt(3, 5), sid, { allowDoor: true, allowAlcove: true });
          }
        } else if (archetype === 't_junction_branch') {
          const approachDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          carveCorridorLeg(approachDir, randInt(2, 4), sid, {
            allowDoor: true,
            allowAlcove: false,
            tunnelProfile: rand() < 0.4 ? pickTunnelProfile(false) : undefined,
          });
          // Turn left or right, and carve a visible 2–3 cell dead-end branch in the opposite direction!
          const turnDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
          const deadDir: DirIdx =
            turnDir === turnLeft(approachDir) ? turnRight(approachDir) : turnLeft(approachDir);
          let dGx = cursorGx;
          let dGz = cursorGz;
          const deadLen = randInt(2, 3);
          for (let k = 0; k < deadLen; k++) {
            const nx = dGx + DIR_DX[deadDir];
            const nz = dGz + DIR_DZ[deadDir];
            if (!isCellClear(nx, nz, sid, dGx, dGz)) break;
            dGx = nx;
            dGz = nz;
            setCell(dGx, dGz, 'corridor', sid, { hasLight: k === 0 });
            if (k === deadLen - 1 && rand() < 0.7) {
              addDoor(dGx, dGz, dirAxis(deadDir), sid, true);
            }
          }
          carveCorridorLeg(turnDir, randInt(3, 5), sid, {
            allowDoor: true,
            allowAlcove: false,
            tunnelProfile: rand() < 0.45 ? pickTunnelProfile(true) : undefined,
          });
        } else if (archetype === 'chicane') {
          // Crisp S-curve or zigzag with decorative corner views
          const d1 = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, true);
          carveCorridorLeg(d1, randInt(2, 3), sid, { allowDoor: false, allowAlcove: true });
          const d2 = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
          carveCorridorLeg(d2, randInt(2, 4), sid, {
            allowDoor: true,
            allowAlcove: false,
            tunnelProfile: rand() < 0.5 ? pickTunnelProfile(true) : undefined,
          });
          const d3 = d2 === turnLeft(d1) ? turnRight(d2) : turnLeft(d2);
          const finalD3 = measureOpenRay(cursorGx, cursorGz, d3, sid, 4) >= 2
            ? d3
            : pickNextHeading(cursorGx, cursorGz, cursorDir, sid, false);
          carveCorridorLeg(finalD3, randInt(2, 4), sid, { allowDoor: true, allowAlcove: false });
        } else {
          // Multi-bend winding labyrinth (2 to 4 segments with varied lengths & random turns)
          const legs = randInt(2, 4);
          let totalCarved = 0;
          for (let leg = 0; leg < legs; leg++) {
            const nextDir = pickNextHeading(cursorGx, cursorGz, cursorDir, sid, leg === 0);
            const len = randInt(2, 5);
            const carved = carveCorridorLeg(nextDir, len, sid, {
              allowDoor: leg > 0 || len >= 3,
              allowAlcove: leg === 0 || rand() < 0.35,
              tunnelProfile: len >= 3 && rand() < 0.48 ? pickTunnelProfile(true) : undefined,
            });
            totalCarved += carved;
            if (carved === 0) break;
          }
          // Guaranteed escape if ever tightly boxed in so path length always advances
          if (totalCarved === 0) {
            for (let step = 0; step < 3; step++) {
              cursorGx += DIR_DX[cursorDir];
              cursorGz += DIR_DZ[cursorDir];
              setCell(cursorGx, cursorGz, 'corridor', sid, { hasLight: step === 1 });
              pushPathGrid(cursorGx, cursorGz, 'corridor', sid);
            }
          }
        }

        lastArchetype = archetype;
      }

      if (lastSectorKind === 'corridor') {
        sameKindStreak++;
      } else {
        lastSectorKind = 'corridor';
        sameKindStreak = 1;
      }
    }

    // Final safety guarantee: if no path node was added by a tight sector, extend straight ahead
    if (pathNodes.length === 0 || pathNodes[pathNodes.length - 1].sectorId !== sid) {
      for (let step = 0; step < 3; step++) {
        cursorGx += DIR_DX[cursorDir];
        cursorGz += DIR_DZ[cursorDir];
        setCell(cursorGx, cursorGz, 'corridor', sid, { hasLight: step === 1 });
        pushPathGrid(cursorGx, cursorGz, 'corridor', sid);
      }
    }

    rebuildPathSegments();
  };

  /** Prunes sectors far behind the camera to keep memory bounded forever without any position snap. */
  const pruneOldSectors = (minKeepSector: number, camX: number, camZ: number) => {
    for (const [k, cell] of cells) {
      if (cell.sectorId < minKeepSector) {
        cells.delete(k);
      }
    }
    for (let i = doors.length - 1; i >= 0; i--) {
      if (doors[i].sectorId < minKeepSector) {
        doors.splice(i, 1);
      }
    }
    // Trim old path nodes and re-project travelS exactly onto the rebuilt path so the camera never jumps
    let trimCount = 0;
    while (trimCount < pathNodes.length - 4 && pathNodes[trimCount + 1].sectorId < minKeepSector) {
      trimCount++;
    }
    if (trimCount > 0) {
      pathNodes.splice(0, trimCount);
      rebuildPathSegments();
      let bestS = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < pathSegments.length; i++) {
        const seg = pathSegments[i];
        if (!seg.isCurve || seg.cx === undefined || seg.cz === undefined) {
          const abx = seg.bx - seg.ax;
          const abz = seg.bz - seg.az;
          const lenSq = abx * abx + abz * abz;
          const t =
            lenSq > 1e-6
              ? Math.max(0, Math.min(1, ((camX - seg.ax) * abx + (camZ - seg.az) * abz) / lenSq))
              : 0;
          const px = seg.ax + abx * t;
          const pz = seg.az + abz * t;
          const dSq = (camX - px) * (camX - px) + (camZ - pz) * (camZ - pz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestS = seg.startS + seg.length * t;
          }
        } else {
          const steps = 8;
          for (let s = 0; s <= steps; s++) {
            const u = s / steps;
            const inv = 1 - u;
            const px = inv * inv * seg.ax + 2 * inv * u * seg.cx + u * u * seg.bx;
            const pz = inv * inv * seg.az + 2 * inv * u * seg.cz + u * u * seg.bz;
            const dSq = (camX - px) * (camX - px) + (camZ - pz) * (camZ - pz);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestS = seg.startS + seg.length * u;
            }
          }
        }
      }
      travelS = bestS;
    }
  };

  /** Returns true if world position (wx, wz) stays at least `minDist` clear of every path segment & corner fillet. */
  const hasPathClearance = (wx: number, wz: number, minDist: number): boolean => {
    const minDistSq = minDist * minDist;
    const distPointToSegSq = (
      px: number,
      pz: number,
      ax: number,
      az: number,
      bx: number,
      bz: number,
    ): number => {
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1e-6) {
        const dx = px - ax;
        const dz = pz - az;
        return dx * dx + dz * dz;
      }
      const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
      const cx = ax + abx * t;
      const cz = az + abz * t;
      const dx = px - cx;
      const dz = pz - cz;
      return dx * dx + dz * dz;
    };

    for (let i = 0; i < pathSegments.length; i++) {
      const seg = pathSegments[i];
      if (!seg.isCurve || seg.cx === undefined || seg.cz === undefined) {
        if (distPointToSegSq(wx, wz, seg.ax, seg.az, seg.bx, seg.bz) < minDistSq) {
          return false;
        }
      } else {
        let prevX = seg.ax;
        let prevZ = seg.az;
        const steps = 6;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          const inv = 1 - u;
          const nx = inv * inv * seg.ax + 2 * inv * u * seg.cx + u * u * seg.bx;
          const nz = inv * inv * seg.az + 2 * inv * u * seg.cz + u * u * seg.bz;
          if (distPointToSegSq(wx, wz, prevX, prevZ, nx, nz) < minDistSq) {
            return false;
          }
          prevX = nx;
          prevZ = nz;
        }
      }
    }
    return true;
  };

  /** Packs all visible grid cells into per-theme instanced meshes (only runs when advancing sectors or changing settings). */
  const rebuildInstancedGeometry = () => {
    for (const bucket of styleBuckets.values()) {
      bucket.wallCount = 0;
      bucket.inFloorCount = 0;
      bucket.outFloorCount = 0;
      bucket.ceilCount = 0;
      bucket.pillarCount = 0;
      bucket.capCount = 0;
      bucket.frameCount = 0;
      bucket.propCount = 0;
      for (const p of SOLID_TUNNEL_PROFILES) {
        bucket.tunnelCounts[p] = 0;
      }
      for (const p of ALL_TUNNEL_PROFILES) {
        bucket.ribCounts[p] = 0;
        bucket.portalCounts[p] = 0;
      }
      bucket.filletCount = 0;
      bucket.coveCount = 0;
      bucket.stairFlightCount = 0;
      bucket.stairCeilingCount = 0;
      bucket.stairParapetCount = 0;
    }
    let lightCount = 0;
    let stairNoseCount = 0;
    let wallBezelCount = 0;
    let skybridgeGlassCount = 0;
    for (const kind of DOOM_WALL_SCREEN_KINDS) {
      wallScreenCounts[kind] = 0;
    }
    const doorCellSet = new Set<string>();
    for (let i = 0; i < doors.length; i++) {
      doorCellSet.add(cellKey(doors[i].gx, doors[i].gz));
    }

    // Collect outdoor & skybridge cells so every indoor structure emits solid outward-facing facades & roofs
    const outdoorCells: MazeCell[] = [];
    let globalMinOutdoorY = Infinity;
    let hasSkybridge = false;
    for (const cell of cells.values()) {
      if (cell.kind === 'outdoor') {
        outdoorCells.push(cell);
        if (cell.floorY < globalMinOutdoorY) globalMinOutdoorY = cell.floorY;
      } else if (cell.tunnelProfile === 'skybridge') {
        hasSkybridge = true;
        if (cell.floorY < globalMinOutdoorY) globalMinOutdoorY = cell.floorY;
      }
    }
    const hasAnyOutdoor = outdoorCells.length > 0 || hasSkybridge;
    if (!hasAnyOutdoor) globalMinOutdoorY = 0;

    // Identify clean straight 1-wide flat corridor cells that render as profiled tunnels or glass skybridges
    const tunnelCellMap = new Map<string, { axis: 'ns' | 'ew'; profile: MazeTunnelProfile }>();
    for (const [k, cell] of cells) {
      if (cell.kind !== 'corridor' || !cell.tunnelProfile || cell.stair || doorCellSet.has(k)) continue;
      const cN = cells.get(cellKey(cell.gx, cell.gz - 1));
      const cS = cells.get(cellKey(cell.gx, cell.gz + 1));
      const cW = cells.get(cellKey(cell.gx - 1, cell.gz));
      const cE = cells.get(cellKey(cell.gx + 1, cell.gz));
      if (
        cN &&
        cS &&
        !cW &&
        !cE &&
        !cN.stair &&
        !cS.stair &&
        Math.abs(cN.floorY - cell.floorY) < 0.05 &&
        Math.abs(cS.floorY - cell.floorY) < 0.05
      ) {
        tunnelCellMap.set(k, { axis: 'ns', profile: cell.tunnelProfile });
      } else if (
        cW &&
        cE &&
        !cN &&
        !cS &&
        !cW.stair &&
        !cE.stair &&
        Math.abs(cW.floorY - cell.floorY) < 0.05 &&
        Math.abs(cE.floorY - cell.floorY) < 0.05
      ) {
        tunnelCellMap.set(k, { axis: 'ew', profile: cell.tunnelProfile });
      }
    }

    const _projOut = { s: 0, tx: 0, tz: -1 };
    const projectToPath = (px: number, pz: number): { s: number; tx: number; tz: number } => {
      let bestDistSq = Infinity;
      let bestS = 0;
      let bestTx = 0;
      let bestTz = -1;
      for (let i = 0; i < pathSegments.length; i++) {
        const seg = pathSegments[i];
        const dx = seg.bx - seg.ax;
        const dz = seg.bz - seg.az;
        const lenSq = dx * dx + dz * dz;
        const t =
          lenSq > 1e-6
            ? THREE.MathUtils.clamp(((px - seg.ax) * dx + (pz - seg.az) * dz) / lenSq, 0, 1)
            : 0;
        const cx = seg.ax + dx * t;
        const cz = seg.az + dz * t;
        const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestS = seg.startS + seg.length * t;
          const invLen = lenSq > 1e-6 ? 1 / Math.sqrt(lenSq) : 0;
          bestTx = dx * invLen;
          bestTz = dz * invLen;
        }
      }
      _projOut.s = bestS;
      _projOut.tx = bestTx;
      _projOut.tz = bestTz;
      return _projOut;
    };

    const pushWall = (
      bucket: StyleRenderBucket,
      x: number,
      y: number,
      z: number,
      rotY: number,
      w: number,
      h: number,
      thickness = WALL_THICK,
    ) => {
      if (bucket.wallCount >= MAX_WALLS) return;
      const idx = bucket.wallCount++;
      _pos.set(x, y, z);
      _euler.set(0, rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(w, h, thickness);
      _mat.compose(_pos, _quat, _scale);
      bucket.wallMesh.setMatrixAt(idx, _mat);
      const proj = projectToPath(x, z);
      const spanX = (Math.cos(rotY) * proj.tx - Math.sin(rotY) * proj.tz) * w;
      bucket.wallPathAttr.setXYZ(idx, proj.s, spanX, 0);
    };

    const pushStackedWall = (
      bucket: StyleRenderBucket,
      x: number,
      yBottom: number,
      yTop: number,
      z: number,
      rotY: number,
      w: number,
      thickness = WALL_THICK,
    ) => {
      const totalH = yTop - yBottom;
      if (totalH <= 0.05) return;
      const panels = Math.max(1, Math.ceil(totalH / (H_CORR + 1.4)));
      const panelH = totalH / panels;
      for (let p = 0; p < panels; p++) {
        pushWall(bucket, x, yBottom + (p + 0.5) * panelH, z, rotY, w, panelH, thickness);
      }
    };

    const pushLight = (
      style: DoomMazeStyle,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      useAccent: boolean,
    ) => {
      if (lightCount >= MAX_LIGHTS) return;
      resolveStyleColors(style, _primaryCol, _accentCol);
      _pos.set(x, y, z);
      _quat.identity();
      _scale.set(sx, sy, sz);
      _mat.compose(_pos, _quat, _scale);
      lightStripMesh.setMatrixAt(lightCount, _mat);
      lightStripMesh.setColorAt(lightCount, useAccent ? _accentCol : _primaryCol);
      const proj = projectToPath(x, z);
      lightStripMeta[lightCount] = { style, useAccent, pathS: proj.s };
      lightCount++;
    };

    const pushProp = (
      bucket: StyleRenderBucket,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
    ) => {
      if (bucket.propCount >= MAX_PROPS) return;
      _pos.set(x, y, z);
      _quat.identity();
      _scale.set(sx, sy, sz);
      _mat.compose(_pos, _quat, _scale);
      bucket.propMesh.setMatrixAt(bucket.propCount++, _mat);
    };

    const cellCeilingHeight = (kind: CellKind): number => {
      if (kind === 'room') return H_ROOM;
      if (kind === 'corridor') return H_CORR;
      return H_OUTDOOR_WALL;
    };

    const cellEdgeTopY = (c: MazeCell, fromGx: number, fromGz: number): number => {
      if (c.stair) {
        const upDx = DIR_DX[c.stair.upDir];
        const upDz = DIR_DZ[c.stair.upDir];
        const atTopEnd = fromGx === c.gx + upDx && fromGz === c.gz + upDz;
        const atBotEnd = fromGx === c.gx - upDx && fromGz === c.gz - upDz;
        const edgeFloor = atTopEnd
          ? c.floorY + c.stair.rise
          : atBotEnd
            ? c.floorY
            : c.floorY + c.stair.rise;
        // Doorway opening into an indoor cell at either end of a staircase is full corridor height (H_CORR)
        return edgeFloor + H_CORR;
      }
      return c.floorY + cellCeilingHeight(c.kind);
    };

    const findLowestNearbyOutdoorY = (gx: number, gz: number, maxFloorY: number): number | null => {
      let lowest: number | null = null;
      for (let i = 0; i < outdoorCells.length; i++) {
        const oc = outdoorCells[i];
        const dist = Math.abs(oc.gx - gx) + Math.abs(oc.gz - gz);
        if (dist > 0 && dist <= 12 && oc.floorY <= maxFloorY + 0.15) {
          if (lowest === null || oc.floorY < lowest) {
            lowest = oc.floorY;
          }
        }
      }
      return lowest;
    };

    const dirs = [
      { dir: 0 as DirIdx, dx: 0, dz: -1, rotY: 0, offX: 0, offZ: -CELL * 0.5 }, // North face (normal +Z)
      { dir: 2 as DirIdx, dx: 0, dz: 1, rotY: Math.PI, offX: 0, offZ: CELL * 0.5 }, // South face (normal -Z)
      { dir: 3 as DirIdx, dx: -1, dz: 0, rotY: Math.PI * 0.5, offX: -CELL * 0.5, offZ: 0 }, // West face (normal +X)
      { dir: 1 as DirIdx, dx: 1, dz: 0, rotY: -Math.PI * 0.5, offX: CELL * 0.5, offZ: 0 }, // East face (normal -X)
    ];

    /**
     * Computes clean horizontal end adjustments for a thick wall on `(cell.gx, cell.gz)` facing `d`:
     * - Extends N/S walls by `+WALL_THICK` on ends where the perpendicular neighbor is empty so outer corners close solidly.
     * - Trims ends by `-WALL_THICK` where a diagonal cell emits a perpendicular thick wall covering `[yBot, yTop]` to avoid corner Z-fighting,
     *   while keeping free ends (such as outdoor stair edges) at full width so their solid end-caps show cleanly.
     */
    const pushThickCellWall = (
      bucket: StyleRenderBucket,
      cell: MazeCell,
      d: (typeof dirs)[number],
      wx: number,
      wz: number,
      yBot: number,
      yTop: number,
      allowCornerTrim = true,
    ) => {
      if (yTop - yBot <= 0.05) return;
      const leftDir = turnLeft(d.dir);
      const rightDir = turnRight(d.dir);

      const calcEndDelta = (endDir: DirIdx): number => {
        const edx = DIR_DX[endDir];
        const edz = DIR_DZ[endDir];
        const adj = cells.get(cellKey(cell.gx + edx, cell.gz + edz));
        if (!adj) {
          // Concave interior / convex exterior corner: N/S walls extend to close the square corner block
          return d.dz !== 0 ? WALL_THICK : 0;
        }
        if (!allowCornerTrim) return 0;
        const diagGx = cell.gx + d.dx + edx;
        const diagGz = cell.gz + d.dz + edz;
        const diagKey = cellKey(diagGx, diagGz);
        const diag = cells.get(diagKey);
        if (!diag || diag.stair?.outdoor || tunnelCellMap.has(diagKey)) {
          return 0;
        }
        const diagBot = hasAnyOutdoor ? Math.min(diag.floorY, globalMinOutdoorY) : diag.floorY;
        const diagTop = diag.stair
          ? diag.floorY + diag.stair.rise + H_CORR + (hasAnyOutdoor ? 0.3 : 0)
          : diag.floorY +
            cellCeilingHeight(diag.kind) +
            (diag.kind !== 'outdoor' && hasAnyOutdoor ? 0.35 : 0);

        const diagCoversSelf = diagBot <= yBot + 0.05 && diagTop >= yTop - 0.05;
        const selfCoversDiag = yBot <= diagBot + 0.05 && yTop >= diagTop - 0.05;
        if (diagCoversSelf && (!selfCoversDiag || d.dx !== 0)) {
          return -WALL_THICK;
        }
        return 0;
      };

      const leftDelta = calcEndDelta(leftDir);
      const rightDelta = calcEndDelta(rightDir);
      const wallW = CELL + leftDelta + rightDelta;
      if (wallW <= 0.05) return;
      const shiftLocalX = (rightDelta - leftDelta) * 0.5;
      const cx = wx + d.offX + DIR_DX[rightDir] * shiftLocalX;
      const cz = wz + d.offZ + DIR_DZ[rightDir] * shiftLocalX;
      pushStackedWall(bucket, cx, yBot, yTop, cz, d.rotY, wallW);
    };

    for (const cell of cells.values()) {
      const bucket = getBucket(cell.style);
      const wx = cell.gx * CELL;
      const wz = cell.gz * CELL;
      const baseY = cell.floorY;
      const nearbyOutdoorY = findLowestNearbyOutdoorY(cell.gx, cell.gz, baseY);

      // 0. Staircase Cell (indoor shaft or open-air outdoor flight)
      if (cell.stair) {
        const stairRotY = DIR_UP_ROT_Y[cell.stair.upDir];
        const rise = cell.stair.rise;
        const topY = baseY + rise;

        if (bucket.stairFlightCount < MAX_STAIRS) {
          _pos.set(wx, baseY, wz);
          _euler.set(0, stairRotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _mat.compose(_pos, _quat, _scale);
          bucket.stairFlightMesh.setMatrixAt(bucket.stairFlightCount++, _mat);
        }

        if (stairNoseCount < MAX_STAIRS) {
          resolveStyleColors(cell.style, _primaryCol, _accentCol);
          _pos.set(wx, baseY, wz);
          _euler.set(0, stairRotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _mat.compose(_pos, _quat, _scale);
          stairNoseMesh.setMatrixAt(stairNoseCount, _mat);
          _tmpCol.copy(_accentCol).lerp(_primaryCol, 0.25);
          stairNoseMesh.setColorAt(stairNoseCount, _tmpCol);
          stairNoseMeta[stairNoseCount] = { style: cell.style, pathS: projectToPath(wx, wz).s };
          stairNoseCount++;
        }

        if (cell.stair.outdoor) {
          // Low sloped parapets flanking outdoor stairs so sky & upper level ahead stay unobstructed
          if (bucket.stairParapetCount < MAX_STAIRS) {
            const spIdx = bucket.stairParapetCount++;
            _pos.set(wx, baseY, wz);
            _euler.set(0, stairRotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.stairParapetMesh.setMatrixAt(spIdx, _mat);
            const proj = projectToPath(wx, wz);
            const spanZ = Math.sin(stairRotY) * proj.tx + Math.cos(stairRotY) * proj.tz;
            bucket.stairParapetPathAttr.setXYZ(spIdx, proj.s, 0, spanZ);
          }

          // Solid masonry substructure under elevated outdoor staircases (e.g., 2nd flight viewed from lower courtyard)
          if (hasAnyOutdoor && baseY > globalMinOutdoorY + 0.1) {
            for (const d of dirs) {
              const nb = cells.get(cellKey(cell.gx + d.dx, cell.gz + d.dz));
              if (!nb || nb.floorY < baseY - 0.1) {
                pushStackedWall(
                  bucket,
                  wx + d.offX,
                  globalMinOutdoorY,
                  baseY,
                  wz + d.offZ,
                  d.rotY + Math.PI,
                  CELL,
                );
              }
            }
          }
        } else {
          // Indoor staircase: sloped ceiling, tall thick enclosing side walls, overhead light bar
          if (bucket.stairCeilingCount < MAX_STAIRS) {
            _pos.set(wx, baseY, wz);
            _euler.set(0, stairRotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.stairCeilingMesh.setMatrixAt(bucket.stairCeilingCount++, _mat);
          }

          const stairCeilTop = topY + H_CORR;
          const stairWallTop = hasAnyOutdoor ? stairCeilTop + 0.3 : stairCeilTop;
          const stairExtBot = hasAnyOutdoor ? Math.min(baseY, globalMinOutdoorY) : baseY;
          for (const d of dirs) {
            const nb = cells.get(cellKey(cell.gx + d.dx, cell.gz + d.dz));
            if (!nb) {
              pushThickCellWall(bucket, cell, d, wx, wz, baseY, stairWallTop, true);
              if (hasAnyOutdoor && stairExtBot < baseY - 0.05) {
                pushThickCellWall(bucket, cell, d, wx, wz, stairExtBot, baseY, true);
              }
            } else if (hasAnyOutdoor) {
              // Close exterior roofline step where the stairwell roof sits above an adjacent lower corridor
              const nbTop = cellEdgeTopY(nb, cell.gx, cell.gz);
              if (stairWallTop > nbTop + 0.25) {
                pushThickCellWall(bucket, cell, d, wx, wz, nbTop, stairWallTop, false);
              }
            }
          }

          if (cell.hasLight) {
            const ns = dirAxis(cell.stair.upDir) === 'ns';
            pushLight(
              cell.style,
              wx,
              baseY + rise * 0.5 + H_CORR - 0.22,
              wz,
              ns ? 2.0 : 0.65,
              0.16,
              ns ? 0.65 : 2.0,
              true,
            );
          }

          if (hasAnyOutdoor && bucket.outFloorCount < MAX_FLOORS) {
            _pos.set(wx, stairCeilTop + 0.3, wz);
            _euler.set(-Math.PI * 0.5, 0, 0);
            _quat.setFromEuler(_euler);
            _scale.set(CELL, CELL, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.outdoorFloorMesh.setMatrixAt(bucket.outFloorCount++, _mat);
          }
        }
        continue;
      }

      // 1. Floor quad
      _pos.set(wx, baseY, wz);
      _euler.set(-Math.PI * 0.5, 0, 0);
      _quat.setFromEuler(_euler);
      _scale.set(CELL, CELL, 1);
      _mat.compose(_pos, _quat, _scale);
      if (cell.kind === 'outdoor') {
        if (bucket.outFloorCount < MAX_FLOORS) {
          bucket.outdoorFloorMesh.setMatrixAt(bucket.outFloorCount++, _mat);
        }
      } else if (bucket.inFloorCount < MAX_FLOORS) {
        bucket.indoorFloorMesh.setMatrixAt(bucket.inFloorCount++, _mat);
      }

      const kSelf = cellKey(cell.gx, cell.gz);
      const isDoorCell = doorCellSet.has(kSelf);
      const tunnelInfo = tunnelCellMap.get(kSelf);

      // 2. Profiled Tunnels (Barrel-Vault Arch, Octagonal Conduit, Gothic Arch, & Glass Skybridge)
      if (tunnelInfo) {
        const { axis: tunnelAxis, profile } = tunnelInfo;
        const rotY = tunnelAxis === 'ns' ? 0 : Math.PI * 0.5;
        const ends =
          tunnelAxis === 'ns'
            ? [
                { dx: 0, dz: -1 },
                { dx: 0, dz: 1 },
              ]
            : [
                { dx: -1, dz: 0 },
                { dx: 1, dz: 0 },
              ];

        if (profile === 'skybridge') {
          // Translucent curved glass canopy overhead
          if (skybridgeGlassCount < MAX_TUNNELS) {
            _pos.set(wx, baseY, wz);
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            _mat.compose(_pos, _quat, _scale);
            skybridgeGlassMesh.setMatrixAt(skybridgeGlassCount++, _mat);
          }

          // Curved structural arch ribs overhead against the open sky
          if (bucket.ribCounts.skybridge + 2 <= MAX_TUNNELS * 2) {
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            for (const offset of [-CELL * 0.25, CELL * 0.25]) {
              _pos.set(
                tunnelAxis === 'ew' ? wx + offset : wx,
                baseY,
                tunnelAxis === 'ns' ? wz + offset : wz,
              );
              _mat.compose(_pos, _quat, _scale);
              bucket.tunnelRibMeshes.skybridge.setMatrixAt(bucket.ribCounts.skybridge++, _mat);
            }
          }

          // Waist-high armored side parapets + glowing handrail strips + masonry foundation
          for (const d of dirs) {
            if (!cells.has(cellKey(cell.gx + d.dx, cell.gz + d.dz))) {
              pushStackedWall(
                bucket,
                wx + d.offX,
                baseY,
                baseY + SKYBRIDGE_PARAPET_H,
                wz + d.offZ,
                d.rotY,
                CELL,
                0.44,
              );
              if (baseY > globalMinOutdoorY + 0.05) {
                pushStackedWall(
                  bucket,
                  wx + d.offX,
                  globalMinOutdoorY,
                  baseY,
                  wz + d.offZ,
                  d.rotY,
                  CELL,
                  0.44,
                );
              }
              const alongX = d.dz !== 0;
              pushLight(
                cell.style,
                wx + d.offX - d.dx * 0.18,
                baseY + SKYBRIDGE_PARAPET_H + 0.06,
                wz + d.offZ - d.dz * 0.18,
                alongX ? CELL - 0.2 : 0.1,
                0.08,
                alongX ? 0.1 : CELL - 0.2,
                false,
              );
            }
          }

          // Arched bulkhead portal caps where skybridge meets rooms or other corridors
          for (const end of ends) {
            const nbInfo = tunnelCellMap.get(cellKey(cell.gx + end.dx, cell.gz + end.dz));
            if (
              (!nbInfo || nbInfo.axis !== tunnelAxis || nbInfo.profile !== 'skybridge') &&
              bucket.portalCounts.skybridge < MAX_TUNNELS
            ) {
              _pos.set(wx + end.dx * CELL * 0.5, baseY, wz + end.dz * CELL * 0.5);
              _euler.set(0, rotY, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1, 1, 1);
              _mat.compose(_pos, _quat, _scale);
              bucket.tunnelPortalMeshes.skybridge.setMatrixAt(bucket.portalCounts.skybridge++, _mat);
            }
          }
        } else {
          // Solid profiled tunnel (arch | octagonal | gothic)
          const prof: SolidTunnelProfile = profile;
          if (bucket.tunnelCounts[prof] < MAX_TUNNELS) {
            const tIdx = bucket.tunnelCounts[prof]++;
            _pos.set(wx, baseY, wz);
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(MAZE_TUNNEL_WIDTH_SCALE, 1, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.tunnelVaultMeshes[prof].setMatrixAt(tIdx, _mat);
            const proj = projectToPath(wx, wz);
            const spanZ = Math.sin(rotY) * proj.tx + Math.cos(rotY) * proj.tz;
            bucket.tunnelPathAttrs[prof].setXYZ(tIdx, proj.s, 0, spanZ);
          }

          // Two curved/faceted structural interior ribs per tunnel cell
          if (bucket.ribCounts[prof] + 2 <= MAX_TUNNELS * 2) {
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(MAZE_TUNNEL_WIDTH_SCALE, 1, 1);
            for (const offset of [-CELL * 0.25, CELL * 0.25]) {
              _pos.set(
                tunnelAxis === 'ew' ? wx + offset : wx,
                baseY,
                tunnelAxis === 'ns' ? wz + offset : wz,
              );
              _mat.compose(_pos, _quat, _scale);
              bucket.tunnelRibMeshes[prof].setMatrixAt(bucket.ribCounts[prof]++, _mat);
            }
          }

          // Overhead crown light strip hugging the tunnel apex
          if (cell.hasLight) {
            const apexY = prof === 'gothic' ? baseY + H_CORR - 0.28 : baseY + H_CORR - 0.16;
            if (tunnelAxis === 'ns') {
              pushLight(cell.style, wx, apexY, wz, 0.48, 0.14, 2.8, false);
            } else {
              pushLight(cell.style, wx, apexY, wz, 2.8, 0.14, 0.48, false);
            }
          }

          // Matching bulkhead portal caps where this tunnel meets a room or different tunnel profile
          for (const end of ends) {
            const nbInfo = tunnelCellMap.get(cellKey(cell.gx + end.dx, cell.gz + end.dz));
            if (
              (!nbInfo || nbInfo.axis !== tunnelAxis || nbInfo.profile !== prof) &&
              bucket.portalCounts[prof] < MAX_TUNNELS
            ) {
              _pos.set(wx + end.dx * CELL * 0.5, baseY, wz + end.dz * CELL * 0.5);
              _euler.set(0, rotY, 0);
              _quat.setFromEuler(_euler);
              _scale.set(1, 1, 1);
              _mat.compose(_pos, _quat, _scale);
              bucket.tunnelPortalMeshes[prof].setMatrixAt(bucket.portalCounts[prof]++, _mat);
            }
          }

          // Exterior shell so solid tunnels look architectural from outdoor courtyards & skybridges
          if (hasAnyOutdoor) {
            const extBot = Math.min(baseY, globalMinOutdoorY);
            const extTop = baseY + H_CORR + 0.3;
            for (const d of dirs) {
              if (!cells.has(cellKey(cell.gx + d.dx, cell.gz + d.dz))) {
                pushStackedWall(
                  bucket,
                  wx + d.offX + d.dx * 0.04,
                  extBot,
                  extTop,
                  wz + d.offZ + d.dz * 0.04,
                  d.rotY,
                  CELL,
                );
              }
            }
            if (bucket.outFloorCount < MAX_FLOORS) {
              _pos.set(wx, extTop, wz);
              _euler.set(-Math.PI * 0.5, 0, 0);
              _quat.setFromEuler(_euler);
              _scale.set(CELL, CELL, 1);
              _mat.compose(_pos, _quat, _scale);
              bucket.outdoorFloorMesh.setMatrixAt(bucket.outFloorCount++, _mat);
            }
          }
        }
        continue;
      }

      // 2b. Ceiling quad (ONLY indoor non-tunnel corridors & rooms; outdoor cells stay open to the sky!)
      if (cell.kind !== 'outdoor' && bucket.ceilCount < MAX_CEILINGS) {
        const ch = cell.kind === 'room' ? H_ROOM : H_CORR;
        _pos.set(wx, baseY + ch, wz);
        _euler.set(Math.PI * 0.5, 0, 0);
        _quat.setFromEuler(_euler);
        _scale.set(CELL, CELL, 1);
        _mat.compose(_pos, _quat, _scale);
        bucket.ceilingMesh.setMatrixAt(bucket.ceilCount++, _mat);

        // Recessed audio-reactive ceiling light bar
        if (cell.hasLight) {
          pushLight(cell.style, wx, baseY + ch - 0.14, wz, 2.2, 0.18, 0.65, cell.kind === 'room');
        }
      }

      // 3. Walls on solid boundaries, level retaining steps, & height transitions
      const myH = cellCeilingHeight(cell.kind);
      const myTop = baseY + myH;
      const canPlaceWallScreen =
        cell.kind !== 'outdoor' &&
        curWallScreenFreq > 0.005 &&
        curWallEnabledKinds.length > 0 &&
        !isDoorCell;
      let placedScreenInCell = false;

      const hasN = cells.has(cellKey(cell.gx, cell.gz - 1));
      const hasS = cells.has(cellKey(cell.gx, cell.gz + 1));
      const hasW = cells.has(cellKey(cell.gx - 1, cell.gz));
      const hasE = cells.has(cellKey(cell.gx + 1, cell.gz));

      for (const d of dirs) {
        const neighbor = cells.get(cellKey(cell.gx + d.dx, cell.gz + d.dz));
        if (!neighbor) {
          // Solid 3D thick wall (both interior & exterior faces, side returns, and top coping)
          const wallTop = cell.kind !== 'outdoor' && hasAnyOutdoor ? myTop + 0.35 : myTop;
          pushThickCellWall(bucket, cell, d, wx, wz, baseY, wallTop, true);

          if (hasAnyOutdoor) {
            // Lower masonry substructure when this elevated room/courtyard rises above lower outdoor areas
            if (globalMinOutdoorY < baseY - 0.05) {
              pushThickCellWall(bucket, cell, d, wx, wz, globalMinOutdoorY, baseY, true);
            }

            // Upper-level exterior roofline battlements & glowing cornice trim facing nearby lower outdoor spaces
            if (cell.kind !== 'outdoor' && nearbyOutdoorY !== null && baseY > nearbyOutdoorY + 0.5) {
              const alongX = d.dz !== 0;
              const wallMidOut = WALL_THICK * 0.5;
              const battDepth = WALL_THICK + 0.14;
              for (const mOff of [-CELL * 0.28, CELL * 0.28]) {
                const bx = wx + d.offX + (alongX ? mOff : d.dx * wallMidOut);
                const bz = wz + d.offZ + (alongX ? d.dz * wallMidOut : mOff);
                pushProp(
                  bucket,
                  bx,
                  wallTop + 0.55,
                  bz,
                  alongX ? 1.8 : battDepth,
                  1.1,
                  alongX ? battDepth : 1.8,
                );
              }
              pushLight(
                cell.style,
                wx + d.offX + d.dx * (WALL_THICK + 0.09),
                baseY + 0.35,
                wz + d.offZ + d.dz * (WALL_THICK + 0.09),
                alongX ? CELL * 0.76 : 0.16,
                0.24,
                alongX ? 0.16 : CELL * 0.76,
                true,
              );
            }
          }

          // Smooth curved wall-to-ceiling cove molding on indoor non-door walls
          if (cell.kind !== 'outdoor' && !isDoorCell && bucket.coveCount < MAX_CEILING_COVES) {
            _pos.set(wx + d.offX, myTop, wz + d.offZ);
            _euler.set(0, d.rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, 1, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.ceilingCoveMesh.setMatrixAt(bucket.coveCount++, _mat);
          }

          // Occasional live Spectrum / VU / Waveform / Scroller monitor mounted on indoor walls
          if (canPlaceWallScreen && !placedScreenInCell && wallBezelCount < MAX_WALL_SCREENS) {
            const screenRoll = hash2(
              cell.gx * 13 + d.dx * 3,
              cell.gz * 17 + d.dz * 5,
              genSeed + 41,
            );
            if (screenRoll < curWallScreenFreq * 0.48) {
              const kindRoll = hash2(
                cell.gx * 7 + 19 + d.dx,
                cell.gz * 11 + 29 + d.dz,
                genSeed + 97,
              );
              const kind =
                curWallEnabledKinds[
                  Math.floor(kindRoll * curWallEnabledKinds.length) % curWallEnabledKinds.length
                ];
              if (wallScreenCounts[kind] < MAX_WALL_SCREENS) {
                const screenY = baseY + 2.72;
                const nx = -d.dx;
                const nz = -d.dz;

                // Recessed metallic monitor bezel proud of the wall
                _pos.set(wx + d.offX + nx * 0.07, screenY, wz + d.offZ + nz * 0.07);
                _euler.set(0, d.rotY, 0);
                _quat.setFromEuler(_euler);
                _scale.set(5.18, 2.72, 0.14);
                _mat.compose(_pos, _quat, _scale);
                wallScreenBezelMesh.setMatrixAt(wallBezelCount++, _mat);

                // Live 2:1 display quad flush on front face of bezel
                _pos.set(wx + d.offX + nx * 0.146, screenY, wz + d.offZ + nz * 0.146);
                _scale.set(4.86, 2.43, 1);
                _mat.compose(_pos, _quat, _scale);
                wallScreenMeshes[kind].setMatrixAt(wallScreenCounts[kind]++, _mat);

                placedScreenInCell = true;
              }
            }
          }

          // Crenellated fortress battlements centered squarely on top of thick outdoor perimeter walls
          if (cell.kind === 'outdoor') {
            const alongX = d.dz !== 0;
            const wallMidOut = WALL_THICK * 0.5;
            const battDepth = WALL_THICK + 0.14;
            for (const mOff of [-CELL * 0.25, CELL * 0.25]) {
              const bx = wx + d.offX + (alongX ? mOff : d.dx * wallMidOut);
              const bz = wz + d.offZ + (alongX ? d.dz * wallMidOut : mOff);
              pushProp(
                bucket,
                bx,
                baseY + H_OUTDOOR_WALL + 0.65,
                bz,
                alongX ? 1.85 : battDepth,
                1.3,
                alongX ? battDepth : 1.85,
              );
            }
          }
        } else {
          // Retaining wall if an adjacent non-stair walkable cell sits on a higher floor level
          if (!neighbor.stair && neighbor.floorY > baseY + 0.15) {
            pushStackedWall(bucket, wx + d.offX, baseY, neighbor.floorY, wz + d.offZ, d.rotY, CELL);
          }

          // Illuminated portal lintel framing the indoor entrance at the top or bottom of an outdoor staircase
          if (cell.kind !== 'outdoor' && neighbor.stair?.outdoor) {
            const alongX = d.dz !== 0;
            const doorTop = Math.min(myTop, baseY + H_CORR);
            const lintelMidOut = WALL_THICK * 0.5;
            const lintelDepth = WALL_THICK + 0.24;
            pushProp(
              bucket,
              wx + d.offX + d.dx * lintelMidOut,
              doorTop + 0.25,
              wz + d.offZ + d.dz * lintelMidOut,
              alongX ? CELL : lintelDepth,
              0.75,
              alongX ? lintelDepth : CELL,
            );
            pushLight(
              cell.style,
              wx + d.offX + d.dx * (WALL_THICK + 0.16),
              doorTop - 0.18,
              wz + d.offZ + d.dz * (WALL_THICK + 0.16),
              alongX ? CELL * 0.72 : 0.18,
              0.24,
              alongX ? 0.18 : CELL * 0.72,
              true,
            );
          }

          // Check ceiling/top step between adjacent walkable zones (skip between two open-air outdoor cells)
          const bothOutdoor = cell.kind === 'outdoor' && neighbor.kind === 'outdoor';
          if (!bothOutdoor) {
            const nbTop = cellEdgeTopY(neighbor, cell.gx, cell.gz);
            if (myTop > nbTop + 0.25) {
              const stepWallTop = cell.kind !== 'outdoor' && hasAnyOutdoor ? myTop + 0.35 : myTop;
              pushThickCellWall(bucket, cell, d, wx, wz, nbTop, stepWallTop, false);
              if (cell.kind === 'outdoor') {
                const alongX = d.dz !== 0;
                const wallMidOut = WALL_THICK * 0.5;
                const battDepth = WALL_THICK + 0.14;
                pushProp(
                  bucket,
                  wx + d.offX + d.dx * wallMidOut,
                  baseY + H_OUTDOOR_WALL + 0.55,
                  wz + d.offZ + d.dz * wallMidOut,
                  alongX ? 2.2 : battDepth,
                  1.1,
                  alongX ? battDepth : 2.2,
                );
              }
            }
          }
        }
      }

      // 3a. Exterior roof cap on all indoor buildings whenever outdoor courtyards/stairs exist
      if (cell.kind !== 'outdoor' && hasAnyOutdoor && bucket.outFloorCount < MAX_FLOORS) {
        _pos.set(wx, myTop + 0.35, wz);
        _euler.set(-Math.PI * 0.5, 0, 0);
        _quat.setFromEuler(_euler);
        _scale.set(CELL, CELL, 1);
        _mat.compose(_pos, _quat, _scale);
        bucket.outdoorFloorMesh.setMatrixAt(bucket.outFloorCount++, _mat);
      }

      // 3b. Smooth 90° concave rounded corner fillets where two solid indoor walls meet
      if (cell.kind !== 'outdoor' && !isDoorCell) {
        const half = CELL * 0.5;
        const cornerDefs: [boolean, number, number, number][] = [
          [!hasN && !hasW, wx - half, wz - half, 0],
          [!hasS && !hasW, wx - half, wz + half, Math.PI * 0.5],
          [!hasS && !hasE, wx + half, wz + half, Math.PI],
          [!hasN && !hasE, wx + half, wz - half, -Math.PI * 0.5],
        ];
        for (const [isSolidCorner, cx, cz, rotY] of cornerDefs) {
          if (isSolidCorner && bucket.filletCount < MAX_CORNER_FILLETS) {
            const fIdx = bucket.filletCount++;
            _pos.set(cx, baseY, cz);
            _euler.set(0, rotY, 0);
            _quat.setFromEuler(_euler);
            _scale.set(1, myH, 1);
            _mat.compose(_pos, _quat, _scale);
            bucket.cornerFilletMesh.setMatrixAt(fIdx, _mat);
            bucket.filletPathAttr.setXYZ(fIdx, projectToPath(cx, cz).s, 0, 0);
          }
        }
      }

      // 4. Composite Big Room Pillars (shaft + base plinth + upper capital + glowing collar)
      if (cell.hasPillar && bucket.pillarCount < MAX_PILLARS && hasPathClearance(wx, wz, 3.2)) {
        const pH = H_ROOM;
        _pos.set(wx, baseY + pH * 0.5, wz);
        _quat.identity();
        _scale.set(1.55, pH - 1.4, 1.55);
        _mat.compose(_pos, _quat, _scale);
        bucket.pillarShaftMesh.setMatrixAt(bucket.pillarCount++, _mat);

        if (bucket.capCount + 2 <= MAX_PILLARS * 2) {
          // Bottom plinth
          _pos.set(wx, baseY + 0.48, wz);
          _scale.set(1.65, 0.96, 1.65);
          _mat.compose(_pos, _quat, _scale);
          bucket.pillarCapMesh.setMatrixAt(bucket.capCount++, _mat);

          // Top capital
          _pos.set(wx, baseY + pH - 0.48, wz);
          _scale.set(1.75, 0.96, 1.75);
          _mat.compose(_pos, _quat, _scale);
          bucket.pillarCapMesh.setMatrixAt(bucket.capCount++, _mat);
        }

        // Glowing neon/torch ring around pillar mid-band
        pushLight(cell.style, wx, baseY + pH * 0.52, wz, 1.78, 0.32, 1.78, false);
      }

      // 5. Outdoor Courtyard Stone Plinths / Monoliths
      if (cell.hasProp && hasPathClearance(wx, wz, 3.4)) {
        const h = 1.6 + hash2(cell.gx, cell.gz, genSeed) * 1.9;
        pushProp(bucket, wx, baseY + h * 0.5, wz, 2.0, h, 2.0);
        pushLight(cell.style, wx, baseY + h + 0.14, wz, 1.4, 0.22, 1.4, true);
      }
    }

    // 6. Validate and build Static Door Jamb Frames & Lintels
    // Strip any non-decorative door that sits on a stair or doesn't sit in a clean straight 1-wide corridor throat
    for (let i = doors.length - 1; i >= 0; i--) {
      const door = doors[i];
      const host = cells.get(cellKey(door.gx, door.gz));
      if (host?.stair) {
        doors.splice(i, 1);
        continue;
      }
      if (door.decorative || door.sectorId >= nextSectorId - 1) continue;
      const hasN = cells.has(cellKey(door.gx, door.gz - 1));
      const hasS = cells.has(cellKey(door.gx, door.gz + 1));
      const hasW = cells.has(cellKey(door.gx - 1, door.gz));
      const hasE = cells.has(cellKey(door.gx + 1, door.gz));
      const valid =
        door.axis === 'ns'
          ? hasN && hasS && !hasW && !hasE
          : hasW && hasE && !hasN && !hasS;
      if (!valid) {
        doors.splice(i, 1);
      }
    }

    for (let i = 0; i < doors.length && i < MAX_DOORS; i++) {
      const door = doors[i];
      const bucket = getBucket(door.style);
      const jambThick = 0.82;
      const jambDepth = 1.25;
      const span = CELL;
      const halfSpan = span * 0.5 - jambThick * 0.5;
      const dy = door.floorY;

      if (bucket.frameCount + 3 <= MAX_DOORS * 3) {
        if (door.axis === 'ns') {
          // Left jamb
          _pos.set(door.worldX - halfSpan, dy + H_CORR * 0.5, door.worldZ);
          _quat.identity();
          _scale.set(jambThick, H_CORR, jambDepth);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);

          // Right jamb
          _pos.set(door.worldX + halfSpan, dy + H_CORR * 0.5, door.worldZ);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);

          // Top lintel header
          _pos.set(door.worldX, dy + H_CORR - 0.34, door.worldZ);
          _scale.set(span, 0.68, jambDepth + 0.12);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);
        } else {
          // North jamb
          _pos.set(door.worldX, dy + H_CORR * 0.5, door.worldZ - halfSpan);
          _quat.identity();
          _scale.set(jambDepth, H_CORR, jambThick);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);

          // South jamb
          _pos.set(door.worldX, dy + H_CORR * 0.5, door.worldZ + halfSpan);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);

          // Top lintel header
          _pos.set(door.worldX, dy + H_CORR - 0.34, door.worldZ);
          _scale.set(jambDepth + 0.12, 0.68, span);
          _mat.compose(_pos, _quat, _scale);
          bucket.doorFrameMesh.setMatrixAt(bucket.frameCount++, _mat);
        }
      }
    }

    for (const bucket of styleBuckets.values()) {
      bucket.wallMesh.count = bucket.wallCount;
      bucket.indoorFloorMesh.count = bucket.inFloorCount;
      bucket.outdoorFloorMesh.count = bucket.outFloorCount;
      bucket.ceilingMesh.count = bucket.ceilCount;
      bucket.pillarShaftMesh.count = bucket.pillarCount;
      bucket.pillarCapMesh.count = bucket.capCount;
      bucket.doorFrameMesh.count = bucket.frameCount;
      bucket.propMesh.count = bucket.propCount;
      for (const p of SOLID_TUNNEL_PROFILES) {
        bucket.tunnelVaultMeshes[p].count = bucket.tunnelCounts[p];
        bucket.tunnelVaultMeshes[p].instanceMatrix.needsUpdate = true;
        bucket.tunnelPathAttrs[p].needsUpdate = true;
      }
      for (const p of ALL_TUNNEL_PROFILES) {
        bucket.tunnelRibMeshes[p].count = bucket.ribCounts[p];
        bucket.tunnelRibMeshes[p].instanceMatrix.needsUpdate = true;
        bucket.tunnelPortalMeshes[p].count = bucket.portalCounts[p];
        bucket.tunnelPortalMeshes[p].instanceMatrix.needsUpdate = true;
      }
      bucket.cornerFilletMesh.count = bucket.filletCount;
      bucket.ceilingCoveMesh.count = bucket.coveCount;
      bucket.stairFlightMesh.count = bucket.stairFlightCount;
      bucket.stairCeilingMesh.count = bucket.stairCeilingCount;
      bucket.stairParapetMesh.count = bucket.stairParapetCount;

      bucket.wallMesh.instanceMatrix.needsUpdate = true;
      bucket.indoorFloorMesh.instanceMatrix.needsUpdate = true;
      bucket.outdoorFloorMesh.instanceMatrix.needsUpdate = true;
      bucket.ceilingMesh.instanceMatrix.needsUpdate = true;
      bucket.pillarShaftMesh.instanceMatrix.needsUpdate = true;
      bucket.pillarCapMesh.instanceMatrix.needsUpdate = true;
      bucket.doorFrameMesh.instanceMatrix.needsUpdate = true;
      bucket.propMesh.instanceMatrix.needsUpdate = true;
      bucket.cornerFilletMesh.instanceMatrix.needsUpdate = true;
      bucket.ceilingCoveMesh.instanceMatrix.needsUpdate = true;
      bucket.stairFlightMesh.instanceMatrix.needsUpdate = true;
      bucket.stairCeilingMesh.instanceMatrix.needsUpdate = true;
      bucket.stairParapetMesh.instanceMatrix.needsUpdate = true;
      bucket.wallPathAttr.needsUpdate = true;
      bucket.filletPathAttr.needsUpdate = true;
      bucket.stairParapetPathAttr.needsUpdate = true;
    }

    skybridgeGlassMesh.count = skybridgeGlassCount;
    skybridgeGlassMesh.instanceMatrix.needsUpdate = true;

    lightStripMeta.length = lightCount;
    stairNoseMeta.length = stairNoseCount;
    lightStripMesh.count = lightCount;
    lightStripMesh.instanceMatrix.needsUpdate = true;
    if (lightStripMesh.instanceColor) lightStripMesh.instanceColor.needsUpdate = true;

    stairNoseMesh.count = stairNoseCount;
    stairNoseMesh.instanceMatrix.needsUpdate = true;
    if (stairNoseMesh.instanceColor) stairNoseMesh.instanceColor.needsUpdate = true;

    wallScreenBezelMesh.count = wallBezelCount;
    wallScreenBezelMesh.instanceMatrix.needsUpdate = true;
    for (const kind of DOOM_WALL_SCREEN_KINDS) {
      wallScreenMeshes[kind].count = wallScreenCounts[kind];
      wallScreenMeshes[kind].instanceMatrix.needsUpdate = true;
    }
  };

  /** Evaluates smooth 3D position, horizontal tangent, and zone kind/theme along the filleted maze path at arc distance `s`. */
  const samplePath = (
    s: number,
    outPos: THREE.Vector3,
    outFwd: THREE.Vector3,
  ): {
    kind: CellKind;
    sectorId: number;
    curvature: number;
    style: DoomMazeStyle;
    isSkybridge: boolean;
  } => {
    if (pathSegments.length === 0) {
      outPos.set(0, EYE_Y, 0);
      outFwd.set(0, 0, -1);
      return { kind: 'corridor', sectorId: 0, curvature: 0, style: activeStyle, isSkybridge: false };
    }
    const clampedS = Math.max(0, Math.min(totalPathLength - 0.01, s));
    let seg = pathSegments[pathSegments.length - 1];
    for (let i = 0; i < pathSegments.length; i++) {
      if (clampedS <= pathSegments[i].endS) {
        seg = pathSegments[i];
        break;
      }
    }
    const u = seg.length > 1e-4 ? (clampedS - seg.startS) / seg.length : 0;

    if (seg.isCurve && seg.cx !== undefined && seg.cz !== undefined) {
      const inv = 1 - u;
      const cy = seg.cy ?? seg.ay;
      const x = inv * inv * seg.ax + 2 * inv * u * seg.cx + u * u * seg.bx;
      const y = inv * inv * seg.ay + 2 * inv * u * cy + u * u * seg.by;
      const z = inv * inv * seg.az + 2 * inv * u * seg.cz + u * u * seg.bz;
      const tx = 2 * inv * (seg.cx - seg.ax) + 2 * u * (seg.bx - seg.cx);
      const tz = 2 * inv * (seg.cz - seg.az) + 2 * u * (seg.bz - seg.cz);
      outPos.set(x, y + EYE_Y, z);
      outFwd.set(tx, 0, tz).normalize();

      // Signed turn direction for subtle bank/lean
      const cross = (seg.cx - seg.ax) * (seg.bz - seg.cz) - (seg.cz - seg.az) * (seg.bx - seg.cx);
      const curv = Math.sign(cross) * Math.sin(u * Math.PI);
      return {
        kind: seg.kind,
        sectorId: seg.sectorId,
        curvature: curv,
        style: seg.style,
        isSkybridge: Boolean(seg.isSkybridge),
      };
    }

    const y = seg.ay + (seg.by - seg.ay) * u;
    outPos.set(
      seg.ax + (seg.bx - seg.ax) * u,
      y + EYE_Y,
      seg.az + (seg.bz - seg.az) * u,
    );
    outFwd.set(seg.bx - seg.ax, 0, seg.bz - seg.az).normalize();
    return {
      kind: seg.kind,
      sectorId: seg.sectorId,
      curvature: 0,
      style: seg.style,
      isSkybridge: Boolean(seg.isSkybridge),
    };
  };

  /** Immediately sets global sky, fog, and scene lights to a theme palette (used on reset or manual theme pick). */
  const snapAtmosphere = (style: DoomMazeStyle) => {
    activeStyle = style;
    activeSkyStyle = style;
    const tex = getTextures(style);
    const pal = STYLE_PALETTES[style];
    skyMat.map = tex.skyMap;
    skyMat.needsUpdate = true;
    curFogCol.setHex(pal.fogHex);
    hemiLight.color.setHex(pal.hemiSkyHex);
    hemiLight.groundColor.setHex(pal.hemiGroundHex);
    sunLight.color.setHex(pal.sunHex);
    torchLight.color.setHex(pal.torchHex);
  };

  /** Resets the maze world cleanly for a new seed or structural configuration. */
  const resetWorld = (seed: number, doorFreq: number, roomRatio: number, outdoorRatio: number) => {
    cells.clear();
    doors.length = 0;
    pathNodes.length = 0;
    pathSegments = [];
    totalPathLength = 0;

    genSeed = seed;
    genDoorFreq = doorFreq;
    genRoomRatio = roomRatio;
    genOutdoorRatio = outdoorRatio;

    seedRng(
      Math.imul(genSeed, 2654435761) ^
        Math.imul(Math.round(genDoorFreq * 100) + 17, 2246822519) ^
        Math.imul(Math.round(genRoomRatio * 100) + 31, 3266489917) ^
        Math.imul(Math.round(genOutdoorRatio * 100) + 53, 668265263),
    );

    genStyle = lastRequestedStyle;
    snapAtmosphere(lastRequestedStyle);

    cursorGx = 0;
    cursorGz = 2;
    cursorDir = 0;
    cursorFloorY = 0;
    nextSectorId = 0;
    lastBuiltSector = -999;
    lastSectorKind = 'corridor';
    lastArchetype = '';
    sameKindStreak = 0;
    realDoorsSinceShift = 0;
    travelS = CELL * 1.1;

    // Starting corridor behind camera so there is never an open hole behind spawn
    setCell(0, 3, 'corridor', -1, { hasLight: true, floorY: 0 });
    setCell(0, 2, 'corridor', -1, { hasLight: false, floorY: 0 });
    pushPathGrid(0, 2, 'corridor', -1, 0);

    for (let i = 0; i < 8; i++) {
      generateNextSector();
    }
    rebuildInstancedGeometry();
  };

  return {
    group,

    update(params: DoomMazeUpdateParams): DoomMazeUpdateResult {
      const {
        enabled,
        camera,
        delta,
        elapsed,
        metrics,
        reducedMotion,
        palette,
        isPlaying = true,
        frequencyData,
        timeDomainData,
        leftTimeDomainData,
        rightTimeDomainData,
        style = 'techbase',
        speed = 1.0,
        doorFrequency = 0.65,
        roomRatio = 0.5,
        outdoorRatio = 0.35,
        headBob = 0.65,
        headBobEnabled = true,
        headBobBeatSync = false,
        beatPosition,
        beatEnv,
        audioPulse = 1.0,
        seed = 1,
        primaryColor,
        accentColor,
        wallScreenFrequency = 0.22,
        wallSpectrum = true,
        wallVuMeters = true,
        wallWaveform = true,
        wallScroller = true,
        wallScrollerText,
        wallLightMode = 'steady',
        wallLightRate = 1.0,
        wallColorCycle = false,
        wallColorCycleSpeed = 1.0,
        intensity = 1.0,
        reactivity = 1.0,
        renderOrder = 39,
        depthTest = true,
        skipCameraUpdate = false,
        externalSkyActive = false,
      } = params;

      const isActive = enabled && intensity > 0.005;
      group.visible = isActive;

      curPaletteTunnelHex = palette.tunnelHex;
      curPaletteAccentHex = palette.accentHex;
      curPrimaryColor = primaryColor;
      curAccentColor = accentColor;

      // Respect explicit theme selection changes from the editor while allowing door-triggered theme shifts ahead
      if (style !== lastRequestedStyle) {
        lastRequestedStyle = style;
        genStyle = style;
        realDoorsSinceShift = 0;
        snapAtmosphere(style);
        if (wasEnabled) {
          for (const cell of cells.values()) {
            cell.style = style;
          }
          for (let i = 0; i < doors.length; i++) {
            doors[i].style = style;
            doors[i].nextStyle = style;
            doors[i].changesTheme = false;
          }
          for (let i = 0; i < pathNodes.length; i++) {
            pathNodes[i].style = style;
          }
          for (let i = 0; i < pathSegments.length; i++) {
            pathSegments[i].style = style;
          }
          rebuildInstancedGeometry();
        }
      }

      _fogCol.copy(curFogCol);

      if (!isActive) {
        wasEnabled = false;
        return {
          active: false,
          speedMultiplier: 1.0,
          targetFov: 65,
          isOutdoor: false,
          fogColor: _fogCol,
          fogDensity: 0.0085,
        };
      }

      // Quantize structural parameters so subtle slider scrubs cleanly regenerate the maze
      const qSeed = Math.max(1, Math.round(seed));
      const qDoor = Math.round(THREE.MathUtils.clamp(doorFrequency, 0, 1) * 10) / 10;
      const qRoom = Math.round(THREE.MathUtils.clamp(roomRatio, 0, 1) * 10) / 10;
      const qOut = Math.round(THREE.MathUtils.clamp(outdoorRatio, 0, 1) * 10) / 10;
      const sig = `${qSeed}|${qDoor}|${qRoom}|${qOut}`;

      const colorSig = `${primaryColor ?? ''}|${accentColor ?? ''}|${palette.tunnelHex}|${palette.accentHex}`;
      const qWallFreq = Math.round(THREE.MathUtils.clamp(wallScreenFrequency, 0, 1) * 20) / 20;
      const nextWallKinds: DoomWallScreenKind[] = [];
      if (wallSpectrum) nextWallKinds.push('spectrum');
      if (wallVuMeters) nextWallKinds.push('vu');
      if (wallWaveform) nextWallKinds.push('waveform');
      if (wallScroller) nextWallKinds.push('scroller');
      const wallScreenSig = `${qWallFreq}|${nextWallKinds.join(',')}`;

      curWallScreenFreq = qWallFreq;
      curWallEnabledKinds = nextWallKinds;

      if (!wasEnabled || sig !== lastConfigSig) {
        lastConfigSig = sig;
        lastColorSig = colorSig;
        lastWallScreenSig = wallScreenSig;
        resetWorld(qSeed, qDoor, qRoom, qOut);
        smoothedSkyVisibility = externalSkyActive ? 0 : 1;
        smoothedSkySlow = 0;
        wasEnabled = true;
      } else if (colorSig !== lastColorSig || wallScreenSig !== lastWallScreenSig) {
        lastColorSig = colorSig;
        lastWallScreenSig = wallScreenSig;
        rebuildInstancedGeometry();
      }

      const safeDelta = Math.min(Math.max(delta, 0), 0.1);
      const motionMult = reducedMotion ? 0.35 : 1.0;
      const bassBoost = reducedMotion ? 0 : metrics.bassEnergy * reactivity * audioPulse;
      const midBoost = reducedMotion ? 0 : metrics.midEnergy * reactivity * audioPulse;
      const highBoost = reducedMotion ? 0 : metrics.highEnergy * reactivity * audioPulse;

      // Advance along the maze path (slow smoothly in open-sky courtyards when another effect is visible in the sky)
      const skySlowFactor = THREE.MathUtils.lerp(1.0, 0.38, smoothedSkySlow);
      const moveSpeed =
        10.5 * Math.max(0.15, speed) * skySlowFactor * (1 + bassBoost * 0.28) * motionMult;
      travelS += moveSpeed * safeDelta;
      walkPhase += moveSpeed * safeDelta * 0.58;

      // Stream new sectors ahead and prune old sectors behind
      let genGuard = 0;
      while (totalPathLength - travelS < CELL * 26 && genGuard++ < 16) {
        generateNextSector();
      }
      let curSample = samplePath(travelS, _camPos, _fwd);
      if (curSample.sectorId !== lastBuiltSector) {
        lastBuiltSector = curSample.sectorId;
        pruneOldSectors(curSample.sectorId - 2, _camPos.x, _camPos.z);
        curSample = samplePath(travelS, _camPos, _fwd);
        rebuildInstancedGeometry();
      }

      activeStyle = curSample.style;

      // Smoothly blend global fog and lighting toward the current room's theme
      const targetPal = STYLE_PALETTES[activeStyle];
      const atmoBlend = 1 - Math.exp(-4.5 * safeDelta);
      _targetCol.setHex(smoothedOutdoor > 0.4 ? targetPal.outdoorFogHex : targetPal.fogHex);
      curFogCol.lerp(_targetCol, atmoBlend);
      _fogCol.copy(curFogCol);
      _targetCol.setHex(targetPal.hemiSkyHex);
      hemiLight.color.lerp(_targetCol, atmoBlend);
      _targetCol.setHex(targetPal.hemiGroundHex);
      hemiLight.groundColor.lerp(_targetCol, atmoBlend);
      _targetCol.setHex(targetPal.sunHex);
      sunLight.color.lerp(_targetCol, atmoBlend);
      _targetCol.setHex(targetPal.torchHex);
      torchLight.color.lerp(_targetCol, atmoBlend);

      // Sample look-ahead point along smooth path
      const lookSample = samplePath(travelS + CELL * 1.45, _lookPos, _right);
      _right.crossVectors(_fwd, _up).normalize();

      const isOutdoor = curSample.kind === 'outdoor';
      const outdoorMixTarget = isOutdoor ? 1 : curSample.isSkybridge ? 0.72 : 0;
      smoothedOutdoor = THREE.MathUtils.damp(smoothedOutdoor, outdoorMixTarget, 3.2, safeDelta);

      const skyVisibleTarget = externalSkyActive
        ? isOutdoor
          ? 1.0
          : curSample.isSkybridge || lookSample.kind === 'outdoor' || lookSample.isSkybridge
            ? 0.55
            : 0.0
        : 0.0;
      smoothedSkySlow = THREE.MathUtils.damp(smoothedSkySlow, skyVisibleTarget, 2.4, safeDelta);
      smoothedSkyVisibility = THREE.MathUtils.damp(
        smoothedSkyVisibility,
        externalSkyActive ? 0 : 1,
        5.0,
        safeDelta,
      );

      // Walking head-bob: toggleable on/off and optionally locked in time with the musical beat
      const bobAmp =
        reducedMotion || !headBobEnabled ? 0 : THREE.MathUtils.clamp(headBob, 0, 1.5);
      let targetBobY = 0;
      let targetBobX = 0;
      if (bobAmp > 0.001) {
        if (headBobBeatSync) {
          if (beatPosition !== undefined && Number.isFinite(beatPosition)) {
            const audioGate =
              beatEnv !== undefined
                ? THREE.MathUtils.clamp(
                    0.35 + beatEnv * 0.72 + metrics.overallEnergy * 0.45,
                    0.25,
                    1.35,
                  )
                : 1.0;
            // One full vertical bounce per beat, alternating left/right stride every two beats
            const beatRad = beatPosition * Math.PI;
            targetBobY = -Math.cos(beatRad * 2) * 0.19 * bobAmp * audioGate;
            targetBobX = Math.sin(beatRad) * 0.1 * bobAmp * audioGate;
          } else if (beatEnv !== undefined && beatEnv > 0.02) {
            targetBobY = (beatEnv - 0.35) * 0.22 * bobAmp;
            targetBobX = Math.sin(walkPhase) * 0.06 * bobAmp * beatEnv;
          }
        } else {
          targetBobY = Math.sin(walkPhase * 2) * 0.14 * bobAmp;
          targetBobX = Math.cos(walkPhase) * 0.08 * bobAmp;
        }
      }
      smoothedBobY = THREE.MathUtils.damp(smoothedBobY, targetBobY, 18, safeDelta);
      smoothedBobX = THREE.MathUtils.damp(smoothedBobX, targetBobX, 18, safeDelta);
      const bobY = smoothedBobY;
      const bobX = smoothedBobX;

      const targetPitch = isOutdoor
        ? externalSkyActive
          ? 0.2
          : 0.07
        : curSample.kind === 'room'
          ? 0.035
          : -0.01;
      smoothedPitch = THREE.MathUtils.damp(smoothedPitch, targetPitch, 2.6, safeDelta);
      const targetRoll = reducedMotion ? 0 : -curSample.curvature * 0.045;
      smoothedRoll = THREE.MathUtils.damp(smoothedRoll, targetRoll, 4.5, safeDelta);

      const finalCamX = _camPos.x + _right.x * bobX;
      const finalCamY = _camPos.y + bobY;
      const finalCamZ = _camPos.z + _right.z * bobX;

      if (!skipCameraUpdate) {
        camera.position.set(finalCamX, finalCamY, finalCamZ);
        const lookDist = Math.hypot(_lookPos.x - finalCamX, _lookPos.z - finalCamZ);
        const lookY = _lookPos.y + bobY * 0.35 + Math.tan(smoothedPitch) * Math.max(4, lookDist);
        camera.lookAt(_lookPos.x, lookY, _lookPos.z);
        if (Math.abs(smoothedRoll) > 0.0005) {
          camera.rotateZ(smoothedRoll);
        }
      }

      // Anchor sky dome and headlamp torch around camera
      skyMesh.position.set(finalCamX, finalCamY - 14, finalCamZ);
      skyMesh.rotation.y = elapsed * 0.008;
      torchLight.position.set(finalCamX, finalCamY + 0.55, finalCamZ);
      torchLight.intensity = (2.8 + bassBoost * 1.35) * intensity * (1 - smoothedOutdoor * 0.35);
      sunLight.position.set(finalCamX + 34, finalCamY + 66, finalCamZ + 22);
      sunLight.intensity = THREE.MathUtils.lerp(0.65, 1.95, smoothedOutdoor) * intensity;
      hemiLight.intensity = THREE.MathUtils.lerp(0.65, 1.25, smoothedOutdoor) * intensity;

      // Beat-synced wall light pulse / strobe + forward-travelling corridor colour cycle
      const lightPulse = 0.72 + bassBoost * 0.55 + midBoost * 0.25;
      const wallLightFxActive = wallLightMode !== 'steady';
      const safeLightRate = THREE.MathUtils.clamp(wallLightRate, 0.25, 8);
      const safeCycleSpeed = THREE.MathUtils.clamp(wallColorCycleSpeed, 0.1, 4.0);
      const beatClock =
        beatPosition !== undefined && Number.isFinite(beatPosition)
          ? beatPosition * safeLightRate
          : elapsed * 2.0 * safeLightRate;
      const beatFrac = ((beatClock % 1) + 1) % 1;
      const beatKick =
        beatEnv !== undefined
          ? THREE.MathUtils.clamp(beatEnv, 0, 1)
          : THREE.MathUtils.clamp(metrics.bassEnergy, 0, 1);

      let wallLightMult = lightPulse;
      if (wallLightMode === 'pulse') {
        const beatCurve = Math.pow(1 - beatFrac, 2.1);
        wallLightMult = reducedMotion
          ? 0.55 + beatCurve * 0.45
          : 0.16 + (beatCurve * 0.85 + beatKick * 0.35) * (0.95 + audioPulse * 0.55);
      } else if (wallLightMode === 'strobe') {
        if (reducedMotion) {
          wallLightMult = 0.48 + Math.sin((1 - beatFrac) * Math.PI) * 0.52;
        } else {
          const strobeGate =
            beatFrac < 0.22
              ? 1.0
              : beatFrac < 0.30
                ? 1.0 - (beatFrac - 0.22) / 0.08
                : 0.0;
          wallLightMult = 0.03 + strobeGate * (1.85 + beatKick * 0.55 + bassBoost * 0.35);
        }
      } else if (wallLightMode === 'pulseStrobe') {
        const pulseBase = 0.14 + Math.pow(1 - beatFrac, 1.8) * (0.95 + audioPulse * 0.35);
        if (reducedMotion) {
          wallLightMult = 0.5 + Math.pow(1 - beatFrac, 1.8) * 0.6;
        } else {
          const subFrac = (((beatClock * 2) % 1) + 1) % 1;
          const flashGate =
            subFrac < 0.18
              ? 1.0
              : subFrac < 0.26
                ? 1.0 - (subFrac - 0.18) / 0.08
                : 0.0;
          wallLightMult = pulseBase + flashGate * (1.15 + beatKick * 0.55 + bassBoost * 0.25);
        }
      }

      if (wallColorCycle) {
        // Advance faster than the camera's forward travel so colours unmistakably stream forwards down the corridor
        const forwardWaveRate =
          moveSpeed * WALL_CYCLE_SPATIAL + 0.42 * safeCycleSpeed * motionMult;
        wallCyclePhase = (wallCyclePhase + forwardWaveRate * safeDelta) % 1;
      }

      // Subtle synced spill onto the player's local torchlight during pulse/strobe or colour cycle
      if (wallLightFxActive) {
        const torchBoost = THREE.MathUtils.clamp(wallLightMult, 0.2, 2.2);
        torchLight.intensity =
          (1.6 + torchBoost * 1.45 + bassBoost * 0.6) *
          intensity *
          (1 - smoothedOutdoor * 0.35);
      }
      if (wallColorCycle) {
        const localHue = (((travelS * WALL_CYCLE_SPATIAL - wallCyclePhase) % 1) + 1) % 1;
        _tmpCol.setHSL(localHue, 0.78, 0.68);
        torchLight.color.lerp(_tmpCol, 0.55);
      }

      const clampedAlpha = THREE.MathUtils.clamp(intensity, 0, 1);
      const wallEmissiveInt = wallLightMult * 0.95 * intensity;

      for (const bucket of styleBuckets.values()) {
        resolveStyleColors(bucket.style, _primaryCol, _accentCol);
        bucket.wallMat.emissive.copy(_primaryCol);
        bucket.wallMat.emissiveIntensity = wallEmissiveInt;
        bucket.wallLightUniforms.uWallColorCycle.value = wallColorCycle ? 1 : 0;
        bucket.wallLightUniforms.uWallCyclePhase.value = wallCyclePhase;
        bucket.wallLightUniforms.uWallCycleSpatial.value = WALL_CYCLE_SPATIAL;
        bucket.wallLightUniforms.uWallLightIntensity.value = wallEmissiveInt;
        bucket.wallLightUniforms.uWallLightFxMode.value = wallLightFxActive ? 1 : 0;

        bucket.ceilingMat.emissiveIntensity =
          (wallLightFxActive ? 0.22 + wallLightMult * 0.65 : 0.72 + midBoost * 0.45) * intensity;

        if (wallColorCycle) {
          const doorHue = (((travelS * WALL_CYCLE_SPATIAL - wallCyclePhase) % 1) + 1) % 1;
          _tmpCol.setHSL(doorHue, 0.92, 0.56);
          bucket.doorMat.emissive.copy(_tmpCol);
        } else {
          bucket.doorMat.emissive.copy(_primaryCol);
        }
        bucket.doorMat.emissiveIntensity =
          (wallLightFxActive ? wallLightMult * 0.95 : 0.8 + highBoost * 0.6) * intensity;
        bucket.slabCount = 0;

        for (const m of bucket.materials) {
          m.opacity = clampedAlpha;
          m.depthTest = depthTest;
        }
        for (const im of bucket.meshes) {
          im.renderOrder = renderOrder;
        }
      }

      // Sync instanced wall/corridor light strips & stair nosings with pulse, strobe, and forward colour cycle
      const needsDynamicLightColors = wallLightFxActive || wallColorCycle;
      if (needsDynamicLightColors) {
        dynamicLightColorsActive = true;
        const stripGain = THREE.MathUtils.clamp(
          wallLightFxActive ? wallLightMult * 0.95 : 0.85 + bassBoost * 0.35,
          0.03,
          2.2,
        );
        for (let i = 0; i < lightStripMeta.length; i++) {
          const meta = lightStripMeta[i];
          if (wallColorCycle) {
            const hue =
              (((meta.pathS * WALL_CYCLE_SPATIAL - wallCyclePhase + (meta.useAccent ? 0.14 : 0)) %
                1) +
                1) %
              1;
            _tmpCol.setHSL(hue, 0.96, 0.56).multiplyScalar(stripGain);
          } else {
            resolveStyleColors(meta.style, _primaryCol, _accentCol);
            _tmpCol.copy(meta.useAccent ? _accentCol : _primaryCol).multiplyScalar(stripGain);
          }
          lightStripMesh.setColorAt(i, _tmpCol);
        }
        if (lightStripMesh.instanceColor) lightStripMesh.instanceColor.needsUpdate = true;

        for (let i = 0; i < stairNoseMeta.length; i++) {
          const meta = stairNoseMeta[i];
          if (wallColorCycle) {
            const hue = (((meta.pathS * WALL_CYCLE_SPATIAL - wallCyclePhase) % 1) + 1) % 1;
            _tmpCol.setHSL(hue, 0.96, 0.56).multiplyScalar(stripGain);
          } else {
            resolveStyleColors(meta.style, _primaryCol, _accentCol);
            _tmpCol.copy(_accentCol).lerp(_primaryCol, 0.25).multiplyScalar(stripGain);
          }
          stairNoseMesh.setColorAt(i, _tmpCol);
        }
        if (stairNoseMesh.instanceColor) stairNoseMesh.instanceColor.needsUpdate = true;
      } else if (dynamicLightColorsActive) {
        dynamicLightColorsActive = false;
        for (let i = 0; i < lightStripMeta.length; i++) {
          const meta = lightStripMeta[i];
          resolveStyleColors(meta.style, _primaryCol, _accentCol);
          lightStripMesh.setColorAt(i, meta.useAccent ? _accentCol : _primaryCol);
        }
        if (lightStripMesh.instanceColor) lightStripMesh.instanceColor.needsUpdate = true;

        for (let i = 0; i < stairNoseMeta.length; i++) {
          const meta = stairNoseMeta[i];
          resolveStyleColors(meta.style, _primaryCol, _accentCol);
          _tmpCol.copy(_accentCol).lerp(_primaryCol, 0.25);
          stairNoseMesh.setColorAt(i, _tmpCol);
        }
        if (stairNoseMesh.instanceColor) stairNoseMesh.instanceColor.needsUpdate = true;
      }

      // Animate mechanical sliding doors (classic Doom vertical lift into ceiling pocket!)
      const slabThickness = 0.62;
      const slabSpan = CELL - 1.48;
      const slabHeight = H_CORR - 0.56;
      const triggerOpenDist = CELL * 2.45 + moveSpeed * 0.45;
      let beaconIdx = 0;
      let targetSkyStyle: DoomMazeStyle = activeStyle;
      let closestOpeningShiftDist = Infinity;

      for (let i = 0; i < doors.length; i++) {
        const door = doors[i];
        const dist = Math.hypot(door.worldX - finalCamX, door.worldZ - finalCamZ);

        if (!door.decorative) {
          door.targetOpen = dist < triggerOpenDist ? 1.0 : 0.0;
          if (!door.crossed && dist < CELL * 0.45) {
            door.crossed = true;
          }
          // When indoors approaching an opening theme-portal door, pre-switch the sky dome to the upcoming room's theme
          if (
            !isOutdoor &&
            door.changesTheme &&
            !door.crossed &&
            dist < triggerOpenDist &&
            door.openAmount > 0.04 &&
            dist < closestOpeningShiftDist
          ) {
            closestOpeningShiftDist = dist;
            targetSkyStyle = door.nextStyle;
          }
        } else {
          door.targetOpen = 0.0;
        }

        const openLambda = door.targetOpen > door.openAmount ? 7.8 : 3.4;
        door.openAmount = THREE.MathUtils.damp(
          door.openAmount,
          door.targetOpen,
          openLambda,
          safeDelta,
        );

        // Retract cleanly into the ceiling lintel pocket so slabs never poke above corridor roofs outdoors
        const { visibleH, centerY: slabCenterY } = computeDoorRetractTransform(
          door.floorY,
          slabHeight,
          door.openAmount,
        );

        const doorBucket = getBucket(door.style);
        if (doorBucket.slabCount < MAX_DOORS) {
          _pos.set(door.worldX, slabCenterY, door.worldZ);
          _quat.identity();
          if (door.axis === 'ns') {
            _scale.set(slabSpan, visibleH, slabThickness);
          } else {
            _scale.set(slabThickness, visibleH, slabSpan);
          }
          _mat.compose(_pos, _quat, _scale);
          doorBucket.doorSlabMesh.setMatrixAt(doorBucket.slabCount++, _mat);
        }

        // Dual-side status beacon bar on lintel header (theme-portal doors glow distinct prismatic hue!)
        resolveStyleColors(door.style, _primaryCol, _accentCol);
        const isOpenEnough = door.openAmount > 0.25;
        if (door.decorative) {
          _tmpCol.setHex(0xaa2e2e);
        } else if (door.changesTheme && !door.crossed) {
          _tmpCol.setHSL((elapsed * 0.18 + door.themeRoll) % 1, 0.92, 0.62);
        } else if (isOpenEnough) {
          _tmpCol.copy(_primaryCol).lerp(_accentCol, 0.25);
        } else {
          _tmpCol.copy(_accentCol);
        }

        for (const sideSign of [-1, 1]) {
          if (beaconIdx >= MAX_DOORS * 2) break;
          if (door.axis === 'ns') {
            _pos.set(door.worldX, door.floorY + H_CORR - 0.34, door.worldZ + sideSign * 0.72);
            _scale.set(2.4, 0.18, 0.12);
          } else {
            _pos.set(door.worldX + sideSign * 0.72, door.floorY + H_CORR - 0.34, door.worldZ);
            _scale.set(0.12, 0.18, 2.4);
          }
          _mat.compose(_pos, _quat, _scale);
          doorBeaconMesh.setMatrixAt(beaconIdx, _mat);
          doorBeaconMesh.setColorAt(beaconIdx, _tmpCol);
          beaconIdx++;
        }
      }

      for (const bucket of styleBuckets.values()) {
        bucket.doorSlabMesh.count = bucket.slabCount;
        bucket.doorSlabMesh.instanceMatrix.needsUpdate = true;
      }
      doorBeaconMesh.count = beaconIdx;
      doorBeaconMesh.instanceMatrix.needsUpdate = true;
      if (doorBeaconMesh.instanceColor) doorBeaconMesh.instanceColor.needsUpdate = true;

      if (targetSkyStyle !== activeSkyStyle) {
        activeSkyStyle = targetSkyStyle;
        skyMat.map = getTextures(targetSkyStyle).skyMap;
        skyMat.needsUpdate = true;
      }

      // Update live wall screen CanvasTextures (only redraws kinds currently mounted on walls)
      const anyWallScreens =
        wallScreenCounts.spectrum > 0 ||
        wallScreenCounts.vu > 0 ||
        wallScreenCounts.waveform > 0 ||
        wallScreenCounts.scroller > 0;
      if (anyWallScreens) {
        resolveStyleColors(activeStyle, _primaryCol, _accentCol);
        wallScreenSystem.update({
          delta: safeDelta,
          elapsed,
          reducedMotion,
          isPlaying,
          metrics,
          frequencyData,
          timeDomainData,
          leftTimeDomainData,
          rightTimeDomainData,
          palette,
          primaryColor: `#${_primaryCol.getHexString()}`,
          accentColor: `#${_accentCol.getHexString()}`,
          reactivity,
          scrollerText: wallScrollerText,
          activeKinds: {
            spectrum: wallScreenCounts.spectrum > 0,
            vu: wallScreenCounts.vu > 0,
            waveform: wallScreenCounts.waveform > 0,
            scroller: wallScreenCounts.scroller > 0,
          },
        });
      }

      // Apply fade opacity, renderOrder, and depthTest cleanly across shared meshes
      lightEmissiveMat.opacity = 0.95 * clampedAlpha;
      beaconMat.opacity = 0.98 * clampedAlpha;
      skybridgeGlassMat.opacity = 0.26 * clampedAlpha;
      skybridgeGlassMat.depthTest = depthTest;
      skybridgeGlassMesh.renderOrder = renderOrder + 1;
      wallScreenBezelMat.opacity = clampedAlpha;
      wallScreenBezelMat.depthTest = depthTest;
      wallScreenBezelMesh.renderOrder = renderOrder;
      for (const kind of DOOM_WALL_SCREEN_KINDS) {
        wallScreenMats[kind].opacity = clampedAlpha;
        wallScreenMats[kind].emissiveIntensity = (0.95 + bassBoost * 0.25) * intensity;
        wallScreenMats[kind].depthTest = depthTest;
        wallScreenMeshes[kind].renderOrder = renderOrder;
      }
      const skyOpacity = clampedAlpha * smoothedSkyVisibility;
      skyMat.opacity = skyOpacity;
      skyMesh.visible = skyOpacity > 0.004;
      lightEmissiveMat.depthTest = depthTest;
      beaconMat.depthTest = depthTest;
      skyMat.depthTest = depthTest;
      skyMesh.renderOrder = renderOrder - 1;
      lightStripMesh.renderOrder = renderOrder;
      doorBeaconMesh.renderOrder = renderOrder;
      stairNoseMesh.renderOrder = renderOrder;

      const targetFov =
        72 +
        smoothedOutdoor * 5.5 +
        (reducedMotion ? 0 : Math.min(6, bassBoost * 3.5));

      return {
        active: true,
        speedMultiplier: Math.max(0.2, speed * skySlowFactor * (1 + bassBoost * 0.25)),
        targetFov,
        isOutdoor: isOutdoor || curSample.isSkybridge,
        fogColor: _fogCol,
        fogDensity: THREE.MathUtils.lerp(0.017, 0.0068, smoothedOutdoor),
      };
    },

    dispose() {
      for (const texSet of textureCache.values()) {
        texSet.dispose();
      }
      textureCache.clear();
      for (const bucket of styleBuckets.values()) {
        for (const geo of bucket.pathGeos) {
          geo.dispose();
        }
        for (const mat of bucket.materials) {
          mat.dispose();
        }
      }
      styleBuckets.clear();
      wallScreenSystem.dispose();
      wallScreenBezelMat.dispose();
      for (const kind of DOOM_WALL_SCREEN_KINDS) {
        wallScreenMats[kind].dispose();
      }
      skyGeo.dispose();
      skyMat.dispose();
      skybridgeGlassMat.dispose();
      unitPlaneGeo.dispose();
      unitBoxGeo.dispose();
      wallBlockGeo.dispose();
      pillarShaftGeo.dispose();
      pillarCapGeo.dispose();
      tunnelKit.dispose();
      cornerFilletGeo.dispose();
      ceilingCoveGeo.dispose();
      stairFlightGeo.dispose();
      stairNoseGeo.dispose();
      stairCeilingGeo.dispose();
      stairParapetGeo.dispose();
      lightEmissiveMat.dispose();
      beaconMat.dispose();
      scene.remove(group);
    },
  };
}
