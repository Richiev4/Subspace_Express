import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { AudioMetrics, ClipPostFxSettings } from '../types/visualizer';

const _prevClearColor = new THREE.Color();

const FULLSCREEN_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const ClipCopyShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uOutputSrgb: { value: 0.0 },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uOutputSrgb;
    varying vec2 vUv;
    vec3 linearToSrgb(vec3 lin) {
      vec3 c = max(lin, vec3(0.0));
      return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
    }
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      if (uOutputSrgb > 0.5) {
        vec3 outRgb = tex.a > 0.001
          ? linearToSrgb(tex.rgb / tex.a) * tex.a
          : linearToSrgb(tex.rgb);
        gl_FragColor = vec4(outRgb, tex.a);
      } else {
        gl_FragColor = tex;
      }
    }
  `,
};

const ClipBloomMergeShader = {
  uniforms: {
    tOrig: { value: null as THREE.Texture | null },
    tBloomed: { value: null as THREE.Texture | null },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: `
    uniform sampler2D tOrig;
    uniform sampler2D tBloomed;
    varying vec2 vUv;
    void main() {
      vec4 orig = texture2D(tOrig, vUv);
      vec3 bloomed = texture2D(tBloomed, vUv).rgb;
      vec3 halo = max(bloomed - orig.rgb, vec3(0.0));
      gl_FragColor = vec4(orig.rgb + halo, orig.a);
    }
  `,
};

const ClipWarpAberrationShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAmount: { value: 0.0025 },
    uVignette: { value: 0.28 },
    uEdgeBlur: { value: 0.0 },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    uniform float uVignette;
    uniform float uEdgeBlur;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      vec2 offset = dir * uAmount * dist * 2.2;

      vec4 sR = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0));
      vec4 sG = texture2D(tDiffuse, vUv);
      vec4 sB = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0));
      vec3 col = vec3(sR.r, sG.g, sB.b);
      float alpha = sG.a;

      if (uEdgeBlur > 0.001) {
        float edgeMask = smoothstep(0.14, 0.72, dist);
        float blurRadius = uEdgeBlur * edgeMask * 0.036;
        if (blurRadius > 0.0002) {
          vec4 blurred = vec4(col, alpha);
          float totalWeight = 1.0;
          vec2 radialDir = dist > 0.0001 ? dir / dist : vec2(0.0);
          vec2 tangentDir = vec2(-radialDir.y, radialDir.x);

          for (int ring = 1; ring <= 2; ring++) {
            float rf = float(ring) * 0.5;
            float w = 1.0 - rf * 0.35;
            float stepR = blurRadius * rf;

            vec2 s1 = clamp(vUv + radialDir * stepR, 0.001, 0.999);
            vec2 s2 = clamp(vUv - radialDir * stepR, 0.001, 0.999);
            vec2 s3 = clamp(vUv + tangentDir * stepR, 0.001, 0.999);
            vec2 s4 = clamp(vUv - tangentDir * stepR, 0.001, 0.999);
            vec2 d1 = clamp(vUv + (radialDir + tangentDir) * (stepR * 0.707), 0.001, 0.999);
            vec2 d2 = clamp(vUv + (radialDir - tangentDir) * (stepR * 0.707), 0.001, 0.999);
            vec2 d3 = clamp(vUv - (radialDir + tangentDir) * (stepR * 0.707), 0.001, 0.999);
            vec2 d4 = clamp(vUv - (radialDir - tangentDir) * (stepR * 0.707), 0.001, 0.999);

            blurred += (
              texture2D(tDiffuse, s1) +
              texture2D(tDiffuse, s2) +
              texture2D(tDiffuse, s3) +
              texture2D(tDiffuse, s4) +
              texture2D(tDiffuse, d1) +
              texture2D(tDiffuse, d2) +
              texture2D(tDiffuse, d3) +
              texture2D(tDiffuse, d4)
            ) * w;
            totalWeight += 8.0 * w;
          }

          blurred /= totalWeight;
          float blurMix = smoothstep(0.0, 0.35, edgeMask);
          col = mix(col, blurred.rgb, blurMix);
          alpha = mix(alpha, blurred.a, blurMix);
        }

        float edgeFade = smoothstep(0.24, 0.78, dist) * uEdgeBlur;
        float fadeMult = mix(1.0, 0.14, edgeFade);
        col *= fadeMult;
        alpha *= fadeMult;
      }

      float vig = smoothstep(0.92, 0.28, dist);
      float vigMult = mix(1.0 - clamp(uVignette, 0.0, 0.95), 1.0, vig);
      col *= vigMult;

      gl_FragColor = vec4(col, alpha);
    }
  `,
};

const ClipCrtGlitchShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uScanlines: { value: 1.0 },
    uGlitch: { value: 0.0 },
    uCurvature: { value: 0.35 },
    uRgbShift: { value: 1.0 },
    uIntensity: { value: 1.0 },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uScanlines;
    uniform float uGlitch;
    uniform float uCurvature;
    uniform float uRgbShift;
    uniform float uIntensity;
    varying vec2 vUv;

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    vec4 sampleClamped(sampler2D tex, vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4(0.0);
      }
      return texture2D(tex, uv);
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv * 2.0 - 1.0;

      float bend = 0.065 * uCurvature * uIntensity;
      centered *= 1.0 + bend * dot(centered, centered);
      uv = centered * 0.5 + 0.5;

      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.0);
        return;
      }

      float sliceY = floor(uv.y * 28.0);
      float sliceNoise = hash11(sliceY + floor(uTime * 18.0));
      float sliceShift =
        step(0.82 - min(0.45, uGlitch * 0.25), sliceNoise) *
        (sliceNoise - 0.5) *
        0.045 *
        uGlitch *
        uIntensity;
      uv.x += sliceShift;

      float shift = (0.0022 * uRgbShift + abs(sliceShift) * 0.35) * uIntensity;
      vec4 sR = sampleClamped(tDiffuse, vec2(uv.x + shift, uv.y));
      vec4 sG = sampleClamped(tDiffuse, uv);
      vec4 sB = sampleClamped(tDiffuse, vec2(uv.x - shift, uv.y));

      vec3 col = vec3(sR.r, sG.g, sB.b);
      float alpha = sG.a;

      float scan = sin(uv.y * 820.0) * 0.5 + 0.5;
      float scanMask = mix(1.0, 0.74 + 0.26 * scan, clamp(uScanlines * 0.65 * uIntensity, 0.0, 1.0));
      col *= scanMask;

      float vig = smoothstep(1.38, 0.72, length(centered));
      col *= mix(1.0, vig, 0.38 * uIntensity);

      gl_FragColor = vec4(col, alpha);
    }
  `,
};

export interface ClipPostFxRenderParams {
  postFx: ClipPostFxSettings;
  metrics: AudioMetrics;
  elapsed: number;
  reducedMotion: boolean;
  dropFlash: number;
  fadeFactor?: number;
  additive?: boolean;
  renderClip: () => void;
  destination: THREE.WebGLRenderTarget | null;
}

export interface ClipPostFxComposer {
  resize: (width: number, height: number, pixelRatio: number) => void;
  getAccumTarget: () => THREE.WebGLRenderTarget;
  blitTexture: (
    texture: THREE.Texture,
    destination: THREE.WebGLRenderTarget | null,
    options?: { clear?: boolean; additive?: boolean; premultiplied?: boolean },
  ) => void;
  renderIsolatedClip: (params: ClipPostFxRenderParams) => void;
  dispose: () => void;
}

export function createClipPostFxComposer(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): ClipPostFxComposer {
  let cssWidth = Math.max(1, window.innerWidth);
  let cssHeight = Math.max(1, window.innerHeight);
  let dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
  let initialized = false;

  let accumTarget: THREE.WebGLRenderTarget | null = null;
  let clipSrcTarget: THREE.WebGLRenderTarget | null = null;
  let bloomWorkTarget: THREE.WebGLRenderTarget | null = null;
  let bloomScratchTarget: THREE.WebGLRenderTarget | null = null;
  let pingTarget: THREE.WebGLRenderTarget | null = null;
  let pongTarget: THREE.WebGLRenderTarget | null = null;
  let clipBloomPass: UnrealBloomPass | null = null;

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const copyMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipCopyShader.uniforms),
    vertexShader: ClipCopyShader.vertexShader,
    fragmentShader: ClipCopyShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });

  const premulCompositeMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipCopyShader.uniforms),
    vertexShader: ClipCopyShader.vertexShader,
    fragmentShader: ClipCopyShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });

  const additiveCompositeMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipCopyShader.uniforms),
    vertexShader: ClipCopyShader.vertexShader,
    fragmentShader: ClipCopyShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  const bloomMergeMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipBloomMergeShader.uniforms),
    vertexShader: ClipBloomMergeShader.vertexShader,
    fragmentShader: ClipBloomMergeShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });

  const warpMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipWarpAberrationShader.uniforms),
    vertexShader: ClipWarpAberrationShader.vertexShader,
    fragmentShader: ClipWarpAberrationShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });

  const crtMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(ClipCrtGlitchShader.uniforms),
    vertexShader: ClipCrtGlitchShader.vertexShader,
    fragmentShader: ClipCrtGlitchShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });

  const quadMesh = new THREE.Mesh(quadGeo, copyMat);
  quadMesh.frustumCulled = false;
  quadScene.add(quadMesh);

  const getPixelDimensions = () => ({
    w: Math.max(1, Math.round(cssWidth * dpr)),
    h: Math.max(1, Math.round(cssHeight * dpr)),
  });

  const createTarget = (w: number, h: number, depthBuffer: boolean): THREE.WebGLRenderTarget => {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer,
      stencilBuffer: false,
    });
    return rt;
  };

  const ensureInitialized = () => {
    if (initialized) return;
    initialized = true;
    const { w, h } = getPixelDimensions();
    accumTarget = createTarget(w, h, true);
    clipSrcTarget = createTarget(w, h, true);
    bloomWorkTarget = createTarget(w, h, false);
    bloomScratchTarget = createTarget(w, h, false);
    pingTarget = createTarget(w, h, false);
    pongTarget = createTarget(w, h, false);
    clipBloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        isSoftwareGl ? Math.max(1, Math.floor(cssWidth / 2)) : cssWidth,
        isSoftwareGl ? Math.max(1, Math.floor(cssHeight / 2)) : cssHeight,
      ),
      0.5,
      0.4,
      0.65,
    );
  };

  const _quadPrevClearColor = new THREE.Color();

  const drawQuad = (
    material: THREE.ShaderMaterial,
    destination: THREE.WebGLRenderTarget | null,
    clear: boolean,
  ) => {
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(_quadPrevClearColor);
    quadMesh.material = material;
    renderer.setRenderTarget(destination);
    renderer.autoClear = clear;
    if (clear) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
    }
    renderer.render(quadScene, quadCamera);
    renderer.setClearColor(_quadPrevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  };

  const resize = (width: number, height: number, pixelRatio: number) => {
    cssWidth = Math.max(1, width);
    cssHeight = Math.max(1, height);
    dpr = pixelRatio;
    if (!initialized) return;
    const { w, h } = getPixelDimensions();
    accumTarget?.setSize(w, h);
    clipSrcTarget?.setSize(w, h);
    bloomWorkTarget?.setSize(w, h);
    bloomScratchTarget?.setSize(w, h);
    pingTarget?.setSize(w, h);
    pongTarget?.setSize(w, h);
    if (clipBloomPass) {
      clipBloomPass.setSize(
        isSoftwareGl ? Math.max(1, Math.floor(cssWidth / 2)) : cssWidth,
        isSoftwareGl ? Math.max(1, Math.floor(cssHeight / 2)) : cssHeight,
      );
    }
  };

  const getAccumTarget = (): THREE.WebGLRenderTarget => {
    ensureInitialized();
    return accumTarget!;
  };

  const blitTexture = (
    texture: THREE.Texture,
    destination: THREE.WebGLRenderTarget | null,
    options?: { clear?: boolean; additive?: boolean; premultiplied?: boolean; outputSrgb?: boolean },
  ) => {
    const mat = options?.additive
      ? additiveCompositeMat
      : options?.premultiplied
        ? premulCompositeMat
        : copyMat;
    mat.uniforms.tDiffuse.value = texture;
    mat.uniforms.uOutputSrgb.value = options?.outputSrgb ? 1.0 : 0.0;
    drawQuad(mat, destination, Boolean(options?.clear));
  };

  const renderIsolatedClip = ({
    postFx,
    metrics,
    elapsed,
    reducedMotion,
    dropFlash,
    fadeFactor = 1,
    additive = false,
    renderClip,
    destination,
  }: ClipPostFxRenderParams) => {
    ensureInitialized();
    const srcRt = clipSrcTarget!;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(_prevClearColor);

    // 1. Render isolated clip into transparent RGBA source target
    renderer.setRenderTarget(srcRt);
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderClip();

    let currentTarget: THREE.WebGLRenderTarget = srcRt;
    let nextTarget: THREE.WebGLRenderTarget = pingTarget!;
    const swapTargets = () => {
      const finished = nextTarget;
      nextTarget = finished === pingTarget ? pongTarget! : pingTarget!;
      currentTarget = finished;
    };

    const clampedFade = Math.max(0, Math.min(1, fadeFactor));

    // 2. Per-clip Bloom Glow (alpha-preserving additive halo)
    if (postFx.bloomGlow?.enabled && clipBloomPass && bloomWorkTarget && bloomScratchTarget) {
      const cfg = postFx.bloomGlow;
      const intensity = (cfg.intensity ?? 1.0) * clampedFade;
      const reactivity = cfg.reactivity ?? 1.0;
      const dropBoost = cfg.bloomDropBoost ?? 1.0;

      copyMat.uniforms.tDiffuse.value = currentTarget.texture;
      drawQuad(copyMat, bloomWorkTarget, true);

      clipBloomPass.threshold = cfg.bloomThreshold ?? 0.65;
      clipBloomPass.radius = cfg.bloomRadius ?? 0.42;
      clipBloomPass.strength =
        (0.42 +
          (reducedMotion
            ? 0
            : metrics.bassEnergy * 0.36 * reactivity + dropFlash * 0.4 * dropBoost)) *
        intensity;

      clipBloomPass.render(renderer, bloomScratchTarget, bloomWorkTarget, 0, false);

      bloomMergeMat.uniforms.tOrig.value = currentTarget.texture;
      bloomMergeMat.uniforms.tBloomed.value = bloomWorkTarget.texture;
      drawQuad(bloomMergeMat, nextTarget, true);
      swapTargets();
    }

    // 3. Per-clip Warp Aberration (alpha-preserving radial RGB split + edge blur)
    if (postFx.warpAberration?.enabled) {
      const cfg = postFx.warpAberration;
      const intensity = (cfg.intensity ?? 1.0) * clampedFade;
      const reactivity = cfg.reactivity ?? 1.0;
      const amountMult = cfg.aberrationAmount ?? 1.2;
      const vignetteMult = cfg.aberrationVignette ?? 0.5;
      const edgeBlur = cfg.aberrationEdgeBlur ?? 0.0;
      const drive = cfg.aberrationDrive ?? 'bass';
      const driveEnergy =
        drive === 'constant'
          ? 0.65
          : drive === 'overall'
            ? metrics.overallEnergy
            : metrics.bassEnergy;

      warpMat.uniforms.tDiffuse.value = currentTarget.texture;
      warpMat.uniforms.uAmount.value = reducedMotion
        ? 0
        : (0.002 + driveEnergy * 0.0055 * reactivity) * intensity * amountMult;
      warpMat.uniforms.uVignette.value =
        (0.18 + driveEnergy * 0.14 * reactivity) * intensity * vignetteMult;
      warpMat.uniforms.uEdgeBlur.value = Math.min(1.0, edgeBlur * clampedFade);

      drawQuad(warpMat, nextTarget, true);
      swapTargets();
    }

    // 4. Per-clip CRT Glitch (alpha-preserving curvature, slice glitch, RGB split, scanlines)
    if (postFx.crtGlitch?.enabled) {
      const cfg = postFx.crtGlitch;
      const intensity = (cfg.intensity ?? 1.0) * clampedFade;
      const reactivity = cfg.reactivity ?? 1.0;

      crtMat.uniforms.tDiffuse.value = currentTarget.texture;
      crtMat.uniforms.uTime.value = elapsed;
      crtMat.uniforms.uScanlines.value = cfg.crtScanlines ?? 1.0;
      crtMat.uniforms.uGlitch.value = reducedMotion
        ? 0
        : (cfg.crtGlitchAmount ?? 1.0) *
          (0.28 + (metrics.bassEnergy * 1.15 + metrics.highEnergy * 0.65) * reactivity);
      crtMat.uniforms.uCurvature.value = cfg.crtCurvature ?? 0.35;
      crtMat.uniforms.uRgbShift.value =
        (cfg.crtRgbShift ?? 1.0) * (1 + metrics.bassEnergy * 0.8 * reactivity);
      crtMat.uniforms.uIntensity.value = intensity;

      drawQuad(crtMat, nextTarget, true);
      swapTargets();
    }

    // 5. Composite onto destination (encode linear->sRGB when targeting the screen directly)
    blitTexture(currentTarget.texture, destination, {
      clear: false,
      additive,
      premultiplied: !additive,
      outputSrgb: destination === null,
    });

    // Restore renderer state cleanly
    renderer.setClearColor(_prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  };

  const dispose = () => {
    accumTarget?.dispose();
    clipSrcTarget?.dispose();
    bloomWorkTarget?.dispose();
    bloomScratchTarget?.dispose();
    pingTarget?.dispose();
    pongTarget?.dispose();
    clipBloomPass?.dispose();
    quadGeo.dispose();
    copyMat.dispose();
    premulCompositeMat.dispose();
    additiveCompositeMat.dispose();
    bloomMergeMat.dispose();
    warpMat.dispose();
    crtMat.dispose();
  };

  return {
    resize,
    getAccumTarget,
    blitTexture,
    renderIsolatedClip,
    dispose,
  };
}
