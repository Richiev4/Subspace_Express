import * as THREE from 'three';
import type {
  AudioMetrics,
  PaletteConfig,
  RobotDjActionMode,
  RobotDjCameraMode,
  RobotDjFinish,
} from '../types/visualizer';

export interface RobotDjSystemUpdateParams {
  enabled: boolean;
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  frequencyData?: Uint8Array;
  beatPulse?: number;
  reducedMotion: boolean;
  palette: PaletteConfig;
  actionMode?: RobotDjActionMode;
  finish?: RobotDjFinish;
  cameraMode?: RobotDjCameraMode;
  orbitSpeed?: number;
  scale?: number;
  posX?: number;
  posY?: number;
  distance?: number;
  showStage?: boolean;
  fadeFactor?: number;
  intensity?: number;
  reactivity?: number;
  renderOrder?: number;
  depthTest?: boolean;
  previewDistance?: number;
  syncWorldCamera?: boolean;
  stageLighting?: RobotDjStageLighting;
}

export interface RobotDjStageLighting {
  laserActive?: boolean;
  laserPrimaryColor?: string;
  laserAccentColor?: string;
  laserIntensity?: number;
  laserSpeed?: number;
  teslaActive?: boolean;
  teslaColor?: string;
  teslaIntensity?: number;
  shockwavePulse?: number;
  shockwaveColor?: string;
}

export interface RobotDjStageGuide {
  active: boolean;
  stagePosition: THREE.Vector3;
  stageQuaternion: THREE.Quaternion;
  stageScale: number;
  showStage: boolean;
  boothCenterWorld: THREE.Vector3;
  leftSpeakerTopWorld: THREE.Vector3;
  rightSpeakerTopWorld: THREE.Vector3;
  leftHandWorld: THREE.Vector3;
  rightHandWorld: THREE.Vector3;
  headWorld: THREE.Vector3;
  leftDeckWorld: THREE.Vector3;
  rightDeckWorld: THREE.Vector3;
}

export interface RobotDjUpdateResult {
  active: boolean;
  syncWorldCamera: boolean;
  orbitCameraPos: THREE.Vector3;
  orbitCameraQuat: THREE.Quaternion;
  stageGuide: RobotDjStageGuide;
}

export interface RobotDjSystem {
  group: THREE.Group;
  update: (params: RobotDjSystemUpdateParams) => RobotDjUpdateResult;
  dispose: () => void;
}

interface FinishStyle {
  armorColor: number;
  armorMetalness: number;
  armorRoughness: number;
  secondaryColor: number;
  accentHex: string;
  accentColor: number;
  secondaryAccentColor: number;
}

const FINISH_STYLES: Record<RobotDjFinish, FinishStyle> = {
  chrome: {
    armorColor: 0xd7e1ee,
    armorMetalness: 0.85,
    armorRoughness: 0.22,
    secondaryColor: 0x1b2333,
    accentHex: '#22d3ee',
    accentColor: 0x22d3ee,
    secondaryAccentColor: 0xf59e0b,
  },
  gold: {
    armorColor: 0xd9a74a,
    armorMetalness: 0.88,
    armorRoughness: 0.24,
    secondaryColor: 0x12151f,
    accentHex: '#fbbf24',
    accentColor: 0xfbbf24,
    secondaryAccentColor: 0x38bdf8,
  },
  pearl: {
    armorColor: 0xf1f5f9,
    armorMetalness: 0.35,
    armorRoughness: 0.18,
    secondaryColor: 0x221b38,
    accentHex: '#c084fc',
    accentColor: 0xc084fc,
    secondaryAccentColor: 0x22d3ee,
  },
};

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _shoulderLocal = new THREE.Vector3();
const _earLocal = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();
const _orbitEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _orbitRelQuat = new THREE.Quaternion();
const _orbitOffset = new THREE.Vector3();
const _fxColorA = new THREE.Color();
const _fxColorB = new THREE.Color();
const _baseRimA = new THREE.Color();
const _baseRimB = new THREE.Color();

const UPPER_ARM_LEN = 0.36;
const FOREARM_LEN = 0.36;
const BOOTH_Z = 0.28;
const TABLE_Y = 0.94;
const ROBOT_Z = -0.26;

interface LocalArmRig {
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

interface TurntablePart {
  platterGroup: THREE.Group;
  tonearmPivot: THREE.Group;
  spinSpeed: number;
  scratchVelocity: number;
}

function createVinylDiscTexture(
  labelColor: string,
  accentColor: string,
  title: string,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, size, size);

    const sheen = ctx.createConicGradient(0, cx, cy);
    sheen.addColorStop(0, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(0.15, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.3, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(0.65, 'rgba(255,255,255,0.15)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
    ctx.fill();

    for (let r = 46; r < 123; r += 2.5) {
      ctx.strokeStyle = r % 16 < 2.6 ? 'rgba(148,163,184,0.25)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = labelColor;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 37, 0, Math.PI * 2);
    ctx.stroke();

    // High-contrast cue stripe so spinning/scratching reads clearly
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 3, cy - 40, 6, 22);
    ctx.fillStyle = accentColor;
    ctx.fillRect(cx - 2.5, cy + 20, 5, 16);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, cy - 6);

    ctx.fillStyle = '#05070b';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function solveLocalTwoBoneArmIK(
  arm: LocalArmRig,
  shoulderLocal: THREE.Vector3,
  targetLocal: THREE.Vector3,
  wristRollRad: number,
  handGripCurl: number,
): void {
  _vecA.subVectors(targetLocal, shoulderLocal);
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

  const dotP = arm.poleDir.dot(_vecB);
  _vecC.copy(arm.poleDir).addScaledVector(_vecB, -dotP);
  if (_vecC.lengthSq() < 1e-5) {
    _vecC.set(arm.poleDir.x >= 0 ? 1 : -1, 0, -1);
  }
  _vecC.normalize();

  _vecD
    .copy(shoulderLocal)
    .addScaledVector(_vecB, UPPER_ARM_LEN * cosA)
    .addScaledVector(_vecC, UPPER_ARM_LEN * sinA);

  _vecE.copy(shoulderLocal).addScaledVector(_vecB, dist);

  arm.upperArm.position.copy(shoulderLocal);
  _vecA.subVectors(_vecD, shoulderLocal).normalize();
  _quatA.setFromUnitVectors(_up, _vecA);
  arm.upperArm.quaternion.copy(_quatA);

  arm.elbowJoint.position.copy(_vecD);

  arm.forearm.position.copy(_vecD);
  _vecA.subVectors(_vecE, _vecD).normalize();
  _quatA.setFromUnitVectors(_up, _vecA);
  arm.forearm.quaternion.copy(_quatA);

  arm.hand.position.copy(_vecE);
  arm.hand.quaternion.copy(_quatA);
  arm.hand.rotateY(wristRollRad);

  for (let i = 0; i < arm.fingers.length; i++) {
    arm.fingers[i].rotation.x = handGripCurl;
  }
}

export function createRobotDjSystem(scene: THREE.Scene): RobotDjSystem {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Camera-facing tilt wrapper -> Orbiting stagePivot centered at chest/deck height
  const tiltWrapper = new THREE.Group();
  group.add(tiltWrapper);

  const stagePivot = new THREE.Group();
  // Shift stage down so robot chest/decks sit cleanly centered vertically in viewport
  stagePivot.position.set(0, -1.05, 0);
  tiltWrapper.add(stagePivot);

  // Dedicated self-contained lighting so metallic armor & vinyl pop in any Subspace environment
  const keyLight = new THREE.PointLight(0xfff1dc, 12, 16, 1.5);
  keyLight.position.set(2.4, 3.2, 2.8);
  tiltWrapper.add(keyLight);

  const rimAccentLight = new THREE.PointLight(0x22d3ee, 8.5, 12, 1.6);
  rimAccentLight.position.set(-2.2, 1.8, -1.5);
  tiltWrapper.add(rimAccentLight);

  const rimSecondaryLight = new THREE.PointLight(0xf59e0b, 7.5, 12, 1.6);
  rimSecondaryLight.position.set(2.2, 1.8, -1.4);
  tiltWrapper.add(rimSecondaryLight);

  // Dynamic stage FX wash lights driven by simultaneous Laser Beams, Tesla Arcs, & Shockwaves
  const stageFxLightA = new THREE.PointLight(0x22d3ee, 0, 14, 1.4);
  stageFxLightA.position.set(-1.3, 1.75, 0.35);
  stageFxLightA.visible = false;
  stagePivot.add(stageFxLightA);

  const stageFxLightB = new THREE.PointLight(0xff007f, 0, 14, 1.4);
  stageFxLightB.position.set(1.3, 1.75, 0.35);
  stageFxLightB.visible = false;
  stagePivot.add(stageFxLightB);

  let appliedFinish: RobotDjFinish = 'chrome';
  let currentStyle = FINISH_STYLES.chrome;

  const armorMat = track(
    new THREE.MeshStandardMaterial({
      color: currentStyle.armorColor,
      metalness: currentStyle.armorMetalness,
      roughness: currentStyle.armorRoughness,
      emissive: 0x101828,
      emissiveIntensity: 0.25,
    }),
  );
  const jointMat = track(
    new THREE.MeshStandardMaterial({
      color: currentStyle.secondaryColor,
      metalness: 0.35,
      roughness: 0.65,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0x1e293b,
      emissiveIntensity: 0.2,
    }),
  );
  const accentEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: currentStyle.accentColor,
      emissive: currentStyle.accentColor,
      emissiveIntensity: 1.7,
      roughness: 0.22,
    }),
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x131a28,
      metalness: 0.45,
      roughness: 0.52,
      emissive: 0x070a12,
      emissiveIntensity: 0.3,
    }),
  );
  const matteRubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      metalness: 0.1,
      roughness: 0.84,
    }),
  );
  const headphoneLeatherMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b202e,
      metalness: 0.12,
      roughness: 0.7,
    }),
  );

  // =========================================================================
  // 1. OPTIONAL STAGE DAIS & FLANKING SPEAKERS (toggleable for floating mode)
  // =========================================================================
  const stagePropsGroup = new THREE.Group();
  stagePivot.add(stagePropsGroup);

  const dais = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.1, 2.25, 0.12, 48)),
    darkMetalMat,
  );
  dais.position.y = -0.06;
  stagePropsGroup.add(dais);

  const daisRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(2.12, 0.018, 10, 56)),
    accentEmissiveMat,
  );
  daisRim.rotation.x = Math.PI / 2;
  daisRim.position.y = -0.005;
  stagePropsGroup.add(daisRim);

  const speakerWoofers: THREE.Mesh[] = [];
  const buildSpeaker = (xPos: number, rotY: number) => {
    const spk = new THREE.Group();
    spk.position.set(xPos, 0, 0.16);
    spk.rotation.y = rotY;
    stagePropsGroup.add(spk);

    const base = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 18)),
      darkMetalMat,
    );
    base.position.y = 0.02;
    spk.add(base);

    const pole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.03, 0.036, 1.0, 12)),
      chromeMat,
    );
    pole.position.y = 0.52;
    spk.add(pole);

    const cab = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.4, 0.58, 0.34)),
      darkMetalMat,
    );
    cab.position.y = 1.28;
    spk.add(cab);

    const ring = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.125, 0.01, 8, 24)),
      accentEmissiveMat,
    );
    ring.position.set(0, 1.19, 0.172);
    spk.add(ring);

    const woofer = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.055, 0.12, 0.042, 20)),
      matteRubberMat,
    );
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(0, 1.19, 0.158);
    spk.add(woofer);
    speakerWoofers.push(woofer);
  };
  buildSpeaker(-1.46, 0.34);
  buildSpeaker(1.46, -0.34);

  // =========================================================================
  // 2. DJ BOOTH, DUAL SPINNING TURNTABLES & 2-CH MIXER
  // =========================================================================
  const boothGroup = new THREE.Group();
  boothGroup.position.set(0, 0, BOOTH_Z);
  stagePivot.add(boothGroup);

  const tableTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.94, 0.07, 0.72)),
    darkMetalMat,
  );
  tableTop.position.set(0, TABLE_Y - 0.035, 0);
  boothGroup.add(tableTop);

  const trimFront = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.96, 0.022, 0.022)),
    chromeMat,
  );
  trimFront.position.set(0, TABLE_Y - 0.01, 0.36);
  boothGroup.add(trimFront);
  const trimBack = trimFront.clone();
  trimBack.position.z = -0.36;
  boothGroup.add(trimBack);

  const frontPanel = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.82, 0.84, 0.06)),
    darkMetalMat,
  );
  frontPanel.position.set(0, 0.46, 0.31);
  boothGroup.add(frontPanel);

  const legGeo = track(new THREE.BoxGeometry(0.07, 0.9, 0.66));
  const leftLeg = new THREE.Mesh(legGeo, darkMetalMat);
  leftLeg.position.set(-0.91, 0.45, 0);
  boothGroup.add(leftLeg);
  const rightLeg = new THREE.Mesh(legGeo, darkMetalMat);
  rightLeg.position.set(0.91, 0.45, 0);
  boothGroup.add(rightLeg);

  // Front Booth Audio-Reactive Spectrum Bars
  const boothEqBars: THREE.Mesh[] = [];
  const boothEqMaterials: THREE.MeshStandardMaterial[] = [];
  const eqBarGeo = track(new THREE.BoxGeometry(0.068, 0.56, 0.02));
  eqBarGeo.translate(0, 0.28, 0);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const col = new THREE.Color().setHSL(0.52 - t * 0.42, 0.92, 0.56);
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }),
    );
    const bar = new THREE.Mesh(eqBarGeo, mat);
    bar.position.set(-0.75 + i * 0.1, 0.16, 0.345);
    bar.scale.y = 0.2;
    boothGroup.add(bar);
    boothEqBars.push(bar);
    boothEqMaterials.push(mat);
  }

  // Dual Turntables
  const buildTurntable = (
    xPos: number,
    labelColor: string,
    accentHex: string,
    title: string,
  ): TurntablePart => {
    const deck = new THREE.Group();
    deck.position.set(xPos, TABLE_Y, -0.02);
    boothGroup.add(deck);

    const plinth = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.49, 0.052, 0.41)),
      darkMetalMat,
    );
    plinth.position.y = 0.032;
    deck.add(plinth);

    const platterGroup = new THREE.Group();
    platterGroup.position.set(-0.04, 0.064, 0);
    deck.add(platterGroup);

    const aluPlatter = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.17, 0.178, 0.018, 36)),
      chromeMat,
    );
    platterGroup.add(aluPlatter);

    const vinylTex = track(createVinylDiscTexture(labelColor, accentHex, title));
    const vinylMat = track(
      new THREE.MeshStandardMaterial({
        map: vinylTex,
        roughness: 0.28,
        metalness: 0.15,
      }),
    );
    const vinylDisc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.162, 0.162, 0.005, 36)),
      vinylMat,
    );
    vinylDisc.position.y = 0.012;
    platterGroup.add(vinylDisc);

    const spindle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 8)),
      chromeMat,
    );
    spindle.position.y = 0.02;
    platterGroup.add(spindle);

    const gimbal = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.032, 0.036, 0.022, 12)),
      chromeMat,
    );
    gimbal.position.set(0.175, 0.068, 0.12);
    deck.add(gimbal);

    const tonearmPivot = new THREE.Group();
    tonearmPivot.position.set(0.175, 0.084, 0.12);
    deck.add(tonearmPivot);

    const tonearmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.04),
      new THREE.Vector3(0, 0.008, -0.02),
      new THREE.Vector3(-0.022, 0.008, -0.11),
      new THREE.Vector3(-0.068, 0.004, -0.185),
    ]);
    tonearmPivot.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(tonearmCurve, 14, 0.0045, 6, false)), chromeMat),
    );

    const headshell = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.018, 0.012, 0.034)),
      matteRubberMat,
    );
    headshell.position.set(-0.076, 0.002, -0.2);
    headshell.rotation.y = 0.35;
    tonearmPivot.add(headshell);

    const stylusMat = track(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 1.9,
      }),
    );
    const startBtn = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.01, 0.028)), stylusMat);
    startBtn.position.set(-0.195, 0.062, -0.155);
    deck.add(startBtn);

    return {
      platterGroup,
      tonearmPivot,
      spinSpeed: 3.49,
      scratchVelocity: 0,
    };
  };

  const leftDeck = buildTurntable(-0.56, '#0d2b38', '#22d3ee', 'DECK A');
  const rightDeck = buildTurntable(0.56, '#33220d', '#f59e0b', 'DECK B');

  // Central 2-Channel Mixer
  const mixerGroup = new THREE.Group();
  mixerGroup.position.set(0, TABLE_Y, -0.02);
  boothGroup.add(mixerGroup);

  const mixerBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.46, 0.064, 0.41)),
    darkMetalMat,
  );
  mixerBody.position.y = 0.034;
  mixerGroup.add(mixerBody);

  const xfaderSlot = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.005, 0.014)),
    matteRubberMat,
  );
  xfaderSlot.position.set(0, 0.067, -0.145);
  mixerGroup.add(xfaderSlot);

  const crossfaderCap = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.022, 0.024, 0.034)),
    chromeMat,
  );
  crossfaderCap.position.set(0, 0.079, -0.145);
  mixerGroup.add(crossfaderCap);

  const chFaderGeo = track(new THREE.BoxGeometry(0.03, 0.022, 0.018));
  const chFaderA = new THREE.Mesh(chFaderGeo, chromeMat);
  chFaderA.position.set(-0.09, 0.078, -0.06);
  mixerGroup.add(chFaderA);
  const chFaderB = new THREE.Mesh(chFaderGeo, chromeMat);
  chFaderB.position.set(0.09, 0.078, -0.06);
  mixerGroup.add(chFaderB);

  const eqKnobs: THREE.Group[] = [];
  const knobGeo = track(new THREE.CylinderGeometry(0.015, 0.017, 0.02, 12));
  const knobTickGeo = track(new THREE.BoxGeometry(0.004, 0.004, 0.012));
  const knobTickMat = track(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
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

  const mixerVuBarsL: THREE.MeshStandardMaterial[] = [];
  const mixerVuBarsR: THREE.MeshStandardMaterial[] = [];
  const vuLedGeo = track(new THREE.BoxGeometry(0.016, 0.006, 0.014));
  for (let i = 0; i < 8; i++) {
    const colHex = i >= 6 ? 0xf43f5e : i >= 4 ? 0xf59e0b : 0x34d399;
    const matL = track(
      new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.15 }),
    );
    const matR = track(
      new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.15 }),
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

  // =========================================================================
  // 3. ARTICULATED 3D ROBOT DJ (LOCAL TO stagePivot!)
  // =========================================================================
  const robotRoot = new THREE.Group();
  robotRoot.position.set(0, 0, ROBOT_Z);
  stagePivot.add(robotRoot);

  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0, 0);
    robotRoot.add(leg);

    const boot = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.1, 0.24)), armorMat);
    boot.position.set(0, 0.05, 0.03);
    leg.add(boot);

    const shin = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.055, 0.42, 12)),
      jointMat,
    );
    shin.position.set(0, 0.29, 0);
    leg.add(shin);

    const kneeCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 12, 10)), armorMat);
    kneeCap.position.set(0, 0.5, 0.02);
    leg.add(kneeCap);

    const thigh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.078, 0.066, 0.38, 12)),
      armorMat,
    );
    thigh.position.set(0, 0.69, 0);
    leg.add(thigh);
  };
  buildLeg(-1);
  buildLeg(1);

  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.88, 0);
  robotRoot.add(upperBody);

  upperBody.add(new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.12, 0.22)), jointMat));

  const waistPiston = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 12)),
    chromeMat,
  );
  waistPiston.position.y = 0.12;
  upperBody.add(waistPiston);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.2, 0);
  upperBody.add(torsoGroup);

  const chestMain = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 8)),
    armorMat,
  );
  chestMain.scale.set(1.15, 1, 0.72);
  chestMain.position.y = 0.2;
  torsoGroup.add(chestMain);

  const collar = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.022, 8, 20)), chromeMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.39;
  torsoGroup.add(collar);

  const backPack = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.3, 0.11)), jointMat);
  backPack.position.set(0, 0.22, -0.18);
  torsoGroup.add(backPack);

  const spineCore = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10)),
    accentEmissiveMat,
  );
  spineCore.position.set(0, 0.22, -0.238);
  torsoGroup.add(spineCore);

  const chestFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.13, 0.025)), matteRubberMat);
  chestFrame.position.set(0, 0.23, 0.155);
  torsoGroup.add(chestFrame);

  const chestEqBars: THREE.Mesh[] = [];
  const chestBarGeo = track(new THREE.BoxGeometry(0.02, 0.09, 0.012));
  chestBarGeo.translate(0, 0.045, 0);
  for (let i = 0; i < 7; i++) {
    const bar = new THREE.Mesh(chestBarGeo, accentEmissiveMat);
    bar.position.set(-0.084 + i * 0.028, 0.182, 0.168);
    bar.scale.y = 0.3;
    torsoGroup.add(bar);
    chestEqBars.push(bar);
  }

  const leftShoulderAnchor = new THREE.Object3D();
  leftShoulderAnchor.position.set(-0.29, 0.32, 0.01);
  torsoGroup.add(leftShoulderAnchor);

  const rightShoulderAnchor = new THREE.Object3D();
  rightShoulderAnchor.position.set(0.29, 0.32, 0.01);
  torsoGroup.add(rightShoulderAnchor);

  const pauldronGeo = track(new THREE.SphereGeometry(0.095, 14, 12));
  const leftPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  leftPauldron.scale.set(1.15, 0.9, 1);
  leftPauldron.position.copy(leftShoulderAnchor.position);
  torsoGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  rightPauldron.scale.set(1.15, 0.9, 1);
  rightPauldron.position.copy(rightShoulderAnchor.position);
  torsoGroup.add(rightPauldron);

  // Head, Visor & Headphones
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.43, 0);
  torsoGroup.add(headPivot);

  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.058, 0.1, 12)), chromeMat);
  neck.position.y = 0.04;
  headPivot.add(neck);

  const helmetGroup = new THREE.Group();
  helmetGroup.position.y = 0.17;
  headPivot.add(helmetGroup);

  const cranium = new THREE.Mesh(track(new THREE.SphereGeometry(0.165, 22, 18)), armorMat);
  cranium.scale.set(0.96, 1.05, 1.08);
  helmetGroup.add(cranium);

  const visorCanvas = document.createElement('canvas');
  visorCanvas.width = 256;
  visorCanvas.height = 128;
  const visorCtx = visorCanvas.getContext('2d');
  const visorTex = track(new THREE.CanvasTexture(visorCanvas));
  visorTex.colorSpace = THREE.SRGBColorSpace;

  const visorMat = track(
    new THREE.MeshStandardMaterial({
      map: visorTex,
      emissiveMap: visorTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.2,
    }),
  );

  const visorMesh = new THREE.Mesh(
    track(
      new THREE.CylinderGeometry(0.166, 0.162, 0.145, 20, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
    ),
    visorMat,
  );
  visorMesh.position.set(0, 0, 0.018);
  helmetGroup.add(visorMesh);

  const crestFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.05, 0.19)), chromeMat);
  crestFin.position.set(0, 0.165, -0.02);
  helmetGroup.add(crestFin);

  const headband = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.185, 0.022, 10, 26, Math.PI)),
    headphoneLeatherMat,
  );
  headband.position.set(0, 0.02, 0);
  helmetGroup.add(headband);

  const buildEarCup = (side: -1 | 1, tiltedOffEar: boolean) => {
    const cup = new THREE.Group();
    cup.position.set(side * 0.182, 0, tiltedOffEar ? -0.045 : 0);
    if (tiltedOffEar) {
      cup.rotation.y = side * -0.45;
      cup.rotation.z = side * 0.18;
    }
    const cushion = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.068, 0.068, 0.03, 16)),
      headphoneLeatherMat,
    );
    cushion.rotation.z = Math.PI / 2;
    cup.add(cushion);

    const shell = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.056, 0.064, 0.032, 16)),
      armorMat,
    );
    shell.rotation.z = Math.PI / 2;
    shell.position.x = side * 0.022;
    cup.add(shell);

    const ledRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.044, 0.006, 8, 18)),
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

  // Local-Space 2-Bone IK Arms (parented directly to stagePivot!)
  const buildLocalArmRig = (side: -1 | 1): LocalArmRig => {
    const upperArm = new THREE.Group();
    const upperShaft = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.046, 0.04, UPPER_ARM_LEN, 12)),
      armorMat,
    );
    upperShaft.position.y = UPPER_ARM_LEN * 0.5;
    upperArm.add(upperShaft);

    const upperAccent = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.045, 0.006, 8, 16)),
      accentEmissiveMat,
    );
    upperAccent.rotation.x = Math.PI / 2;
    upperAccent.position.y = UPPER_ARM_LEN * 0.45;
    upperArm.add(upperAccent);
    stagePivot.add(upperArm);

    const elbowJoint = new THREE.Mesh(track(new THREE.SphereGeometry(0.046, 12, 10)), jointMat);
    stagePivot.add(elbowJoint);

    const forearm = new THREE.Group();
    const foreShaft = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.042, 0.034, FOREARM_LEN, 12)),
      armorMat,
    );
    foreShaft.position.y = FOREARM_LEN * 0.5;
    forearm.add(foreShaft);

    const wristRing = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.038, 0.038, 0.025, 12)),
      chromeMat,
    );
    wristRing.position.y = FOREARM_LEN - 0.02;
    forearm.add(wristRing);
    stagePivot.add(forearm);

    const hand = new THREE.Group();
    const palm = new THREE.Mesh(track(new THREE.BoxGeometry(0.072, 0.075, 0.032)), jointMat);
    palm.position.y = 0.035;
    hand.add(palm);

    const fingers: THREE.Mesh[] = [];
    const fingerGeo = track(new THREE.BoxGeometry(0.015, 0.055, 0.016));
    fingerGeo.translate(0, 0.026, 0);
    [-0.022, 0, 0.022].forEach((fx) => {
      const f = new THREE.Mesh(fingerGeo, chromeMat);
      f.position.set(fx, 0.068, 0);
      hand.add(f);
      fingers.push(f);
    });
    stagePivot.add(hand);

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

  const leftArm = buildLocalArmRig(-1);
  const rightArm = buildLocalArmRig(1);

  const autoRoutines: Exclude<RobotDjActionMode, 'auto'>[] = [
    'scratchLeft',
    'eqTwist',
    'headphoneCue',
    'scratchRight',
    'hype',
  ];

  let orbitAngle = 0.35;
  let crossfaderX = 0;
  let crossfaderGoalX = 0;
  let knobSpinAngle = 0;
  let lastVisorDrawElapsed = -1;
  let lastRenderOrder = -1;
  let lastDepthTest: boolean | undefined = undefined;

  const drawVisor = (
    elapsed: number,
    bass: number,
    mid: number,
    high: number,
    routine: Exclude<RobotDjActionMode, 'auto'>,
  ) => {
    if (!visorCtx) return;
    const w = visorCanvas.width;
    const h = visorCanvas.height;
    visorCtx.fillStyle = '#04070f';
    visorCtx.fillRect(0, 0, w, h);

    const accent = currentStyle.accentHex;
    visorCtx.strokeStyle = accent;
    visorCtx.fillStyle = accent;

    const isBlink = elapsed % 4.2 > 4.08;
    const drawEye = (cx: number, cy: number, isRight: boolean) => {
      if (isBlink) {
        visorCtx.fillRect(cx - 22, cy - 2, 44, 4);
        return;
      }
      if (routine === 'hype') {
        visorCtx.lineWidth = 7;
        visorCtx.lineCap = 'round';
        visorCtx.beginPath();
        visorCtx.arc(cx, cy + 8, 20, Math.PI * 1.15, Math.PI * 1.85);
        visorCtx.stroke();
      } else if (routine === 'scratchLeft' || routine === 'scratchRight') {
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
        const eyeH = 16 + bass * 8;
        visorCtx.beginPath();
        visorCtx.roundRect(cx - 20, cy - eyeH / 2, 40, eyeH, 8);
        visorCtx.fill();
      }
    };

    drawEye(84, 48, false);
    drawEye(172, 48, true);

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

  drawVisor(0, 0.3, 0.3, 0.3, 'scratchLeft');

  // Depth-clear sentinel: when layered above a depth-writing background (e.g. Tunnel/City),
  // clear depth right before Robot DJ renders so all character/booth meshes keep crisp internal depthTest=true.
  const depthClearGeo = track(new THREE.BufferGeometry());
  depthClearGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  const depthClearMat = track(
    new THREE.PointsMaterial({
      size: 0.001,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      colorWrite: false,
    }),
  );
  const depthClearSentinel = new THREE.Points(depthClearGeo, depthClearMat);
  depthClearSentinel.frustumCulled = false;
  depthClearSentinel.visible = false;
  depthClearSentinel.onBeforeRender = (renderer) => {
    renderer.clearDepth();
  };
  group.add(depthClearSentinel);

  const orbitCameraPos = new THREE.Vector3();
  const orbitCameraQuat = new THREE.Quaternion();
  const stageGuide: RobotDjStageGuide = {
    active: false,
    stagePosition: new THREE.Vector3(),
    stageQuaternion: new THREE.Quaternion(),
    stageScale: 1,
    showStage: true,
    boothCenterWorld: new THREE.Vector3(),
    leftSpeakerTopWorld: new THREE.Vector3(),
    rightSpeakerTopWorld: new THREE.Vector3(),
    leftHandWorld: new THREE.Vector3(),
    rightHandWorld: new THREE.Vector3(),
    headWorld: new THREE.Vector3(),
    leftDeckWorld: new THREE.Vector3(),
    rightDeckWorld: new THREE.Vector3(),
  };
  const updateResult: RobotDjUpdateResult = {
    active: false,
    syncWorldCamera: false,
    orbitCameraPos,
    orbitCameraQuat,
    stageGuide,
  };
  let currentRotY = 0;
  let currentRotX = 0.14;

  return {
    group,
    update: ({
      enabled,
      camera,
      delta,
      elapsed,
      metrics,
      frequencyData,
      beatPulse = 0,
      reducedMotion,
      actionMode = 'auto',
      finish = 'chrome',
      cameraMode = 'orbit',
      orbitSpeed = 0.45,
      scale = 1.0,
      posX = 0,
      posY = 0,
      distance = 1.0,
      showStage = true,
      fadeFactor = 1,
      intensity = 1,
      reactivity = 1,
      renderOrder,
      depthTest,
      previewDistance,
      syncWorldCamera = false,
      stageLighting,
    }) => {
      const safeFade = Math.max(0, Math.min(1, fadeFactor));
      const shouldShow = enabled && safeFade > 0.01;
      group.visible = shouldShow;
      keyLight.visible = shouldShow;
      rimAccentLight.visible = shouldShow;
      rimSecondaryLight.visible = shouldShow;
      if (!shouldShow) {
        stageFxLightA.visible = false;
        stageFxLightB.visible = false;
        updateResult.active = false;
        updateResult.syncWorldCamera = false;
        stageGuide.active = false;
        return updateResult;
      }

      const dt = Math.min(0.05, Math.max(0.001, delta));
      const react = Math.max(0.25, Math.min(2.5, reactivity));

      // Apply finish updates only when changed
      if (finish !== appliedFinish) {
        appliedFinish = finish;
        currentStyle = FINISH_STYLES[finish];
        armorMat.color.setHex(currentStyle.armorColor);
        armorMat.metalness = currentStyle.armorMetalness;
        armorMat.roughness = currentStyle.armorRoughness;
        jointMat.color.setHex(currentStyle.secondaryColor);
        accentEmissiveMat.color.setHex(currentStyle.accentColor);
        accentEmissiveMat.emissive.setHex(currentStyle.accentColor);
        rimAccentLight.color.setHex(currentStyle.accentColor);
        rimSecondaryLight.color.setHex(currentStyle.secondaryAccentColor);
      }

      stagePropsGroup.visible = showStage;

      // Sync renderOrder across meshes and toggle depth-clear sentinel when layered above background geometry
      const shouldClearDepth = depthTest === false;
      depthClearSentinel.visible = shouldClearDepth;
      if (
        (renderOrder !== undefined && renderOrder !== lastRenderOrder) ||
        depthTest !== lastDepthTest
      ) {
        lastRenderOrder = renderOrder ?? -1;
        lastDepthTest = depthTest;
        const baseOrder = renderOrder ?? 0;
        depthClearSentinel.renderOrder = baseOrder - 0.25;
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (renderOrder !== undefined) obj.renderOrder = baseOrder;
          }
        });
      }

      // Position stage cleanly in front of Subspace Express camera
      camera.getWorldDirection(_camFwd);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      const distMult = Math.max(0.5, Math.min(2.2, distance));
      const distAhead = previewDistance !== undefined ? previewDistance : 4.2 * distMult;
      group.position
        .copy(camera.position)
        .addScaledVector(_camFwd, distAhead)
        .addScaledVector(_camRight, posX * 2.2)
        .addScaledVector(_camUp, posY * 1.4);
      group.quaternion.copy(camera.quaternion);

      const safeScale = Math.max(0.35, Math.min(2.2, scale)) * (0.65 + 0.35 * safeFade);
      group.scale.setScalar(safeScale);

      // Camera Viewpoint / Orbit Angle
      let targetRotY = 0;
      let targetRotX = 0.14;
      if (cameraMode === 'orbit') {
        if (!reducedMotion) {
          orbitAngle += dt * orbitSpeed;
        }
        targetRotY = orbitAngle;
        targetRotX = 0.18 + Math.sin(orbitAngle * 0.5) * 0.06;
      } else if (cameraMode === 'front') {
        targetRotY = 0.32;
        targetRotX = 0.15;
      } else if (cameraMode === 'decks') {
        targetRotY = 0.22;
        targetRotX = 0.42;
      } else if (cameraMode === 'behind') {
        targetRotY = Math.PI - 0.38;
        targetRotX = 0.24;
      } else if (cameraMode === 'side') {
        targetRotY = Math.PI * 0.46;
        targetRotX = 0.12;
      }

      currentRotX = THREE.MathUtils.damp(currentRotX, targetRotX, 6, dt);
      if (cameraMode === 'orbit') {
        currentRotY = targetRotY;
      } else {
        currentRotY = THREE.MathUtils.damp(currentRotY, targetRotY, 6, dt);
      }

      if (syncWorldCamera) {
        // Keep stage world-aligned and orbit the shared scene camera around the Robot DJ pivot
        tiltWrapper.rotation.x = 0;
        stagePivot.rotation.y = 0;
        _orbitEuler.set(-currentRotX, -currentRotY, 0, 'YXZ');
        _orbitRelQuat.setFromEuler(_orbitEuler);
        orbitCameraQuat.copy(camera.quaternion).multiply(_orbitRelQuat);
        _orbitOffset.set(-posX * 2.2, -posY * 1.4, distAhead).applyQuaternion(orbitCameraQuat);
        orbitCameraPos.copy(group.position).add(_orbitOffset);
        updateResult.active = true;
        updateResult.syncWorldCamera = true;
      } else {
        tiltWrapper.rotation.x = currentRotX;
        stagePivot.rotation.y = currentRotY;
        orbitCameraPos.copy(camera.position);
        orbitCameraQuat.copy(camera.quaternion);
        updateResult.active = true;
        updateResult.syncWorldCamera = false;
      }

      // Live audio reactivity (with smooth groove fallback if silent)
      const hasLiveSignal = metrics.overallEnergy > 0.02 || beatPulse > 0.05;
      const fallbackPhase = (elapsed * (126 / 60)) % 1;
      const fallbackPulse = Math.pow(Math.max(0, 1 - fallbackPhase * 1.9), 2.1);

      const pulse = hasLiveSignal
        ? Math.min(1.2, Math.max(beatPulse, metrics.bassEnergy * 1.25) * react)
        : fallbackPulse * 0.6;
      const bass = hasLiveSignal ? Math.min(1.2, metrics.bassEnergy * 1.3 * react) : fallbackPulse * 0.55;
      const mid = hasLiveSignal
        ? Math.min(1.2, metrics.midEnergy * 1.4 * react)
        : 0.28 + 0.15 * Math.sin(elapsed * 4.2);
      const high = hasLiveSignal
        ? Math.min(1.2, metrics.highEnergy * 1.5 * react)
        : 0.22 + 0.12 * Math.cos(elapsed * 7.2);

      // Select active DJ routine
      const activeRoutine: Exclude<RobotDjActionMode, 'auto'> =
        actionMode === 'auto'
          ? autoRoutines[Math.floor(elapsed / 6.5) % autoRoutines.length]
          : actionMode;

      // Upper Body Groove & Head Bob
      const bounceY = reducedMotion ? 0 : -pulse * 0.042;
      const swayX = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.03;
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

      headPivot.rotation.x = THREE.MathUtils.damp(
        headPivot.rotation.x,
        (activeRoutine === 'hype' ? -0.14 : 0.18) + pulse * 0.22,
        12,
        dt,
      );
      headPivot.rotation.y = THREE.MathUtils.damp(
        headPivot.rotation.y,
        activeRoutine === 'scratchLeft'
          ? -0.24
          : activeRoutine === 'scratchRight'
            ? 0.24
            : activeRoutine === 'headphoneCue'
              ? -0.18
              : Math.sin(elapsed * 1.6) * 0.16,
        8,
        dt,
      );
      headPivot.rotation.z = THREE.MathUtils.damp(
        headPivot.rotation.z,
        activeRoutine === 'headphoneCue' ? 0.22 : Math.sin(elapsed * 2.1) * 0.08,
        8,
        dt,
      );

      // Compute Local-Space Hand Targets inside stagePivot
      let leftScratchDelta = 0;
      let rightScratchDelta = 0;
      let leftWristRoll = 0;
      let rightWristRoll = 0;
      let leftGrip = 0.25;
      let rightGrip = 0.25;
      const deckY = TABLE_Y + 0.095;

      // Update hierarchy matrices before converting shoulder & ear positions into stagePivot local space
      group.updateMatrixWorld(true);

      if (activeRoutine === 'scratchLeft') {
        const osc = Math.sin(elapsed * 13.5);
        leftArm.goalTarget.set(-0.56, deckY, BOOTH_Z - 0.02 + osc * 0.075);
        leftScratchDelta = Math.cos(elapsed * 13.5) * 18.0;
        leftGrip = 0.12;
        crossfaderGoalX = Math.sin(elapsed * 13.5 + 0.4) > 0 ? -0.055 : 0.045;
        rightArm.goalTarget.set(crossfaderX, TABLE_Y + 0.105, BOOTH_Z - 0.16);
        rightGrip = 0.55;
      } else if (activeRoutine === 'scratchRight') {
        const osc = Math.sin(elapsed * 12.5);
        rightArm.goalTarget.set(0.56, deckY, BOOTH_Z - 0.02 + osc * 0.075);
        rightScratchDelta = Math.cos(elapsed * 12.5) * 18.0;
        rightGrip = 0.12;
        crossfaderGoalX = Math.sin(elapsed * 12.5) > 0 ? 0.055 : -0.045;
        leftArm.goalTarget.set(crossfaderX, TABLE_Y + 0.105, BOOTH_Z - 0.16);
        leftGrip = 0.55;
      } else if (activeRoutine === 'eqTwist') {
        leftArm.goalTarget.set(-0.12, TABLE_Y + 0.105, BOOTH_Z + 0.08 + Math.sin(elapsed * 1.8) * 0.05);
        rightArm.goalTarget.set(0.12, TABLE_Y + 0.105, BOOTH_Z + 0.05 + Math.cos(elapsed * 2.1) * 0.05);
        leftWristRoll = Math.sin(elapsed * 6.5) * 0.75;
        rightWristRoll = Math.cos(elapsed * 5.8) * 0.75;
        knobSpinAngle += dt * 3.2;
        leftGrip = 0.65;
        rightGrip = 0.65;
        crossfaderGoalX = Math.sin(elapsed * 0.9) * 0.04;
      } else if (activeRoutine === 'headphoneCue') {
        leftEarCup.getWorldPosition(_earLocal);
        stagePivot.worldToLocal(_earLocal);
        leftArm.goalTarget.set(_earLocal.x - 0.055, _earLocal.y - 0.02, _earLocal.z + 0.02);
        leftGrip = 0.18;
        rightArm.goalTarget.set(
          0.54 + Math.sin(elapsed * 3.0) * 0.03,
          deckY + 0.01,
          BOOTH_Z - 0.04 + Math.cos(elapsed * 3.0) * 0.04,
        );
        rightScratchDelta = Math.sin(elapsed * 3.0) * 1.4;
        crossfaderGoalX = -0.035;
      } else {
        const pump = Math.sin(elapsed * 8.4) * 0.14 + pulse * 0.12;
        leftArm.goalTarget.set(-0.46, 1.72 + pump, ROBOT_Z + 0.24);
        rightArm.goalTarget.set(0.46, 1.74 - pump * 0.6 + pulse * 0.12, ROBOT_Z + 0.24);
        leftGrip = 0.95;
        rightGrip = 0.95;
        crossfaderGoalX = 0;
      }

      leftArm.currentTarget.lerp(leftArm.goalTarget, 1 - Math.exp(-12 * dt));
      rightArm.currentTarget.lerp(rightArm.goalTarget, 1 - Math.exp(-12 * dt));
      leftArm.wristRoll = THREE.MathUtils.damp(leftArm.wristRoll, leftWristRoll, 12, dt);
      rightArm.wristRoll = THREE.MathUtils.damp(rightArm.wristRoll, rightWristRoll, 12, dt);

      // Convert shoulders into stagePivot local space & solve IK cleanly (zero aliasing!)
      leftShoulderAnchor.getWorldPosition(_shoulderLocal);
      stagePivot.worldToLocal(_shoulderLocal);
      solveLocalTwoBoneArmIK(leftArm, _shoulderLocal, leftArm.currentTarget, leftArm.wristRoll, leftGrip);

      rightShoulderAnchor.getWorldPosition(_shoulderLocal);
      stagePivot.worldToLocal(_shoulderLocal);
      solveLocalTwoBoneArmIK(rightArm, _shoulderLocal, rightArm.currentTarget, rightArm.wristRoll, rightGrip);

      // Vinyl Spin, Crossfader & EQ Knobs
      leftDeck.scratchVelocity = THREE.MathUtils.damp(leftDeck.scratchVelocity, leftScratchDelta, 14, dt);
      rightDeck.scratchVelocity = THREE.MathUtils.damp(rightDeck.scratchVelocity, rightScratchDelta, 14, dt);
      if (!reducedMotion) {
        leftDeck.platterGroup.rotation.y -= (leftDeck.spinSpeed + leftDeck.scratchVelocity) * dt;
        rightDeck.platterGroup.rotation.y -= (rightDeck.spinSpeed + rightDeck.scratchVelocity) * dt;
      }
      leftDeck.tonearmPivot.rotation.y = 0.22 + Math.sin(elapsed * 0.35) * 0.04;
      rightDeck.tonearmPivot.rotation.y = 0.26 + Math.cos(elapsed * 0.35) * 0.04;

      crossfaderX = THREE.MathUtils.damp(crossfaderX, crossfaderGoalX, 15, dt);
      crossfaderCap.position.x = crossfaderX;
      chFaderA.position.z = -0.06 + (crossfaderX < 0 ? 0.025 : -0.01);
      chFaderB.position.z = -0.06 + (crossfaderX > 0 ? 0.025 : -0.01);
      eqKnobs.forEach((k, idx) => {
        k.rotation.y = Math.sin(knobSpinAngle + idx * 0.9) * 0.9;
      });

      // Audio-Reactive Booth EQ, Chest Bars, Mixer VU & Speaker Woofers
      const lightIntensity = Math.max(0.3, Math.min(2.2, intensity)) * safeFade;
      keyLight.intensity = 11.5 * lightIntensity;
      _baseRimA.setHex(currentStyle.accentColor);
      _baseRimB.setHex(currentStyle.secondaryAccentColor);

      const laserActive = Boolean(stageLighting?.laserActive);
      const teslaActive = Boolean(stageLighting?.teslaActive);
      const shockPulse = Math.max(0, Math.min(1.2, stageLighting?.shockwavePulse ?? 0));

      let rimAInt = (6.5 + bass * 5.0) * lightIntensity;
      let rimBInt = (5.5 + mid * 4.5) * lightIntensity;

      if (laserActive || teslaActive || shockPulse > 0.02) {
        let fxAInt = 0;
        let fxBInt = 0;
        _fxColorA.copy(_baseRimA);
        _fxColorB.copy(_baseRimB);

        if (laserActive) {
          const lInt = Math.max(0.2, Math.min(2.2, stageLighting?.laserIntensity ?? 1.0));
          const lSpd = stageLighting?.laserSpeed ?? 1.0;
          if (stageLighting?.laserPrimaryColor) _fxColorA.set(stageLighting.laserPrimaryColor);
          if (stageLighting?.laserAccentColor) _fxColorB.set(stageLighting.laserAccentColor);
          const sweepA = Math.sin(elapsed * 2.6 * lSpd);
          const sweepB = Math.cos(elapsed * 2.1 * lSpd + 1.1);
          // Sweep laser reflection lights directly across the robot's armor, visor, & decks
          stageFxLightA.position.set(sweepA * 1.45, 1.55 + Math.cos(elapsed * 3.1 * lSpd) * 0.45, 0.45 + sweepB * 0.35);
          stageFxLightB.position.set(-sweepB * 1.45, 1.45 + Math.sin(elapsed * 2.8 * lSpd) * 0.45, -0.25 + sweepA * 0.4);
          fxAInt += (7.5 + high * 6.5) * lInt * lightIntensity;
          fxBInt += (7.0 + bass * 6.0) * lInt * lightIntensity;
          _baseRimA.lerp(_fxColorA, 0.55);
          _baseRimB.lerp(_fxColorB, 0.55);
          rimAInt += 3.2 * lInt * lightIntensity;
          rimBInt += 3.0 * lInt * lightIntensity;
        }

        if (teslaActive) {
          const tInt = Math.max(0.2, Math.min(2.2, stageLighting?.teslaIntensity ?? 1.0));
          const flicker = 0.45 + 0.55 * Math.abs(Math.sin(elapsed * 37.0) * Math.cos(elapsed * 23.0));
          if (stageLighting?.teslaColor) {
            if (!laserActive) {
              _fxColorA.set(stageLighting.teslaColor);
              _fxColorB.set(stageLighting.teslaColor);
              stageFxLightA.position.set(-1.15, 1.55, 0.15);
              stageFxLightB.position.set(1.15, 1.55, 0.15);
            } else {
              _fxColorB.lerp(_fxColorA.clone().set(stageLighting.teslaColor), 0.5);
            }
            _baseRimA.lerp(_fxColorA, 0.35);
          }
          fxAInt += (8.5 * flicker + high * 5.0) * tInt * lightIntensity;
          fxBInt += (8.5 * (1.2 - flicker * 0.6) + bass * 4.5) * tInt * lightIntensity;
        }

        if (shockPulse > 0.02) {
          if (stageLighting?.shockwaveColor) {
            if (!laserActive && !teslaActive) {
              _fxColorA.set(stageLighting.shockwaveColor);
              _fxColorB.set(stageLighting.shockwaveColor);
              stageFxLightA.position.set(0, 0.45 + (1 - shockPulse) * 1.2, 0.85);
              stageFxLightB.position.set(0, 0.65 + (1 - shockPulse) * 1.0, -0.75);
            }
          }
          fxAInt += shockPulse * 11.0 * lightIntensity;
          fxBInt += shockPulse * 9.5 * lightIntensity;
        }

        stageFxLightA.color.copy(_fxColorA);
        stageFxLightB.color.copy(_fxColorB);
        stageFxLightA.intensity = fxAInt;
        stageFxLightB.intensity = fxBInt;
        stageFxLightA.visible = fxAInt > 0.05;
        stageFxLightB.visible = fxBInt > 0.05;
      } else {
        stageFxLightA.visible = false;
        stageFxLightB.visible = false;
      }

      rimAccentLight.color.copy(_baseRimA);
      rimSecondaryLight.color.copy(_baseRimB);
      rimAccentLight.intensity = rimAInt;
      rimSecondaryLight.intensity = rimBInt;

      for (let i = 0; i < boothEqBars.length; i++) {
        let val: number;
        if (hasLiveSignal && frequencyData && frequencyData.length > 0) {
          const bin = Math.min(frequencyData.length - 1, Math.floor((i / boothEqBars.length) * 140) + 2);
          val = Math.max(0.08, Math.min(1, (frequencyData[bin] / 225) * react));
        } else {
          val = Math.max(
            0.12,
            0.25 + 0.45 * Math.abs(Math.sin(elapsed * 3.8 + i * 0.45)) * (0.6 + pulse * 0.6),
          );
        }
        boothEqBars[i].scale.y = THREE.MathUtils.damp(boothEqBars[i].scale.y, val, 16, dt);
        boothEqMaterials[i].emissiveIntensity = (0.8 + val * 1.4) * lightIntensity;
      }

      for (let i = 0; i < chestEqBars.length; i++) {
        const val = Math.max(
          0.15,
          Math.min(1, 0.25 + (bass * 0.5 + mid * 0.5) * (0.5 + 0.5 * Math.sin(elapsed * 10 + i))),
        );
        chestEqBars[i].scale.y = THREE.MathUtils.damp(chestEqBars[i].scale.y, val, 16, dt);
      }

      const vuL = Math.min(1, bass * 0.65 + mid * 0.45);
      const vuR = Math.min(1, bass * 0.58 + high * 0.52);
      for (let i = 0; i < 8; i++) {
        const th = (i + 1) / 8;
        mixerVuBarsL[i].emissiveIntensity = (vuL >= th * 0.85 ? 2.1 : 0.12) * lightIntensity;
        mixerVuBarsR[i].emissiveIntensity = (vuR >= th * 0.85 ? 2.1 : 0.12) * lightIntensity;
      }

      const excursion = 0.158 + bass * 0.024;
      for (let i = 0; i < speakerWoofers.length; i++) {
        speakerWoofers[i].position.z = THREE.MathUtils.damp(
          speakerWoofers[i].position.z,
          excursion,
          20,
          dt,
        );
      }

      if (Math.abs(elapsed - lastVisorDrawElapsed) >= 0.05) {
        lastVisorDrawElapsed = elapsed;
        drawVisor(elapsed, bass, mid, high, activeRoutine);
      }

      // Publish live world-space stage anchors after IK & pose updates for interactive timeline effects
      group.updateMatrixWorld(true);
      stageGuide.active = true;
      stagePivot.getWorldPosition(stageGuide.stagePosition);
      stagePivot.getWorldQuaternion(stageGuide.stageQuaternion);
      stageGuide.stageScale = safeScale;
      stageGuide.showStage = showStage;
      stageGuide.boothCenterWorld.set(0, TABLE_Y + 0.08, BOOTH_Z);
      stagePivot.localToWorld(stageGuide.boothCenterWorld);
      stageGuide.leftSpeakerTopWorld.set(-1.46, 1.58, 0.16);
      stagePivot.localToWorld(stageGuide.leftSpeakerTopWorld);
      stageGuide.rightSpeakerTopWorld.set(1.46, 1.58, 0.16);
      stagePivot.localToWorld(stageGuide.rightSpeakerTopWorld);
      stageGuide.leftDeckWorld.set(-0.56, TABLE_Y + 0.08, BOOTH_Z);
      stagePivot.localToWorld(stageGuide.leftDeckWorld);
      stageGuide.rightDeckWorld.set(0.56, TABLE_Y + 0.08, BOOTH_Z);
      stagePivot.localToWorld(stageGuide.rightDeckWorld);
      leftArm.hand.getWorldPosition(stageGuide.leftHandWorld);
      rightArm.hand.getWorldPosition(stageGuide.rightHandWorld);
      headPivot.getWorldPosition(stageGuide.headWorld);

      return updateResult;
    },
    dispose: () => {
      scene.remove(group);
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          // Ignore double-dispose
        }
      });
    },
  };
}
