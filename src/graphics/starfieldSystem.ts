import * as THREE from 'three';
import {
  resolveMotionAngles,
  type AudioMetrics,
  type PaletteConfig,
  type StarColorMode,
  type StarRenderStyle,
} from '../types/visualizer';
import { createStarSpriteTexture } from './proceduralTextures';

const STAR_COUNT = 4600;
const STAR_BOX_HALF = 380;
const STAR_BOX_SIZE = STAR_BOX_HALF * 2;

const _upAxis = new THREE.Vector3(0, 1, 0);
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _lookAtPos = new THREE.Vector3();
const _worldUp = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

export interface StarfieldUpdateParams {
  enabled: boolean;
  starfieldWeight?: number;
  isStarfieldMode?: boolean;
  isStarfieldCruise?: boolean;
  useSprites: boolean;
  stateProgress: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  delta?: number;
  intensity?: number;
  reactivity?: number;
  palette?: PaletteConfig;
  colorMode?: StarColorMode;
  customColor?: string;
  starSize?: number;
  starDensity?: number;
  starSpeed?: number;
  starReverse?: boolean;
  starDirectionYaw?: number;
  starDirectionPitch?: number;
  renderStyle?: StarRenderStyle;
}

export interface StarfieldSystem {
  starField: THREE.Points;
  initCruiseFromCamera: (camera: THREE.Camera) => void;
  getBasis: () => {
    forward: THREE.Vector3;
    right: THREE.Vector3;
    up: THREE.Vector3;
  };
  updateCruiseCamera: (
    camera: THREE.PerspectiveCamera,
    delta: number,
    activeDelta: number,
    metrics: AudioMetrics,
    isPlaying: boolean,
    reducedMotion: boolean,
    starfieldWeight: number,
    starSpeed?: number,
    starReverse?: boolean,
    starDirectionYaw?: number,
    starDirectionPitch?: number,
  ) => number;
  updateVisuals: (camera: THREE.Camera, params: StarfieldUpdateParams) => void;
  setLayerOrder: (renderOrder: number, depthTest: boolean) => void;
  dispose: () => void;
}

/**
 * Creates the modular 3D spectral starfield system and infinite starfield cruise controller.
 */
export function createStarfieldSystem(
  scene: THREE.Scene,
  initialUseSprites: boolean,
): StarfieldSystem {
  const starSpriteTex = createStarSpriteTexture();
  const starGeo = new THREE.BufferGeometry();
  const starPositions = new Float32Array(STAR_COUNT * 3);
  const starColors = new Float32Array(STAR_COUNT * 3);
  const spectralColors = new Float32Array(STAR_COUNT * 3);
  const starSlotRolls = new Float32Array(STAR_COUNT);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < STAR_COUNT; i++) {
    starPositions[i * 3] = (Math.random() - 0.5) * STAR_BOX_SIZE;
    starPositions[i * 3 + 1] = (Math.random() - 0.5) * STAR_BOX_SIZE;
    starPositions[i * 3 + 2] = (Math.random() - 0.5) * STAR_BOX_SIZE;

    // Astronomical spectral distribution: blue-white O/B, white A/F, warm gold G/K, plus cosmic violet/cyan
    const roll = Math.random();
    starSlotRolls[i] = roll;
    if (roll < 0.35) {
      tmpColor.setHSL(0.58 + Math.random() * 0.08, 0.72, 0.82);
    } else if (roll < 0.62) {
      tmpColor.setHSL(0.11 + Math.random() * 0.06, 0.78, 0.8);
    } else if (roll < 0.82) {
      tmpColor.setHSL(0.65 + Math.random() * 0.16, 0.85, 0.74);
    } else {
      tmpColor.setHSL(0.0, 0.0, 0.94);
    }
    starColors[i * 3] = tmpColor.r;
    starColors[i * 3 + 1] = tmpColor.g;
    starColors[i * 3 + 2] = tmpColor.b;
    spectralColors[i * 3] = tmpColor.r;
    spectralColors[i * 3 + 1] = tmpColor.g;
    spectralColors[i * 3 + 2] = tmpColor.b;
  }

  const starPosAttr = new THREE.BufferAttribute(starPositions, 3);
  const starColorAttr = new THREE.BufferAttribute(starColors, 3);
  starGeo.setAttribute('position', starPosAttr);
  starGeo.setAttribute('color', starColorAttr);

  let spriteEnabled = initialUseSprites;
  let lastColorSig = 'spectral';
  const palColorA = new THREE.Color();
  const palColorB = new THREE.Color();
  const palColorC = new THREE.Color();

  const starMat = new THREE.PointsMaterial({
    size: spriteEnabled ? 4.8 : 2.1,
    map: spriteEnabled ? starSpriteTex : null,
    alphaTest: spriteEnabled ? 0.01 : 0,
    depthWrite: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
  });

  const starField = new THREE.Points(starGeo, starMat);
  starField.frustumCulled = false;
  scene.add(starField);

  let starfieldTime = 0;
  let hasPrevCamPos = false;
  const prevCamPos = new THREE.Vector3();
  const starfieldForward = new THREE.Vector3(0, 0, -1);
  const starfieldRight = new THREE.Vector3(1, 0, 0);
  const starfieldUp = new THREE.Vector3(0, 1, 0);

  const wrapStarsAroundCamera = (camera: THREE.Camera) => {
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    let anyDirty = false;

    for (let i = 0; i < STAR_COUNT; i++) {
      const ix = i * 3;
      let x = starPositions[ix];
      let y = starPositions[ix + 1];
      let z = starPositions[ix + 2];
      let starMoved = false;

      const dx = x - cx;
      if (dx > STAR_BOX_HALF) {
        x -= STAR_BOX_SIZE;
        starMoved = true;
      } else if (dx < -STAR_BOX_HALF) {
        x += STAR_BOX_SIZE;
        starMoved = true;
      }

      const dy = y - cy;
      if (dy > STAR_BOX_HALF) {
        y -= STAR_BOX_SIZE;
        starMoved = true;
      } else if (dy < -STAR_BOX_HALF) {
        y += STAR_BOX_SIZE;
        starMoved = true;
      }

      const dz = z - cz;
      if (dz > STAR_BOX_HALF) {
        z -= STAR_BOX_SIZE;
        starMoved = true;
      } else if (dz < -STAR_BOX_HALF) {
        z += STAR_BOX_SIZE;
        starMoved = true;
      }

      if (starMoved) {
        starPositions[ix] = x;
        starPositions[ix + 1] = y;
        starPositions[ix + 2] = z;
        anyDirty = true;
      }
    }

    if (anyDirty) {
      starPosAttr.needsUpdate = true;
    }
  };

  return {
    starField,

    initCruiseFromCamera(camera) {
      camera.getWorldDirection(starfieldForward).normalize();
      _tmpVecC.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      if (Math.abs(starfieldForward.dot(_tmpVecC)) > 0.96) {
        _tmpVecC.copy(_upAxis);
        if (Math.abs(starfieldForward.dot(_tmpVecC)) > 0.92) {
          _tmpVecC.set(1, 0, 0);
        }
      }
      starfieldRight.crossVectors(starfieldForward, _tmpVecC).normalize();
      starfieldUp.crossVectors(starfieldRight, starfieldForward).normalize();
      starfieldTime = 0;
    },

    getBasis() {
      return {
        forward: starfieldForward,
        right: starfieldRight,
        up: starfieldUp,
      };
    },

    updateCruiseCamera(
      camera,
      delta,
      activeDelta,
      metrics,
      isPlaying,
      reducedMotion,
      starfieldWeight,
      starSpeed = 1.0,
      starReverse = false,
      starDirectionYaw,
      starDirectionPitch,
    ) {
      starfieldTime += activeDelta;

      // Gently re-level initial bank toward world up if coming straight out of a banked turn
      if (Math.abs(starfieldForward.dot(_upAxis)) < 0.9) {
        _tmpVecC
          .copy(_upAxis)
          .addScaledVector(starfieldForward, -_upAxis.dot(starfieldForward))
          .normalize();
        starfieldUp.lerp(_tmpVecC, 1 - Math.exp(-delta * 0.65)).normalize();
        starfieldRight.crossVectors(starfieldForward, starfieldUp).normalize();
        starfieldUp.crossVectors(starfieldRight, starfieldForward).normalize();
      }

      const cruiseSpeedMultiplier =
        (isPlaying ? 1.35 + metrics.bassEnergy * 2.1 + metrics.midEnergy * 0.85 : 0.38) *
        (reducedMotion ? 0.25 : 1.0) *
        starSpeed;
      const speedMultiplier = THREE.MathUtils.lerp(
        Math.max(0.75 * starSpeed, cruiseSpeedMultiplier * 0.65),
        cruiseSpeedMultiplier,
        starfieldWeight,
      );

      const entryRamp = Math.min(1, starfieldTime / 1.5);
      const smoothRamp = entryRamp * entryRamp * (3 - 2 * entryRamp);

      const { yaw, pitch, isCustom } = resolveMotionAngles(
        starDirectionYaw,
        starDirectionPitch,
        starReverse,
      );
      const isPureInOut =
        !isCustom || (Math.abs(Math.abs(yaw) - 180) < 0.01 && Math.abs(pitch) < 0.01);

      if (isPureInOut) {
        const isOut = isCustom && Math.abs(yaw) > 90;
        const forwardSpeed = 72 * speedMultiplier * (isOut ? -1 : 1);
        const steerX = reducedMotion
          ? 0
          : (Math.sin(starfieldTime * 0.23) * 0.22 + Math.cos(starfieldTime * 0.11) * 0.1) *
            smoothRamp;
        const steerY = reducedMotion
          ? 0
          : Math.cos(starfieldTime * 0.19) * 0.14 * smoothRamp;

        _tmpVecA
          .copy(starfieldForward)
          .addScaledVector(starfieldRight, steerX)
          .addScaledVector(starfieldUp, steerY)
          .normalize();

        camera.position.addScaledVector(_tmpVecA, forwardSpeed * delta);
        _lookAtPos.copy(camera.position).addScaledVector(_tmpVecA, 40);
      } else {
        const yawRad = THREE.MathUtils.degToRad(yaw);
        const pitchRad = THREE.MathUtils.degToRad(pitch);
        const cosP = Math.cos(pitchRad);
        const vx = Math.sin(yawRad) * cosP;
        const vy = Math.sin(pitchRad);
        const vz = Math.cos(yawRad) * cosP;

        // World-space star flow vector relative to camera: camera moves opposite to star flow
        _tmpVecB
          .set(0, 0, 0)
          .addScaledVector(starfieldRight, vx)
          .addScaledVector(starfieldUp, vy)
          .addScaledVector(starfieldForward, -vz)
          .normalize();

        camera.position.addScaledVector(_tmpVecB, -72 * speedMultiplier * delta);
        _lookAtPos.copy(camera.position).addScaledVector(starfieldForward, 40);
      }

      const bankAngle = reducedMotion ? 0 : Math.sin(starfieldTime * 0.27) * 0.24 * smoothRamp;
      _worldUp
        .copy(starfieldUp)
        .multiplyScalar(Math.cos(bankAngle))
        .addScaledVector(starfieldRight, Math.sin(bankAngle))
        .normalize();
      _basisMat.lookAt(camera.position, _lookAtPos, _worldUp);
      _targetQuat.setFromRotationMatrix(_basisMat);
      camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-delta * 2.8));

      return speedMultiplier;
    },

    updateVisuals(camera, params) {
      starField.visible = params.enabled;
      if (!params.enabled) return;

      const desiredSprites =
        params.renderStyle === 'sprites'
          ? true
          : params.renderStyle === 'dots'
            ? false
            : params.useSprites;

      if (desiredSprites !== spriteEnabled) {
        spriteEnabled = desiredSprites;
        starMat.map = spriteEnabled ? starSpriteTex : null;
        starMat.alphaTest = spriteEnabled ? 0.01 : 0;
        starMat.needsUpdate = true;
      }

      const colorMode = params.colorMode ?? 'spectral';
      const colorSig =
        colorMode === 'spectral'
          ? 'spectral'
          : colorMode === 'custom'
            ? `custom|${params.customColor ?? '#ffffff'}`
            : `palette|${params.palette?.id ?? 'default'}`;

      if (colorSig !== lastColorSig) {
        lastColorSig = colorSig;
        if (colorMode === 'spectral') {
          starColors.set(spectralColors);
        } else if (colorMode === 'custom') {
          palColorA.set(params.customColor ?? '#ffffff');
          for (let i = 0; i < STAR_COUNT; i++) {
            const shade = 0.68 + starSlotRolls[i] * 0.32;
            starColors[i * 3] = Math.min(1, palColorA.r * shade + (1 - shade) * 0.15);
            starColors[i * 3 + 1] = Math.min(1, palColorA.g * shade + (1 - shade) * 0.15);
            starColors[i * 3 + 2] = Math.min(1, palColorA.b * shade + (1 - shade) * 0.15);
          }
        } else {
          palColorA.setHex(params.palette?.tunnelHex ?? 0x00f0ff);
          palColorB.setHex(params.palette?.accentHex ?? 0xff007f);
          palColorC.setHex(params.palette?.starHex ?? 0xffffff);
          for (let i = 0; i < STAR_COUNT; i++) {
            const r = starSlotRolls[i];
            const src = r < 0.36 ? palColorA : r < 0.7 ? palColorB : palColorC;
            starColors[i * 3] = src.r;
            starColors[i * 3 + 1] = src.g;
            starColors[i * 3 + 2] = src.b;
          }
        }
        starColorAttr.needsUpdate = true;
      }

      const density = THREE.MathUtils.clamp(params.starDensity ?? 1.0, 0.1, 1.0);
      starGeo.setDrawRange(0, Math.max(1, Math.round(STAR_COUNT * density)));

      const { yaw, pitch, isCustom } = resolveMotionAngles(
        params.starDirectionYaw,
        params.starDirectionPitch,
        params.starReverse,
      );
      const hasExplicitAngles =
        params.starDirectionYaw !== undefined || params.starDirectionPitch !== undefined;

      if (isCustom && !params.isStarfieldCruise) {
        let shiftX = 0;
        let shiftY = 0;
        let shiftZ = 0;

        if (!hasExplicitAngles && params.starReverse && hasPrevCamPos) {
          _tmpVecA.copy(camera.position).sub(prevCamPos);
          const camMoveSq = _tmpVecA.lengthSq();
          if (camMoveSq > 1e-6 && camMoveSq < 2500) {
            shiftX = _tmpVecA.x * 2;
            shiftY = _tmpVecA.y * 2;
            shiftZ = _tmpVecA.z * 2;
          } else if (camMoveSq <= 1e-6 && params.delta && !params.reducedMotion) {
            camera.getWorldDirection(_tmpVecC);
            const drift = 42 * (params.starSpeed ?? 1.0) * params.delta;
            shiftX = _tmpVecC.x * drift;
            shiftY = _tmpVecC.y * drift;
            shiftZ = _tmpVecC.z * drift;
          }
        } else if (params.delta) {
          _tmpVecA.set(0, 0, 0);
          if (hasPrevCamPos) {
            _tmpVecA.copy(camera.position).sub(prevCamPos);
            if (_tmpVecA.lengthSq() >= 2500) {
              _tmpVecA.set(0, 0, 0);
            }
          }
          camera.getWorldDirection(_camFwd);
          _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
          _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

          const yawRad = THREE.MathUtils.degToRad(yaw);
          const pitchRad = THREE.MathUtils.degToRad(pitch);
          const cosP = Math.cos(pitchRad);
          const vx = Math.sin(yawRad) * cosP;
          const vy = Math.sin(pitchRad);
          const vz = Math.cos(yawRad) * cosP;

          const reactivity = params.reactivity ?? 1.0;
          const drift =
            (params.reducedMotion
              ? 12
              : 54 + params.metrics.bassEnergy * 44 * reactivity) *
            (params.starSpeed ?? 1.0) *
            params.delta;

          _tmpVecB
            .set(0, 0, 0)
            .addScaledVector(_camRight, vx)
            .addScaledVector(_camUp, vy)
            .addScaledVector(_camFwd, -vz);

          shiftX = _tmpVecA.x + _tmpVecB.x * drift;
          shiftY = _tmpVecA.y + _tmpVecB.y * drift;
          shiftZ = _tmpVecA.z + _tmpVecB.z * drift;
        }

        if (shiftX !== 0 || shiftY !== 0 || shiftZ !== 0) {
          for (let i = 0; i < STAR_COUNT; i++) {
            const ix = i * 3;
            starPositions[ix] += shiftX;
            starPositions[ix + 1] += shiftY;
            starPositions[ix + 2] += shiftZ;
          }
          starPosAttr.needsUpdate = true;
        }
      }
      prevCamPos.copy(camera.position);
      hasPrevCamPos = true;

      wrapStarsAroundCamera(camera);

      const weight = params.starfieldWeight ?? (params.isStarfieldMode ? 1.0 : 0.0);
      const intensity = params.intensity ?? 1.0;
      const reactivity = params.reactivity ?? 1.0;
      const sizeMult = params.starSize ?? 1.0;

      const baseOpacity =
        0.45 + (1.0 - params.stateProgress) * 0.45 + params.metrics.highEnergy * 0.25 * reactivity;
      const cruiseOpacity = Math.min(
        1.0,
        0.78 + (params.metrics.highEnergy * 0.25 + params.metrics.bassEnergy * 0.14) * reactivity,
      );
      starMat.opacity = Math.min(
        1.0,
        THREE.MathUtils.lerp(baseOpacity, cruiseOpacity, weight) * intensity,
      );

      const baseSize = (spriteEnabled ? 4.8 : 2.1) * (0.75 + 0.25 * intensity) * sizeMult;
      const cruiseSize =
        ((spriteEnabled ? 5.6 : 2.5) * (0.75 + 0.25 * intensity) +
          (params.reducedMotion ? 0 : params.metrics.bassEnergy * 1.4 * reactivity)) *
        sizeMult;
      starMat.size = THREE.MathUtils.lerp(baseSize, cruiseSize, weight);
    },

    setLayerOrder(renderOrder, depthTest) {
      starField.renderOrder = renderOrder;
      starMat.depthTest = depthTest;
    },

    dispose() {
      scene.remove(starField);
      starSpriteTex.dispose();
      starGeo.dispose();
      starMat.dispose();
    },
  };
}
