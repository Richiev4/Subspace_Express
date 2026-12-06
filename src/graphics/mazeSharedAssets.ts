import * as THREE from 'three';
import type { DoomMazeStyle } from '../types/visualizer';
import {
  createProfiledTunnelPortalCapGeometry,
  createProfiledTunnelRibGeometry,
  createProfiledTunnelVaultGeometry,
  createSkybridgeCanopyGeometry,
  type MazeTunnelProfile,
} from './doomMazeCurves';

export type SolidTunnelProfile = 'arch' | 'octagonal' | 'gothic';

export const MAZE_CELL_SIZE = 7.6;
export const MAZE_LEVEL_STEP = 3.2;
export const MAZE_CORR_HEIGHT = 5.4;
export const MAZE_WALL_THICK = 0.56;
export const MAZE_EYE_Y = 2.65;
export const MAZE_SKYBRIDGE_PARAPET_H = 1.28;
/** Slight cross-section inset (2cm per side) so profiled tunnel dado walls never z-fight with room wall end caps */
export const MAZE_TUNNEL_WIDTH_SCALE = (MAZE_CELL_SIZE - 0.04) / MAZE_CELL_SIZE;

export const ALL_MAZE_STYLES: DoomMazeStyle[] = [
  'techbase',
  'hellstone',
  'cyberlabyrinth',
  'catacomb',
];

export const SOLID_TUNNEL_PROFILES: SolidTunnelProfile[] = ['arch', 'octagonal', 'gothic'];
export const ALL_TUNNEL_PROFILES: MazeTunnelProfile[] = [
  'arch',
  'octagonal',
  'gothic',
  'skybridge',
];

export interface MazeStylePalette {
  wallBase: string;
  wallPanel: string;
  wallTrim: string;
  wallMortar: string;
  wallAccent: string;
  floorBase: string;
  floorLine: string;
  outdoorFloorBase: string;
  outdoorFloorAccent: string;
  ceilingBase: string;
  ceilingBeam: string;
  doorBase: string;
  doorStripe: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  mountainFar: string;
  mountainNear: string;
  fogHex: number;
  outdoorFogHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  sunHex: number;
  torchHex: number;
  defaultPrimaryHex: number;
  defaultAccentHex: number;
}

export const MAZE_STYLE_PALETTES: Record<DoomMazeStyle, MazeStylePalette> = {
  techbase: {
    wallBase: '#454e56',
    wallPanel: '#5a6670',
    wallTrim: '#2a3238',
    wallMortar: '#1d2328',
    wallAccent: '#38e8ff',
    floorBase: '#2c333a',
    floorLine: '#1b2026',
    outdoorFloorBase: '#4d4a44',
    outdoorFloorAccent: '#393732',
    ceilingBase: '#283038',
    ceilingBeam: '#1a2026',
    doorBase: '#5f6973',
    doorStripe: '#d99a26',
    skyTop: '#0d1526',
    skyMid: '#2a384c',
    skyHorizon: '#9c5c3e',
    mountainFar: '#272c3a',
    mountainNear: '#191d28',
    fogHex: 0x161b22,
    outdoorFogHex: 0x26354a,
    hemiSkyHex: 0x8ea8c8,
    hemiGroundHex: 0x2c2620,
    sunHex: 0xffd2a1,
    torchHex: 0xd8ecff,
    defaultPrimaryHex: 0x38e8ff,
    defaultAccentHex: 0xff9f2e,
  },
  hellstone: {
    wallBase: '#4a312c',
    wallPanel: '#5e3c35',
    wallTrim: '#2d1c19',
    wallMortar: '#1c100e',
    wallAccent: '#ff521b',
    floorBase: '#2b201e',
    floorLine: '#191110',
    outdoorFloorBase: '#3d2a26',
    outdoorFloorAccent: '#52342c',
    ceilingBase: '#261816',
    ceilingBeam: '#170d0c',
    doorBase: '#4b3b38',
    doorStripe: '#d63e1f',
    skyTop: '#16070a',
    skyMid: '#4f1714',
    skyHorizon: '#d94d1e',
    mountainFar: '#2d1112',
    mountainNear: '#1a090b',
    fogHex: 0x1c0d0d,
    outdoorFogHex: 0x3b1715,
    hemiSkyHex: 0xd66b45,
    hemiGroundHex: 0x261210,
    sunHex: 0xff7b42,
    torchHex: 0xffb36b,
    defaultPrimaryHex: 0xff5a1f,
    defaultAccentHex: 0xffc43d,
  },
  cyberlabyrinth: {
    wallBase: '#1b2236',
    wallPanel: '#25304c',
    wallTrim: '#111726',
    wallMortar: '#090d17',
    wallAccent: '#00f0ff',
    floorBase: '#121829',
    floorLine: '#090d1a',
    outdoorFloorBase: '#1b2338',
    outdoorFloorAccent: '#283654',
    ceilingBase: '#111728',
    ceilingBeam: '#090d19',
    doorBase: '#273452',
    doorStripe: '#ff2b8a',
    skyTop: '#050816',
    skyMid: '#131d42',
    skyHorizon: '#4e276b',
    mountainFar: '#121833',
    mountainNear: '#090d20',
    fogHex: 0x0b1021,
    outdoorFogHex: 0x181f42,
    hemiSkyHex: 0x6ba6ff,
    hemiGroundHex: 0x16122b,
    sunHex: 0x99d6ff,
    torchHex: 0x9cecff,
    defaultPrimaryHex: 0x00f0ff,
    defaultAccentHex: 0xff2b8a,
  },
  catacomb: {
    wallBase: '#635645',
    wallPanel: '#756651',
    wallTrim: '#3e3529',
    wallMortar: '#262019',
    wallAccent: '#ffaa3b',
    floorBase: '#41392f',
    floorLine: '#2a241d',
    outdoorFloorBase: '#695c48',
    outdoorFloorAccent: '#4f573d',
    ceilingBase: '#3a3228',
    ceilingBeam: '#251f18',
    doorBase: '#574837',
    doorStripe: '#c48f3d',
    skyTop: '#162033',
    skyMid: '#3b4e69',
    skyHorizon: '#d99a59',
    mountainFar: '#393b47',
    mountainNear: '#23242b',
    fogHex: 0x1f1b16,
    outdoorFogHex: 0x383a44,
    hemiSkyHex: 0xc2b79d,
    hemiGroundHex: 0x33291d,
    sunHex: 0xffe0a8,
    torchHex: 0xffd28a,
    defaultPrimaryHex: 0xffaa3b,
    defaultAccentHex: 0x6be0a8,
  },
};

export interface MazeStyleTextures {
  wallMap: THREE.CanvasTexture;
  wallEmissive: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  outdoorFloorMap: THREE.CanvasTexture;
  ceilingMap: THREE.CanvasTexture;
  ceilingEmissive: THREE.CanvasTexture;
  doorMap: THREE.CanvasTexture;
  doorEmissive: THREE.CanvasTexture;
  pillarMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash1(n: number, seed: number): number {
  const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function hash2(a: number, b: number, seed: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Generates the unified high-detail procedural texture set shared by both
 * the 3D Maze Effect and the 3D Maze Interactive Demo.
 */
export function createMazeStyleTextures(
  style: DoomMazeStyle,
  maxAnisotropy: number,
): MazeStyleTextures {
  const pal = MAZE_STYLE_PALETTES[style];

  const configureTex = (
    canvas: HTMLCanvasElement,
    repeatX = 1,
    repeatY = 1,
    clamp = false,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  // 1. Wall Albedo + Emissive
  const wSize = 512;
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = wSize;
  wallCanvas.height = wSize;
  const wCtx = wallCanvas.getContext('2d')!;

  const wallEmCanvas = document.createElement('canvas');
  wallEmCanvas.width = wSize;
  wallEmCanvas.height = wSize;
  const weCtx = wallEmCanvas.getContext('2d')!;
  weCtx.fillStyle = '#000000';
  weCtx.fillRect(0, 0, wSize, wSize);

  wCtx.fillStyle = pal.wallBase;
  wCtx.fillRect(0, 0, wSize, wSize);

  // Subtle surface grain
  for (let i = 0; i < 1600; i++) {
    const px = hash1(i * 3.1, 1.3) * wSize;
    const py = hash1(i * 5.7, 2.7) * wSize;
    const sz = 2 + hash1(i * 7.3, 4.1) * 6;
    wCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.055)';
    wCtx.fillRect(px, py, sz, sz);
  }

  if (style === 'techbase' || style === 'cyberlabyrinth') {
    wCtx.fillStyle = pal.wallTrim;
    wCtx.fillRect(0, 0, wSize, 44);
    wCtx.fillRect(0, wSize - 56, wSize, 56);
    wCtx.fillStyle = pal.wallMortar;
    wCtx.fillRect(0, 44, wSize, 6);
    wCtx.fillRect(0, wSize - 62, wSize, 6);

    const panelCount = 4;
    const pw = wSize / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const x = i * pw;
      wCtx.fillStyle = pal.wallPanel;
      wCtx.fillRect(x + 8, 60, pw - 16, wSize - 134);
      wCtx.strokeStyle = pal.wallMortar;
      wCtx.lineWidth = 4;
      wCtx.strokeRect(x + 8, 60, pw - 16, wSize - 134);

      wCtx.strokeStyle = 'rgba(255,255,255,0.12)';
      wCtx.lineWidth = 2;
      wCtx.beginPath();
      wCtx.moveTo(x + 12, wSize - 78);
      wCtx.lineTo(x + 12, 64);
      wCtx.lineTo(x + pw - 12, 64);
      wCtx.stroke();

      wCtx.fillStyle = pal.wallTrim;
      wCtx.fillRect(x + 14, 152, pw - 28, 12);
      wCtx.fillRect(x + 14, 326, pw - 28, 12);
      for (let r = 0; r < 4; r++) {
        const rx = x + 18 + r * ((pw - 36) / 3);
        wCtx.fillStyle = '#15191f';
        wCtx.fillRect(rx, 74, 4, 4);
        wCtx.fillRect(rx, wSize - 90, 4, 4);
      }

      if (i === 1 || i === 2) {
        wCtx.fillStyle = pal.wallAccent;
        wCtx.fillRect(x + 22, 188, pw - 44, 10);
        weCtx.fillStyle = '#ffffff';
        weCtx.fillRect(x + 22, 188, pw - 44, 10);
        if (style === 'cyberlabyrinth') {
          wCtx.fillRect(x + pw * 0.5 - 3, 198, 6, 118);
          weCtx.fillRect(x + pw * 0.5 - 3, 198, 6, 118);
        }
      }
    }

    if (style === 'techbase') {
      wCtx.save();
      wCtx.beginPath();
      wCtx.rect(0, wSize - 44, wSize, 18);
      wCtx.clip();
      wCtx.fillStyle = '#23282e';
      wCtx.fillRect(0, wSize - 44, wSize, 18);
      wCtx.fillStyle = '#b88323';
      for (let sx = -32; sx < wSize + 32; sx += 28) {
        wCtx.beginPath();
        wCtx.moveTo(sx, wSize - 26);
        wCtx.lineTo(sx + 12, wSize - 26);
        wCtx.lineTo(sx + 24, wSize - 44);
        wCtx.lineTo(sx + 12, wSize - 44);
        wCtx.closePath();
        wCtx.fill();
      }
      wCtx.restore();
    }
  } else {
    const rows = 8;
    const rowH = wSize / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const offset = (r % 2) * 64;
      const cols = 4;
      const colW = wSize / cols;
      for (let c = -1; c <= cols; c++) {
        const bx = c * colW + offset;
        const shade = (hash2(c + 7, r + 3, 9.2) - 0.5) * 0.18;
        wCtx.fillStyle = shade > 0 ? pal.wallPanel : pal.wallBase;
        wCtx.fillRect(bx + 3, y + 3, colW - 6, rowH - 6);

        wCtx.fillStyle = 'rgba(255,245,225,0.08)';
        wCtx.fillRect(bx + 3, y + 3, colW - 6, 3);
        wCtx.fillRect(bx + 3, y + 3, 3, rowH - 6);

        wCtx.strokeStyle = pal.wallMortar;
        wCtx.lineWidth = 5;
        wCtx.strokeRect(bx + 1, y + 1, colW - 2, rowH - 2);
      }
    }
    wCtx.fillStyle = pal.wallTrim;
    wCtx.fillRect(0, 0, wSize, 36);
    wCtx.fillRect(0, wSize - 52, wSize, 52);

    wCtx.fillStyle = pal.wallAccent;
    wCtx.fillRect(wSize * 0.34, wSize * 0.46, wSize * 0.32, 12);
    weCtx.fillStyle = '#ffffff';
    weCtx.fillRect(wSize * 0.34, wSize * 0.46, wSize * 0.32, 12);
  }

  // 2. Indoor Floor Texture
  const fSize = 512;
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = fSize;
  floorCanvas.height = fSize;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = pal.floorBase;
  fCtx.fillRect(0, 0, fSize, fSize);

  const fGrid = 4;
  const fStep = fSize / fGrid;
  for (let gx = 0; gx < fGrid; gx++) {
    for (let gy = 0; gy < fGrid; gy++) {
      const tx = gx * fStep;
      const ty = gy * fStep;
      fCtx.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      fCtx.fillRect(tx + 4, ty + 4, fStep - 8, fStep - 8);
      fCtx.strokeStyle = pal.floorLine;
      fCtx.lineWidth = 4;
      fCtx.strokeRect(tx + 2, ty + 2, fStep - 4, fStep - 4);

      if (style === 'techbase' || style === 'cyberlabyrinth') {
        fCtx.fillStyle = 'rgba(0,0,0,0.22)';
        for (let k = 0; k < 4; k++) {
          fCtx.fillRect(tx + 18 + k * 24, ty + 22, 12, fStep - 44);
        }
      } else {
        fCtx.strokeStyle = 'rgba(255,255,255,0.05)';
        fCtx.lineWidth = 2;
        fCtx.strokeRect(tx + 10, ty + 10, fStep - 20, fStep - 20);
      }
    }
  }

  // 3. Outdoor Courtyard Paver Texture
  const outCanvas = document.createElement('canvas');
  outCanvas.width = fSize;
  outCanvas.height = fSize;
  const oCtx = outCanvas.getContext('2d')!;
  oCtx.fillStyle = pal.outdoorFloorBase;
  oCtx.fillRect(0, 0, fSize, fSize);

  const oRows = 6;
  const oCols = 6;
  const oW = fSize / oCols;
  const oH = fSize / oRows;
  for (let r = 0; r < oRows; r++) {
    const off = (r % 2) * (oW * 0.5);
    for (let c = -1; c <= oCols; c++) {
      const x = c * oW + off;
      const y = r * oH;
      const v = hash2(c + 11, r + 5, 3.1);
      oCtx.fillStyle = v > 0.55 ? pal.outdoorFloorAccent : pal.outdoorFloorBase;
      oCtx.fillRect(x + 3, y + 3, oW - 6, oH - 6);
      oCtx.fillStyle = 'rgba(255,255,255,0.06)';
      oCtx.fillRect(x + 3, y + 3, oW - 6, 3);
      oCtx.strokeStyle = 'rgba(0,0,0,0.35)';
      oCtx.lineWidth = 4;
      oCtx.strokeRect(x + 1, y + 1, oW - 2, oH - 2);
    }
  }
  for (let i = 0; i < 900; i++) {
    const px = hash1(i * 4.1, 8.2) * fSize;
    const py = hash1(i * 6.3, 9.7) * fSize;
    oCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    oCtx.fillRect(px, py, 3, 3);
  }

  // 4. Ceiling Texture + Recessed Lamp Emissive
  const ceilCanvas = document.createElement('canvas');
  ceilCanvas.width = fSize;
  ceilCanvas.height = fSize;
  const cCtx = ceilCanvas.getContext('2d')!;

  const ceilEmCanvas = document.createElement('canvas');
  ceilEmCanvas.width = fSize;
  ceilEmCanvas.height = fSize;
  const ceCtx = ceilEmCanvas.getContext('2d')!;
  ceCtx.fillStyle = '#000000';
  ceCtx.fillRect(0, 0, fSize, fSize);

  cCtx.fillStyle = pal.ceilingBase;
  cCtx.fillRect(0, 0, fSize, fSize);

  cCtx.fillStyle = pal.ceilingBeam;
  cCtx.fillRect(0, 0, fSize, 36);
  cCtx.fillRect(0, fSize - 36, fSize, 36);
  cCtx.fillRect(0, 0, 36, fSize);
  cCtx.fillRect(fSize - 36, 0, 36, fSize);
  cCtx.fillRect(fSize * 0.5 - 12, 0, 24, fSize);
  cCtx.fillRect(0, fSize * 0.5 - 12, fSize, 24);

  const lightPads = [
    [92, 92],
    [fSize - 176, 92],
    [92, fSize - 176],
    [fSize - 176, fSize - 176],
  ];
  for (const [lx, ly] of lightPads) {
    cCtx.fillStyle = '#10141a';
    cCtx.fillRect(lx - 8, ly - 8, 100, 100);
    cCtx.fillStyle = '#d8e6f2';
    cCtx.fillRect(lx, ly, 84, 84);
    ceCtx.fillStyle = '#ffffff';
    ceCtx.fillRect(lx, ly, 84, 84);
    cCtx.fillStyle = '#1f2630';
    ceCtx.fillStyle = '#000000';
    for (let bar = 16; bar < 84; bar += 20) {
      cCtx.fillRect(lx, ly + bar, 84, 6);
      ceCtx.fillRect(lx, ly + bar, 84, 6);
    }
  }

  // 5. Hydraulic Blast Door Texture + Emissive
  const dSize = 512;
  const doorCanvas = document.createElement('canvas');
  doorCanvas.width = dSize;
  doorCanvas.height = dSize;
  const dCtx = doorCanvas.getContext('2d')!;

  const doorEmCanvas = document.createElement('canvas');
  doorEmCanvas.width = dSize;
  doorEmCanvas.height = dSize;
  const deCtx = doorEmCanvas.getContext('2d')!;
  deCtx.fillStyle = '#000000';
  deCtx.fillRect(0, 0, dSize, dSize);

  dCtx.fillStyle = pal.doorBase;
  dCtx.fillRect(0, 0, dSize, dSize);

  dCtx.strokeStyle = '#15191f';
  dCtx.lineWidth = 22;
  dCtx.strokeRect(11, 11, dSize - 22, dSize - 22);

  dCtx.fillStyle = 'rgba(0,0,0,0.22)';
  dCtx.fillRect(42, 42, dSize - 84, dSize - 118);
  dCtx.fillStyle = pal.doorBase;
  dCtx.fillRect(56, 56, dSize * 0.5 - 66, dSize - 146);
  dCtx.fillRect(dSize * 0.5 + 10, 56, dSize * 0.5 - 66, dSize - 146);

  dCtx.fillStyle = pal.wallTrim;
  dCtx.fillRect(36, dSize * 0.34, dSize - 72, 26);
  dCtx.fillRect(36, dSize * 0.64, dSize - 72, 26);

  dCtx.fillStyle = '#10141a';
  dCtx.fillRect(dSize * 0.5 - 8, 36, 16, dSize - 108);

  dCtx.fillStyle = pal.wallAccent;
  dCtx.fillRect(dSize * 0.5 - 4, dSize * 0.38, 8, dSize * 0.24);
  deCtx.fillStyle = '#ffffff';
  deCtx.fillRect(dSize * 0.5 - 4, dSize * 0.38, 8, dSize * 0.24);

  dCtx.save();
  dCtx.beginPath();
  dCtx.rect(24, dSize - 64, dSize - 48, 38);
  dCtx.clip();
  dCtx.fillStyle = '#171b21';
  dCtx.fillRect(24, dSize - 64, dSize - 48, 38);
  dCtx.fillStyle = pal.doorStripe;
  for (let sx = -40; sx < dSize + 40; sx += 38) {
    dCtx.beginPath();
    dCtx.moveTo(sx, dSize - 26);
    dCtx.lineTo(sx + 18, dSize - 26);
    dCtx.lineTo(sx + 38, dSize - 64);
    dCtx.lineTo(sx + 20, dSize - 64);
    dCtx.closePath();
    dCtx.fill();
  }
  dCtx.restore();

  // 6. Fluted Pillar Texture
  const pillarCanvas = document.createElement('canvas');
  pillarCanvas.width = 256;
  pillarCanvas.height = 512;
  const pCtx = pillarCanvas.getContext('2d')!;
  pCtx.fillStyle = pal.wallPanel;
  pCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 8; i++) {
    const x = i * 32;
    const grad = pCtx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    pCtx.fillStyle = grad;
    pCtx.fillRect(x, 0, 32, 512);
  }
  pCtx.fillStyle = pal.wallTrim;
  pCtx.fillRect(0, 0, 256, 36);
  pCtx.fillRect(0, 476, 256, 36);
  pCtx.fillRect(0, 240, 256, 26);

  // 7. Procedural Atmospheric Sky Dome Texture (Equirectangular 1024x512)
  const skyW = 1024;
  const skyH = 512;
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = skyW;
  skyCanvas.height = skyH;
  const sCtx = skyCanvas.getContext('2d')!;

  const skyGrad = sCtx.createLinearGradient(0, 0, 0, skyH * 0.62);
  skyGrad.addColorStop(0, pal.skyTop);
  skyGrad.addColorStop(0.55, pal.skyMid);
  skyGrad.addColorStop(1, pal.skyHorizon);
  sCtx.fillStyle = skyGrad;
  sCtx.fillRect(0, 0, skyW, skyH);

  sCtx.fillStyle = pal.mountainNear;
  sCtx.fillRect(0, skyH * 0.56, skyW, skyH * 0.44);

  for (let i = 0; i < 220; i++) {
    const sx = hash1(i * 3.7, 11.1) * skyW;
    const sy = hash1(i * 7.1, 13.7) * skyH * 0.36;
    const alpha = 0.25 + hash1(i * 2.3, 19.3) * 0.7;
    const sz = hash1(i * 5.9, 23.1) > 0.82 ? 2.2 : 1.3;
    sCtx.fillStyle = `rgba(235, 245, 255, ${alpha.toFixed(2)})`;
    sCtx.fillRect(sx, sy, sz, sz);
  }

  for (let i = 0; i < 42; i++) {
    const cx = hash1(i * 11.3, 29.1) * skyW;
    const cy = skyH * (0.16 + hash1(i * 13.7, 31.4) * 0.28);
    const rx = 60 + hash1(i * 17.1, 37.2) * 140;
    const ry = 14 + hash1(i * 19.9, 41.8) * 26;
    const cg = sCtx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255, 232, 215, 0.22)');
    cg.addColorStop(0.55, 'rgba(200, 185, 195, 0.10)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.scale(1, ry / rx);
    sCtx.fillStyle = cg;
    sCtx.beginPath();
    sCtx.arc(0, 0, rx, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.restore();
  }

  const drawMountainRange = (
    baseY: number,
    amp: number,
    freq1: number,
    freq2: number,
    color: string,
  ) => {
    sCtx.fillStyle = color;
    sCtx.beginPath();
    sCtx.moveTo(0, skyH);
    for (let x = 0; x <= skyW; x += 4) {
      const t = (x / skyW) * Math.PI * 2;
      const ridge =
        Math.abs(Math.sin(t * freq1 + 0.6)) * amp * 0.62 +
        Math.abs(Math.sin(t * freq2 - 1.1)) * amp * 0.38 +
        Math.sin(t * (freq2 * 2 + 1)) * amp * 0.14;
      sCtx.lineTo(x, baseY - ridge);
    }
    sCtx.lineTo(skyW, skyH);
    sCtx.closePath();
    sCtx.fill();
  };
  drawMountainRange(skyH * 0.56, 62, 3, 7, pal.mountainFar);
  drawMountainRange(skyH * 0.59, 44, 5, 11, pal.mountainNear);

  const wallMap = configureTex(wallCanvas, 1, 1);
  const wallEmissive = configureTex(wallEmCanvas, 1, 1);
  const floorMap = configureTex(floorCanvas, 1, 1);
  const outdoorFloorMap = configureTex(outCanvas, 1, 1);
  const ceilingMap = configureTex(ceilCanvas, 1, 1);
  const ceilingEmissive = configureTex(ceilEmCanvas, 1, 1);
  const doorMap = configureTex(doorCanvas, 1, 1, true);
  const doorEmissive = configureTex(doorEmCanvas, 1, 1, true);
  const pillarMap = configureTex(pillarCanvas, 1, 1);
  const skyMap = configureTex(skyCanvas, 1, 1, false);

  return {
    wallMap,
    wallEmissive,
    floorMap,
    outdoorFloorMap,
    ceilingMap,
    ceilingEmissive,
    doorMap,
    doorEmissive,
    pillarMap,
    skyMap,
    dispose: () => {
      wallMap.dispose();
      wallEmissive.dispose();
      floorMap.dispose();
      outdoorFloorMap.dispose();
      ceilingMap.dispose();
      ceilingEmissive.dispose();
      doorMap.dispose();
      doorEmissive.dispose();
      pillarMap.dispose();
      skyMap.dispose();
    },
  };
}

export function createSkybridgeGlassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x9be7ff),
    emissive: new THREE.Color(0x164e63),
    emissiveIntensity: 0.25,
    roughness: 0.12,
    metalness: 0.22,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export interface MazeTunnelGeometryKit {
  vaults: Record<SolidTunnelProfile, THREE.BufferGeometry>;
  skybridgeCanopy: THREE.BufferGeometry;
  ribs: Record<MazeTunnelProfile, THREE.BufferGeometry>;
  portals: Record<MazeTunnelProfile, THREE.BufferGeometry>;
  dispose: () => void;
}

/**
 * Shared profiled tunnel & glass skybridge geometry kit used identically by both
 * the 3D Maze Effect and the 3D Maze Interactive Demo.
 */
export function createMazeTunnelGeometryKit(): MazeTunnelGeometryKit {
  const skybridgeCanopy = createSkybridgeCanopyGeometry(
    MAZE_CELL_SIZE,
    MAZE_CORR_HEIGHT,
    MAZE_SKYBRIDGE_PARAPET_H,
    16,
  );
  const vaults: Record<SolidTunnelProfile, THREE.BufferGeometry> = {
    arch: createProfiledTunnelVaultGeometry('arch', MAZE_CELL_SIZE, MAZE_CORR_HEIGHT, 18),
    octagonal: createProfiledTunnelVaultGeometry('octagonal', MAZE_CELL_SIZE, MAZE_CORR_HEIGHT, 16),
    gothic: createProfiledTunnelVaultGeometry('gothic', MAZE_CELL_SIZE, MAZE_CORR_HEIGHT, 18),
  };
  const ribs: Record<MazeTunnelProfile, THREE.BufferGeometry> = {
    arch: createProfiledTunnelRibGeometry('arch', MAZE_CELL_SIZE, MAZE_CORR_HEIGHT, 18, 0.3, 0.2),
    octagonal: createProfiledTunnelRibGeometry(
      'octagonal',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      16,
      0.32,
      0.22,
    ),
    gothic: createProfiledTunnelRibGeometry(
      'gothic',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      18,
      0.3,
      0.22,
    ),
    skybridge: createProfiledTunnelRibGeometry(
      'skybridge',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      16,
      0.28,
      0.18,
    ),
  };
  const portals: Record<MazeTunnelProfile, THREE.BufferGeometry> = {
    arch: createProfiledTunnelPortalCapGeometry('arch', MAZE_CELL_SIZE, MAZE_CORR_HEIGHT, 18, 0.32),
    octagonal: createProfiledTunnelPortalCapGeometry(
      'octagonal',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      16,
      0.32,
    ),
    gothic: createProfiledTunnelPortalCapGeometry(
      'gothic',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      18,
      0.32,
    ),
    skybridge: createProfiledTunnelPortalCapGeometry(
      'skybridge',
      MAZE_CELL_SIZE,
      MAZE_CORR_HEIGHT,
      16,
      0.32,
    ),
  };

  return {
    vaults,
    skybridgeCanopy,
    ribs,
    portals,
    dispose: () => {
      skybridgeCanopy.dispose();
      for (const prof of SOLID_TUNNEL_PROFILES) {
        vaults[prof].dispose();
      }
      for (const prof of ALL_TUNNEL_PROFILES) {
        ribs[prof].dispose();
        portals[prof].dispose();
      }
    },
  };
}

/**
 * Retracts a hydraulic blast door slab cleanly into its lintel pocket so it never
 * protrudes above corridor roofs when viewed from elevated outdoor areas.
 */
export function computeDoorRetractTransform(
  floorY: number,
  slabHeight: number,
  openAmount: number,
  bottomOffset = 0,
): { visibleH: number; centerY: number } {
  const visibleH = Math.max(0.16, slabHeight * (1 - openAmount * 0.94));
  const centerY = floorY + bottomOffset + slabHeight - visibleH * 0.5;
  return { visibleH, centerY };
}
