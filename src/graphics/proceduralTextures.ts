import * as THREE from 'three';
import type { TunnelTextureStyle } from '../types/visualizer';

export interface TunnelTextureSet {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
}

function configureRepeatingTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatU = 14,
  repeatV = 4,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatU, repeatV);
  texture.anisotropy = Math.max(1, anisotropy);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates seamless procedural PBR texture maps (albedo, emissive, bump, roughness)
 * for the solid tunnel walls without external image requests.
 */
export function createTunnelTextureSet(
  style: TunnelTextureStyle,
  maxAnisotropy: number,
): TunnelTextureSet {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  const emissiveCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');

  [albedoCanvas, emissiveCanvas, bumpCanvas, roughCanvas].forEach((c) => {
    c.width = size;
    c.height = size;
  });

  const aCtx = albedoCanvas.getContext('2d')!;
  const eCtx = emissiveCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base metallic dark hull substrate
  aCtx.fillStyle = '#1c2436';
  aCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#555555';
  rCtx.fillRect(0, 0, size, size);

  if (style === 'hex') {
    const hexR = 32;
    const dx = hexR * 1.5;
    const dy = hexR * Math.sqrt(3);

    for (let row = -1; row < size / dy + 2; row++) {
      for (let col = -1; col < size / dx + 2; col++) {
        const cx = col * dx;
        const cy = row * dy + (Math.abs(col) % 2 === 1 ? dy / 2 : 0);

        const shadeHash = Math.abs(Math.sin(col * 12.9898 + row * 78.233) * 43758.5453) % 1;
        const plateVal = Math.floor(24 + shadeHash * 22);
        const roughVal = Math.floor(60 + shadeHash * 75);

        const drawHexPath = (ctx: CanvasRenderingContext2D, radius: number) => {
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const angle = (Math.PI / 3) * k;
            const px = cx + Math.cos(angle) * radius;
            const py = cy + Math.sin(angle) * radius;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };

        // Raised armored hex plate
        drawHexPath(aCtx, hexR - 2.5);
        aCtx.fillStyle = `rgb(${plateVal}, ${plateVal + 8}, ${plateVal + 20})`;
        aCtx.fill();
        aCtx.lineWidth = 2;
        aCtx.strokeStyle = 'rgba(130, 170, 220, 0.25)';
        aCtx.stroke();

        drawHexPath(bCtx, hexR - 3);
        bCtx.fillStyle = `rgb(${155 + Math.floor(shadeHash * 55)}, ${155 + Math.floor(shadeHash * 55)}, ${155 + Math.floor(shadeHash * 55)})`;
        bCtx.fill();

        drawHexPath(rCtx, hexR - 2);
        rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rCtx.fill();

        // Glowing conduit seams around select cells & primary hex joints
        drawHexPath(eCtx, hexR - 0.5);
        eCtx.lineWidth = shadeHash > 0.78 ? 3.2 : 1.5;
        eCtx.strokeStyle = shadeHash > 0.78 ? '#ffffff' : 'rgba(210, 235, 255, 0.52)';
        eCtx.stroke();

        if (shadeHash > 0.86) {
          drawHexPath(eCtx, hexR * 0.45);
          eCtx.lineWidth = 2;
          eCtx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          eCtx.stroke();
        }
      }
    }
  } else if (style === 'circuit') {
    // Panel grid blocks
    const cell = 64;
    for (let gx = 0; gx < size; gx += cell) {
      for (let gy = 0; gy < size; gy += cell) {
        const hash = Math.abs(Math.sin(gx * 0.17 + gy * 0.31) * 913.7) % 1;
        const v = Math.floor(20 + hash * 18);
        aCtx.fillStyle = `rgb(${v}, ${v + 6}, ${v + 16})`;
        aCtx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4);

        bCtx.fillStyle = `rgb(${120 + Math.floor(hash * 70)}, ${120 + Math.floor(hash * 70)}, ${120 + Math.floor(hash * 70)})`;
        bCtx.fillRect(gx + 3, gy + 3, cell - 6, cell - 6);

        rCtx.fillStyle = hash > 0.5 ? '#3a3a3a' : '#686868';
        rCtx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4);
      }
    }

    // Longitudinal & circumferential glowing cyber traces (tiling cleanly at edges)
    const traceRows = [32, 96, 160, 224, 288, 352, 416, 480];
    traceRows.forEach((y, idx) => {
      const bright = idx % 2 === 0;
      const stroke = bright ? '#ffffff' : 'rgba(200, 220, 255, 0.55)';
      eCtx.strokeStyle = stroke;
      eCtx.lineWidth = bright ? 3 : 1.5;
      eCtx.beginPath();
      eCtx.moveTo(0, y);
      eCtx.lineTo(140, y);
      eCtx.lineTo(172, (y + 32) % size);
      eCtx.lineTo(340, (y + 32) % size);
      eCtx.lineTo(372, y);
      eCtx.lineTo(size, y);
      eCtx.stroke();

      aCtx.strokeStyle = 'rgba(180, 225, 255, 0.32)';
      aCtx.lineWidth = 2;
      aCtx.beginPath();
      aCtx.moveTo(0, y);
      aCtx.lineTo(140, y);
      aCtx.lineTo(172, (y + 32) % size);
      aCtx.lineTo(340, (y + 32) % size);
      aCtx.lineTo(372, y);
      aCtx.lineTo(size, y);
      aCtx.stroke();

      // Node vias
      [140, 340].forEach((vx, k) => {
        const vy = k === 0 ? y : (y + 32) % size;
        eCtx.fillStyle = '#ffffff';
        eCtx.beginPath();
        eCtx.arc(vx, vy, 4.5, 0, Math.PI * 2);
        eCtx.fill();

        bCtx.fillStyle = '#ffffff';
        bCtx.beginPath();
        bCtx.arc(vx, vy, 6, 0, Math.PI * 2);
        bCtx.fill();
      });
    });
  } else {
    // 'carbon': Sleek woven composite weave + glowing longitudinal speed rails
    const step = 16;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const checker = ((x / step) + (y / step)) % 2 === 0;
        aCtx.fillStyle = checker ? '#1b2230' : '#252e40';
        aCtx.fillRect(x, y, step, step);

        bCtx.fillStyle = checker ? '#909090' : '#c4c4c4';
        bCtx.fillRect(x + 1, y + 1, step - 2, step - 2);

        rCtx.fillStyle = checker ? '#424242' : '#787878';
        rCtx.fillRect(x, y, step, step);
      }
    }

    // Structural rib bands every 128px along tunnel
    for (let x = 0; x < size; x += 128) {
      aCtx.fillStyle = '#334155';
      aCtx.fillRect(x, 0, 12, size);
      bCtx.fillStyle = '#f0f0f0';
      bCtx.fillRect(x, 0, 12, size);
      eCtx.fillStyle = 'rgba(235, 245, 255, 0.45)';
      eCtx.fillRect(x + 4, 0, 4, size);
    }

    // Crisp longitudinal laser rails
    [64, 192, 320, 448].forEach((y) => {
      eCtx.fillStyle = '#ffffff';
      eCtx.fillRect(0, y - 2, size, 4);
      aCtx.fillStyle = 'rgba(220, 240, 255, 0.55)';
      aCtx.fillRect(0, y - 2, size, 4);
    });
  }

  const albedo = configureRepeatingTexture(albedoCanvas, true, maxAnisotropy);
  const emissive = configureRepeatingTexture(emissiveCanvas, true, maxAnisotropy);
  const bump = configureRepeatingTexture(bumpCanvas, false, maxAnisotropy);
  const roughness = configureRepeatingTexture(roughCanvas, false, maxAnisotropy);

  return {
    albedo,
    emissive,
    bump,
    roughness,
    dispose: () => {
      albedo.dispose();
      emissive.dispose();
      bump.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Generates a soft luminous radial star sprite texture so 3D stars look crisp
 * and circular with subtle diffraction glow rather than square point quads.
 */
export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.45, 'rgba(200, 225, 255, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft multi-lobed procedural cloud sprite texture for 3D nebula billows.
 */
export function createNebulaCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 128, y: 128, r: 120, a: 0.42 },
    { x: 96, y: 118, r: 86, a: 0.3 },
    { x: 158, y: 138, r: 82, a: 0.28 },
    { x: 132, y: 92, r: 74, a: 0.24 },
    { x: 116, y: 158, r: 72, a: 0.22 },
  ];

  puffs.forEach((p) => {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.45, `rgba(220, 235, 255, ${p.a * 0.45})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates a procedural GLSL ShaderMaterial for the cosmic Milky Way galactic sky-sphere.
 * Renders a tilted galactic band, multi-octave dust rifts, luminous core bulge,
 * theme-harmonized cosmic clouds, and deep twinkling background micro-stars.
 */
export function createMilkyWayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(0x00f0ff) },
      uAccentColor: { value: new THREE.Color(0xff007f) },
      uNebulaColor: { value: new THREE.Color(0x001133) },
      uOpacity: { value: 1.0 },
      uOverlayMode: { value: 0.0 },
      uTilt: { value: 0.58 },
      uRoll: { value: 0.34 },
      uBandWidth: { value: 1.0 },
      uCoreBrightness: { value: 1.0 },
      uDustContrast: { value: 1.0 },
      uStarDensity: { value: 1.0 },
      uDriftSpeed: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vLocalDir;

      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uEnergy;
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentColor;
      uniform vec3 uNebulaColor;
      uniform float uOpacity;
      uniform float uOverlayMode;
      uniform float uTilt;
      uniform float uRoll;
      uniform float uBandWidth;
      uniform float uCoreBrightness;
      uniform float uDustContrast;
      uniform float uStarDensity;
      uniform float uDriftSpeed;

      varying vec3 vLocalDir;

      float hash31(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);

        float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);

        float nxy0 = mix(nx00, nx10, f.y);
        float nxy1 = mix(nx01, nx11, f.y);

        return mix(nxy0, nxy1, f.z);
      }

      float fbm(vec3 p) {
        float sum = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          sum += amp * noise3(p);
          p = p * 2.07 + vec3(13.1, 7.7, 5.3);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);

        // Tilt galactic plane for dramatic diagonal sweep across the universe
        float c = cos(uTilt);
        float s = sin(uTilt);
        vec3 gDir = vec3(
          dir.x,
          dir.y * c - dir.z * s,
          dir.y * s + dir.z * c
        );

        // Roll around Z
        float cr = cos(uRoll);
        float sr = sin(uRoll);
        gDir = vec3(
          gDir.x * cr - gDir.y * sr,
          gDir.x * sr + gDir.y * cr,
          gDir.z
        );

        // Galactic latitude (0 along the Milky Way equator)
        float bandDist = abs(gDir.y) / max(0.25, uBandWidth);
        float bandMask = exp(-bandDist * 5.4);
        float wideHalo = exp(-bandDist * 2.1);

        // Multi-scale turbulent nebula structure & dark dust rift
        float driftTime = uTime * uDriftSpeed;
        float cloudMain = fbm(gDir * 3.4 + vec3(0.0, 0.0, driftTime * 0.008));
        float cloudFine = fbm(gDir * 9.5 - vec3(driftTime * 0.005, 0.0, 0.0));
        float dustRift = smoothstep(0.40, 0.72, fbm(gDir * 6.2 + vec3(4.2, 1.7, 0.0)));
        float dustMask = clamp(0.68 * uDustContrast, 0.0, 0.96);

        // Galactic core bulge in one hemisphere
        vec3 coreDir = normalize(vec3(0.45, 0.02, -0.89));
        float coreAlign = max(0.0, dot(gDir, coreDir));
        float coreBulge = (pow(coreAlign, 5.0) * 0.9 + pow(coreAlign, 18.0) * 0.75) * uCoreBrightness;

        // Color palette mixing warm galactic core with theme cosmic nebulae
        vec3 deepSpace = mix(vec3(0.01, 0.012, 0.03), uNebulaColor * 0.65, 0.5);
        vec3 armColor = mix(vec3(0.28, 0.45, 0.88), uPrimaryColor * 0.85, 0.42);
        vec3 coreColor = mix(vec3(1.0, 0.82, 0.58), uAccentColor * 0.85 + vec3(0.35), 0.3);

        float milkyDensity = bandMask * (0.45 + 0.9 * cloudMain) * (1.0 - dustMask * dustRift * bandMask);
        milkyDensity += wideHalo * cloudFine * 0.28;

        vec3 col = deepSpace;
        col += armColor * milkyDensity * (0.62 + uEnergy * 0.32);
        col += coreColor * coreBulge * (0.55 + 0.5 * cloudMain) * (1.0 - 0.45 * dustRift * uDustContrast) * (1.0 + uEnergy * 0.35);

        // Fine procedural distant star carpet concentrated along the Milky Way band
        float starCutoff = clamp(1.0 - 0.032 * uStarDensity, 0.88, 1.0);
        vec3 starCell = floor(gDir * 210.0);
        float starRnd = hash31(starCell);
        if (starRnd > starCutoff) {
          vec3 starCenter = (starCell + 0.5) / 210.0;
          float d = length(gDir - normalize(starCenter)) * 210.0;
          float twinkle = 0.68 + 0.32 * sin(uTime * (2.0 + starRnd * 5.0) + starRnd * 40.0);
          float spark = smoothstep(0.45, 0.04, d) * twinkle;
          float bandBoost = 0.45 + 0.95 * bandMask;
          vec3 sTint = mix(vec3(0.8, 0.9, 1.0), vec3(1.0, 0.88, 0.72), fract(starRnd * 73.1));
          col += sTint * spark * bandBoost * 1.15;
        }

        // Secondary dense faint galactic dust stars
        float microCutoff = clamp(1.0 - 0.045 * uStarDensity, 0.85, 1.0);
        vec3 microCell = floor(gDir * 420.0);
        float microRnd = hash31(microCell);
        if (microRnd > microCutoff && bandMask > 0.12) {
          float twinkle = 0.75 + 0.25 * sin(uTime * 3.0 + microRnd * 90.0);
          col += vec3(0.75, 0.84, 1.0) * bandMask * twinkle * 0.32;
        }

        float peakLum = clamp(max(col.r, max(col.g, col.b)) * 1.45, 0.0, 1.0);
        float outAlpha = mix(1.0, peakLum * uOpacity, uOverlayMode);
        gl_FragColor = vec4(col * uOpacity, outAlpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Custom full-screen ShaderPass for audio-reactive radial chromatic aberration & warp vignette.
 */
export const WarpAberrationShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAmount: { value: 0.0025 },
    uVignette: { value: 0.28 },
    uEdgeBlur: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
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

      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      if (uEdgeBlur > 0.001) {
        float edgeMask = smoothstep(0.14, 0.72, dist);
        float blurRadius = uEdgeBlur * edgeMask * 0.036;
        if (blurRadius > 0.0002) {
          vec3 blurred = col;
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
              texture2D(tDiffuse, s1).rgb +
              texture2D(tDiffuse, s2).rgb +
              texture2D(tDiffuse, s3).rgb +
              texture2D(tDiffuse, s4).rgb +
              texture2D(tDiffuse, d1).rgb +
              texture2D(tDiffuse, d2).rgb +
              texture2D(tDiffuse, d3).rgb +
              texture2D(tDiffuse, d4).rgb
            ) * w;
            totalWeight += 8.0 * w;
          }

          blurred /= totalWeight;
          col = mix(col, blurred, smoothstep(0.0, 0.35, edgeMask));
        }

        // Softly fade the blurred outer edges so the tunnel periphery almost dissolves out
        float edgeFade = smoothstep(0.24, 0.78, dist) * uEdgeBlur;
        col *= mix(1.0, 0.14, edgeFade);
      }

      float vig = smoothstep(0.92, 0.28, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
