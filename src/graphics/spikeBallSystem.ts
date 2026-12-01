import * as THREE from 'three';
import {
  computeNupSlotOffset,
  getBandEnergy,
  MAX_NUP_INSTANCES,
  resolveInstanceBands,
  type AudioBandAssignment,
  type AudioMetrics,
  type PaletteConfig,
  type SpikeBallBand,
  type SpikeBallSpinMode,
  type SpikeBallStyle,
} from '../types/visualizer';
import type { CityPathGuide } from './cityFlythroughSystem';

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _spinAxis = new THREE.Vector3();
const _instSpinAxis = new THREE.Vector3();
const _spinDeltaQuat = new THREE.Quaternion();
const _primaryColor = new THREE.Color();
const _accentColor = new THREE.Color();
const _tmpColor = new THREE.Color();
const _spinePos = new THREE.Vector3();

const VARIED_SPIN_PRESETS: readonly { angleOffsetDeg: number; fwdTilt: number; sign: 1 | -1 }[] = [
  { angleOffsetDeg: 0, fwdTilt: 0, sign: 1 },
  { angleOffsetDeg: 115, fwdTilt: 0.45, sign: -1 },
  { angleOffsetDeg: -65, fwdTilt: -0.5, sign: 1 },
  { angleOffsetDeg: 45, fwdTilt: -0.4, sign: -1 },
  { angleOffsetDeg: -130, fwdTilt: 0.55, sign: 1 },
  { angleOffsetDeg: 165, fwdTilt: -0.45, sign: -1 },
];

export const SPIKE_BALL_STYLE_OPTIONS: { id: SpikeBallStyle; label: string }[] = [
  { id: 'solid', label: 'Neon Core' },
  { id: 'crystal', label: 'Crystal' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'wireframe', label: 'Wireframe' },
];

export const SPIKE_BALL_BAND_OPTIONS: { id: SpikeBallBand; label: string }[] = [
  { id: 'all', label: 'Full Mix' },
  { id: 'bass', label: 'Bass' },
  { id: 'mid', label: 'Mids' },
  { id: 'high', label: 'Highs' },
];

export interface SpikeBallUpdateParams {
  enabled: boolean;
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  frequencyData?: Uint8Array;
  reducedMotion: boolean;
  palette: PaletteConfig;
  style?: SpikeBallStyle;
  band?: SpikeBallBand;
  count?: number;
  bands?: AudioBandAssignment[];
  spread?: number;
  scale?: number;
  spikeHeight?: number;
  spikeDensity?: number;
  spinSpeed?: number;
  spinDirection?: number;
  spinMode?: SpikeBallSpinMode;
  distance?: number;
  posX?: number;
  posY?: number;
  primaryColor?: string;
  accentColor?: string;
  beatSync?: boolean;
  beatPulse?: number;
  followTunnel?: boolean;
  fadeFactor?: number;
  sampleTunnelSpine?: (
    distanceAhead: number,
    outPos: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
    outForward: THREE.Vector3,
  ) => boolean;
  cityGuide?: CityPathGuide;
  intensity?: number;
  reactivity?: number;
  renderOrder?: number;
  depthTest?: boolean;
  /** Optional static camera distance override for ClipMiniPreview */
  previewDistance?: number;
}

export interface SpikeBallSystem {
  group: THREE.Group;
  update: (params: SpikeBallUpdateParams) => void;
  dispose: () => void;
}

interface SpikeBallInstance {
  holder: THREE.Group;
  geometry: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  colorAttr: THREE.BufferAttribute;
  vertexCount: number;
  baseDirs: Float32Array;
  vertexSeed: Float32Array;
  vertexBandSlot: Uint8Array;
  solidMaterial: THREE.MeshStandardMaterial;
  wireMaterial: THREE.MeshBasicMaterial;
  cageMaterial: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  mainMesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  cageMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  coreMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  smoothPulse: number;
  lastStyle: SpikeBallStyle;
  smoothedBins: Float32Array;
  prevRawBins: Float32Array;
  rollingBandAvg: number;
  rollingFluxAvg: number;
  detectedBeatEnv: number;
  beatCooldown: number;
  lastBand: AudioBandAssignment;
}

export function createSpikeBallSystem(scene: THREE.Scene): SpikeBallSystem {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const baseRadius = 2.4;
  const coreGeo = new THREE.SphereGeometry(baseRadius * 0.58, 24, 18);
  const instances: (SpikeBallInstance | null)[] = Array.from(
    { length: MAX_NUP_INSTANCES },
    () => null,
  );

  const createInstance = (detail: number): SpikeBallInstance => {
    const holder = new THREE.Group();
    const geometry = new THREE.IcosahedronGeometry(baseRadius, detail);
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const vertexCount = posAttr.count;

    const baseDirs = new Float32Array(vertexCount * 3);
    const vertexSeed = new Float32Array(vertexCount);
    const vertexBandSlot = new Uint8Array(vertexCount);
    const colorArray = new Float32Array(vertexCount * 3);

    for (let i = 0; i < vertexCount; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;
      baseDirs[i * 3] = nx;
      baseDirs[i * 3 + 1] = ny;
      baseDirs[i * 3 + 2] = nz;

      const theta = Math.atan2(nz, nx);
      const phi = Math.acos(Math.max(-1, Math.min(1, ny)));
      const hash =
        Math.abs(Math.sin(nx * 12.9898 + ny * 78.233 + nz * 37.719) * 43758.5453) % 1;
      vertexSeed[i] = hash;
      const binNorm = (phi / Math.PI) * 0.65 + ((theta + Math.PI) / (Math.PI * 2)) * 0.35;
      vertexBandSlot[i] = Math.min(47, Math.max(0, Math.floor(binNorm * 48)));

      colorArray[i * 3] = 1;
      colorArray[i * 3 + 1] = 1;
      colorArray[i * 3 + 2] = 1;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    const colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute;

    const solidMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.72,
      flatShading: false,
      transparent: true,
      opacity: 0.95,
    });

    const wireMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mainMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
      geometry,
      solidMaterial,
    );
    mainMesh.frustumCulled = false;
    holder.add(mainMesh);

    const cageMaterial = new THREE.MeshBasicMaterial({
      color: 0xff007f,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cageMesh = new THREE.Mesh(geometry, cageMaterial);
    cageMesh.scale.setScalar(1.015);
    cageMesh.frustumCulled = false;
    holder.add(cageMesh);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.frustumCulled = false;
    holder.add(coreMesh);

    holder.visible = false;
    group.add(holder);

    return {
      holder,
      geometry,
      posAttr,
      colorAttr,
      vertexCount,
      baseDirs,
      vertexSeed,
      vertexBandSlot,
      solidMaterial,
      wireMaterial,
      cageMaterial,
      coreMat,
      mainMesh,
      cageMesh,
      coreMesh,
      smoothPulse: 0,
      lastStyle: 'solid',
      smoothedBins: new Float32Array(48),
      prevRawBins: new Float32Array(48),
      rollingBandAvg: 0.08,
      rollingFluxAvg: 0.02,
      detectedBeatEnv: 0,
      beatCooldown: 0,
      lastBand: 'all',
    };
  };

  // Pre-allocate primary instance at full detail; extra N-up instances are lazily allocated at detail 3
  instances[0] = createInstance(4);

  const resetInstanceState = (inst: SpikeBallInstance) => {
    inst.detectedBeatEnv = 0;
    inst.beatCooldown = 0;
    inst.prevRawBins.fill(0);
  };

  const update = (params: SpikeBallUpdateParams) => {
    const {
      enabled,
      camera,
      delta,
      elapsed,
      metrics,
      frequencyData,
      reducedMotion,
      palette,
      style = 'solid',
      band = 'all',
      count: rawCount = 1,
      bands,
      spread = 1.0,
      scale = 1.0,
      spikeHeight = 1.0,
      spikeDensity = 1.0,
      spinSpeed = 1.0,
      spinDirection = 0,
      spinMode = 'same',
      distance = 1.0,
      posX = 0,
      posY = 0,
      primaryColor,
      accentColor,
      beatSync = false,
      beatPulse = 0,
      followTunnel = false,
      fadeFactor = 1.0,
      sampleTunnelSpine,
      cityGuide,
      intensity = 1.0,
      reactivity = 1.0,
      renderOrder = 66,
      depthTest = true,
      previewDistance,
    } = params;

    if (!enabled || intensity <= 0.01 || scale <= 0.001) {
      group.visible = false;
      for (let idx = 0; idx < MAX_NUP_INSTANCES; idx++) {
        const inst = instances[idx];
        if (inst) {
          inst.holder.visible = false;
          resetInstanceState(inst);
        }
      }
      return;
    }

    group.visible = true;

    const count = Math.max(1, Math.min(MAX_NUP_INSTANCES, Math.round(rawCount || 1)));
    const activeBands = resolveInstanceBands(count, bands, band);

    if (primaryColor) {
      _primaryColor.set(primaryColor);
    } else {
      _primaryColor.setHex(palette.tunnelHex);
    }
    if (accentColor) {
      _accentColor.set(accentColor);
    } else {
      _accentColor.setHex(palette.accentHex);
    }

    // Position anchor group in front of the active camera or along the tunnel spine
    if (previewDistance !== undefined) {
      _camRight.set(1, 0, 0);
      _camUp.set(0, 1, 0);
      _camFwd.set(0, 0, -1);
      group.position.set(
        posX * previewDistance * 0.65,
        posY * previewDistance * 0.38,
        -previewDistance,
      );
    } else {
      const baseDist = 14 * distance;
      const clampedFade = Math.max(0, Math.min(1, fadeFactor));
      const travelDist = followTunnel
        ? baseDist + (1 - clampedFade) * 140
        : baseDist;

      if (
        followTunnel &&
        sampleTunnelSpine &&
        sampleTunnelSpine(travelDist, _spinePos, _camRight, _camUp, _camFwd)
      ) {
        group.position
          .copy(_spinePos)
          .addScaledVector(_camRight, posX * baseDist * 0.72)
          .addScaledVector(_camUp, posY * baseDist * 0.44);
      } else if (
        cityGuide?.active &&
        cityGuide.sampleAhead(
          travelDist,
          posX * cityGuide.avenueHalfWidth * 0.55,
          posY * 6.5,
          _spinePos,
          _camFwd,
          _camRight,
          _camUp,
        )
      ) {
        group.position.copy(_spinePos);
      } else {
        camera.getWorldDirection(_camFwd);
        _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
        _camUp.crossVectors(_camRight, _camFwd).normalize();
        group.position
          .copy(camera.position)
          .addScaledVector(_camFwd, travelDist)
          .addScaledVector(_camRight, posX * baseDist * 0.72)
          .addScaledVector(_camUp, posY * baseDist * 0.44);
      }
    }

    group.quaternion.identity();
    group.scale.setScalar(scale);

    // Camera-aligned spin axis shared across N-up instances
    const dirRad = THREE.MathUtils.degToRad(spinDirection);
    _spinAxis
      .copy(_camRight)
      .multiplyScalar(Math.sin(dirRad))
      .addScaledVector(_camUp, Math.cos(dirRad))
      .normalize();
    const spinRate = reducedMotion
      ? (spinSpeed === 0 ? 0 : Math.sign(spinSpeed) * 0.15)
      : spinSpeed;

    const freqScale = 2.4 + spikeDensity * 3.8;
    const motionTime = reducedMotion ? 0 : elapsed;
    const maxSpikeAmp = baseRadius * 0.95 * spikeHeight * Math.min(1.6, intensity * 0.5 + 0.5);
    const decayLambda = beatSync ? 22 : 16;
    const hasLiveFreq = Boolean(frequencyData && frequencyData.length > 0);
    const spreadX = (previewDistance !== undefined ? 3.25 : 3.65) * spread;
    const spreadY = (previewDistance !== undefined ? 2.45 : 2.75) * spread;

    for (let idx = 0; idx < MAX_NUP_INSTANCES; idx++) {
      if (idx >= count) {
        const unused = instances[idx];
        if (unused) {
          unused.holder.visible = false;
          resetInstanceState(unused);
        }
        continue;
      }

      let inst = instances[idx];
      if (!inst) {
        inst = createInstance(idx === 0 ? 4 : 3);
        instances[idx] = inst;
      }
      inst.holder.visible = true;

      const slotBand = activeBands[idx];
      if (slotBand !== inst.lastBand) {
        inst.lastBand = slotBand;
        inst.prevRawBins.fill(0);
        inst.rollingBandAvg = 0.08;
        inst.rollingFluxAvg = 0.02;
      }

      const rawBandEnergy = getBandEnergy(metrics, slotBand);
      const driveEnergy = Math.min(1.8, rawBandEnergy * reactivity);
      inst.smoothPulse = THREE.MathUtils.damp(inst.smoothPulse, driveEnergy, 14, delta);

      const binStart =
        slotBand === 'bass' ? 0 : slotBand === 'mid' ? 14 : slotBand === 'high' ? 52 : 1;
      const binSpan =
        slotBand === 'bass' ? 16 : slotBand === 'mid' ? 42 : slotBand === 'high' ? 76 : 96;

      let instBandEnergy = 0;
      let bandFlux = 0;

      for (let b = 0; b < 48; b++) {
        let targetVal = 0;
        if (hasLiveFreq && frequencyData) {
          const fIdx = Math.min(
            frequencyData.length - 1,
            binStart + Math.floor((b / 48) * binSpan),
          );
          targetVal = (frequencyData[fIdx] || 0) / 255;
          const weight = slotBand === 'all' && b < 10 ? 1.8 : 1.0;
          instBandEnergy += targetVal * weight;
          const posDiff = targetVal - inst.prevRawBins[b];
          if (posDiff > 0) {
            bandFlux += posDiff * weight;
          }
          inst.prevRawBins[b] = targetVal;
        } else {
          const synthWave =
            0.5 +
            0.5 *
              Math.sin(
                elapsed * (3.2 + (b % 5) * 0.6) + b * 0.55 + idx * 1.15,
              );
          targetVal = Math.min(1, driveEnergy * (0.55 + 0.45 * synthWave));
        }
        inst.smoothedBins[b] = THREE.MathUtils.damp(
          inst.smoothedBins[b],
          targetVal,
          decayLambda,
          delta,
        );
      }

      let beatEnv = 0;
      if (beatSync) {
        const reactGain = Math.min(1.55, 0.55 + reactivity * 0.45);
        if (hasLiveFreq) {
          const normWeight = slotBand === 'all' ? 48 + 10 * 0.8 : 48;
          instBandEnergy /= normWeight;
          bandFlux /= normWeight;

          if (delta > 0) {
            inst.beatCooldown = Math.max(0, inst.beatCooldown - delta);
            inst.detectedBeatEnv *= Math.exp(-delta * 7.5);

            const fluxThreshold = Math.max(1.3, 2.05 - reactivity * 0.35);
            const energyThreshold = Math.max(1.18, 1.48 - reactivity * 0.14);
            const fluxTriggered = bandFlux > Math.max(0.016, inst.rollingFluxAvg * fluxThreshold);
            const peakTriggered =
              bandFlux > 0.008 &&
              instBandEnergy > Math.max(0.14, inst.rollingBandAvg * energyThreshold);

            if (
              inst.beatCooldown <= 0 &&
              instBandEnergy > 0.045 &&
              (fluxTriggered || peakTriggered)
            ) {
              const fluxRatio = bandFlux / Math.max(0.012, inst.rollingFluxAvg);
              const hitStrength = Math.min(
                1.35,
                0.72 + Math.min(1.8, fluxRatio * 0.25) + instBandEnergy * 0.45,
              );
              inst.detectedBeatEnv = Math.max(inst.detectedBeatEnv, hitStrength);
              inst.beatCooldown = 0.17;
            }

            inst.rollingBandAvg = THREE.MathUtils.damp(
              inst.rollingBandAvg,
              instBandEnergy,
              2.2,
              delta,
            );
            inst.rollingFluxAvg = THREE.MathUtils.damp(inst.rollingFluxAvg, bandFlux, 3.0, delta);
          }

          const audioPresence = THREE.MathUtils.smoothstep(instBandEnergy, 0.035, 0.14);
          const rhythmicPresence = THREE.MathUtils.smoothstep(inst.rollingFluxAvg, 0.004, 0.022);
          const gatedGridPulse =
            Math.max(0, Math.min(1.2, beatPulse)) * audioPresence * rhythmicPresence;
          beatEnv =
            Math.min(
              1.5,
              Math.max(inst.detectedBeatEnv, inst.detectedBeatEnv * 0.78 + gatedGridPulse * 0.42),
            ) * reactGain;
        } else {
          beatEnv = Math.max(0, Math.min(1.5, beatPulse)) * reactGain;
        }
      } else if (delta > 0) {
        inst.detectedBeatEnv *= Math.exp(-delta * 10);
      }

      const activePulse = beatSync
        ? Math.max(inst.smoothPulse * 0.28, beatEnv * 1.15)
        : inst.smoothPulse;
      const baseBreath = 1 + activePulse * 0.14 * spikeHeight;
      const slotPhase = idx * 0.75;

      for (let i = 0; i < inst.vertexCount; i++) {
        const i3 = i * 3;
        const nx = inst.baseDirs[i3];
        const ny = inst.baseDirs[i3 + 1];
        const nz = inst.baseDirs[i3 + 2];

        const binEnergy = inst.smoothedBins[inst.vertexBandSlot[i]] * reactivity;

        const lobeA =
          Math.sin(nx * freqScale + motionTime * 2.1 + slotPhase) *
          Math.cos(ny * freqScale - motionTime * 1.7 - slotPhase * 0.5) *
          Math.sin(nz * freqScale + motionTime * 1.3);
        const lobeB =
          Math.cos((nx - ny) * freqScale * 1.65 - motionTime * 2.8 + slotPhase) *
          Math.sin((ny + nz) * freqScale * 1.65 + motionTime * 2.3);
        const rawRidge = Math.abs(lobeA * 0.65 + lobeB * 0.35);
        const spikeFactor = Math.pow(Math.min(1, rawRidge * 1.45), 2.35);
        const microTip = inst.vertexSeed[i] > 0.72 ? 1.18 : 0.92;

        const audioEnergy = 0.28 * driveEnergy + 0.88 * binEnergy;
        const beatDrivenEnergy = beatEnv * (0.45 + 0.75 * Math.min(1.3, audioEnergy));
        const displacement =
          spikeFactor * microTip * (beatSync ? beatDrivenEnergy : audioEnergy) * maxSpikeAmp;
        const r = baseRadius * baseBreath + displacement;

        inst.posAttr.setXYZ(i, nx * r, ny * r, nz * r);

        const tipMix = Math.min(1, displacement / Math.max(0.25, maxSpikeAmp * 0.65));
        _tmpColor.copy(_primaryColor).lerp(_accentColor, tipMix);
        inst.colorAttr.setXYZ(i, _tmpColor.r, _tmpColor.g, _tmpColor.b);
      }

      inst.posAttr.needsUpdate = true;
      inst.colorAttr.needsUpdate = true;
      inst.geometry.computeVertexNormals();

      if (style !== inst.lastStyle) {
        inst.lastStyle = style;
        if (style === 'wireframe') {
          inst.mainMesh.material = inst.wireMaterial;
        } else {
          inst.mainMesh.material = inst.solidMaterial;
          inst.solidMaterial.flatShading = style === 'crystal';
          inst.solidMaterial.needsUpdate = true;
        }
      }

      if (style === 'wireframe') {
        inst.wireMaterial.opacity = Math.min(1, (0.65 + activePulse * 0.3) * intensity);
        inst.cageMesh.visible = false;
      } else {
        const isChrome = style === 'chrome';
        const isCrystal = style === 'crystal';
        inst.solidMaterial.roughness = isChrome ? 0.12 : isCrystal ? 0.18 : 0.32;
        inst.solidMaterial.metalness = isChrome ? 0.95 : isCrystal ? 0.6 : 0.7;
        inst.solidMaterial.emissive
          .copy(_primaryColor)
          .lerp(_accentColor, Math.min(1, activePulse * 0.5));
        inst.solidMaterial.emissiveIntensity =
          (isChrome ? 0.22 : isCrystal ? 0.5 : 0.65) + activePulse * 0.55 * intensity;
        inst.solidMaterial.opacity = Math.min(1, (isCrystal ? 0.92 : 0.98) * intensity);

        inst.cageMesh.visible = !isChrome;
        inst.cageMaterial.color.copy(_accentColor);
        inst.cageMaterial.opacity = Math.min(0.65, (0.16 + activePulse * 0.25) * intensity);
      }

      inst.coreMat.color.copy(_primaryColor).lerp(_accentColor, 0.35);
      inst.coreMat.opacity = Math.min(0.95, (0.35 + activePulse * 0.55) * intensity);
      inst.coreMesh.scale.setScalar(0.85 + activePulse * 0.28);

      // Position instance in camera-aligned N-up formation
      const slot = computeNupSlotOffset(idx, count, spreadX, spreadY);
      inst.holder.position
        .set(0, 0, 0)
        .addScaledVector(_camRight, slot.x)
        .addScaledVector(_camUp, slot.y);
      inst.holder.scale.setScalar(slot.scaleFactor);

      const angularStep = delta * 0.85 * spinRate * (1 + activePulse * 0.4);
      if (angularStep !== 0) {
        if (spinMode === 'varied' && count > 1) {
          const preset = VARIED_SPIN_PRESETS[idx % VARIED_SPIN_PRESETS.length];
          const instDirRad = dirRad + THREE.MathUtils.degToRad(preset.angleOffsetDeg);
          _instSpinAxis
            .copy(_camRight)
            .multiplyScalar(Math.sin(instDirRad))
            .addScaledVector(_camUp, Math.cos(instDirRad))
            .addScaledVector(_camFwd, preset.fwdTilt)
            .normalize();
          _spinDeltaQuat.setFromAxisAngle(_instSpinAxis, angularStep * preset.sign);
        } else {
          _spinDeltaQuat.setFromAxisAngle(_spinAxis, angularStep);
        }
        inst.holder.quaternion.premultiply(_spinDeltaQuat).normalize();
      }

      inst.mainMesh.renderOrder = renderOrder + idx * 0.01;
      inst.cageMesh.renderOrder = renderOrder + 0.1 + idx * 0.01;
      inst.coreMesh.renderOrder = renderOrder - 0.1 + idx * 0.01;
      inst.solidMaterial.depthTest = depthTest;
      inst.wireMaterial.depthTest = depthTest;
      inst.cageMaterial.depthTest = depthTest;
      inst.coreMat.depthTest = depthTest;
    }
  };

  const dispose = () => {
    scene.remove(group);
    coreGeo.dispose();
    for (const inst of instances) {
      if (!inst) continue;
      inst.geometry.dispose();
      inst.solidMaterial.dispose();
      inst.wireMaterial.dispose();
      inst.cageMaterial.dispose();
      inst.coreMat.dispose();
    }
  };

  return { group, update, dispose };
}

