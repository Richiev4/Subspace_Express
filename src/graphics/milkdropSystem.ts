import butterchurn from 'butterchurn';
import type { ButterchurnPresetData, ButterchurnVisualizer } from 'butterchurn';
import * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import {
  getAllMilkdropPresets,
  resolveMilkdropPreset,
  type MilkdropPresetEntry,
} from './milkdropPresetDecoder';
import type {
  AudioMetrics,
  CustomMilkdropPreset,
  GpuProfile,
  MilkdropBlendMode,
} from '../types/visualizer';

const _camFwd = new THREE.Vector3();
const _basePos = new THREE.Vector3();

function getButterchurnCreateVisualizer():
  | typeof butterchurn.createVisualizer
  | null {
  const mod = butterchurn as unknown as {
    createVisualizer?: typeof butterchurn.createVisualizer;
    default?: { createVisualizer?: typeof butterchurn.createVisualizer };
  };
  if (typeof mod?.createVisualizer === 'function') {
    return mod.createVisualizer;
  }
  if (typeof mod?.default?.createVisualizer === 'function') {
    return mod.default.createVisualizer;
  }
  return null;
}

export function isWebGL2Available(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl2 = probe.getContext('webgl2');
    if (!gl2) return false;
    gl2.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export interface MilkdropParams {
  enabled: boolean;
  presetId?: string;
  autoCycle?: boolean;
  cycleSeconds?: number;
  blendSeconds?: number;
  blendMode?: MilkdropBlendMode;
  scale?: number;
  distance?: number;
  speed?: number;
  intensity?: number;
  reactivity?: number;
  triggerPulse?: number;
  renderOrder?: number;
  depthTest?: boolean;
}

export interface MilkdropUpdateContext {
  camera: THREE.Camera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  audioEngine?: AudioEngine;
  customPresets?: CustomMilkdropPreset[];
  viewportWidth?: number;
  viewportHeight?: number;
  isExporting?: boolean;
  params: MilkdropParams;
}

export interface MilkdropSystem {
  group: THREE.Group;
  update: (ctx: MilkdropUpdateContext) => void;
  getActivePresetName: () => string;
  isSupported: () => boolean;
  dispose: () => void;
}

function getTargetMilkdropResolution(
  gpuProfile: GpuProfile | undefined,
  viewportW: number,
  viewportH: number,
  isExporting: boolean,
  isPreview: boolean,
): { width: number; height: number } {
  const aspect = Math.max(0.5, Math.min(2.6, viewportW / Math.max(1, viewportH)));
  let maxWidth = 960;
  if (isPreview) {
    maxWidth = 320;
  } else if (isExporting) {
    maxWidth = gpuProfile?.tier === 'high' ? 1600 : gpuProfile?.tier === 'mid' ? 1280 : 854;
  } else {
    switch (gpuProfile?.tier) {
      case 'high':
        maxWidth = 1280;
        break;
      case 'mid':
        maxWidth = 960;
        break;
      case 'low':
        maxWidth = 640;
        break;
      case 'software':
      default:
        maxWidth = 480;
        break;
    }
  }
  const width = Math.max(160, Math.min(maxWidth, Math.round(viewportW)));
  const height = Math.max(90, Math.round(width / aspect));
  // Keep even pixel dimensions for clean WebGL2 framebuffer mip/blur passes
  return {
    width: width - (width % 2),
    height: height - (height % 2),
  };
}

/**
 * Creates a Three.js composited MilkDrop 2 visualizer layer powered by Butterchurn.
 * Lazily initializes an offscreen WebGL2 canvas only when the MilkDrop effect is enabled,
 * connects to the shared AudioEngine graph, and uploads frames to a THREE.CanvasTexture
 * so it integrates seamlessly with timeline fades, 3D layering, Clip PostFX, and VideoExporter.
 */
export function createMilkdropSystem(
  scene: THREE.Scene,
  gpuProfile?: GpuProfile,
  options?: { isPreview?: boolean },
): MilkdropSystem {
  const isPreview = Boolean(options?.isPreview);
  const group = new THREE.Group();
  group.visible = false;

  const createCanvasTexture = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  };

  let offscreenCanvas = document.createElement('canvas');
  offscreenCanvas.width = isPreview ? 256 : 960;
  offscreenCanvas.height = isPreview ? 144 : 540;

  let canvasTexture = createCanvasTexture(offscreenCanvas);

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const planeMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: canvasTexture },
      uOpacity: { value: 1.0 },
      uBlendMode: { value: 0 }, // 0 = opaque, 1 = screen (luma alpha), 2 = additive
      uAudioBoost: { value: 1.0 },
      uVignetteEdge: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform int uBlendMode;
      uniform float uAudioBoost;
      uniform float uVignetteEdge;
      varying vec2 vUv;

      void main() {
        vec3 col = texture2D(uMap, vUv).rgb * uAudioBoost;

        float edgeFade = 1.0;
        if (uVignetteEdge > 0.01) {
          vec2 d = min(vUv, 1.0 - vUv);
          float edge = smoothstep(0.0, 0.08 * uVignetteEdge, min(d.x, d.y));
          edgeFade = mix(1.0, edge, uVignetteEdge);
        }

        float alpha = uOpacity * edgeFade;
        if (uBlendMode == 1) {
          // Screen-style compositing: dark MilkDrop areas become transparent over 3D scenes
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          alpha *= smoothstep(0.02, 0.42, luma);
        }

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const planeMesh = new THREE.Mesh(planeGeo, planeMat);
  planeMesh.frustumCulled = false;
  group.add(planeMesh);
  scene.add(group);

  let visualizer: ButterchurnVisualizer | null = null;
  let offscreenGl: WebGL2RenderingContext | null = null;
  let ownFallbackAudioCtx: AudioContext | null = null;
  let connectedAnalyser: AudioNode | null = null;
  let webgl2Supported: boolean | null = null;
  let initFailed = false;
  let contextLost = false;
  let recoveryAttempts = 0;
  let consecutiveRenderErrors = 0;
  let lastExportingState = false;

  let currentWidth = offscreenCanvas.width;
  let currentHeight = offscreenCanvas.height;
  let pendingResizeW = currentWidth;
  let pendingResizeH = currentHeight;
  let pendingResizeElapsed = 0;
  let activePresetId = '';
  let lastPresetIdBeforeReset = '';
  let activePresetName = '';
  let cycleTimer = 0;
  let lastTriggerPulse = 0;
  let activeBlendMode: MilkdropBlendMode = 'opaque';
  let needsFirstFrame = true;

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
  };

  const handleContextRestored = (): void => {
    contextLost = false;
    // Force full rebuild so Butterchurn reallocates shaders & FBOs cleanly
    needsCanvasRebuild = true;
  };

  let needsCanvasRebuild = false;

  const attachCanvasListeners = (canvas: HTMLCanvasElement): void => {
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);
  };

  const detachCanvasListeners = (canvas: HTMLCanvasElement): void => {
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    canvas.removeEventListener('webglcontextrestored', handleContextRestored);
  };

  attachCanvasListeners(offscreenCanvas);

  // Three.js WebGL2 CanvasTexture uses immutable texStorage2D; resizing the source
  // canvas in-place causes texSubImage2D GL_INVALID_VALUE (freeze) or clipped updates.
  // Always replace the CanvasTexture whenever offscreenCanvas dimensions or instance change.
  const rebuildCanvasTexture = (): void => {
    const oldTex = canvasTexture;
    canvasTexture = createCanvasTexture(offscreenCanvas);
    planeMat.uniforms.uMap.value = canvasTexture;
    oldTex.dispose();
  };

  const releaseOffscreenContext = (): void => {
    try {
      const gl = offscreenGl ?? offscreenCanvas.getContext('webgl2');
      if (gl && !gl.isContextLost()) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      // Ignore context release failures
    }
    offscreenGl = null;
  };

  const replaceOffscreenCanvas = (width: number, height: number): void => {
    detachCanvasListeners(offscreenCanvas);
    releaseOffscreenContext();
    offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = width;
    offscreenCanvas.height = height;
    attachCanvasListeners(offscreenCanvas);
    currentWidth = width;
    currentHeight = height;
    pendingResizeW = width;
    pendingResizeH = height;
    pendingResizeElapsed = 0;
    rebuildCanvasTexture();
  };

  const safeLoadPreset = (entry: MilkdropPresetEntry, blendSeconds: number): void => {
    if (!visualizer) return;
    const clampedBlend = Math.max(0, Math.min(8, blendSeconds));
    try {
      visualizer.loadPreset(entry.data, clampedBlend);
      activePresetId = entry.id;
      lastPresetIdBeforeReset = entry.id;
      activePresetName = entry.name;
    } catch {
      // Fallback: strip custom translated warp/comp shaders and retry as classic MilkDrop 1
      try {
        const safeFallback: ButterchurnPresetData = {
          ...entry.data,
          warp: '',
          comp: '',
        };
        visualizer.loadPreset(safeFallback, clampedBlend);
        activePresetId = entry.id;
        lastPresetIdBeforeReset = entry.id;
        activePresetName = entry.name;
      } catch {
        // Ignore broken preset cleanly without crashing render loop
      }
    }
  };

  const destroyVisualizer = (): void => {
    if (visualizer && connectedAnalyser) {
      try {
        visualizer.disconnectAudio(connectedAnalyser);
      } catch {
        // Ignore disconnect errors during cleanup
      }
    }
    connectedAnalyser = null;
    visualizer = null;
    if (ownFallbackAudioCtx && ownFallbackAudioCtx.state !== 'closed') {
      void ownFallbackAudioCtx.close();
    }
    ownFallbackAudioCtx = null;
  };

  const scheduleFullRebuild = (targetW: number, targetH: number): void => {
    if (activePresetId) {
      lastPresetIdBeforeReset = activePresetId;
    }
    destroyVisualizer();
    replaceOffscreenCanvas(targetW, targetH);
    activePresetId = '';
    needsFirstFrame = true;
    contextLost = false;
    needsCanvasRebuild = false;
    consecutiveRenderErrors = 0;
  };

  const ensureVisualizer = (
    audioEngine: AudioEngine | undefined,
    targetW: number,
    targetH: number,
  ): boolean => {
    if (visualizer) {
      const glLost = contextLost || Boolean(offscreenGl && offscreenGl.isContextLost());
      if (glLost || needsCanvasRebuild) {
        if (recoveryAttempts >= 4) {
          return false;
        }
        recoveryAttempts += 1;
        scheduleFullRebuild(targetW, targetH);
      } else {
        // Ensure live audio connection if AudioEngine initialized after Butterchurn
        if (audioEngine) {
          const analyser = audioEngine.getAnalyserNode();
          if (analyser && connectedAnalyser !== analyser) {
            try {
              if (connectedAnalyser) {
                visualizer.disconnectAudio(connectedAnalyser);
              }
              visualizer.connectAudio(analyser);
              connectedAnalyser = analyser;
            } catch {
              // Context mismatch can happen if fallback AudioContext was created first; rebuild below
              if (ownFallbackAudioCtx) {
                scheduleFullRebuild(targetW, targetH);
              }
            }
          }
        }
        if (visualizer) return true;
      }
    }

    if (initFailed) return false;

    if (webgl2Supported === null) {
      webgl2Supported = isWebGL2Available();
    }
    if (!webgl2Supported) {
      initFailed = true;
      return false;
    }

    const createVis = getButterchurnCreateVisualizer();
    if (!createVis) {
      initFailed = true;
      return false;
    }

    let audioCtx: AudioContext | null = null;
    let analyserNode: AudioNode | null = null;

    if (audioEngine) {
      const tap = audioEngine.ensureAudioTap();
      if (tap) {
        audioCtx = tap.audioContext;
        analyserNode = tap.analyserNode;
      }
    }

    if (!audioCtx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) {
        initFailed = true;
        return false;
      }
      ownFallbackAudioCtx = new AudioCtxCtor();
      audioCtx = ownFallbackAudioCtx;
    }

    const sizeChanged = offscreenCanvas.width !== targetW || offscreenCanvas.height !== targetH;
    currentWidth = targetW;
    currentHeight = targetH;
    pendingResizeW = targetW;
    pendingResizeH = targetH;
    pendingResizeElapsed = 0;
    if (sizeChanged) {
      offscreenCanvas.width = currentWidth;
      offscreenCanvas.height = currentHeight;
      rebuildCanvasTexture();
    }

    try {
      const meshW = isPreview ? 24 : gpuProfile?.tier === 'high' ? 48 : 32;
      const meshH = isPreview ? 18 : gpuProfile?.tier === 'high' ? 36 : 24;
      visualizer = createVis(audioCtx, offscreenCanvas, {
        width: currentWidth,
        height: currentHeight,
        pixelRatio: 1,
        textureRatio: 1,
        meshWidth: meshW,
        meshHeight: meshH,
      });
      offscreenGl = offscreenCanvas.getContext('webgl2');
      if (analyserNode) {
        visualizer.connectAudio(analyserNode);
        connectedAnalyser = analyserNode;
      }
      activePresetId = '';
      needsFirstFrame = true;
      consecutiveRenderErrors = 0;
      return true;
    } catch {
      if (recoveryAttempts === 0 || recoveryAttempts >= 4) {
        initFailed = true;
      }
      return false;
    }
  };

  const applyRendererResize = (targetW: number, targetH: number): void => {
    if (!visualizer) return;
    if (targetW === currentWidth && targetH === currentHeight) return;

    offscreenCanvas.width = targetW;
    offscreenCanvas.height = targetH;
    try {
      visualizer.setRendererSize(targetW, targetH, {
        pixelRatio: 1,
        textureRatio: 1,
      });
      currentWidth = targetW;
      currentHeight = targetH;
      pendingResizeW = targetW;
      pendingResizeH = targetH;
      pendingResizeElapsed = 0;
      rebuildCanvasTexture();
    } catch {
      // Rebuild cleanly on the next frame if Butterchurn's FBO resize fails
      if (recoveryAttempts < 4) {
        recoveryAttempts += 1;
        scheduleFullRebuild(targetW, targetH);
      }
    }
  };

  const update = (ctx: MilkdropUpdateContext): void => {
    const {
      camera,
      delta,
      metrics,
      reducedMotion,
      audioEngine,
      customPresets = [],
      viewportWidth = 1280,
      viewportHeight = 720,
      isExporting = false,
      params,
    } = ctx;

    const intensity = Math.max(0, Math.min(2.5, params.intensity ?? 1.0));
    if (!params.enabled || intensity <= 0.01) {
      group.visible = false;
      return;
    }

    const safeDelta = Number.isFinite(delta) && delta >= 0 ? delta : 1 / 60;
    const validViewport =
      Number.isFinite(viewportWidth) &&
      Number.isFinite(viewportHeight) &&
      viewportWidth >= 16 &&
      viewportHeight >= 16;

    const targetRes = validViewport
      ? getTargetMilkdropResolution(
          gpuProfile,
          viewportWidth,
          viewportHeight,
          isExporting,
          isPreview,
        )
      : { width: currentWidth, height: currentHeight };

    if (!ensureVisualizer(audioEngine, targetRes.width, targetRes.height) || !visualizer) {
      group.visible = false;
      return;
    }

    // Apply export resolution switches immediately; debounce interactive drag-resizes
    // slightly so Butterchurn FBOs & CanvasTexture aren't thrashed every frame mid-drag.
    const exportToggled = isExporting !== lastExportingState;
    lastExportingState = isExporting;
    const needsResize =
      Math.abs(targetRes.width - currentWidth) > 16 ||
      Math.abs(targetRes.height - currentHeight) > 16;

    if (needsResize) {
      if (isExporting || exportToggled || safeDelta === 0) {
        applyRendererResize(targetRes.width, targetRes.height);
      } else {
        if (targetRes.width !== pendingResizeW || targetRes.height !== pendingResizeH) {
          pendingResizeW = targetRes.width;
          pendingResizeH = targetRes.height;
          pendingResizeElapsed = 0;
        } else {
          pendingResizeElapsed += safeDelta;
          if (pendingResizeElapsed >= 0.12) {
            applyRendererResize(targetRes.width, targetRes.height);
          }
        }
      }
    } else {
      pendingResizeW = currentWidth;
      pendingResizeH = currentHeight;
      pendingResizeElapsed = 0;
    }

    if (!visualizer) {
      group.visible = false;
      return;
    }

    const blendSeconds = params.blendSeconds ?? 2.2;
    const autoCycle = Boolean(params.autoCycle);
    const cycleSeconds = Math.max(3, params.cycleSeconds ?? 14);
    const triggerPulse = params.triggerPulse ?? 0;

    // Detect newly fired marker pulse to advance preset when auto-cycling or trigger pulse is used
    const pulseJustFired = triggerPulse > 0.65 && lastTriggerPulse <= 0.65;
    lastTriggerPulse = triggerPulse;

    if (!activePresetId) {
      const preferredId = params.presetId ?? (lastPresetIdBeforeReset || undefined);
      const initialPreset = resolveMilkdropPreset(preferredId, customPresets);
      if (initialPreset) {
        safeLoadPreset(initialPreset, 0);
      }
      cycleTimer = 0;
    } else if (!autoCycle && params.presetId && params.presetId !== activePresetId) {
      const nextPreset = resolveMilkdropPreset(params.presetId, customPresets);
      if (nextPreset && nextPreset.id !== activePresetId) {
        safeLoadPreset(nextPreset, needsFirstFrame ? 0 : blendSeconds);
      }
      cycleTimer = 0;
    } else if (autoCycle) {
      cycleTimer += safeDelta;
      if (cycleTimer >= cycleSeconds || pulseJustFired) {
        cycleTimer = 0;
        const all = getAllMilkdropPresets(customPresets);
        if (all.length > 1) {
          const currIdx = all.findIndex((p) => p.id === activePresetId);
          const nextIdx = currIdx >= 0 ? (currIdx + 1) % all.length : 0;
          safeLoadPreset(all[nextIdx], blendSeconds);
        }
      }
    }

    // Step Butterchurn WebGL2 render
    const speed = Math.max(0.15, Math.min(3.0, params.speed ?? 1.0));
    const stepTime = reducedMotion
      ? Math.min(safeDelta, 0.016) * 0.45 * speed
      : Math.max(0.004, Math.min(0.08, safeDelta)) * speed;

    try {
      visualizer.render({ elapsedTime: stepTime });
      canvasTexture.needsUpdate = true;
      needsFirstFrame = false;
      consecutiveRenderErrors = 0;
      if (recoveryAttempts > 0) {
        recoveryAttempts = 0;
      }
    } catch {
      consecutiveRenderErrors += 1;
      if (consecutiveRenderErrors >= 3 && recoveryAttempts < 4) {
        recoveryAttempts += 1;
        scheduleFullRebuild(targetRes.width, targetRes.height);
      }
    }

    // Position the camera-aligned MilkDrop backdrop/layer plane
    group.visible = true;
    const distMult = Math.max(0.35, Math.min(2.2, params.distance ?? 1.0));
    const wallScale = Math.max(0.25, Math.min(1.0, params.scale ?? 1.0));
    const dist = isPreview ? 12 : 95 * distMult;

    camera.getWorldDirection(_camFwd);
    _basePos.copy(camera.position).addScaledVector(_camFwd, dist);
    group.position.copy(_basePos);
    group.quaternion.copy(camera.quaternion);

    const perspCam = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(perspCam.fov || 70);
    const camAspect =
      perspCam.aspect ||
      (validViewport ? viewportWidth / Math.max(1, viewportHeight) : 16 / 9);
    const frustumH = 2 * Math.tan(fovRad * 0.5) * dist;
    const frustumW = frustumH * camAspect;

    planeMesh.scale.set(frustumW * wallScale, frustumH * wallScale, 1);

    // Apply blend mode & audio brightness reactivity
    const nextBlendMode: MilkdropBlendMode = params.blendMode ?? 'opaque';
    if (nextBlendMode !== activeBlendMode) {
      activeBlendMode = nextBlendMode;
      if (nextBlendMode === 'additive') {
        planeMat.blending = THREE.AdditiveBlending;
      } else {
        planeMat.blending = THREE.NormalBlending;
      }
      planeMat.needsUpdate = true;
    }

    const reactivity = Math.max(0, Math.min(2.5, params.reactivity ?? 1.0));
    const audioBoost =
      0.92 +
      Math.min(0.55, (metrics.bassEnergy * 0.22 + metrics.overallEnergy * 0.16) * reactivity) +
      triggerPulse * 0.25;

    planeMat.uniforms.uOpacity.value = Math.min(1, intensity);
    planeMat.uniforms.uBlendMode.value =
      nextBlendMode === 'screen' ? 1 : nextBlendMode === 'additive' ? 2 : 0;
    planeMat.uniforms.uAudioBoost.value = audioBoost;
    planeMat.uniforms.uVignetteEdge.value = wallScale < 0.99 ? 1.0 : 0.0;
    planeMat.depthTest = params.depthTest ?? true;
    planeMesh.renderOrder = params.renderOrder ?? 28;
  };

  const dispose = (): void => {
    detachCanvasListeners(offscreenCanvas);
    destroyVisualizer();
    releaseOffscreenContext();
    scene.remove(group);
    planeGeo.dispose();
    planeMat.dispose();
    canvasTexture.dispose();
  };

  return {
    group,
    update,
    getActivePresetName: () => activePresetName,
    isSupported: () => webgl2Supported !== false && !initFailed,
    dispose,
  };
}
