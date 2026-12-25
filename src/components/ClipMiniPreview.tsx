import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  applyBeatSyncMetrics,
  createBeatSyncTracker,
  isClipBeatSynced,
} from '../audio/beatSyncMetrics';
import { ensureGoogleFontLoaded } from '../graphics/amigaScrollerSystem';
import { createCityFlythroughSystem } from '../graphics/cityFlythroughSystem';
import { createDoomMazeSystem } from '../graphics/doomMazeSystem';
import {
  createClipPostFxComposer,
  type ClipPostFxComposer,
} from '../graphics/clipPostFxComposer';
import { createCloudFlythroughSystem } from '../graphics/cloudFlythroughSystem';
import { createPlane3dSystem } from '../graphics/plane3dSystem';
import { createRetroEffectsSystem } from '../graphics/retroEffectsSystem';
import { createModernEffectsSystem } from '../graphics/modernEffectsSystem';
import { createMilkdropSystem } from '../graphics/milkdropSystem';
import { createImageWarpSystem } from '../graphics/imageWarpSystem';
import { createNeonArtSystem } from '../graphics/neonArtSystem';
import { createSpikeBallSystem } from '../graphics/spikeBallSystem';
import { createRobotDjSystem } from '../graphics/robotDjSystem';
import { createTunnelTextureSet, type TunnelTextureSet } from '../graphics/proceduralTextures';
import { createTunnelImageTextureCache } from '../graphics/tunnelSystem';
import {
  buildCompositeVectorModel,
  resolveVectorModel,
  type BuiltVectorModelHandle,
} from '../graphics/vectorModelSystem';
import {
  computeNupSlotOffset,
  getBandEnergy,
  hasActiveClipPostFx,
  hasActiveParamKeyframes,
  MAX_NUP_INSTANCES,
  resolveAnimatedClip,
  resolveInstanceBands,
  resolveInstanceNumbers,
  resolveMotionAngles,
  resolveRingMorphShapes,
  resolveScrollerFontMeta,
  resolveScrollerText,
  resolveStreakCustomColors,
  THEME_PALETTES,
  type AudioBandAssignment,
  type AudioMetrics,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type ThemeId,
  type TimelineEffectClip,
  type TunnelPathKeyframe,
  type TunnelPathMode,
  type TunnelRingShape,
  type VectorModelDefinition,
  type VisualEffectsConfig,
} from '../types/visualizer';

interface ClipMiniPreviewProps {
  audioEngine?: AudioEngine;
  audioTrackTitle?: string;
  clip: TimelineEffectClip;
  defaultTheme: ThemeId;
  defaultTunnelEffects: VisualEffectsConfig;
  selectedKeyframe?: TunnelPathKeyframe | null;
  selectedParamKeyframeTime?: number | null;
  customVectorModels?: VectorModelDefinition[];
  customMilkdropPresets?: CustomMilkdropPreset[];
  customFractalImages?: CustomFractalImage[];
  previewWidth?: number;
  previewHeight?: number;
  containerClassName?: string;
  badgeLabel?: string;
}

interface PreviewSegment {
  kind: 'straight' | 'turn';
  startStep: number;
  endStep: number;
  evalLen: number;
  startPos: THREE.Vector3;
  startRight: THREE.Vector3;
  startUp: THREE.Vector3;
  startForward: THREE.Vector3;
  rotAxis: THREE.Vector3;
  totalAngle: number;
  blendIn: number;
  blendOut: number;
  kappaMax: number;
  startKappaR: number;
  startKappaU: number;
  targetKappaR: number;
  targetKappaU: number;
  sampleCount: number;
  samplePos: Float64Array | null;
  sampleForward: Float64Array | null;
  sampleUp: Float64Array | null;
}

const PREVIEW_WIDTH = 240;
const PREVIEW_HEIGHT = 135;
const STEP_Z = 10;
const RADIAL_SEGS = 28;
const TUBE_SEGS = 56;
const TUBE_SPAN = 42;
const SEG_STEP = TUBE_SPAN / TUBE_SEGS;
const RING_COUNT = 18;
const RING_SPACING = TUBE_SPAN / RING_COUNT;

function previewSmootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function evalPreviewLocalKappa(
  seg: PreviewSegment,
  step: number,
): { kR: number; kU: number } {
  const hasStart =
    Math.abs(seg.startKappaR) > 1e-6 || Math.abs(seg.startKappaU) > 1e-6;
  if (seg.kappaMax === 0 && !hasStart) {
    return { kR: 0, kU: 0 };
  }
  const u = Math.max(0, Math.min(seg.evalLen, step - seg.startStep));
  const midStart = seg.blendIn;
  const midEnd = Math.max(midStart, seg.evalLen - seg.blendOut);

  if (seg.blendIn > 0 && u <= midStart) {
    const s = u / seg.blendIn;
    if (hasStart) {
      const alpha = s * (2 - s);
      return {
        kR: seg.startKappaR + (seg.targetKappaR - seg.startKappaR) * alpha,
        kU: seg.startKappaU + (seg.targetKappaU - seg.startKappaU) * alpha,
      };
    }
    const alpha = previewSmootherstep(s);
    return {
      kR: seg.targetKappaR * alpha,
      kU: seg.targetKappaU * alpha,
    };
  }
  if (u <= midEnd) {
    return { kR: seg.targetKappaR, kU: seg.targetKappaU };
  }
  if (seg.blendOut > 0) {
    const w = (u - midEnd) / seg.blendOut;
    const fade = 1 - previewSmootherstep(w);
    return {
      kR: seg.targetKappaR * fade,
      kU: seg.targetKappaU * fade,
    };
  }
  return { kR: seg.targetKappaR, kU: seg.targetKappaU };
}

function buildPreviewSegmentSamples(seg: PreviewSegment): void {
  const hasStart =
    Math.abs(seg.startKappaR) > 1e-6 || Math.abs(seg.startKappaU) > 1e-6;
  if (seg.kappaMax === 0 && !hasStart) {
    seg.sampleCount = 0;
    seg.samplePos = null;
    seg.sampleForward = null;
    seg.sampleUp = null;
    return;
  }

  const N = 16;
  const subPerSample = 2;
  const totalSteps = N * subPerSample;
  const du = seg.evalLen / totalSteps;
  seg.sampleCount = N;

  const posArr = new Float64Array((N + 1) * 3);
  const fwdArr = new Float64Array((N + 1) * 3);
  const upArr = new Float64Array((N + 1) * 3);

  const pos = seg.startPos.clone();
  const R = seg.startRight.clone().normalize();
  const U = seg.startUp.clone().normalize();
  const F = seg.startForward.clone().normalize();
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const fMid = new THREE.Vector3();

  posArr[0] = pos.x;
  posArr[1] = pos.y;
  posArr[2] = pos.z;
  fwdArr[0] = F.x;
  fwdArr[1] = F.y;
  fwdArr[2] = F.z;
  upArr[0] = U.x;
  upArr[1] = U.y;
  upArr[2] = U.z;

  for (let m = 0; m < totalSteps; m++) {
    const uMid = (m + 0.5) * du;
    const { kR, kU } = evalPreviewLocalKappa(seg, seg.startStep + uMid);
    axis.set(0, 0, 0).addScaledVector(R, kR).addScaledVector(U, kU);
    const omegaMag = axis.length();
    const dAngle = omegaMag * du;
    if (dAngle > 1e-9) {
      axis.multiplyScalar(1 / omegaMag);
      q.setFromAxisAngle(axis, dAngle * 0.5);
      fMid.copy(F).applyQuaternion(q);
      pos.addScaledVector(fMid, du * STEP_Z);

      q.setFromAxisAngle(axis, dAngle);
      F.applyQuaternion(q).normalize();
      U.applyQuaternion(q);
      R.crossVectors(F, U).normalize();
      U.crossVectors(R, F).normalize();
    } else {
      pos.addScaledVector(F, du * STEP_Z);
    }

    if ((m + 1) % subPerSample === 0) {
      const k = (m + 1) / subPerSample;
      const pIdx = k * 3;
      posArr[pIdx] = pos.x;
      posArr[pIdx + 1] = pos.y;
      posArr[pIdx + 2] = pos.z;
      fwdArr[pIdx] = F.x;
      fwdArr[pIdx + 1] = F.y;
      fwdArr[pIdx + 2] = F.z;
      upArr[pIdx] = U.x;
      upArr[pIdx + 1] = U.y;
      upArr[pIdx + 2] = U.z;
    }
  }

  seg.samplePos = posArr;
  seg.sampleForward = fwdArr;
  seg.sampleUp = upArr;
}

function evalPreviewSegmentPointAndFrame(
  seg: PreviewSegment,
  step: number,
  outPos: THREE.Vector3,
  outRight: THREE.Vector3,
  outUp: THREE.Vector3,
  outForward: THREE.Vector3,
): void {
  const u = Math.max(0, Math.min(seg.evalLen, step - seg.startStep));
  if (seg.sampleCount === 0 || !seg.samplePos || !seg.sampleForward || !seg.sampleUp) {
    outPos.copy(seg.startPos).addScaledVector(seg.startForward, u * STEP_Z);
    outRight.copy(seg.startRight);
    outUp.copy(seg.startUp);
    outForward.copy(seg.startForward);
    return;
  }

  const N = seg.sampleCount;
  const fIdx = (u / seg.evalLen) * N;
  const k = Math.min(N - 1, Math.max(0, Math.floor(fIdx)));
  const t = Math.max(0, Math.min(1, fIdx - k));
  const duWorld = (seg.evalLen / N) * STEP_Z;

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const i0 = k * 3;
  const i1 = (k + 1) * 3;
  const posArr = seg.samplePos;
  const fwdArr = seg.sampleForward;
  const upArr = seg.sampleUp;

  outPos.set(
    h00 * posArr[i0] + h10 * fwdArr[i0] * duWorld + h01 * posArr[i1] + h11 * fwdArr[i1] * duWorld,
    h00 * posArr[i0 + 1] +
      h10 * fwdArr[i0 + 1] * duWorld +
      h01 * posArr[i1 + 1] +
      h11 * fwdArr[i1 + 1] * duWorld,
    h00 * posArr[i0 + 2] +
      h10 * fwdArr[i0 + 2] * duWorld +
      h01 * posArr[i1 + 2] +
      h11 * fwdArr[i1 + 2] * duWorld,
  );

  const omt = 1 - t;
  outForward
    .set(
      fwdArr[i0] * omt + fwdArr[i1] * t,
      fwdArr[i0 + 1] * omt + fwdArr[i1 + 1] * t,
      fwdArr[i0 + 2] * omt + fwdArr[i1 + 2] * t,
    )
    .normalize();
  outUp
    .set(
      upArr[i0] * omt + upArr[i1] * t,
      upArr[i0 + 1] * omt + upArr[i1 + 1] * t,
      upArr[i0 + 2] * omt + upArr[i1 + 2] * t,
    )
    .normalize();
  outRight.crossVectors(outForward, outUp).normalize();
  outUp.crossVectors(outRight, outForward).normalize();
}

function evaluateKeyframesAt(
  keyframes: TunnelPathKeyframe[],
  localPct: number,
): {
  mode: TunnelPathMode;
  straightLength: number;
  turnLength: number;
  turnDirection: number;
  turnAmount: number;
} {
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (sorted.length === 1 || localPct <= sorted[0].time) {
    return sorted[0];
  }
  if (localPct >= sorted[sorted.length - 1].time) {
    return sorted[sorted.length - 1];
  }
  let k0 = sorted[0];
  let k1 = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (localPct >= sorted[i].time && localPct <= sorted[i + 1].time) {
      k0 = sorted[i];
      k1 = sorted[i + 1];
      break;
    }
  }
  if (k0.mode === 'manual' && k1.mode === 'manual') {
    const span = Math.max(0.0001, k1.time - k0.time);
    const t = Math.max(0, Math.min(1, (localPct - k0.time) / span));
    const u = t * t * (3 - 2 * t);
    const dirDiff = ((k1.turnDirection - k0.turnDirection + 540) % 360) - 180;
    return {
      mode: 'manual',
      straightLength: k0.straightLength + (k1.straightLength - k0.straightLength) * u,
      turnLength: k0.turnLength + (k1.turnLength - k0.turnLength) * u,
      turnDirection: (k0.turnDirection + dirDiff * u + 360) % 360,
      turnAmount: k0.turnAmount + (k1.turnAmount - k0.turnAmount) * u,
    };
  }
  return k0;
}

function computePreviewFadeEnvelope(clip: TimelineEffectClip, pct: number): {
  fadeFactor: number;
  fadeInProgress: number;
  fadeOutProgress: number;
} {
  const span = Math.max(0.001, clip.end - clip.start);
  const rawIn = Math.max(0, clip.fadeIn ?? 0);
  const rawOut = Math.max(0, clip.fadeOut ?? 0);
  const totalFade = rawIn + rawOut;
  const scale = totalFade > span ? span / totalFade : 1;
  const fadeIn = rawIn * scale;
  const fadeOut = rawOut * scale;

  let factor = 1;
  let fadeInProgress = 1;
  let fadeOutProgress = 0;
  if (fadeIn > 0.01) {
    const tIn = Math.max(0, Math.min(1, (pct - clip.start) / fadeIn));
    fadeInProgress = tIn;
    factor *= tIn * tIn * (3 - 2 * tIn);
  }
  if (fadeOut > 0.01) {
    const tOut = Math.max(0, Math.min(1, (clip.end - pct) / fadeOut));
    fadeOutProgress = 1 - tOut;
    factor *= tOut * tOut * (3 - 2 * tOut);
  }
  return { fadeFactor: factor, fadeInProgress, fadeOutProgress };
}

function computePreviewFadeFactor(clip: TimelineEffectClip, pct: number): number {
  return computePreviewFadeEnvelope(clip, pct).fadeFactor;
}

const PREVIEW_TAN_HALF_FOV = Math.tan((68 * Math.PI) / 360);
const PREVIEW_ASPECT = PREVIEW_WIDTH / PREVIEW_HEIGHT;

interface PreviewPositionHud {
  normX: number;
  normY: number;
  label: string;
}

function resolvePreviewPositionHud(c: TimelineEffectClip): PreviewPositionHud | null {
  if (c.effectKey === 'vuMeters') {
    const posX = Math.max(10, Math.min(90, c.vuPosX ?? 50));
    const posY = Math.max(12, Math.min(90, c.vuPosY ?? 78));
    const scale = Math.max(0.5, Math.min(2.0, c.vuScale ?? 1.0));
    return {
      normX: posX / 100,
      normY: posY / 100,
      label: `X ${Math.round(posX)}% · Y ${Math.round(posY)}% · ${scale.toFixed(1)}x`,
    };
  }
  if (c.effectKey === 'waveformAnalyzer') {
    const posX = Math.max(0, Math.min(100, c.waveformPosX ?? 50));
    const posY = Math.max(0, Math.min(100, c.waveformPosY ?? 50));
    const width = Math.max(30, Math.min(98, c.waveformWidth ?? 86));
    return {
      normX: posX / 100,
      normY: posY / 100,
      label: `X ${Math.round(posX)}% · Y ${Math.round(posY)}% · W ${Math.round(width)}%`,
    };
  }
  if (c.effectKey === 'spikeBall') {
    const px = c.spikeBallPosX ?? 0;
    const py = c.spikeBallPosY ?? 0;
    const scale = Math.max(0.3, Math.min(2.5, c.spikeBallScale ?? 1.0));
    const ndcX = (px * 0.65) / (PREVIEW_TAN_HALF_FOV * PREVIEW_ASPECT);
    const ndcY = (py * 0.38) / PREVIEW_TAN_HALF_FOV;
    const xPct = Math.round(px * 100);
    const yPct = Math.round(py * 100);
    return {
      normX: Math.max(0.04, Math.min(0.96, 0.5 + ndcX * 0.5)),
      normY: Math.max(0.06, Math.min(0.94, 0.5 - ndcY * 0.5)),
      label: `X ${xPct > 0 ? '+' : ''}${xPct}% · Y ${yPct > 0 ? '+' : ''}${yPct}% · ${scale.toFixed(1)}x`,
    };
  }
  if (c.effectKey === 'laserBeams') {
    const px = c.laserPosX ?? 0;
    const py = c.laserPosY ?? 0;
    const spread = Math.max(0.25, Math.min(2.5, c.laserSpread ?? 1.0));
    const xPct = Math.round(px * 100);
    const yPct = Math.round(py * 100);
    return {
      normX: Math.max(0.04, Math.min(0.96, 0.5 + px * 1.15 * 0.5)),
      normY: Math.max(0.06, Math.min(0.94, 0.5 - py * 1.25 * 0.5)),
      label: `X ${xPct >= 0 ? '+' : ''}${xPct}% · Y ${yPct >= 0 ? '+' : ''}${yPct}% · ${spread.toFixed(2)}x`,
    };
  }
  return null;
}

export function ClipMiniPreview({
  audioEngine,
  audioTrackTitle,
  clip,
  defaultTheme,
  defaultTunnelEffects,
  selectedKeyframe = null,
  selectedParamKeyframeTime = null,
  customVectorModels = [],
  customMilkdropPresets = [],
  customFractalImages = [],
  previewWidth = PREVIEW_WIDTH,
  previewHeight = PREVIEW_HEIGHT,
  containerClassName,
  badgeLabel,
}: ClipMiniPreviewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const posHudLabelRef = useRef<HTMLDivElement | null>(null);
  const posGuideHRef = useRef<HTMLDivElement | null>(null);
  const posGuideVRef = useRef<HTMLDivElement | null>(null);
  const posDotRef = useRef<HTMLDivElement | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(true);
  const [loopKeyframes, setLoopKeyframes] = useState(true);

  const syncPositionOverlay = (resolvedClip: TimelineEffectClip) => {
    const hud = resolvePreviewPositionHud(resolvedClip);
    if (!hud) return;
    const xPct = `${(hud.normX * 100).toFixed(2)}%`;
    const yPct = `${(hud.normY * 100).toFixed(2)}%`;
    if (posHudLabelRef.current && posHudLabelRef.current.textContent !== hud.label) {
      posHudLabelRef.current.textContent = hud.label;
    }
    if (posGuideHRef.current) {
      posGuideHRef.current.style.top = yPct;
    }
    if (posGuideVRef.current) {
      posGuideVRef.current.style.left = xPct;
    }
    if (posDotRef.current) {
      posDotRef.current.style.left = xPct;
      posDotRef.current.style.top = yPct;
    }
  };

  const audioEngineRef = useRef(audioEngine);
  audioEngineRef.current = audioEngine;
  const audioTrackTitleRef = useRef(audioTrackTitle);
  audioTrackTitleRef.current = audioTrackTitle;
  const clipRef = useRef(clip);
  clipRef.current = clip;
  const defaultThemeRef = useRef(defaultTheme);
  defaultThemeRef.current = defaultTheme;
  const defaultTunnelRef = useRef(defaultTunnelEffects);
  defaultTunnelRef.current = defaultTunnelEffects;
  const selectedKfRef = useRef(selectedKeyframe);
  selectedKfRef.current = selectedKeyframe;
  const selectedParamKfTimeRef = useRef(selectedParamKeyframeTime);
  selectedParamKfTimeRef.current = selectedParamKeyframeTime;
  const customModelsRef = useRef(customVectorModels);
  customModelsRef.current = customVectorModels;
  const customMilkdropPresetsRef = useRef(customMilkdropPresets);
  customMilkdropPresetsRef.current = customMilkdropPresets;
  const customFractalImagesRef = useRef(customFractalImages);
  customFractalImagesRef.current = customFractalImages;
  const isPlayingRef = useRef(isPlayingPreview);
  isPlayingRef.current = isPlayingPreview;
  const loopKfsRef = useRef(loopKeyframes);
  loopKfsRef.current = loopKeyframes;
  const wasAudioPlayingOnMountRef = useRef<boolean>(false);

  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    wasAudioPlayingOnMountRef.current = engine.getIsPlaying();
    return () => {
      if (!wasAudioPlayingOnMountRef.current && engine.getIsPlaying()) {
        engine.pause();
      }
    };
  }, []);

  useEffect(() => {
    const engine = audioEngine;
    if (!engine) return;

    if (isPlayingPreview) {
      if (!engine.getSourceType()) {
        engine.playDemoTrack();
        engine.seekPercent(clip.start);
      } else {
        const curPct = engine.getCurrentProgressPercent();
        if (curPct === null || curPct < clip.start || curPct >= clip.end - 0.1) {
          engine.seekPercent(clip.start);
        }
        if (!engine.getIsPlaying()) {
          engine.play();
        }
      }
    } else if (engine.getIsPlaying()) {
      engine.pause();
    }
  }, [audioEngine, clip.id, clip.start, clip.end, isPlayingPreview]);

  const isWebGlEffect =
    clip.effectKey === 'tunnel' ||
    clip.effectKey === 'tunnelRings' ||
    clip.effectKey === 'warpPortals' ||
    clip.effectKey === 'plane3d' ||
    clip.effectKey === 'cityFlythrough' ||
    clip.effectKey === 'doomMaze' ||
    clip.effectKey === 'cloudFlythrough' ||
    clip.effectKey === 'vectorModels' ||
    clip.effectKey === 'robotDj' ||
    clip.effectKey === 'spikeBall' ||
    clip.effectKey === 'boingBall' ||
    clip.effectKey === 'copperBars' ||
    clip.effectKey === 'vectorBobs' ||
    clip.effectKey === 'plasmaField' ||
    clip.effectKey === 'glenzVectors' ||
    clip.effectKey === 'laserBeams' ||
    clip.effectKey === 'fractalCore' ||
    clip.effectKey === 'particleSwarm' ||
    clip.effectKey === 'teslaArcs' ||
    clip.effectKey === 'milkdrop' ||
    clip.effectKey === 'imageWarp' ||
    clip.effectKey === 'neonArt';

  const hasKeyframes =
    ((clip.effectKey === 'tunnel' || clip.effectKey === 'tunnelRings') &&
      (clip.tunnelPathKeyframes?.length ?? 0) > 0) ||
    hasActiveParamKeyframes(clip);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    if (!isWebGlEffect) {
      const canvas = document.createElement('canvas');
      canvas.width = previewWidth * 2;
      canvas.height = previewHeight * 2;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      host.innerHTML = '';
      host.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      interface Preview2dPostFxPipeline {
        renderer: THREE.WebGLRenderer;
        composer: ClipPostFxComposer;
        scene: THREE.Scene;
        camera: THREE.OrthographicCamera;
        texture: THREE.CanvasTexture;
        geo: THREE.PlaneGeometry;
        mat: THREE.MeshBasicMaterial;
      }
      let gl2d: Preview2dPostFxPipeline | null = null;
      let gl2dFailed = false;

      const ensureGl2d = (): Preview2dPostFxPipeline | null => {
        if (gl2d || gl2dFailed) return gl2d;
        try {
          const glRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
          const glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
          glRenderer.outputColorSpace = THREE.SRGBColorSpace;
          glRenderer.setPixelRatio(glDpr);
          glRenderer.setSize(previewWidth, previewHeight, false);
          glRenderer.domElement.style.width = '100%';
          glRenderer.domElement.style.height = '100%';
          glRenderer.domElement.style.display = 'none';
          host.appendChild(glRenderer.domElement);

          const composer = createClipPostFxComposer(glRenderer, false);
          composer.resize(previewWidth, previewHeight, glDpr);

          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;

          const overlayScene = new THREE.Scene();
          const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
          const geo = new THREE.PlaneGeometry(2, 2);
          const mat = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.frustumCulled = false;
          overlayScene.add(mesh);

          gl2d = {
            renderer: glRenderer,
            composer,
            scene: overlayScene,
            camera: overlayCamera,
            texture,
            geo,
            mat,
          };
          return gl2d;
        } catch {
          gl2dFailed = true;
          return null;
        }
      };

      let raf = 0;
      let lastTs = performance.now();
      let elapsed = 0;
      const previewBeatTracker2d = createBeatSyncTracker();
      const stars = Array.from({ length: 65 }, (_, i) => ({
        x: ((i * 73) % 100) / 100 - 0.5,
        y: ((i * 137) % 100) / 100 - 0.5,
        z: ((i * 41) % 100) / 100 + 0.05,
      }));

      const draw2d = (now: number) => {
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        if (isPlayingRef.current) {
          elapsed += dt;
        }

        const rawClip = clipRef.current;
        const engine = audioEngineRef.current;
        let metrics: AudioMetrics = {
          bassEnergy: 0.35 + 0.35 * Math.max(0, Math.sin(elapsed * 4.2)),
          midEnergy: 0.35 + 0.25 * Math.abs(Math.cos(elapsed * 3.1)),
          highEnergy: 0.3 + 0.3 * Math.abs(Math.sin(elapsed * 5.7)),
          overallEnergy: 0.35 + 0.3 * Math.abs(Math.sin(elapsed * 3.5)),
          rollingBassAvg: 0.35,
        };
        let freqData: Uint8Array | null = null;
        let timeData: Uint8Array | null = null;
        let hasLiveAudio = false;
        let localPct = (elapsed * 16) % 100;
        let fadeFactor = 1;

        if (engine) {
          if (isPlayingRef.current) {
            metrics = engine.analyzeFrame();
            let pct = engine.getCurrentProgressPercent();
            if (pct !== null) {
              if (pct >= rawClip.end - 0.05 || pct < rawClip.start - 0.25) {
                engine.seekPercent(rawClip.start);
                pct = rawClip.start;
              }
              const span = Math.max(0.001, rawClip.end - rawClip.start);
              localPct = Math.max(0, Math.min(100, ((pct - rawClip.start) / span) * 100));
              fadeFactor = computePreviewFadeFactor(rawClip, pct);
            }
            if (progressBarRef.current) {
              progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
            }
          } else {
            metrics = engine.getMetrics();
            const pct = engine.getCurrentProgressPercent() ?? rawClip.start;
            const span = Math.max(0.001, rawClip.end - rawClip.start);
            localPct = Math.max(0, Math.min(100, ((pct - rawClip.start) / span) * 100));
            if (progressBarRef.current) {
              progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
            }
            fadeFactor = computePreviewFadeFactor(rawClip, pct);
          }
          hasLiveAudio = engine.getIsPlaying();
          if (!hasLiveAudio && isPlayingRef.current) {
            localPct = (elapsed * 16) % 100;
            if (progressBarRef.current) {
              progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
            }
          }
          freqData = engine.getFrequencyData();
          timeData = engine.getTimeDomainData();
        } else if (progressBarRef.current) {
          progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
        }

        const lockedParamPct = selectedParamKfTimeRef.current;
        const lockedTunnelPct = selectedKfRef.current?.time;
        const effectiveLocalPct =
          !loopKfsRef.current && (lockedParamPct !== null || lockedTunnelPct !== undefined)
            ? (lockedParamPct ?? lockedTunnelPct ?? localPct)
            : localPct;
        if (!loopKfsRef.current && progressBarRef.current) {
          progressBarRef.current.style.width = `${effectiveLocalPct.toFixed(2)}%`;
        }

        const c = resolveAnimatedClip(rawClip, effectiveLocalPct / 100);
        syncPositionOverlay(c);

        const previewBeatPulse2d =
          hasLiveAudio && engine
            ? engine.getBeatPulse()
            : isPlayingRef.current
              ? Math.pow(Math.max(0, 1 - ((elapsed * 2.1) % 1)), 2.2)
              : 0;
        const beatSyncState2d = previewBeatTracker2d.update(
          metrics,
          previewBeatPulse2d,
          dt,
          hasLiveAudio || isPlayingRef.current,
        );
        if (isClipBeatSynced(c)) {
          metrics = applyBeatSyncMetrics(metrics, true, beatSyncState2d);
        }

        const pal = THEME_PALETTES[c.theme ?? defaultThemeRef.current];
        const primaryCss = `#${pal.tunnelHex.toString(16).padStart(6, '0')}`;
        const accentCss = `#${pal.accentHex.toString(16).padStart(6, '0')}`;
        const starCss = `#${pal.starHex.toString(16).padStart(6, '0')}`;
        const baseIntensity = c.intensity ?? 1.0;
        const intensity = baseIntensity * fadeFactor;
        const reactivity = c.reactivity ?? 1.0;

        const w = canvas.width;
        const h = canvas.height;
        const cx = w / 2;
        const cy = h / 2;

        const want2dPostFx = hasActiveClipPostFx(c.postFx);
        const postFxPipe = want2dPostFx ? ensureGl2d() : null;

        ctx.clearRect(0, 0, w, h);
        if (!postFxPipe) {
          const bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.65);
          bgGrad.addColorStop(0, '#090d22');
          bgGrad.addColorStop(1, '#020308');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);
        }

        if (c.effectKey === 'bassShockwaves') {
          const shape = c.shockwaveShape ?? 'ring';
          const speed = c.shockwaveSpeed ?? 1.0;
          const rot = c.shockwaveRotation ?? 0;
          const color = c.shockwaveColor || accentCss;
          const thickness = c.shockwaveThickness ?? 1.0;
          const maxRadiusMult = c.shockwaveMaxRadius ?? 1.0;
          const band = c.shockwaveTriggerBand ?? 'bass';
          const shockNupCount = Math.max(
            1,
            Math.min(MAX_NUP_INSTANCES, Math.round(c.shockwaveCount ?? 1)),
          );
          const shockSpread = c.shockwaveSpread ?? 1.0;
          const fallbackBand: AudioBandAssignment =
            band === 'mid' || band === 'high' ? band : 'bass';
          const activeBands = resolveInstanceBands(
            shockNupCount,
            c.shockwaveBands,
            fallbackBand,
          );
          const shockAnglesDeg = resolveInstanceNumbers(
            shockNupCount,
            c.shockwaveAngles,
            c.shockwaveAngle ?? 0,
          );
          const shockTiltsDeg = resolveInstanceNumbers(
            shockNupCount,
            c.shockwaveTilts,
            c.shockwaveTilt ?? 0,
          );
          const shockYawsDeg = resolveInstanceNumbers(
            shockNupCount,
            c.shockwaveYaws,
            c.shockwaveYaw ?? 0,
          );
          const reverse = Boolean(c.shockwaveReverse);
          const spreadX = w * 0.24 * shockSpread;
          const spreadY = h * 0.24 * shockSpread;
          const fovDist = Math.max(w, h) * 1.4;

          for (let sIdx = 0; sIdx < shockNupCount; sIdx++) {
            const slot = computeNupSlotOffset(sIdx, shockNupCount, spreadX, spreadY);
            const slotBand = activeBands[sIdx];
            const bandEnergy =
              shockNupCount === 1 && band === 'drop' && !c.shockwaveBands?.length
                ? Math.max(metrics.bassEnergy, metrics.overallEnergy)
                : getBandEnergy(metrics, slotBand);
            const audioBoost = hasLiveAudio
              ? Math.min(1.6, 0.35 + bandEnergy * 1.25 * reactivity)
              : 1.0;
            const slotScale = shockNupCount === 1 ? 1.0 : slot.scaleFactor;
            const slotAngleRad = ((shockAnglesDeg[sIdx] ?? 0) * Math.PI) / 180;
            const slotTiltRad = ((shockTiltsDeg[sIdx] ?? 0) * Math.PI) / 180;
            const slotYawRad = ((shockYawsDeg[sIdx] ?? 0) * Math.PI) / 180;
            const cosTilt = Math.cos(slotTiltRad);
            const sinTilt = Math.sin(slotTiltRad);
            const cosYaw = Math.cos(slotYawRad);
            const sinYaw = Math.sin(slotYawRad);

            for (let p = 0; p < 3; p++) {
              const rawPhase = (elapsed * speed * 0.75 + p / 3 + sIdx * 0.17) % 1;
              const phase = reverse ? 1 - rawPhase : rawPhase;
              const r = (14 + phase * Math.min(w, h) * 0.42 * maxRadiusMult) * slotScale;
              const alpha = reverse
                ? Math.max(
                    0,
                    Math.pow(rawPhase, 0.45) *
                      (1 - Math.pow(rawPhase, 4)) *
                      0.9 *
                      intensity *
                      audioBoost,
                  )
                : Math.max(0, (1 - phase) * (1 - phase) * 0.9 * intensity * audioBoost);
              const rollRad = slotAngleRad + elapsed * rot;
              const cosRoll = Math.cos(rollRad);
              const sinRoll = Math.sin(rollRad);

              const projectShockPoint = (lx: number, ly: number): [number, number] => {
                // Intrinsic Y -> X -> Z rotation matching Three.js (Y-up)
                const x1 = lx * cosRoll - ly * sinRoll;
                const y1 = lx * sinRoll + ly * cosRoll;
                const y2 = y1 * cosTilt;
                const z2 = y1 * sinTilt;
                const x3 = x1 * cosYaw + z2 * sinYaw;
                const z3 = -x1 * sinYaw + z2 * cosYaw;
                const persp = fovDist / Math.max(20, fovDist - z3);
                return [x3 * persp, -y2 * persp];
              };

              ctx.save();
              ctx.translate(cx + slot.x, cy - slot.y);
              ctx.strokeStyle = color;
              ctx.globalAlpha = Math.min(1, alpha);
              ctx.lineWidth = Math.max(
                1.2,
                6 *
                  thickness *
                  slotScale *
                  (0.7 + 0.5 * audioBoost) *
                  (reverse ? rawPhase : 1 - phase),
              );
              ctx.shadowColor = color;
              ctx.shadowBlur = 12 * slotScale;
              ctx.beginPath();
              if (shape === 'ring') {
                const segs = 48;
                for (let i = 0; i <= segs; i++) {
                  const ang = (i / segs) * Math.PI * 2;
                  const [sx, sy] = projectShockPoint(Math.cos(ang) * r, Math.sin(ang) * r);
                  if (i === 0) ctx.moveTo(sx, sy);
                  else ctx.lineTo(sx, sy);
                }
              } else if (shape === 'star') {
                const pts = 10;
                for (let i = 0; i <= pts; i++) {
                  const rad = i % 2 === 0 ? r : r * 0.54;
                  const ang = (i / pts) * Math.PI * 2 + Math.PI / 2;
                  const [sx, sy] = projectShockPoint(Math.cos(ang) * rad, Math.sin(ang) * rad);
                  if (i === 0) ctx.moveTo(sx, sy);
                  else ctx.lineTo(sx, sy);
                }
              } else {
                const sides = shape === 'triangle' ? 3 : shape === 'diamond' ? 4 : 6;
                const offset =
                  shape === 'triangle' ? Math.PI / 2 : shape === 'diamond' ? Math.PI / 4 : 0;
                for (let i = 0; i <= sides; i++) {
                  const ang = (i / sides) * Math.PI * 2 + offset;
                  const [sx, sy] = projectShockPoint(Math.cos(ang) * r, Math.sin(ang) * r);
                  if (i === 0) ctx.moveTo(sx, sy);
                  else ctx.lineTo(sx, sy);
                }
              }
              ctx.stroke();
              ctx.restore();
            }
          }
        } else if (c.effectKey === 'amigaScroller') {
          const text =
            resolveScrollerText(
              c.scrollerText,
              audioTrackTitleRef.current,
              c.scrollerIncludeTrackName,
              'SUBSPACE EXPRESS',
            ).trim() || 'SUBSPACE EXPRESS';
          const mode = c.scrollerMode ?? 'scroll';
          const style = c.scrollerStyle ?? 'copper';
          const fontMeta = resolveScrollerFontMeta(c.scrollerFont);
          ensureGoogleFontLoaded(fontMeta.id);
          const speed = c.scrollerSpeed ?? 1.0;
          const audioBeat = hasLiveAudio
            ? Math.min(1.5, metrics.bassEnergy * 0.8 + metrics.overallEnergy * 0.7)
            : 0.5 + 0.5 * Math.sin(elapsed * 4.2);
          const audioTarget = c.scrollerAudioTarget ?? 'none';
          const waveMod =
            audioTarget === 'wave' ? 1 + audioBeat * 0.75 * reactivity : 1;
          const sizeMod =
            audioTarget === 'size' ? 1 + audioBeat * 0.16 * reactivity : 1;
          const glowMod =
            audioTarget === 'glow' ? 1 + audioBeat * 0.9 * reactivity : 1;
          const waveAmp = (c.scrollerWaveAmp ?? 28) * 0.32 * waveMod;
          const waveFreq = c.scrollerWaveFreq ?? 1.5;
          const fontSize = Math.max(
            14,
            Math.min(46, (c.scrollerFontSize ?? 56) * 0.52 * sizeMod),
          );
          const posY = ((c.scrollerPosY ?? 78) / 100) * h;
          const glow = (c.scrollerGlow ?? 1.0) * glowMod;
          const showBars = c.scrollerShowBars ?? true;
          const backdropOpacity = c.scrollerBackdropOpacity ?? 0;
          const barHeight = Math.max(1, c.scrollerBarHeight ?? 2);
          const barCss = c.scrollerBarColor ?? primaryCss;
          const align = c.scrollerAlign ?? 'center';
          const maxWidth = (c.scrollerMaxWidth ?? 88) / 100;
          const showCursor = c.scrollerShowCursor ?? true;
          const loopDelay = c.scrollerLoopDelay ?? 1.4;

          if (backdropOpacity > 0.01) {
            ctx.fillStyle = '#02040c';
            ctx.globalAlpha = Math.min(0.95, backdropOpacity * intensity);
            ctx.fillRect(0, posY - fontSize * 0.85, w, fontSize * 1.7);
          }

          if (showBars) {
            const barGrad = ctx.createLinearGradient(0, 0, w, 0);
            barGrad.addColorStop(0, 'transparent');
            barGrad.addColorStop(0.5, barCss);
            barGrad.addColorStop(1, 'transparent');
            ctx.fillStyle = barGrad;
            ctx.globalAlpha = 0.7 * intensity;
            ctx.fillRect(0, posY - fontSize * 0.75, w, barHeight);
            ctx.fillRect(0, posY + fontSize * 0.55, w, barHeight);
          }

          ctx.font = `${fontMeta.weight} ${fontSize}px "${fontMeta.family}", ${fontMeta.fallback}`;
          ctx.textBaseline = 'middle';
          ctx.globalAlpha = Math.min(1, intensity);
          if (style === 'solid') {
            ctx.fillStyle = c.scrollerColor ?? primaryCss;
          } else if (style === 'neon') {
            ctx.fillStyle = accentCss;
          } else {
            const g = ctx.createLinearGradient(0, posY - fontSize * 0.5, 0, posY + fontSize * 0.5);
            if (style === 'copper') {
              g.addColorStop(0, '#fff4b8');
              g.addColorStop(0.5, '#ff7b00');
              g.addColorStop(1, '#ff007f');
            } else if (style === 'chrome') {
              g.addColorStop(0, '#ffffff');
              g.addColorStop(0.45, '#7dd3fc');
              g.addColorStop(0.55, '#0f172a');
              g.addColorStop(1, '#e2e8f0');
            } else {
              g.addColorStop(0, primaryCss);
              g.addColorStop(0.5, '#ffffff');
              g.addColorStop(1, accentCss);
            }
            ctx.fillStyle = g;
          }
          ctx.shadowColor = c.scrollerColor ?? primaryCss;
          ctx.shadowBlur = 12 * glow;

          const maxTextW = w * maxWidth;
          const margin = (w - maxTextW) / 2;
          const totalMeasure = Math.min(maxTextW, ctx.measureText(text).width);
          const alignedX =
            align === 'left'
              ? margin + 10
              : align === 'right'
                ? w - margin - totalMeasure - 10
                : cx - totalMeasure / 2;

          const fullTextW = ctx.measureText(text).width;
          const scrollSpan = w + fullTextW + 40;
          const scrollTravel = (elapsed * 90 * Math.abs(speed)) % scrollSpan;
          const baseX =
            mode === 'static' || mode === 'typewriter'
              ? alignedX
              : mode === 'bounce'
                ? alignedX + Math.sin(elapsed * speed * 1.4) * (w * 0.14)
                : speed < 0
                  ? -fullTextW - 12 + scrollTravel
                  : w + 12 - scrollTravel;

          const revealSpan = text.length / Math.max(0.2, 7 * Math.abs(speed)) + loopDelay;
          const revealT = elapsed % Math.max(0.5, revealSpan);
          const charsToDraw =
            mode === 'typewriter'
              ? text.slice(0, Math.min(text.length, Math.max(1, Math.floor(revealT * 7 * Math.abs(speed)))))
              : text;
          let drawX = baseX;
          for (let i = 0; i < charsToDraw.length; i++) {
            const ch = charsToDraw[i];
            const cw = ctx.measureText(ch).width + (c.scrollerLetterSpacing ?? 3) * 0.4;
            const wy = Math.sin(elapsed * 3.5 + i * 0.45 * waveFreq) * waveAmp;
            if (c.scrollerShadow ?? true) {
              ctx.save();
              ctx.shadowBlur = 0;
              ctx.fillStyle = 'rgba(0,0,0,0.65)';
              ctx.fillText(ch, drawX + 2, posY + wy + 2);
              ctx.restore();
            }
            ctx.fillText(ch, drawX, posY + wy);
            drawX += cw;
          }
          if (mode === 'typewriter' && showCursor && Math.floor(elapsed * 3) % 2 === 0) {
            ctx.fillRect(drawX + 2, posY - fontSize * 0.4, Math.max(2, fontSize * 0.18), fontSize * 0.8);
          }
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        } else if (
          c.effectKey !== 'spectrumAnalyzer' &&
          c.effectKey !== 'vuMeters' &&
          c.effectKey !== 'waveformAnalyzer'
        ) {
          // Starfield / Milky Way / Nebulae / Speed Streaks / Post-FX preview
          const pulse = hasLiveAudio
            ? Math.min(1.6, 0.45 + (metrics.bassEnergy * 0.75 + metrics.overallEnergy * 0.45) * reactivity)
            : 0.65 + 0.35 * Math.sin(elapsed * 3.2) * reactivity;
          if (c.effectKey === 'milkyWaySky') {
            const tiltRad = ((c.milkyWayTilt ?? 33) * Math.PI) / 180;
            const rollRad = ((c.milkyWayRoll ?? 19) * Math.PI) / 180;
            const bandW = (c.milkyWayBandWidth ?? 1.0) * h * 0.28;
            const coreBright = c.milkyWayCoreBrightness ?? 1.0;
            const dustContrast = c.milkyWayDustContrast ?? 1.0;
            const driftSpeed = c.milkyWayDriftSpeed ?? 1.0;
            const reactSpeed = Math.max(0.05, Math.min(2.0, c.milkyWayReactSpeed ?? 1.0));
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(
              rollRad - tiltRad * 0.4 + Math.sin(elapsed * 0.25 * driftSpeed * reactSpeed) * 0.08,
            );
            const mwGrad = ctx.createLinearGradient(0, -bandW, 0, bandW);
            mwGrad.addColorStop(0, 'transparent');
            mwGrad.addColorStop(0.32, primaryCss);
            mwGrad.addColorStop(0.5, '#ffffff');
            mwGrad.addColorStop(0.68, accentCss);
            mwGrad.addColorStop(1, 'transparent');
            ctx.globalAlpha = Math.min(1, 0.45 * intensity * coreBright);
            ctx.fillStyle = mwGrad;
            ctx.fillRect(-w, -bandW, w * 2, bandW * 2);
            if (dustContrast > 0.1) {
              ctx.fillStyle = '#020308';
              ctx.globalAlpha = Math.min(0.85, 0.48 * dustContrast);
              ctx.fillRect(-w, -bandW * 0.14, w * 2, bandW * 0.28);
            }
            ctx.restore();
            ctx.globalAlpha = 1;
          } else if (c.effectKey === 'nebulaClouds') {
            const count = Math.max(2, Math.min(10, Math.round((c.nebulaCount ?? 24) / 2.4)));
            const scale = c.nebulaScale ?? 1.0;
            const spread = c.nebulaSpread ?? 1.0;
            const drift = c.nebulaDriftSpeed ?? 1.0;
            for (let i = 0; i < count; i++) {
              const bx = cx + Math.cos(i * 2.1 + elapsed * 0.35 * drift) * w * 0.28 * spread;
              const by = cy + Math.sin(i * 1.7 + elapsed * 0.28 * drift) * h * 0.24 * spread;
              const r = w * 0.22 * scale;
              const col = c.nebulaCustomColor || (i % 2 === 0 ? primaryCss : accentCss);
              const g = ctx.createRadialGradient(bx, by, 4, bx, by, r);
              g.addColorStop(0, col);
              g.addColorStop(1, 'transparent');
              ctx.globalAlpha = Math.min(1, 0.32 * intensity * pulse);
              ctx.fillStyle = g;
              ctx.fillRect(0, 0, w, h);
            }
            ctx.globalAlpha = 1;
          } else if (c.effectKey === 'bloomGlow') {
            const thresh = c.bloomThreshold ?? 0.76;
            const bRadius = c.bloomRadius ?? 0.38;
            const dropBoost = c.bloomDropBoost ?? 1.0;
            const haloSize = w * (0.28 + bRadius * 0.35);
            const g1 = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloSize);
            g1.addColorStop(0, '#ffffff');
            g1.addColorStop(Math.max(0.15, 0.55 - thresh * 0.3), primaryCss);
            g1.addColorStop(0.75, accentCss);
            g1.addColorStop(1, 'transparent');
            ctx.globalAlpha = Math.min(1, 0.55 * intensity * (0.7 + 0.3 * dropBoost) * pulse);
            ctx.fillStyle = g1;
            ctx.fillRect(0, 0, w, h);
            ctx.globalAlpha = 1;
          }

          if (c.effectKey !== 'nebulaClouds') {
            const densityScale =
              c.effectKey === 'starfield'
                ? c.starDensity ?? 1.0
                : c.effectKey === 'speedStreaks'
                  ? c.streakDensity ?? 1.0
                  : c.effectKey === 'milkyWaySky'
                    ? c.milkyWayStarDensity ?? 1.0
                    : 1.0;
            const activeStars = Math.max(6, Math.min(stars.length, Math.round(stars.length * densityScale)));
            const speedMult =
              c.effectKey === 'speedStreaks'
                ? 1.8 * (c.streakSpeed ?? 1.0)
                : c.effectKey === 'starfield'
                  ? c.starSpeed ?? 1.0
                  : 1.0;
            const spreadMult = c.effectKey === 'speedStreaks' ? c.streakSpread ?? 1.0 : 1.0;
            const motionAngles =
              c.effectKey === 'starfield'
                ? resolveMotionAngles(c.starDirectionYaw, c.starDirectionPitch, c.starReverse)
                : c.effectKey === 'speedStreaks'
                  ? resolveMotionAngles(
                      c.streakDirectionYaw,
                      c.streakDirectionPitch,
                      c.streakReverse,
                    )
                  : { yaw: 0, pitch: 0, isCustom: false };
            const yawRad = (motionAngles.yaw * Math.PI) / 180;
            const pitchRad = (motionAngles.pitch * Math.PI) / 180;
            const cosP = Math.cos(pitchRad);
            const dx = Math.sin(yawRad) * cosP;
            const dy = Math.sin(pitchRad);
            const dz = Math.cos(yawRad) * cosP;
            const lateralFactor = Math.min(1, Math.hypot(dx, dy));
            const halfSpanX = 0.5 + lateralFactor * 0.5;
            const halfSpanY = 0.5 + lateralFactor * 0.35;
            const zBase = 0.05 + lateralFactor * 0.25;
            const zRange = 1.0 - lateralFactor * 0.25;
            const wrapSigned = (val: number, halfSpan: number) => {
              const span = halfSpan * 2;
              return ((((val + halfSpan) % span) + span) % span) - halfSpan;
            };

            for (let i = 0; i < activeStars; i++) {
              const s = stars[i];
              const x = wrapSigned(s.x * (halfSpanX * 2) + elapsed * 0.55 * speedMult * dx, halfSpanX);
              const y = wrapSigned(s.y * (halfSpanY * 2) - elapsed * 0.55 * speedMult * dy, halfSpanY);
              const zWrapped = (((s.z - elapsed * 0.38 * speedMult * dz) % zRange) + zRange) % zRange;
              const pz = Math.max(0.05, zBase + zWrapped);
              const sx = cx + ((x * spreadMult) / pz) * (w * 0.42);
              const sy = cy + ((y * spreadMult) / pz) * (h * 0.42);
              if (sx < 0 || sx > w || sy < 0 || sy > h) continue;

              if (c.effectKey === 'speedStreaks') {
                const lenMult = c.streakLength ?? 1.0;
                const tailStep = 0.08 * lenMult * (1 + lateralFactor * 0.7);
                const xPrev = x - dx * tailStep;
                const yPrev = y + dy * tailStep;
                const pzPrev = Math.max(0.05, Math.min(1.15, pz + dz * tailStep));
                const px = cx + ((xPrev * spreadMult) / pzPrev) * (w * 0.42);
                const py = cy + ((yPrev * spreadMult) / pzPrev) * (h * 0.42);
                const sMode = c.streakColorMode ?? 'auto';
                const customStreakColors =
                  sMode === 'custom'
                    ? resolveStreakCustomColors(c.streakCustomColors, c.streakCustomColor)
                    : null;
                ctx.strokeStyle =
                  customStreakColors
                    ? customStreakColors[i % customStreakColors.length]
                    : sMode === 'primary'
                      ? primaryCss
                      : sMode === 'accent'
                        ? accentCss
                        : i % 2 === 0
                          ? primaryCss
                          : accentCss;
                ctx.globalAlpha = Math.min(1, (1.08 - pz) * intensity);
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(sx, sy);
                ctx.stroke();
              } else {
                const starSizeMult = c.effectKey === 'starfield' ? c.starSize ?? 1.0 : 1.0;
                const radius = Math.max(1, (1 - pz) * 3.8 * intensity * starSizeMult);
                if (c.effectKey === 'starfield') {
                  const scMode = c.starColorMode ?? 'spectral';
                  ctx.fillStyle =
                    scMode === 'custom' && c.starCustomColor
                      ? c.starCustomColor
                      : scMode === 'palette'
                        ? i % 3 === 0
                          ? starCss
                          : i % 2 === 0
                            ? primaryCss
                            : accentCss
                        : i % 3 === 0
                          ? '#e0f2fe'
                          : i % 2 === 0
                            ? '#fef3c7'
                            : '#e9d5ff';
                } else {
                  ctx.fillStyle = i % 3 === 0 ? starCss : i % 2 === 0 ? primaryCss : accentCss;
                }
                ctx.globalAlpha = Math.min(1, (1 - pz * 0.7) * intensity);
                if (c.effectKey === 'starfield' && c.starRenderStyle === 'dots') {
                  ctx.fillRect(sx - radius * 0.6, sy - radius * 0.6, radius * 1.2, radius * 1.2);
                } else {
                  ctx.beginPath();
                  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }
          if (c.effectKey === 'warpAberration') {
            const amt = c.aberrationAmount ?? 1.0;
            const vig = c.aberrationVignette ?? 1.0;
            const eBlur = c.aberrationEdgeBlur ?? 0.0;
            const sep = 2.5 * amt;
            ctx.strokeStyle = primaryCss;
            ctx.globalAlpha = Math.min(1, 0.55 * intensity);
            ctx.lineWidth = 3 + eBlur * 4;
            ctx.beginPath();
            ctx.arc(cx - sep, cy, 42 * pulse, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = accentCss;
            ctx.beginPath();
            ctx.arc(cx + sep, cy, 42 * pulse, 0, Math.PI * 2);
            ctx.stroke();
            if (vig > 0.05) {
              const vg = ctx.createRadialGradient(cx, cy, w * 0.25, cx, cy, w * 0.6);
              vg.addColorStop(0, 'transparent');
              vg.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, 0.45 * vig)})`);
              ctx.fillStyle = vg;
              ctx.globalAlpha = 1;
              ctx.fillRect(0, 0, w, h);
            }
          }
          ctx.globalAlpha = 1;
        }

        if (c.effectKey === 'spectrumAnalyzer') {
          const style = c.spectrumStyle ?? 'bars';
          const bars = Math.max(12, Math.min(48, Math.round((c.spectrumBarCount ?? 48) * 0.65)));
          const prim = c.spectrumPrimaryColor || primaryCss;
          const acc = c.spectrumAccentColor || accentCss;
          const widthRatio = (c.spectrumWidth ?? 78) / 100;
          const totalW = w * widthRatio;
          const startX = (w - totalW) * 0.5;
          const posY = ((c.spectrumPosY ?? 82) / 100) * h;
          const maxH = h * 0.48 * Math.min(1.5, c.spectrumHeight ?? 1.0);
          ctx.globalAlpha = Math.min(1, intensity);

          const sampleSpectrumBar = (i: number) => {
            if (hasLiveAudio && freqData) {
              const bin = Math.min(340, Math.floor((i / Math.max(1, bars)) * 300));
              const nextBin = Math.min(340, bin + 2);
              const raw = Math.max(freqData[bin], freqData[nextBin]) / 255;
              return Math.min(1.15, Math.max(0.04, raw * reactivity));
            }
            return (
              0.2 +
              0.78 *
                Math.abs(Math.sin(elapsed * 4.2 + i * 0.38) * Math.cos(elapsed * 2.1 + i * 0.15))
            );
          };

          if (style === 'radial') {
            const baseR = Math.min(w, h) * 0.18;
            const rawPosY = c.spectrumPosY ?? 82;
            const rcY = h * Math.max(0.18, Math.min(0.82, rawPosY === 82 ? 0.5 : rawPosY / 100));
            for (let i = 0; i < bars; i++) {
              const v = sampleSpectrumBar(i);
              const ang = (i / bars) * Math.PI * 2 - Math.PI / 2;
              ctx.strokeStyle = i % 2 === 0 ? prim : acc;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(ang) * baseR, rcY + Math.sin(ang) * baseR);
              ctx.lineTo(
                cx + Math.cos(ang) * (baseR + v * maxH * 0.45),
                rcY + Math.sin(ang) * (baseR + v * maxH * 0.45),
              );
              ctx.stroke();
            }
          } else if (style === 'curve') {
            const baseY = Math.min(h - 14, Math.max(maxH + 10, posY));
            ctx.beginPath();
            ctx.moveTo(startX, baseY);
            for (let i = 0; i < bars; i++) {
              const t = i / Math.max(1, bars - 1);
              const v = sampleSpectrumBar(i) * (1 - t * 0.15);
              ctx.lineTo(startX + t * totalW, baseY - v * maxH);
            }
            ctx.lineTo(startX + totalW, baseY);
            ctx.closePath();
            const g = ctx.createLinearGradient(0, baseY - maxH, 0, baseY);
            g.addColorStop(0, acc);
            g.addColorStop(1, 'transparent');
            ctx.fillStyle = g;
            ctx.fill();
            ctx.strokeStyle = prim;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          } else {
            const slotW = totalW / bars;
            const barW = Math.max(2, slotW * 0.72);
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, acc);
            g.addColorStop(1, prim);
            ctx.fillStyle = g;
            const baseY =
              style === 'mirror'
                ? Math.max(maxH * 0.55 + 8, Math.min(h - maxH * 0.55 - 8, posY))
                : Math.min(h - 12, Math.max(maxH + 10, posY));
            for (let i = 0; i < bars; i++) {
              const v = sampleSpectrumBar(i);
              const bh = Math.max(4, v * maxH * (style === 'mirror' ? 0.55 : 1));
              const bx = startX + i * slotW;
              if (style === 'mirror') {
                ctx.fillRect(bx, baseY - bh, barW, bh * 2);
              } else {
                ctx.fillRect(bx, baseY - bh, barW, bh);
                if (c.spectrumPeakHold ?? true) {
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(bx, baseY - bh - 4, barW, 2);
                  ctx.fillStyle = g;
                }
              }
            }
          }
          ctx.globalAlpha = 1;
        } else if (c.effectKey === 'vuMeters') {
          const style = c.vuStyle ?? 'analog';
          const channels = c.vuLayout === 'bands' ? 3 : 2;
          const prim = c.vuPrimaryColor || primaryCss;
          const acc = c.vuAccentColor || accentCss;
          ctx.globalAlpha = Math.min(1, intensity);

          const getChannelLevel = (ch: number) => {
            if (hasLiveAudio) {
              const raw =
                channels === 3
                  ? ch === 0
                    ? metrics.bassEnergy
                    : ch === 1
                      ? metrics.midEnergy
                      : metrics.highEnergy
                  : ch === 0
                    ? metrics.bassEnergy * 0.7 + metrics.midEnergy * 0.3
                    : metrics.midEnergy * 0.4 + metrics.highEnergy * 0.6;
              return Math.max(0.05, Math.min(1, raw * reactivity));
            }
            return 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 4.5 + ch * 1.4));
          };

          const vuScale = Math.max(0.5, Math.min(2.0, c.vuScale ?? 1.0));
          const vuCenterX = (Math.max(10, Math.min(90, c.vuPosX ?? 50)) / 100) * w;
          const vuCenterY = (Math.max(12, Math.min(90, c.vuPosY ?? 78)) / 100) * h;

          if (style === 'analog') {
            const mw = (channels === 3 ? 100 : 134) * vuScale;
            const mh = 80 * vuScale;
            const gap = 12 * vuScale;
            const totalW = channels * mw + (channels - 1) * gap;
            const sx = Math.max(6, Math.min(w - totalW - 6, vuCenterX - totalW / 2));
            const sy = Math.max(6, Math.min(h - mh - 6, vuCenterY - mh / 2));
            for (let i = 0; i < channels; i++) {
              const mx = sx + i * (mw + gap);
              ctx.fillStyle = 'rgba(10, 15, 32, 0.92)';
              ctx.strokeStyle = prim;
              ctx.lineWidth = Math.max(1.2, 2 * vuScale);
              ctx.beginPath();
              ctx.roundRect(mx, sy, mw, mh, 9 * vuScale);
              ctx.fill();
              ctx.stroke();

              const px = mx + mw * 0.5;
              const py = sy + mh * 0.88;
              const r = mh * 0.62;
              const a0 = -Math.PI * 0.78;
              const a1 = -Math.PI * 0.22;
              ctx.strokeStyle = prim;
              ctx.beginPath();
              ctx.arc(px, py, r, a0, a0 + (a1 - a0) * 0.72);
              ctx.stroke();
              ctx.strokeStyle = acc;
              ctx.beginPath();
              ctx.arc(px, py, r, a0 + (a1 - a0) * 0.72, a1);
              ctx.stroke();

              const val = getChannelLevel(i);
              const na = a0 + (a1 - a0) * val;
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = Math.max(1.4, 2.2 * vuScale);
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(px + Math.cos(na) * r, py + Math.sin(na) * r);
              ctx.stroke();
            }
          } else if (style === 'led') {
            const rowH = 18 * vuScale;
            const rowGap = 8 * vuScale;
            const totalH = channels * rowH + (channels - 1) * rowGap;
            const barW = Math.min(w - 16, w * 0.62 * vuScale);
            const sx = Math.max(8, Math.min(w - barW - 8, vuCenterX - barW / 2));
            const sy = Math.max(8, Math.min(h - totalH - 8, vuCenterY - totalH / 2));
            const segs = 18;
            const sw = barW / segs;
            for (let ch = 0; ch < channels; ch++) {
              const ry = sy + ch * (rowH + rowGap);
              const val = getChannelLevel(ch);
              const lit = Math.round(val * segs);
              for (let s = 0; s < segs; s++) {
                ctx.fillStyle =
                  s < lit
                    ? s / segs >= 0.8
                      ? acc
                      : s / segs >= 0.55
                        ? '#facc15'
                        : prim
                    : 'rgba(30,41,59,0.7)';
                ctx.fillRect(sx + s * sw, ry, Math.max(1.5, sw - 2.5 * vuScale), rowH);
              }
            }
          } else {
            const r = (channels === 3 ? 34 : 42) * vuScale;
            const gap = 20 * vuScale;
            const totalW = channels * (r * 2) + (channels - 1) * gap;
            const sx = Math.max(r + 8, Math.min(w - totalW + r - 8, vuCenterX - totalW / 2 + r));
            const gy = Math.max(r + 8, Math.min(h - r - 8, vuCenterY));
            const a0 = Math.PI * 0.78;
            const span = Math.PI * 1.44;
            for (let ch = 0; ch < channels; ch++) {
              const gx = sx + ch * (r * 2 + gap);
              const val = getChannelLevel(ch);
              ctx.strokeStyle = 'rgba(51,65,85,0.6)';
              ctx.lineWidth = Math.max(3, 7 * vuScale);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.arc(gx, gy, r, a0, a0 + span);
              ctx.stroke();
              ctx.strokeStyle = val > 0.75 ? acc : prim;
              ctx.beginPath();
              ctx.arc(gx, gy, r, a0, a0 + span * val);
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 1;
        } else if (c.effectKey === 'waveformAnalyzer') {
          const style = c.waveformStyle ?? 'oscilloscope';
          const prim = c.waveformPrimaryColor || primaryCss;
          const acc = c.waveformAccentColor || accentCss;
          const thick = Math.max(1.5, 2.5 * (c.waveformThickness ?? 1.0));
          const amp = h * 0.24 * Math.min(1.8, c.waveformHeight ?? 1.0);
          const totalW = w * ((c.waveformWidth ?? 86) / 100);
          const wfCenterX = (Math.max(0, Math.min(100, c.waveformPosX ?? 50)) / 100) * w;
          const sx = wfCenterX - totalW * 0.5;
          const py = (Math.max(0, Math.min(100, c.waveformPosY ?? 50)) / 100) * h;
          ctx.globalAlpha = Math.min(1, intensity);

          const sampleWave = (t: number) => {
            if (hasLiveAudio && timeData && timeData.length > 0) {
              const idx = Math.min(timeData.length - 1, Math.floor(t * (timeData.length - 1)));
              return ((timeData[idx] - 128) / 128) * Math.min(2.0, reactivity * 1.4);
            }
            return (
              (Math.sin(t * Math.PI * 6 - elapsed * 8) * 0.65 +
                Math.sin(t * Math.PI * 14 + elapsed * 13) * 0.35) *
              (0.6 + 0.4 * Math.sin(elapsed * 2.5))
            );
          };

          if (style === 'circular') {
            const baseR = Math.min(w, h) * 0.28 * ((c.waveformWidth ?? 86) / 86);
            ctx.strokeStyle = prim;
            ctx.lineWidth = thick;
            ctx.beginPath();
            const steps = 96;
            for (let i = 0; i <= steps; i++) {
              const t = i / steps;
              const ang = t * Math.PI * 2;
              const rad = baseR + sampleWave(t) * amp * 0.55;
              const px = wfCenterX + Math.cos(ang) * rad;
              const yPos = py + Math.sin(ang) * rad;
              if (i === 0) ctx.moveTo(px, yPos);
              else ctx.lineTo(px, yPos);
            }
            ctx.closePath();
            ctx.stroke();
          } else {
            if (style === 'ribbon') {
              ctx.beginPath();
              ctx.moveTo(sx, py);
              for (let i = 0; i <= 80; i++) {
                const t = i / 80;
                ctx.lineTo(sx + t * totalW, py - sampleWave(t) * amp);
              }
              ctx.lineTo(sx + totalW, py);
              ctx.closePath();
              ctx.fillStyle = acc;
              ctx.globalAlpha = 0.35 * Math.min(1, intensity);
              ctx.fill();
              ctx.globalAlpha = Math.min(1, intensity);
            }
            ctx.strokeStyle = prim;
            ctx.lineWidth = thick;
            ctx.beginPath();
            for (let i = 0; i <= 80; i++) {
              const t = i / 80;
              const wx = sx + t * totalW;
              const wy = py - sampleWave(t) * amp;
              if (i === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.stroke();
            if (style === 'mirror') {
              ctx.strokeStyle = acc;
              ctx.beginPath();
              for (let i = 0; i <= 80; i++) {
                const t = i / 80;
                const wx = sx + t * totalW;
                const wy = py + sampleWave(t) * amp;
                if (i === 0) ctx.moveTo(wx, wy);
                else ctx.lineTo(wx, wy);
              }
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 1;
        } else if (c.effectKey === 'crtGlitch') {
          const scan = c.crtScanlines ?? 1.0;
          const glitch = (c.crtGlitchAmount ?? 1.0) * (0.4 + metrics.bassEnergy * 0.9 * reactivity);
          const shift = (c.crtRgbShift ?? 1.0) * 6 * intensity;
          const cx = w * 0.5;
          const cy = h * 0.5;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const r = Math.min(w, h) * (0.28 + metrics.bassEnergy * 0.08 * reactivity);
          ctx.lineWidth = 3;
          ctx.strokeStyle = `rgba(255, 40, 90, ${0.8 * intensity})`;
          ctx.beginPath();
          ctx.arc(cx - shift, cy, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(0, 240, 255, ${0.8 * intensity})`;
          ctx.beginPath();
          ctx.arc(cx + shift, cy, r, 0, Math.PI * 2);
          ctx.stroke();
          // Glitch slice bars
          for (let s = 0; s < 6; s++) {
            const sy = ((Math.sin(elapsed * 9 + s * 2.3) * 0.5 + 0.5) * h) | 0;
            const offset = Math.sin(elapsed * 17 + s * 4.1) * 24 * glitch;
            ctx.fillStyle = s % 2 === 0 ? pal.barStartCss : pal.barEndCss;
            ctx.globalAlpha = Math.min(0.75, 0.35 * glitch * intensity);
            ctx.fillRect(cx - w * 0.35 + offset, sy, w * 0.7, 5);
          }
          ctx.restore();
          // CRT scanlines
          if (scan > 0.05) {
            ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.65, 0.28 * scan * intensity)})`;
            for (let y = 0; y < h; y += 4) {
              ctx.fillRect(0, y, w, 2);
            }
          }
        }

        if (postFxPipe && c.postFx) {
          if (canvas.style.display !== 'none') {
            canvas.style.display = 'none';
          }
          if (postFxPipe.renderer.domElement.style.display !== 'block') {
            postFxPipe.renderer.domElement.style.display = 'block';
          }
          postFxPipe.texture.needsUpdate = true;
          postFxPipe.renderer.setRenderTarget(null);
          postFxPipe.renderer.setClearColor(0x03040d, 1);
          postFxPipe.renderer.clear(true, true, true);
          const previewDropFlash2d = Math.max(0, (metrics.bassEnergy - 0.65) * 2.2);
          postFxPipe.composer.renderIsolatedClip({
            postFx: c.postFx,
            metrics,
            elapsed,
            reducedMotion: false,
            dropFlash: previewDropFlash2d,
            fadeFactor,
            additive: false,
            destination: null,
            renderClip: () => {
              postFxPipe.renderer.render(postFxPipe.scene, postFxPipe.camera);
            },
          });
        } else {
          if (canvas.style.display !== 'block') {
            canvas.style.display = 'block';
          }
          if (gl2d && gl2d.renderer.domElement.style.display !== 'none') {
            gl2d.renderer.domElement.style.display = 'none';
          }
        }

        raf = window.requestAnimationFrame(draw2d);
      };

      raf = window.requestAnimationFrame(draw2d);
      return () => {
        window.cancelAnimationFrame(raf);
        if (gl2d) {
          gl2d.composer.dispose();
          gl2d.texture.dispose();
          gl2d.geo.dispose();
          gl2d.mat.dispose();
          gl2d.renderer.dispose();
          gl2d = null;
        }
        host.innerHTML = '';
      };
    }

    // 3D WebGL Mini Preview for Tunnel Walls / Tunnel Light Rings / Warp Portals
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      return;
    }

    const previewDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(previewDpr);
    renderer.setSize(previewWidth, previewHeight, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const clipPostFxComposer = createClipPostFxComposer(renderer, false);
    clipPostFxComposer.resize(previewWidth, previewHeight, previewDpr);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x03040d);
    scene.fog = new THREE.FogExp2(0x03040d, 0.0055);

    const camera = new THREE.PerspectiveCamera(68, previewWidth / previewHeight, 0.1, 700);
    const hemi = new THREE.HemisphereLight(0xcffafe, 0x160f30, 1.0);
    scene.add(hemi);
    const camLight = new THREE.PointLight(0xffffff, 2.8, 120, 1.2);
    scene.add(camLight);

    const texSets: Record<'hex' | 'circuit' | 'carbon', TunnelTextureSet> = {
      hex: createTunnelTextureSet('hex', 2),
      circuit: createTunnelTextureSet('circuit', 2),
      carbon: createTunnelTextureSet('carbon', 2),
    };
    const tunnelImageCache = createTunnelImageTextureCache(2);
    let lastPreviewSolidMap: THREE.Texture | null = texSets.hex.albedo;
    let lastPreviewPortalMap: THREE.Texture | null = texSets.hex.albedo;

    const ringCount = TUBE_SEGS + 1;
    const ringStride = RADIAL_SEGS + 1;
    const posArr = new Float32Array(ringCount * ringStride * 3);
    const normArr = new Float32Array(ringCount * ringStride * 3);
    const uvArr = new Float32Array(ringCount * ringStride * 2);
    const indices = new Uint16Array(TUBE_SEGS * RADIAL_SEGS * 6);
    let ptr = 0;
    for (let i = 0; i < TUBE_SEGS; i++) {
      for (let j = 0; j < RADIAL_SEGS; j++) {
        const a = i * ringStride + j;
        const b = (i + 1) * ringStride + j;
        const c = (i + 1) * ringStride + (j + 1);
        const d = i * ringStride + (j + 1);
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = d;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    const tunnelGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArr, 3);
    const normAttr = new THREE.BufferAttribute(normArr, 3);
    const uvAttr = new THREE.BufferAttribute(uvArr, 2);
    tunnelGeo.setAttribute('position', posAttr);
    tunnelGeo.setAttribute('normal', normAttr);
    tunnelGeo.setAttribute('uv', uvAttr);
    tunnelGeo.setIndex(new THREE.BufferAttribute(indices, 1));

    const previewColorUniforms = {
      uColorMode: { value: 0.0 },
      uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
      uAccentColor: { value: new THREE.Color(0xff007f) },
      uColorPhase: { value: 0.0 },
      uHueShift: { value: 0.0 },
      uEmissiveGain: { value: 1.45 },
      uWindowStartU: { value: 0.0 },
    };

    const attachPreviewTunnelColorShader = (mat: THREE.Material, isSolid: boolean) => {
      mat.customProgramCacheKey = () =>
        isSolid ? 'preview-tunnel-color-v2-solid' : 'preview-tunnel-color-v2-wire';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uColorMode = previewColorUniforms.uColorMode;
        shader.uniforms.uPrimaryColor = previewColorUniforms.uPrimaryColor;
        shader.uniforms.uAccentColor = previewColorUniforms.uAccentColor;
        shader.uniforms.uColorPhase = previewColorUniforms.uColorPhase;
        shader.uniforms.uHueShift = previewColorUniforms.uHueShift;
        shader.uniforms.uEmissiveGain = previewColorUniforms.uEmissiveGain;
        shader.uniforms.uWindowStartU = previewColorUniforms.uWindowStartU;

        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uWindowStartU;
            varying vec2 vPrevTunnelUv;
            varying float vPrevLocalU;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vPrevTunnelUv = uv;
            vPrevLocalU = uv.x - uWindowStartU;`,
          );

        let frag = shader.fragmentShader.replace(
          '#include <common>',
          `#include <common>
          uniform float uColorMode;
          uniform vec3 uPrimaryColor;
          uniform vec3 uAccentColor;
          uniform float uColorPhase;
          uniform float uHueShift;
          uniform float uEmissiveGain;
          varying vec2 vPrevTunnelUv;
          varying float vPrevLocalU;
          vec3 prevTunnelHueColor(float h) {
            vec3 k = vec3(1.0, 2.0 / 3.0, 1.0 / 3.0);
            vec3 p = abs(fract(vec3(h) + k) * 6.0 - 3.0);
            return clamp(p - 1.0, 0.0, 1.0);
          }`,
        );

        if (isSolid) {
          frag = frag
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float prevFarFade = 1.0 - smoothstep(0.76, 0.995, vPrevLocalU);
              diffuseColor.a *= prevFarFade;
              if (diffuseColor.a <= 0.002) discard;`,
            )
            .replace(
              '#include <emissivemap_fragment>',
              `if (uColorMode > 0.5 && uColorMode < 1.5) {
              float gradMix = 0.5 + 0.5 * sin((vPrevTunnelUv.x * 2.2 - uColorPhase) * 6.2831853 + vPrevTunnelUv.y * 3.14159265);
              totalEmissiveRadiance = mix(uPrimaryColor, uAccentColor, gradMix) * uEmissiveGain;
            } else if (uColorMode >= 1.5) {
              vec3 rainbowCol = prevTunnelHueColor(fract(vPrevTunnelUv.x * 1.15 - uColorPhase + vPrevTunnelUv.y * 0.25 + uHueShift));
              totalEmissiveRadiance = rainbowCol * uEmissiveGain;
            }
            #include <emissivemap_fragment>`,
            )
            .replace(
              '#include <opaque_fragment>',
              `outgoingLight *= (1.0 - smoothstep(0.76, 0.995, vPrevLocalU));
              #include <opaque_fragment>`,
            );
        } else {
          frag = frag.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (uColorMode > 0.5 && uColorMode < 1.5) {
              float gradMix = 0.5 + 0.5 * sin((vPrevTunnelUv.x * 2.2 - uColorPhase) * 6.2831853 + vPrevTunnelUv.y * 3.14159265);
              diffuseColor.rgb = mix(uPrimaryColor, uAccentColor, gradMix);
            } else if (uColorMode >= 1.5) {
              diffuseColor.rgb = prevTunnelHueColor(fract(vPrevTunnelUv.x * 1.15 - uColorPhase + vPrevTunnelUv.y * 0.25 + uHueShift));
            }
            diffuseColor.a *= (1.0 - smoothstep(0.76, 0.995, vPrevLocalU));`,
          );
        }

        shader.fragmentShader = frag;
      };
      mat.needsUpdate = true;
    };

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    attachPreviewTunnelColorShader(wireMat, false);
    const solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texSets.hex.albedo,
      emissive: new THREE.Color(0x00f0ff),
      emissiveMap: texSets.hex.emissive,
      emissiveIntensity: 1.45,
      roughness: 0.45,
      metalness: 0.7,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });
    attachPreviewTunnelColorShader(solidMat, true);
    const tunnelMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(tunnelGeo, solidMat);
    tunnelMesh.frustumCulled = false;
    scene.add(tunnelMesh);

    const PREVIEW_RING_RADIAL = 36;
    const getPreviewPolygonScale = (angle: number, sides: number, rotOffset = 0): number => {
      const sector = (Math.PI * 2) / sides;
      const halfSector = sector * 0.5;
      const wrapped = (((angle - rotOffset) % sector) + sector) % sector;
      return Math.cos(halfSector) / Math.cos(wrapped - halfSector);
    };

    const previewMorphRingGeo = new THREE.TorusGeometry(6.8, 0.14, 8, PREVIEW_RING_RADIAL);
    const previewMorphPosAttr = previewMorphRingGeo.attributes.position as THREE.BufferAttribute;
    const previewBaseCoords = new Float32Array(previewMorphPosAttr.array.length);
    previewBaseCoords.set(previewMorphPosAttr.array as Float32Array);

    const updatePreviewMorphRingGeo = (
      shapeA: 'circle' | 'hex' | 'triangle' | 'diamond',
      shapeB: 'circle' | 'hex' | 'triangle' | 'diamond',
      blendT: number,
      thickness: number,
    ) => {
      const qThick = Math.max(0.4, Math.min(2.8, thickness));
      const posArr = previewMorphPosAttr.array as Float32Array;
      const count = previewMorphPosAttr.count;
      const evalScale = (
        sh: 'circle' | 'hex' | 'triangle' | 'diamond',
        theta: number,
      ): number =>
        sh === 'circle'
          ? 1.0
          : sh === 'hex'
            ? getPreviewPolygonScale(theta, 6, 0)
            : sh === 'triangle'
              ? getPreviewPolygonScale(theta, 3, -Math.PI / 6)
              : getPreviewPolygonScale(theta, 4, 0);

      for (let i = 0; i < count; i++) {
        const bx = previewBaseCoords[i * 3];
        const by = previewBaseCoords[i * 3 + 1];
        const bz = previewBaseCoords[i * 3 + 2];
        const r0 = Math.hypot(bx, by) || 1;
        const theta = Math.atan2(by, bx);
        const deltaR = (r0 - 6.8) * qThick;
        const sA = evalScale(shapeA, theta);
        const sB = evalScale(shapeB, theta);
        const s = sA + (sB - sA) * blendT;
        const newR = 6.8 * s + deltaR;
        posArr[i * 3] = (bx / r0) * newR;
        posArr[i * 3 + 1] = (by / r0) * newR;
        posArr[i * 3 + 2] = bz * qThick;
      }
      previewMorphPosAttr.needsUpdate = true;
    };

    const rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let i = 0; i < RING_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x00f0ff : 0xff007f,
        transparent: true,
        opacity: 0.8,
      });
      const rMesh = new THREE.Mesh(previewMorphRingGeo, mat);
      scene.add(rMesh);
      rings.push(rMesh);
    }

    // Warp Portal preview group (used only when effectKey === 'warpPortals')
    const portalGroup = new THREE.Group();
    const portalTubeGeo = new THREE.CylinderGeometry(8.2, 1.8, 110, 28, 18, true);
    portalTubeGeo.rotateX(Math.PI / 2);
    portalTubeGeo.translate(0, 0, -55);
    const portalWireMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const portalSolidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texSets.hex.albedo,
      emissive: new THREE.Color(0x00f0ff),
      emissiveMap: texSets.hex.emissive,
      emissiveIntensity: 1.5,
      roughness: 0.45,
      metalness: 0.7,
      side: THREE.DoubleSide,
    });
    const portalTubeMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
      portalTubeGeo,
      portalSolidMat,
    );
    portalGroup.add(portalTubeMesh);
    const portalRingGeos = [
      new THREE.TorusGeometry(8.3, 0.34, 8, 28),
      new THREE.TorusGeometry(5.6, 0.24, 8, 28),
      new THREE.TorusGeometry(3.4, 0.16, 8, 28),
    ];
    const portalRingMats = portalRingGeos.map(
      (_, idx) =>
        new THREE.MeshBasicMaterial({
          color: idx % 2 === 0 ? 0x00f0ff : 0xff007f,
          transparent: true,
          opacity: 0.9 - idx * 0.2,
        }),
    );
    const portalRings = portalRingGeos.map((g, idx) => {
      const m = new THREE.Mesh(g, portalRingMats[idx]);
      m.position.z = -idx * 26;
      portalGroup.add(m);
      return m;
    });
    portalGroup.position.set(0, 0, -28);
    scene.add(portalGroup);

    const vectorPreviewGroup = new THREE.Group();
    scene.add(vectorPreviewGroup);
    let vectorHandle: BuiltVectorModelHandle | null = null;
    let lastVectorSig = '';

    const planePreviewSystem = createPlane3dSystem(scene);
    const cityPreviewSystem = createCityFlythroughSystem(scene, 2);
    const doomMazePreviewSystem = createDoomMazeSystem(scene, 2);
    const cloudPreviewSystem = createCloudFlythroughSystem(scene);
    const spikeBallPreviewSystem = createSpikeBallSystem(scene);
    const robotDjPreviewSystem = createRobotDjSystem(scene);
    const retroPreviewSystem = createRetroEffectsSystem(scene);
    const modernPreviewSystem = createModernEffectsSystem(scene);
    const milkdropPreviewSystem = createMilkdropSystem(scene, undefined, { isPreview: true });
    const imageWarpPreviewSystem = createImageWarpSystem(scene, undefined, { isPreview: true });
    const neonArtPreviewSystem = createNeonArtSystem(scene, undefined, { isPreview: true });

    const segments: PreviewSegment[] = [];
    let autoIdx = 0;
    let manualIdx = 0;
    let lastSig = '';
    let cameraStep = 4;
    let wallRot = 0;
    let texScroll = 0;
    let elapsed = 0;
    let lastTs = performance.now();
    let raf = 0;
    const previewBeatTracker3d = createBeatSyncTracker();

    const pCenter = new THREE.Vector3();
    const pRight = new THREE.Vector3();
    const pUp = new THREE.Vector3();
    const pFwd = new THREE.Vector3();
    const lookCenter = new THREE.Vector3();
    const lookRight = new THREE.Vector3();
    const lookUp = new THREE.Vector3();
    const lookFwd = new THREE.Vector3();
    const basisMat = new THREE.Matrix4();

    const makeNextSegment = (
      mode: TunnelPathMode,
      straightLength: number,
      turnLength: number,
      turnDirection: number,
      turnAmount: number,
    ): PreviewSegment => {
      const prev = segments[segments.length - 1];
      const startStep = prev ? prev.endStep : 0;
      const startPos = new THREE.Vector3(0, 0, 0);
      const startRight = new THREE.Vector3(1, 0, 0);
      const startUp = new THREE.Vector3(0, 1, 0);
      const startForward = new THREE.Vector3(0, 0, -1);

      let startKappaR = 0;
      let startKappaU = 0;
      let wasCutMidTurn = false;

      if (prev) {
        evalPreviewSegmentPointAndFrame(
          prev,
          prev.endStep,
          startPos,
          startRight,
          startUp,
          startForward,
        );
        const prevKappa = evalPreviewLocalKappa(prev, prev.endStep);
        startKappaR = prevKappa.kR;
        startKappaU = prevKappa.kU;
        wasCutMidTurn =
          prev.kind === 'turn' && prev.endStep < prev.startStep + prev.evalLen - 0.05;
      } else {
        return {
          kind: 'straight',
          startStep: 0,
          endStep: mode === 'manual' ? Math.max(4, Math.min(12, straightLength * 0.4)) : 10,
          evalLen: mode === 'manual' ? Math.max(4, Math.min(12, straightLength * 0.4)) : 10,
          startPos,
          startRight,
          startUp,
          startForward,
          rotAxis: new THREE.Vector3(1, 0, 0),
          totalAngle: 0,
          blendIn: 0,
          blendOut: 0,
          kappaMax: 0,
          startKappaR: 0,
          startKappaU: 0,
          targetKappaR: 0,
          targetKappaU: 0,
          sampleCount: 0,
          samplePos: null,
          sampleForward: null,
          sampleUp: null,
        };
      }

      let kind: 'straight' | 'turn' = 'straight';
      let segLen = 20;
      const rotAxis = new THREE.Vector3(1, 0, 0);
      let totalAngle = 0;
      let blendIn = 0;
      let blendOut = 0;
      const hasStartKappa =
        Math.abs(startKappaR) > 1e-6 || Math.abs(startKappaU) > 1e-6;

      if (mode === 'manual') {
        const sLen = Math.max(0, straightLength);
        const tLen = Math.max(6, turnLength);
        const tAmt = THREE.MathUtils.clamp(turnAmount, 0.15, 4.0);
        const wantStraight =
          !wasCutMidTurn && sLen >= 1 && prev.kind !== 'straight' && manualIdx % 2 === 1;
        manualIdx = wantStraight ? 2 : 1;
        if (wantStraight) {
          kind = 'straight';
          segLen = sLen;
          if (hasStartKappa) {
            blendIn = Math.min(4.0, segLen * 0.4);
          }
        } else {
          kind = 'turn';
          segLen = wasCutMidTurn
            ? Math.max(6, Math.min(tLen, prev.startStep + prev.evalLen - startStep))
            : tLen;
          const rad = (turnDirection * Math.PI) / 180;
          const dirX = Math.sin(rad);
          const dirY = Math.cos(rad);
          rotAxis
            .set(0, 0, 0)
            .addScaledVector(startRight, dirY)
            .addScaledVector(startUp, -dirX)
            .normalize();
          if (hasStartKappa) {
            blendIn = Math.min(3.0, segLen * 0.35);
          } else if (sLen < 1) {
            blendIn = Math.min(10, segLen * 0.4);
          } else {
            blendIn = Math.min(12, segLen * 0.4);
          }
          blendOut = sLen < 1 ? 0 : Math.min(12, segLen * 0.4);
          const effLenEstimate = Math.max(0.001, segLen - 0.5 * blendIn - 0.5 * blendOut);
          totalAngle = Math.min(Math.PI * 1.5, segLen * 0.024 * tAmt, effLenEstimate * 0.45);
        }
      } else {
        const pattern = autoIdx % 6;
        autoIdx++;
        if (pattern === 0 || pattern === 3) {
          kind = 'straight';
          segLen = 20;
          if (hasStartKappa) {
            blendIn = Math.min(4.0, segLen * 0.3);
          }
        } else if (pattern === 1) {
          kind = 'turn';
          segLen = 28;
          rotAxis.copy(startRight).normalize(); // climb
          totalAngle = 0.48;
          blendIn = 10;
          blendOut = 10;
        } else if (pattern === 2) {
          kind = 'turn';
          segLen = 28;
          rotAxis.copy(startRight).negate().normalize(); // drop
          totalAngle = 0.52;
          blendIn = 10;
          blendOut = 10;
        } else if (pattern === 4) {
          kind = 'turn';
          segLen = 28;
          rotAxis.copy(startUp).normalize(); // left
          totalAngle = 0.65;
          blendIn = 10;
          blendOut = 10;
        } else {
          kind = 'turn';
          segLen = 28;
          rotAxis.copy(startUp).negate().normalize(); // right
          totalAngle = 0.65;
          blendIn = 10;
          blendOut = 10;
        }
      }

      const effLen = Math.max(0.001, segLen - 0.5 * blendIn - 0.5 * blendOut);
      const kappaMax = totalAngle / effLen;
      const seg: PreviewSegment = {
        kind,
        startStep,
        endStep: startStep + segLen,
        evalLen: segLen,
        startPos,
        startRight,
        startUp,
        startForward,
        rotAxis,
        totalAngle,
        blendIn,
        blendOut,
        kappaMax,
        startKappaR,
        startKappaU,
        targetKappaR: kappaMax * rotAxis.dot(startRight),
        targetKappaU: kappaMax * rotAxis.dot(startUp),
        sampleCount: 0,
        samplePos: null,
        sampleForward: null,
        sampleUp: null,
      };
      buildPreviewSegmentSamples(seg);
      return seg;
    };

    const makePrevSegment = (): PreviewSegment => {
      const first = segments[0];
      const segLen = 20;
      const startStep = first ? first.startStep - segLen : -segLen;
      const startRight = first ? first.startRight.clone() : new THREE.Vector3(1, 0, 0);
      const startUp = first ? first.startUp.clone() : new THREE.Vector3(0, 1, 0);
      const startForward = first ? first.startForward.clone() : new THREE.Vector3(0, 0, -1);
      const startPos = first
        ? first.startPos.clone().addScaledVector(startForward, -segLen * STEP_Z)
        : new THREE.Vector3(0, 0, segLen * STEP_Z);
      return {
        kind: 'straight',
        startStep,
        endStep: startStep + segLen,
        evalLen: segLen,
        startPos,
        startRight,
        startUp,
        startForward,
        rotAxis: new THREE.Vector3(1, 0, 0),
        totalAngle: 0,
        blendIn: 0,
        blendOut: 0,
        kappaMax: 0,
        startKappaR: 0,
        startKappaU: 0,
        targetKappaR: 0,
        targetKappaU: 0,
        sampleCount: 0,
        samplePos: null,
        sampleForward: null,
        sampleUp: null,
      };
    };

    const ensureSegmentsUpTo = (
      targetStep: number,
      mode: TunnelPathMode,
      straightLength: number,
      turnLength: number,
      turnDirection: number,
      turnAmount: number,
    ) => {
      while (segments.length === 0 || segments[segments.length - 1].endStep < targetStep) {
        segments.push(
          makeNextSegment(mode, straightLength, turnLength, turnDirection, turnAmount),
        );
      }
      while (segments[0].startStep > targetStep) {
        segments.unshift(makePrevSegment());
      }
      const minNeeded = Math.min(targetStep, cameraStep - 20);
      const maxNeeded = Math.max(targetStep, cameraStep + 55);
      while (segments.length > 6 && segments[0].endStep < minNeeded) {
        segments.shift();
      }
      while (segments.length > 6 && segments[segments.length - 1].startStep > maxNeeded) {
        segments.pop();
      }
    };

    const evalAtStep = (
      step: number,
      mode: TunnelPathMode,
      straightLength: number,
      turnLength: number,
      turnDirection: number,
      turnAmount: number,
    ) => {
      ensureSegmentsUpTo(step, mode, straightLength, turnLength, turnDirection, turnAmount);
      let seg = segments[segments.length - 1];
      for (let i = 0; i < segments.length; i++) {
        if (step <= segments[i].endStep) {
          seg = segments[i];
          break;
        }
      }
      evalPreviewSegmentPointAndFrame(seg, step, pCenter, pRight, pUp, pFwd);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const rawClip = clipRef.current;
      const engine = audioEngineRef.current;
      let metrics: AudioMetrics = {
        bassEnergy: 0.45 + 0.35 * Math.max(0, Math.sin(elapsed * 4.2)),
        midEnergy: 0.4 + 0.3 * Math.abs(Math.cos(elapsed * 3.1)),
        highEnergy: 0.35 + 0.35 * Math.abs(Math.sin(elapsed * 5.7)),
        overallEnergy: 0.4 + 0.3 * Math.abs(Math.sin(elapsed * 3.5)),
        rollingBassAvg: 0.4,
      };
      let hasLiveAudio = false;
      let localPct = (elapsed * 16) % 100;
      let fadeFactor = 1;
      let fadeInProgress = 1;
      let fadeOutProgress = 0;

      if (engine) {
        if (isPlayingRef.current) {
          metrics = engine.analyzeFrame();
          let pct = engine.getCurrentProgressPercent();
          if (pct !== null) {
            if (pct >= rawClip.end - 0.05 || pct < rawClip.start - 0.25) {
              engine.seekPercent(rawClip.start);
              pct = rawClip.start;
            }
            const span = Math.max(0.001, rawClip.end - rawClip.start);
            localPct = Math.max(0, Math.min(100, ((pct - rawClip.start) / span) * 100));
            const env = computePreviewFadeEnvelope(rawClip, pct);
            fadeFactor = env.fadeFactor;
            fadeInProgress = env.fadeInProgress;
            fadeOutProgress = env.fadeOutProgress;
          }
        } else {
          metrics = engine.getMetrics();
          const pct = engine.getCurrentProgressPercent() ?? rawClip.start;
          const span = Math.max(0.001, rawClip.end - rawClip.start);
          localPct = Math.max(0, Math.min(100, ((pct - rawClip.start) / span) * 100));
          const env = computePreviewFadeEnvelope(rawClip, pct);
          fadeFactor = env.fadeFactor;
          fadeInProgress = env.fadeInProgress;
          fadeOutProgress = env.fadeOutProgress;
        }
        hasLiveAudio = engine.getIsPlaying();
        if (!hasLiveAudio && isPlayingRef.current) {
          localPct = (elapsed * 16) % 100;
          const span = Math.max(0.001, rawClip.end - rawClip.start);
          const simPct = rawClip.start + (localPct / 100) * span;
          const env = computePreviewFadeEnvelope(rawClip, simPct);
          fadeFactor = env.fadeFactor;
          fadeInProgress = env.fadeInProgress;
          fadeOutProgress = env.fadeOutProgress;
        }
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
        }
      } else {
        const span = Math.max(0.001, rawClip.end - rawClip.start);
        const simPct = rawClip.start + (localPct / 100) * span;
        const env = computePreviewFadeEnvelope(rawClip, simPct);
        fadeFactor = env.fadeFactor;
        fadeInProgress = env.fadeInProgress;
        fadeOutProgress = env.fadeOutProgress;
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
        }
      }

      const lockedParamPct = selectedParamKfTimeRef.current;
      const lockedTunnelPct = selectedKfRef.current?.time;
      const effectiveLocalPct =
        !loopKfsRef.current && (lockedParamPct !== null || lockedTunnelPct !== undefined)
          ? (lockedParamPct ?? lockedTunnelPct ?? localPct)
          : localPct;
      if (!loopKfsRef.current && progressBarRef.current) {
        progressBarRef.current.style.width = `${effectiveLocalPct.toFixed(2)}%`;
      }

      const c = resolveAnimatedClip(rawClip, effectiveLocalPct / 100);
      syncPositionOverlay(c);

      const clipBeatSync = isClipBeatSynced(c);
      const previewBeatPulse3d =
        hasLiveAudio && engine
          ? engine.getBeatPulse()
          : isPlayingRef.current
            ? Math.pow(Math.max(0, 1 - ((elapsed * 2.1) % 1)), 2.2)
            : 0;
      const beatSyncState3d = previewBeatTracker3d.update(
        metrics,
        previewBeatPulse3d,
        dt,
        hasLiveAudio || isPlayingRef.current,
      );
      const rawMetrics = metrics;
      if (clipBeatSync && c.effectKey !== 'spikeBall') {
        metrics = applyBeatSyncMetrics(metrics, true, beatSyncState3d);
      }

      const defTunnel = defaultTunnelRef.current;
      const pal = THEME_PALETTES[c.theme ?? defaultThemeRef.current];
      const baseIntensity = c.intensity ?? 1.0;
      const intensity = baseIntensity * fadeFactor;
      const reactivity = c.reactivity ?? 1.0;
      const solid = c.solidTunnel ?? defTunnel.solidTunnel;
      const texStyle = c.tunnelTextureStyle ?? defTunnel.tunnelTextureStyle;
      const wallRotOn = c.tunnelWallRotation ?? defTunnel.tunnelWallRotation;
      const wallRotSpeed = c.tunnelWallRotationSpeed ?? defTunnel.tunnelWallRotationSpeed;
      const flightSpeed = c.tunnelFlightSpeed ?? 1.0;
      const scrollSpeed = c.tunnelScrollSpeed ?? 1.0;
      const roundness = c.tunnelRoundness ?? 0.35;
      const radiusMult = c.tunnelRadius !== undefined ? c.tunnelRadius / 7.5 : 1.0;
      const twistRate = c.tunnelTwistRate ?? 0;
      const tunnelDir = c.tunnelReverse ? -1 : 1;
      const ringDir = c.ringReverse ? -1 : 1;

      if (isPlayingRef.current) {
        elapsed += dt;
        const audioSpeedMult = hasLiveAudio ? 1 + metrics.bassEnergy * 0.45 * reactivity : 1;
        const travelMult =
          c.effectKey === 'tunnel'
            ? flightSpeed * tunnelDir * audioSpeedMult
            : c.effectKey === 'tunnelRings'
              ? flightSpeed * ringDir * audioSpeedMult
              : 1.0;
        cameraStep += dt * 7.5 * travelMult;
        if (wallRotOn) {
          wallRot =
            (wallRot + dt * wallRotSpeed * (c.effectKey === 'tunnel' ? tunnelDir : 1)) %
            (Math.PI * 2);
        }
        texScroll =
          (texScroll -
            dt *
              0.35 *
              (c.effectKey === 'tunnel' ? scrollSpeed * tunnelDir * audioSpeedMult : 1.0)) %
          2;
      }

      // Resolve path settings (selected keyframe, looping keyframes, or clip defaults)
      let pathMode: TunnelPathMode = c.tunnelPathMode ?? 'auto';
      let straightLen = c.tunnelStraightLength ?? 28;
      let turnLen = c.tunnelTurnLength ?? 36;
      let turnDir = c.tunnelTurnDirection ?? 0;
      let turnAmt = c.tunnelTurnAmount ?? 1.0;

      const kfs = c.tunnelPathKeyframes;
      if (kfs && kfs.length > 0) {
        if (loopKfsRef.current) {
          if (!engine && progressBarRef.current) {
            progressBarRef.current.style.width = `${localPct.toFixed(2)}%`;
          }
          const res = evaluateKeyframesAt(kfs, localPct);
          pathMode = res.mode;
          straightLen = res.straightLength;
          turnLen = res.turnLength;
          turnDir = res.turnDirection;
          turnAmt = res.turnAmount;
        } else if (selectedKfRef.current) {
          const kf = selectedKfRef.current;
          pathMode = kf.mode;
          straightLen = kf.straightLength;
          turnLen = kf.turnLength;
          turnDir = kf.turnDirection;
          turnAmt = kf.turnAmount;
        }
      }

      const sig = `${pathMode}|${straightLen.toFixed(2)}|${turnLen.toFixed(2)}|${turnDir.toFixed(1)}|${turnAmt.toFixed(3)}`;
      if (sig !== lastSig) {
        const prevMode = lastSig.split('|')[0];
        const previewModeChanged = prevMode !== '' && prevMode !== pathMode;
        lastSig = sig;
        const splitStep = cameraStep + 2.5;
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg.endStep >= splitStep) {
            if (!previewModeChanged && pathMode === 'manual' && seg.kind === 'straight' && straightLen >= 1) {
              seg.endStep = Math.max(
                splitStep,
                Math.min(seg.startStep + seg.evalLen, seg.startStep + straightLen),
              );
              segments.length = i + 1;
              manualIdx = 2;
            } else {
              seg.endStep = splitStep;
              segments.length = i + 1;
            }
            break;
          }
        }
        if (previewModeChanged) {
          manualIdx = 0;
        }
      }

      const isPortal = c.effectKey === 'warpPortals';
      const isVector = c.effectKey === 'vectorModels';
      const isPlane = c.effectKey === 'plane3d';
      const isCity = c.effectKey === 'cityFlythrough';
      const isDoomMaze = c.effectKey === 'doomMaze';
      const isCloud = c.effectKey === 'cloudFlythrough';
      const cityCompanion = isCity ? (c.cityCompanionEffect ?? 'none') : 'none';
      const isSpikeBall = c.effectKey === 'spikeBall';
      const isRobotDj = c.effectKey === 'robotDj';
      const isRetroEffect =
        c.effectKey === 'boingBall' ||
        c.effectKey === 'copperBars' ||
        c.effectKey === 'vectorBobs' ||
        c.effectKey === 'plasmaField' ||
        c.effectKey === 'glenzVectors';
      const isModernEffect =
        c.effectKey === 'laserBeams' ||
        c.effectKey === 'fractalCore' ||
        c.effectKey === 'particleSwarm' ||
        c.effectKey === 'teslaArcs';
      const isMilkdrop = c.effectKey === 'milkdrop';
      const isImageWarp = c.effectKey === 'imageWarp';
      const isNeonArt = c.effectKey === 'neonArt';
      const activeRingCount = Math.max(
        2,
        Math.min(RING_COUNT, Math.round(((c.ringCount ?? 52) / 52) * RING_COUNT)),
      );
      tunnelMesh.visible = c.effectKey === 'tunnel';
      const showPreviewRings =
        c.effectKey === 'tunnelRings' ||
        (c.effectKey === 'tunnel' && c.tunnelLightRings !== false);
      for (let i = 0; i < rings.length; i++) {
        rings[i].visible =
          showPreviewRings && (c.effectKey !== 'tunnelRings' || i < activeRingCount);
      }
      portalGroup.visible = isPortal;
      vectorPreviewGroup.visible = isVector || (isCity && cityCompanion === 'vectorModels');
      planePreviewSystem.group.visible = isPlane;
      cityPreviewSystem.group.visible = isCity;
      doomMazePreviewSystem.group.visible = isDoomMaze;
      cloudPreviewSystem.group.visible = isCloud || (isCity && Boolean(c.cityCloudSky));
      spikeBallPreviewSystem.group.visible =
        isSpikeBall || (isCity && cityCompanion === 'spikeBall');
      robotDjPreviewSystem.group.visible = isRobotDj;
      retroPreviewSystem.root.visible =
        isRetroEffect ||
        (isCity && (cityCompanion === 'boingBall' || cityCompanion === 'glenzVectors'));
      modernPreviewSystem.root.visible =
        isModernEffect ||
        (isCity &&
          (cityCompanion === 'fractalCore' ||
            cityCompanion === 'teslaArcs' ||
            cityCompanion === 'laserBeams'));
      milkdropPreviewSystem.group.visible = isMilkdrop;
      imageWarpPreviewSystem.group.visible = isImageWarp;
      neonArtPreviewSystem.group.visible = isNeonArt;

      if (!isCity && !isDoomMaze) {
        if (camera.far !== 700) {
          camera.far = 700;
          camera.updateProjectionMatrix();
        }
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(0x030308);
          scene.fog.density = 0.0055;
        }
      }

      if (isRetroEffect) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        camLight.position.set(3, 4, 4);
        camLight.color.setHex(pal.tunnelHex);
        retroPreviewSystem.update({
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          previewDistance: 10.5,
          boingBall: {
            enabled: c.effectKey === 'boingBall',
            style: c.boingStyle,
            scale: c.boingScale,
            bounceHeight: c.boingBounceHeight,
            speed: c.boingSpeed,
            spin: c.boingSpin,
            floorGrid: c.boingFloorGrid,
            primaryColor: c.boingPrimaryColor,
            accentColor: c.boingAccentColor,
            intensity,
            reactivity,
            beatSync: clipBeatSync,
            beatPulse: clipBeatSync ? beatSyncState3d.beatEnv : 0,
          },
          copperBars: {
            enabled: c.effectKey === 'copperBars',
            style: c.copperStyle,
            count: c.copperCount,
            speed: c.copperSpeed,
            spread: c.copperSpread,
            thickness: c.copperThickness,
            intensity,
            reactivity,
          },
          vectorBobs: {
            enabled: c.effectKey === 'vectorBobs',
            pattern: c.bobsPattern,
            customPath: c.bobsCustomPath,
            showPathLine: c.bobsShowPathLine,
            count: c.bobsCount,
            scale: c.bobsScale,
            speed: c.bobsSpeed,
            primaryColor: c.bobsPrimaryColor,
            accentColor: c.bobsAccentColor,
            intensity,
            reactivity,
          },
          plasmaField: {
            enabled: c.effectKey === 'plasmaField',
            style: c.plasmaStyle,
            scale: c.plasmaScale,
            size: c.plasmaSize,
            speed: c.plasmaSpeed,
            complexity: c.plasmaComplexity,
            distance: c.plasmaDistance,
            intensity,
            reactivity,
          },
          glenzVectors: {
            enabled: c.effectKey === 'glenzVectors',
            shape: c.glenzShape,
            morphShapes: c.glenzMorphShapes,
            morphSpeed: c.glenzMorphSpeed,
            count: c.glenzCount,
            bands: c.glenzBands,
            spread: c.glenzSpread,
            scale: c.glenzScale,
            spin: c.glenzSpin,
            opacity: c.glenzOpacity,
            primaryColor: c.glenzPrimaryColor,
            accentColor: c.glenzAccentColor,
            intensity,
            reactivity,
            triggerPulse: clipBeatSync ? beatSyncState3d.beatEnv * 0.72 : 0,
          },
        });
      } else if (isModernEffect) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        camLight.position.set(3, 4, 4);
        camLight.color.setHex(pal.tunnelHex);
        modernPreviewSystem.update({
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          previewDistance: 10.5,
          laserBeams: {
            enabled: c.effectKey === 'laserBeams',
            layout: c.laserLayout,
            direction: c.laserDirection,
            count: c.laserCount,
            nupCount: c.laserNupCount,
            bands: c.laserBands,
            nupSpread: c.laserNupSpread,
            speed: c.laserSpeed,
            spread: c.laserSpread,
            distance: c.laserDistance,
            posX: c.laserPosX,
            posY: c.laserPosY,
            primaryColor: c.laserPrimaryColor,
            accentColor: c.laserAccentColor,
            intensity,
            reactivity,
          },
          fractalCore: {
            enabled: c.effectKey === 'fractalCore',
            style: c.fractalStyle,
            count: c.fractalCount,
            bands: c.fractalBands,
            spread: c.fractalSpread,
            scale: c.fractalScale,
            morph: c.fractalMorph,
            spin: c.fractalSpin,
            primaryColor: c.fractalPrimaryColor,
            accentColor: c.fractalAccentColor,
            intensity,
            reactivity,
            triggerPulse: clipBeatSync ? beatSyncState3d.beatEnv * 0.72 : 0,
          },
          particleSwarm: {
            enabled: c.effectKey === 'particleSwarm',
            style: c.swarmStyle,
            density: c.swarmDensity,
            speed: c.swarmSpeed,
            spread: c.swarmSpread,
            size: c.swarmSize,
            primaryColor: c.swarmPrimaryColor,
            accentColor: c.swarmAccentColor,
            intensity: baseIntensity,
            reactivity,
            enterProgress: fadeInProgress,
            exitProgress: fadeOutProgress,
          },
          teslaArcs: {
            enabled: c.effectKey === 'teslaArcs',
            layout: c.teslaLayout,
            count: c.teslaCount,
            jitter: c.teslaJitter,
            speed: c.teslaSpeed,
            primaryColor: c.teslaPrimaryColor,
            accentColor: c.teslaAccentColor,
            intensity,
            reactivity,
          },
        });
      } else if (isMilkdrop) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        milkdropPreviewSystem.update({
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          audioEngine: engine,
          customPresets: customMilkdropPresetsRef.current,
          viewportWidth: previewWidth,
          viewportHeight: previewHeight,
          params: {
            enabled: true,
            presetId: c.milkdropPresetId,
            autoCycle: c.milkdropAutoCycle,
            cycleSeconds: c.milkdropCycleSeconds,
            blendSeconds: c.milkdropBlendSeconds,
            blendMode: c.milkdropBlendMode,
            scale: c.milkdropScale,
            distance: c.milkdropDistance,
            speed: c.milkdropSpeed,
            intensity,
            reactivity,
            triggerPulse: clipBeatSync ? beatSyncState3d.beatEnv * 0.72 : 0,
          },
        });
      } else if (isImageWarp) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        imageWarpPreviewSystem.update({
          camera,
          delta: dt,
          elapsed,
          metrics,
          palette: pal,
          reducedMotion: false,
          customImages: customFractalImagesRef.current,
          viewportWidth: previewWidth,
          viewportHeight: previewHeight,
          params: {
            enabled: true,
            imageId: c.imageWarpImageId,
            mode: c.imageWarpMode,
            colorMode: c.imageWarpColorMode,
            colorCycleSpeed: c.imageWarpColorCycleSpeed,
            kaleidoSegments: c.imageWarpKaleidoSegments,
            warpAmount: c.imageWarpWarpAmount,
            zoomSpeed: c.imageWarpZoomSpeed,
            spinSpeed: c.imageWarpSpinSpeed,
            beatRipple: c.imageWarpBeatRipple,
            rgbSplit: c.imageWarpRgbSplit,
            reliefHeight: c.imageWarpReliefHeight,
            reliefTilt: c.imageWarpReliefTilt,
            wireframe: c.imageWarpWireframe,
            blendMode: c.imageWarpBlendMode,
            lumaKey: c.imageWarpLumaKey,
            scale: c.imageWarpScale,
            distance: c.imageWarpDistance,
            autoCycle: c.imageWarpAutoCycle,
            beatSwitch: c.imageWarpBeatSwitch,
            cycleSeconds: c.imageWarpCycleSeconds,
            blendSeconds: c.imageWarpBlendSeconds,
            showcase: c.imageWarpShowcase,
            showcaseHold: c.imageWarpShowcaseHold,
            showcaseStepSeconds: c.imageWarpShowcaseStepSeconds,
            showcaseModes: c.imageWarpShowcaseModes,
            intensity,
            reactivity,
            triggerPulse: clipBeatSync ? beatSyncState3d.beatEnv * 0.72 : 0,
          },
        });
      } else if (isNeonArt) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        neonArtPreviewSystem.update({
          camera,
          delta: dt,
          elapsed,
          metrics,
          palette: pal,
          reducedMotion: false,
          viewportWidth: previewWidth,
          viewportHeight: previewHeight,
          params: {
            enabled: true,
            style: c.neonArtStyle,
            palette: c.neonArtPalette,
            speed: c.neonArtSpeed,
            complexity: c.neonArtComplexity,
            hdrGlow: c.neonArtHdrGlow,
            colorShift: c.neonArtColorShift,
            contrast: c.neonArtContrast,
            blendMode: c.neonArtBlendMode,
            scale: c.neonArtScale,
            distance: c.neonArtDistance,
            autoCycle: c.neonArtAutoCycle,
            cycleSeconds: c.neonArtCycleSeconds,
            blendSeconds: c.neonArtBlendSeconds,
            primaryColor: c.neonArtPrimaryColor,
            accentColor: c.neonArtAccentColor,
            intensity,
            reactivity,
            triggerPulse: clipBeatSync ? beatSyncState3d.beatEnv * 0.72 : 0,
          },
        });
      } else if (isSpikeBall) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        camLight.position.set(3, 4, 4);
        camLight.color.setHex(pal.tunnelHex);
        spikeBallPreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics: rawMetrics,
          frequencyData: hasLiveAudio && engine ? engine.getFrequencyData() : undefined,
          reducedMotion: false,
          palette: pal,
          style: c.spikeBallStyle,
          band: c.spikeBallBand,
          count: c.spikeBallCount,
          bands: c.spikeBallBands,
          spread: c.spikeBallSpread,
          scale: Math.max(0.3, Math.min(2.5, c.spikeBallScale ?? 1.0)),
          spikeHeight: c.spikeBallHeight,
          spikeDensity: c.spikeBallDensity,
          spinSpeed: c.spikeBallSpin,
          spinDirection: c.spikeBallSpinDir,
          spinMode: c.spikeBallSpinMode,
          distance: c.spikeBallDistance,
          posX: c.spikeBallPosX,
          posY: c.spikeBallPosY,
          primaryColor: c.spikeBallPrimaryColor,
          accentColor: c.spikeBallAccentColor,
          beatSync: clipBeatSync,
          beatPulse: clipBeatSync ? previewBeatPulse3d : 0,
          intensity,
          reactivity,
          previewDistance: 9.5 * (c.spikeBallDistance ?? 1.0),
        });
      } else if (isRobotDj) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -10);
        camLight.position.set(2.5, 4, 4);
        camLight.color.setHex(0xffffff);
        robotDjPreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics,
          frequencyData: hasLiveAudio && engine ? engine.getFrequencyData() : undefined,
          beatPulse: previewBeatPulse3d,
          reducedMotion: false,
          palette: pal,
          actionMode: c.robotDjAction,
          finish: c.robotDjFinish,
          cameraMode: c.robotDjCameraMode,
          orbitSpeed: c.robotDjOrbitSpeed,
          scale: c.robotDjScale,
          distance: c.robotDjDistance,
          posX: c.robotDjPosX,
          posY: c.robotDjPosY,
          showStage: c.robotDjShowStage,
          intensity,
          reactivity,
          previewDistance: 4.1 * (c.robotDjDistance ?? 1.0),
        });
      } else if (isCity) {
        const cityPreviewResult = cityPreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          style: c.cityStyle,
          flightMode: c.cityFlightMode,
          speed: c.citySpeed,
          density: c.cityDensity,
          buildingHeight: c.cityBuildingHeight,
          streetWidth: c.cityStreetWidth,
          audioPulse: c.cityAudioPulse,
          showTraffic: c.cityTraffic,
          trafficHand: c.cityTrafficHand,
          trafficDensity: c.cityTrafficDensity,
          trafficColorRandom: c.cityTrafficColorRandom,
          primaryColor: c.cityPrimaryColor,
          accentColor: c.cityAccentColor,
          turnBeats: c.cityTurnBeats,
          turnDirection: c.cityTurnDirection,
          pulseBeats: c.cityPulseBeats ?? (clipBeatSync ? 1 : undefined),
          reverse: c.cityReverse,
          beatPosition:
            hasLiveAudio && engine ? engine.getBeatPosition() : elapsed * (128 / 60),
          bpm: engine ? engine.getDetectedBpm() : 128,
          intensity: baseIntensity,
          reactivity,
          enterProgress: fadeInProgress,
          exitProgress: fadeOutProgress,
          renderOrder: 10,
        });
        camera.fov = cityPreviewResult.targetFov;
        camera.far = THREE.MathUtils.lerp(700, 3200, cityPreviewResult.spaceAltitudeFactor);
        camera.updateProjectionMatrix();
        if (scene.fog instanceof THREE.FogExp2) {
          const altFogScale = THREE.MathUtils.lerp(
            1.0,
            0.08,
            Math.pow(cityPreviewResult.spaceAltitudeFactor, 0.65),
          );
          scene.fog.density = 0.0055 * altFogScale;
        }
        const cityEdgeIntensity = baseIntensity * cityPreviewResult.edgeFadeFactor;
        if (c.cityCloudSky) {
          cloudPreviewSystem.update({
            enabled: true,
            camera,
            delta: dt,
            elapsed,
            metrics,
            reducedMotion: false,
            palette: pal,
            citySkyMode: true,
            cityGroundY: cityPreviewResult.groundY,
            sunElevation: 22,
            cityRenderOrder: 10,
            intensity: cityEdgeIntensity,
            reactivity,
          });
        }
        camLight.position.copy(camera.position);
        camLight.color.set(c.cityPrimaryColor ?? pal.tunnelHex);

        const cityGuide = cityPreviewSystem.getCityGuide();
        const compScale = c.cityCompanionScale ?? 1.0;
        const compDist = c.cityCompanionDistance ?? 1.0;

        if (cityCompanion === 'vectorModels') {
          const model = resolveVectorModel(
            c.cityCompanionModelId ?? 'preset-starfighter',
            customModelsRef.current,
          );
          const sig = `${model.id}|${JSON.stringify(model.parts)}|${JSON.stringify(model.groups ?? [])}|part|${c.cityPrimaryColor ?? ''}`;
          if (sig !== lastVectorSig) {
            lastVectorSig = sig;
            if (vectorHandle) {
              vectorPreviewGroup.remove(vectorHandle.root);
              vectorHandle.dispose();
              vectorHandle = null;
            }
            vectorHandle = buildCompositeVectorModel(model, {
              renderStyle: 'part',
              edgeColorOverride: c.cityPrimaryColor,
            });
            vectorPreviewGroup.add(vectorHandle.root);
          }
          const sway = Math.sin(elapsed * 0.95) * cityGuide.avenueHalfWidth * 0.35;
          const bob = 3.6 + Math.sin(elapsed * 1.45) * 1.1;
          cityGuide.sampleAhead(16 * compDist, sway, bob, pCenter, pFwd, pRight, pUp);
          vectorPreviewGroup.position.copy(pCenter);
          lookFwd.copy(pFwd).negate();
          basisMat.makeBasis(pRight, pUp, lookFwd);
          vectorPreviewGroup.quaternion.setFromRotationMatrix(basisMat);
          vectorPreviewGroup.rotateZ(-Math.cos(elapsed * 0.95) * 0.32);
          vectorPreviewGroup.scale.setScalar(compScale * 1.15);
        } else if (cityCompanion === 'spikeBall') {
          spikeBallPreviewSystem.update({
            enabled: true,
            camera,
            delta: dt,
            elapsed,
            metrics,
            frequencyData: hasLiveAudio && engine ? engine.getFrequencyData() : undefined,
            reducedMotion: false,
            palette: pal,
            scale: compScale,
            distance: compDist,
            primaryColor: c.cityPrimaryColor,
            accentColor: c.cityAccentColor,
            cityGuide,
            intensity,
            reactivity,
          });
        } else if (cityCompanion === 'boingBall' || cityCompanion === 'glenzVectors') {
          retroPreviewSystem.update({
            camera,
            delta: dt,
            elapsed,
            metrics,
            reducedMotion: false,
            palette: pal,
            cityGuide,
            boingBall: {
              enabled: cityCompanion === 'boingBall',
              scale: compScale,
              floorGrid: false,
              primaryColor: c.cityPrimaryColor,
              accentColor: c.cityAccentColor,
              intensity,
              reactivity,
            },
            copperBars: { enabled: false },
            vectorBobs: { enabled: false },
            plasmaField: { enabled: false },
            glenzVectors: {
              enabled: cityCompanion === 'glenzVectors',
              scale: compScale,
              primaryColor: c.cityPrimaryColor,
              accentColor: c.cityAccentColor,
              intensity,
              reactivity,
            },
          });
        } else if (
          cityCompanion === 'fractalCore' ||
          cityCompanion === 'teslaArcs' ||
          cityCompanion === 'laserBeams'
        ) {
          modernPreviewSystem.update({
            camera,
            delta: dt,
            elapsed,
            metrics,
            reducedMotion: false,
            palette: pal,
            cityGuide,
            fractalCore: {
              enabled: cityCompanion === 'fractalCore',
              scale: compScale,
              primaryColor: c.cityPrimaryColor,
              accentColor: c.cityAccentColor,
              intensity,
              reactivity,
            },
            particleSwarm: { enabled: false },
            teslaArcs: {
              enabled: cityCompanion === 'teslaArcs',
              primaryColor: c.cityPrimaryColor,
              accentColor: c.cityAccentColor,
              intensity,
              reactivity,
            },
            laserBeams: {
              enabled: cityCompanion === 'laserBeams',
              distance: compDist,
              primaryColor: c.cityPrimaryColor,
              accentColor: c.cityAccentColor,
              intensity,
              reactivity,
            },
          });
        }
      } else if (isDoomMaze) {
        const doomPreviewResult = doomMazePreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          isPlaying: hasLiveAudio || isPlayingRef.current,
          frequencyData: hasLiveAudio && engine ? engine.getMeterFrequencyData() : undefined,
          timeDomainData: hasLiveAudio && engine ? engine.getTimeDomainData() : undefined,
          leftTimeDomainData: hasLiveAudio && engine ? engine.getLeftTimeDomainData() : undefined,
          rightTimeDomainData: hasLiveAudio && engine ? engine.getRightTimeDomainData() : undefined,
          style: c.doomMazeStyle,
          speed: c.doomMazeSpeed,
          doorFrequency: c.doomMazeDoorFreq,
          roomRatio: c.doomMazeRoomRatio,
          outdoorRatio: c.doomMazeOutdoorRatio,
          headBob: c.doomMazeHeadBob,
          headBobEnabled: c.doomMazeHeadBobEnabled,
          headBobBeatSync: c.doomMazeHeadBobBeatSync,
          beatPosition:
            c.doomMazeHeadBobBeatSync ||
            (c.doomMazeWallLightMode && c.doomMazeWallLightMode !== 'steady')
              ? elapsed * 2.0
              : undefined,
          audioPulse: c.doomMazeAudioPulse,
          seed: c.doomMazeSeed,
          primaryColor: c.doomMazePrimaryColor,
          accentColor: c.doomMazeAccentColor,
          wallScreenFrequency: c.doomMazeWallScreenFreq,
          wallSpectrum: c.doomMazeWallSpectrum,
          wallVuMeters: c.doomMazeWallVu,
          wallWaveform: c.doomMazeWallWaveform,
          wallScroller: c.doomMazeWallScroller,
          wallScrollerText: c.doomMazeWallScrollerText,
          wallLightMode: c.doomMazeWallLightMode,
          wallLightRate: c.doomMazeWallLightRate,
          wallColorCycle: c.doomMazeWallColorCycle,
          wallColorCycleSpeed: c.doomMazeWallColorCycleSpeed,
          intensity,
          reactivity,
          renderOrder: 10,
        });
        camera.fov = doomPreviewResult.targetFov;
        camera.far = 700;
        camera.updateProjectionMatrix();
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(doomPreviewResult.fogColor);
          scene.fog.density = doomPreviewResult.fogDensity;
        }
        camLight.position.copy(camera.position);
        camLight.color.set(c.doomMazePrimaryColor ?? pal.tunnelHex);
      } else if (isPlane) {
        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -30);
        camLight.position.set(0, 4, 4);
        camLight.color.setHex(pal.tunnelHex);
        planePreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          style: c.planeStyle,
          mirror: c.planeMirror,
          elevation: c.planeElevation,
          tilt: c.planeTilt,
          speed: c.planeSpeed,
          reverse: c.planeReverse,
          distance: c.planeDistance,
          directionYaw: c.planeDirectionYaw,
          directionPitch: c.planeDirectionPitch,
          gridScale: c.planeGridScale,
          waveAmp: c.planeWaveAmp,
          waveFreq: c.planeWaveFreq,
          fillOpacity: c.planeFillOpacity,
          primaryColor: c.planePrimaryColor,
          accentColor: c.planeAccentColor,
          textureUrl: c.planeTextureUrl,
          textureMirror: c.planeTextureMirror,
          intensity,
          reactivity,
        });
      } else if (isCloud) {
        camera.fov = 65;
        camera.updateProjectionMatrix();
        if (c.cloudCitySkyLink) {
          // Gently pan around South (+Z) in mini-preview so the fixed Southern Sun sweeps across the sky
          const panYaw = Math.sin(elapsed * 0.45) * 0.85;
          camera.position.set(0, 6, 0);
          camera.lookAt(Math.sin(panYaw) * 20, 9, Math.cos(panYaw) * 20);
        } else {
          camera.position.set(0, 0, 0);
          camera.lookAt(0, 0, -10);
        }
        cloudPreviewSystem.update({
          enabled: true,
          camera,
          delta: dt,
          elapsed,
          metrics,
          reducedMotion: false,
          palette: pal,
          storminess: c.cloudStorminess,
          speed: c.cloudSpeed,
          density: c.cloudDensity,
          rain: c.cloudRain,
          lightning: c.cloudLightning,
          turbulence: c.cloudTurbulence,
          flightMode: c.cloudFlightMode,
          gapSeek: c.cloudGapSeek,
          cloudColor: c.cloudColor,
          lightningColor: c.cloudLightningColor,
          citySkyMode: Boolean(c.cloudCitySkyLink),
          cityGroundY: -18,
          sunElevation: c.cloudSunElevation ?? 22,
          intensity,
          reactivity,
        });
      } else if (isVector) {
        const model = resolveVectorModel(c.vectorModelId, customModelsRef.current);
        const rStyle = c.vectorRenderStyle ?? 'part';
        const sig = `${model.id}|${JSON.stringify(model.parts)}|${JSON.stringify(model.groups ?? [])}|${rStyle}|${c.vectorEdgeColor ?? ''}`;
        if (sig !== lastVectorSig) {
          lastVectorSig = sig;
          if (vectorHandle) {
            vectorPreviewGroup.remove(vectorHandle.root);
            vectorHandle.dispose();
            vectorHandle = null;
          }
          vectorHandle = buildCompositeVectorModel(model, {
            renderStyle: rStyle,
            edgeColorOverride: c.vectorEdgeColor,
          });
          vectorPreviewGroup.add(vectorHandle.root);
        }
        camera.position.set(0, 1.4, 5.2);
        camera.lookAt(0, 0, 0);
        camLight.position.set(2.5, 3.5, 5);
        camLight.color.setHex(pal.tunnelHex);
        const vSpeed = c.vectorSpeed ?? 1.0;
        const vPulse = hasLiveAudio ? 1 + metrics.bassEnergy * 0.2 * reactivity : 1;
        const vScale = Math.max(0.4, Math.min(1.8, (c.vectorScale ?? 1.0) * vPulse));
        vectorPreviewGroup.scale.setScalar(vScale * Math.max(0.1, Math.min(1.2, intensity)));
        vectorPreviewGroup.rotation.y = elapsed * 0.9 * vSpeed;
        vectorPreviewGroup.rotation.x = Math.sin(elapsed * 0.6 * vSpeed) * 0.22;
      } else if (isPortal) {
        const pScale = c.portalScale ?? 1.0;
        const pWaveAmp = c.portalWaveAmp ?? 1.0;
        const pWaveSpeed = c.portalWaveSpeed ?? 1.0;
        const pSpin = c.portalSpinSpeed ?? 1.0;
        const pFloat = c.portalFloatAmp ?? 1.0;

        camera.position.set(0, 0, 0);
        camera.lookAt(0, 0, -30);
        camLight.position.set(0, 0, 4);
        camLight.color.setHex(pal.tunnelHex);

        portalTubeMesh.material = solid ? portalSolidMat : portalWireMat;
        portalWireMat.color.setHex(pal.tunnelHex);
        portalWireMat.opacity = Math.min(1, 0.72 * intensity);
        if (texStyle === 'image') {
          const imgTex = tunnelImageCache.resolve(
            c.tunnelImageId,
            customFractalImagesRef.current,
            c.tunnelImageRepeatU ?? 8,
            c.tunnelImageRepeatV ?? 2,
            c.tunnelImageMirror ?? true,
          );
          if (lastPreviewPortalMap !== imgTex) {
            portalSolidMat.map = imgTex;
            portalSolidMat.emissiveMap = imgTex;
            portalSolidMat.metalness = 0.08;
            portalSolidMat.roughness = 0.72;
            portalSolidMat.needsUpdate = true;
            lastPreviewPortalMap = imgTex;
          }
          portalSolidMat.emissive.setHex(0xffffff);
          imgTex.offset.x = texScroll;
        } else {
          const procSet = texSets[texStyle];
          if (lastPreviewPortalMap !== procSet.albedo) {
            portalSolidMat.map = procSet.albedo;
            portalSolidMat.emissiveMap = procSet.emissive;
            portalSolidMat.metalness = 0.7;
            portalSolidMat.roughness = 0.45;
            portalSolidMat.needsUpdate = true;
            lastPreviewPortalMap = procSet.albedo;
          }
          portalSolidMat.emissive.setHex(pal.tunnelHex);
          procSet.albedo.offset.x = texScroll;
          procSet.emissive.offset.x = texScroll;
        }
        const portalBass = hasLiveAudio
          ? metrics.bassEnergy * 0.85
          : 0.35 * Math.sin(elapsed * 3.5);
        const portalImgBrightness = Math.max(0.2, Math.min(2.5, c.tunnelImageBrightness ?? 1.0));
        portalSolidMat.emissiveIntensity =
          texStyle === 'image'
            ? (0.85 + portalBass * 0.45 * reactivity) * portalImgBrightness * intensity
            : (1.15 + portalBass * reactivity) * intensity;

        portalGroup.position.set(
          Math.sin(elapsed * 0.9) * 2.4 * pFloat,
          Math.cos(elapsed * 0.7) * 1.6 * pFloat,
          -28,
        );
        portalGroup.scale.setScalar(pScale);
        portalGroup.rotation.z = elapsed * 0.45 * pSpin;
        for (let i = 0; i < portalRings.length; i++) {
          portalRings[i].rotation.z += dt * (i % 2 === 0 ? 1.1 : -1.4) * pSpin;
          const wobble =
            1 +
            0.08 *
              pWaveAmp *
              (hasLiveAudio
                ? (metrics.bassEnergy * 1.3 + Math.sin(elapsed * 3.2 * pWaveSpeed + i) * 0.4) *
                  reactivity
                : Math.sin(elapsed * 3.2 * pWaveSpeed + i));
          portalRings[i].scale.setScalar(wobble);
          portalRingMats[i].color.setHex(i % 2 === 0 ? pal.tunnelHex : pal.accentHex);
          portalRingMats[i].opacity = Math.min(1, (0.9 - i * 0.22) * intensity);
        }
      } else {
        // Position camera on preview tunnel centerline
        evalAtStep(cameraStep, pathMode, straightLen, turnLen, turnDir, turnAmt);
        const camPos = pCenter.clone();
        const camUp = pUp.clone();
        evalAtStep(cameraStep + 1.5, pathMode, straightLen, turnLen, turnDir, turnAmt);
        lookCenter.copy(pCenter);
        camera.position.copy(camPos);
        basisMat.lookAt(camPos, lookCenter, camUp);
        camera.quaternion.setFromRotationMatrix(basisMat);

        const tColorMode =
          c.tunnelColorMode ??
          (c.tunnelPrimaryColor || c.tunnelAccentColor || c.tunnelWallBaseColor
            ? 'custom'
            : 'theme');
        const tHueShiftDeg = c.tunnelHueShift ?? 0;
        const tHueTurns = tHueShiftDeg / 360;
        const tCycleSpeed = c.tunnelColorCycleSpeed ?? 1.0;

        const primaryCol =
          tColorMode === 'theme' && !c.tunnelPrimaryColor
            ? new THREE.Color(pal.tunnelHex)
            : c.tunnelPrimaryColor
              ? new THREE.Color(c.tunnelPrimaryColor)
              : new THREE.Color(pal.tunnelHex);
        const accentCol =
          tColorMode === 'theme' && !c.tunnelAccentColor
            ? new THREE.Color(pal.accentHex)
            : c.tunnelAccentColor
              ? new THREE.Color(c.tunnelAccentColor)
              : new THREE.Color(pal.accentHex);
        const wallBaseCol = c.tunnelWallBaseColor
          ? new THREE.Color(c.tunnelWallBaseColor)
          : new THREE.Color(0xffffff);

        if (Math.abs(tHueShiftDeg) > 0.01) {
          primaryCol.offsetHSL(tHueTurns, 0, 0);
          accentCol.offsetHSL(tHueTurns, 0, 0);
          if (c.tunnelWallBaseColor) {
            wallBaseCol.offsetHSL(tHueTurns, 0, 0);
          }
        }

        const previewTunnelBeat = hasLiveAudio
          ? metrics.bassEnergy * 0.9
          : 0.45 * Math.max(0, Math.sin(elapsed * 4.0));

        if (tColorMode === 'reactive') {
          const pulseMix = Math.max(0, Math.min(1, previewTunnelBeat * reactivity * 1.15));
          primaryCol.lerp(accentCol, pulseMix);
          previewColorUniforms.uColorMode.value = 0.0;
        } else if (tColorMode === 'gradient') {
          previewColorUniforms.uColorMode.value = 1.0;
          previewColorUniforms.uPrimaryColor.value.copy(primaryCol);
          previewColorUniforms.uAccentColor.value.copy(accentCol);
          previewColorUniforms.uColorPhase.value = (elapsed * 0.22 * tCycleSpeed) % 1000;
        } else if (tColorMode === 'rainbow') {
          const phase = (elapsed * 0.35 * tCycleSpeed) % 1000;
          previewColorUniforms.uColorMode.value = 2.0;
          previewColorUniforms.uColorPhase.value = phase;
          previewColorUniforms.uHueShift.value = tHueTurns;
          primaryCol.setHSL((((0.15 - phase + tHueTurns) % 1) + 1) % 1, 0.95, 0.55);
        } else {
          previewColorUniforms.uColorMode.value = 0.0;
        }

        camLight.position.copy(camPos);
        camLight.color.copy(primaryCol);

        const baseSegStep = Math.floor(cameraStep / SEG_STEP) * SEG_STEP - SEG_STEP * 3;
        const radius = 6.9 * radiusMult;

        if (c.effectKey === 'tunnel') {
          for (let i = 0; i <= TUBE_SEGS; i++) {
            const s = baseSegStep + i * SEG_STEP;
            evalAtStep(s, pathMode, straightLen, turnLen, turnDir, turnAmt);
            const twistAngle = wallRot + s * twistRate * 0.14;
            const cosR = Math.cos(twistAngle);
            const sinR = Math.sin(twistAngle);
            const rRx = pRight.x * cosR + pUp.x * sinR;
            const rRy = pRight.y * cosR + pUp.y * sinR;
            const rRz = pRight.z * cosR + pUp.z * sinR;
            const rUx = pUp.x * cosR - pRight.x * sinR;
            const rUy = pUp.y * cosR - pRight.y * sinR;
            const rUz = pUp.z * cosR - pRight.z * sinR;

            const uCoord = s / TUBE_SPAN;
            for (let j = 0; j <= RADIAL_SEGS; j++) {
              const theta = (j / RADIAL_SEGS) * Math.PI * 2;
              const sector = ((theta % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6;
              const hexScale = Math.cos(Math.PI / 6) / Math.max(0.25, Math.cos(sector));
              const radScale = hexScale + (1.0 - hexScale) * roundness;
              const cx = Math.cos(theta) * radScale;
              const cy = Math.sin(theta) * radScale;
              const vIdx = i * ringStride + j;
              const pOff = vIdx * 3;
              posArr[pOff] = pCenter.x + (rRx * cx + rUx * cy) * radius;
              posArr[pOff + 1] = pCenter.y + (rRy * cx + rUy * cy) * radius;
              posArr[pOff + 2] = pCenter.z + (rRz * cx + rUz * cy) * radius;

              normArr[pOff] = -(rRx * cx + rUx * cy);
              normArr[pOff + 1] = -(rRy * cx + rUy * cy);
              normArr[pOff + 2] = -(rRz * cx + rUz * cy);

              const uvOff = vIdx * 2;
              uvArr[uvOff] = uCoord;
              uvArr[uvOff + 1] = j / RADIAL_SEGS;
            }
          }
          posAttr.needsUpdate = true;
          normAttr.needsUpdate = true;
          uvAttr.needsUpdate = true;

          const isImgTunnel = texStyle === 'image';
          const imgBrightness = Math.max(0.2, Math.min(2.5, c.tunnelImageBrightness ?? 1.0));
          const emissiveGain = isImgTunnel
            ? (0.78 + previewTunnelBeat * 0.48 * reactivity) * imgBrightness * intensity
            : (1.0 + previewTunnelBeat * reactivity) * intensity;
          tunnelMesh.material = solid ? solidMat : wireMat;
          wireMat.color.copy(primaryCol);
          wireMat.opacity = Math.min(1, 0.72 * intensity);
          previewColorUniforms.uWindowStartU.value = baseSegStep / TUBE_SPAN;
          if (isImgTunnel) {
            const imgTex = tunnelImageCache.resolve(
              c.tunnelImageId,
              customFractalImagesRef.current,
              c.tunnelImageRepeatU ?? 8,
              c.tunnelImageRepeatV ?? 2,
              c.tunnelImageMirror ?? true,
            );
            if (lastPreviewSolidMap !== imgTex) {
              solidMat.map = imgTex;
              solidMat.emissiveMap = imgTex;
              solidMat.metalness = 0.08;
              solidMat.roughness = 0.72;
              solidMat.needsUpdate = true;
              lastPreviewSolidMap = imgTex;
            }
            solidMat.color.copy(wallBaseCol);
            if (tColorMode === 'theme' && !c.tunnelPrimaryColor) {
              solidMat.emissive.setHex(0xffffff);
            } else {
              solidMat.emissive.copy(primaryCol);
            }
            imgTex.offset.x = texScroll;
          } else {
            const procSet = texSets[texStyle];
            if (lastPreviewSolidMap !== procSet.albedo) {
              solidMat.map = procSet.albedo;
              solidMat.emissiveMap = procSet.emissive;
              solidMat.metalness = 0.7;
              solidMat.roughness = 0.45;
              solidMat.needsUpdate = true;
              lastPreviewSolidMap = procSet.albedo;
            }
            solidMat.color.copy(wallBaseCol);
            solidMat.emissive.copy(primaryCol);
            procSet.albedo.offset.x = texScroll;
            procSet.emissive.offset.x = texScroll;
          }
          solidMat.emissiveIntensity = emissiveGain;
          previewColorUniforms.uEmissiveGain.value = emissiveGain;
          solidMat.opacity = Math.min(0.98, 0.92 * intensity);
        }

        const resolveConcretePreviewShape = (
          s: TunnelRingShape,
        ): 'circle' | 'hex' | 'triangle' | 'diamond' =>
          s === 'auto' ? (roundness > 0.5 ? 'circle' : 'hex') : s;
        const activeMorphShapes = resolveRingMorphShapes(c.ringShape, c.ringMorphShapes);
        const rThick = c.ringThickness ?? 1.0;
        if (activeMorphShapes.length >= 2) {
          const morphSpeed = c.ringMorphSpeed ?? 1.0;
          const cyclePos = (elapsed * morphSpeed * 0.65) % activeMorphShapes.length;
          const idxA = Math.floor(cyclePos) % activeMorphShapes.length;
          const idxB = (idxA + 1) % activeMorphShapes.length;
          const rawT = cyclePos - Math.floor(cyclePos);
          const clampedT = Math.max(0, Math.min(1, (rawT - 0.12) / 0.76));
          const smoothT = clampedT * clampedT * (3 - 2 * clampedT);
          updatePreviewMorphRingGeo(
            resolveConcretePreviewShape(activeMorphShapes[idxA]),
            resolveConcretePreviewShape(activeMorphShapes[idxB]),
            smoothT,
            rThick,
          );
        } else {
          const singleShape = resolveConcretePreviewShape(activeMorphShapes[0] ?? 'auto');
          updatePreviewMorphRingGeo(singleShape, singleShape, 0, rThick);
        }
        const rWaveSpeed = (c.ringWaveSpeed ?? 1.0) * ringDir;
        const rColorMode = c.ringColorMode ?? 'alternating';
        const spacing = TUBE_SPAN / activeRingCount;
        const firstRingIdx = Math.floor((cameraStep - 2) / spacing);
        for (let i = 0; i < activeRingCount; i++) {
          const rIdx = firstRingIdx + i;
          const rStep = rIdx * spacing;
          evalAtStep(rStep, pathMode, straightLen, turnLen, turnDir, turnAmt);
          lookRight.copy(pRight);
          lookUp.copy(pUp);
          lookFwd.copy(pFwd).negate();
          basisMat.makeBasis(lookRight, lookUp, lookFwd);
          const ring = rings[i];
          ring.position.copy(pCenter);
          ring.quaternion.setFromRotationMatrix(basisMat);
          const audioRingPulse = hasLiveAudio
            ? (metrics.bassEnergy * 0.1 +
                metrics.midEnergy * 0.05 * Math.sin(rIdx * 0.6 + elapsed * 4.5 * rWaveSpeed)) *
              reactivity
            : 0.06 * Math.sin(rIdx * 0.6 + elapsed * 4.5 * rWaveSpeed) * reactivity;
          const pulseScale = radiusMult * (1 + audioRingPulse);
          ring.scale.setScalar(pulseScale);
          if (rColorMode === 'custom' && c.ringCustomColor) {
            ring.material.color.set(c.ringCustomColor);
          } else if (rColorMode === 'primary') {
            ring.material.color.copy(primaryCol);
          } else if (rColorMode === 'accent') {
            ring.material.color.copy(accentCol);
          } else {
            ring.material.color.copy(rIdx % 2 === 0 ? primaryCol : accentCol);
          }
          ring.material.opacity = Math.min(1, 0.78 * intensity);
        }
      }

      if (hasActiveClipPostFx(c.postFx)) {
        const isAdditiveLayer =
          c.effectKey === 'tunnelRings' ||
          c.effectKey === 'laserBeams' ||
          c.effectKey === 'particleSwarm' ||
          c.effectKey === 'teslaArcs' ||
          (c.effectKey === 'milkdrop' && c.milkdropBlendMode === 'additive') ||
          (c.effectKey === 'imageWarp' && c.imageWarpBlendMode === 'additive') ||
          (c.effectKey === 'neonArt' && c.neonArtBlendMode === 'additive');
        const savedBg = scene.background;
        renderer.setRenderTarget(null);
        renderer.setClearColor(0x03040d, 1);
        renderer.clear(true, true, true);
        scene.background = null;
        const previewDropFlash = Math.max(0, (metrics.bassEnergy - 0.65) * 2.2);
        clipPostFxComposer.renderIsolatedClip({
          postFx: c.postFx!,
          metrics,
          elapsed,
          reducedMotion: false,
          dropFlash: previewDropFlash,
          fadeFactor,
          additive: isAdditiveLayer,
          destination: null,
          renderClip: () => {
            renderer.render(scene, camera);
          },
        });
        scene.background = savedBg;
      } else {
        renderer.render(scene, camera);
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      clipPostFxComposer.dispose();
      tunnelGeo.dispose();
      wireMat.dispose();
      solidMat.dispose();
      previewMorphRingGeo.dispose();
      rings.forEach((r) => r.material.dispose());
      portalTubeGeo.dispose();
      portalWireMat.dispose();
      portalSolidMat.dispose();
      portalRingGeos.forEach((g) => g.dispose());
      portalRingMats.forEach((m) => m.dispose());
      if (vectorHandle) {
        vectorHandle.dispose();
        vectorHandle = null;
      }
      planePreviewSystem.dispose();
      cityPreviewSystem.dispose();
      doomMazePreviewSystem.dispose();
      cloudPreviewSystem.dispose();
      spikeBallPreviewSystem.dispose();
      robotDjPreviewSystem.dispose();
      retroPreviewSystem.dispose();
      modernPreviewSystem.dispose();
      milkdropPreviewSystem.dispose();
      imageWarpPreviewSystem.dispose();
      neonArtPreviewSystem.dispose();
      Object.values(texSets).forEach((s) => s.dispose());
      tunnelImageCache.dispose();
      renderer.dispose();
      host.innerHTML = '';
    };
  }, [isWebGlEffect, previewWidth, previewHeight]);

  const initialPosHud = resolvePreviewPositionHud(clip);

  return (
    <div className={containerClassName ? 'flex flex-col gap-1 shrink-0 w-full' : 'flex flex-col gap-1 shrink-0'}>
      <div
        className={
          containerClassName ??
          'relative w-[220px] sm:w-[240px] aspect-video rounded-xl overflow-hidden bg-slate-950 border border-cyan-500/35 shadow-lg'
        }
      >
        <div ref={hostRef} className="w-full h-full" />

        {initialPosHud && (
          <>
            <div
              ref={posGuideHRef}
              className="pointer-events-none absolute inset-x-0 h-px bg-cyan-300/25"
              style={{ top: `${(initialPosHud.normY * 100).toFixed(2)}%` }}
            />
            <div
              ref={posGuideVRef}
              className="pointer-events-none absolute inset-y-0 w-px bg-cyan-300/25"
              style={{ left: `${(initialPosHud.normX * 100).toFixed(2)}%` }}
            />
            <div
              ref={posDotRef}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-cyan-200/80 bg-cyan-400/25 shadow-[0_0_6px_rgba(34,211,238,0.6)]"
              style={{
                left: `${(initialPosHud.normX * 100).toFixed(2)}%`,
                top: `${(initialPosHud.normY * 100).toFixed(2)}%`,
              }}
            />
          </>
        )}

        <div className="pointer-events-none absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/75 border border-slate-700/70 text-[10px] font-medium text-cyan-200">
          {badgeLabel ?? `Preview · ${Math.round(clip.start)}%–${Math.round(clip.end)}%`}
        </div>

        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
          {hasKeyframes && (
            <button
              type="button"
              onClick={() => setLoopKeyframes((prev) => !prev)}
              title={
                loopKeyframes
                  ? 'Looping all keyframes (click to lock preview to selected keyframe)'
                  : 'Locked to selected keyframe (click to loop all keyframes)'
              }
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer backdrop-blur-xs ${
                loopKeyframes
                  ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100'
                  : 'bg-slate-950/80 border-slate-700/70 text-slate-300 hover:text-white'
              }`}
            >
              {loopKeyframes ? 'Loop KFs' : 'Selected KF'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsPlayingPreview((prev) => !prev)}
            aria-label={isPlayingPreview ? 'Pause mini preview' : 'Play mini preview'}
            title={isPlayingPreview ? 'Pause preview & audio' : 'Play preview & audio'}
            className="p-1 rounded bg-slate-950/80 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition cursor-pointer backdrop-blur-xs"
          >
            {isPlayingPreview ? (
              <Pause className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </div>

        {initialPosHud && (
          <div
            ref={posHudLabelRef}
            className="pointer-events-none absolute bottom-2 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700/70 text-[9px] font-mono-tabular font-medium text-cyan-100/95 backdrop-blur-xs"
          >
            {initialPosHud.label}
          </div>
        )}

        {(Boolean(audioEngine) || (hasKeyframes && loopKeyframes)) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-slate-900/80">
            <div
              ref={progressBarRef}
              className="h-full bg-cyan-400 transition-[width] duration-75"
              style={{ width: '0%' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
