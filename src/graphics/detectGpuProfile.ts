import type { GpuProfile, GpuTier, VisualEffectsConfig } from '../types/visualizer';

const SOFTWARE_RENDERER_REGEX =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic Render/i;

const HIGH_TIER_GPU_REGEX =
  /RTX|GTX\s*(10[678]0|16[56]0|20|30|40|50)|Radeon\s*RX\s*[56789]\d{2,3}|RX\s*[56789]\d{2,3}|Apple\s*M\d+\s*(Pro|Max|Ultra)|Quadro|RTX\s*A\d{3,4}|Arc\s*[AB]\d{3}|TITAN|FirePro|Radeon\s*VII/i;

const MID_TIER_GPU_REGEX =
  /Apple\s*M\d+|Apple\s*GPU|Iris\s*Xe|Iris\s*Plus|Radeon\s*(Graphics|Vega|Pro)|GTX|GeForce|Mali-G7|Adreno\s*[678]/i;

/**
 * Strips verbose ANGLE / Direct3D wrapper boilerplate into a clean GPU display name.
 */
function formatRendererName(rawRenderer: string): string {
  let cleaned = rawRenderer.trim();
  const angleMatch = cleaned.match(/^ANGLE\s*\((.+)\)$/i);
  if (angleMatch) {
    const parts = angleMatch[1].split(',').map((part) => part.trim());
    // Usually formatted as: ANGLE (Vendor, GPU Name Direct3D11 vs_5_0 ps_5_0, Driver)
    const gpuSegment = parts.length >= 2 ? parts[1] : parts[0];
    cleaned = gpuSegment
      .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
      .replace(/\s*Direct3D\d+.*$/i, '')
      .replace(/\s*OpenGL.*$/i, '')
      .replace(/\s*Vulkan.*$/i, '')
      .replace(/\s*Metal.*$/i, '')
      .trim();
  }
  return cleaned || rawRenderer || 'Unknown Graphics Adapter';
}

/**
 * Builds recommended default effect toggles tailored to the detected GPU tier.
 */
export function buildRecommendedEffects(tier: GpuTier): VisualEffectsConfig {
  const extraDefaults = {
    cityFlythrough: false,
    doomMaze: false,
    robotDj: false,
    cloudFlythrough: false,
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
  };
  switch (tier) {
    case 'high':
      return {
        tunnel: true,
        tunnelRings: true,
        warpPortals: true,
        solidTunnel: true,
        tunnelTextureStyle: 'hex',
        tunnelWallRotation: false,
        tunnelWallRotationSpeed: 0.8,
        starfield: true,
        plane3d: false,
        milkyWaySky: true,
        nebulaClouds: true,
        speedStreaks: true,
        bloomGlow: true,
        warpAberration: true,
        bassShockwaves: true,
        vectorModels: false,
        spikeBall: false,
        ...extraDefaults,
        amigaScroller: false,
        spectrumAnalyzer: false,
        vuMeters: false,
        waveformAnalyzer: false,
      };
    case 'mid':
      return {
        tunnel: true,
        tunnelRings: true,
        warpPortals: true,
        solidTunnel: true,
        tunnelTextureStyle: 'hex',
        tunnelWallRotation: false,
        tunnelWallRotationSpeed: 0.8,
        starfield: true,
        plane3d: false,
        milkyWaySky: true,
        nebulaClouds: true,
        speedStreaks: true,
        bloomGlow: true,
        warpAberration: false,
        bassShockwaves: true,
        vectorModels: false,
        spikeBall: false,
        ...extraDefaults,
        amigaScroller: false,
        spectrumAnalyzer: false,
        vuMeters: false,
        waveformAnalyzer: false,
      };
    case 'low':
      return {
        tunnel: true,
        tunnelRings: true,
        warpPortals: true,
        solidTunnel: true,
        tunnelTextureStyle: 'circuit',
        tunnelWallRotation: false,
        tunnelWallRotationSpeed: 0.8,
        starfield: true,
        plane3d: false,
        milkyWaySky: true,
        nebulaClouds: false,
        speedStreaks: true,
        bloomGlow: false,
        warpAberration: false,
        bassShockwaves: true,
        vectorModels: false,
        spikeBall: false,
        ...extraDefaults,
        amigaScroller: false,
        spectrumAnalyzer: false,
        vuMeters: false,
        waveformAnalyzer: false,
      };
    case 'software':
    default:
      return {
        tunnel: true,
        tunnelRings: true,
        warpPortals: false,
        solidTunnel: false,
        tunnelTextureStyle: 'hex',
        tunnelWallRotation: false,
        tunnelWallRotationSpeed: 0.8,
        starfield: true,
        plane3d: false,
        milkyWaySky: false,
        nebulaClouds: false,
        speedStreaks: true,
        bloomGlow: false,
        warpAberration: false,
        bassShockwaves: false,
        vectorModels: false,
        spikeBall: false,
        ...extraDefaults,
        amigaScroller: false,
        spectrumAnalyzer: false,
        vuMeters: false,
        waveformAnalyzer: false,
      };
  }
}

function getTierLabel(tier: GpuTier): string {
  switch (tier) {
    case 'high':
      return 'Dedicated / High-Tier GPU';
    case 'mid':
      return 'Balanced / Modern GPU';
    case 'low':
      return 'Integrated / Entry GPU';
    case 'software':
      return 'Software Rasterizer';
  }
}

/**
 * Probes WebGL2/WebGL capabilities and hardware heuristics once at startup,
 * immediately releasing the probe context to avoid WebGL context exhaustion.
 */
export function detectGpuProfile(): GpuProfile {
  const cpuCores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof navWithMem?.deviceMemory === 'number' ? navWithMem.deviceMemory : null;

  try {
    const probeCanvas = document.createElement('canvas');
    const gl2 = probeCanvas.getContext('webgl2', { powerPreference: 'high-performance' });
    const gl =
      gl2 ||
      (probeCanvas.getContext('webgl', {
        powerPreference: 'high-performance',
      }) as WebGLRenderingContext | null);

    if (!gl) {
      const tier: GpuTier = 'software';
      return {
        tier,
        tierLabel: 'WebGL Unavailable',
        rendererName: 'No WebGL Context',
        vendorName: 'Unknown',
        isSoftware: true,
        webglVersion: 0,
        maxTextureSize: 0,
        maxSamples: 0,
        cpuCores,
        deviceMemoryGb,
        recommendedEffects: buildRecommendedEffects(tier),
      };
    }

    const webglVersion: 1 | 2 = gl2 ? 2 : 1;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rawRenderer = String(
      gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'WebGL Renderer',
    );
    const rawVendor = String(
      gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR) || 'Unknown Vendor',
    );
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    const maxSamples = gl2 ? Number(gl2.getParameter(gl2.MAX_SAMPLES)) || 0 : 0;

    // Immediately release probe WebGL context
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    const isSoftware = SOFTWARE_RENDERER_REGEX.test(rawRenderer);
    let tier: GpuTier;

    if (isSoftware) {
      tier = 'software';
    } else if (
      HIGH_TIER_GPU_REGEX.test(rawRenderer) ||
      (webglVersion === 2 && maxTextureSize >= 16384 && maxSamples >= 8 && cpuCores >= 8)
    ) {
      tier = 'high';
    } else if (
      MID_TIER_GPU_REGEX.test(rawRenderer) ||
      (webglVersion === 2 && maxTextureSize >= 8192 && cpuCores >= 4)
    ) {
      tier = 'mid';
    } else {
      tier = 'low';
    }

    return {
      tier,
      tierLabel: getTierLabel(tier),
      rendererName: formatRendererName(rawRenderer),
      vendorName: rawVendor,
      isSoftware,
      webglVersion,
      maxTextureSize,
      maxSamples,
      cpuCores,
      deviceMemoryGb,
      recommendedEffects: buildRecommendedEffects(tier),
    };
  } catch {
    const tier: GpuTier = 'software';
    return {
      tier,
      tierLabel: getTierLabel(tier),
      rendererName: 'Software Fallback',
      vendorName: 'Unknown',
      isSoftware: true,
      webglVersion: 0,
      maxTextureSize: 0,
      maxSamples: 0,
      cpuCores,
      deviceMemoryGb,
      recommendedEffects: buildRecommendedEffects(tier),
    };
  }
}
