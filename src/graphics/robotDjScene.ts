import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AudioEngine } from '../audio/AudioEngine';

export type DjActionMode =
  | 'auto'
  | 'scratchLeft'
  | 'scratchRight'
  | 'eqTwist'
  | 'headphoneCue'
  | 'hype';

export type RobotCameraPreset = 'front' | 'decks' | 'behind' | 'side';

export type RobotFinishId = 'chrome' | 'gold' | 'pearl';

export interface RobotFinishSpec {
  id: RobotFinishId;
  label: string;
  swatch: string;
  armorColor: number;
  armorMetalness: number;
  armorRoughness: number;
  secondaryColor: number;
  accentHex: string;
  accentColor: number;
  secondaryAccentColor: number;
}

export const ROBOT_FINISH_SPECS: Record<RobotFinishId, RobotFinishSpec> = {
  chrome: {
    id: 'chrome',
    label: 'Chrome Cyan',
    swatch: '#38bdf8',
    armorColor: 0xd7e1ee,
    armorMetalness: 0.88,
    armorRoughness: 0.2,
    secondaryColor: 0x1b2333,
    accentHex: '#22d3ee',
    accentColor: 0x22d3ee,
    secondaryAccentColor: 0xf59e0b,
  },
  gold: {
    id: 'gold',
    label: 'Obsidian Gold',
    swatch: '#f59e0b',
    armorColor: 0xd9a74a,
    armorMetalness: 0.9,
    armorRoughness: 0.22,
    secondaryColor: 0x12151f,
    accentHex: '#fbbf24',
    accentColor: 0xfbbf24,
    secondaryAccentColor: 0x38bdf8,
  },
  pearl: {
    id: 'pearl',
    label: 'Pearl Violet',
    swatch: '#c084fc',
    armorColor: 0xf1f5f9,
    armorMetalness: 0.35,
    armorRoughness: 0.16,
    secondaryColor: 0x221b38,
    accentHex: '#c084fc',
    accentColor: 0xc084fc,
    secondaryAccentColor: 0x22d3ee,
  },
};

export interface RobotDjSceneController {
  setActionMode: (mode: DjActionMode) => void;
  setFinish: (finish: RobotFinishId) => void;
  setCameraPreset: (preset: RobotCameraPreset) => void;
  setAutoOrbit: (enabled: boolean) => void;
  getCurrentRoutineLabel: () => string;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const CAMERA_PRESETS: Record<
  RobotCameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  front: { pos: [1.35, 1.72, 2.75], target: [0, 1.12, 0.05] },
  decks: { pos: [0.65, 1.56, 1.38], target: [0, 1.0, 0.22] },
  behind: { pos: [-1.1, 1.85, -1.75], target: [0, 1.12, 0.22] },
  side: { pos: [2.75, 1.48, 0.18], target: [0, 1.1, 0.05] },
};

// Pre-allocated math helpers for zero-GC animation ticks
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

const UPPER_ARM_LEN = 0.36;
const FOREARM_LEN = 0.36;

interface ArmRig {
  upperArm: THREE.Group;
  elbowJoint: THREE.Mesh;
  forearm: THREE.Group;
  hand: THREE.Group;
  fingers: THREE.Mesh[];
  currentTarget: THREE.Vector3;
  goalTarget: THREE.Vector3;
  poleDir: THREE.Vector3;
  wristRoll: number;
}

interface TurntableRig {
  platterGroup: THREE.Group;
  tonearmPivot: THREE.Group;
  pitchCap: THREE.Mesh;
  stylusLightMat: THREE.MeshStandardMaterial;
  spinSpeed: number;
  scratchVelocity: number;
}

function createVinylTexture(
  labelColor: string,
  accentColor: string,
  title: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    // Deep glossy vinyl base
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, size, size);

    // Anisotropic vinyl sheen wedges
    const sheenGrad = ctx.createConicGradient(0, cx, cy);
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0.03)');
    sheenGrad.addColorStop(0.14, 'rgba(255,255,255,0.14)');
    sheenGrad.addColorStop(0.28, 'rgba(255,255,255,0.02)');
    sheenGrad.addColorStop(0.5, 'rgba(255,255,255,0.03)');
    sheenGrad.addColorStop(0.64, 'rgba(255,255,255,0.13)');
    sheenGrad.addColorStop(0.78, 'rgba(255,255,255,0.02)');
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Concentric micro-grooves
    for (let r = 92; r < 246; r += 3.2) {
      ctx.strokeStyle =
        r % 32 < 3.5 ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.055)';
      ctx.lineWidth = r % 32 < 3.5 ? 1.5 : 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center record label
    ctx.fillStyle = labelColor;
    ctx.beginPath();
    ctx.arc(cx, cy, 84, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();

    // High-contrast DJ cue marker tape stripe so scratching/spinning reads vividly
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 5, cy - 82, 10, 44);
    ctx.fillStyle = accentColor;
    ctx.fillRect(cx - 4, cy + 44, 8, 28);

    // Label typography
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, cy - 18);
    ctx.fillStyle = accentColor;
    ctx.font = '600 12px monospace';
    ctx.fillText('33 RPM · STEREO', cx, cy + 32);

    // Spindle center hole
    ctx.fillStyle = '#05070b';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.5,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0.72)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function solveTwoBoneArmIK(
  arm: ArmRig,
  shoulderWorld: THREE.Vector3,
  targetWorld: THREE.Vector3,
  wristRollRad: number,
  handGripCurl: number,
): void {
  _vecA.subVectors(targetWorld, shoulderWorld);
  const rawDist = _vecA.length();
  const minReach = Math.abs(UPPER_ARM_LEN - FOREARM_LEN) + 0.05;
  const maxReach = UPPER_ARM_LEN + FOREARM_LEN - 0.008;
  const dist = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  if (rawDist < 1e-4) {
    _vecB.set(0, -1, 0);
  } else {
    _vecB.copy(_vecA).divideScalar(rawDist);
  }

  const cosA = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + dist * dist - FOREARM_LEN * FOREARM_LEN) /
      (2 * UPPER_ARM_LEN * dist),
    -1,
    1,
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Project pole vector perpendicular to shoulder->target axis
  const dotP = arm.poleDir.dot(_vecB);
  _vecC.copy(arm.poleDir).addScaledVector(_vecB, -dotP);
  if (_vecC.lengthSq() < 1e-5) {
    _vecC.set(arm.poleDir.x >= 0 ? 1 : -1, 0, -1);
  }
  _vecC.normalize();

  // Elbow world position E
  _vecD
    .copy(shoulderWorld)
    .addScaledVector(_vecB, UPPER_ARM_LEN * cosA)
    .addScaledVector(_vecC, UPPER_ARM_LEN * sinA);

  // Clamped actual hand position T'
  _vecE.copy(shoulderWorld).addScaledVector(_vecB, dist);

  // Orient Upper Arm (+Y from S -> E)
  arm.upperArm.position.copy(shoulderWorld);
  _vecA.subVectors(_vecD, shoulderWorld).normalize();
  _quatA.setFromUnitVectors(_up, _vecA);
  arm.upperArm.quaternion.copy(_quatA);

  // Elbow Joint
  arm.elbowJoint.position.copy(_vecD);

  // Orient Forearm (+Y from E -> T')
  arm.forearm.position.copy(_vecD);
  _vecA.subVectors(_vecE, _vecD).normalize();
  _quatA.setFromUnitVectors(_up, _vecA);
  arm.forearm.quaternion.copy(_quatA);

  // Hand at T' aligned with forearm + wrist twist
  arm.hand.position.copy(_vecE);
  arm.hand.quaternion.copy(_quatA);
  arm.hand.rotateY(wristRollRad);

  // Finger articulation curl
  for (let i = 0; i < arm.fingers.length; i++) {
    arm.fingers[i].rotation.x = handGripCurl;
  }
}

export function createRobotDjScene(
  mountEl: HTMLElement,
  audioEngine: AudioEngine,
  isSoftwareGl: boolean,
): RobotDjSceneController {
  const disposables: { dispose: () => void }[] = [];
  const trackDisposable = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Renderer setup per Three.js studio PBR & software-WebGL standards
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const initWidth = Math.max(320, mountEl.clientWidth || window.innerWidth);
  const initHeight = Math.max(240, mountEl.clientHeight || window.innerHeight);
  renderer.setSize(initWidth, initHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  mountEl.appendChild(renderer.domElement);

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  // Scene + Fog + Studio Environment Map
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050812);
  scene.fog = new THREE.FogExp2(0x050812, 0.085);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  trackDisposable(envTarget);
  pmremGenerator.dispose();

  // Camera & 360° OrbitControls
  const camera = new THREE.PerspectiveCamera(42, initWidth / initHeight, 0.1, 45);
  camera.position.set(...CAMERA_PRESETS.front.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERA_PRESETS.front.target);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.minDistance = 1.45;
  controls.maxDistance = 6.2;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI / 2 - 0.025;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 1.25;
  controls.update();

  let cameraTransitionActive = false;
  controls.addEventListener('start', () => {
    cameraTransitionActive = false;
  });

  // 3-Point Studio + Club Lighting Rig (warm key, cool hemisphere fill, dual reactive rim spots)
  const hemiLight = new THREE.HemisphereLight(0x88b4ff, 0x1a1428, 0.85);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
  keyLight.position.set(3.2, 4.8, 3.6);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimCyan = new THREE.PointLight(0x22d3ee, 4.2, 8, 1.7);
  rimCyan.position.set(-2.1, 2.35, -1.35);
  scene.add(rimCyan);

  const rimAmber = new THREE.PointLight(0xf59e0b, 3.6, 8, 1.7);
  rimAmber.position.set(2.1, 2.35, -1.25);
  scene.add(rimAmber);

  const deckGlowLight = new THREE.PointLight(0x38bdf8, 1.6, 3.2, 2);
  deckGlowLight.position.set(0, 1.32, 0.32);
  scene.add(deckGlowLight);

  // Shared PBR Materials (updated dynamically on finish switch)
  let currentFinish = ROBOT_FINISH_SPECS.chrome;
  const armorMat = trackDisposable(
    new THREE.MeshPhysicalMaterial({
      color: currentFinish.armorColor,
      metalness: currentFinish.armorMetalness,
      roughness: currentFinish.armorRoughness,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    }),
  );
  const jointMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: currentFinish.secondaryColor,
      metalness: 0.35,
      roughness: 0.66,
    }),
  );
  const chromeMat = trackDisposable(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.12,
      clearcoat: 0.4,
    }),
  );
  const accentEmissiveMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: currentFinish.accentColor,
      emissive: currentFinish.accentColor,
      emissiveIntensity: 1.65,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );
  const secondaryEmissiveMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: currentFinish.secondaryAccentColor,
      emissive: currentFinish.secondaryAccentColor,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );
  const darkMetalMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x131926,
      metalness: 0.48,
      roughness: 0.52,
    }),
  );
  const matteRubberMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      metalness: 0.08,
      roughness: 0.86,
    }),
  );
  const headphoneLeatherMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x181c28,
      metalness: 0.1,
      roughness: 0.72,
    }),
  );

  // =========================================================================
  // 1. STAGE PLATFORM, FLOOR, CONTACT SHADOW & OVERHEAD TRUSS RIG
  // =========================================================================
  const floorMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x070b14,
      metalness: 0.35,
      roughness: 0.42,
    }),
  );
  const outerFloor = new THREE.Mesh(trackDisposable(new THREE.CircleGeometry(18, 64)), floorMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.14;
  outerFloor.receiveShadow = true;
  scene.add(outerFloor);

  // Circular DJ Stage Dais (top flush at Y = 0)
  const daisMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x0f1524,
      metalness: 0.55,
      roughness: 0.34,
    }),
  );
  const dais = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(2.55, 2.7, 0.14, 64)), daisMat);
  dais.position.y = -0.07;
  dais.receiveShadow = true;
  scene.add(dais);

  const daisRim = new THREE.Mesh(
    trackDisposable(new THREE.TorusGeometry(2.56, 0.018, 12, 72)),
    accentEmissiveMat,
  );
  daisRim.rotation.x = Math.PI / 2;
  daisRim.position.y = -0.005;
  scene.add(daisRim);

  // Soft contact shadow decal grounding booth & robot
  const contactShadowTex = trackDisposable(createContactShadowTexture());
  const contactShadow = new THREE.Mesh(
    trackDisposable(new THREE.PlaneGeometry(3.4, 2.5)),
    trackDisposable(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    ),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.003, 0.08);
  scene.add(contactShadow);

  // Overhead Club Truss Arch & Moving Beam Spotlights
  const trussGroup = new THREE.Group();
  const pillarGeo = trackDisposable(new THREE.CylinderGeometry(0.045, 0.055, 3.25, 10));
  const leftPillar = new THREE.Mesh(pillarGeo, darkMetalMat);
  leftPillar.position.set(-2.05, 1.625, -1.15);
  trussGroup.add(leftPillar);
  const rightPillar = new THREE.Mesh(pillarGeo, darkMetalMat);
  rightPillar.position.set(2.05, 1.625, -1.15);
  trussGroup.add(rightPillar);

  const topBar = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.04, 0.04, 4.3, 10)),
    darkMetalMat,
  );
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, 3.22, -1.15);
  trussGroup.add(topBar);

  const beamPivots: THREE.Group[] = [];
  const beamMaterials: THREE.MeshBasicMaterial[] = [];
  const spotXPositions = [-1.45, -0.5, 0.5, 1.45];
  const beamConeGeo = trackDisposable(new THREE.ConeGeometry(0.65, 3.6, 20, 1, true));
  beamConeGeo.translate(0, -1.8, 0);
  const lampHousingGeo = trackDisposable(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 12));

  spotXPositions.forEach((sx, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx, 3.16, -1.15);
    const housing = new THREE.Mesh(lampHousingGeo, darkMetalMat);
    pivot.add(housing);

    const beamMat = trackDisposable(
      new THREE.MeshBasicMaterial({
        color: idx % 2 === 0 ? currentFinish.accentColor : currentFinish.secondaryAccentColor,
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const cone = new THREE.Mesh(beamConeGeo, beamMat);
    cone.position.y = -0.08;
    pivot.add(cone);

    beamPivots.push(pivot);
    beamMaterials.push(beamMat);
    trussGroup.add(pivot);
  });
  scene.add(trussGroup);

  // =========================================================================
  // 2. 3D DJ BOOTH, DUAL SPINNING TURNTABLES, 2-CH MIXER & SPEAKERS
  // =========================================================================
  const boothGroup = new THREE.Group();
  const BOOTH_Z = 0.28;
  const TABLE_Y = 0.94;
  boothGroup.position.set(0, 0, BOOTH_Z);
  scene.add(boothGroup);

  // Flight-case booth table body
  const tableTop = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(1.94, 0.07, 0.72)),
    darkMetalMat,
  );
  tableTop.position.set(0, TABLE_Y - 0.035, 0);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  boothGroup.add(tableTop);

  // Brushed chrome trim rails around table top
  const trimFront = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(1.96, 0.022, 0.022)),
    chromeMat,
  );
  trimFront.position.set(0, TABLE_Y - 0.01, 0.36);
  boothGroup.add(trimFront);
  const trimBack = trimFront.clone();
  trimBack.position.z = -0.36;
  boothGroup.add(trimBack);

  // Booth Front Facade & Legs (grounded at Y = 0)
  const frontPanel = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(1.82, 0.84, 0.06)),
    darkMetalMat,
  );
  frontPanel.position.set(0, 0.46, 0.31);
  frontPanel.castShadow = true;
  frontPanel.receiveShadow = true;
  boothGroup.add(frontPanel);

  const legGeo = trackDisposable(new THREE.BoxGeometry(0.07, 0.9, 0.66));
  const leftLeg = new THREE.Mesh(legGeo, darkMetalMat);
  leftLeg.position.set(-0.91, 0.45, 0);
  leftLeg.castShadow = true;
  boothGroup.add(leftLeg);
  const rightLeg = new THREE.Mesh(legGeo, darkMetalMat);
  rightLeg.position.set(0.91, 0.45, 0);
  rightLeg.castShadow = true;
  boothGroup.add(rightLeg);

  // Front Booth Audio-Reactive Spectrum Bars (16 glowing vertical bars facing audience)
  const boothEqBars: THREE.Mesh[] = [];
  const boothEqMaterials: THREE.MeshStandardMaterial[] = [];
  const eqBarGeo = trackDisposable(new THREE.BoxGeometry(0.068, 0.56, 0.02));
  eqBarGeo.translate(0, 0.28, 0);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const col = new THREE.Color().setHSL(0.52 - t * 0.42, 0.92, 0.56);
    const barMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.4,
        roughness: 0.25,
      }),
    );
    const bar = new THREE.Mesh(eqBarGeo, barMat);
    bar.position.set(-0.75 + i * 0.1, 0.16, 0.345);
    bar.scale.y = 0.2;
    boothGroup.add(bar);
    boothEqBars.push(bar);
    boothEqMaterials.push(barMat);
  }

  // Build Dual Turntables (Deck A left, Deck B right)
  const buildTurntable = (
    xPos: number,
    labelColor: string,
    accentHex: string,
    title: string,
  ): TurntableRig => {
    const deck = new THREE.Group();
    deck.position.set(xPos, TABLE_Y, -0.02);
    boothGroup.add(deck);

    // Rubber feet
    const footGeo = trackDisposable(new THREE.CylinderGeometry(0.02, 0.022, 0.015, 10));
    [
      [-0.21, -0.17],
      [0.21, -0.17],
      [-0.21, 0.17],
      [0.21, 0.17],
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, matteRubberMat);
      foot.position.set(fx, 0.0075, fz);
      deck.add(foot);
    });

    // Turntable brushed chassis
    const plinth = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.49, 0.052, 0.41)),
      darkMetalMat,
    );
    plinth.position.y = 0.038;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    deck.add(plinth);

    // Aluminum die-cast platter rim
    const platterGroup = new THREE.Group();
    platterGroup.position.set(-0.04, 0.068, 0);
    deck.add(platterGroup);

    const aluPlatter = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.17, 0.178, 0.018, 42)),
      chromeMat,
    );
    aluPlatter.castShadow = true;
    platterGroup.add(aluPlatter);

    // Spinning Vinyl Record with procedural micro-groove & cue-stripe texture
    const vinylTex = trackDisposable(
      createVinylTexture(labelColor, accentHex, title, maxAnisotropy),
    );
    const vinylMat = trackDisposable(
      new THREE.MeshPhysicalMaterial({
        map: vinylTex,
        roughness: 0.24,
        metalness: 0.12,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
      }),
    );
    const vinylDisc = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.162, 0.162, 0.005, 42)),
      vinylMat,
    );
    vinylDisc.position.y = 0.012;
    platterGroup.add(vinylDisc);

    // Chrome spindle pin
    const spindle = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 10)),
      chromeMat,
    );
    spindle.position.y = 0.02;
    platterGroup.add(spindle);

    // S-Shaped Tonearm on back-right corner (DJ perspective: +X, +Z)
    const gimbalBase = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.034, 0.038, 0.024, 16)),
      chromeMat,
    );
    gimbalBase.position.set(0.175, 0.072, 0.12);
    deck.add(gimbalBase);

    const tonearmPivot = new THREE.Group();
    tonearmPivot.position.set(0.175, 0.088, 0.12);
    deck.add(tonearmPivot);

    const tonearmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.04),
      new THREE.Vector3(0, 0.008, -0.02),
      new THREE.Vector3(-0.022, 0.008, -0.11),
      new THREE.Vector3(-0.068, 0.004, -0.185),
    ]);
    const tonearmTube = new THREE.Mesh(
      trackDisposable(new THREE.TubeGeometry(tonearmCurve, 18, 0.0045, 8, false)),
      chromeMat,
    );
    tonearmPivot.add(tonearmTube);

    const counterweight = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.013, 0.013, 0.024, 12)),
      darkMetalMat,
    );
    counterweight.rotation.x = Math.PI / 2;
    counterweight.position.set(0, 0.002, 0.042);
    tonearmPivot.add(counterweight);

    const headshell = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.018, 0.012, 0.034)),
      matteRubberMat,
    );
    headshell.position.set(-0.076, 0.002, -0.2);
    headshell.rotation.y = 0.35;
    tonearmPivot.add(headshell);

    const stylusLightMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 1.8,
      }),
    );
    const stylusLed = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.008, 0.006, 0.008)),
      stylusLightMat,
    );
    stylusLed.position.set(-0.078, -0.003, -0.212);
    tonearmPivot.add(stylusLed);

    // Pitch Fader & Illuminated Start/Stop button
    const pitchSlot = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.012, 0.004, 0.12)),
      matteRubberMat,
    );
    pitchSlot.position.set(0.205, 0.066, -0.05);
    deck.add(pitchSlot);

    const pitchCap = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.024, 0.012, 0.018)),
      chromeMat,
    );
    pitchCap.position.set(0.205, 0.072, -0.05);
    deck.add(pitchCap);

    const startBtn = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.034, 0.01, 0.028)),
      stylusLightMat,
    );
    startBtn.position.set(-0.195, 0.066, -0.155);
    deck.add(startBtn);

    return {
      platterGroup,
      tonearmPivot,
      pitchCap,
      stylusLightMat,
      spinSpeed: 3.49,
      scratchVelocity: 0,
    };
  };

  const leftDeck = buildTurntable(-0.56, '#0d2b38', '#22d3ee', 'SUBSPACE A');
  const rightDeck = buildTurntable(0.56, '#33220d', '#f59e0b', 'ORBITAL B');

  // Central 2-Channel DJ Mixer
  const mixerGroup = new THREE.Group();
  mixerGroup.position.set(0, TABLE_Y, -0.02);
  boothGroup.add(mixerGroup);

  const mixerBody = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.46, 0.064, 0.41)),
    darkMetalMat,
  );
  mixerBody.position.y = 0.034;
  mixerBody.castShadow = true;
  mixerBody.receiveShadow = true;
  mixerGroup.add(mixerBody);

  // Moving 3D Crossfader (closest to DJ side: local Z = -0.145)
  const xfaderSlot = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.18, 0.005, 0.014)),
    matteRubberMat,
  );
  xfaderSlot.position.set(0, 0.067, -0.145);
  mixerGroup.add(xfaderSlot);

  const crossfaderCap = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.022, 0.024, 0.034)),
    chromeMat,
  );
  crossfaderCap.position.set(0, 0.079, -0.145);
  mixerGroup.add(crossfaderCap);

  // 2 Channel Faders
  const chFaderGeo = trackDisposable(new THREE.BoxGeometry(0.03, 0.022, 0.018));
  const chFaderA = new THREE.Mesh(chFaderGeo, chromeMat);
  chFaderA.position.set(-0.09, 0.078, -0.06);
  mixerGroup.add(chFaderA);
  const chFaderB = new THREE.Mesh(chFaderGeo, chromeMat);
  chFaderB.position.set(0.09, 0.078, -0.06);
  mixerGroup.add(chFaderB);

  // 2x4 Rotary EQ / Filter Knobs with pointer lines
  const eqKnobs: THREE.Group[] = [];
  const knobGeo = trackDisposable(new THREE.CylinderGeometry(0.015, 0.017, 0.02, 14));
  const knobTickGeo = trackDisposable(new THREE.BoxGeometry(0.004, 0.004, 0.012));
  const knobTickMat = trackDisposable(
    new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  );
  [-0.12, 0.12].forEach((kx) => {
    [0.01, 0.065, 0.12, 0.17].forEach((kz) => {
      const kGroup = new THREE.Group();
      kGroup.position.set(kx, 0.074, kz);
      kGroup.add(new THREE.Mesh(knobGeo, matteRubberMat));
      const tick = new THREE.Mesh(knobTickGeo, knobTickMat);
      tick.position.set(0, 0.011, -0.005);
      kGroup.add(tick);
      mixerGroup.add(kGroup);
      eqKnobs.push(kGroup);
    });
  });

  // Mixer Center Dual LED VU Columns (2x8 segments)
  const mixerVuBarsL: THREE.MeshStandardMaterial[] = [];
  const mixerVuBarsR: THREE.MeshStandardMaterial[] = [];
  const vuLedGeo = trackDisposable(new THREE.BoxGeometry(0.016, 0.006, 0.014));
  for (let i = 0; i < 8; i++) {
    const colHex = i >= 6 ? 0xf43f5e : i >= 4 ? 0xf59e0b : 0x34d399;
    const matL = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 0.15,
      }),
    );
    const matR = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 0.15,
      }),
    );
    const ledL = new THREE.Mesh(vuLedGeo, matL);
    ledL.position.set(-0.016, 0.069, -0.02 + i * 0.024);
    mixerGroup.add(ledL);
    const ledR = new THREE.Mesh(vuLedGeo, matR);
    ledR.position.set(0.016, 0.069, -0.02 + i * 0.024);
    mixerGroup.add(ledR);
    mixerVuBarsL.push(matL);
    mixerVuBarsR.push(matR);
  }

  // Flanking Studio Monitor Speakers with Vibrating Woofers
  const speakerWoofers: THREE.Mesh[] = [];
  const buildSpeakerStack = (xPos: number, rotY: number) => {
    const spk = new THREE.Group();
    spk.position.set(xPos, 0, 0.16);
    spk.rotation.y = rotY;
    scene.add(spk);

    // Base & Stand
    const base = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.22, 0.25, 0.04, 24)),
      darkMetalMat,
    );
    base.position.y = 0.02;
    spk.add(base);

    const pole = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.032, 0.038, 1.05, 14)),
      chromeMat,
    );
    pole.position.y = 0.54;
    spk.add(pole);

    // Cabinet
    const cab = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.42, 0.62, 0.36)),
      darkMetalMat,
    );
    cab.position.y = 1.32;
    cab.castShadow = true;
    spk.add(cab);

    // Acoustic Ring Trim
    const ring = new THREE.Mesh(
      trackDisposable(new THREE.TorusGeometry(0.135, 0.01, 10, 28)),
      accentEmissiveMat,
    );
    ring.position.set(0, 1.22, 0.182);
    spk.add(ring);

    // Pumping Woofer Cone
    const woofer = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.06, 0.13, 0.045, 24)),
      matteRubberMat,
    );
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(0, 1.22, 0.168);
    spk.add(woofer);
    speakerWoofers.push(woofer);

    // Tweeter
    const tweeter = new THREE.Mesh(
      trackDisposable(new THREE.SphereGeometry(0.042, 16, 12)),
      chromeMat,
    );
    tweeter.scale.set(1, 1, 0.45);
    tweeter.position.set(0, 1.48, 0.18);
    spk.add(tweeter);
  };
  buildSpeakerStack(-1.54, 0.34);
  buildSpeakerStack(1.54, -0.34);

  // =========================================================================
  // 3. ARTICULATED 3D ROBOT DJ (STANDING BEHIND BOOTHS AT Z = -0.26)
  // =========================================================================
  const robotRoot = new THREE.Group();
  const ROBOT_Z = -0.26;
  robotRoot.position.set(0, 0, ROBOT_Z);
  scene.add(robotRoot);

  // Legs & Boots (grounded flush at Y = 0)
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0, 0);
    robotRoot.add(leg);

    const boot = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.14, 0.1, 0.24)),
      armorMat,
    );
    boot.position.set(0, 0.05, 0.03);
    boot.castShadow = true;
    leg.add(boot);

    const shin = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.065, 0.055, 0.42, 16)),
      jointMat,
    );
    shin.position.set(0, 0.29, 0);
    shin.castShadow = true;
    leg.add(shin);

    const kneeCap = new THREE.Mesh(
      trackDisposable(new THREE.SphereGeometry(0.068, 16, 14)),
      armorMat,
    );
    kneeCap.position.set(0, 0.5, 0.02);
    leg.add(kneeCap);

    const thigh = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.078, 0.066, 0.38, 16)),
      armorMat,
    );
    thigh.position.set(0, 0.69, 0);
    thigh.castShadow = true;
    leg.add(thigh);
    return leg;
  };
  buildLeg(-1);
  buildLeg(1);

  // Upper Body Assembly (Pelvis + Torso + Head) for rhythmic beat-bouncing & leaning
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.88, 0);
  robotRoot.add(upperBody);

  const pelvis = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.38, 0.12, 0.22)),
    jointMat,
  );
  pelvis.castShadow = true;
  upperBody.add(pelvis);

  const waistPiston = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 16)),
    chromeMat,
  );
  waistPiston.position.y = 0.12;
  upperBody.add(waistPiston);

  // Sculpted Armored Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.2, 0);
  upperBody.add(torsoGroup);

  const chestMain = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 8)),
    armorMat,
  );
  chestMain.scale.set(1.15, 1, 0.72);
  chestMain.position.y = 0.2;
  chestMain.castShadow = true;
  torsoGroup.add(chestMain);

  // Collar Ring
  const collar = new THREE.Mesh(
    trackDisposable(new THREE.TorusGeometry(0.11, 0.022, 10, 24)),
    chromeMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.39;
  torsoGroup.add(collar);

  // Rear Power Pack (looks awesome when orbiting 180° behind the robot!)
  const backPack = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.28, 0.3, 0.11)),
    jointMat,
  );
  backPack.position.set(0, 0.22, -0.18);
  backPack.castShadow = true;
  torsoGroup.add(backPack);

  const spineCore = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 12)),
    accentEmissiveMat,
  );
  spineCore.position.set(0, 0.22, -0.238);
  torsoGroup.add(spineCore);

  // Chest Mini-Equalizer Display (7 glowing bars)
  const chestFrame = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.24, 0.13, 0.025)),
    matteRubberMat,
  );
  chestFrame.position.set(0, 0.23, 0.155);
  torsoGroup.add(chestFrame);

  const chestEqBars: THREE.Mesh[] = [];
  const chestBarGeo = trackDisposable(new THREE.BoxGeometry(0.02, 0.09, 0.012));
  chestBarGeo.translate(0, 0.045, 0);
  for (let i = 0; i < 7; i++) {
    const bar = new THREE.Mesh(chestBarGeo, accentEmissiveMat);
    bar.position.set(-0.084 + i * 0.028, 0.182, 0.168);
    bar.scale.y = 0.3;
    torsoGroup.add(bar);
    chestEqBars.push(bar);
  }

  // Shoulder Pauldrons & Shoulder World Anchor Nodes
  const leftShoulderAnchor = new THREE.Object3D();
  leftShoulderAnchor.position.set(-0.29, 0.32, 0.01);
  torsoGroup.add(leftShoulderAnchor);

  const rightShoulderAnchor = new THREE.Object3D();
  rightShoulderAnchor.position.set(0.29, 0.32, 0.01);
  torsoGroup.add(rightShoulderAnchor);

  const pauldronGeo = trackDisposable(new THREE.SphereGeometry(0.095, 18, 14));
  const leftPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  leftPauldron.scale.set(1.15, 0.9, 1);
  leftPauldron.position.copy(leftShoulderAnchor.position);
  leftPauldron.castShadow = true;
  torsoGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  rightPauldron.scale.set(1.15, 0.9, 1);
  rightPauldron.position.copy(rightShoulderAnchor.position);
  rightPauldron.castShadow = true;
  torsoGroup.add(rightPauldron);

  // =========================================================================
  // 4. HEAD, DYNAMIC LED VISOR FACE & DJ HEADPHONES
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.43, 0);
  torsoGroup.add(headPivot);

  const neck = new THREE.Mesh(
    trackDisposable(new THREE.CylinderGeometry(0.048, 0.058, 0.1, 14)),
    chromeMat,
  );
  neck.position.y = 0.04;
  headPivot.add(neck);

  // Sculpted Helmet Cranium
  const helmetGroup = new THREE.Group();
  helmetGroup.position.y = 0.17;
  headPivot.add(helmetGroup);

  const cranium = new THREE.Mesh(
    trackDisposable(new THREE.SphereGeometry(0.165, 28, 24)),
    armorMat,
  );
  cranium.scale.set(0.96, 1.05, 1.08);
  cranium.castShadow = true;
  helmetGroup.add(cranium);

  // Expressive LED Visor CanvasTexture
  const visorCanvas = document.createElement('canvas');
  visorCanvas.width = 256;
  visorCanvas.height = 128;
  const visorCtx = visorCanvas.getContext('2d');
  const visorTex = trackDisposable(new THREE.CanvasTexture(visorCanvas));
  visorTex.colorSpace = THREE.SRGBColorSpace;
  visorTex.anisotropy = maxAnisotropy;

  const visorMat = trackDisposable(
    new THREE.MeshPhysicalMaterial({
      map: visorTex,
      emissiveMap: visorTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.25,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
    }),
  );

  // Curved cylindrical visor wrapping cleanly across the front face
  const visorGeo = trackDisposable(
    new THREE.CylinderGeometry(0.166, 0.162, 0.145, 24, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
  );
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.0, 0.018);
  helmetGroup.add(visorMesh);

  // Subtle helmet crest fin
  const crestFin = new THREE.Mesh(
    trackDisposable(new THREE.BoxGeometry(0.022, 0.05, 0.19)),
    chromeMat,
  );
  crestFin.position.set(0, 0.165, -0.02);
  helmetGroup.add(crestFin);

  // Over-Ear Studio DJ Headphones
  const headband = new THREE.Mesh(
    trackDisposable(new THREE.TorusGeometry(0.185, 0.022, 12, 32, Math.PI)),
    headphoneLeatherMat,
  );
  headband.position.set(0, 0.02, 0);
  helmetGroup.add(headband);

  const buildEarCup = (side: -1 | 1, tiltedOffEar: boolean) => {
    const cup = new THREE.Group();
    cup.position.set(side * 0.182, 0.0, tiltedOffEar ? -0.045 : 0.0);
    if (tiltedOffEar) {
      cup.rotation.y = side * -0.45;
      cup.rotation.z = side * 0.18;
    }

    const cushion = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.068, 0.068, 0.03, 20)),
      headphoneLeatherMat,
    );
    cushion.rotation.z = Math.PI / 2;
    cup.add(cushion);

    const shell = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.056, 0.064, 0.032, 20)),
      armorMat,
    );
    shell.rotation.z = Math.PI / 2;
    shell.position.x = side * 0.022;
    cup.add(shell);

    const ledRing = new THREE.Mesh(
      trackDisposable(new THREE.TorusGeometry(0.044, 0.006, 8, 20)),
      accentEmissiveMat,
    );
    ledRing.rotation.y = Math.PI / 2;
    ledRing.position.x = side * 0.039;
    cup.add(ledRing);

    helmetGroup.add(cup);
    return cup;
  };
  const leftEarCup = buildEarCup(-1, false);
  buildEarCup(1, true);

  // =========================================================================
  // 5. DUAL ANALYTIC 2-BONE IK ARMS & ARTICULATED HANDS
  // =========================================================================
  const buildArmRig = (side: -1 | 1): ArmRig => {
    const upperArm = new THREE.Group();
    const upperShaft = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.046, 0.04, UPPER_ARM_LEN, 14)),
      armorMat,
    );
    upperShaft.position.y = UPPER_ARM_LEN * 0.5;
    upperShaft.castShadow = true;
    upperArm.add(upperShaft);

    const upperAccent = new THREE.Mesh(
      trackDisposable(new THREE.TorusGeometry(0.045, 0.006, 8, 18)),
      accentEmissiveMat,
    );
    upperAccent.rotation.x = Math.PI / 2;
    upperAccent.position.y = UPPER_ARM_LEN * 0.45;
    upperArm.add(upperAccent);
    scene.add(upperArm);

    const elbowJoint = new THREE.Mesh(
      trackDisposable(new THREE.SphereGeometry(0.046, 14, 12)),
      jointMat,
    );
    elbowJoint.castShadow = true;
    scene.add(elbowJoint);

    const forearm = new THREE.Group();
    const foreShaft = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.042, 0.034, FOREARM_LEN, 14)),
      armorMat,
    );
    foreShaft.position.y = FOREARM_LEN * 0.5;
    foreShaft.castShadow = true;
    forearm.add(foreShaft);

    const wristRing = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.038, 0.038, 0.025, 14)),
      chromeMat,
    );
    wristRing.position.y = FOREARM_LEN - 0.02;
    forearm.add(wristRing);
    scene.add(forearm);

    // Articulated Hand (palm + 3 robotic fingers)
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(0.072, 0.075, 0.032)),
      jointMat,
    );
    palm.position.y = 0.035;
    hand.add(palm);

    const fingers: THREE.Mesh[] = [];
    const fingerGeo = trackDisposable(new THREE.BoxGeometry(0.015, 0.055, 0.016));
    fingerGeo.translate(0, 0.026, 0);
    [-0.022, 0, 0.022].forEach((fx) => {
      const f = new THREE.Mesh(fingerGeo, chromeMat);
      f.position.set(fx, 0.068, 0);
      hand.add(f);
      fingers.push(f);
    });
    scene.add(hand);

    return {
      upperArm,
      elbowJoint,
      forearm,
      hand,
      fingers,
      currentTarget: new THREE.Vector3(side * 0.42, 1.08, 0.16),
      goalTarget: new THREE.Vector3(side * 0.42, 1.08, 0.16),
      poleDir: new THREE.Vector3(side * 0.72, -0.35, -0.62).normalize(),
      wristRoll: 0,
    };
  };

  const leftArm = buildArmRig(-1);
  const rightArm = buildArmRig(1);

  // =========================================================================
  // 6. DYNAMIC VISOR EXPRESSION RENDERER
  // =========================================================================
  let lastVisorDrawMs = 0;
  const drawVisor = (
    elapsed: number,
    bass: number,
    mid: number,
    high: number,
    routine: Exclude<DjActionMode, 'auto'>,
  ) => {
    if (!visorCtx) return;
    const w = visorCanvas.width;
    const h = visorCanvas.height;
    visorCtx.fillStyle = '#04070f';
    visorCtx.fillRect(0, 0, w, h);

    // Subtle scanline grid
    visorCtx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < h; y += 6) {
      visorCtx.fillRect(0, y, w, 1);
    }

    const accent = currentFinish.accentHex;
    visorCtx.strokeStyle = accent;
    visorCtx.fillStyle = accent;

    // Periodic blink every ~4.2s
    const blinkCycle = elapsed % 4.2;
    const isBlink = blinkCycle > 4.08;

    const drawEye = (cx: number, cy: number, isRight: boolean) => {
      if (isBlink) {
        visorCtx.fillRect(cx - 22, cy - 2, 44, 4);
        return;
      }
      if (routine === 'hype') {
        // Happy arched ^ ^ eyes
        visorCtx.lineWidth = 7;
        visorCtx.lineCap = 'round';
        visorCtx.beginPath();
        visorCtx.arc(cx, cy + 8, 20, Math.PI * 1.15, Math.PI * 1.85);
        visorCtx.stroke();
      } else if (routine === 'scratchLeft' || routine === 'scratchRight') {
        // Focused angled DJ eyes
        visorCtx.lineWidth = 7;
        visorCtx.lineCap = 'round';
        visorCtx.beginPath();
        const tilt = isRight ? -6 : 6;
        visorCtx.moveTo(cx - 20, cy - tilt);
        visorCtx.lineTo(cx + 20, cy + tilt);
        visorCtx.stroke();
        visorCtx.beginPath();
        visorCtx.arc(cx, cy + 6, 8 + bass * 4, 0, Math.PI * 2);
        visorCtx.fill();
      } else {
        // Sleek glowing pill eyes that widen slightly on bass hits
        const eyeH = 16 + bass * 8;
        visorCtx.beginPath();
        visorCtx.roundRect(cx - 20, cy - eyeH / 2, 40, eyeH, 8);
        visorCtx.fill();
      }
    };

    drawEye(84, 48, false);
    drawEye(172, 48, true);

    // Animated Mouth Equalizer Wave
    const bars = 11;
    const barW = 8;
    const gap = 5;
    const startX = (w - (bars * barW + (bars - 1) * gap)) / 2;
    for (let i = 0; i < bars; i++) {
      const centerWeight = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
      const wave =
        0.25 +
        (0.35 + mid * 0.65 + high * 0.35) *
          centerWeight *
          (0.55 + 0.45 * Math.sin(elapsed * 14 + i * 0.9));
      const bh = Math.max(4, Math.min(28, wave * 30));
      visorCtx.fillRect(startX + i * (barW + gap), 96 - bh / 2, barW, bh);
    }

    visorTex.needsUpdate = true;
  };

  // =========================================================================
  // 7. ANIMATION STATE, CHOREOGRAPHY & RENDER LOOP (GPU + SOFTWARE-WEBGL SAFE)
  // =========================================================================
  let actionMode: DjActionMode = 'auto';
  let activeRoutineLabel = 'Auto Mix · Scratching Deck A';
  let crossfaderX = 0;
  let crossfaderGoalX = 0;
  let knobSpinAngle = 0;
  let disposed = false;
  let frameId = 0;

  const autoRoutines: Exclude<DjActionMode, 'auto'>[] = [
    'scratchLeft',
    'eqTwist',
    'headphoneCue',
    'scratchRight',
    'hype',
  ];

  const routineDisplayNames: Record<Exclude<DjActionMode, 'auto'>, string> = {
    scratchLeft: 'Scratching Deck A',
    scratchRight: 'Scratching Deck B',
    eqTwist: 'Sculpting EQ & Filter',
    headphoneCue: 'Headphone Beatmatch Cue',
    hype: 'Hype Drop Fist-Pump',
  };

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let lastTimeMs = performance.now();
  let elapsed = 0;

  const stepScene = (dt: number, nowMs: number) => {
    elapsed += dt;

    // Live audio telemetry (or smooth 126 BPM groove pulse when paused so robot stays alive)
    const audioPlaying = audioEngine.getIsPlaying();
    const metrics = audioPlaying ? audioEngine.analyzeFrame() : null;
    const freqData = audioEngine.getFrequencyData();

    const fallbackBeatHz = 126 / 60;
    const fallbackPhase = (elapsed * fallbackBeatHz) % 1;
    const fallbackPulse = Math.pow(Math.max(0, 1 - fallbackPhase * 1.9), 2.1);

    const beatPulse = audioPlaying
      ? Math.max(audioEngine.getBeatPulse(), Math.min(1, (metrics?.bassEnergy ?? 0) * 1.35))
      : fallbackPulse * 0.65;
    const bass = audioPlaying
      ? Math.min(1.2, (metrics?.bassEnergy ?? 0) * 1.3)
      : fallbackPulse * 0.55;
    const mid = audioPlaying
      ? Math.min(1.2, (metrics?.midEnergy ?? 0) * 1.4)
      : 0.28 + 0.16 * Math.sin(elapsed * 4.2);
    const high = audioPlaying
      ? Math.min(1.2, (metrics?.highEnergy ?? 0) * 1.6)
      : 0.22 + 0.14 * Math.cos(elapsed * 7.5);

    // Pick active DJ routine (auto-cycles every 6.5s or follows user selection)
    let activeRoutine: Exclude<DjActionMode, 'auto'>;
    if (actionMode === 'auto') {
      const idx = Math.floor(elapsed / 6.5) % autoRoutines.length;
      activeRoutine = autoRoutines[idx];
      activeRoutineLabel = `Auto Mix · ${routineDisplayNames[activeRoutine]}`;
    } else {
      activeRoutine = actionMode;
      activeRoutineLabel = routineDisplayNames[activeRoutine];
    }

    // 1. Upper Body Groove & Head Bobbing on the Beat
    const bounceY = -beatPulse * 0.042;
    const swayX = Math.sin(elapsed * 2.1) * 0.032;
    upperBody.position.y = THREE.MathUtils.damp(upperBody.position.y, 0.88 + bounceY, 12, dt);
    upperBody.position.x = THREE.MathUtils.damp(upperBody.position.x, swayX, 8, dt);

    const leanForward = activeRoutine === 'hype' ? -0.05 : 0.14 + bass * 0.05;
    torsoGroup.rotation.x = THREE.MathUtils.damp(torsoGroup.rotation.x, leanForward, 7, dt);
    torsoGroup.rotation.y = THREE.MathUtils.damp(
      torsoGroup.rotation.y,
      activeRoutine === 'scratchLeft'
        ? -0.14
        : activeRoutine === 'scratchRight'
          ? 0.14
          : Math.sin(elapsed * 1.4) * 0.08,
      6,
      dt,
    );

    const headNodX =
      (activeRoutine === 'hype' ? -0.14 : 0.18) + beatPulse * 0.22;
    const headTurnY =
      activeRoutine === 'scratchLeft'
        ? -0.24
        : activeRoutine === 'scratchRight'
          ? 0.24
          : activeRoutine === 'headphoneCue'
            ? -0.18
            : Math.sin(elapsed * 1.6) * 0.16;
    const headTiltZ =
      activeRoutine === 'headphoneCue'
        ? 0.22
        : Math.sin(elapsed * 2.1) * 0.08;

    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, headNodX, 12, dt);
    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, headTurnY, 8, dt);
    headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, headTiltZ, 8, dt);

    // 2. Compute World-Space Hand Targets & DJ Deck Interactions
    let leftScratchDelta = 0;
    let rightScratchDelta = 0;
    let leftWristRoll = 0;
    let rightWristRoll = 0;
    let leftGrip = 0.25;
    let rightGrip = 0.25;

    // Deck coordinates in world space (booth is at Z = BOOTH_Z, table surface = TABLE_Y)
    const deckAY = TABLE_Y + 0.095;
    const deckBY = TABLE_Y + 0.095;

    if (activeRoutine === 'scratchLeft') {
      // Left hand actively scratches Deck A vinyl back and forth; Right hand chops crossfader!
      const scratchOsc = Math.sin(elapsed * 13.5);
      const scratchZ = BOOTH_Z - 0.02 + scratchOsc * 0.075;
      leftArm.goalTarget.set(-0.56, deckAY, scratchZ);
      leftScratchDelta = Math.cos(elapsed * 13.5) * 18.0;
      leftGrip = 0.12;

      crossfaderGoalX = Math.sin(elapsed * 13.5 + 0.4) > 0 ? -0.055 : 0.045;
      rightArm.goalTarget.set(crossfaderX, TABLE_Y + 0.105, BOOTH_Z - 0.16);
      rightGrip = 0.55;
    } else if (activeRoutine === 'scratchRight') {
      // Right hand scratches Deck B vinyl; Left hand chops crossfader!
      const scratchOsc = Math.sin(elapsed * 12.5);
      const scratchZ = BOOTH_Z - 0.02 + scratchOsc * 0.075;
      rightArm.goalTarget.set(0.56, deckBY, scratchZ);
      rightScratchDelta = Math.cos(elapsed * 12.5) * 18.0;
      rightGrip = 0.12;

      crossfaderGoalX = Math.sin(elapsed * 12.5) > 0 ? 0.055 : -0.045;
      leftArm.goalTarget.set(crossfaderX, TABLE_Y + 0.105, BOOTH_Z - 0.16);
      leftGrip = 0.55;
    } else if (activeRoutine === 'eqTwist') {
      // Both hands sculpt rotary EQ & filter knobs on the central mixer
      leftArm.goalTarget.set(-0.12, TABLE_Y + 0.105, BOOTH_Z + 0.08 + Math.sin(elapsed * 1.8) * 0.05);
      rightArm.goalTarget.set(0.12, TABLE_Y + 0.105, BOOTH_Z + 0.05 + Math.cos(elapsed * 2.1) * 0.05);
      leftWristRoll = Math.sin(elapsed * 6.5) * 0.75;
      rightWristRoll = Math.cos(elapsed * 5.8) * 0.75;
      knobSpinAngle += dt * 3.2;
      leftGrip = 0.65;
      rightGrip = 0.65;
      crossfaderGoalX = Math.sin(elapsed * 0.9) * 0.04;
    } else if (activeRoutine === 'headphoneCue') {
      // Left hand lifts to press left headphone ear-cup snugly; Right hand rides Deck B pitch/vinyl
      robotRoot.updateMatrixWorld(true);
      leftEarCup.getWorldPosition(_vecA);
      leftArm.goalTarget.set(_vecA.x - 0.055, _vecA.y - 0.02, _vecA.z + 0.02);
      leftGrip = 0.18;

      rightArm.goalTarget.set(
        0.54 + Math.sin(elapsed * 3.0) * 0.03,
        deckBY + 0.01,
        BOOTH_Z - 0.04 + Math.cos(elapsed * 3.0) * 0.04,
      );
      rightScratchDelta = Math.sin(elapsed * 3.0) * 1.4;
      crossfaderGoalX = -0.035;
    } else {
      // Hype Drop: Both arms pump up to the beat!
      const pump = Math.sin(elapsed * 8.4) * 0.14 + beatPulse * 0.12;
      leftArm.goalTarget.set(-0.46, 1.72 + pump, ROBOT_Z + 0.24);
      rightArm.goalTarget.set(0.46, 1.74 - pump * 0.6 + beatPulse * 0.12, ROBOT_Z + 0.24);
      leftGrip = 0.95;
      rightGrip = 0.95;
      crossfaderGoalX = 0;
    }

    // Smoothly damp arm hand positions & solve analytic 2-bone IK
    robotRoot.updateMatrixWorld(true);
    leftArm.currentTarget.lerp(leftArm.goalTarget, 1 - Math.exp(-12 * dt));
    rightArm.currentTarget.lerp(rightArm.goalTarget, 1 - Math.exp(-12 * dt));
    leftArm.wristRoll = THREE.MathUtils.damp(leftArm.wristRoll, leftWristRoll, 12, dt);
    rightArm.wristRoll = THREE.MathUtils.damp(rightArm.wristRoll, rightWristRoll, 12, dt);

    leftShoulderAnchor.getWorldPosition(_shoulderWorld);
    solveTwoBoneArmIK(leftArm, _shoulderWorld, leftArm.currentTarget, leftArm.wristRoll, leftGrip);

    rightShoulderAnchor.getWorldPosition(_shoulderWorld);
    solveTwoBoneArmIK(rightArm, _shoulderWorld, rightArm.currentTarget, rightArm.wristRoll, rightGrip);

    // 3. Spin 3D Vinyl Records, Move Crossfader, Rotate EQ Knobs
    leftDeck.scratchVelocity = THREE.MathUtils.damp(leftDeck.scratchVelocity, leftScratchDelta, 14, dt);
    rightDeck.scratchVelocity = THREE.MathUtils.damp(rightDeck.scratchVelocity, rightScratchDelta, 14, dt);

    leftDeck.platterGroup.rotation.y -= (leftDeck.spinSpeed + leftDeck.scratchVelocity) * dt;
    rightDeck.platterGroup.rotation.y -= (rightDeck.spinSpeed + rightDeck.scratchVelocity) * dt;

    // Subtle tonearm tracking sway
    leftDeck.tonearmPivot.rotation.y = 0.22 + Math.sin(elapsed * 0.35) * 0.04;
    rightDeck.tonearmPivot.rotation.y = 0.26 + Math.cos(elapsed * 0.35) * 0.04;

    crossfaderX = THREE.MathUtils.damp(crossfaderX, crossfaderGoalX, 15, dt);
    crossfaderCap.position.x = crossfaderX;
    chFaderA.position.z = -0.06 + (crossfaderX < 0 ? 0.025 : -0.01);
    chFaderB.position.z = -0.06 + (crossfaderX > 0 ? 0.025 : -0.01);

    eqKnobs.forEach((k, idx) => {
      k.rotation.y = Math.sin(knobSpinAngle + idx * 0.9) * 0.9;
    });

    // 4. Audio-Reactive Booth Spectrum, Chest EQ, Mixer VU Meters & Speaker Woofers
    for (let i = 0; i < boothEqBars.length; i++) {
      let val: number;
      if (audioPlaying && freqData.length > 0) {
        const bin = Math.min(freqData.length - 1, Math.floor((i / boothEqBars.length) * 140) + 2);
        val = Math.max(0.08, Math.min(1, freqData[bin] / 225));
      } else {
        val = Math.max(
          0.12,
          0.25 + 0.45 * Math.abs(Math.sin(elapsed * 3.8 + i * 0.45)) * (0.6 + beatPulse * 0.6),
        );
      }
      boothEqBars[i].scale.y = THREE.MathUtils.damp(boothEqBars[i].scale.y, val, 16, dt);
      boothEqMaterials[i].emissiveIntensity = 0.8 + val * 1.4;
    }

    for (let i = 0; i < chestEqBars.length; i++) {
      const val = Math.max(
        0.15,
        Math.min(1, 0.25 + (bass * 0.5 + mid * 0.5) * (0.5 + 0.5 * Math.sin(elapsed * 10 + i))),
      );
      chestEqBars[i].scale.y = THREE.MathUtils.damp(chestEqBars[i].scale.y, val, 16, dt);
    }

    const vuLevelL = Math.min(1, bass * 0.65 + mid * 0.45);
    const vuLevelR = Math.min(1, bass * 0.58 + high * 0.52);
    for (let i = 0; i < 8; i++) {
      const threshold = (i + 1) / 8;
      mixerVuBarsL[i].emissiveIntensity = vuLevelL >= threshold * 0.85 ? 2.1 : 0.12;
      mixerVuBarsR[i].emissiveIntensity = vuLevelR >= threshold * 0.85 ? 2.1 : 0.12;
    }

    // Speaker woofer excursion on bass hits
    const excursion = 0.168 + bass * 0.024;
    for (let i = 0; i < speakerWoofers.length; i++) {
      speakerWoofers[i].position.z = THREE.MathUtils.damp(
        speakerWoofers[i].position.z,
        excursion,
        20,
        dt,
      );
    }

    // Overhead Club Beams & Rim Lights Pulse
    rimCyan.intensity = 3.2 + bass * 3.4;
    rimAmber.intensity = 2.8 + mid * 3.2;
    deckGlowLight.intensity = 1.2 + beatPulse * 1.6;
    beamPivots.forEach((pivot, i) => {
      const dir = i % 2 === 0 ? 1 : -1;
      pivot.rotation.z = Math.sin(elapsed * 0.9 + i * 1.3) * 0.42 * dir;
      pivot.rotation.x = 0.34 + Math.cos(elapsed * 0.7 + i) * 0.14;
      beamMaterials[i].opacity = 0.045 + beatPulse * 0.065;
    });

    // Update Visor Expression Canvas (~20 fps to stay lightweight)
    if (nowMs - lastVisorDrawMs >= 48) {
      lastVisorDrawMs = nowMs;
      drawVisor(elapsed, bass, mid, high, activeRoutine);
    }

    // Smooth Damped Camera Preset Transition (cancelled automatically on manual OrbitControls drag)
    if (cameraTransitionActive) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 5.5, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 5.5, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 5.5, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 5.5, dt);
      if (
        camera.position.distanceToSquared(_camGoalPos) < 0.0004 &&
        controls.target.distanceToSquared(_camGoalTarget) < 0.0004
      ) {
        cameraTransitionActive = false;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  };

  // Software-WebGL-safe loop pacing (fenceSync + 80ms rest vs full rAF on GPU)
  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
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
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;

    stepScene(dt, nowMs);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  };

  drawVisor(0, 0.3, 0.3, 0.3, 'scratchLeft');
  tick();

  return {
    setActionMode: (mode: DjActionMode) => {
      actionMode = mode;
    },
    setFinish: (finishId: RobotFinishId) => {
      currentFinish = ROBOT_FINISH_SPECS[finishId];
      armorMat.color.setHex(currentFinish.armorColor);
      armorMat.metalness = currentFinish.armorMetalness;
      armorMat.roughness = currentFinish.armorRoughness;
      jointMat.color.setHex(currentFinish.secondaryColor);
      accentEmissiveMat.color.setHex(currentFinish.accentColor);
      accentEmissiveMat.emissive.setHex(currentFinish.accentColor);
      secondaryEmissiveMat.color.setHex(currentFinish.secondaryAccentColor);
      secondaryEmissiveMat.emissive.setHex(currentFinish.secondaryAccentColor);
      rimCyan.color.setHex(currentFinish.accentColor);
      rimAmber.color.setHex(currentFinish.secondaryAccentColor);
      beamMaterials.forEach((m, idx) => {
        m.color.setHex(
          idx % 2 === 0 ? currentFinish.accentColor : currentFinish.secondaryAccentColor,
        );
      });
    },
    setCameraPreset: (preset: RobotCameraPreset) => {
      const cfg = CAMERA_PRESETS[preset];
      _camGoalPos.set(...cfg.pos);
      _camGoalTarget.set(...cfg.target);
      cameraTransitionActive = true;
    },
    setAutoOrbit: (enabled: boolean) => {
      controls.autoRotate = !isSoftwareGl && enabled;
    },
    getCurrentRoutineLabel: () => activeRoutineLabel,
    resize: (width: number, height: number) => {
      if (disposed) return;
      const w = Math.max(1, width);
      const h = Math.max(1, height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    },
    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      controls.dispose();
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          // Ignore double-dispose
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    },
  };
}
