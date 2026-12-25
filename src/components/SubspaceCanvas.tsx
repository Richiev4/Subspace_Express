import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  applyBeatSyncMetrics,
  createBeatSyncTracker,
  isClipBeatSynced,
} from '../audio/beatSyncMetrics';
import type { VideoExportSize } from '../export/VideoExporter';
import {
  createMilkyWayMaterial,
  createNebulaCloudTexture,
  WarpAberrationShader,
} from '../graphics/proceduralTextures';
import { createAmigaScrollerSystem } from '../graphics/amigaScrollerSystem';
import { createAudioMeterOverlaySystem } from '../graphics/audioMeterOverlaySystem';
import { createCityFlythroughSystem } from '../graphics/cityFlythroughSystem';
import { createDoomMazeSystem } from '../graphics/doomMazeSystem';
import { createCloudFlythroughSystem } from '../graphics/cloudFlythroughSystem';
import { createPlane3dSystem } from '../graphics/plane3dSystem';
import { createRetroEffectsSystem } from '../graphics/retroEffectsSystem';
import {
  createModernEffectsSystem,
  CrtGlitchShader,
} from '../graphics/modernEffectsSystem';
import { createSpikeBallSystem, type SpikeBallSystem } from '../graphics/spikeBallSystem';
import { createRobotDjSystem } from '../graphics/robotDjSystem';
import { createStarfieldSystem } from '../graphics/starfieldSystem';
import { createClipPostFxComposer } from '../graphics/clipPostFxComposer';
import { createTunnelSystem } from '../graphics/tunnelSystem';
import { createVectorModelSystem } from '../graphics/vectorModelSystem';
import { createMilkdropSystem } from '../graphics/milkdropSystem';
import { createImageWarpSystem } from '../graphics/imageWarpSystem';
import { createNeonArtSystem } from '../graphics/neonArtSystem';
import {
  computeNupSlotOffset,
  DEFAULT_EFFECT_LAYER_ORDER,
  DEFAULT_EFFECT_SENSITIVITY,
  getDefaultEffectMarkerTriggerAction,
  hasActiveClipPostFx,
  MAX_NUP_INSTANCES,
  resolveActiveEnvironment,
  resolveAnimatedClip,
  resolveInstanceBands,
  resolveInstanceNumbers,
  resolveMotionAngles,
  resolveScrollerText,
  resolveStreakCustomColors,
  THEME_PALETTES,
  type AudioBandAssignment,
  type AudioCueMarker,
  type ClipPostFxSettings,
  type CustomFractalImage,
  type CustomMilkdropPreset,
  type EffectLayerKey,
  type EffectLayerOverridesMap,
  type EnvironmentSettingsMap,
  type GpuProfile,
  type JourneyMode,
  type ShockwaveShape,
  type TimelineEffectClip,
  type TimelineTrack,
  type VectorModelDefinition,
  type VisualCueMode,
  type VisualEffectsConfig,
  type VisualState,
} from '../types/visualizer';

interface SubspaceCanvasProps {
  audioEngine: AudioEngine;
  trackTitle?: string;
  journeyMode: JourneyMode;
  environmentSettings: EnvironmentSettingsMap;
  cueMode: VisualCueMode;
  tracks: TimelineTrack[];
  effectClips: TimelineEffectClip[];
  audioMarkers?: AudioCueMarker[];
  customVectorModels?: VectorModelDefinition[];
  customMilkdropPresets?: CustomMilkdropPreset[];
  customFractalImages?: CustomFractalImage[];
  gpuProfile: GpuProfile;
  spectrumCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  exportResolution?: VideoExportSize | null;
  paused?: boolean;
}

interface NebulaCloudSprite {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  dirX: number;
  dirY: number;
  dirZ: number;
  radius: number;
  baseScale: number;
  driftPhase: number;
  colorSlot: 0 | 1 | 2;
}

interface ShockwavePulse {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
  spinAngle: number;
  reverse: boolean;
  slotIndex: number;
  offsetX: number;
  offsetY: number;
  scaleFactor: number;
}

function createStarRingGeometry(
  points: number,
  outerRadius: number,
  innerStarRadius: number,
  thickness: number,
): THREE.ShapeGeometry {
  const buildStarPath = (scale: number): THREE.Vector2[] => {
    const pts: THREE.Vector2[] = [];
    const total = points * 2;
    for (let i = 0; i < total; i++) {
      const r = (i % 2 === 0 ? outerRadius : innerStarRadius) * scale;
      const angle = (i / total) * Math.PI * 2 + Math.PI / 2;
      pts.push(new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r));
    }
    return pts;
  };
  const outer = new THREE.Shape(buildStarPath(1));
  const holePts = buildStarPath(Math.max(0.2, 1 - thickness));
  holePts.reverse();
  outer.holes.push(new THREE.Path(holePts));
  return new THREE.ShapeGeometry(outer);
}

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpVecD = new THREE.Vector3();

function computeClipFadeEnvelope(clip: TimelineEffectClip, pct: number): {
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

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function SubspaceCanvas({
  audioEngine,
  trackTitle,
  journeyMode,
  environmentSettings,
  cueMode,
  tracks,
  effectClips,
  audioMarkers = [],
  customVectorModels = [],
  customMilkdropPresets = [],
  customFractalImages = [],
  gpuProfile,
  spectrumCanvasRef,
  canvasRef,
  exportResolution = null,
  paused = false,
}: SubspaceCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const trackTitleRef = useRef<string | undefined>(trackTitle);
  const journeyModeRef = useRef<JourneyMode>(journeyMode);
  const environmentSettingsRef = useRef<EnvironmentSettingsMap>(environmentSettings);
  const cueModeRef = useRef<VisualCueMode>(cueMode);
  const tracksRef = useRef<TimelineTrack[]>(tracks);
  const effectClipsRef = useRef<TimelineEffectClip[]>(effectClips);
  const audioMarkersRef = useRef<AudioCueMarker[]>(audioMarkers);
  const customVectorModelsRef = useRef<VectorModelDefinition[]>(customVectorModels);
  const customMilkdropPresetsRef = useRef<CustomMilkdropPreset[]>(customMilkdropPresets);
  const customFractalImagesRef = useRef<CustomFractalImage[]>(customFractalImages);
  const gpuProfileRef = useRef<GpuProfile>(gpuProfile);
  const audioEngineRef = useRef<AudioEngine>(audioEngine);
  const canvasRefProp = useRef(canvasRef);
  canvasRefProp.current = canvasRef;
  const exportResolutionRef = useRef<VideoExportSize | null>(exportResolution);
  const applyViewportSizeRef = useRef<((target: VideoExportSize | null) => void) | null>(null);
  const pausedRef = useRef<boolean>(paused);
  const suspendLoopRef = useRef<(() => void) | null>(null);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const [webglStatus, setWebglStatus] = useState<'ok' | 'lost' | 'unavailable'>('ok');

  useEffect(() => {
    trackTitleRef.current = trackTitle;
  }, [trackTitle]);

  useEffect(() => {
    journeyModeRef.current = journeyMode;
  }, [journeyMode]);

  useEffect(() => {
    environmentSettingsRef.current = environmentSettings;
  }, [environmentSettings]);

  useEffect(() => {
    cueModeRef.current = cueMode;
  }, [cueMode]);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    effectClipsRef.current = effectClips;
  }, [effectClips]);

  useEffect(() => {
    audioMarkersRef.current = audioMarkers;
  }, [audioMarkers]);

  useEffect(() => {
    customVectorModelsRef.current = customVectorModels;
  }, [customVectorModels]);

  useEffect(() => {
    customMilkdropPresetsRef.current = customMilkdropPresets;
  }, [customMilkdropPresets]);

  useEffect(() => {
    customFractalImagesRef.current = customFractalImages;
  }, [customFractalImages]);

  useEffect(() => {
    gpuProfileRef.current = gpuProfile;
  }, [gpuProfile]);

  useEffect(() => {
    audioEngineRef.current = audioEngine;
  }, [audioEngine]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      suspendLoopRef.current?.();
    } else {
      resumeLoopRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    exportResolutionRef.current = exportResolution;
    applyViewportSizeRef.current?.(exportResolution);
  }, [exportResolution]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = gpuProfileRef.current.isSoftware || detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglStatus('unavailable');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const domElement = renderer.domElement;
    domElement.style.display = 'block';
    domElement.style.width = '100%';
    domElement.style.height = '100%';
    domElement.style.objectFit = 'contain';
    container.appendChild(domElement);
    if (canvasRefProp.current) {
      canvasRefProp.current.current = domElement;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030308);
    scene.fog = new THREE.FogExp2(0x030308, 0.0085);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xa5f3fc, 0x160f30, 0.85);
    scene.add(hemiLight);
    const cameraLight = new THREE.PointLight(0xffffff, 2.6, 110, 1.35);
    scene.add(cameraLight);

    const camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.1,
      1400,
    );
    camera.position.set(0, 0, 0);

    // 1. Separate Tunnel System
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const tunnelSystem = createTunnelSystem(
      scene,
      maxAnisotropy,
      environmentSettingsRef.current.tunnel.effects,
      environmentSettingsRef.current.universe.effects,
    );

    // 2. Separate 3D Starfield System
    const starfieldSystem = createStarfieldSystem(scene, !isSoftwareGl);

    // 2a. 3D Composite Vector Model System
    const vectorModelSystem = createVectorModelSystem(scene);

    // 2a-bis. 3D Horizon Plane System
    const plane3dSystem = createPlane3dSystem(scene);

    // 2a-bis2. 3D Procedural City Flythrough System
    const cityFlythroughSystem = createCityFlythroughSystem(scene, maxAnisotropy);

    // 2a-bis2b. 3D Doom Labyrinth Maze System
    const doomMazeSystem = createDoomMazeSystem(scene, maxAnisotropy);

    // 2a-bis3. 3D Cloud & Storm Flythrough System
    const cloudFlythroughSystem = createCloudFlythroughSystem(scene);

    // 2a-ter. Audio-Reactive 3D Spike Ball System Pool (supports multiple overlapping clips)
    const spikeBallPool: SpikeBallSystem[] = [createSpikeBallSystem(scene)];
    const robotDjSystem = createRobotDjSystem(scene);
    const _savedOrbitCamPos = new THREE.Vector3();
    const _savedOrbitCamQuat = new THREE.Quaternion();
    const beatSyncTracker = createBeatSyncTracker();

    // 2a-quater. Retro Amiga & Modern Demoscene 3D Effect Systems
    const retroEffectsSystem = createRetroEffectsSystem(scene);
    const modernEffectsSystem = createModernEffectsSystem(scene);
    const milkdropSystem = createMilkdropSystem(scene, gpuProfileRef.current);
    const imageWarpSystem = createImageWarpSystem(scene, gpuProfileRef.current);
    const neonArtSystem = createNeonArtSystem(scene, gpuProfileRef.current);

    // 2b. Modern Hi-Res Amiga Demo Scroller & Audio Meter Overlays
    const initPixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    const amigaScrollerSystem = createAmigaScrollerSystem(
      Math.round(window.innerWidth * initPixelRatio),
      Math.round(window.innerHeight * initPixelRatio),
    );
    const audioMeterOverlaySystem = createAudioMeterOverlaySystem(
      Math.round(window.innerWidth * initPixelRatio),
      Math.round(window.innerHeight * initPixelRatio),
    );

    // 3. Cosmic Milky Way Galactic Sky-Sphere
    const milkyWayGeo = new THREE.SphereGeometry(980, 48, 32);
    const milkyWayMat = createMilkyWayMaterial();
    const milkyWayMesh = new THREE.Mesh(milkyWayGeo, milkyWayMat);
    milkyWayMesh.frustumCulled = false;
    milkyWayMesh.renderOrder = -10;
    milkyWayMesh.visible = environmentSettingsRef.current.tunnel.effects.milkyWaySky;
    scene.add(milkyWayMesh);

    // 4. Volumetric Nebula Clouds
    const nebulaCloudTex = createNebulaCloudTexture();
    const nebulaGroup = new THREE.Group();
    scene.add(nebulaGroup);
    const nebulaClouds: NebulaCloudSprite[] = [];
    for (let i = 0; i < 24; i++) {
      const material = new THREE.SpriteMaterial({
        map: nebulaCloudTex,
        color: 0x00f0ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const sprite = new THREE.Sprite(material);
      const scale = 85 + Math.random() * 110;
      sprite.scale.set(scale, scale, 1);
      nebulaGroup.add(sprite);
      const y = 1 - ((i + 0.5) / 24) * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      const phi = i * 2.399963229728653 + (Math.random() - 0.5) * 0.4;
      nebulaClouds.push({
        sprite,
        material,
        dirX: Math.cos(phi) * radial,
        dirY: y,
        dirZ: Math.sin(phi) * radial,
        radius: 145 + Math.random() * 195,
        baseScale: scale,
        driftPhase: Math.random() * Math.PI * 2,
        colorSlot: (i % 3) as 0 | 1 | 2,
      });
    }

    const positionNebulaClouds = () => {
      const basis = tunnelSystem.getSpaceBasis();
      for (let i = 0; i < nebulaClouds.length; i++) {
        const c = nebulaClouds[i];
        c.sprite.position
          .copy(basis.center)
          .addScaledVector(basis.right, c.dirX * c.radius)
          .addScaledVector(basis.up, c.dirY * c.radius)
          .addScaledVector(basis.forward, c.dirZ * c.radius);
      }
    };
    const preserveForwardNebulaClouds = () => {
      const basis = tunnelSystem.getSpaceBasis();
      camera.getWorldDirection(_tmpVecB);
      _tmpVecC.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      _tmpVecD.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      for (let i = 0; i < nebulaClouds.length; i++) {
        const c = nebulaClouds[i];
        _tmpVecA.copy(c.sprite.position).sub(camera.position);
        const forwardDot = _tmpVecA.dot(_tmpVecB);
        const distFromCenter = c.sprite.position.distanceTo(basis.center);
        if (forwardDot < -40 || distFromCenter > 520) {
          const forwardAngle = Math.random() * Math.PI * 2;
          const coneSpread = Math.random() * 180;
          const forwardDist = 220 + Math.random() * 190;
          c.sprite.position
            .copy(camera.position)
            .addScaledVector(_tmpVecB, forwardDist)
            .addScaledVector(_tmpVecC, Math.cos(forwardAngle) * coneSpread)
            .addScaledVector(_tmpVecD, Math.sin(forwardAngle) * coneSpread);
        }
      }
    };
    positionNebulaClouds();
    nebulaGroup.visible = false;

    // 5. Bass Shockwave Pulse Ring Pool
    const shockwaveGeoCache = new Map<string, THREE.BufferGeometry>();
    const getShockwaveGeometry = (
      shape: ShockwaveShape,
      thickness = 1.0,
    ): THREE.BufferGeometry => {
      const qThick = Math.max(0.3, Math.min(3.0, Math.round(thickness * 10) / 10));
      const key = `${shape}|${qThick.toFixed(1)}`;
      const cached = shockwaveGeoCache.get(key);
      if (cached) return cached;
      let geo: THREE.BufferGeometry;
      if (shape === 'triangle') {
        geo = new THREE.RingGeometry(
          Math.max(0.15, Math.min(0.95, 1 - 0.18 * qThick)),
          1.0,
          3,
          1,
          Math.PI / 2,
        );
      } else if (shape === 'diamond') {
        geo = new THREE.RingGeometry(
          Math.max(0.15, Math.min(0.95, 1 - 0.17 * qThick)),
          1.0,
          4,
          1,
          Math.PI / 4,
        );
      } else if (shape === 'hexagon') {
        geo = new THREE.RingGeometry(
          Math.max(0.15, Math.min(0.95, 1 - 0.16 * qThick)),
          1.0,
          6,
        );
      } else if (shape === 'star') {
        geo = createStarRingGeometry(
          5,
          1.0,
          0.56,
          Math.max(0.05, Math.min(0.65, 0.18 * qThick)),
        );
      } else {
        geo = new THREE.RingGeometry(
          Math.max(0.15, Math.min(0.95, 1 - 0.16 * qThick)),
          1.0,
          48,
        );
      }
      shockwaveGeoCache.set(key, geo);
      return geo;
    };
    const defaultShockRingGeo = getShockwaveGeometry('ring', 1.0);
    const shockwaves: ShockwavePulse[] = [];
    const SHOCKWAVE_POOL_SIZE = MAX_NUP_INSTANCES * 4;
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(defaultShockRingGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      shockwaves.push({
        mesh,
        material,
        active: false,
        age: 0,
        maxAge: 0.9,
        origin: new THREE.Vector3(),
        forward: new THREE.Vector3(0, 0, -1),
        spinAngle: 0,
        reverse: false,
        slotIndex: 0,
        offsetX: 0,
        offsetY: 0,
        scaleFactor: 1,
      });
    }
    const shockwaveCooldowns = new Float32Array(MAX_NUP_INSTANCES);

    // 6. Speed Lines / Cosmic Dust Streaks
    const streakCount = 320;
    const streakGeo = new THREE.BufferGeometry();
    const streakPos = new Float32Array(streakCount * 6);
    const streakColors = new Float32Array(streakCount * 6);
    for (let i = 0; i < streakCount; i++) {
      const x = (Math.random() - 0.5) * 44;
      const y = (Math.random() - 0.5) * 44;
      const z = -Math.random() * 280;
      streakPos[i * 6] = x;
      streakPos[i * 6 + 1] = y;
      streakPos[i * 6 + 2] = z;
      streakPos[i * 6 + 3] = x;
      streakPos[i * 6 + 4] = y;
      streakPos[i * 6 + 5] = z - 7;
      for (let k = 0; k < 6; k++) {
        streakColors[i * 6 + k] = 1;
      }
    }
    const streakPosAttr = new THREE.BufferAttribute(streakPos, 3);
    const streakColorAttr = new THREE.BufferAttribute(streakColors, 3);
    streakGeo.setAttribute('position', streakPosAttr);
    streakGeo.setAttribute('color', streakColorAttr);
    const streakMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      vertexColors: true,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    let lastStreakColorSig = 'solid-white';
    let prevStreakDirSig = '0|0';
    const speedStreaks = new THREE.LineSegments(streakGeo, streakMat);
    scene.add(speedStreaks);

    // 7. Post-Processing Pipeline (Bloom + Radial Warp Chromatic Aberration)
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomResolution = new THREE.Vector2(
      isSoftwareGl ? Math.max(1, Math.floor(window.innerWidth / 2)) : window.innerWidth,
      isSoftwareGl ? Math.max(1, Math.floor(window.innerHeight / 2)) : window.innerHeight,
    );
    const bloomPass = new UnrealBloomPass(bloomResolution, 0.45, 0.38, 0.76);
    bloomPass.enabled = environmentSettingsRef.current.tunnel.effects.bloomGlow;
    composer.addPass(bloomPass);

    const warpPass = new ShaderPass(WarpAberrationShader);
    warpPass.enabled = environmentSettingsRef.current.tunnel.effects.warpAberration;
    composer.addPass(warpPass);

    const crtGlitchPass = new ShaderPass(CrtGlitchShader);
    crtGlitchPass.enabled = environmentSettingsRef.current.tunnel.effects.crtGlitch;
    composer.addPass(crtGlitchPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    const clipPostFxComposer = createClipPostFxComposer(renderer, isSoftwareGl);
    const shockwaveMeshes: THREE.Object3D[] = shockwaves.map((s) => s.mesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setWebglStatus('lost');
    };
    const handleContextRestored = () => {
      setWebglStatus('ok');
    };
    domElement.addEventListener('webglcontextlost', handleContextLost);
    domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const applyViewportSize = (targetSize: VideoExportSize | null) => {
      const width = targetSize ? targetSize.width : window.innerWidth;
      const height = targetSize ? targetSize.height : window.innerHeight;
      const pixelRatio = targetSize
        ? 1
        : isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio, 2);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloomPass.resolution.set(
        isSoftwareGl && !targetSize ? Math.max(1, Math.floor(width / 2)) : width,
        isSoftwareGl && !targetSize ? Math.max(1, Math.floor(height / 2)) : height,
      );
      amigaScrollerSystem.resize(
        Math.round(width * pixelRatio),
        Math.round(height * pixelRatio),
      );
      audioMeterOverlaySystem.resize(
        Math.round(width * pixelRatio),
        Math.round(height * pixelRatio),
      );
      clipPostFxComposer.resize(width, height, pixelRatio);
    };
    applyViewportSizeRef.current = applyViewportSize;
    if (exportResolutionRef.current) {
      applyViewportSize(exportResolutionRef.current);
    }

    const handleResize = () => {
      applyViewportSize(exportResolutionRef.current);
      if (pausedRef.current && !isDisposed) {
        tick(true);
      }
    };
    window.addEventListener('resize', handleResize);

    const timer = new THREE.Timer();
    timer.connect(document);
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frameId = 0;
    let isDisposed = false;
    let loopActive = false;
    let hasRenderedInitialFrame = false;
    let needsTimerSync = false;
    let activeElapsed = 0;
    let contextLost = false;
    let prevVisualState: VisualState = 'BREAKDOWN';
    let prevJourneyMode: JourneyMode = journeyModeRef.current;
    let stateProgress = 1.0;
    let starfieldCruiseActive = journeyModeRef.current === 'starfield';
    let starfieldWeight = starfieldCruiseActive ? 1.0 : 0.0;
    let smoothedMilkyWayEnergy = 0;
    let milkyWayElapsed = 0;
    let renderFrameCounter = 0;
    const layerOrderMap: Record<EffectLayerKey, number> = {
      milkyWaySky: 10,
      nebulaClouds: 20,
      starfield: 30,
      milkdrop: 31,
      imageWarp: 31.5,
      neonArt: 31.8,
      plasmaField: 32,
      plane3d: 35,
      cloudFlythrough: 36,
      cityFlythrough: 38,
      doomMaze: 39,
      tunnel: 40,
      tunnelRings: 50,
      copperBars: 55,
      laserBeams: 58,
      warpPortals: 60,
      particleSwarm: 61,
      vectorBobs: 63,
      glenzVectors: 64,
      boingBall: 64.5,
      vectorModels: 65,
      fractalCore: 65.5,
      robotDj: 65.8,
      spikeBall: 66,
      teslaArcs: 68,
      speedStreaks: 70,
      bassShockwaves: 80,
      bloomGlow: 90,
      warpAberration: 100,
      crtGlitch: 102,
      waveformAnalyzer: 104,
      spectrumAnalyzer: 106,
      vuMeters: 108,
      amigaScroller: 110,
    };

    const onContextLostFlag = () => {
      contextLost = true;
    };
    const onContextRestoredFlag = () => {
      contextLost = false;
    };
    domElement.addEventListener('webglcontextlost', onContextLostFlag);
    domElement.addEventListener('webglcontextrestored', onContextRestoredFlag);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed || pausedRef.current) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const clearMiniSpectrum = () => {
      const specCanvas = spectrumCanvasRef.current;
      if (!specCanvas) return;
      const ctx2d = specCanvas.getContext('2d');
      ctx2d?.clearRect(0, 0, specCanvas.width, specCanvas.height);
    };

    const drawMiniSpectrum = (paletteStart: string, paletteEnd: string) => {
      const specCanvas = spectrumCanvasRef.current;
      if (!specCanvas) return;
      const ctx2d = specCanvas.getContext('2d');
      if (!ctx2d) return;

      ctx2d.clearRect(0, 0, specCanvas.width, specCanvas.height);
      const engine = audioEngineRef.current;
      if (!engine.getIsPlaying()) return;

      const freqData = engine.getMeterFrequencyData();
      const barCount = 20;
      const barWidth = specCanvas.width / barCount;
      const gradient = ctx2d.createLinearGradient(0, specCanvas.height, 0, 0);
      gradient.addColorStop(0, paletteStart);
      gradient.addColorStop(1, paletteEnd);
      ctx2d.fillStyle = gradient;

      const maxBin = Math.max(16, Math.round(freqData.length * 0.58));
      for (let i = 0; i < barCount; i++) {
        const b0 = Math.floor(Math.pow(maxBin, i / barCount));
        const b1 = Math.max(b0 + 1, Math.ceil(Math.pow(maxBin, (i + 1) / barCount)));
        let peak = 0;
        for (let b = b0; b < Math.min(freqData.length, b1); b++) {
          if (freqData[b] > peak) peak = freqData[b];
        }
        const gated = Math.max(0, (peak / 255 - 0.08) / 0.92);
        const val = Math.min(1, Math.pow(gated, 1.15) * (0.95 + (i / barCount) * 0.45));
        const h = val * specCanvas.height;
        ctx2d.fillRect(i * barWidth, specCanvas.height - h, barWidth - 1.5, h);
      }
    };

    let prevMarkerPct: number | null = null;
    let prevScrollerTrackPct: number | null = null;
    let scrollerResetEpoch = 0;
    let lastActiveRingsOrder = 50;
    let lastActiveRingsPostFx: NonNullable<EffectLayerOverridesMap['tunnelRings']>['postFx'] =
      undefined;
    let lastActiveRingsFadeFactor = 1;
    const effectTriggerPulses: Partial<Record<EffectLayerKey, number>> = {};
    const clipTriggerPulses: Record<string, number> = {};

    const tick = (forceSingleFrame = false) => {
      if (isDisposed) return;

      timer.update();
      const rawDelta = needsTimerSync ? 0 : Math.min(timer.getDelta(), 0.1);
      needsTimerSync = false;

      if (pausedRef.current && hasRenderedInitialFrame && !forceSingleFrame) {
        loopActive = false;
        clearMiniSpectrum();
        return;
      }

      const delta = pausedRef.current ? 0 : rawDelta;
      if (!pausedRef.current) {
        activeElapsed += delta;
      }
      const elapsed = activeElapsed;

      if (!contextLost) {
        const engine = audioEngineRef.current;
        const metrics = engine.analyzeFrame();
        const visualState = engine.getVisualState();
        const isPlaying = engine.getIsPlaying();
        const frameBeatPulse = isPlaying ? engine.getBeatPulse() : 0;
        const frameBeatPos = isPlaying ? engine.getBeatPosition() : undefined;
        const beatSyncState = beatSyncTracker.update(
          metrics,
          frameBeatPulse,
          delta,
          isPlaying,
          frameBeatPos,
        );
        const envMap = environmentSettingsRef.current;
        const activeJourneyMode = journeyModeRef.current;
        const activeEnvKey = resolveActiveEnvironment(activeJourneyMode, visualState);
        const activeEnv = envMap[activeEnvKey];
        const tunnelEnv = envMap.tunnel;
        const activePalette = THEME_PALETTES[activeEnv.theme];
        const tunnelPalette = THEME_PALETTES[tunnelEnv.theme];

        // Evaluate per-effect timeline cue marker triggers (plus legacy marker.trigger fallback)
        const markerList = audioMarkersRef.current;
        const currentTrackPct = engine.getCurrentProgressPercent();
        const nleTracks = tracksRef.current;
        const nleClips = effectClipsRef.current;
        let tunnelReverseFlipped = false;
        const timelineSeeked =
          prevMarkerPct !== null &&
          currentTrackPct !== null &&
          (Math.abs(currentTrackPct - prevMarkerPct) > 3.5 ||
            currentTrackPct < prevMarkerPct - 0.5);

        if (currentTrackPct !== null && markerList.length > 0) {
          const mutedTrackIdSet = new Set(nleTracks.filter((t) => t.muted).map((t) => t.id));
          const isTimeline = cueModeRef.current === 'timeline';

          // Compute tunnelReverse toggle state from active tunnel clip's assigned markers (or legacy marker.trigger)
          let reverseCount = 0;
          let handledTunnelReverseByClip = false;
          if (isTimeline) {
            for (let t = 0; t < nleTracks.length; t++) {
              const trk = nleTracks[t];
              if (trk.muted) continue;
              const activeTunnelClip = nleClips.find(
                (c) =>
                  c.trackId === trk.id &&
                  c.effectKey === 'tunnel' &&
                  !c.muted &&
                  currentTrackPct >= c.start &&
                  (currentTrackPct < c.end || (c.end >= 99.9 && currentTrackPct <= 100)),
              );
              if (activeTunnelClip) {
                const action =
                  activeTunnelClip.markerTriggerAction ??
                  getDefaultEffectMarkerTriggerAction('tunnel');
                if (
                  action === 'tunnelReverse' &&
                  activeTunnelClip.markerTriggerIds &&
                  activeTunnelClip.markerTriggerIds.length > 0
                ) {
                  handledTunnelReverseByClip = true;
                  const triggerSet = new Set(activeTunnelClip.markerTriggerIds);
                  for (let i = 0; i < markerList.length; i++) {
                    const m = markerList[i];
                    if (
                      triggerSet.has(m.id) &&
                      m.percent >= activeTunnelClip.start - 0.05 &&
                      m.percent <= currentTrackPct + 0.001
                    ) {
                      reverseCount++;
                    }
                  }
                }
                break;
              }
            }
          }
          if (!handledTunnelReverseByClip) {
            for (let i = 0; i < markerList.length; i++) {
              const m = markerList[i];
              if (m.trigger === 'tunnelReverse' && m.percent <= currentTrackPct + 0.001) {
                reverseCount++;
              }
            }
          }
          tunnelReverseFlipped = reverseCount % 2 === 1;

          if (prevMarkerPct !== null && !pausedRef.current) {
            const forwardStep =
              currentTrackPct > prevMarkerPct && currentTrackPct - prevMarkerPct < 8;
            const wrappedLoop = prevMarkerPct > 95 && currentTrackPct < 5;
            if (forwardStep || wrappedLoop) {
              for (let i = 0; i < markerList.length; i++) {
                const m = markerList[i];
                const crossed = wrappedLoop
                  ? m.percent > prevMarkerPct || m.percent <= currentTrackPct
                  : prevMarkerPct === 0
                    ? m.percent >= 0 && m.percent <= currentTrackPct
                    : m.percent > prevMarkerPct && m.percent <= currentTrackPct;
                if (!crossed) continue;

                // Per-effect clip marker triggers
                if (isTimeline) {
                  let firedTunnelTurn = false;
                  for (let c = 0; c < nleClips.length; c++) {
                    const clip = nleClips[c];
                    if (clip.muted || mutedTrackIdSet.has(clip.trackId)) continue;
                    if (!clip.markerTriggerIds || clip.markerTriggerIds.length === 0) continue;
                    if (!clip.markerTriggerIds.includes(m.id)) continue;
                    const withinClip =
                      m.percent >= clip.start - 0.05 &&
                      (m.percent <= clip.end + 0.05 || (clip.end >= 99.9 && m.percent <= 100));
                    if (!withinClip) continue;

                    const action =
                      clip.markerTriggerAction ??
                      getDefaultEffectMarkerTriggerAction(clip.effectKey);
                    if (clip.effectKey === 'tunnel' && action === 'tunnelTurn') {
                      if (!firedTunnelTurn) {
                        tunnelSystem.triggerDirectionShift();
                        firedTunnelTurn = true;
                      }
                    } else if (action === 'pulse') {
                      effectTriggerPulses[clip.effectKey] = 1.0;
                      clipTriggerPulses[clip.id] = 1.0;
                    }
                  }
                }

                // Backward-compatible legacy marker.trigger support
                if (m.trigger === 'glenzPulse') {
                  effectTriggerPulses.glenzVectors = 1.0;
                } else if (m.trigger === 'fractalPulse') {
                  effectTriggerPulses.fractalCore = 1.0;
                } else if (m.trigger === 'pulseAll') {
                  effectTriggerPulses.glenzVectors = 1.0;
                  effectTriggerPulses.fractalCore = 1.0;
                } else if (m.trigger === 'tunnelTurn') {
                  tunnelSystem.triggerDirectionShift();
                }
              }
            }
          }
          prevMarkerPct = currentTrackPct;
        } else {
          prevMarkerPct = currentTrackPct;
        }

        if (!pausedRef.current && delta > 0) {
          const decay = Math.exp(-delta * 4.2);
          for (const key of Object.keys(effectTriggerPulses) as EffectLayerKey[]) {
            const val = effectTriggerPulses[key] ?? 0;
            effectTriggerPulses[key] = val > 0.002 ? val * decay : 0;
          }
          for (const clipId of Object.keys(clipTriggerPulses)) {
            const val = clipTriggerPulses[clipId] ?? 0;
            if (val > 0.002) {
              clipTriggerPulses[clipId] = val * decay;
            } else {
              delete clipTriggerPulses[clipId];
            }
          }
        }

        const glenzTriggerPulse = effectTriggerPulses.glenzVectors ?? 0;
        const fractalTriggerPulse = effectTriggerPulses.fractalCore ?? 0;

        let activeEffects: VisualEffectsConfig = activeEnv.effects;
        const clipOverrides: EffectLayerOverridesMap = {};
        const activeSpikeBallOverrides: NonNullable<EffectLayerOverridesMap['spikeBall']>[] = [];
        const claimedTrackIndex: Partial<Record<EffectLayerKey, number>> = {};
        let activeScrollerClipId = '';

        const scrollerTrackPct = engine.getCurrentProgressPercent();
        if (scrollerTrackPct !== null) {
          if (
            prevScrollerTrackPct !== null &&
            (scrollerTrackPct < prevScrollerTrackPct - 0.5 ||
              scrollerTrackPct - prevScrollerTrackPct > 8)
          ) {
            scrollerResetEpoch++;
          }
          prevScrollerTrackPct = scrollerTrackPct;
        }

        let tunnelAutoRingsEnabled = false;
        if (cueModeRef.current === 'timeline') {
          const pct = engine.getCurrentProgressPercent() ?? 0;
          const composed: VisualEffectsConfig = {
            ...activeEnv.effects,
            solidTunnel: tunnelEnv.effects.solidTunnel,
            tunnelTextureStyle: tunnelEnv.effects.tunnelTextureStyle,
            tunnelWallRotation: tunnelEnv.effects.tunnelWallRotation,
            tunnelWallRotationSpeed: tunnelEnv.effects.tunnelWallRotationSpeed,
            tunnel: false,
            tunnelRings: false,
            warpPortals: false,
            starfield: false,
            plane3d: false,
            cityFlythrough: false,
            doomMaze: false,
            cloudFlythrough: false,
            milkyWaySky: false,
            nebulaClouds: false,
            speedStreaks: false,
            bloomGlow: false,
            warpAberration: false,
            bassShockwaves: false,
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

          let pathClaimed = false;
          let tunnelAutoRingsSource: {
            clip: TimelineEffectClip;
            fadeFactor: number;
            intensity: number;
            reactivity: number;
            trackIndex: number;
          } | null = null;
          for (let t = 0; t < nleTracks.length; t++) {
            const nleTrack = nleTracks[t];
            if (nleTrack.muted) continue;

            let activeClip: TimelineEffectClip | null = null;
            for (let c = 0; c < nleClips.length; c++) {
              const clip = nleClips[c];
              if (clip.trackId !== nleTrack.id) continue;
              if (
                !clip.muted &&
                pct >= clip.start &&
                (pct < clip.end || (clip.end >= 99.9 && pct <= 100))
              ) {
                activeClip = clip;
                break;
              }
            }

            if (!activeClip) continue;
            const clipSpan = Math.max(0.001, activeClip.end - activeClip.start);
            const clipProgress = Math.max(0, Math.min(1, (pct - activeClip.start) / clipSpan));
            activeClip = resolveAnimatedClip(activeClip, clipProgress);
            const effectKey = activeClip.effectKey;
            const trackSens = nleTrack.sensitivity ?? DEFAULT_EFFECT_SENSITIVITY;
            const sensScale = trackSens / DEFAULT_EFFECT_SENSITIVITY;
            const { fadeFactor, fadeInProgress, fadeOutProgress } = computeClipFadeEnvelope(
              activeClip,
              pct,
            );

            if (effectKey === 'spikeBall') {
              const spikePulse = clipTriggerPulses[activeClip.id] ?? 0;
              const spikeOverride: NonNullable<EffectLayerOverridesMap['spikeBall']> = {
                intensity: (activeClip.intensity ?? 1.0) * (1 + spikePulse * 0.75),
                reactivity: (activeClip.reactivity ?? 1.0) * sensScale * (1 + spikePulse * 0.5),
                theme: activeClip.theme,
                spikeBallStyle: activeClip.spikeBallStyle,
                spikeBallBand: activeClip.spikeBallBand,
                spikeBallCount: activeClip.spikeBallCount,
                spikeBallBands: activeClip.spikeBallBands,
                spikeBallSpread: activeClip.spikeBallSpread,
                spikeBallScale: (activeClip.spikeBallScale ?? 1.0) * fadeFactor * (1 + spikePulse * 0.3),
                spikeBallHeight: (activeClip.spikeBallHeight ?? 1.0) * (1 + spikePulse * 0.85),
                spikeBallDensity: activeClip.spikeBallDensity,
                spikeBallSpin: activeClip.spikeBallSpin,
                spikeBallSpinDir: activeClip.spikeBallSpinDir,
                spikeBallSpinMode: activeClip.spikeBallSpinMode,
                spikeBallDistance: activeClip.spikeBallDistance,
                spikeBallPosX: activeClip.spikeBallPosX,
                spikeBallPosY: activeClip.spikeBallPosY,
                spikeBallPrimaryColor: activeClip.spikeBallPrimaryColor,
                spikeBallAccentColor: activeClip.spikeBallAccentColor,
                beatSync: isClipBeatSynced(activeClip),
                spikeBallBeatSync: isClipBeatSynced(activeClip),
                spikeBallFollowTunnel: activeClip.spikeBallFollowTunnel,
                fadeFactor,
                postFx: activeClip.postFx,
              };
              activeSpikeBallOverrides.push(spikeOverride);
              if (!composed.spikeBall) {
                composed.spikeBall = true;
                claimedTrackIndex.spikeBall = t;
                clipOverrides.spikeBall = spikeOverride;
              }
              continue;
            }

            if (composed[effectKey]) {
              // Higher track already claimed this effect key (top-track-wins)
              continue;
            }

            composed[effectKey] = true;
            claimedTrackIndex[effectKey] = t;
            if (effectKey === 'amigaScroller') {
              activeScrollerClipId = activeClip.id;
            }

            const genericPulse =
              effectKey === 'glenzVectors' || effectKey === 'fractalCore'
                ? 0
                : clipTriggerPulses[activeClip.id] ?? 0;
            const pulseIntensityMul = 1 + genericPulse * 0.85;
            const pulseReactivityMul = 1 + genericPulse * 0.5;

            clipOverrides[effectKey] = {
              intensity:
                (effectKey === 'particleSwarm' || effectKey === 'cityFlythrough'
                  ? activeClip.intensity ?? 1.0
                  : (activeClip.intensity ?? 1.0) * fadeFactor) * pulseIntensityMul,
              reactivity: (activeClip.reactivity ?? 1.0) * sensScale * pulseReactivityMul,
              beatSync: activeClip.beatSync,
              theme: activeClip.theme,
              tunnelImageId: activeClip.tunnelImageId,
              tunnelImageRepeatU: activeClip.tunnelImageRepeatU,
              tunnelImageRepeatV: activeClip.tunnelImageRepeatV,
              tunnelImageMirror: activeClip.tunnelImageMirror,
              tunnelImageBrightness: activeClip.tunnelImageBrightness,
              tunnelRoundness: activeClip.tunnelRoundness,
              tunnelRadius: activeClip.tunnelRadius,
              tunnelFlightSpeed: activeClip.tunnelFlightSpeed,
              tunnelScrollSpeed: activeClip.tunnelScrollSpeed,
              tunnelTwistRate: activeClip.tunnelTwistRate,
              tunnelReverse: activeClip.tunnelReverse,
              tunnelLightRings: activeClip.tunnelLightRings,
              tunnelColorMode: activeClip.tunnelColorMode,
              tunnelPrimaryColor: activeClip.tunnelPrimaryColor,
              tunnelAccentColor: activeClip.tunnelAccentColor,
              tunnelWallBaseColor: activeClip.tunnelWallBaseColor,
              tunnelHueShift: activeClip.tunnelHueShift,
              tunnelColorCycleSpeed: activeClip.tunnelColorCycleSpeed,
              ringShape: activeClip.ringShape,
              ringMorphShapes: activeClip.ringMorphShapes,
              ringMorphSpeed: activeClip.ringMorphSpeed,
              ringCount: activeClip.ringCount,
              ringThickness: activeClip.ringThickness,
              ringWaveSpeed: activeClip.ringWaveSpeed,
              ringColorMode: activeClip.ringColorMode,
              ringCustomColor: activeClip.ringCustomColor,
              ringReverse: activeClip.ringReverse,
              ringFollowTarget: activeClip.ringFollowTarget,
              portalCount: activeClip.portalCount,
              portalScale: activeClip.portalScale,
              portalWaveAmp: activeClip.portalWaveAmp,
              portalWaveSpeed: activeClip.portalWaveSpeed,
              portalSpinSpeed: activeClip.portalSpinSpeed,
              portalFloatAmp: activeClip.portalFloatAmp,
              starColorMode: activeClip.starColorMode,
              starCustomColor: activeClip.starCustomColor,
              starSize: activeClip.starSize,
              starDensity: activeClip.starDensity,
              starSpeed: activeClip.starSpeed,
              starRenderStyle: activeClip.starRenderStyle,
              starReverse: activeClip.starReverse,
              starDirectionYaw: activeClip.starDirectionYaw,
              starDirectionPitch: activeClip.starDirectionPitch,
              milkyWayTilt: activeClip.milkyWayTilt,
              milkyWayRoll: activeClip.milkyWayRoll,
              milkyWayBandWidth: activeClip.milkyWayBandWidth,
              milkyWayCoreBrightness: activeClip.milkyWayCoreBrightness,
              milkyWayDustContrast: activeClip.milkyWayDustContrast,
              milkyWayStarDensity: activeClip.milkyWayStarDensity,
              milkyWayDriftSpeed: activeClip.milkyWayDriftSpeed,
              milkyWayReactSpeed: activeClip.milkyWayReactSpeed,
              nebulaCount: activeClip.nebulaCount,
              nebulaScale: activeClip.nebulaScale,
              nebulaDriftSpeed: activeClip.nebulaDriftSpeed,
              nebulaSpread: activeClip.nebulaSpread,
              nebulaCustomColor: activeClip.nebulaCustomColor,
              streakLength: activeClip.streakLength,
              streakSpeed: activeClip.streakSpeed,
              streakDensity: activeClip.streakDensity,
              streakSpread: activeClip.streakSpread,
              streakColorMode: activeClip.streakColorMode,
              streakCustomColor: activeClip.streakCustomColor,
              streakCustomColors: activeClip.streakCustomColors,
              streakReverse: activeClip.streakReverse,
              streakDirectionYaw: activeClip.streakDirectionYaw,
              streakDirectionPitch: activeClip.streakDirectionPitch,
              shockwaveColor: activeClip.shockwaveColor,
              shockwaveShape: activeClip.shockwaveShape,
              shockwaveSpeed: activeClip.shockwaveSpeed,
              shockwaveRotation: activeClip.shockwaveRotation,
              shockwaveReverse: activeClip.shockwaveReverse,
              shockwaveTriggerBand: activeClip.shockwaveTriggerBand,
              shockwaveThreshold: activeClip.shockwaveThreshold,
              shockwaveCooldown: activeClip.shockwaveCooldown,
              shockwaveThickness: activeClip.shockwaveThickness,
              shockwaveMaxRadius: activeClip.shockwaveMaxRadius,
              shockwaveCount: activeClip.shockwaveCount,
              shockwaveBands: activeClip.shockwaveBands,
              shockwaveSpread: activeClip.shockwaveSpread,
              shockwaveAngle: activeClip.shockwaveAngle,
              shockwaveTilt: activeClip.shockwaveTilt,
              shockwaveYaw: activeClip.shockwaveYaw,
              shockwaveAngles: activeClip.shockwaveAngles,
              shockwaveTilts: activeClip.shockwaveTilts,
              shockwaveYaws: activeClip.shockwaveYaws,
              bloomThreshold: activeClip.bloomThreshold,
              bloomRadius: activeClip.bloomRadius,
              bloomDropBoost: activeClip.bloomDropBoost,
              aberrationAmount: activeClip.aberrationAmount,
              aberrationVignette: activeClip.aberrationVignette,
              aberrationEdgeBlur: activeClip.aberrationEdgeBlur,
              aberrationDrive: activeClip.aberrationDrive,
              scrollerText: activeClip.scrollerText,
              scrollerIncludeTrackName: activeClip.scrollerIncludeTrackName,
              scrollerMode: activeClip.scrollerMode,
              scrollerStyle: activeClip.scrollerStyle,
              scrollerFont: activeClip.scrollerFont,
              scrollerColor: activeClip.scrollerColor,
              scrollerSpeed: activeClip.scrollerSpeed,
              scrollerWaveAmp: activeClip.scrollerWaveAmp,
              scrollerWaveFreq: activeClip.scrollerWaveFreq,
              scrollerFontSize: activeClip.scrollerFontSize,
              scrollerLetterSpacing: activeClip.scrollerLetterSpacing,
              scrollerPosY: activeClip.scrollerPosY,
              scrollerGlow: activeClip.scrollerGlow,
              scrollerShadow: activeClip.scrollerShadow,
              scrollerShowBars: activeClip.scrollerShowBars,
              scrollerAudioTarget: activeClip.scrollerAudioTarget,
              scrollerBackdropOpacity: activeClip.scrollerBackdropOpacity,
              scrollerBarHeight: activeClip.scrollerBarHeight,
              scrollerBarColor: activeClip.scrollerBarColor,
              scrollerAlign: activeClip.scrollerAlign,
              scrollerMaxWidth: activeClip.scrollerMaxWidth,
              scrollerShowCursor: activeClip.scrollerShowCursor,
              scrollerLoopDelay: activeClip.scrollerLoopDelay,
              vectorModelId: activeClip.vectorModelId,
              vectorMotionMode: activeClip.vectorMotionMode,
              vectorRenderStyle: activeClip.vectorRenderStyle,
              vectorScale: activeClip.vectorScale,
              vectorCount: activeClip.vectorCount,
              vectorSpeed: activeClip.vectorSpeed,
              vectorDistance: activeClip.vectorDistance,
              vectorAudioPulse: activeClip.vectorAudioPulse,
              vectorEdgeColor: activeClip.vectorEdgeColor,
              vectorFaceCamera: activeClip.vectorFaceCamera,
              planeStyle: activeClip.planeStyle,
              planeMirror: activeClip.planeMirror,
              planeElevation: activeClip.planeElevation,
              planeTilt: activeClip.planeTilt,
              planeSpeed: activeClip.planeSpeed,
              planeReverse: activeClip.planeReverse,
              planeGridScale: activeClip.planeGridScale,
              planeWaveAmp: activeClip.planeWaveAmp,
              planeWaveFreq: activeClip.planeWaveFreq,
              planeFillOpacity: activeClip.planeFillOpacity,
              planePrimaryColor: activeClip.planePrimaryColor,
              planeAccentColor: activeClip.planeAccentColor,
              planeTextureUrl: activeClip.planeTextureUrl,
              planeTextureMirror: activeClip.planeTextureMirror,
              planeDistance: activeClip.planeDistance,
              planeDirectionYaw: activeClip.planeDirectionYaw,
              planeDirectionPitch: activeClip.planeDirectionPitch,
              spikeBallStyle: activeClip.spikeBallStyle,
              spikeBallBand: activeClip.spikeBallBand,
              spikeBallCount: activeClip.spikeBallCount,
              spikeBallBands: activeClip.spikeBallBands,
              spikeBallSpread: activeClip.spikeBallSpread,
              spikeBallScale: activeClip.spikeBallScale,
              spikeBallHeight: activeClip.spikeBallHeight,
              spikeBallDensity: activeClip.spikeBallDensity,
              spikeBallSpin: activeClip.spikeBallSpin,
              spikeBallSpinDir: activeClip.spikeBallSpinDir,
              spikeBallSpinMode: activeClip.spikeBallSpinMode,
              spikeBallDistance: activeClip.spikeBallDistance,
              spikeBallPosX: activeClip.spikeBallPosX,
              spikeBallPosY: activeClip.spikeBallPosY,
              spikeBallPrimaryColor: activeClip.spikeBallPrimaryColor,
              spikeBallAccentColor: activeClip.spikeBallAccentColor,
              spikeBallBeatSync: activeClip.spikeBallBeatSync,
              spikeBallFollowTunnel: activeClip.spikeBallFollowTunnel,
              robotDjAction: activeClip.robotDjAction,
              robotDjFinish: activeClip.robotDjFinish,
              robotDjCameraMode: activeClip.robotDjCameraMode,
              robotDjOrbitSpeed: activeClip.robotDjOrbitSpeed,
              robotDjScale: activeClip.robotDjScale,
              robotDjDistance: activeClip.robotDjDistance,
              robotDjPosX: activeClip.robotDjPosX,
              robotDjPosY: activeClip.robotDjPosY,
              robotDjShowStage: activeClip.robotDjShowStage,
              robotDjSyncWorld: activeClip.robotDjSyncWorld,
              fadeFactor,
              fadeInProgress,
              fadeOutProgress,
              boingStyle: activeClip.boingStyle,
              boingScale: activeClip.boingScale,
              boingBounceHeight: activeClip.boingBounceHeight,
              boingSpeed: activeClip.boingSpeed,
              boingSpin: activeClip.boingSpin,
              boingFloorGrid: activeClip.boingFloorGrid,
              boingPrimaryColor: activeClip.boingPrimaryColor,
              boingAccentColor: activeClip.boingAccentColor,
              copperStyle: activeClip.copperStyle,
              copperCount: activeClip.copperCount,
              copperSpeed: activeClip.copperSpeed,
              copperSpread: activeClip.copperSpread,
              copperThickness: activeClip.copperThickness,
              bobsPattern: activeClip.bobsPattern,
              bobsCustomPath: activeClip.bobsCustomPath,
              bobsShowPathLine: activeClip.bobsShowPathLine,
              bobsCount: activeClip.bobsCount,
              bobsScale: activeClip.bobsScale,
              bobsSpeed: activeClip.bobsSpeed,
              bobsPrimaryColor: activeClip.bobsPrimaryColor,
              bobsAccentColor: activeClip.bobsAccentColor,
              plasmaStyle: activeClip.plasmaStyle,
              plasmaScale: activeClip.plasmaScale,
              plasmaSize: activeClip.plasmaSize,
              plasmaSpeed: activeClip.plasmaSpeed,
              plasmaComplexity: activeClip.plasmaComplexity,
              plasmaDistance: activeClip.plasmaDistance,
              glenzShape: activeClip.glenzShape,
              glenzMorphShapes: activeClip.glenzMorphShapes,
              glenzMorphSpeed: activeClip.glenzMorphSpeed,
              glenzCount: activeClip.glenzCount,
              glenzBands: activeClip.glenzBands,
              glenzSpread: activeClip.glenzSpread,
              glenzScale: activeClip.glenzScale,
              glenzSpin: activeClip.glenzSpin,
              glenzOpacity: activeClip.glenzOpacity,
              glenzPrimaryColor: activeClip.glenzPrimaryColor,
              glenzAccentColor: activeClip.glenzAccentColor,
              laserLayout: activeClip.laserLayout,
              laserDirection: activeClip.laserDirection,
              laserCount: activeClip.laserCount,
              laserNupCount: activeClip.laserNupCount,
              laserBands: activeClip.laserBands,
              laserNupSpread: activeClip.laserNupSpread,
              laserSpeed: activeClip.laserSpeed,
              laserSpread: activeClip.laserSpread,
              laserDistance: activeClip.laserDistance,
              laserPosX: activeClip.laserPosX,
              laserPosY: activeClip.laserPosY,
              laserPrimaryColor: activeClip.laserPrimaryColor,
              laserAccentColor: activeClip.laserAccentColor,
              fractalStyle: activeClip.fractalStyle,
              fractalCount: activeClip.fractalCount,
              fractalBands: activeClip.fractalBands,
              fractalSpread: activeClip.fractalSpread,
              fractalScale: activeClip.fractalScale,
              fractalMorph: activeClip.fractalMorph,
              fractalSpin: activeClip.fractalSpin,
              fractalPrimaryColor: activeClip.fractalPrimaryColor,
              fractalAccentColor: activeClip.fractalAccentColor,
              swarmStyle: activeClip.swarmStyle,
              swarmDensity: activeClip.swarmDensity,
              swarmSpeed: activeClip.swarmSpeed,
              swarmSpread: activeClip.swarmSpread,
              swarmSize: activeClip.swarmSize,
              swarmPrimaryColor: activeClip.swarmPrimaryColor,
              swarmAccentColor: activeClip.swarmAccentColor,
              crtScanlines: activeClip.crtScanlines,
              crtGlitchAmount: activeClip.crtGlitchAmount,
              crtCurvature: activeClip.crtCurvature,
              crtRgbShift: activeClip.crtRgbShift,
              teslaLayout: activeClip.teslaLayout,
              teslaCount: activeClip.teslaCount,
              teslaJitter: activeClip.teslaJitter,
              teslaSpeed: activeClip.teslaSpeed,
              teslaPrimaryColor: activeClip.teslaPrimaryColor,
              teslaAccentColor: activeClip.teslaAccentColor,
              spectrumStyle: activeClip.spectrumStyle,
              spectrumBarCount: activeClip.spectrumBarCount,
              spectrumPeakHold: activeClip.spectrumPeakHold,
              spectrumGlow: activeClip.spectrumGlow,
              spectrumPosY: activeClip.spectrumPosY,
              spectrumHeight: activeClip.spectrumHeight,
              spectrumWidth: activeClip.spectrumWidth,
              spectrumPrimaryColor: activeClip.spectrumPrimaryColor,
              spectrumAccentColor: activeClip.spectrumAccentColor,
              vuStyle: activeClip.vuStyle,
              vuLayout: activeClip.vuLayout,
              vuPeakHold: activeClip.vuPeakHold,
              vuScale: activeClip.vuScale,
              vuPosX: activeClip.vuPosX,
              vuPosY: activeClip.vuPosY,
              vuPrimaryColor: activeClip.vuPrimaryColor,
              vuAccentColor: activeClip.vuAccentColor,
              waveformStyle: activeClip.waveformStyle,
              waveformThickness: activeClip.waveformThickness,
              waveformGlow: activeClip.waveformGlow,
              waveformPosX: activeClip.waveformPosX,
              waveformPosY: activeClip.waveformPosY,
              waveformHeight: activeClip.waveformHeight,
              waveformWidth: activeClip.waveformWidth,
              waveformPrimaryColor: activeClip.waveformPrimaryColor,
              waveformAccentColor: activeClip.waveformAccentColor,
              cityStyle: activeClip.cityStyle,
              cityFlightMode: activeClip.cityFlightMode,
              citySpeed: activeClip.citySpeed,
              cityDensity: activeClip.cityDensity,
              cityBuildingHeight: activeClip.cityBuildingHeight,
              cityStreetWidth: activeClip.cityStreetWidth,
              cityAudioPulse: activeClip.cityAudioPulse,
              cityTraffic: activeClip.cityTraffic,
              cityTrafficHand: activeClip.cityTrafficHand,
              cityTrafficDensity: activeClip.cityTrafficDensity,
              cityTrafficColorRandom: activeClip.cityTrafficColorRandom,
              cityPrimaryColor: activeClip.cityPrimaryColor,
              cityAccentColor: activeClip.cityAccentColor,
              cityCompanionEffect: activeClip.cityCompanionEffect,
              cityCompanionModelId: activeClip.cityCompanionModelId,
              cityCompanionScale: activeClip.cityCompanionScale,
              cityCompanionDistance: activeClip.cityCompanionDistance,
              cityTurnBeats: activeClip.cityTurnBeats,
              cityTurnDirection: activeClip.cityTurnDirection,
              cityReverse: activeClip.cityReverse,
              cityPulseBeats: activeClip.cityPulseBeats,
              cityCloudSky: activeClip.cityCloudSky,
              doomMazeStyle: activeClip.doomMazeStyle,
              doomMazeSpeed: activeClip.doomMazeSpeed,
              doomMazeDoorFreq: activeClip.doomMazeDoorFreq,
              doomMazeRoomRatio: activeClip.doomMazeRoomRatio,
              doomMazeOutdoorRatio: activeClip.doomMazeOutdoorRatio,
              doomMazeHeadBob: activeClip.doomMazeHeadBob,
              doomMazeHeadBobEnabled: activeClip.doomMazeHeadBobEnabled,
              doomMazeHeadBobBeatSync: activeClip.doomMazeHeadBobBeatSync,
              doomMazeAudioPulse: activeClip.doomMazeAudioPulse,
              doomMazeSeed: activeClip.doomMazeSeed,
              doomMazePrimaryColor: activeClip.doomMazePrimaryColor,
              doomMazeAccentColor: activeClip.doomMazeAccentColor,
              doomMazeWallScreenFreq: activeClip.doomMazeWallScreenFreq,
              doomMazeWallSpectrum: activeClip.doomMazeWallSpectrum,
              doomMazeWallVu: activeClip.doomMazeWallVu,
              doomMazeWallWaveform: activeClip.doomMazeWallWaveform,
              doomMazeWallScroller: activeClip.doomMazeWallScroller,
              doomMazeWallScrollerText: activeClip.doomMazeWallScrollerText,
              doomMazeWallLightMode: activeClip.doomMazeWallLightMode,
              doomMazeWallLightRate: activeClip.doomMazeWallLightRate,
              doomMazeWallColorCycle: activeClip.doomMazeWallColorCycle,
              doomMazeWallColorCycleSpeed: activeClip.doomMazeWallColorCycleSpeed,
              cloudStorminess: activeClip.cloudStorminess,
              cloudSpeed: activeClip.cloudSpeed,
              cloudDensity: activeClip.cloudDensity,
              cloudRain: activeClip.cloudRain,
              cloudLightning: activeClip.cloudLightning,
              cloudTurbulence: activeClip.cloudTurbulence,
              cloudFlightMode: activeClip.cloudFlightMode,
              cloudGapSeek: activeClip.cloudGapSeek,
              cloudColor: activeClip.cloudColor,
              cloudLightningColor: activeClip.cloudLightningColor,
              cloudCitySkyLink: activeClip.cloudCitySkyLink,
              cloudSunElevation: activeClip.cloudSunElevation,
              milkdropPresetId: activeClip.milkdropPresetId,
              milkdropAutoCycle: activeClip.milkdropAutoCycle,
              milkdropCycleSeconds: activeClip.milkdropCycleSeconds,
              milkdropBlendSeconds: activeClip.milkdropBlendSeconds,
              milkdropBlendMode: activeClip.milkdropBlendMode,
              milkdropScale: activeClip.milkdropScale,
              milkdropDistance: activeClip.milkdropDistance,
              milkdropSpeed: activeClip.milkdropSpeed,
              imageWarpImageId: activeClip.imageWarpImageId,
              imageWarpMode: activeClip.imageWarpMode,
              imageWarpColorMode: activeClip.imageWarpColorMode,
              imageWarpColorCycleSpeed: activeClip.imageWarpColorCycleSpeed,
              imageWarpKaleidoSegments: activeClip.imageWarpKaleidoSegments,
              imageWarpWarpAmount: activeClip.imageWarpWarpAmount,
              imageWarpZoomSpeed: activeClip.imageWarpZoomSpeed,
              imageWarpSpinSpeed: activeClip.imageWarpSpinSpeed,
              imageWarpBeatRipple: activeClip.imageWarpBeatRipple,
              imageWarpRgbSplit: activeClip.imageWarpRgbSplit,
              imageWarpReliefHeight: activeClip.imageWarpReliefHeight,
              imageWarpReliefTilt: activeClip.imageWarpReliefTilt,
              imageWarpWireframe: activeClip.imageWarpWireframe,
              imageWarpBlendMode: activeClip.imageWarpBlendMode,
              imageWarpLumaKey: activeClip.imageWarpLumaKey,
              imageWarpScale: activeClip.imageWarpScale,
              imageWarpDistance: activeClip.imageWarpDistance,
              imageWarpAutoCycle: activeClip.imageWarpAutoCycle,
              imageWarpBeatSwitch: activeClip.imageWarpBeatSwitch,
              imageWarpCycleSeconds: activeClip.imageWarpCycleSeconds,
              imageWarpBlendSeconds: activeClip.imageWarpBlendSeconds,
              imageWarpShowcase: activeClip.imageWarpShowcase,
              imageWarpShowcaseHold: activeClip.imageWarpShowcaseHold,
              imageWarpShowcaseStepSeconds: activeClip.imageWarpShowcaseStepSeconds,
              imageWarpShowcaseModes: activeClip.imageWarpShowcaseModes,
              neonArtStyle: activeClip.neonArtStyle,
              neonArtPalette: activeClip.neonArtPalette,
              neonArtSpeed: activeClip.neonArtSpeed,
              neonArtComplexity: activeClip.neonArtComplexity,
              neonArtHdrGlow: activeClip.neonArtHdrGlow,
              neonArtColorShift: activeClip.neonArtColorShift,
              neonArtContrast: activeClip.neonArtContrast,
              neonArtBlendMode: activeClip.neonArtBlendMode,
              neonArtScale: activeClip.neonArtScale,
              neonArtDistance: activeClip.neonArtDistance,
              neonArtAutoCycle: activeClip.neonArtAutoCycle,
              neonArtCycleSeconds: activeClip.neonArtCycleSeconds,
              neonArtBlendSeconds: activeClip.neonArtBlendSeconds,
              neonArtPrimaryColor: activeClip.neonArtPrimaryColor,
              neonArtAccentColor: activeClip.neonArtAccentColor,
              postFx: activeClip.postFx,
            };

            if (effectKey === 'tunnel' || (effectKey === 'warpPortals' && !composed.tunnel)) {
              if (activeClip.solidTunnel !== undefined) {
                composed.solidTunnel = activeClip.solidTunnel;
              }
              if (activeClip.tunnelTextureStyle !== undefined) {
                composed.tunnelTextureStyle = activeClip.tunnelTextureStyle;
              }
            }
            if (effectKey === 'tunnel') {
              if (activeClip.tunnelWallRotation !== undefined) {
                composed.tunnelWallRotation = activeClip.tunnelWallRotation;
              }
              if (activeClip.tunnelWallRotationSpeed !== undefined) {
                composed.tunnelWallRotationSpeed = activeClip.tunnelWallRotationSpeed;
              }
              if (activeClip.tunnelLightRings !== false) {
                tunnelAutoRingsSource = {
                  clip: activeClip,
                  fadeFactor,
                  intensity: (activeClip.intensity ?? 1.0) * fadeFactor * pulseIntensityMul,
                  reactivity: (activeClip.reactivity ?? 1.0) * sensScale * pulseReactivityMul,
                  trackIndex: t,
                };
              }
            }
            const hasClipPathSettings =
              (activeClip.tunnelPathKeyframes?.length ?? 0) > 0 ||
              activeClip.tunnelPathMode !== undefined ||
              activeClip.tunnelStraightLength !== undefined ||
              activeClip.tunnelTurnLength !== undefined ||
              activeClip.tunnelTurnDirection !== undefined ||
              activeClip.tunnelTurnAmount !== undefined;
            if (
              (effectKey === 'tunnel' || effectKey === 'tunnelRings') &&
              (!pathClaimed && (hasClipPathSettings || effectKey === 'tunnel' || !composed.tunnel))
            ) {
              if (hasClipPathSettings) {
                pathClaimed = true;
              }
              const keyframes = activeClip.tunnelPathKeyframes;
              if (keyframes && keyframes.length > 0) {
                const sorted =
                  keyframes.length === 1
                    ? keyframes
                    : [...keyframes].sort((a, b) => a.time - b.time);
                const span = Math.max(0.001, activeClip.end - activeClip.start);
                const localPct = Math.max(
                  0,
                  Math.min(100, ((pct - activeClip.start) / span) * 100),
                );
                if (sorted.length === 1 || localPct <= sorted[0].time) {
                  const kf = sorted[0];
                  composed.tunnelPathMode = kf.mode;
                  composed.tunnelStraightLength = kf.straightLength;
                  composed.tunnelTurnLength = kf.turnLength;
                  composed.tunnelTurnDirection = kf.turnDirection;
                  composed.tunnelTurnAmount = kf.turnAmount;
                } else if (localPct >= sorted[sorted.length - 1].time) {
                  const kf = sorted[sorted.length - 1];
                  composed.tunnelPathMode = kf.mode;
                  composed.tunnelStraightLength = kf.straightLength;
                  composed.tunnelTurnLength = kf.turnLength;
                  composed.tunnelTurnDirection = kf.turnDirection;
                  composed.tunnelTurnAmount = kf.turnAmount;
                } else {
                  let k0 = sorted[0];
                  let k1 = sorted[sorted.length - 1];
                  for (let k = 0; k < sorted.length - 1; k++) {
                    if (localPct >= sorted[k].time && localPct <= sorted[k + 1].time) {
                      k0 = sorted[k];
                      k1 = sorted[k + 1];
                      break;
                    }
                  }
                  if (k0.mode === 'manual' && k1.mode === 'manual') {
                    const kfSpan = Math.max(0.0001, k1.time - k0.time);
                    const t = Math.max(0, Math.min(1, (localPct - k0.time) / kfSpan));
                    const u = t * t * (3 - 2 * t);
                    const dirDiff = ((k1.turnDirection - k0.turnDirection + 540) % 360) - 180;
                    composed.tunnelPathMode = 'manual';
                    composed.tunnelStraightLength =
                      k0.straightLength + (k1.straightLength - k0.straightLength) * u;
                    composed.tunnelTurnLength =
                      k0.turnLength + (k1.turnLength - k0.turnLength) * u;
                    composed.tunnelTurnDirection = (k0.turnDirection + dirDiff * u + 360) % 360;
                    composed.tunnelTurnAmount =
                      k0.turnAmount + (k1.turnAmount - k0.turnAmount) * u;
                  } else {
                    composed.tunnelPathMode = k0.mode;
                    composed.tunnelStraightLength = k0.straightLength;
                    composed.tunnelTurnLength = k0.turnLength;
                    composed.tunnelTurnDirection = k0.turnDirection;
                    composed.tunnelTurnAmount = k0.turnAmount;
                  }
                }
              } else {
                if (activeClip.tunnelPathMode !== undefined) {
                  composed.tunnelPathMode = activeClip.tunnelPathMode;
                }
                if (activeClip.tunnelStraightLength !== undefined) {
                  composed.tunnelStraightLength = activeClip.tunnelStraightLength;
                }
                if (activeClip.tunnelTurnLength !== undefined) {
                  composed.tunnelTurnLength = activeClip.tunnelTurnLength;
                }
                if (activeClip.tunnelTurnDirection !== undefined) {
                  composed.tunnelTurnDirection = activeClip.tunnelTurnDirection;
                }
                if (activeClip.tunnelTurnAmount !== undefined) {
                  composed.tunnelTurnAmount = activeClip.tunnelTurnAmount;
                }
              }
            }
          }
          if (!composed.tunnelRings && tunnelAutoRingsSource) {
            composed.tunnelRings = true;
            tunnelAutoRingsEnabled = true;
            claimedTrackIndex.tunnelRings = tunnelAutoRingsSource.trackIndex;
            clipOverrides.tunnelRings = {
              intensity: tunnelAutoRingsSource.intensity,
              reactivity: tunnelAutoRingsSource.reactivity,
              beatSync: tunnelAutoRingsSource.clip.beatSync,
              tunnelRadius: tunnelAutoRingsSource.clip.tunnelRadius,
              tunnelFlightSpeed: tunnelAutoRingsSource.clip.tunnelFlightSpeed,
              tunnelTwistRate: tunnelAutoRingsSource.clip.tunnelTwistRate,
              ringCount: 39,
              ringThickness: 1.15,
              ringReverse: tunnelAutoRingsSource.clip.tunnelReverse,
              fadeFactor: tunnelAutoRingsSource.fadeFactor,
              postFx: tunnelAutoRingsSource.clip.postFx,
            };
          }
          activeEffects = composed;
        }

        // Resolve dynamic layer stack order before updating 3D systems so city/layers match this frame
        if (cueModeRef.current === 'timeline' && nleTracks.length > 0) {
          let nextOrder = 10;
          for (let i = 0; i < DEFAULT_EFFECT_LAYER_ORDER.length; i++) {
            const k = DEFAULT_EFFECT_LAYER_ORDER[i];
            if (claimedTrackIndex[k] === undefined) {
              layerOrderMap[k] = nextOrder;
              nextOrder += 10;
            }
          }
          for (let t = nleTracks.length - 1; t >= 0; t--) {
            for (let i = 0; i < DEFAULT_EFFECT_LAYER_ORDER.length; i++) {
              const k = DEFAULT_EFFECT_LAYER_ORDER[i];
              if (claimedTrackIndex[k] === t) {
                layerOrderMap[k] = nextOrder;
                nextOrder += 10;
              }
            }
          }
        } else {
          for (let i = 0; i < DEFAULT_EFFECT_LAYER_ORDER.length; i++) {
            layerOrderMap[DEFAULT_EFFECT_LAYER_ORDER[i]] = (i + 1) * 10;
          }
        }

        const tunnelEffects = tunnelEnv.effects;
        const isStarfieldMode = activeJourneyMode === 'starfield';
        const reducedMotion = reducedMotionQuery.matches;

        // Handle transitions between Tunnel choreography and Starfield Cruise
        if (activeJourneyMode !== prevJourneyMode) {
          if (isStarfieldMode) {
            starfieldCruiseActive = tunnelSystem.enterStarfield(camera);
            if (starfieldCruiseActive) {
              starfieldSystem.initCruiseFromCamera(camera);
            }
          } else {
            starfieldCruiseActive = false;
            tunnelSystem.resumeFromStarfield(visualState, camera, preserveForwardNebulaClouds);
            prevVisualState = visualState;
          }
          prevJourneyMode = activeJourneyMode;
        }

        if (!isStarfieldMode && visualState !== prevVisualState) {
          tunnelSystem.handleVisualStateChange(visualState, camera, positionNebulaClouds);
          prevVisualState = visualState;
        }

        const targetStarfieldWeight = isStarfieldMode && starfieldCruiseActive ? 1.0 : 0.0;
        const starfieldWeightLambda =
          targetStarfieldWeight > starfieldWeight
            ? 2.4
            : visualState === 'TUNNEL'
              ? 5.2
              : 2.6;
        starfieldWeight = THREE.MathUtils.damp(
          starfieldWeight,
          targetStarfieldWeight,
          starfieldWeightLambda,
          delta,
        );

        const targetWeight = isStarfieldMode
          ? 0.0
          : visualState === 'TUNNEL'
            ? 1.0
            : visualState === 'BUILDUP'
              ? 0.4
              : 0.0;
        stateProgress = THREE.MathUtils.damp(stateProgress, targetWeight, 3.0, delta);

        const activeDelta = isPlaying ? delta : delta * 0.2;

        // Update Tunnel System
        const tunnelState = tunnelSystem.update({
          camera,
          delta,
          activeDelta,
          elapsed,
          isPlaying,
          isStarfieldMode,
          visualState,
          stateProgress,
          metrics,
          beatSyncState,
          tunnelPalette,
          activePalette,
          tunnelEffects,
          activeEffects,
          clipOverrides,
          customImages: customFractalImagesRef.current,
          triggerReverseFlipped: tunnelReverseFlipped,
          timelineSeeked,
          reducedMotion,
          onEnterSpaceBasis: positionNebulaClouds,
          onStarfieldEntryReady: () => {
            starfieldSystem.initCruiseFromCamera(camera);
            starfieldCruiseActive = true;
          },
        });

        if (activeEffects.tunnelRings) {
          lastActiveRingsOrder = layerOrderMap.tunnelRings;
          lastActiveRingsPostFx = clipOverrides.tunnelRings?.postFx;
          lastActiveRingsFadeFactor = clipOverrides.tunnelRings?.fadeFactor ?? 1;
        } else if (!tunnelState.ringsActive) {
          lastActiveRingsPostFx = undefined;
          lastActiveRingsFadeFactor = 1;
        }

        // Update Camera in Starfield Cruise mode once entry transition has cleared any tunnel tube
        let speedMultiplier = tunnelState.speedMultiplier;
        const starOverride = clipOverrides.starfield;
        const starMetrics = applyBeatSyncMetrics(
          metrics,
          isClipBeatSynced(starOverride),
          beatSyncState,
        );
        if (isStarfieldMode && starfieldCruiseActive) {
          speedMultiplier = starfieldSystem.updateCruiseCamera(
            camera,
            delta,
            activeDelta,
            starMetrics,
            isPlaying,
            reducedMotion,
            starfieldWeight,
            starOverride?.starSpeed ?? 1.0,
            Boolean(starOverride?.starReverse),
            starOverride?.starDirectionYaw,
            starOverride?.starDirectionPitch,
          );
        }

        // Update 3D Procedural City Flythrough (drives camera when active and not inside enclosed tunnel)
        const cityOverride = clipOverrides.cityFlythrough;
        const cityBeatSync = isClipBeatSynced(cityOverride);
        const cityMetrics = applyBeatSyncMetrics(metrics, cityBeatSync, beatSyncState);
        const cityPalette = cityOverride?.theme
          ? THEME_PALETTES[cityOverride.theme]
          : activePalette;
        const skipCityCamera =
          activeEffects.tunnel &&
          activeEffects.solidTunnel &&
          tunnelState.phase === 'INSIDE_TUNNEL';
        const cityResult = cityFlythroughSystem.update({
          enabled: activeEffects.cityFlythrough,
          camera,
          delta,
          elapsed,
          metrics: cityMetrics,
          reducedMotion,
          palette: cityPalette,
          style: cityOverride?.cityStyle,
          flightMode: cityOverride?.cityFlightMode,
          speed: cityOverride?.citySpeed,
          density: cityOverride?.cityDensity,
          buildingHeight: cityOverride?.cityBuildingHeight,
          streetWidth: cityOverride?.cityStreetWidth,
          audioPulse: cityOverride?.cityAudioPulse,
          showTraffic: cityOverride?.cityTraffic,
          trafficHand: cityOverride?.cityTrafficHand,
          trafficDensity: cityOverride?.cityTrafficDensity,
          trafficColorRandom: cityOverride?.cityTrafficColorRandom,
          primaryColor: cityOverride?.cityPrimaryColor,
          accentColor: cityOverride?.cityAccentColor,
          turnBeats: cityOverride?.cityTurnBeats,
          turnDirection: cityOverride?.cityTurnDirection,
          pulseBeats: cityOverride?.cityPulseBeats ?? (cityBeatSync ? 1 : undefined),
          reverse: cityOverride?.cityReverse,
          beatPosition: isPlaying ? engine.getBeatPosition() : undefined,
          bpm: engine.getDetectedBpm(),
          intensity: cityOverride?.intensity,
          reactivity: cityOverride?.reactivity,
          renderOrder: layerOrderMap.cityFlythrough,
          depthTest: true,
          enterProgress: cityOverride?.fadeInProgress,
          exitProgress: cityOverride?.fadeOutProgress,
          skipCameraUpdate: skipCityCamera,
        });
        if (cityResult.active && !skipCityCamera) {
          speedMultiplier = cityResult.speedMultiplier;
        }

        // Update 3D Doom Labyrinth Maze (drives first-person camera when active and not overridden by tunnel or city)
        const doomOverride = clipOverrides.doomMaze;
        const doomMetrics = applyBeatSyncMetrics(
          metrics,
          isClipBeatSynced(doomOverride),
          beatSyncState,
        );
        const doomPalette = doomOverride?.theme
          ? THEME_PALETTES[doomOverride.theme]
          : activePalette;
        const skipDoomCamera = skipCityCamera || (cityResult.active && !skipCityCamera);
        const doomOrderNow = layerOrderMap.doomMaze;
        const externalSkyActive =
          !skipDoomCamera &&
          ((activeEffects.milkyWaySky && layerOrderMap.milkyWaySky < doomOrderNow) ||
            (activeEffects.nebulaClouds && layerOrderMap.nebulaClouds < doomOrderNow) ||
            (activeEffects.starfield && layerOrderMap.starfield < doomOrderNow) ||
            (activeEffects.milkdrop && layerOrderMap.milkdrop < doomOrderNow) ||
            (activeEffects.imageWarp && layerOrderMap.imageWarp < doomOrderNow) ||
            (activeEffects.neonArt && layerOrderMap.neonArt < doomOrderNow) ||
            (activeEffects.plasmaField && layerOrderMap.plasmaField < doomOrderNow) ||
            (activeEffects.plane3d && layerOrderMap.plane3d < doomOrderNow) ||
            (activeEffects.cloudFlythrough && layerOrderMap.cloudFlythrough < doomOrderNow) ||
            (activeEffects.copperBars && layerOrderMap.copperBars < doomOrderNow) ||
            (activeEffects.laserBeams && layerOrderMap.laserBeams < doomOrderNow) ||
            (activeEffects.particleSwarm && layerOrderMap.particleSwarm < doomOrderNow) ||
            (activeEffects.vectorModels && layerOrderMap.vectorModels < doomOrderNow) ||
            (activeEffects.glenzVectors && layerOrderMap.glenzVectors < doomOrderNow) ||
            (activeEffects.vectorBobs && layerOrderMap.vectorBobs < doomOrderNow) ||
            (activeEffects.boingBall && layerOrderMap.boingBall < doomOrderNow) ||
            (activeEffects.fractalCore && layerOrderMap.fractalCore < doomOrderNow) ||
            (activeEffects.spikeBall && layerOrderMap.spikeBall < doomOrderNow) ||
            (activeEffects.teslaArcs && layerOrderMap.teslaArcs < doomOrderNow) ||
            (activeEffects.speedStreaks && layerOrderMap.speedStreaks < doomOrderNow) ||
            (activeEffects.bassShockwaves && layerOrderMap.bassShockwaves < doomOrderNow) ||
            ((activeEffects.tunnelRings || tunnelState.ringsActive) &&
              layerOrderMap.tunnelRings < doomOrderNow));
        const doomResult = doomMazeSystem.update({
          enabled: activeEffects.doomMaze,
          camera,
          delta,
          elapsed,
          metrics: doomMetrics,
          reducedMotion,
          palette: doomPalette,
          isPlaying,
          frequencyData: activeEffects.doomMaze ? engine.getMeterFrequencyData() : undefined,
          timeDomainData: activeEffects.doomMaze ? engine.getTimeDomainData() : undefined,
          leftTimeDomainData: activeEffects.doomMaze ? engine.getLeftTimeDomainData() : undefined,
          rightTimeDomainData: activeEffects.doomMaze ? engine.getRightTimeDomainData() : undefined,
          style: doomOverride?.doomMazeStyle,
          speed: doomOverride?.doomMazeSpeed,
          doorFrequency: doomOverride?.doomMazeDoorFreq,
          roomRatio: doomOverride?.doomMazeRoomRatio,
          outdoorRatio: doomOverride?.doomMazeOutdoorRatio,
          headBob: doomOverride?.doomMazeHeadBob,
          headBobEnabled: doomOverride?.doomMazeHeadBobEnabled,
          headBobBeatSync: doomOverride?.doomMazeHeadBobBeatSync,
          beatPosition: frameBeatPos,
          beatEnv: beatSyncState.beatEnv,
          audioPulse: doomOverride?.doomMazeAudioPulse,
          seed: doomOverride?.doomMazeSeed,
          primaryColor: doomOverride?.doomMazePrimaryColor,
          accentColor: doomOverride?.doomMazeAccentColor,
          wallScreenFrequency: doomOverride?.doomMazeWallScreenFreq,
          wallSpectrum: doomOverride?.doomMazeWallSpectrum,
          wallVuMeters: doomOverride?.doomMazeWallVu,
          wallWaveform: doomOverride?.doomMazeWallWaveform,
          wallScroller: doomOverride?.doomMazeWallScroller,
          wallScrollerText: resolveScrollerText(
            doomOverride?.doomMazeWallScrollerText,
            trackTitleRef.current,
            true,
          ),
          wallLightMode: doomOverride?.doomMazeWallLightMode,
          wallLightRate: doomOverride?.doomMazeWallLightRate,
          wallColorCycle: doomOverride?.doomMazeWallColorCycle,
          wallColorCycleSpeed: doomOverride?.doomMazeWallColorCycleSpeed,
          intensity: doomOverride?.intensity,
          reactivity: doomOverride?.reactivity,
          renderOrder: doomOrderNow,
          depthTest: true,
          skipCameraUpdate: skipDoomCamera,
          externalSkyActive,
        });
        if (doomResult.active && !skipDoomCamera) {
          speedMultiplier = doomResult.speedMultiplier;
        }

        // Align layered tunnel/ring overlay around camera when cruising in space, starfield, city, or doom maze
        const overlayInSpace =
          (isStarfieldMode && starfieldCruiseActive) ||
          tunnelState.phase === 'IN_SPACE' ||
          (cityResult.active && !skipCityCamera) ||
          (doomResult.active && !skipDoomCamera);
        if (
          overlayInSpace &&
          (activeEffects.tunnel || activeEffects.tunnelRings || tunnelState.ringsActive)
        ) {
          tunnelSystem.alignOverlayToCamera(camera);
        }

        // Dynamic FOV warp & orbital far-clip expansion for space-to-city dive/ascent
        const starfieldFov =
          76 + (reducedMotion ? 0 : metrics.bassEnergy * 11 + metrics.highEnergy * 5);
        const baseFov =
          cityResult.active && !skipCityCamera
            ? cityResult.targetFov
            : doomResult.active && !skipDoomCamera
              ? doomResult.targetFov
              : THREE.MathUtils.lerp(tunnelState.baseFov, starfieldFov, starfieldWeight);
        camera.fov = THREE.MathUtils.damp(camera.fov, baseFov, 4.8, delta);
        const targetFar =
          cityResult.active && !skipCityCamera && cityResult.spaceAltitudeFactor > 0.001
            ? THREE.MathUtils.lerp(1400, 3400, cityResult.spaceAltitudeFactor)
            : 1400;
        if (Math.abs(camera.far - targetFar) > 0.5) {
          camera.far = targetFar;
        }
        camera.updateProjectionMatrix();

        // Update PBR camera light
        if (
          (activeEffects.tunnel || activeEffects.warpPortals || tunnelState.fadeOpacity > 0.01) &&
          (activeEffects.solidTunnel || tunnelEffects.solidTunnel)
        ) {
          cameraLight.position.copy(camera.position);
          cameraLight.color
            .copy(tunnelState.primaryColor)
            .lerp(tunnelState.accentColor, 0.35);
          cameraLight.intensity = 2.2 + metrics.bassEnergy * 2.0 + tunnelState.dropFlash * 1.8;
        } else if (cityResult.active) {
          cameraLight.position.copy(camera.position);
          cameraLight.color.set(cityOverride?.cityPrimaryColor ?? cityPalette.tunnelHex);
          cameraLight.intensity = 2.0 + metrics.bassEnergy * 1.6;
        } else if (doomResult.active) {
          cameraLight.position.copy(camera.position);
          cameraLight.color.set(doomOverride?.doomMazePrimaryColor ?? doomPalette.tunnelHex);
          cameraLight.intensity = 1.4 + metrics.bassEnergy * 1.0;
        }

        // Update Milky Way galactic sky-sphere (independent from 3D Starfield)
        milkyWayMesh.visible = activeEffects.milkyWaySky;
        if (activeEffects.milkyWaySky) {
          const mwOverride = clipOverrides.milkyWaySky;
          const mwPalette = mwOverride?.theme ? THEME_PALETTES[mwOverride.theme] : activePalette;
          const mwIntensity = mwOverride?.intensity ?? 1.0;
          const mwReactivity = mwOverride?.reactivity ?? 1.0;
          const mwMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(mwOverride),
            beatSyncState,
          );
          const mwReactSpeed = THREE.MathUtils.clamp(mwOverride?.milkyWayReactSpeed ?? 1.0, 0.05, 2.0);
          const targetMwEnergy = mwMetrics.overallEnergy * mwReactivity;
          const mwReactLambda = 0.25 + 18.0 * mwReactSpeed * mwReactSpeed;
          smoothedMilkyWayEnergy = THREE.MathUtils.damp(
            smoothedMilkyWayEnergy,
            targetMwEnergy,
            mwReactLambda,
            delta,
          );
          if (!reducedMotion) {
            milkyWayElapsed += delta * mwReactSpeed;
          }
          milkyWayMesh.position.copy(camera.position);
          milkyWayMat.uniforms.uTime.value = reducedMotion ? 0 : milkyWayElapsed;
          milkyWayMat.uniforms.uEnergy.value = smoothedMilkyWayEnergy;
          milkyWayMat.uniforms.uPrimaryColor.value.setHex(mwPalette.tunnelHex);
          milkyWayMat.uniforms.uAccentColor.value.setHex(mwPalette.accentHex);
          milkyWayMat.uniforms.uNebulaColor.value.setHex(mwPalette.nebulaHex);
          milkyWayMat.uniforms.uTilt.value = THREE.MathUtils.degToRad(mwOverride?.milkyWayTilt ?? 33);
          milkyWayMat.uniforms.uRoll.value = THREE.MathUtils.degToRad(mwOverride?.milkyWayRoll ?? 19);
          milkyWayMat.uniforms.uBandWidth.value = mwOverride?.milkyWayBandWidth ?? 1.0;
          milkyWayMat.uniforms.uCoreBrightness.value = mwOverride?.milkyWayCoreBrightness ?? 1.0;
          milkyWayMat.uniforms.uDustContrast.value = mwOverride?.milkyWayDustContrast ?? 1.0;
          milkyWayMat.uniforms.uStarDensity.value = mwOverride?.milkyWayStarDensity ?? 1.0;
          milkyWayMat.uniforms.uDriftSpeed.value = mwOverride?.milkyWayDriftSpeed ?? 1.0;
          const tunnelSkyFade =
            tunnelState.fadeOpacity <= 0.01 || !activeEffects.solidTunnel
              ? 0.96
              : Math.max(0.22, 1.0 - tunnelState.fadeOpacity * 0.78);
          milkyWayMat.uniforms.uOpacity.value = Math.min(
            1.0,
            THREE.MathUtils.lerp(tunnelSkyFade, 0.96, starfieldWeight) * mwIntensity,
          );
        }

        // Update Volumetric Nebula Clouds (independently layerable in every environment)
        const showNebulae = activeEffects.nebulaClouds;
        nebulaGroup.visible = showNebulae;
        if (showNebulae) {
          const nebulaOverride = clipOverrides.nebulaClouds;
          const nebulaPalette = nebulaOverride?.theme
            ? THEME_PALETTES[nebulaOverride.theme]
            : activePalette;
          const nebulaMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(nebulaOverride),
            beatSyncState,
          );
          const nebulaIntensity = nebulaOverride?.intensity ?? 1.0;
          const nebulaReactivity = nebulaOverride?.reactivity ?? 1.0;
          const nebulaCount = Math.max(
            1,
            Math.min(
              nebulaClouds.length,
              Math.round(nebulaOverride?.nebulaCount ?? nebulaClouds.length),
            ),
          );
          const nebulaScaleMult = nebulaOverride?.nebulaScale ?? 1.0;
          const nebulaDriftMult = nebulaOverride?.nebulaDriftSpeed ?? 1.0;
          const nebulaSpread = nebulaOverride?.nebulaSpread ?? 1.0;
          const nebulaCustomColor = nebulaOverride?.nebulaCustomColor;
          const tunnelSpaceVisibility =
            tunnelState.fadeOpacity <= 0.01 || !activeEffects.solidTunnel
              ? 1.0
              : tunnelState.phase === 'IN_SPACE'
                ? 1.0
                : tunnelState.phase === 'GLIDING_TO_SPACE'
                  ? Math.min(
                      1.0,
                      Math.max(0.55, 1.0 - tunnelState.fadeOpacity * 0.45, tunnelState.exitGlideTime / 1.8),
                    )
                  : Math.max(0.55, 1.0 - tunnelState.fadeOpacity * 0.45);
          const spaceVisibility = THREE.MathUtils.lerp(
            tunnelSpaceVisibility,
            1.0,
            starfieldWeight,
          );
          camera.getWorldDirection(_tmpVecB);
          _tmpVecC.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
          _tmpVecD.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
          for (let i = 0; i < nebulaClouds.length; i++) {
            const c = nebulaClouds[i];
            c.sprite.visible = i < nebulaCount;
            if (!c.sprite.visible) continue;
            _tmpVecA.copy(c.sprite.position).sub(camera.position);
            const forwardDot = _tmpVecA.dot(_tmpVecB);
            if (forwardDot < -120 || _tmpVecA.lengthSq() > 540 * 540 * Math.max(1, nebulaSpread)) {
              const lateral = (Math.random() - 0.5) * 340 * nebulaSpread;
              const vertical = (Math.random() - 0.5) * 280 * nebulaSpread;
              const forwardDist = (300 + Math.random() * 200) * Math.max(0.65, nebulaSpread * 0.9);
              c.sprite.position
                .copy(camera.position)
                .addScaledVector(_tmpVecC, lateral)
                .addScaledVector(_tmpVecD, vertical)
                .addScaledVector(_tmpVecB, forwardDist);
            }
            if (nebulaCustomColor) {
              c.material.color.set(nebulaCustomColor);
            } else {
              const cloudColor =
                c.colorSlot === 0
                  ? nebulaPalette.tunnelHex
                  : c.colorSlot === 1
                    ? nebulaPalette.accentHex
                    : nebulaPalette.starHex;
              c.material.color.setHex(cloudColor);
            }
            if (!reducedMotion) {
              c.material.rotation +=
                delta * (0.025 + (i % 3) * 0.01) * (i % 2 === 0 ? 1 : -1) * nebulaDriftMult;
            }
            c.material.opacity = Math.min(
              1.0,
              (0.24 + nebulaMetrics.midEnergy * 0.24 * nebulaReactivity) *
                nebulaIntensity *
                spaceVisibility *
                (0.8 + 0.2 * Math.sin(elapsed * 0.6 * nebulaDriftMult + c.driftPhase)),
            );
            const pulseScale =
              c.baseScale *
              nebulaScaleMult *
              (0.8 + 0.2 * nebulaIntensity) *
              (1.0 +
                nebulaMetrics.highEnergy * 0.16 * nebulaReactivity +
                Math.sin(elapsed * 0.4 * nebulaDriftMult + c.driftPhase) * 0.06);
            c.sprite.scale.set(pulseScale, pulseScale, 1);
          }
        }

        // Update Bass Shockwave Pulses (N-up capable)
        const shockOverride = clipOverrides.bassShockwaves;
        const shockPalette = shockOverride?.theme
          ? THEME_PALETTES[shockOverride.theme]
          : null;
        const shockIntensity = shockOverride?.intensity ?? 1.0;
        const shockReactivity = shockOverride?.reactivity ?? 1.0;
        const shockColorHex = shockOverride?.shockwaveColor;
        const shockShape: ShockwaveShape = shockOverride?.shockwaveShape ?? 'ring';
        const shockSpeed = shockOverride?.shockwaveSpeed ?? 1.0;
        const shockRotation = shockOverride?.shockwaveRotation ?? 0;
        const shockReverse = Boolean(shockOverride?.shockwaveReverse);
        const shockBand = shockOverride?.shockwaveTriggerBand ?? 'bass';
        const shockThresholdBase = shockOverride?.shockwaveThreshold ?? 0.72;
        const shockCooldownDuration = shockOverride?.shockwaveCooldown ?? 0.42;
        const shockThickness = shockOverride?.shockwaveThickness ?? 1.0;
        const shockMaxRadius = shockOverride?.shockwaveMaxRadius ?? 1.0;
        const shockNupCount = Math.max(
          1,
          Math.min(MAX_NUP_INSTANCES, Math.round(shockOverride?.shockwaveCount ?? 1)),
        );
        const shockSpread = shockOverride?.shockwaveSpread ?? 1.0;
        const shockFallbackBand: AudioBandAssignment =
          shockBand === 'mid' || shockBand === 'high' ? shockBand : 'bass';
        const shockActiveBands = resolveInstanceBands(
          shockNupCount,
          shockOverride?.shockwaveBands,
          shockFallbackBand,
        );
        const shockAnglesDeg = resolveInstanceNumbers(
          shockNupCount,
          shockOverride?.shockwaveAngles,
          shockOverride?.shockwaveAngle ?? 0,
        );
        const shockTiltsDeg = resolveInstanceNumbers(
          shockNupCount,
          shockOverride?.shockwaveTilts,
          shockOverride?.shockwaveTilt ?? 0,
        );
        const shockYawsDeg = resolveInstanceNumbers(
          shockNupCount,
          shockOverride?.shockwaveYaws,
          shockOverride?.shockwaveYaw ?? 0,
        );
        const targetShockGeo = getShockwaveGeometry(shockShape, shockThickness);
        const shockThreshold = Math.max(
          0.14,
          (shockThresholdBase * 0.56) / Math.max(0.4, shockReactivity),
        );
        const beatPulse = isPlaying ? engine.getBeatPulse() : 0;

        camera.getWorldDirection(_tmpVecA);
        _tmpVecB.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
        _tmpVecC.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

        const shockMaxExpand =
          (!starfieldCruiseActive && tunnelState.phase === 'INSIDE_TUNNEL' ? 22 : 34) *
          shockMaxRadius;
        const shockSpreadX = 4.6 * shockSpread;
        const shockSpreadY = 3.1 * shockSpread;

        const shockBeatSync = isClipBeatSynced(shockOverride);
        for (let sIdx = 0; sIdx < MAX_NUP_INSTANCES; sIdx++) {
          if (shockwaveCooldowns[sIdx] > 0) {
            shockwaveCooldowns[sIdx] = Math.max(
              0,
              shockwaveCooldowns[sIdx] - delta * shockSpeed,
            );
          }
          if (sIdx >= shockNupCount) continue;
          if (
            !activeEffects.bassShockwaves ||
            reducedMotion ||
            (!shockBeatSync && shockwaveCooldowns[sIdx] > 0)
          ) {
            continue;
          }

          const useDropMode =
            shockNupCount === 1 &&
            shockBand === 'drop' &&
            !shockOverride?.shockwaveBands?.length;
          const slotBand = shockActiveBands[sIdx];
          const bandEnergy =
            slotBand === 'mid'
              ? metrics.midEnergy * 1.45
              : slotBand === 'high'
                ? metrics.highEnergy * 2.1
                : slotBand === 'all'
                  ? (metrics.overallEnergy * 0.72 + metrics.bassEnergy * 0.45) * 1.15
                  : metrics.bassEnergy;
          const bassTransientHit =
            (slotBand === 'bass' || slotBand === 'all') &&
            metrics.bassEnergy >
              Math.max(
                0.2,
                metrics.rollingBassAvg *
                  (1.04 + Math.max(0, shockThresholdBase - 0.35) * 0.32),
              );
          const shockTriggered = shockBeatSync
            ? isPlaying && beatSyncState.gridBeatHit
            : useDropMode
              ? tunnelState.dropFlash > Math.max(0.35, shockThresholdBase) ||
                (isPlaying &&
                  beatPulse > Math.max(0.42, shockThresholdBase * 0.85) &&
                  metrics.bassEnergy > Math.max(0.18, metrics.rollingBassAvg * 0.95))
              : (isPlaying && (bandEnergy > shockThreshold || bassTransientHit)) ||
                tunnelState.dropFlash > 0.78;

          if (shockTriggered) {
            let waveSlot = shockwaves.find((s) => !s.active);
            if (!waveSlot && shockBeatSync && shockwaves.length > 0) {
              // Recycle the oldest active ring so beat-synced pulses never drop
              waveSlot = shockwaves.reduce((oldest, cur) =>
                cur.age / cur.maxAge > oldest.age / oldest.maxAge ? cur : oldest,
              );
            }
            if (waveSlot) {
              const nupSlot = computeNupSlotOffset(
                sIdx,
                shockNupCount,
                shockSpreadX,
                shockSpreadY,
              );
              waveSlot.active = true;
              waveSlot.age = 0;
              waveSlot.spinAngle = 0;
              waveSlot.reverse = shockReverse;
              waveSlot.slotIndex = sIdx;
              waveSlot.offsetX = nupSlot.x;
              waveSlot.offsetY = nupSlot.y;
              waveSlot.scaleFactor = shockNupCount === 1 ? 1.0 : nupSlot.scaleFactor;
              waveSlot.maxAge =
                !starfieldCruiseActive && tunnelState.phase === 'INSIDE_TUNNEL' ? 0.75 : 1.05;
              waveSlot.forward.copy(_tmpVecA);
              waveSlot.origin.copy(camera.position).addScaledVector(_tmpVecA, 12);
              waveSlot.mesh.geometry = targetShockGeo;
              const initDepth = waveSlot.reverse ? 54 : 12;
              const initDepthScale = initDepth / 12;
              waveSlot.mesh.position
                .copy(camera.position)
                .addScaledVector(_tmpVecA, initDepth)
                .addScaledVector(_tmpVecB, waveSlot.offsetX * initDepthScale)
                .addScaledVector(_tmpVecC, waveSlot.offsetY * initDepthScale);
              waveSlot.mesh.quaternion.copy(camera.quaternion);
              const initYawRad = THREE.MathUtils.degToRad(shockYawsDeg[sIdx] ?? 0);
              const initTiltRad = THREE.MathUtils.degToRad(shockTiltsDeg[sIdx] ?? 0);
              const initRollRad = THREE.MathUtils.degToRad(shockAnglesDeg[sIdx] ?? 0);
              if (initYawRad !== 0) waveSlot.mesh.rotateY(initYawRad);
              if (initTiltRad !== 0) waveSlot.mesh.rotateX(initTiltRad);
              if (initRollRad !== 0) waveSlot.mesh.rotateZ(initRollRad);
              const initRadius =
                (waveSlot.reverse ? 1.8 + shockMaxExpand : 1.8) * waveSlot.scaleFactor;
              waveSlot.mesh.scale.setScalar(initRadius);
              waveSlot.mesh.visible = true;
              shockwaveCooldowns[sIdx] = shockCooldownDuration;
            }
          }
        }
        let shockwavePeakPulse = 0;
        for (let i = 0; i < shockwaves.length; i++) {
          const sw = shockwaves[i];
          if (!sw.active) continue;
          sw.age += delta * shockSpeed;
          const t = sw.age / sw.maxAge;
          if (t >= 1.0 || !activeEffects.bassShockwaves) {
            sw.active = false;
            sw.mesh.visible = false;
            continue;
          }
          if (sw.mesh.geometry !== targetShockGeo) {
            sw.mesh.geometry = targetShockGeo;
          }
          sw.spinAngle += delta * shockRotation;
          const u = sw.reverse ? 1.0 - t : t;
          const depth = 12 + u * 42;
          const depthScale = depth / 12;
          sw.mesh.position
            .copy(camera.position)
            .addScaledVector(_tmpVecA, depth)
            .addScaledVector(_tmpVecB, sw.offsetX * depthScale)
            .addScaledVector(_tmpVecC, sw.offsetY * depthScale);
          const angleSlotIdx = Math.min(sw.slotIndex, shockAnglesDeg.length - 1);
          const yawRad = THREE.MathUtils.degToRad(shockYawsDeg[angleSlotIdx] ?? 0);
          const tiltRad = THREE.MathUtils.degToRad(shockTiltsDeg[angleSlotIdx] ?? 0);
          const rollRad =
            THREE.MathUtils.degToRad(shockAnglesDeg[angleSlotIdx] ?? 0) + sw.spinAngle;
          sw.mesh.quaternion.copy(camera.quaternion);
          if (yawRad !== 0) sw.mesh.rotateY(yawRad);
          if (tiltRad !== 0) sw.mesh.rotateX(tiltRad);
          if (rollRad !== 0) sw.mesh.rotateZ(rollRad);
          sw.mesh.scale.setScalar((1.8 + u * shockMaxExpand) * sw.scaleFactor);
          const colorSlot = shockNupCount > 1 ? sw.slotIndex : i;
          if (shockColorHex) {
            sw.material.color.set(shockColorHex);
          } else if (shockPalette) {
            sw.material.color.setHex(
              colorSlot % 2 === 0 ? shockPalette.accentHex : shockPalette.tunnelHex,
            );
          } else {
            sw.material.color.copy(
              colorSlot % 2 === 0 ? tunnelState.accentColor : tunnelState.primaryColor,
            );
          }
          sw.material.opacity = sw.reverse
            ? Math.min(1.0, Math.pow(t, 0.45) * (1.0 - Math.pow(t, 4)) * 0.9 * shockIntensity)
            : Math.min(1.0, (1.0 - t) * (1.0 - t) * 0.85 * shockIntensity);
          if (sw.material.opacity > shockwavePeakPulse) {
            shockwavePeakPulse = sw.material.opacity;
          }
        }

        // Update Independent 3D Starfield System
        const starPalette = starOverride?.theme
          ? THEME_PALETTES[starOverride.theme]
          : activePalette;
        starfieldSystem.updateVisuals(camera, {
          enabled: activeEffects.starfield,
          starfieldWeight,
          isStarfieldCruise: isStarfieldMode && starfieldCruiseActive,
          useSprites: !isSoftwareGl,
          stateProgress,
          metrics: starMetrics,
          reducedMotion,
          delta,
          intensity: starOverride?.intensity,
          reactivity: starOverride?.reactivity,
          palette: starPalette,
          colorMode: starOverride?.starColorMode,
          customColor: starOverride?.starCustomColor,
          starSize: starOverride?.starSize,
          starDensity: starOverride?.starDensity,
          starSpeed: starOverride?.starSpeed,
          starReverse: Boolean(starOverride?.starReverse),
          starDirectionYaw: starOverride?.starDirectionYaw,
          starDirectionPitch: starOverride?.starDirectionPitch,
          renderStyle: starOverride?.starRenderStyle,
        });

        // Animate speed streaks smoothly across Starfield transitions
        speedStreaks.visible = activeEffects.speedStreaks;
        if (activeEffects.speedStreaks) {
          const streakOverride = clipOverrides.speedStreaks;
          const streakIntensity = streakOverride?.intensity ?? 1.0;
          const streakReactivity = streakOverride?.reactivity ?? 1.0;
          const streakLengthMult = streakOverride?.streakLength ?? 1.0;
          const streakSpeedMult = streakOverride?.streakSpeed ?? 1.0;
          const streakDensity = streakOverride?.streakDensity ?? 1.0;
          const streakSpreadMult = streakOverride?.streakSpread ?? 1.0;
          const streakColorMode = streakOverride?.streakColorMode ?? 'auto';
          const streakCustomColors = resolveStreakCustomColors(
            streakOverride?.streakCustomColors,
            streakOverride?.streakCustomColor,
          );
          const { yaw: streakYaw, pitch: streakPitch } = resolveMotionAngles(
            streakOverride?.streakDirectionYaw,
            streakOverride?.streakDirectionPitch,
            streakOverride?.streakReverse,
          );
          const yawRad = THREE.MathUtils.degToRad(streakYaw);
          const pitchRad = THREE.MathUtils.degToRad(streakPitch);
          const cosP = Math.cos(pitchRad);
          const dirX = Math.sin(yawRad) * cosP;
          const dirY = Math.sin(pitchRad);
          const dirZ = Math.cos(yawRad) * cosP;
          const lateralFactor = Math.min(1, Math.hypot(dirX, dirY));
          const streakPalette = streakOverride?.theme
            ? THEME_PALETTES[streakOverride.theme]
            : null;
          const activeStreakCount = Math.max(
            8,
            Math.min(streakCount, Math.round(streakCount * streakDensity)),
          );
          streakGeo.setDrawRange(0, activeStreakCount * 2);

          const streakMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(streakOverride),
            beatSyncState,
          );
          const streakAdvance =
            THREE.MathUtils.lerp(75, 150, starfieldWeight) *
            speedMultiplier *
            streakSpeedMult *
            delta;
          const streakLen =
            THREE.MathUtils.lerp(
              7,
              7 + (reducedMotion ? 0 : streakMetrics.bassEnergy * 12 * streakReactivity),
              starfieldWeight,
            ) *
            streakLengthMult *
            (1 + lateralFactor * 0.65);
          const streakSpread = THREE.MathUtils.lerp(44, 68, starfieldWeight) * streakSpreadMult;
          const halfBase = streakSpread * 0.5;
          const zMin = -260;
          const zMax = 12;

          const dirSig = `${Math.round(streakYaw)}|${Math.round(streakPitch)}`;
          if (dirSig !== prevStreakDirSig) {
            prevStreakDirSig = dirSig;
            for (let i = 0; i < streakCount; i++) {
              const idx = i * 6;
              const rz = zMin - Math.random() * 20 + Math.random() * (zMax - zMin);
              const d = Math.max(24, -rz);
              const bx = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, d * 1.15 * streakSpreadMult),
                lateralFactor,
              );
              const by = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, d * 0.72 * streakSpreadMult),
                lateralFactor,
              );
              streakPos[idx] = (Math.random() * 2 - 1) * bx;
              streakPos[idx + 1] = (Math.random() * 2 - 1) * by;
              streakPos[idx + 2] = rz;
            }
          }

          for (let i = 0; i < activeStreakCount; i++) {
            const idx = i * 6;
            let x = streakPos[idx] + dirX * streakAdvance;
            let y = streakPos[idx + 1] + dirY * streakAdvance;
            let z = streakPos[idx + 2] + dirZ * streakAdvance;

            const depth = Math.max(24, -z);
            const boundX = THREE.MathUtils.lerp(
              halfBase,
              Math.max(halfBase, depth * 1.15 * streakSpreadMult),
              lateralFactor,
            );
            const boundY = THREE.MathUtils.lerp(
              halfBase,
              Math.max(halfBase, depth * 0.72 * streakSpreadMult),
              lateralFactor,
            );

            if (z > zMax) {
              z = zMin - Math.random() * 40;
              const dNew = Math.max(24, -z);
              const bx = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, dNew * 1.15 * streakSpreadMult),
                lateralFactor,
              );
              const by = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, dNew * 0.72 * streakSpreadMult),
                lateralFactor,
              );
              x = (Math.random() * 2 - 1) * bx;
              y = (Math.random() * 2 - 1) * by;
            } else if (z < zMin - 40) {
              z = zMax + Math.random() * 20;
              const dNew = Math.max(24, -z);
              const bx = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, dNew * 1.15 * streakSpreadMult),
                lateralFactor,
              );
              const by = THREE.MathUtils.lerp(
                halfBase,
                Math.max(halfBase, dNew * 0.72 * streakSpreadMult),
                lateralFactor,
              );
              x = (Math.random() * 2 - 1) * bx;
              y = (Math.random() * 2 - 1) * by;
            }

            if (lateralFactor > 0.001) {
              if (x > boundX) {
                x = -boundX;
                y = (Math.random() * 2 - 1) * boundY;
              } else if (x < -boundX) {
                x = boundX;
                y = (Math.random() * 2 - 1) * boundY;
              }
              if (y > boundY) {
                y = -boundY;
                x = (Math.random() * 2 - 1) * boundX;
              } else if (y < -boundY) {
                y = boundY;
                x = (Math.random() * 2 - 1) * boundX;
              }
            }

            streakPos[idx] = x;
            streakPos[idx + 1] = y;
            streakPos[idx + 2] = z;
            streakPos[idx + 3] = x - dirX * streakLen;
            streakPos[idx + 4] = y - dirY * streakLen;
            streakPos[idx + 5] = z - dirZ * streakLen;
          }
          streakPosAttr.needsUpdate = true;

          const tunnelStreakOpacity =
            tunnelState.phase === 'IN_SPACE' || tunnelState.phase === 'GLIDING_TO_SPACE'
              ? 0.16 + streakMetrics.midEnergy * 0.15 * streakReactivity
              : Math.max(
                  0.1,
                  Math.min(0.75, speedMultiplier * 0.26 + tunnelState.dropFlash * 0.25),
                );
          const starfieldStreakOpacity = Math.min(
            0.85,
            0.34 +
              (streakMetrics.bassEnergy * 0.35 + streakMetrics.highEnergy * 0.2) * streakReactivity,
          );
          streakMat.opacity = Math.min(
            1.0,
            THREE.MathUtils.lerp(tunnelStreakOpacity, starfieldStreakOpacity, starfieldWeight) *
              streakIntensity,
          );
          if (streakColorMode === 'custom') {
            const customSig = `custom|${streakCustomColors.join(',')}`;
            if (customSig !== lastStreakColorSig) {
              lastStreakColorSig = customSig;
              const paletteColors = streakCustomColors.map((hex) => new THREE.Color(hex));
              for (let i = 0; i < streakCount; i++) {
                const c = paletteColors[i % paletteColors.length];
                const idx = i * 6;
                streakColors[idx] = c.r;
                streakColors[idx + 1] = c.g;
                streakColors[idx + 2] = c.b;
                streakColors[idx + 3] = c.r;
                streakColors[idx + 4] = c.g;
                streakColors[idx + 5] = c.b;
              }
              streakColorAttr.needsUpdate = true;
            }
            streakMat.color.setHex(0xffffff);
          } else {
            if (lastStreakColorSig !== 'solid-white') {
              lastStreakColorSig = 'solid-white';
              streakColors.fill(1);
              streakColorAttr.needsUpdate = true;
            }
            if (streakColorMode === 'primary') {
              if (streakPalette) {
                streakMat.color.setHex(streakPalette.tunnelHex);
              } else {
                streakMat.color.copy(tunnelState.primaryColor);
              }
            } else if (streakColorMode === 'accent') {
              if (streakPalette) {
                streakMat.color.setHex(streakPalette.accentHex);
              } else {
                streakMat.color.copy(tunnelState.accentColor);
              }
            } else if (streakPalette) {
              streakMat.color.setHex(streakPalette.tunnelHex);
            } else {
              streakMat.color.copy(
                !starfieldCruiseActive && tunnelState.phase === 'APPROACHING_PORTAL'
                  ? tunnelState.accentColor
                  : tunnelState.primaryColor,
              );
            }
          }
          speedStreaks.position.copy(camera.position);
          speedStreaks.quaternion.copy(camera.quaternion);
        }

        const tunnelOrder = layerOrderMap.tunnel;
        const portalOrder = layerOrderMap.warpPortals;
        const ringsOrder =
          !activeEffects.tunnelRings && tunnelState.ringsActive
            ? lastActiveRingsOrder
            : layerOrderMap.tunnelRings;
        const vectorOrder = layerOrderMap.vectorModels;
        const robotDjOrder = layerOrderMap.robotDj;
        const spikeBallOrder = layerOrderMap.spikeBall;
        const planeOrder = layerOrderMap.plane3d;
        const cloudOrder = layerOrderMap.cloudFlythrough;
        const cityOrder = layerOrderMap.cityFlythrough;
        const doomOrder = layerOrderMap.doomMaze;
        const starOrder = layerOrderMap.starfield;
        const milkyOrder = layerOrderMap.milkyWaySky;
        const nebulaOrder = layerOrderMap.nebulaClouds;
        const streakOrder = layerOrderMap.speedStreaks;
        const shockOrder = layerOrderMap.bassShockwaves;

        const hasDepthWriterBelow = (order: number) =>
          (activeEffects.tunnel && order > tunnelOrder) ||
          (activeEffects.warpPortals && order > portalOrder) ||
          (activeEffects.cityFlythrough && order > cityOrder) ||
          (activeEffects.doomMaze && order > doomOrder);

        // 3D objects positioned inside the city corridor must depth-test against buildings
        const depthTestFor3dInCity = (order: number) =>
          !(activeEffects.tunnel && order > tunnelOrder) &&
          !(activeEffects.warpPortals && order > portalOrder) &&
          !(activeEffects.doomMaze && order > doomOrder) &&
          (cityResult.active || !(activeEffects.cityFlythrough && order > cityOrder));

        const hasAnyVisibleLayerBelow = (order: number) =>
          (activeEffects.nebulaClouds && order > nebulaOrder) ||
          (activeEffects.starfield && order > starOrder) ||
          (activeEffects.plane3d && order > planeOrder) ||
          (activeEffects.cloudFlythrough && order > cloudOrder) ||
          (activeEffects.cityFlythrough && order > cityOrder) ||
          (activeEffects.doomMaze && order > doomOrder) ||
          (activeEffects.tunnel && order > tunnelOrder) ||
          ((activeEffects.tunnelRings || tunnelState.ringsActive) && order > ringsOrder) ||
          (activeEffects.warpPortals && order > portalOrder) ||
          (activeEffects.vectorModels && order > vectorOrder) ||
          (activeEffects.robotDj && order > robotDjOrder) ||
          (activeEffects.spikeBall && order > spikeBallOrder) ||
          (activeEffects.speedStreaks && order > streakOrder) ||
          (activeEffects.bassShockwaves && order > shockOrder);

        milkyWayMesh.renderOrder = milkyOrder;
        milkyWayMat.depthTest = !hasDepthWriterBelow(milkyOrder);
        milkyWayMat.uniforms.uOverlayMode.value = hasAnyVisibleLayerBelow(milkyOrder) ? 1.0 : 0.0;

        const nebulaDepthTest = !hasDepthWriterBelow(nebulaOrder);
        for (let i = 0; i < nebulaClouds.length; i++) {
          nebulaClouds[i].sprite.renderOrder = nebulaOrder;
          nebulaClouds[i].material.depthTest = nebulaDepthTest;
        }

        starfieldSystem.setLayerOrder(starOrder, !hasDepthWriterBelow(starOrder));

        // Update 3D Cloud & Storm Flythrough (supports world-locked South-Sun City Sky Link)
        const cloudOverride = clipOverrides.cloudFlythrough;
        const cloudPalette = cloudOverride?.theme
          ? THEME_PALETTES[cloudOverride.theme]
          : activePalette;
        const citySkyFromCityClip = Boolean(cityResult.active && cityOverride?.cityCloudSky);
        const cloudEnabled = activeEffects.cloudFlythrough || citySkyFromCityClip;
        const citySkyMode = Boolean(cloudOverride?.cloudCitySkyLink) || citySkyFromCityClip;
        const cloudResult = cloudFlythroughSystem.update({
          enabled: cloudEnabled,
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(activeEffects.cloudFlythrough ? cloudOverride : cityOverride),
            beatSyncState,
          ),
          reducedMotion,
          palette: cloudPalette,
          storminess: cloudOverride?.cloudStorminess,
          speed: cloudOverride?.cloudSpeed,
          density: cloudOverride?.cloudDensity,
          rain: cloudOverride?.cloudRain,
          lightning: cloudOverride?.cloudLightning,
          turbulence: cloudOverride?.cloudTurbulence,
          flightMode: cloudOverride?.cloudFlightMode,
          gapSeek: cloudOverride?.cloudGapSeek,
          cloudColor: cloudOverride?.cloudColor,
          lightningColor: cloudOverride?.cloudLightningColor,
          citySkyMode,
          cityGroundY: cityResult.active ? cityResult.groundY : -18,
          sunElevation: cloudOverride?.cloudSunElevation ?? 22,
          cityRenderOrder: cityResult.active ? cityOrder : undefined,
          intensity: activeEffects.cloudFlythrough
            ? cloudOverride?.intensity
            : (cityOverride?.intensity ?? 1.0) * cityResult.edgeFadeFactor,
          reactivity: activeEffects.cloudFlythrough
            ? cloudOverride?.reactivity
            : (cityOverride?.reactivity ?? 1.0),
          renderOrder: cloudOrder,
          depthTest: !hasDepthWriterBelow(cloudOrder),
        });

        // Blend atmospheric horizon fog smoothly when Cloud Sky is linked, thinning out in high orbit
        if (scene.fog instanceof THREE.FogExp2) {
          const altFogScale =
            cityResult.active && !skipCityCamera && cityResult.spaceAltitudeFactor > 0.001
              ? THREE.MathUtils.lerp(1.0, 0.08, Math.pow(cityResult.spaceAltitudeFactor, 0.65))
              : 1.0;
          if (cloudResult.citySkyActive && cityResult.active) {
            scene.fog.color.copy(cloudResult.horizonColor);
            scene.fog.density =
              THREE.MathUtils.lerp(0.0036, 0.0058, cloudResult.storminess) * altFogScale;
          } else if (doomResult.active && !skipDoomCamera) {
            scene.fog.color.copy(doomResult.fogColor);
            scene.fog.density = doomResult.fogDensity;
          } else {
            scene.fog.color.setHex(0x030308);
            const baseFogDensity = activeEffects.tunnel ? 0.0055 : 0.0085;
            scene.fog.density = baseFogDensity * altFogScale;
          }
        }

        const cityGuide = cityResult.active ? cityFlythroughSystem.getCityGuide() : undefined;
        const companionEffect = activeEffects.cityFlythrough
          ? (cityOverride?.cityCompanionEffect ?? 'none')
          : 'none';
        const companionScale = cityOverride?.cityCompanionScale ?? 1.0;
        const companionDist = cityOverride?.cityCompanionDistance ?? 1.0;

        const planeOverride = clipOverrides.plane3d;
        const planePalette = planeOverride?.theme
          ? THEME_PALETTES[planeOverride.theme]
          : activePalette;
        plane3dSystem.update({
          enabled: activeEffects.plane3d,
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(planeOverride),
            beatSyncState,
          ),
          reducedMotion,
          palette: planePalette,
          style: planeOverride?.planeStyle,
          mirror: planeOverride?.planeMirror,
          elevation: planeOverride?.planeElevation,
          tilt: planeOverride?.planeTilt,
          speed: planeOverride?.planeSpeed,
          reverse: planeOverride?.planeReverse,
          distance: planeOverride?.planeDistance,
          directionYaw: planeOverride?.planeDirectionYaw,
          directionPitch: planeOverride?.planeDirectionPitch,
          gridScale: planeOverride?.planeGridScale,
          waveAmp: planeOverride?.planeWaveAmp,
          waveFreq: planeOverride?.planeWaveFreq,
          fillOpacity: planeOverride?.planeFillOpacity,
          primaryColor: planeOverride?.planePrimaryColor,
          accentColor: planeOverride?.planeAccentColor,
          textureUrl: planeOverride?.planeTextureUrl,
          textureMirror: planeOverride?.planeTextureMirror,
          intensity: planeOverride?.intensity,
          reactivity: planeOverride?.reactivity,
          renderOrder: planeOrder,
          depthTest: depthTestFor3dInCity(planeOrder),
        });

        const cloudGuide = cloudResult.active ? cloudFlythroughSystem.getCloudGuide() : undefined;
        const planeGuide = activeEffects.plane3d ? plane3dSystem.getPlaneGuide() : undefined;
        if (activeEffects.tunnelRings || tunnelState.ringsActive) {
          tunnelSystem.applyRingFollowGuide({
            followTarget: clipOverrides.tunnelRings?.ringFollowTarget ?? 'none',
            cloudGuide,
            cityGuide,
            planeGuide,
          });
        }
        const tunnelGuide =
          activeEffects.tunnel && !cityResult.active && !starfieldCruiseActive
            ? {
                active: true,
                radius: tunnelSystem.getActiveRadius(),
                sampleSpineAhead: tunnelSystem.sampleSpineAhead,
              }
            : undefined;

        const vectorCompanionActive =
          !activeEffects.vectorModels && companionEffect === 'vectorModels';
        const vectorOverride = clipOverrides.vectorModels;
        const vectorPalette = vectorCompanionActive
          ? cityPalette
          : vectorOverride?.theme
            ? THEME_PALETTES[vectorOverride.theme]
            : activePalette;
        vectorModelSystem.update({
          enabled: activeEffects.vectorModels || vectorCompanionActive,
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(vectorCompanionActive ? cityOverride : vectorOverride),
            beatSyncState,
          ),
          reducedMotion,
          palette: vectorPalette,
          customModels: customVectorModelsRef.current,
          modelId: vectorCompanionActive
            ? (cityOverride?.cityCompanionModelId ?? 'preset-starfighter')
            : vectorOverride?.vectorModelId,
          motionMode: vectorCompanionActive ? 'fly' : vectorOverride?.vectorMotionMode,
          renderStyle: vectorOverride?.vectorRenderStyle,
          scale: vectorCompanionActive ? companionScale : vectorOverride?.vectorScale,
          count: vectorCompanionActive ? 1 : vectorOverride?.vectorCount,
          speed: vectorOverride?.vectorSpeed,
          distance: vectorCompanionActive ? companionDist : vectorOverride?.vectorDistance,
          audioPulse: vectorOverride?.vectorAudioPulse,
          intensity: vectorCompanionActive ? cityOverride?.intensity : vectorOverride?.intensity,
          reactivity: vectorCompanionActive ? cityOverride?.reactivity : vectorOverride?.reactivity,
          edgeColor: vectorCompanionActive
            ? cityOverride?.cityPrimaryColor
            : vectorOverride?.vectorEdgeColor,
          faceCamera: vectorOverride?.vectorFaceCamera,
          cityGuide,
          planeGuide,
          tunnelGuide,
          renderOrder: vectorCompanionActive ? cityOrder + 5 : vectorOrder,
          depthTest: vectorCompanionActive ? true : depthTestFor3dInCity(vectorOrder),
        });

        const spikeCompanionActive =
          !activeEffects.spikeBall && companionEffect === 'spikeBall';
        const spikeBallRuns: (NonNullable<EffectLayerOverridesMap['spikeBall']> | undefined)[] =
          cueModeRef.current === 'timeline'
            ? [...activeSpikeBallOverrides]
            : activeEffects.spikeBall
              ? [clipOverrides.spikeBall]
              : [];
        if (spikeCompanionActive) {
          spikeBallRuns.push({
            intensity: cityOverride?.intensity ?? 1.0,
            reactivity: cityOverride?.reactivity ?? 1.0,
            theme: cityOverride?.theme,
            spikeBallScale: companionScale,
            spikeBallDistance: companionDist,
            spikeBallPrimaryColor: cityOverride?.cityPrimaryColor,
            spikeBallAccentColor: cityOverride?.cityAccentColor,
          });
        }
        while (spikeBallPool.length < spikeBallRuns.length) {
          spikeBallPool.push(createSpikeBallSystem(scene));
        }
        const spikeBallFreqData = isPlaying ? engine.getFrequencyData() : undefined;
        const spikeBallBeatPulse = isPlaying ? engine.getBeatPulse() : 0;
        const spikeBallDepthTest = depthTestFor3dInCity(spikeBallOrder);
        for (let i = 0; i < spikeBallPool.length; i++) {
          const sys = spikeBallPool[i];
          if (i >= spikeBallRuns.length) {
            sys.group.visible = false;
            continue;
          }
          const spikeBallOverride = spikeBallRuns[i];
          const spikeBallPalette = spikeBallOverride?.theme
            ? THEME_PALETTES[spikeBallOverride.theme]
            : activePalette;
          sys.update({
            enabled: true,
            camera,
            delta,
            elapsed,
            metrics,
            frequencyData: spikeBallFreqData,
            reducedMotion,
            palette: spikeBallPalette,
            style: spikeBallOverride?.spikeBallStyle,
            band: spikeBallOverride?.spikeBallBand,
            count: spikeBallOverride?.spikeBallCount,
            bands: spikeBallOverride?.spikeBallBands,
            spread: spikeBallOverride?.spikeBallSpread,
            scale: spikeBallOverride?.spikeBallScale,
            spikeHeight: spikeBallOverride?.spikeBallHeight,
            spikeDensity: spikeBallOverride?.spikeBallDensity,
            spinSpeed: spikeBallOverride?.spikeBallSpin,
            spinDirection: spikeBallOverride?.spikeBallSpinDir,
            spinMode: spikeBallOverride?.spikeBallSpinMode,
            distance: spikeBallOverride?.spikeBallDistance,
            posX: spikeBallOverride?.spikeBallPosX,
            posY: spikeBallOverride?.spikeBallPosY,
            primaryColor: spikeBallOverride?.spikeBallPrimaryColor,
            accentColor: spikeBallOverride?.spikeBallAccentColor,
            beatSync: isClipBeatSynced(spikeBallOverride),
            beatPulse: isClipBeatSynced(spikeBallOverride) ? spikeBallBeatPulse : 0,
            followTunnel: spikeBallOverride?.spikeBallFollowTunnel,
            fadeFactor: spikeBallOverride?.fadeFactor,
            sampleTunnelSpine: tunnelSystem.sampleSpineAhead,
            cityGuide,
            intensity: spikeBallOverride?.intensity,
            reactivity: spikeBallOverride?.reactivity,
            renderOrder:
              (spikeCompanionActive && i === spikeBallRuns.length - 1
                ? cityOrder + 5
                : spikeBallOrder) +
              (spikeBallRuns.length - 1 - i) * 0.05,
            depthTest:
              spikeCompanionActive && i === spikeBallRuns.length - 1 ? true : spikeBallDepthTest,
          });
        }

        const robotDjOverride = clipOverrides.robotDj;
        const robotDjPalette = robotDjOverride?.theme
          ? THEME_PALETTES[robotDjOverride.theme]
          : activePalette;
        const djLaserOv = clipOverrides.laserBeams;
        const djTeslaOv = clipOverrides.teslaArcs;
        const djLaserPal = djLaserOv?.theme ? THEME_PALETTES[djLaserOv.theme] : activePalette;
        const djTeslaPal = djTeslaOv?.theme ? THEME_PALETTES[djTeslaOv.theme] : activePalette;
        const robotDjResult = robotDjSystem.update({
          enabled: activeEffects.robotDj,
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(robotDjOverride),
            beatSyncState,
          ),
          frequencyData: spikeBallFreqData,
          beatPulse: spikeBallBeatPulse,
          reducedMotion,
          palette: robotDjPalette,
          actionMode: robotDjOverride?.robotDjAction,
          finish: robotDjOverride?.robotDjFinish,
          cameraMode: robotDjOverride?.robotDjCameraMode,
          orbitSpeed: robotDjOverride?.robotDjOrbitSpeed,
          scale: robotDjOverride?.robotDjScale,
          distance: robotDjOverride?.robotDjDistance,
          posX: robotDjOverride?.robotDjPosX,
          posY: robotDjOverride?.robotDjPosY,
          showStage: robotDjOverride?.robotDjShowStage,
          fadeFactor: robotDjOverride?.fadeFactor,
          intensity: robotDjOverride?.intensity,
          reactivity: robotDjOverride?.reactivity,
          renderOrder: robotDjOrder,
          depthTest: !hasDepthWriterBelow(robotDjOrder),
          syncWorldCamera: robotDjOverride?.robotDjSyncWorld !== false,
          stageLighting: {
            laserActive: activeEffects.laserBeams,
            laserPrimaryColor:
              djLaserOv?.laserPrimaryColor ??
              `#${djLaserPal.tunnelHex.toString(16).padStart(6, '0')}`,
            laserAccentColor:
              djLaserOv?.laserAccentColor ??
              `#${djLaserPal.accentHex.toString(16).padStart(6, '0')}`,
            laserIntensity: djLaserOv?.intensity ?? 1.0,
            laserSpeed: djLaserOv?.laserSpeed ?? 1.0,
            teslaActive: activeEffects.teslaArcs,
            teslaColor:
              djTeslaOv?.teslaPrimaryColor ??
              `#${djTeslaPal.tunnelHex.toString(16).padStart(6, '0')}`,
            teslaIntensity: djTeslaOv?.intensity ?? 1.0,
            shockwavePulse: activeEffects.bassShockwaves ? shockwavePeakPulse : 0,
            shockwaveColor:
              shockColorHex ??
              `#${(shockPalette ?? activePalette).accentHex.toString(16).padStart(6, '0')}`,
          },
        });

        const boingCompanionActive =
          !activeEffects.boingBall && companionEffect === 'boingBall';
        const glenzCompanionActive =
          !activeEffects.glenzVectors && companionEffect === 'glenzVectors';
        const boingOv = clipOverrides.boingBall;
        const copperOv = clipOverrides.copperBars;
        const bobsOv = clipOverrides.vectorBobs;
        const plasmaOv = clipOverrides.plasmaField;
        const glenzOv = clipOverrides.glenzVectors;
        const retroTheme =
          boingOv?.theme ??
          copperOv?.theme ??
          bobsOv?.theme ??
          plasmaOv?.theme ??
          glenzOv?.theme ??
          (boingCompanionActive || glenzCompanionActive ? cityOverride?.theme : undefined);
        retroEffectsSystem.update({
          camera,
          delta,
          elapsed,
          metrics,
          reducedMotion,
          palette: retroTheme ? THEME_PALETTES[retroTheme] : activePalette,
          cityGuide,
          boingBall: {
            enabled: activeEffects.boingBall || boingCompanionActive,
            style: boingOv?.boingStyle,
            scale: boingCompanionActive ? companionScale : boingOv?.boingScale,
            bounceHeight: boingOv?.boingBounceHeight,
            speed: boingOv?.boingSpeed,
            spin: boingOv?.boingSpin,
            floorGrid: boingCompanionActive ? false : boingOv?.boingFloorGrid,
            primaryColor: boingCompanionActive
              ? cityOverride?.cityPrimaryColor
              : boingOv?.boingPrimaryColor,
            accentColor: boingCompanionActive
              ? cityOverride?.cityAccentColor
              : boingOv?.boingAccentColor,
            intensity: boingCompanionActive ? cityOverride?.intensity : boingOv?.intensity,
            reactivity: boingCompanionActive ? cityOverride?.reactivity : boingOv?.reactivity,
            metrics: applyBeatSyncMetrics(
              metrics,
              isClipBeatSynced(boingCompanionActive ? cityOverride : boingOv),
              beatSyncState,
            ),
            beatSync: isClipBeatSynced(boingCompanionActive ? cityOverride : boingOv),
            beatPulse: isClipBeatSynced(boingCompanionActive ? cityOverride : boingOv)
              ? beatSyncState.beatEnv
              : 0,
            renderOrder: boingCompanionActive ? cityOrder + 5 : layerOrderMap.boingBall,
            depthTest: boingCompanionActive ? true : depthTestFor3dInCity(layerOrderMap.boingBall),
          },
          copperBars: {
            enabled: activeEffects.copperBars,
            style: copperOv?.copperStyle,
            count: copperOv?.copperCount,
            speed: copperOv?.copperSpeed,
            spread: copperOv?.copperSpread,
            thickness: copperOv?.copperThickness,
            intensity: copperOv?.intensity,
            reactivity: copperOv?.reactivity,
            metrics: applyBeatSyncMetrics(metrics, isClipBeatSynced(copperOv), beatSyncState),
            renderOrder: layerOrderMap.copperBars,
            depthTest: !hasDepthWriterBelow(layerOrderMap.copperBars),
          },
          vectorBobs: {
            enabled: activeEffects.vectorBobs,
            pattern: bobsOv?.bobsPattern,
            customPath: bobsOv?.bobsCustomPath,
            showPathLine: bobsOv?.bobsShowPathLine,
            count: bobsOv?.bobsCount,
            scale: bobsOv?.bobsScale,
            speed: bobsOv?.bobsSpeed,
            primaryColor: bobsOv?.bobsPrimaryColor,
            accentColor: bobsOv?.bobsAccentColor,
            intensity: bobsOv?.intensity,
            reactivity: bobsOv?.reactivity,
            metrics: applyBeatSyncMetrics(metrics, isClipBeatSynced(bobsOv), beatSyncState),
            renderOrder: layerOrderMap.vectorBobs,
            depthTest: depthTestFor3dInCity(layerOrderMap.vectorBobs),
          },
          plasmaField: {
            enabled: activeEffects.plasmaField,
            style: plasmaOv?.plasmaStyle,
            scale: plasmaOv?.plasmaScale,
            size: plasmaOv?.plasmaSize,
            speed: plasmaOv?.plasmaSpeed,
            complexity: plasmaOv?.plasmaComplexity,
            distance: plasmaOv?.plasmaDistance,
            intensity: plasmaOv?.intensity,
            reactivity: plasmaOv?.reactivity,
            metrics: applyBeatSyncMetrics(metrics, isClipBeatSynced(plasmaOv), beatSyncState),
            renderOrder: layerOrderMap.plasmaField,
            depthTest: !hasDepthWriterBelow(layerOrderMap.plasmaField),
          },
          glenzVectors: {
            enabled: activeEffects.glenzVectors || glenzCompanionActive,
            shape: glenzOv?.glenzShape,
            morphShapes: glenzOv?.glenzMorphShapes,
            morphSpeed: glenzOv?.glenzMorphSpeed,
            count: glenzOv?.glenzCount,
            bands: glenzOv?.glenzBands,
            spread: glenzOv?.glenzSpread,
            scale: glenzCompanionActive ? companionScale : glenzOv?.glenzScale,
            spin: glenzOv?.glenzSpin,
            opacity: glenzOv?.glenzOpacity,
            primaryColor: glenzCompanionActive
              ? cityOverride?.cityPrimaryColor
              : glenzOv?.glenzPrimaryColor,
            accentColor: glenzCompanionActive
              ? cityOverride?.cityAccentColor
              : glenzOv?.glenzAccentColor,
            intensity: glenzCompanionActive ? cityOverride?.intensity : glenzOv?.intensity,
            reactivity: glenzCompanionActive ? cityOverride?.reactivity : glenzOv?.reactivity,
            metrics: applyBeatSyncMetrics(
              metrics,
              isClipBeatSynced(glenzCompanionActive ? cityOverride : glenzOv),
              beatSyncState,
            ),
            triggerPulse: isClipBeatSynced(glenzCompanionActive ? cityOverride : glenzOv)
              ? Math.max(glenzTriggerPulse, beatSyncState.beatEnv * 0.72)
              : glenzTriggerPulse,
            renderOrder: glenzCompanionActive ? cityOrder + 5 : layerOrderMap.glenzVectors,
            depthTest: glenzCompanionActive
              ? true
              : depthTestFor3dInCity(layerOrderMap.glenzVectors),
          },
        });

        const milkdropOv = clipOverrides.milkdrop;
        const milkdropBeatSync = isClipBeatSynced(milkdropOv);
        const expTarget = exportResolutionRef.current;
        milkdropSystem.update({
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(metrics, milkdropBeatSync, beatSyncState),
          reducedMotion,
          audioEngine: engine,
          customPresets: customMilkdropPresetsRef.current,
          viewportWidth: expTarget ? expTarget.width : window.innerWidth,
          viewportHeight: expTarget ? expTarget.height : window.innerHeight,
          isExporting: Boolean(expTarget),
          params: {
            enabled: activeEffects.milkdrop,
            presetId: milkdropOv?.milkdropPresetId,
            autoCycle: milkdropOv?.milkdropAutoCycle,
            cycleSeconds: milkdropOv?.milkdropCycleSeconds,
            blendSeconds: milkdropOv?.milkdropBlendSeconds,
            blendMode: milkdropOv?.milkdropBlendMode,
            scale: milkdropOv?.milkdropScale,
            distance: milkdropOv?.milkdropDistance,
            speed: milkdropOv?.milkdropSpeed,
            intensity: milkdropOv?.intensity,
            reactivity: milkdropOv?.reactivity,
            triggerPulse: milkdropBeatSync
              ? Math.max(effectTriggerPulses.milkdrop ?? 0, beatSyncState.beatEnv * 0.72)
              : (effectTriggerPulses.milkdrop ?? 0),
            renderOrder: layerOrderMap.milkdrop,
            depthTest: !hasDepthWriterBelow(layerOrderMap.milkdrop),
          },
        });

        const imageWarpOv = clipOverrides.imageWarp;
        const imageWarpBeatSync = isClipBeatSynced(imageWarpOv);
        imageWarpSystem.update({
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(metrics, imageWarpBeatSync, beatSyncState),
          palette: imageWarpOv?.theme ? THEME_PALETTES[imageWarpOv.theme] : activePalette,
          reducedMotion,
          customImages: customFractalImagesRef.current,
          viewportWidth: expTarget ? expTarget.width : window.innerWidth,
          viewportHeight: expTarget ? expTarget.height : window.innerHeight,
          params: {
            enabled: activeEffects.imageWarp,
            imageId: imageWarpOv?.imageWarpImageId,
            mode: imageWarpOv?.imageWarpMode,
            colorMode: imageWarpOv?.imageWarpColorMode,
            colorCycleSpeed: imageWarpOv?.imageWarpColorCycleSpeed,
            kaleidoSegments: imageWarpOv?.imageWarpKaleidoSegments,
            warpAmount: imageWarpOv?.imageWarpWarpAmount,
            zoomSpeed: imageWarpOv?.imageWarpZoomSpeed,
            spinSpeed: imageWarpOv?.imageWarpSpinSpeed,
            beatRipple: imageWarpOv?.imageWarpBeatRipple,
            rgbSplit: imageWarpOv?.imageWarpRgbSplit,
            reliefHeight: imageWarpOv?.imageWarpReliefHeight,
            reliefTilt: imageWarpOv?.imageWarpReliefTilt,
            wireframe: imageWarpOv?.imageWarpWireframe,
            blendMode: imageWarpOv?.imageWarpBlendMode,
            lumaKey: imageWarpOv?.imageWarpLumaKey,
            scale: imageWarpOv?.imageWarpScale,
            distance: imageWarpOv?.imageWarpDistance,
            autoCycle: imageWarpOv?.imageWarpAutoCycle,
            beatSwitch: imageWarpOv?.imageWarpBeatSwitch,
            cycleSeconds: imageWarpOv?.imageWarpCycleSeconds,
            blendSeconds: imageWarpOv?.imageWarpBlendSeconds,
            showcase: imageWarpOv?.imageWarpShowcase,
            showcaseHold: imageWarpOv?.imageWarpShowcaseHold,
            showcaseStepSeconds: imageWarpOv?.imageWarpShowcaseStepSeconds,
            showcaseModes: imageWarpOv?.imageWarpShowcaseModes,
            intensity: imageWarpOv?.intensity,
            reactivity: imageWarpOv?.reactivity,
            triggerPulse: imageWarpBeatSync
              ? Math.max(effectTriggerPulses.imageWarp ?? 0, beatSyncState.beatEnv * 0.72)
              : (effectTriggerPulses.imageWarp ?? 0),
            renderOrder: layerOrderMap.imageWarp,
            depthTest: !hasDepthWriterBelow(layerOrderMap.imageWarp),
          },
        });

        const neonArtOv = clipOverrides.neonArt;
        const neonArtBeatSync = isClipBeatSynced(neonArtOv);
        neonArtSystem.update({
          camera,
          delta,
          elapsed,
          metrics: applyBeatSyncMetrics(metrics, neonArtBeatSync, beatSyncState),
          palette: neonArtOv?.theme ? THEME_PALETTES[neonArtOv.theme] : activePalette,
          reducedMotion,
          viewportWidth: expTarget ? expTarget.width : window.innerWidth,
          viewportHeight: expTarget ? expTarget.height : window.innerHeight,
          params: {
            enabled: activeEffects.neonArt,
            style: neonArtOv?.neonArtStyle,
            palette: neonArtOv?.neonArtPalette,
            speed: neonArtOv?.neonArtSpeed,
            complexity: neonArtOv?.neonArtComplexity,
            hdrGlow: neonArtOv?.neonArtHdrGlow,
            colorShift: neonArtOv?.neonArtColorShift,
            contrast: neonArtOv?.neonArtContrast,
            blendMode: neonArtOv?.neonArtBlendMode,
            scale: neonArtOv?.neonArtScale,
            distance: neonArtOv?.neonArtDistance,
            autoCycle: neonArtOv?.neonArtAutoCycle,
            cycleSeconds: neonArtOv?.neonArtCycleSeconds,
            blendSeconds: neonArtOv?.neonArtBlendSeconds,
            primaryColor: neonArtOv?.neonArtPrimaryColor,
            accentColor: neonArtOv?.neonArtAccentColor,
            intensity: neonArtOv?.intensity,
            reactivity: neonArtOv?.reactivity,
            triggerPulse: neonArtBeatSync
              ? Math.max(effectTriggerPulses.neonArt ?? 0, beatSyncState.beatEnv * 0.72)
              : (effectTriggerPulses.neonArt ?? 0),
            renderOrder: layerOrderMap.neonArt,
            depthTest: !hasDepthWriterBelow(layerOrderMap.neonArt),
          },
        });

        const laserCompanionActive =
          !activeEffects.laserBeams && companionEffect === 'laserBeams';
        const fractalCompanionActive =
          !activeEffects.fractalCore && companionEffect === 'fractalCore';
        const teslaCompanionActive =
          !activeEffects.teslaArcs && companionEffect === 'teslaArcs';
        const laserOv = clipOverrides.laserBeams;
        const fractalOv = clipOverrides.fractalCore;
        const swarmOv = clipOverrides.particleSwarm;
        const teslaOv = clipOverrides.teslaArcs;
        const modernTheme =
          laserOv?.theme ??
          fractalOv?.theme ??
          swarmOv?.theme ??
          teslaOv?.theme ??
          (laserCompanionActive || fractalCompanionActive || teslaCompanionActive
            ? cityOverride?.theme
            : undefined);
        const djStageGuide = robotDjResult.active ? robotDjResult.stageGuide : undefined;
        const laserOrderResolved = djStageGuide
          ? Math.max(layerOrderMap.laserBeams, robotDjOrder + 0.6)
          : laserCompanionActive
            ? cityOrder + 5
            : layerOrderMap.laserBeams;
        const swarmOrderResolved = djStageGuide
          ? Math.max(layerOrderMap.particleSwarm, robotDjOrder + 0.7)
          : layerOrderMap.particleSwarm;
        const teslaOrderResolved = djStageGuide
          ? Math.max(layerOrderMap.teslaArcs, robotDjOrder + 0.8)
          : teslaCompanionActive
            ? cityOrder + 5
            : layerOrderMap.teslaArcs;
        const shockOrderResolved = djStageGuide
          ? Math.max(shockOrder, robotDjOrder + 0.9)
          : shockOrder;

        modernEffectsSystem.update({
          camera,
          delta,
          elapsed,
          metrics,
          reducedMotion,
          palette: modernTheme ? THEME_PALETTES[modernTheme] : activePalette,
          cityGuide,
          robotDjGuide: djStageGuide,
          laserBeams: {
            enabled: activeEffects.laserBeams || laserCompanionActive,
            layout: laserOv?.laserLayout,
            direction: laserOv?.laserDirection,
            count: laserOv?.laserCount,
            nupCount: laserOv?.laserNupCount,
            bands: laserOv?.laserBands,
            nupSpread: laserOv?.laserNupSpread,
            speed: laserOv?.laserSpeed,
            spread: laserOv?.laserSpread,
            distance: laserCompanionActive ? companionDist : laserOv?.laserDistance,
            posX: laserOv?.laserPosX,
            posY: laserOv?.laserPosY,
            primaryColor: laserCompanionActive
              ? cityOverride?.cityPrimaryColor
              : laserOv?.laserPrimaryColor,
            accentColor: laserCompanionActive
              ? cityOverride?.cityAccentColor
              : laserOv?.laserAccentColor,
            intensity: laserCompanionActive ? cityOverride?.intensity : laserOv?.intensity,
            reactivity: laserCompanionActive ? cityOverride?.reactivity : laserOv?.reactivity,
            metrics: applyBeatSyncMetrics(
              metrics,
              isClipBeatSynced(laserCompanionActive ? cityOverride : laserOv),
              beatSyncState,
            ),
            renderOrder: laserOrderResolved,
            depthTest:
              djStageGuide || laserCompanionActive
                ? true
                : depthTestFor3dInCity(layerOrderMap.laserBeams),
          },
          fractalCore: {
            enabled: activeEffects.fractalCore || fractalCompanionActive,
            style: fractalOv?.fractalStyle,
            count: fractalOv?.fractalCount,
            bands: fractalOv?.fractalBands,
            spread: fractalOv?.fractalSpread,
            scale: fractalCompanionActive ? companionScale : fractalOv?.fractalScale,
            morph: fractalOv?.fractalMorph,
            spin: fractalOv?.fractalSpin,
            primaryColor: fractalCompanionActive
              ? cityOverride?.cityPrimaryColor
              : fractalOv?.fractalPrimaryColor,
            accentColor: fractalCompanionActive
              ? cityOverride?.cityAccentColor
              : fractalOv?.fractalAccentColor,
            intensity: fractalCompanionActive ? cityOverride?.intensity : fractalOv?.intensity,
            reactivity: fractalCompanionActive ? cityOverride?.reactivity : fractalOv?.reactivity,
            metrics: applyBeatSyncMetrics(
              metrics,
              isClipBeatSynced(fractalCompanionActive ? cityOverride : fractalOv),
              beatSyncState,
            ),
            triggerPulse: isClipBeatSynced(fractalCompanionActive ? cityOverride : fractalOv)
              ? Math.max(fractalTriggerPulse, beatSyncState.beatEnv * 0.72)
              : fractalTriggerPulse,
            renderOrder: fractalCompanionActive ? cityOrder + 5 : layerOrderMap.fractalCore,
            depthTest: fractalCompanionActive
              ? true
              : depthTestFor3dInCity(layerOrderMap.fractalCore),
          },
          particleSwarm: {
            enabled: activeEffects.particleSwarm,
            style: swarmOv?.swarmStyle,
            density: swarmOv?.swarmDensity,
            speed: swarmOv?.swarmSpeed,
            spread: swarmOv?.swarmSpread,
            size: swarmOv?.swarmSize,
            primaryColor: swarmOv?.swarmPrimaryColor,
            accentColor: swarmOv?.swarmAccentColor,
            intensity: swarmOv?.intensity,
            reactivity: swarmOv?.reactivity,
            metrics: applyBeatSyncMetrics(metrics, isClipBeatSynced(swarmOv), beatSyncState),
            enterProgress: swarmOv?.fadeInProgress,
            exitProgress: swarmOv?.fadeOutProgress,
            renderOrder: swarmOrderResolved,
            depthTest: djStageGuide ? true : depthTestFor3dInCity(layerOrderMap.particleSwarm),
          },
          teslaArcs: {
            enabled: activeEffects.teslaArcs || teslaCompanionActive,
            layout: teslaOv?.teslaLayout,
            count: teslaOv?.teslaCount,
            jitter: teslaOv?.teslaJitter,
            speed: teslaOv?.teslaSpeed,
            primaryColor: teslaCompanionActive
              ? cityOverride?.cityPrimaryColor
              : teslaOv?.teslaPrimaryColor,
            accentColor: teslaCompanionActive
              ? cityOverride?.cityAccentColor
              : teslaOv?.teslaAccentColor,
            intensity: teslaCompanionActive ? cityOverride?.intensity : teslaOv?.intensity,
            reactivity: teslaCompanionActive ? cityOverride?.reactivity : teslaOv?.reactivity,
            metrics: applyBeatSyncMetrics(
              metrics,
              isClipBeatSynced(teslaCompanionActive ? cityOverride : teslaOv),
              beatSyncState,
            ),
            renderOrder: teslaOrderResolved,
            depthTest:
              djStageGuide || teslaCompanionActive
                ? true
                : depthTestFor3dInCity(layerOrderMap.teslaArcs),
          },
        });

        speedStreaks.renderOrder = streakOrder;
        streakMat.depthTest = !hasDepthWriterBelow(streakOrder);

        const shockDepthTest = djStageGuide ? true : !hasDepthWriterBelow(shockOrder);
        if (djStageGuide && activeEffects.bassShockwaves) {
          _tmpVecA.set(0, 0.12 * djStageGuide.stageScale, 0).applyQuaternion(djStageGuide.stageQuaternion);
          for (let i = 0; i < shockwaves.length; i++) {
            const sw = shockwaves[i];
            if (sw.active) {
              const t = Math.min(1, sw.age / Math.max(0.001, sw.maxAge));
              const u = sw.reverse ? 1.0 - t : t;
              sw.mesh.position.copy(djStageGuide.stagePosition).add(_tmpVecA);
              sw.mesh.quaternion.copy(djStageGuide.stageQuaternion);
              sw.mesh.rotateX(Math.PI * 0.5);
              if (sw.spinAngle !== 0) sw.mesh.rotateZ(sw.spinAngle);
              sw.mesh.scale.setScalar(
                (0.55 + u * 4.8 * shockMaxRadius) * djStageGuide.stageScale * sw.scaleFactor,
              );
            }
            sw.mesh.renderOrder = shockOrderResolved;
            sw.material.depthTest = true;
          }
        } else {
          for (let i = 0; i < shockwaves.length; i++) {
            shockwaves[i].mesh.renderOrder = shockOrder;
            shockwaves[i].material.depthTest = shockDepthTest;
          }
        }

        const hasDepthWriterBelowTunnel =
          (activeEffects.warpPortals && tunnelOrder > portalOrder) ||
          (activeEffects.cityFlythrough && tunnelOrder > cityOrder) ||
          (activeEffects.doomMaze && tunnelOrder > doomOrder) ||
          (activeEffects.vectorModels && tunnelOrder > vectorOrder) ||
          (activeEffects.boingBall && tunnelOrder > layerOrderMap.boingBall) ||
          (activeEffects.robotDj && tunnelOrder > robotDjOrder) ||
          (activeEffects.spikeBall && tunnelOrder > spikeBallOrder) ||
          (activeEffects.fractalCore && tunnelOrder > layerOrderMap.fractalCore);

        tunnelSystem.setLayerOrder({
          orders: {
            tunnel: tunnelOrder,
            tunnelRings: ringsOrder,
            warpPortals: portalOrder,
          },
          depthTests: {
            tunnel: true,
            tunnelRings: tunnelAutoRingsEnabled ? true : !hasDepthWriterBelow(ringsOrder),
            warpPortals: true,
          },
          clearDepthBefore: {
            tunnel: hasDepthWriterBelowTunnel,
            warpPortals: activeEffects.tunnel && portalOrder > tunnelOrder,
          },
          beginFrame: () => ++renderFrameCounter,
        });

        // Render via EffectComposer or direct render
        const bloomOverride = clipOverrides.bloomGlow;
        const bloomIntensity = bloomOverride?.intensity ?? 1.0;
        const bloomReactivity = bloomOverride?.reactivity ?? 1.0;
        const warpOverride = clipOverrides.warpAberration;
        const warpIntensity = warpOverride?.intensity ?? 1.0;
        const warpReactivity = warpOverride?.reactivity ?? 1.0;
        const crtOverride = clipOverrides.crtGlitch;
        const crtIntensity = crtOverride?.intensity ?? 1.0;
        const crtReactivity = crtOverride?.reactivity ?? 1.0;
        const exitEdgeBlur = reducedMotion ? tunnelState.exitBlur * 0.45 : tunnelState.exitBlur;
        const usePostProcessing =
          activeEffects.bloomGlow ||
          activeEffects.warpAberration ||
          activeEffects.crtGlitch ||
          exitEdgeBlur > 0.002;
        const scrollerOverride = clipOverrides.amigaScroller;
        const scrollerPalette = scrollerOverride?.theme
          ? THEME_PALETTES[scrollerOverride.theme]
          : activePalette;
        amigaScrollerSystem.update({
          enabled: activeEffects.amigaScroller,
          delta,
          elapsed,
          reducedMotion,
          palette: scrollerPalette,
          intensity: scrollerOverride?.intensity ?? 1.0,
          reactivity: scrollerOverride?.reactivity,
          metrics: applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(scrollerOverride),
            beatSyncState,
          ),
          text: resolveScrollerText(
            scrollerOverride?.scrollerText,
            trackTitleRef.current,
            scrollerOverride?.scrollerIncludeTrackName,
          ),
          mode: scrollerOverride?.scrollerMode,
          style: scrollerOverride?.scrollerStyle,
          font: scrollerOverride?.scrollerFont,
          customColor: scrollerOverride?.scrollerColor,
          speed: scrollerOverride?.scrollerSpeed,
          waveAmp: scrollerOverride?.scrollerWaveAmp,
          waveFreq: scrollerOverride?.scrollerWaveFreq,
          fontSize: scrollerOverride?.scrollerFontSize,
          letterSpacing: scrollerOverride?.scrollerLetterSpacing,
          posY: scrollerOverride?.scrollerPosY,
          glow: scrollerOverride?.scrollerGlow,
          shadow: scrollerOverride?.scrollerShadow,
          showBars: scrollerOverride?.scrollerShowBars,
          audioTarget: scrollerOverride?.scrollerAudioTarget,
          backdropOpacity: scrollerOverride?.scrollerBackdropOpacity,
          barHeight: scrollerOverride?.scrollerBarHeight,
          barColor: scrollerOverride?.scrollerBarColor,
          align: scrollerOverride?.scrollerAlign,
          maxWidth: scrollerOverride?.scrollerMaxWidth,
          showCursor: scrollerOverride?.scrollerShowCursor,
          loopDelay: scrollerOverride?.scrollerLoopDelay,
          clipKey: `${activeScrollerClipId}|${scrollerResetEpoch}`,
        });

        const configureGlobalPostPasses = () => {
          const bloomMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(bloomOverride),
            beatSyncState,
          );
          const warpMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(warpOverride),
            beatSyncState,
          );
          const crtMetrics = applyBeatSyncMetrics(
            metrics,
            isClipBeatSynced(crtOverride),
            beatSyncState,
          );
          bloomPass.enabled = activeEffects.bloomGlow;
          bloomPass.threshold = bloomOverride?.bloomThreshold ?? 0.76;
          bloomPass.radius = bloomOverride?.bloomRadius ?? 0.38;
          const bloomDropBoost = bloomOverride?.bloomDropBoost ?? 1.0;
          bloomPass.strength =
            (0.36 +
              (reducedMotion
                ? 0
                : bloomMetrics.bassEnergy * 0.34 * bloomReactivity +
                  tunnelState.dropFlash * 0.4 * bloomDropBoost)) *
            bloomIntensity;

          const warpAmountMult = warpOverride?.aberrationAmount ?? 1.0;
          const warpVignetteMult = warpOverride?.aberrationVignette ?? 1.0;
          const warpEdgeBlurExtra = warpOverride?.aberrationEdgeBlur ?? 0.0;
          const warpDrive = warpOverride?.aberrationDrive ?? 'bass';
          const warpDriveEnergy =
            warpDrive === 'constant'
              ? 0.65
              : warpDrive === 'overall'
                ? warpMetrics.overallEnergy
                : warpMetrics.bassEnergy;
          warpPass.enabled =
            activeEffects.warpAberration || exitEdgeBlur > 0.002 || warpEdgeBlurExtra > 0.002;
          warpPass.uniforms.uAmount.value =
            !activeEffects.warpAberration || reducedMotion
              ? 0
              : (0.0012 +
                  warpDriveEnergy * 0.0042 * warpReactivity +
                  (!starfieldCruiseActive && tunnelState.phase === 'APPROACHING_PORTAL'
                    ? tunnelState.diveProgress * 0.0055
                    : 0)) *
                warpIntensity *
                warpAmountMult;
          warpPass.uniforms.uVignette.value =
            (activeEffects.warpAberration
              ? (0.24 + warpDriveEnergy * 0.14 * warpReactivity) * warpIntensity * warpVignetteMult
              : 0) +
            exitEdgeBlur * 0.32;
          warpPass.uniforms.uEdgeBlur.value = Math.min(
            1.0,
            exitEdgeBlur + (activeEffects.warpAberration ? warpEdgeBlurExtra : 0),
          );

          crtGlitchPass.enabled = activeEffects.crtGlitch;
          if (activeEffects.crtGlitch) {
            crtGlitchPass.uniforms.uTime.value = elapsed;
            crtGlitchPass.uniforms.uScanlines.value = crtOverride?.crtScanlines ?? 1.0;
            crtGlitchPass.uniforms.uGlitch.value = reducedMotion
              ? 0
              : (crtOverride?.crtGlitchAmount ?? 1.0) *
                (0.25 + (crtMetrics.bassEnergy * 1.15 + crtMetrics.highEnergy * 0.65) * crtReactivity);
            crtGlitchPass.uniforms.uCurvature.value = crtOverride?.crtCurvature ?? 0.8;
            crtGlitchPass.uniforms.uRgbShift.value =
              (crtOverride?.crtRgbShift ?? 1.0) * (1 + crtMetrics.bassEnergy * 0.8 * crtReactivity);
            crtGlitchPass.uniforms.uIntensity.value = crtIntensity;
          }
        };

        // Check whether any active 3D scene clip has per-clip Post-FX attached
        type SceneLayerRenderEntry = {
          objects: THREE.Object3D[];
          order: number;
          postFx?: ClipPostFxSettings;
          fadeFactor: number;
          additive: boolean;
        };

        const tunnelLayerObjs = tunnelSystem.getLayerObjects();
        const sceneLayerEntries: SceneLayerRenderEntry[] = [
          {
            objects: [milkyWayMesh],
            order: layerOrderMap.milkyWaySky,
            postFx: clipOverrides.milkyWaySky?.postFx,
            fadeFactor: clipOverrides.milkyWaySky?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [nebulaGroup],
            order: layerOrderMap.nebulaClouds,
            postFx: clipOverrides.nebulaClouds?.postFx,
            fadeFactor: clipOverrides.nebulaClouds?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: [starfieldSystem.starField],
            order: layerOrderMap.starfield,
            postFx: clipOverrides.starfield?.postFx,
            fadeFactor: clipOverrides.starfield?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: [milkdropSystem.group],
            order: layerOrderMap.milkdrop,
            postFx: clipOverrides.milkdrop?.postFx,
            fadeFactor: clipOverrides.milkdrop?.fadeFactor ?? 1,
            additive: clipOverrides.milkdrop?.milkdropBlendMode === 'additive',
          },
          {
            objects: [imageWarpSystem.group],
            order: layerOrderMap.imageWarp,
            postFx: clipOverrides.imageWarp?.postFx,
            fadeFactor: clipOverrides.imageWarp?.fadeFactor ?? 1,
            additive: clipOverrides.imageWarp?.imageWarpBlendMode === 'additive',
          },
          {
            objects: [neonArtSystem.group],
            order: layerOrderMap.neonArt,
            postFx: clipOverrides.neonArt?.postFx,
            fadeFactor: clipOverrides.neonArt?.fadeFactor ?? 1,
            additive: clipOverrides.neonArt?.neonArtBlendMode === 'additive',
          },
          {
            objects: [retroEffectsSystem.layerGroups.plasmaField],
            order: layerOrderMap.plasmaField,
            postFx: clipOverrides.plasmaField?.postFx,
            fadeFactor: clipOverrides.plasmaField?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [plane3dSystem.group],
            order: layerOrderMap.plane3d,
            postFx: clipOverrides.plane3d?.postFx,
            fadeFactor: clipOverrides.plane3d?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [cloudFlythroughSystem.group],
            order: layerOrderMap.cloudFlythrough,
            postFx: clipOverrides.cloudFlythrough?.postFx,
            fadeFactor: clipOverrides.cloudFlythrough?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [cityFlythroughSystem.group],
            order: layerOrderMap.cityFlythrough,
            postFx: clipOverrides.cityFlythrough?.postFx,
            fadeFactor: cityResult.active
              ? cityResult.edgeFadeFactor
              : (clipOverrides.cityFlythrough?.fadeFactor ?? 1),
            additive: false,
          },
          {
            objects: [doomMazeSystem.group],
            order: layerOrderMap.doomMaze,
            postFx: clipOverrides.doomMaze?.postFx,
            fadeFactor: clipOverrides.doomMaze?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: tunnelLayerObjs.tunnel,
            order: layerOrderMap.tunnel,
            postFx: clipOverrides.tunnel?.postFx,
            fadeFactor: clipOverrides.tunnel?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: tunnelLayerObjs.tunnelRings,
            order: ringsOrder,
            postFx:
              clipOverrides.tunnelRings?.postFx ??
              (tunnelState.ringsActive ? lastActiveRingsPostFx : undefined),
            fadeFactor:
              clipOverrides.tunnelRings?.fadeFactor ??
              (tunnelState.ringsActive ? lastActiveRingsFadeFactor : 1),
            additive: true,
          },
          {
            objects: tunnelLayerObjs.warpPortals,
            order: layerOrderMap.warpPortals,
            postFx: clipOverrides.warpPortals?.postFx,
            fadeFactor: clipOverrides.warpPortals?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [retroEffectsSystem.layerGroups.copperBars],
            order: layerOrderMap.copperBars,
            postFx: clipOverrides.copperBars?.postFx,
            fadeFactor: clipOverrides.copperBars?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [modernEffectsSystem.layerGroups.laserBeams],
            order: laserOrderResolved,
            postFx: clipOverrides.laserBeams?.postFx,
            fadeFactor: clipOverrides.laserBeams?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: [modernEffectsSystem.layerGroups.particleSwarm],
            order: swarmOrderResolved,
            postFx: clipOverrides.particleSwarm?.postFx,
            fadeFactor: clipOverrides.particleSwarm?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: [vectorModelSystem.group],
            order: layerOrderMap.vectorModels,
            postFx: clipOverrides.vectorModels?.postFx,
            fadeFactor: clipOverrides.vectorModels?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [retroEffectsSystem.layerGroups.glenzVectors],
            order: layerOrderMap.glenzVectors,
            postFx: clipOverrides.glenzVectors?.postFx,
            fadeFactor: clipOverrides.glenzVectors?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [retroEffectsSystem.layerGroups.vectorBobs],
            order: layerOrderMap.vectorBobs,
            postFx: clipOverrides.vectorBobs?.postFx,
            fadeFactor: clipOverrides.vectorBobs?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [retroEffectsSystem.layerGroups.boingBall],
            order: layerOrderMap.boingBall,
            postFx: clipOverrides.boingBall?.postFx,
            fadeFactor: clipOverrides.boingBall?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [modernEffectsSystem.layerGroups.fractalCore],
            order: layerOrderMap.fractalCore,
            postFx: clipOverrides.fractalCore?.postFx,
            fadeFactor: clipOverrides.fractalCore?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [robotDjSystem.group],
            order: layerOrderMap.robotDj,
            postFx: clipOverrides.robotDj?.postFx,
            fadeFactor: clipOverrides.robotDj?.fadeFactor ?? 1,
            additive: false,
          },
          {
            objects: [modernEffectsSystem.layerGroups.teslaArcs],
            order: teslaOrderResolved,
            postFx: clipOverrides.teslaArcs?.postFx,
            fadeFactor: clipOverrides.teslaArcs?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: [speedStreaks],
            order: layerOrderMap.speedStreaks,
            postFx: clipOverrides.speedStreaks?.postFx,
            fadeFactor: clipOverrides.speedStreaks?.fadeFactor ?? 1,
            additive: true,
          },
          {
            objects: shockwaveMeshes,
            order: shockOrderResolved,
            postFx: clipOverrides.bassShockwaves?.postFx,
            fadeFactor: clipOverrides.bassShockwaves?.fadeFactor ?? 1,
            additive: true,
          },
        ];

        for (let i = 0; i < spikeBallPool.length; i++) {
          const sbOverride = activeSpikeBallOverrides[i];
          sceneLayerEntries.push({
            objects: [spikeBallPool[i].group],
            order: layerOrderMap.spikeBall + i * 0.01,
            postFx: sbOverride?.postFx,
            fadeFactor: sbOverride?.fadeFactor ?? 1,
            additive: false,
          });
        }

        const hasAny3dClipPostFx = sceneLayerEntries.some(
          (entry) =>
            hasActiveClipPostFx(entry.postFx) && entry.objects.some((obj) => obj.visible),
        );

        const applyRobotDjOrbitCam = robotDjResult.active && robotDjResult.syncWorldCamera;
        if (applyRobotDjOrbitCam) {
          _savedOrbitCamPos.copy(camera.position);
          _savedOrbitCamQuat.copy(camera.quaternion);
          camera.position.copy(robotDjResult.orbitCameraPos);
          camera.quaternion.copy(robotDjResult.orbitCameraQuat);
          camera.updateMatrixWorld(true);
        }

        if (!hasAny3dClipPostFx) {
          if (usePostProcessing) {
            configureGlobalPostPasses();
            composer.render();
          } else {
            renderer.setRenderTarget(null);
            renderer.render(scene, camera);
          }
        } else {
          // Composite 3D scene layers in stacking order with isolated per-clip Post-FX passes
          sceneLayerEntries.sort((a, b) => a.order - b.order);
          const savedVis: boolean[][] = sceneLayerEntries.map((entry) =>
            entry.objects.map((obj) => obj.visible),
          );
          const setAllHidden = () => {
            for (let i = 0; i < sceneLayerEntries.length; i++) {
              const objs = sceneLayerEntries[i].objects;
              for (let j = 0; j < objs.length; j++) {
                objs[j].visible = false;
              }
            }
          };
          const restoreEntryVis = (idx: number) => {
            const objs = sceneLayerEntries[idx].objects;
            const vis = savedVis[idx];
            for (let j = 0; j < objs.length; j++) {
              objs[j].visible = vis[j];
            }
          };

          const accumTarget = clipPostFxComposer.getAccumTarget();
          const savedBg = scene.background;
          const prevAutoClear = renderer.autoClear;
          const prevTarget = renderer.getRenderTarget();

          // Clear accumulation buffer with scene background color
          renderer.setRenderTarget(accumTarget);
          renderer.autoClear = false;
          renderer.setClearColor(0x030308, 1);
          renderer.clear(true, true, true);

          let renderedAnything = false;
          let idx = 0;
          while (idx < sceneLayerEntries.length) {
            const entry = sceneLayerEntries[idx];
            const entryVisible = savedVis[idx].some(Boolean);
            if (!entryVisible) {
              idx++;
              continue;
            }

            if (hasActiveClipPostFx(entry.postFx)) {
              setAllHidden();
              restoreEntryVis(idx);
              scene.background = null;
              clipPostFxComposer.renderIsolatedClip({
                postFx: entry.postFx!,
                metrics,
                elapsed,
                reducedMotion,
                dropFlash: tunnelState.dropFlash,
                fadeFactor: entry.fadeFactor,
                additive: entry.additive,
                destination: accumTarget,
                renderClip: () => {
                  renderer.render(scene, camera);
                },
              });
              scene.background = savedBg;
              renderedAnything = true;
              idx++;
            } else {
              // Batch consecutive non-Post-FX layers together to preserve depth interaction
              setAllHidden();
              while (
                idx < sceneLayerEntries.length &&
                !hasActiveClipPostFx(sceneLayerEntries[idx].postFx)
              ) {
                restoreEntryVis(idx);
                idx++;
              }
              scene.background = null;
              renderer.setRenderTarget(accumTarget);
              renderer.autoClear = false;
              if (renderedAnything) {
                renderer.clearDepth();
              }
              renderer.render(scene, camera);
              scene.background = savedBg;
              renderedAnything = true;
            }
          }

          // Restore all object visibility flags
          for (let i = 0; i < sceneLayerEntries.length; i++) {
            restoreEntryVis(i);
          }
          scene.background = savedBg;
          renderer.autoClear = prevAutoClear;
          renderer.setRenderTarget(prevTarget);

          // Present accumulated 3D frame through EffectComposer (applies global Post-FX if active, plus OutputPass)
          if (usePostProcessing) {
            configureGlobalPostPasses();
          } else {
            bloomPass.enabled = false;
            warpPass.enabled = false;
            crtGlitchPass.enabled = false;
          }
          renderPass.enabled = false;
          clipPostFxComposer.blitTexture(accumTarget.texture, composer.readBuffer, {
            clear: true,
          });
          composer.render();
          renderPass.enabled = true;
        }

        if (applyRobotDjOrbitCam) {
          camera.position.copy(_savedOrbitCamPos);
          camera.quaternion.copy(_savedOrbitCamQuat);
          camera.updateMatrixWorld(true);
        }

        const spectrumOverride = clipOverrides.spectrumAnalyzer;
        const spectrumPalette = spectrumOverride?.theme
          ? THEME_PALETTES[spectrumOverride.theme]
          : activePalette;
        const vuOverride = clipOverrides.vuMeters;
        const vuPalette = vuOverride?.theme
          ? THEME_PALETTES[vuOverride.theme]
          : activePalette;
        const waveformOverride = clipOverrides.waveformAnalyzer;
        const waveformPalette = waveformOverride?.theme
          ? THEME_PALETTES[waveformOverride.theme]
          : activePalette;

        const globalSensScale = activeEnv.sensitivity / 1.2;

        const baseMeterParams = {
          delta,
          elapsed,
          reducedMotion,
          isPlaying,
          metrics,
          frequencyData: engine.getMeterFrequencyData(),
          timeDomainData: engine.getTimeDomainData(),
          leftTimeDomainData: engine.getLeftTimeDomainData(),
          rightTimeDomainData: engine.getRightTimeDomainData(),
          spectrum: {
            enabled: activeEffects.spectrumAnalyzer,
            intensity: spectrumOverride?.intensity ?? 1.0,
            reactivity: (spectrumOverride?.reactivity ?? 1.0) * globalSensScale,
            palette: spectrumPalette,
            style: spectrumOverride?.spectrumStyle,
            barCount: spectrumOverride?.spectrumBarCount,
            peakHold: spectrumOverride?.spectrumPeakHold,
            glow: spectrumOverride?.spectrumGlow,
            posY: spectrumOverride?.spectrumPosY,
            height: spectrumOverride?.spectrumHeight,
            width: spectrumOverride?.spectrumWidth,
            primaryColor: spectrumOverride?.spectrumPrimaryColor,
            accentColor: spectrumOverride?.spectrumAccentColor,
            beatSync: isClipBeatSynced(spectrumOverride),
            beatPulse: isClipBeatSynced(spectrumOverride) ? beatSyncState.beatEnv : 0,
          },
          vuMeters: {
            enabled: activeEffects.vuMeters,
            intensity: vuOverride?.intensity ?? 1.0,
            reactivity: (vuOverride?.reactivity ?? 1.0) * globalSensScale,
            palette: vuPalette,
            style: vuOverride?.vuStyle,
            layout: vuOverride?.vuLayout,
            peakHold: vuOverride?.vuPeakHold,
            scale: vuOverride?.vuScale,
            posX: vuOverride?.vuPosX,
            posY: vuOverride?.vuPosY,
            primaryColor: vuOverride?.vuPrimaryColor,
            accentColor: vuOverride?.vuAccentColor,
            beatSync: isClipBeatSynced(vuOverride),
            beatPulse: isClipBeatSynced(vuOverride) ? beatSyncState.beatEnv : 0,
          },
          waveform: {
            enabled: activeEffects.waveformAnalyzer,
            intensity: waveformOverride?.intensity ?? 1.0,
            reactivity: (waveformOverride?.reactivity ?? 1.0) * globalSensScale,
            palette: waveformPalette,
            style: waveformOverride?.waveformStyle,
            thickness: waveformOverride?.waveformThickness,
            glow: waveformOverride?.waveformGlow,
            posX: waveformOverride?.waveformPosX,
            posY: waveformOverride?.waveformPosY,
            height: waveformOverride?.waveformHeight,
            width: waveformOverride?.waveformWidth,
            primaryColor: waveformOverride?.waveformPrimaryColor,
            accentColor: waveformOverride?.waveformAccentColor,
            beatSync: isClipBeatSynced(waveformOverride),
            beatPulse: isClipBeatSynced(waveformOverride) ? beatSyncState.beatEnv : 0,
          },
          layerOrder: {
            waveform: layerOrderMap.waveformAnalyzer,
            spectrum: layerOrderMap.spectrumAnalyzer,
            vuMeters: layerOrderMap.vuMeters,
          },
        };

        const scrollerHasPostFx =
          activeEffects.amigaScroller && hasActiveClipPostFx(scrollerOverride?.postFx);
        const spectrumHasPostFx =
          activeEffects.spectrumAnalyzer && hasActiveClipPostFx(spectrumOverride?.postFx);
        const vuHasPostFx =
          activeEffects.vuMeters && hasActiveClipPostFx(vuOverride?.postFx);
        const waveformHasPostFx =
          activeEffects.waveformAnalyzer && hasActiveClipPostFx(waveformOverride?.postFx);

        if (scrollerHasPostFx && amigaScrollerSystem.hasFrame()) {
          clipPostFxComposer.renderIsolatedClip({
            postFx: scrollerOverride!.postFx!,
            metrics,
            elapsed,
            reducedMotion,
            dropFlash: tunnelState.dropFlash,
            fadeFactor: scrollerOverride?.fadeFactor ?? 1,
            additive: false,
            destination: null,
            renderClip: () => {
              amigaScrollerSystem.renderToCurrentTarget(renderer);
            },
          });
        } else {
          amigaScrollerSystem.renderOverlay(renderer);
        }

        if (!spectrumHasPostFx && !vuHasPostFx && !waveformHasPostFx) {
          audioMeterOverlaySystem.update(baseMeterParams);
          audioMeterOverlaySystem.renderOverlay(renderer);
        } else {
          // Render meters without local Post-FX in one pass, then each Post-FX meter in isolation
          const anyPlainMeter =
            (activeEffects.spectrumAnalyzer && !spectrumHasPostFx) ||
            (activeEffects.vuMeters && !vuHasPostFx) ||
            (activeEffects.waveformAnalyzer && !waveformHasPostFx);
          if (anyPlainMeter) {
            audioMeterOverlaySystem.update({
              ...baseMeterParams,
              spectrum: {
                ...baseMeterParams.spectrum,
                enabled: activeEffects.spectrumAnalyzer && !spectrumHasPostFx,
              },
              vuMeters: {
                ...baseMeterParams.vuMeters,
                enabled: activeEffects.vuMeters && !vuHasPostFx,
              },
              waveform: {
                ...baseMeterParams.waveform,
                enabled: activeEffects.waveformAnalyzer && !waveformHasPostFx,
              },
            });
            audioMeterOverlaySystem.renderOverlay(renderer);
          }

          const isolatedMeters: {
            key: 'spectrumAnalyzer' | 'vuMeters' | 'waveformAnalyzer';
            order: number;
            postFx: ClipPostFxSettings;
            fadeFactor: number;
          }[] = [];
          if (waveformHasPostFx) {
            isolatedMeters.push({
              key: 'waveformAnalyzer',
              order: layerOrderMap.waveformAnalyzer,
              postFx: waveformOverride!.postFx!,
              fadeFactor: waveformOverride?.fadeFactor ?? 1,
            });
          }
          if (spectrumHasPostFx) {
            isolatedMeters.push({
              key: 'spectrumAnalyzer',
              order: layerOrderMap.spectrumAnalyzer,
              postFx: spectrumOverride!.postFx!,
              fadeFactor: spectrumOverride?.fadeFactor ?? 1,
            });
          }
          if (vuHasPostFx) {
            isolatedMeters.push({
              key: 'vuMeters',
              order: layerOrderMap.vuMeters,
              postFx: vuOverride!.postFx!,
              fadeFactor: vuOverride?.fadeFactor ?? 1,
            });
          }
          isolatedMeters.sort((a, b) => a.order - b.order);

          for (let m = 0; m < isolatedMeters.length; m++) {
            const meter = isolatedMeters[m];
            audioMeterOverlaySystem.update({
              ...baseMeterParams,
              spectrum: {
                ...baseMeterParams.spectrum,
                enabled: meter.key === 'spectrumAnalyzer',
              },
              vuMeters: {
                ...baseMeterParams.vuMeters,
                enabled: meter.key === 'vuMeters',
              },
              waveform: {
                ...baseMeterParams.waveform,
                enabled: meter.key === 'waveformAnalyzer',
              },
            });
            if (audioMeterOverlaySystem.hasFrame()) {
              clipPostFxComposer.renderIsolatedClip({
                postFx: meter.postFx,
                metrics,
                elapsed,
                reducedMotion,
                dropFlash: tunnelState.dropFlash,
                fadeFactor: meter.fadeFactor,
                additive: false,
                destination: null,
                renderClip: () => {
                  audioMeterOverlaySystem.renderToCurrentTarget(renderer);
                },
              });
            }
          }
        }
        if (pausedRef.current) {
          clearMiniSpectrum();
        } else {
          drawMiniSpectrum(activePalette.barStartCss, activePalette.barEndCss);
        }
        hasRenderedInitialFrame = true;
      }

      if (pausedRef.current) {
        loopActive = false;
        return;
      }

      loopActive = true;
      if (isSoftwareGl) {
        afterDraw(() => tick());
      } else {
        frameId = window.requestAnimationFrame(() => tick());
      }
    };

    suspendLoopRef.current = () => {
      loopActive = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      clearMiniSpectrum();
    };

    resumeLoopRef.current = () => {
      if (isDisposed || loopActive || pausedRef.current) return;
      needsTimerSync = true;
      loopActive = true;
      frameId = window.requestAnimationFrame(() => tick());
    };

    loopActive = true;
    frameId = window.requestAnimationFrame(() => tick());

    return () => {
      isDisposed = true;
      loopActive = false;
      suspendLoopRef.current = null;
      resumeLoopRef.current = null;
      timer.dispose();
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      domElement.removeEventListener('webglcontextlost', handleContextLost);
      domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      domElement.removeEventListener('webglcontextlost', onContextLostFlag);
      domElement.removeEventListener('webglcontextrestored', onContextRestoredFlag);

      tunnelSystem.dispose();
      starfieldSystem.dispose();
      vectorModelSystem.dispose();
      plane3dSystem.dispose();
      cityFlythroughSystem.dispose();
      doomMazeSystem.dispose();
      cloudFlythroughSystem.dispose();
      spikeBallPool.forEach((sys) => sys.dispose());
      robotDjSystem.dispose();
      retroEffectsSystem.dispose();
      modernEffectsSystem.dispose();
      milkdropSystem.dispose();
      imageWarpSystem.dispose();
      neonArtSystem.dispose();
      amigaScrollerSystem.dispose();
      audioMeterOverlaySystem.dispose();
      milkyWayGeo.dispose();
      milkyWayMat.dispose();
      nebulaCloudTex.dispose();
      nebulaClouds.forEach((c) => c.material.dispose());
      shockwaveGeoCache.forEach((geo) => geo.dispose());
      shockwaveGeoCache.clear();
      shockwaves.forEach((s) => s.material.dispose());
      streakGeo.dispose();
      streakMat.dispose();
      envTexture.dispose();
      composer.dispose();
      clipPostFxComposer.dispose();

      applyViewportSizeRef.current = null;
      renderer.dispose();
      if (canvasRefProp.current && canvasRefProp.current.current === domElement) {
        canvasRefProp.current.current = null;
      }
      if (domElement.parentNode === container) {
        container.removeChild(domElement);
      }
    };
  }, [spectrumCanvasRef]);

  return (
    <>
      <div
        ref={mountRef}
        className="fixed inset-0 z-0 w-full h-full bg-[#030308]"
        aria-hidden="true"
      />
      {webglStatus !== 'ok' && (
        <div
          role="status"
          className="fixed inset-0 z-10 flex items-center justify-center bg-[#030308] p-6 text-center"
        >
          <div className="hud-surface max-w-md rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-white mb-2">
              {webglStatus === 'lost' ? 'Graphics Context Interrupted' : 'WebGL Unavailable'}
            </h2>
            <p className="text-sm text-slate-300">
              {webglStatus === 'lost'
                ? 'Your browser paused the 3D viewport. Audio playback continues and visuals will resume automatically when restored.'
                : 'Your browser or device does not support WebGL rendering for the 3D tunnel.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
