import * as THREE from 'three';
import {
  DEFAULT_SCROLLER_TEXT,
  resolveScrollerFontMeta,
  type AudioMetrics,
  type PaletteConfig,
  type ScrollerAudioTarget,
  type ScrollerColorStyle,
  type ScrollerFontStyle,
  type ScrollerMotionMode,
  type ScrollerTextAlign,
} from '../types/visualizer';

export interface AmigaScrollerUpdateParams {
  enabled: boolean;
  delta: number;
  elapsed: number;
  reducedMotion: boolean;
  palette: PaletteConfig;
  intensity: number;
  reactivity?: number;
  metrics?: AudioMetrics;
  text?: string;
  mode?: ScrollerMotionMode;
  style?: ScrollerColorStyle;
  font?: ScrollerFontStyle;
  customColor?: string;
  speed?: number;
  waveAmp?: number;
  waveFreq?: number;
  fontSize?: number;
  letterSpacing?: number;
  posY?: number;
  glow?: number;
  shadow?: boolean;
  showBars?: boolean;
  audioTarget?: ScrollerAudioTarget;
  backdropOpacity?: number;
  barHeight?: number;
  barColor?: string;
  align?: ScrollerTextAlign;
  maxWidth?: number;
  showCursor?: boolean;
  loopDelay?: number;
  clipKey?: string;
}

export interface AmigaScrollerSystem {
  resize: (width: number, height: number) => void;
  update: (params: AmigaScrollerUpdateParams) => void;
  hasFrame: () => boolean;
  renderToCurrentTarget: (renderer: THREE.WebGLRenderer) => void;
  renderOverlay: (renderer: THREE.WebGLRenderer) => void;
  dispose: () => void;
}

function hexNumberToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function parseHexToRgb(hexCss: string): { r: number; g: number; b: number } {
  const clean = hexCss.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 0, g: 240, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbaCss(rgb: { r: number; g: number; b: number }, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

const PRELOADED_FAMILIES = new Set(['Orbitron', 'JetBrains Mono', 'Plus Jakarta Sans']);
const requestedFontFamilies = new Set<string>();
const loadedFontFamilies = new Set<string>(PRELOADED_FAMILIES);

export function ensureGoogleFontLoaded(fontId?: string, onReady?: () => void): void {
  if (typeof document === 'undefined') return;
  const meta = resolveScrollerFontMeta(fontId);
  const key = meta.family.toLowerCase();

  if (loadedFontFamilies.has(meta.family)) {
    return;
  }

  if (!requestedFontFamilies.has(key)) {
    requestedFontFamilies.add(key);
    const encodedFamily = encodeURIComponent(meta.family).replace(/%20/g, '+');
    const weightSuffix = meta.googleWeights ? `:wght@${meta.googleWeights}` : '';
    const href = `https://fonts.googleapis.com/css2?family=${encodedFamily}${weightSuffix}&display=swap`;

    const existing = document.querySelector<HTMLLinkElement>(`link[data-scroller-font="${key}"]`);
    if (!existing) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.scrollerFont = key;
      link.onload = () => {
        if ('fonts' in document) {
          void document.fonts.load(`${meta.weight} 48px "${meta.family}"`).then(() => {
            loadedFontFamilies.add(meta.family);
            onReady?.();
          });
        } else {
          loadedFontFamilies.add(meta.family);
          onReady?.();
        }
      };
      document.head.appendChild(link);
    }
  }

  if ('fonts' in document) {
    void document.fonts.load(`${meta.weight} 48px "${meta.family}"`).then((faces) => {
      if (faces.length > 0) {
        loadedFontFamilies.add(meta.family);
        onReady?.();
      }
    });
  }
}

function resolveFontString(font: ScrollerFontStyle, fontPx: number): string {
  const meta = resolveScrollerFontMeta(font);
  return `${meta.weight} ${fontPx}px "${meta.family}", ${meta.fallback}`;
}

export function createAmigaScrollerSystem(initialWidth: number, initialHeight: number): AmigaScrollerSystem {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(initialWidth));
  canvas.height = Math.max(1, Math.round(initialHeight));
  const ctx = canvas.getContext('2d');

  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const createCanvasTexture = () => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  };

  let texture = createCanvasTexture();
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quadMesh = new THREE.Mesh(quadGeo, quadMat);
  quadMesh.frustumCulled = false;
  overlayScene.add(quadMesh);

  let hasVisibleFrame = false;
  let scrollDistanceRef = 0;
  let bouncePhase = 0;
  let revealTimer = 0;
  let wasEnabled = false;
  let lastRevealSignature = '';

  let cachedMeasureKey = '';
  let cachedCharWidths: number[] = [];
  let cachedTotalWidth = 0;

  const measureChars = (
    context: CanvasRenderingContext2D,
    chars: string[],
    fontStr: string,
    letterSpacingPx: number,
  ): { widths: number[]; totalWidth: number } => {
    const key = `${fontStr}|${letterSpacingPx.toFixed(2)}|${chars.join('')}`;
    if (key === cachedMeasureKey) {
      return { widths: cachedCharWidths, totalWidth: cachedTotalWidth };
    }
    context.font = fontStr;
    const widths = new Array<number>(chars.length);
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      const w = context.measureText(chars[i]).width + letterSpacingPx;
      widths[i] = w;
      total += w;
    }
    cachedMeasureKey = key;
    cachedCharWidths = widths;
    cachedTotalWidth = Math.max(1, total);
    return { widths, totalWidth: cachedTotalWidth };
  };

  const wrapLines = (
    context: CanvasRenderingContext2D,
    rawText: string,
    maxWidthPx: number,
    letterSpacingPx: number,
  ): string[] => {
    const paragraphs = rawText.split(/\r?\n/);
    const lines: string[] = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        lines.push('');
        continue;
      }
      const words = trimmed.split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        const width =
          context.measureText(candidate).width + Math.max(0, candidate.length - 1) * letterSpacingPx;
        if (current && width > maxWidthPx) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) lines.push(current);
    }
    return lines.length > 0 ? lines : [' '];
  };

  const buildCharacterFill = (
    context: CanvasRenderingContext2D,
    style: ScrollerColorStyle,
    primaryCss: string,
    accentCss: string,
    centerY: number,
    fontPx: number,
    charIndex: number,
    elapsed: number,
  ): string | CanvasGradient => {
    if (style === 'solid') {
      return primaryCss;
    }
    if (style === 'prism') {
      const hue = (charIndex * 18 - elapsed * 140) % 360;
      const g = context.createLinearGradient(0, centerY - fontPx * 0.55, 0, centerY + fontPx * 0.55);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.22, `hsl(${(hue + 360) % 360}, 95%, 68%)`);
      g.addColorStop(0.55, `hsl(${(hue + 400) % 360}, 95%, 58%)`);
      g.addColorStop(0.85, `hsl(${(hue + 440) % 360}, 90%, 48%)`);
      g.addColorStop(1, '#ffffff');
      return g;
    }

    const top = centerY - fontPx * 0.55;
    const bottom = centerY + fontPx * 0.55;
    const g = context.createLinearGradient(0, top, 0, bottom);

    if (style === 'chrome') {
      g.addColorStop(0, '#e0f2fe');
      g.addColorStop(0.24, '#ffffff');
      g.addColorStop(0.47, '#38bdf8');
      g.addColorStop(0.5, '#1e1b4b');
      g.addColorStop(0.54, '#f0abfc');
      g.addColorStop(0.78, accentCss);
      g.addColorStop(1, '#ffffff');
      return g;
    }

    if (style === 'neon') {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.32, primaryCss);
      g.addColorStop(0.72, accentCss);
      g.addColorStop(1, '#ffffff');
      return g;
    }

    // Classic modern hi-res Amiga Copper raster gradient
    const shift = 0.08 * Math.sin(elapsed * 2.2);
    g.addColorStop(0, '#fff7ed');
    g.addColorStop(Math.max(0.08, 0.18 + shift), primaryCss);
    g.addColorStop(0.46, '#ffffff');
    g.addColorStop(0.52, '#31102f');
    g.addColorStop(Math.min(0.88, 0.74 - shift), accentCss);
    g.addColorStop(1, '#fde68a');
    return g;
  };

  return {
    resize(width: number, height: number) {
      const nextW = Math.max(1, Math.round(width));
      const nextH = Math.max(1, Math.round(height));
      if (canvas.width === nextW && canvas.height === nextH) return;
      canvas.width = nextW;
      canvas.height = nextH;
      const oldTex = texture;
      texture = createCanvasTexture();
      quadMat.map = texture;
      quadMat.needsUpdate = true;
      oldTex.dispose();
      cachedMeasureKey = '';
    },

    update(params: AmigaScrollerUpdateParams) {
      hasVisibleFrame = params.enabled && params.intensity > 0.005;
      if (!hasVisibleFrame || !ctx) {
        wasEnabled = false;
        return;
      }

      const w = canvas.width;
      const h = canvas.height;
      const scale = Math.max(0.35, h / 1080);

      const rawText =
        params.text && params.text.trim().length > 0 ? params.text : DEFAULT_SCROLLER_TEXT;
      const mode: ScrollerMotionMode = params.mode ?? 'scroll';
      const style: ScrollerColorStyle = params.style ?? 'copper';
      const fontStyle: ScrollerFontStyle = params.font ?? 'display';
      const speed = params.speed ?? 1.0;
      const audioTarget: ScrollerAudioTarget = params.audioTarget ?? 'none';
      const reactivity = params.reactivity ?? 1.0;
      const audioPulse =
        params.metrics && audioTarget !== 'none'
          ? Math.min(1.5, (params.metrics.bassEnergy * 0.72 + params.metrics.midEnergy * 0.28) * reactivity)
          : 0;
      const baseWaveAmp = params.reducedMotion
        ? 0
        : (params.waveAmp ?? 28) * (audioTarget === 'wave' ? 1 + audioPulse * 1.35 : 1);
      const waveFreq = params.waveFreq ?? 1.5;
      const baseFontSize =
        (params.fontSize ?? 56) * (audioTarget === 'size' ? 1 + audioPulse * 0.26 : 1);
      const baseLetterSpacing = params.letterSpacing ?? 3;
      const posYPercent = Math.max(5, Math.min(95, params.posY ?? 78));
      const glowAmount =
        (params.glow ?? 1.0) * (audioTarget === 'glow' ? 1 + audioPulse * 1.4 : 1);
      const showShadow = params.shadow ?? true;
      const showBars = params.showBars ?? true;
      const backdropOpacity = Math.max(0, Math.min(1, params.backdropOpacity ?? 0.68));
      const barHeightMult = Math.max(0.4, Math.min(4.0, params.barHeight ?? 1.0));
      const align: ScrollerTextAlign = params.align ?? 'center';
      const maxWidthRatio = Math.max(0.4, Math.min(0.96, (params.maxWidth ?? 86) / 100));
      const showCursor = params.showCursor ?? true;
      const loopDelay = Math.max(0, Math.round(params.loopDelay ?? 18));

      const primaryCss = params.customColor || hexNumberToCss(params.palette.tunnelHex);
      const accentCss = hexNumberToCss(params.palette.accentHex);
      const barPrimaryCss = params.barColor || primaryCss;
      const primaryRgb = parseHexToRgb(barPrimaryCss);
      const accentRgb = parseHexToRgb(accentCss);

      const effDelta = params.reducedMotion ? 0 : params.delta;

      if (!wasEnabled) {
        revealTimer = 0;
        scrollDistanceRef = 0;
        wasEnabled = true;
      }
      const revealSig = `${params.clipKey ?? ''}|${mode}|${rawText}`;
      if (revealSig !== lastRevealSignature) {
        revealTimer = 0;
        scrollDistanceRef = 0;
        lastRevealSignature = revealSig;
      }

      scrollDistanceRef += speed * 260 * effDelta;
      bouncePhase += Math.abs(speed) * 1.15 * effDelta;
      revealTimer += Math.max(0.25, Math.abs(speed)) * 16 * effDelta;

      const fontPx = Math.max(12, Math.round(baseFontSize * scale));
      const letterSpacingPx = baseLetterSpacing * scale;
      const waveAmpPx = baseWaveAmp * scale;
      const rawCenterY = (posYPercent / 100) * h;
      ensureGoogleFontLoaded(fontStyle, () => {
        cachedMeasureKey = '';
      });
      const fontStr = resolveFontString(fontStyle, fontPx);

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, params.intensity));
      ctx.font = fontStr;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const isWrappedMode = mode === 'static' || mode === 'typewriter';
      const wrapWidthPx = w * maxWidthRatio;
      const wrappedLines = isWrappedMode
        ? wrapLines(ctx, rawText, wrapWidthPx, letterSpacingPx)
        : null;
      const lineHeight = fontPx * 1.28;
      const lineCount = wrappedLines ? wrappedLines.length : 1;

      const shadowPad = showShadow ? Math.max(2, 4 * scale) : 0;
      const glyphHalfSpan = fontPx * 0.56 + shadowPad;
      const multiLineHalfSpan = ((lineCount - 1) * 0.5) * lineHeight;
      const innerTextHalfH = multiLineHalfSpan + waveAmpPx + glyphHalfSpan;
      const barPad = Math.max(10 * scale, fontPx * 0.16);
      const barThickness = Math.max(1.0, 2.4 * scale * barHeightMult);
      const minBarEdge = barThickness * 0.5 + 2 * scale;
      const bandHalfSpan = innerTextHalfH + barPad + minBarEdge;

      const baseCenterY =
        showBars && bandHalfSpan * 2 <= h
          ? Math.max(bandHalfSpan, Math.min(h - bandHalfSpan, rawCenterY))
          : rawCenterY;

      const topBarY = Math.max(minBarEdge, Math.min(h - minBarEdge, baseCenterY - innerTextHalfH - barPad));
      const botBarY = Math.max(topBarY + barThickness, Math.min(h - minBarEdge, baseCenterY + innerTextHalfH + barPad));

      // Draw optional modern Amiga copper/raster framing bars & glass backdrop
      if (showBars) {
        const backdropPad = Math.max(12 * scale, fontPx * 0.2);
        const bandTop = Math.max(0, topBarY - backdropPad);
        const bandBottom = Math.min(h, botBarY + backdropPad);
        const bandHeight = Math.max(1, bandBottom - bandTop);

        if (backdropOpacity > 0.005) {
          const edgeAlpha = backdropOpacity * 0.82;
          const backdropGrad = ctx.createLinearGradient(0, bandTop, 0, bandTop + bandHeight);
          backdropGrad.addColorStop(0, 'rgba(3, 6, 18, 0.0)');
          backdropGrad.addColorStop(0.14, `rgba(4, 8, 22, ${edgeAlpha.toFixed(3)})`);
          backdropGrad.addColorStop(0.5, `rgba(6, 10, 28, ${backdropOpacity.toFixed(3)})`);
          backdropGrad.addColorStop(0.86, `rgba(4, 8, 22, ${edgeAlpha.toFixed(3)})`);
          backdropGrad.addColorStop(1, 'rgba(3, 6, 18, 0.0)');
          ctx.fillStyle = backdropGrad;
          ctx.fillRect(0, bandTop, w, bandHeight);
        }

        const shimmerPos = 0.5 + 0.42 * Math.sin(params.elapsed * 1.6);

        const drawRasterBar = (yPos: number, reverse: boolean) => {
          const barGrad = ctx.createLinearGradient(0, 0, w, 0);
          const p = reverse ? 1 - shimmerPos : shimmerPos;
          barGrad.addColorStop(0, rgbaCss(primaryRgb, 0.05));
          barGrad.addColorStop(Math.max(0.05, p - 0.25), rgbaCss(primaryRgb, 0.65));
          barGrad.addColorStop(p, '#ffffff');
          barGrad.addColorStop(Math.min(0.95, p + 0.25), rgbaCss(accentRgb, 0.65));
          barGrad.addColorStop(1, rgbaCss(accentRgb, 0.05));

          ctx.save();
          ctx.shadowColor = barPrimaryCss;
          ctx.shadowBlur = 12 * scale * glowAmount;
          ctx.fillStyle = barGrad;
          ctx.fillRect(0, yPos - barThickness * 0.5, w, barThickness);
          ctx.restore();
        };

        drawRasterBar(topBarY, false);
        drawRasterBar(botBarY, true);
      }

      const drawGlyph = (
        ch: string,
        x: number,
        y: number,
        charIndex: number,
        alphaScale = 1,
      ) => {
        if (ch === ' ' || ch === '\t') return;

        ctx.save();
        if (alphaScale < 1) {
          ctx.globalAlpha *= alphaScale;
        }
        ctx.translate(x, y);

        if (showShadow) {
          const offset = Math.max(2, 4 * scale);
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(2, 4, 12, 0.85)';
          ctx.fillText(ch, offset, offset);
        }

        if (glowAmount > 0.02) {
          ctx.shadowColor = style === 'prism'
            ? `hsl(${((charIndex * 18 - params.elapsed * 140) % 360 + 360) % 360}, 95%, 60%)`
            : primaryCss;
          ctx.shadowBlur = 16 * scale * glowAmount;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = buildCharacterFill(
          ctx,
          style,
          primaryCss,
          accentCss,
          0,
          fontPx,
          charIndex,
          params.elapsed,
        );
        ctx.fillText(ch, 0, 0);

        // Crisp specular highlight rim for hi-res modern finish
        if (style === 'copper' || style === 'chrome') {
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.lineWidth = Math.max(0.75, 1.1 * scale);
          ctx.strokeText(ch, 0, 0);
        }
        ctx.restore();
      };

      const computeWaveY = (xPx: number, baseLineY: number): number => {
        if (waveAmpPx <= 0.1) return baseLineY;
        const phase = (xPx / Math.max(220, w * 0.42)) * Math.PI * 2 * waveFreq - params.elapsed * 4.4;
        return baseLineY + Math.sin(phase) * waveAmpPx;
      };

      ctx.save();
      if (showBars) {
        const clipTop = topBarY + barThickness * 0.5;
        const clipBottom = botBarY - barThickness * 0.5;
        ctx.beginPath();
        ctx.rect(0, clipTop, w, Math.max(0, clipBottom - clipTop));
        ctx.clip();
      }

      if (mode === 'scroll') {
        const normalizedSingle = rawText.replace(/\r?\n/g, '  •  ');
        const loopText = /[\s•|/-]$/.test(normalizedSingle)
          ? normalizedSingle
          : `${normalizedSingle}   •   `;
        const chars = Array.from(loopText);
        const { widths, totalWidth } = measureChars(ctx, chars, fontStr, letterSpacingPx);
        const startPad = Math.max(20 * scale, glowAmount * 18 * scale);

        if (speed < 0) {
          // Reverse scroll (left-to-right): start completely off-screen on the left edge
          const travelPx = -scrollDistanceRef * scale;
          const tailX = -startPad + travelPx;
          const maxCopy = Math.floor((tailX + fontPx) / totalWidth);
          const minCopy = Math.max(0, Math.floor((tailX - w - fontPx) / totalWidth));

          let safetyLoops = 0;
          for (let copy = maxCopy; copy >= minCopy && safetyLoops < 200; copy--) {
            let cursorX = tailX - (copy + 1) * totalWidth;
            let globalCharIdx = copy * chars.length;
            for (let i = 0; i < chars.length; i++) {
              const cw = widths[i];
              if (cursorX + cw >= -fontPx && cursorX <= w + fontPx) {
                const y = computeWaveY(cursorX, baseCenterY);
                drawGlyph(chars[i], cursorX, y, globalCharIdx);
              }
              cursorX += cw;
              globalCharIdx++;
              if (cursorX > w + fontPx) break;
            }
            safetyLoops++;
          }
        } else {
          // Standard scroll (right-to-left): start completely off-screen on the right edge
          const headX = w + startPad - scrollDistanceRef * scale;
          const firstCopy = Math.max(0, Math.floor((-fontPx - headX) / totalWidth));
          let cursorX = headX + firstCopy * totalWidth;
          let globalCharIdx = firstCopy * chars.length;

          let safetyLoops = 0;
          while (cursorX < w + fontPx && safetyLoops < 200) {
            for (let i = 0; i < chars.length; i++) {
              const cw = widths[i];
              if (cursorX + cw >= -fontPx && cursorX <= w + fontPx) {
                const y = computeWaveY(cursorX, baseCenterY);
                drawGlyph(chars[i], cursorX, y, globalCharIdx);
              }
              cursorX += cw;
              globalCharIdx++;
              if (cursorX > w + fontPx) break;
            }
            safetyLoops++;
          }
        }
      } else if (mode === 'bounce') {
        const singleLine = rawText.replace(/\r?\n/g, '  •  ').trim();
        const chars = Array.from(singleLine);
        const { widths, totalWidth } = measureChars(ctx, chars, fontStr, letterSpacingPx);
        const usableWidth = Math.max(0, totalWidth - letterSpacingPx);
        const pad = Math.min(w * 0.08, 60 * scale);
        let startX: number;
        if (usableWidth + pad * 2 <= w) {
          const travel = w - pad * 2 - usableWidth;
          const t = 0.5 - 0.5 * Math.cos(bouncePhase);
          startX = pad + travel * t;
        } else {
          const overflow = usableWidth + pad * 2 - w;
          const t = 0.5 - 0.5 * Math.cos(bouncePhase * 0.65);
          startX = pad - overflow * t;
        }

        let cursorX = startX;
        for (let i = 0; i < chars.length; i++) {
          const cw = widths[i];
          if (cursorX + cw >= -fontPx && cursorX <= w + fontPx) {
            const y = computeWaveY(cursorX, baseCenterY);
            drawGlyph(chars[i], cursorX, y, i);
          }
          cursorX += cw;
        }
      } else {
        // 'static' (Caption) or 'typewriter' (Reveal) with automatic wrapping
        const lines = wrappedLines ?? [' '];
        const totalBlockHeight = lines.length * lineHeight;
        const firstLineY = baseCenterY - totalBlockHeight * 0.5 + lineHeight * 0.5;
        const marginX = (w - wrapWidthPx) * 0.5;

        const totalChars = lines.reduce((acc, line) => acc + Array.from(line).length, 0);
        const visibleCount =
          mode === 'typewriter'
            ? Math.min(totalChars, Math.max(1, Math.floor(revealTimer) % Math.max(1, totalChars + loopDelay)))
            : totalChars;

        let drawnCount = 0;
        let globalIdx = 0;
        for (let l = 0; l < lines.length; l++) {
          const lineChars = Array.from(lines[l]);
          const lineWidths = lineChars.map((ch) => ctx.measureText(ch).width + letterSpacingPx);
          const lineTotalW = Math.max(
            0,
            lineWidths.reduce((a, b) => a + b, 0) - (lineChars.length > 0 ? letterSpacingPx : 0),
          );
          let cursorX =
            align === 'left'
              ? marginX
              : align === 'right'
                ? w - marginX - lineTotalW
                : (w - lineTotalW) * 0.5;
          const lineBaseY = firstLineY + l * lineHeight;

          for (let i = 0; i < lineChars.length; i++) {
            if (drawnCount >= visibleCount) break;
            const ch = lineChars[i];
            const cw = lineWidths[i];
            const isNewest = mode === 'typewriter' && drawnCount === visibleCount - 1;
            const y = computeWaveY(cursorX, lineBaseY);
            drawGlyph(ch, cursorX, y, globalIdx, isNewest ? 0.95 : 1);
            cursorX += cw;
            drawnCount++;
            globalIdx++;
          }

          if (showCursor && mode === 'typewriter' && drawnCount === visibleCount && visibleCount < totalChars) {
            // Crisp glowing Amiga cursor block
            if (Math.sin(params.elapsed * 12) > -0.25) {
              ctx.save();
              ctx.fillStyle = primaryCss;
              ctx.shadowColor = primaryCss;
              ctx.shadowBlur = 12 * scale;
              ctx.fillRect(cursorX + 4 * scale, lineBaseY - fontPx * 0.42, Math.max(4, fontPx * 0.22), fontPx * 0.84);
              ctx.restore();
            }
            break;
          }
        }
      }

      ctx.restore();
      ctx.restore();
      texture.needsUpdate = true;
    },

    hasFrame() {
      return hasVisibleFrame;
    },

    renderToCurrentTarget(renderer: THREE.WebGLRenderer) {
      if (!hasVisibleFrame) return;
      renderer.render(overlayScene, overlayCamera);
    },

    renderOverlay(renderer: THREE.WebGLRenderer) {
      if (!hasVisibleFrame) return;
      const prevAutoClear = renderer.autoClear;
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlayScene, overlayCamera);
      renderer.autoClear = prevAutoClear;
      if (prevTarget) {
        renderer.setRenderTarget(prevTarget);
      }
    },

    dispose() {
      quadGeo.dispose();
      quadMat.dispose();
      texture.dispose();
    },
  };
}
