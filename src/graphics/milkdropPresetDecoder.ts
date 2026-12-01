import butterchurnPresets from 'butterchurn-presets';
import type {
  ButterchurnPresetData,
  ButterchurnPresetShape,
  ButterchurnPresetWave,
} from 'butterchurn';
import type { CustomMilkdropPreset } from '../types/visualizer';

export interface MilkdropPresetEntry {
  id: string;
  name: string;
  source: 'builtin' | 'custom';
  data: ButterchurnPresetData;
  shaderFallback?: boolean;
  warnings?: string[];
}

export interface MilkdropPresetSourceLink {
  id: string;
  label: string;
  description: string;
  url: string;
  badge: string;
}

/**
 * Curated community repositories where users can download free .milk preset packs.
 */
export const MILKDROP_PRESET_DOWNLOAD_LINKS: MilkdropPresetSourceLink[] = [
  {
    id: 'projectm-cotc',
    label: 'Cream of the Crop (~9,800 .milk presets)',
    description: 'Curated classic & modern MilkDrop 2 presets organized by visual theme on GitHub.',
    url: 'https://github.com/projectM-visualizer/presets-cream-of-the-crop',
    badge: 'GitHub',
  },
  {
    id: 'projectm-original',
    label: 'Original Winamp MilkDrop Preset Pack',
    description: 'The iconic official MilkDrop 1 & 2 presets by Ryan Geiss, Rovastar, Krash, and Flexi.',
    url: 'https://github.com/projectM-visualizer/presets-milkdrop-original',
    badge: 'GitHub',
  },
  {
    id: 'internet-archive',
    label: 'Internet Archive MilkDrop Mega Collections',
    description: 'Community-preserved archives containing tens of thousands of classic Winamp .milk files.',
    url: 'https://archive.org/search?query=milkdrop+presets',
    badge: 'Archive.org',
  },
];

let cachedBuiltinPresets: MilkdropPresetEntry[] | null = null;
let cachedBuiltinMap: Map<string, MilkdropPresetEntry> | null = null;

function resolvePresetsMap(): Record<string, ButterchurnPresetData> {
  const mod = butterchurnPresets as unknown as {
    getPresets?: () => Record<string, ButterchurnPresetData>;
    default?: { getPresets?: () => Record<string, ButterchurnPresetData> };
  };
  if (typeof mod?.getPresets === 'function') {
    return mod.getPresets();
  }
  if (typeof mod?.default?.getPresets === 'function') {
    return mod.default.getPresets();
  }
  return {};
}

/**
 * Returns the cached list of built-in MilkDrop 2 presets from butterchurn-presets.
 */
export function getBuiltinMilkdropPresets(): MilkdropPresetEntry[] {
  if (!cachedBuiltinPresets) {
    const raw = resolvePresetsMap();
    cachedBuiltinPresets = Object.entries(raw)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, data]) => ({
        id: `builtin:${name}`,
        name,
        source: 'builtin' as const,
        data,
      }));
    cachedBuiltinMap = new Map(cachedBuiltinPresets.map((p) => [p.id, p]));
  }
  return cachedBuiltinPresets;
}

export function getDefaultMilkdropPresetId(): string {
  const builtins = getBuiltinMilkdropPresets();
  if (builtins.length === 0) return '';
  // Prefer a vibrant classic MilkDrop preset as default when available
  const preferred = builtins.find(
    (p) =>
      /Flexi|Geiss|Rovastar|Martin/i.test(p.name) &&
      !/mashup/i.test(p.name),
  );
  return (preferred ?? builtins[0]).id;
}

/**
 * Combines built-in presets with user-imported custom .milk / .json presets.
 */
export function getAllMilkdropPresets(
  customPresets: CustomMilkdropPreset[] = [],
): MilkdropPresetEntry[] {
  const customEntries: MilkdropPresetEntry[] = customPresets.map((cp) => ({
    id: cp.id,
    name: cp.name,
    source: 'custom',
    data: cp.data,
    shaderFallback: cp.shaderFallback,
    warnings: cp.warnings,
  }));
  return [...customEntries, ...getBuiltinMilkdropPresets()];
}

export function resolveMilkdropPreset(
  presetId: string | undefined,
  customPresets: CustomMilkdropPreset[] = [],
): MilkdropPresetEntry | null {
  if (presetId) {
    const customMatch = customPresets.find((c) => c.id === presetId);
    if (customMatch) {
      return {
        id: customMatch.id,
        name: customMatch.name,
        source: 'custom',
        data: customMatch.data,
        shaderFallback: customMatch.shaderFallback,
        warnings: customMatch.warnings,
      };
    }
    if (!cachedBuiltinMap) {
      getBuiltinMilkdropPresets();
    }
    const builtinMatch = cachedBuiltinMap?.get(presetId);
    if (builtinMatch) return builtinMatch;
  }
  const builtins = getBuiltinMilkdropPresets();
  if (builtins.length > 0) {
    const defId = getDefaultMilkdropPresetId();
    return cachedBuiltinMap?.get(defId) ?? builtins[0];
  }
  if (customPresets.length > 0) {
    const first = customPresets[0];
    return {
      id: first.id,
      name: first.name,
      source: 'custom',
      data: first.data,
      shaderFallback: first.shaderFallback,
      warnings: first.warnings,
    };
  }
  return null;
}

/**
 * Maps standard Winamp MilkDrop INI base keys to Butterchurn's baseVals schema.
 */
const MILK_BASE_KEY_MAP: Record<string, string> = {
  frating: 'rating',
  fgammoadj: 'gammaadj',
  fgammaadj: 'gammaadj',
  fdecay: 'decay',
  fvideoechozoom: 'echo_zoom',
  fvideoechoalpha: 'echo_alpha',
  nvideoechoorientation: 'echo_orient',
  nwavemode: 'wave_mode',
  badditivewaves: 'additivewave',
  bwavedots: 'wave_dots',
  bwavethick: 'wave_thick',
  bmodwavealphabyvolume: 'modwavealphabyvolume',
  bmaximizewavecolor: 'wave_brighten',
  btexwrap: 'wrap',
  bdarkencenter: 'darken_center',
  bredbluestereo: 'red_blue_stereo',
  bbrighten: 'brighten',
  bdarken: 'darken',
  bsolarize: 'solarize',
  binvert: 'invert',
  fwavealpha: 'wave_a',
  fwavescale: 'wave_scale',
  fwavesmoothing: 'wave_smoothing',
  fwaveparam: 'wave_mystery',
  fmodwavealphastart: 'modwavealphastart',
  fmodwavealphaend: 'modwavealphaend',
  fwarpanimspeed: 'warpanimspeed',
  fwarpscale: 'warpscale',
  fzoomexponent: 'zoomexp',
  fshader: 'fshader',
  zoom: 'zoom',
  rot: 'rot',
  cx: 'cx',
  cy: 'cy',
  dx: 'dx',
  dy: 'dy',
  warp: 'warp',
  sx: 'sx',
  sy: 'sy',
  wave_r: 'wave_r',
  wave_g: 'wave_g',
  wave_b: 'wave_b',
  wave_x: 'wave_x',
  wave_y: 'wave_y',
  ob_size: 'ob_size',
  ob_r: 'ob_r',
  ob_g: 'ob_g',
  ob_b: 'ob_b',
  ob_a: 'ob_a',
  ib_size: 'ib_size',
  ib_r: 'ib_r',
  ib_g: 'ib_g',
  ib_b: 'ib_b',
  ib_a: 'ib_a',
  nmotionvectorsx: 'mv_x',
  nmotionvectorsy: 'mv_y',
  mv_dx: 'mv_dx',
  mv_dy: 'mv_dy',
  mv_l: 'mv_l',
  mv_r: 'mv_r',
  mv_g: 'mv_g',
  mv_b: 'mv_b',
  mv_a: 'mv_a',
  b1n: 'b1n',
  b2n: 'b2n',
  b3n: 'b3n',
  b1x: 'b1x',
  b2x: 'b2x',
  b3x: 'b3x',
  b1ed: 'b1ed',
};

const EEL_MATH_FUNCTIONS: Record<string, string> = {
  sin: 'Math.sin',
  cos: 'Math.cos',
  tan: 'Math.tan',
  asin: 'Math.asin',
  acos: 'Math.acos',
  atan: 'Math.atan',
  atan2: 'Math.atan2',
  abs: 'Math.abs',
  min: 'Math.min',
  max: 'Math.max',
  log: 'Math.log',
  exp: 'Math.exp',
  floor: 'Math.floor',
  ceil: 'Math.ceil',
  int: 'Math.floor',
  // Built-in Butterchurn global EEL helpers
  sqr: 'sqr',
  sqrt: 'sqrt',
  pow: 'pow',
  log10: 'log10',
  sign: 'sign',
  rand: 'rand',
  randint: 'randint',
  bnot: 'bnot',
  div: 'div',
  mod: 'mod',
  bitor: 'bitor',
  bitand: 'bitand',
  sigmoid: 'sigmoid',
  bor: 'bor',
  band: 'band',
  equal: 'equal',
  above: 'above',
  below: 'below',
  if: 'ifcond',
};

const EEL_FORBIDDEN_IDENTS = new Set([
  'window',
  'document',
  'globalThis',
  'self',
  'eval',
  'Function',
  'constructor',
  '__proto__',
  'prototype',
  'fetch',
  'XMLHttpRequest',
  'localStorage',
  'sessionStorage',
  'import',
  'require',
  'process',
  'this',
  'new',
  'class',
  'return',
  'throw',
  'try',
  'catch',
  'while',
  'for',
  'do',
  'switch',
  'var',
  'let',
  'const',
  'function',
  'async',
  'await',
  'delete',
  'void',
  'typeof',
  'instanceof',
]);

type EelToken =
  | { type: 'num'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'punct'; value: string };

function tokenizeEel(src: string): EelToken[] {
  const tokens: EelToken[] = [];
  let i = 0;
  const len = src.length;
  while (i < len) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // Line comments //
    if (ch === '/' && src[i + 1] === '/') {
      while (i < len && src[i] !== '\n') i++;
      continue;
    }
    // Block comments /* ... */
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    // Numbers (including scientific notation like 1e-5 or .5)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let start = i;
      while (i < len && /[0-9.]/.test(src[i])) i++;
      if (i < len && (src[i] === 'e' || src[i] === 'E')) {
        i++;
        if (i < len && (src[i] === '+' || src[i] === '-')) i++;
        while (i < len && /[0-9]/.test(src[i])) i++;
      }
      tokens.push({ type: 'num', value: src.slice(start, i) });
      continue;
    }
    // Identifiers
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(src[i])) i++;
      tokens.push({ type: 'ident', value: src.slice(start, i) });
      continue;
    }
    // Multi-char operators
    const two = src.slice(i, i + 2);
    if (
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/=' ||
      two === '%=' ||
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||'
    ) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%=<>!&|^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if ('(),;'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch });
      i++;
      continue;
    }
    // Unknown / disallowed character: skip safely
    i++;
  }
  return tokens;
}

/**
 * Safely compiles MilkDrop EEL2 equation lines into Butterchurn JS equation strings (`a.<var>`).
 * Rejects any non-math JS tokens to prevent code injection while supporting standard MilkDrop
 * variables, conditionals, assignments, and math helpers.
 */
function compileEelEquations(lines: string[]): string {
  const joined = lines.join('\n').trim();
  if (!joined) return '';

  const tokens = tokenizeEel(joined);
  if (tokens.length === 0) return '';

  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    if (tok.type === 'num') {
      out.push(tok.value);
      continue;
    }

    if (tok.type === 'punct') {
      out.push(tok.value);
      continue;
    }

    if (tok.type === 'op') {
      if (tok.value === '==') {
        out.push('===');
      } else if (tok.value === '!=') {
        out.push('!==');
      } else if (tok.value === '^') {
        // EEL2 bitwise XOR fallback to JS ^
        out.push('^');
      } else {
        out.push(tok.value);
      }
      continue;
    }

    if (tok.type === 'ident') {
      const lower = tok.value.toLowerCase();
      if (EEL_FORBIDDEN_IDENTS.has(tok.value) || EEL_FORBIDDEN_IDENTS.has(lower)) {
        // Ignore unsafe identifier safely
        out.push('0');
        continue;
      }

      // Function call?
      if (next && next.type === 'punct' && next.value === '(') {
        if (lower === 'megabuf' || lower === 'gmegabuf') {
          // Convert megabuf(expr) -> a.megabuf[Math.floor(expr)]
          // Find matching paren
          let depth = 0;
          let closeIdx = -1;
          for (let j = i + 1; j < tokens.length; j++) {
            if (tokens[j].type === 'punct' && tokens[j].value === '(') depth++;
            else if (tokens[j].type === 'punct' && tokens[j].value === ')') {
              depth--;
              if (depth === 0) {
                closeIdx = j;
                break;
              }
            }
          }
          if (closeIdx > i + 1) {
            const innerStr = compileEelEquations([
              tokens
                .slice(i + 2, closeIdx)
                .map((t) => t.value)
                .join(' '),
            ]);
            out.push(`a.${lower}[Math.max(0,Math.floor(${innerStr || '0'}))]`);
            i = closeIdx;
            continue;
          }
        }
        const mappedFn = EEL_MATH_FUNCTIONS[lower];
        if (mappedFn) {
          out.push(mappedFn);
        } else {
          // Unknown helper call -> safe no-op identity
          out.push('Number');
        }
        continue;
      }

      // Built-in constants
      if (lower === 'pi') {
        out.push('Math.PI');
        continue;
      }
      if (lower === 'e') {
        out.push('Math.E');
        continue;
      }

      // Regular MilkDrop variable on Butterchurn's `a` state object
      out.push(`a.${lower}`);
    }
  }

  let js = out.join(' ');
  // Ensure trailing semicolon for Butterchurn's `new Function('a', eqs + ' return a;')`
  if (js && !js.trimEnd().endsWith(';')) {
    js += ';';
  }

  // Validate syntax cleanly before returning so invalid EEL never breaks runtime
  try {
    // eslint-disable-next-line no-new-func
    new Function('a', `${js} return a;`);
    return js;
  } catch {
    return '';
  }
}

/**
 * Translates common MilkDrop 2 HLSL warp/comp shader snippets into WebGL2 GLSL
 * compatible with Butterchurn's `shader_body { ... }` format.
 * Returns `''` if the shader contains complex unsupported DirectX constructs so
 * Butterchurn safely falls back to its built-in default warp/comp shader.
 */
function translateMilkdropHlslToGlsl(lines: string[]): {
  glsl: string;
  fellBack: boolean;
} {
  const raw = lines.join('\n').trim();
  if (!raw) return { glsl: '', fellBack: false };

  // Strip backtick prefixes that MilkDrop INI uses for shader lines (warp_1=`...)
  let code = raw.replace(/^`/gm, '').trim();

  // Check for unsupported advanced HLSL constructs (loops with attributes, custom structs, tex2Dlod, etc.)
  if (
    /\b(struct|sampler2D|sampler_state|tex2Dlod|tex3D|ddx|ddy|lit|mul\s*\(|\[unroll\]|\[loop\])\b/i.test(
      code,
    )
  ) {
    return { glsl: '', fellBack: true };
  }

  // Extract body inside shader_body { ... } if present, otherwise wrap
  const bodyMatch = code.match(/shader_body\s*\{([\s\S]*)\}/i);
  let preamble = '';
  let body = code;
  if (bodyMatch) {
    preamble = code.slice(0, bodyMatch.index).trim();
    body = bodyMatch[1];
  }

  const convertChunk = (chunk: string): string => {
    let s = chunk;
    // Remove HLSL f suffixes on float literals (e.g., 1.0f -> 1.0, .5f -> 0.5)
    s = s.replace(/(\d*\.\d+|\d+\.)f\b/gi, '$1');
    s = s.replace(/\b(\d+)f\b/gi, '$1.0');
    // Types
    s = s.replace(/\bfloat4\b/g, 'vec4');
    s = s.replace(/\bfloat3\b/g, 'vec3');
    s = s.replace(/\bfloat2\b/g, 'vec2');
    s = s.replace(/\bfloat2x2\b/g, 'mat2');
    s = s.replace(/\bfloat3x3\b/g, 'mat3');
    s = s.replace(/\bfloat4x4\b/g, 'mat4');
    s = s.replace(/\bhalf4\b/g, 'vec4');
    s = s.replace(/\bhalf3\b/g, 'vec3');
    s = s.replace(/\bhalf2\b/g, 'vec2');
    s = s.replace(/\bhalf\b/g, 'float');
    // MilkDrop texture helper macros
    s = s.replace(/\bGetPixel\s*\(([^)]+)\)/g, 'texture(sampler_main, $1).xyz');
    s = s.replace(/\bGetMain\s*\(([^)]+)\)/g, 'texture(sampler_main, $1).xyz');
    s = s.replace(
      /\bGetBlur1\s*\(([^)]+)\)/g,
      '((texture(sampler_blur1, $1).xyz * scale1) + bias1)',
    );
    s = s.replace(
      /\bGetBlur2\s*\(([^)]+)\)/g,
      '((texture(sampler_blur2, $1).xyz * scale2) + bias2)',
    );
    s = s.replace(
      /\bGetBlur3\s*\(([^)]+)\)/g,
      '((texture(sampler_blur3, $1).xyz * scale3) + bias3)',
    );
    s = s.replace(/\btex2D\s*\(/g, 'texture(');
    s = s.replace(/\blum\s*\(([^)]+)\)/g, 'dot($1, vec3(0.32, 0.49, 0.29))');
    // HLSL intrinsics -> GLSL
    s = s.replace(/\blerp\s*\(/g, 'mix(');
    s = s.replace(/\bfrac\s*\(/g, 'fract(');
    s = s.replace(/\batan2\s*\(/g, 'atan(');
    s = s.replace(/\brsqrt\s*\(/g, 'inversesqrt(');
    s = s.replace(/\bsaturate\s*\(([^()]+)\)/g, 'clamp($1, 0.0, 1.0)');
    // Normalize bare float literals like `.5` -> `0.5`
    s = s.replace(/(^|[^0-9a-zA-Z_])\.(\d+)/g, '$10.$2');
    return s;
  };

  const convertedPreamble = preamble ? `${convertChunk(preamble)}\n` : '';
  const convertedBody = convertChunk(body);

  // Bail out cleanly if converted body still references custom non-standard samplers not provided by Butterchurn
  if (/\bsampler_(?!main\b|fc_main\b|pc_main\b|pw_main\b|fw_main\b|blur1\b|blur2\b|blur3\b|noise_lq\b|noise_lq_lite\b|noise_mq\b|noise_hq\b|pw_noise_lq\b|noisevol_lq\b|noisevol_hq\b)/i.test(convertedBody)) {
    return { glsl: '', fellBack: true };
  }

  return {
    glsl: `${convertedPreamble}shader_body {\n${convertedBody}\n}`,
    fellBack: false,
  };
}

function createEmptyShape(): ButterchurnPresetShape {
  return {
    baseVals: { enabled: 0 },
    init_eqs_str: '',
    frame_eqs_str: '',
  };
}

function createEmptyWave(): ButterchurnPresetWave {
  return {
    baseVals: { enabled: 0 },
    init_eqs_str: '',
    frame_eqs_str: '',
    point_eqs_str: '',
  };
}

export interface DecodedMilkdropPresetResult {
  preset: CustomMilkdropPreset;
  warnings: string[];
}

/**
 * Decodes either a raw Winamp MilkDrop `.milk` file or a pre-converted Butterchurn `.json` file
 * into a runnable `CustomMilkdropPreset`.
 */
export function decodeMilkdropPresetFile(
  filename: string,
  content: string,
): DecodedMilkdropPresetResult {
  const cleanName = filename.replace(/\.(milk|json)$/i, '').trim() || 'Imported MilkDrop Preset';
  const id = `custom:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const trimmed = content.trim();

  // 1. Pre-converted Butterchurn JSON preset
  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as Partial<ButterchurnPresetData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.baseVals) {
      throw new Error('JSON file is not a valid Butterchurn MilkDrop preset.');
    }
    const shapes: ButterchurnPresetShape[] = Array.from({ length: 4 }, (_, idx) => {
      const s = parsed.shapes?.[idx];
      return s && s.baseVals
        ? {
            baseVals: { ...s.baseVals },
            init_eqs_str: typeof s.init_eqs_str === 'string' ? s.init_eqs_str : '',
            frame_eqs_str: typeof s.frame_eqs_str === 'string' ? s.frame_eqs_str : '',
          }
        : createEmptyShape();
    });
    const waves: ButterchurnPresetWave[] = Array.from({ length: 4 }, (_, idx) => {
      const w = parsed.waves?.[idx];
      return w && w.baseVals
        ? {
            baseVals: { ...w.baseVals },
            init_eqs_str: typeof w.init_eqs_str === 'string' ? w.init_eqs_str : '',
            frame_eqs_str: typeof w.frame_eqs_str === 'string' ? w.frame_eqs_str : '',
            point_eqs_str: typeof w.point_eqs_str === 'string' ? w.point_eqs_str : '',
          }
        : createEmptyWave();
    });
    return {
      preset: {
        id,
        name: cleanName,
        sourceFormat: 'json',
        data: {
          baseVals: { ...parsed.baseVals },
          shapes,
          waves,
          init_eqs_str: typeof parsed.init_eqs_str === 'string' ? parsed.init_eqs_str : '',
          frame_eqs_str: typeof parsed.frame_eqs_str === 'string' ? parsed.frame_eqs_str : '',
          pixel_eqs_str: typeof parsed.pixel_eqs_str === 'string' ? parsed.pixel_eqs_str : '',
          warp: typeof parsed.warp === 'string' ? parsed.warp : '',
          comp: typeof parsed.comp === 'string' ? parsed.comp : '',
        },
      },
      warnings: [],
    };
  }

  // 2. Raw Winamp MilkDrop `.milk` INI preset
  const lines = content.split(/\r?\n/);
  const baseVals: Record<string, number> = {
    rating: 3,
    gammaadj: 2,
    decay: 0.98,
    echo_zoom: 2,
    echo_alpha: 0,
    echo_orient: 0,
    wave_mode: 0,
    additivewave: 0,
    wave_dots: 0,
    wave_thick: 0,
    modwavealphabyvolume: 0,
    wave_brighten: 1,
    wrap: 1,
    darken_center: 0,
    red_blue_stereo: 0,
    brighten: 0,
    darken: 0,
    solarize: 0,
    invert: 0,
    wave_a: 0.8,
    wave_scale: 1,
    wave_smoothing: 0.75,
    wave_mystery: 0,
    modwavealphastart: 0.75,
    modwavealphaend: 0.95,
    warpanimspeed: 1,
    warpscale: 1,
    zoomexp: 1,
    fshader: 0,
    zoom: 1,
    rot: 0,
    cx: 0.5,
    cy: 0.5,
    dx: 0,
    dy: 0,
    warp: 1,
    sx: 1,
    sy: 1,
    wave_r: 0.5,
    wave_g: 0.5,
    wave_b: 0.5,
    wave_x: 0.5,
    wave_y: 0.5,
    ob_size: 0.01,
    ob_r: 0,
    ob_g: 0,
    ob_b: 0,
    ob_a: 0,
    ib_size: 0.01,
    ib_r: 0.25,
    ib_g: 0.25,
    ib_b: 0.25,
    ib_a: 0,
    mv_x: 12,
    mv_y: 9,
    mv_dx: 0,
    mv_dy: 0,
    mv_l: 0.9,
    mv_r: 1,
    mv_g: 1,
    mv_b: 1,
    mv_a: 0,
  };

  const shapes: ButterchurnPresetShape[] = Array.from({ length: 4 }, createEmptyShape);
  const waves: ButterchurnPresetWave[] = Array.from({ length: 4 }, createEmptyWave);

  const initLines: { idx: number; text: string }[] = [];
  const frameLines: { idx: number; text: string }[] = [];
  const pixelLines: { idx: number; text: string }[] = [];
  const warpLines: { idx: number; text: string }[] = [];
  const compLines: { idx: number; text: string }[] = [];

  const shapeInitLines: { idx: number; text: string }[][] = [[], [], [], []];
  const shapeFrameLines: { idx: number; text: string }[][] = [[], [], [], []];
  const waveInitLines: { idx: number; text: string }[][] = [[], [], [], []];
  const waveFrameLines: { idx: number; text: string }[][] = [[], [], [], []];
  const wavePointLines: { idx: number; text: string }[][] = [[], [], [], []];

  let parsedAnyField = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('[') || line.startsWith('MILKDROP_PRESET_VERSION')) {
      continue;
    }
    const eqPos = line.indexOf('=');
    if (eqPos <= 0) continue;

    const key = line.slice(0, eqPos).trim();
    const keyLower = key.toLowerCase();
    const valStr = line.slice(eqPos + 1);

    // Per-frame init equations
    let match = keyLower.match(/^per_frame_init_(\d+)$/);
    if (match) {
      initLines.push({ idx: Number(match[1]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    // Per-frame equations
    match = keyLower.match(/^per_frame_(\d+)$/);
    if (match) {
      frameLines.push({ idx: Number(match[1]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    // Per-pixel equations
    match = keyLower.match(/^per_pixel_(\d+)$/);
    if (match) {
      pixelLines.push({ idx: Number(match[1]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    // Warp shader lines
    match = keyLower.match(/^warp_(\d+)$/);
    if (match) {
      warpLines.push({ idx: Number(match[1]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    // Comp shader lines
    match = keyLower.match(/^comp_(\d+)$/);
    if (match) {
      compLines.push({ idx: Number(match[1]), text: valStr });
      parsedAnyField = true;
      continue;
    }

    // Custom shapes baseVals: shapecode_0_enabled=1
    match = keyLower.match(/^shapecode_([0-3])_(.+)$/);
    if (match) {
      const idx = Number(match[1]);
      const prop = match[2];
      const num = parseFloat(valStr);
      if (Number.isFinite(num)) {
        shapes[idx].baseVals[prop] = num;
        parsedAnyField = true;
      }
      continue;
    }
    // Custom shape equations: shape_0_init1, shape_0_per_frame1
    match = keyLower.match(/^shape_([0-3])_init(\d+)$/);
    if (match) {
      shapeInitLines[Number(match[1])].push({ idx: Number(match[2]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    match = keyLower.match(/^shape_([0-3])_per_frame(\d+)$/);
    if (match) {
      shapeFrameLines[Number(match[1])].push({ idx: Number(match[2]), text: valStr });
      parsedAnyField = true;
      continue;
    }

    // Custom waves baseVals: wavecode_0_enabled=1
    match = keyLower.match(/^wavecode_([0-3])_(.+)$/);
    if (match) {
      const idx = Number(match[1]);
      const prop = match[2];
      const num = parseFloat(valStr);
      if (Number.isFinite(num)) {
        waves[idx].baseVals[prop] = num;
        parsedAnyField = true;
      }
      continue;
    }
    // Custom wave equations: wave_0_init1, wave_0_per_frame1, wave_0_per_point1
    match = keyLower.match(/^wave_([0-3])_init(\d+)$/);
    if (match) {
      waveInitLines[Number(match[1])].push({ idx: Number(match[2]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    match = keyLower.match(/^wave_([0-3])_per_frame(\d+)$/);
    if (match) {
      waveFrameLines[Number(match[1])].push({ idx: Number(match[2]), text: valStr });
      parsedAnyField = true;
      continue;
    }
    match = keyLower.match(/^wave_([0-3])_per_point(\d+)$/);
    if (match) {
      wavePointLines[Number(match[1])].push({ idx: Number(match[2]), text: valStr });
      parsedAnyField = true;
      continue;
    }

    // Standard baseVals
    const mappedBaseKey = MILK_BASE_KEY_MAP[keyLower];
    if (mappedBaseKey) {
      const num = parseFloat(valStr);
      if (Number.isFinite(num)) {
        baseVals[mappedBaseKey] = num;
        parsedAnyField = true;
      }
    }
  }

  if (!parsedAnyField) {
    throw new Error(`"${filename}" does not contain recognizable MilkDrop preset fields.`);
  }

  const sortTexts = (arr: { idx: number; text: string }[]) =>
    arr.sort((a, b) => a.idx - b.idx).map((item) => item.text);

  for (let i = 0; i < 4; i++) {
    shapes[i].init_eqs_str = compileEelEquations(sortTexts(shapeInitLines[i]));
    shapes[i].frame_eqs_str = compileEelEquations(sortTexts(shapeFrameLines[i]));
    waves[i].init_eqs_str = compileEelEquations(sortTexts(waveInitLines[i]));
    waves[i].frame_eqs_str = compileEelEquations(sortTexts(waveFrameLines[i]));
    waves[i].point_eqs_str = compileEelEquations(sortTexts(wavePointLines[i]));
  }

  const warnings: string[] = [];
  const warpRes = translateMilkdropHlslToGlsl(sortTexts(warpLines));
  const compRes = translateMilkdropHlslToGlsl(sortTexts(compLines));
  if (warpRes.fellBack) {
    warnings.push('Custom MilkDrop 2 HLSL warp shader used unsupported DirectX syntax; using classic warp fallback.');
  }
  if (compRes.fellBack) {
    warnings.push('Custom MilkDrop 2 HLSL comp shader used unsupported DirectX syntax; using classic composite fallback.');
  }

  const presetData: ButterchurnPresetData = {
    baseVals,
    shapes,
    waves,
    init_eqs_str: compileEelEquations(sortTexts(initLines)),
    frame_eqs_str: compileEelEquations(sortTexts(frameLines)),
    pixel_eqs_str: compileEelEquations(sortTexts(pixelLines)),
    warp: warpRes.glsl,
    comp: compRes.glsl,
  };

  return {
    preset: {
      id,
      name: cleanName,
      sourceFormat: 'milk',
      data: presetData,
      shaderFallback: warpRes.fellBack || compRes.fellBack,
      warnings: warnings.length > 0 ? warnings : undefined,
    },
    warnings,
  };
}
