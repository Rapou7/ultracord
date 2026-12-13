// The checks a `.theme.css` has to pass, without Node: `check.mjs` runs them on the store's themes,
// and ultracord.dev on a file someone is about to propose, from assets.ultracord.dev/theme-check.js.
// Sunbird 0.3 themes Discord through its own table of named colors (Mana tokens): a theme sets
// custom properties in `:root`, and optionally in `.theme-dark` and `.theme-light` for each of
// Discord's modes. A few broad ones (the backgrounds, the accent, the text) fan out to every token
// of their family; any other `--<token>` sets that one color. A theme can also hold a background
// shader, in WGSL, which the builds of Sunbird that draw theme shaders run behind the window.

export const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const REQUIRED = ['name', 'description', 'version', 'author'];
const VARIABLE = /^[a-z][a-z0-9-]*$/;

/**
 * The broad colors, with the other names Sunbird takes for each (Vencord's and BetterDiscord's
 * among them), first one first, as `crates/themes/src/aliases.rs` picks them.
 */
export const BASE = {
  'bg-tertiary': ['bg-tertiary', 'background-tertiary', 'bg-base-tertiary', 'bg-1'],
  'bg-secondary': ['bg-secondary', 'background-secondary', 'bg-base-secondary', 'bg-2'],
  'bg-primary': ['bg-primary', 'background-primary', 'bg-base-primary', 'bg-3'],
  'bg-elevated': ['bg-elevated', 'background-floating', 'background-modifier-hover', 'bg-4'],
  'accent-color': ['accent-color', 'accent', 'brand-experiment', 'brand-500', 'accent-1', 'accent-2'],
  'text-normal': ['text-normal', 'text-primary', 'text-1', 'text-2'],
  'text-muted': ['text-muted', 'text-secondary', 'text-3', 'text-4'],
  'ui-border-color': ['ui-border-color', 'background-modifier-accent', 'border-subtle'],
};

/**
 * Discord's tokens that Sunbird itself writes, so they exist in every build it themes. A theme can
 * set others, which apply when Discord has a color by that name: the check only warns about those.
 */
export const TOKENS = new Set([
  'background-base-lowest', 'background-base-lower', 'background-base-low', 'background-secondary-alt',
  'chat-background-default', 'home-background', 'background-surface-high', 'background-surface-higher',
  'background-surface-highest', 'bg-surface-overlay', 'bg-surface-raised', 'card-background-default',
  'card-primary-bg', 'card-secondary-bg', 'modal-background', 'modal-footer-background',
  'input-background-default', 'background-mod-subtle', 'background-mod-normal', 'background-mod-strong',
  'background-modifier-active', 'background-modifier-selected', 'chat-input-container-background',
  'channeltextarea-background', 'background-brand', 'brand-560', 'brand-600',
  'button-filled-brand-background', 'button-filled-brand-background-hover',
  'button-filled-brand-background-active', 'button-filled-brand-text', 'control-primary-background-default',
  'control-primary-background-hover', 'control-primary-background-active', 'control-primary-text-default',
  'text-brand', 'icon-brand', 'text-link', 'mention-foreground', 'mention-background', 'focus-primary',
  'text-default', 'text-strong', 'header-primary', 'interactive-text-default', 'interactive-text-active',
  'icon-default', 'icon-strong', 'control-secondary-text-default', 'control-secondary-text-hover',
  'control-secondary-text-active', 'control-secondary-icon-default', 'control-secondary-icon-hover',
  'control-secondary-icon-active', 'button-outline-primary-text', 'control-icon-only-icon-hover',
  'control-icon-only-icon-active', 'interactive-text-hover', 'interactive-icon-hover', 'interactive-icon-active',
  'tab-label-text-focused', 'redesign-channel-name-text', 'badge-secondary-text', 'badge-common-text',
  'text-subtle', 'header-secondary', 'channels-default', 'interactive-text-muted', 'icon-muted', 'icon-subtle',
  'input-placeholder-text-default', 'border-normal', 'border-faint', 'border-strong', 'app-border-frame',
  'input-border-default',
  ...Object.values(BASE).flat(),
]);

/** What a theme sets that is not a color. */
const CONTROLS = { 'radius-scale': [0, 2.5] };

// WCAG contrast, so a theme stays readable: body text needs 4.5:1, secondary text 3:1.
const CONTRAST = [
  ['text-normal', 'bg-primary', 4.5],
  ['text-normal', 'bg-secondary', 4.5],
  ['text-muted', 'bg-primary', 3],
];

/** `[r, g, b, a]` in 0..1 from a CSS color Sunbird reads (hex, rgb(), hsl()), or null. */
export function parseColor(raw) {
  const value = raw.trim().toLowerCase();
  if (value === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) digits = [...digits].map((c) => c + c).join('');
    if (digits.length === 6) digits += 'ff';
    return [0, 2, 4, 6].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(value);
  if (!fn) return null;
  const args = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (args.length < 3 || args.length > 4) return null;
  const num = (arg) => {
    const match = /^(-?[\d.]+)(%|deg|turn)?$/.exec(arg);
    return match ? [Number(match[1]), match[2] ?? ''] : null;
  };
  const parts = args.map(num);
  if (parts.some((part) => part === null || Number.isNaN(part[0]))) return null;
  const alpha = parts[3] ? (parts[3][1] === '%' ? parts[3][0] / 100 : parts[3][0]) : 1;
  if (fn[1].startsWith('rgb')) {
    const channel = ([v, unit]) => (unit === '%' ? v / 100 : v / 255);
    return [channel(parts[0]), channel(parts[1]), channel(parts[2]), alpha].map(clamp);
  }
  const hue = parts[0][1] === 'turn' ? parts[0][0] : parts[0][0] / 360;
  return [...hslToRgb(((hue % 1) + 1) % 1, clamp(parts[1][0] / 100), clamp(parts[2][0] / 100)), clamp(alpha)];
}

const clamp = (v) => Math.min(1, Math.max(0, v));

function hslToRgb(h, s, l) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
}

function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

/** The color with its lightness moved by `delta`, as Sunbird derives the levels a theme leaves out. */
function shiftLightness(rgba, delta) {
  const [h, s, l] = rgbToHsl(rgba);
  return [...hslToRgb(h, s, clamp(l + delta)), rgba[3]];
}

/** `#rrggbb`, or `#rrggbbaa` when not opaque, for previews and the catalog. */
export function toHex(rgba) {
  const hex = rgba.map((v) => Math.round(v * 255).toString(16).padStart(2, '0'));
  return `#${hex.slice(0, 3).join('')}${rgba[3] < 1 ? hex[3] : ''}`;
}

function luminance([r, g, b]) {
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/*
 * Shaders: an `@shader background { ... }` block holds WGSL that Sunbird draws behind Discord's
 * whole window, on the builds that draw theme shaders. It is cut out before the stylesheet is
 * read, as Sunbird does (`crates/themes/src/shader.rs`): WGSL comments may hold quotes or braces.
 */

const MAX_SHADER_BYTES = 64 * 1024;
/** What Discord drives in `sunbird`, past the time and the window's size. */
export const SIGNALS = ['mouse', 'mouse_down', 'focused', 'message', 'mention', 'dm', 'sent', 'typing',
  'typed', 'began_typing', 'voice_changed', 'in_voice', 'messages', 'date', 'audio'];

/*
 * Settings a theme gives its shader, as Shader Background reads them (its params.rs):
 *   @param speed number 1 0.25..4 Speed
 *   @param glow color #ff7a3c Glow
 *   @param trails switch on Trails
 *   @param mood select calm|wild Mood
 * The shader reads `sunbird.param.<name>`: a number as f32, a color as vec3f (0 to 1), a switch as
 * f32 (1 on, 0 off) and a select as the u32 index of the picked option, the first by default.
 */
export const MAX_PARAMS = 16;
const MAX_OPTIONS = 16;
const MAX_NAME = 32;
/** The bytes after the fields every shader gets that hold the settings. */
const PARAM_BYTES = 256;
/** Pictures a theme can name, each read with `sunbird_image_<name>(uv)`. */
export const MAX_IMAGES = 8;
/** A picture in the theme's folder: PNG or JPEG. */
export const IMAGE_FILE = /^[a-z0-9]+(?:[-_.][a-z0-9]+)*\.(?:png|jpe?g)$/;

/** A name WGSL can use that clashes with nothing the prelude declares. */
function identifier(name) {
  return name.length <= MAX_NAME && !name.startsWith('__') && name !== '_' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

const finite = (word) => (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(word) ? Number(word) : null);

/** One `@param` tag's value as Shader Background reads it, or null where it would skip it. */
export function parseParam(value) {
  const words = value.trim().split(/\s+/);
  const [name, rawKind, first] = words;
  if (!name || !identifier(name) || !rawKind || first === undefined) return null;
  const rest = words.slice(3);
  const kind = rawKind.toLowerCase();
  let param;
  if (kind === 'number') {
    let fallback = finite(first);
    if (fallback === null) return null;
    let min;
    let max;
    const range = /^(.+)\.\.(.+)$/.exec(rest[0] ?? '');
    if (range && finite(range[1]) !== null && finite(range[2]) !== null && finite(range[1]) < finite(range[2])) {
      [min, max] = [finite(range[1]), finite(range[2])];
      rest.shift();
      fallback = Math.min(max, Math.max(min, fallback));
    }
    param = { kind, default: fallback, ...(min !== undefined ? { min, max } : {}) };
  } else if (kind === 'color') {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(first)?.[1];
    if (!hex) return null;
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    param = { kind, default: `#${full.toLowerCase()}` };
  } else if (kind === 'switch') {
    const on = { on: true, true: true, off: false, false: false }[first.toLowerCase()];
    if (on === undefined) return null;
    param = { kind, default: on };
  } else if (kind === 'select') {
    const options = first.split('|').filter(Boolean);
    if (!options.length || options.length > MAX_OPTIONS) return null;
    param = { kind, default: options[0], options };
  } else {
    return null;
  }
  return { name, label: rest.join(' ') || name, ...param };
}

/** Each setting's WGSL type, and where it starts in the settings' bytes, for those that fit. */
export function paramLayout(params) {
  const out = [];
  let end = 0;
  for (const param of params) {
    const type = param.kind === 'color' ? 'vec3f' : param.kind === 'select' ? 'u32' : 'f32';
    const [align, size] = type === 'vec3f' ? [16, 12] : [4, 4];
    const at = Math.ceil(end / align) * align;
    if (at + size > PARAM_BYTES) break;
    out.push({ ...param, type, offset: at });
    end = at + size;
  }
  return out;
}

/**
 * The theme's settings, `@param` tags as Sunbird reads them (crates/themes/src/params.rs). Its CSS
 * reads each one as `var(--param-<name>)`, a shader as `sunbird.param.<name>`.
 */
export function themeParams(css, errors) {
  const params = [];
  for (const value of headerTags(css, 'param')) {
    const param = parseParam(value);
    if (!param) errors.push(`@param ${value}: not a setting Sunbird reads (see its kinds: number, color, switch, select)`);
    else if (params.some((known) => known.name === param.name)) errors.push(`@param ${param.name} is given twice`);
    else params.push(param);
  }
  if (params.length > MAX_PARAMS) errors.push(`the theme has ${params.length} @param, over Sunbird's ${MAX_PARAMS}`);
  return params;
}

/** What `var(--param-<name>)` reads for each setting: `values` where given, else the default. */
export function paramVars(params, values = {}) {
  const out = {};
  for (const param of params) {
    const value = values[param.name] ?? param.default;
    out[`param-${param.name}`] = param.kind === 'switch' ? (value ? '1' : '0') : String(value);
  }
  return out;
}

/** Every `@key value` line of the header comment, for tags a theme can give more than once. */
export function headerTags(css, key) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const out = [];
  for (const line of comment.split(/\r?\n/)) {
    const match = /@(\w+)\s+(.*)$/.exec(line);
    if (match && match[1] === key) out.push(match[2].trim());
  }
  return out;
}

/** A name for a picture: one `sunbird_image_<name>` can use without clashing with the others. */
function imageName(name) {
  return identifier(name) && !['size', 'texel', 'texture'].includes(name) && !name.endsWith('_size');
}

/** How many characters of space and `/* *\/` comments `text` starts with. */
function cssSpace(text) {
  let at = 0;
  for (;;) {
    while (at < text.length && /\s/.test(text[at])) at++;
    if (!text.startsWith('/*', at)) return at;
    const end = text.indexOf('*/', at + 2);
    if (end < 0) return text.length;
    at = end + 2;
  }
}

/** `@shader <name> {` at `at`: the name and where `{` is, or null. */
function shaderHeader(css, at) {
  if (css.slice(at, at + 7).toLowerCase() !== '@shader') return null;
  const after = css.slice(at + 7);
  const start = cssSpace(after);
  if (!start) return null;
  const name = /^[A-Za-z0-9_-]+/.exec(after.slice(start))?.[0];
  if (!name) return null;
  const brace = start + name.length + cssSpace(after.slice(start + name.length));
  return after[brace] === '{' ? { name, open: at + 7 + brace } : null;
}

/** Where the `}` closing a WGSL block opened before `from` is, past `//` and nested `/* *\/` comments, or -1. */
function wgslBlockEnd(css, from) {
  let depth = 1;
  for (let at = from; at < css.length; at++) {
    if (css.startsWith('//', at)) {
      while (at < css.length && !/[\n\r\v\f\u0085\u2028\u2029]/.test(css[at])) at++;
    } else if (css.startsWith('/*', at)) {
      let nested = 1;
      at += 2;
      while (at < css.length && nested) {
        if (css.startsWith('/*', at)) {
          nested++;
          at += 2;
        } else if (css.startsWith('*/', at)) {
          nested--;
          at += 2;
        } else {
          at++;
        }
      }
      at--;
    } else if (css[at] === '{') {
      depth++;
    } else if (css[at] === '}' && --depth === 0) {
      return at;
    }
  }
  return -1;
}

/**
 * Splits the top-level `@shader` blocks off `css`: `rest` is the stylesheet without them, and
 * each block gives its name, its code and the line of the file its code starts on.
 */
export function extractShaders(css) {
  const shaders = [];
  let rest = '';
  let copied = 0;
  let depth = 0;
  // Whether a rule can start here, the only place `@shader` is one.
  let starts = true;
  let at = css.startsWith('﻿') ? 1 : 0;
  while (at < css.length) {
    const c = css[at];
    if (css.startsWith('/*', at)) {
      const end = css.indexOf('*/', at + 2);
      at = end < 0 ? css.length : end + 2;
    } else if (c === '"' || c === "'") {
      starts = false;
      at++;
      while (at < css.length && css[at] !== c) at += css[at] === '\\' ? 2 : 1;
      at++;
    } else if (c === '\\') {
      starts = false;
      at += 2;
    } else if (c === '{' || c === '}' || c === ';') {
      if (c === '{') depth++;
      if (c === '}') depth = Math.max(0, depth - 1);
      starts = true;
      at++;
    } else if (c === '@' && depth === 0 && starts) {
      const header = shaderHeader(css, at);
      if (!header) {
        starts = false;
        at++;
        continue;
      }
      const close = wgslBlockEnd(css, header.open + 1);
      const end = close < 0 ? css.length : close;
      shaders.push({
        name: header.name,
        code: css.slice(header.open + 1, end),
        line: css.slice(0, header.open).split('\n').length,
        closed: close >= 0,
      });
      rest += css.slice(copied, at);
      at = Math.min(end + 1, css.length);
      copied = at;
    } else {
      starts &&= /\s/.test(c);
      at++;
    }
  }
  return { rest: rest + css.slice(copied), shaders };
}

/** WGSL without its comments, for looking at the names it uses. */
function uncommented(code) {
  let out = '';
  for (let at = 0; at < code.length; at++) {
    if (code.startsWith('//', at)) {
      while (at < code.length && !/[\n\r\v\f\u0085\u2028\u2029]/.test(code[at])) at++;
      out += '\n';
    } else if (code.startsWith('/*', at)) {
      let nested = 1;
      at += 2;
      while (at < code.length && nested) {
        if (code.startsWith('/*', at)) {
          nested++;
          at += 2;
        } else if (code.startsWith('*/', at)) {
          nested--;
          at += 2;
        } else {
          at++;
        }
      }
      at--;
      out += ' ';
    } else {
      out += code[at];
    }
  }
  return out;
}

/**
 * Checks the theme's shaders and its `@backdrop` and `@resolution`, as Sunbird reads them, and
 * returns what the catalog says of its background shader, or null without one. The code itself
 * is compiled where it runs: Sunbird reports its errors, and so does the site's preview.
 */
function checkShaders(shaders, fields, errors, warnings, css, params, cssReads) {
  for (const shader of shaders) {
    if (!shader.closed) errors.push(`@shader ${shader.name}: the block is not closed`);
    if (shader.name.toLowerCase() !== 'background') errors.push(`@shader ${shader.name}: Sunbird only draws "@shader background"`);
  }
  const backgrounds = shaders.filter((shader) => shader.name.toLowerCase() === 'background');
  if (backgrounds.length > 1) errors.push('the theme has more than one @shader background: Sunbird draws the last one only, keep one');
  const background = backgrounds.at(-1);

  const backdrop = fields.backdrop?.toLowerCase();
  if (backdrop && !['blur', 'clear'].includes(backdrop)) errors.push(`@backdrop must be blur or clear (got "${fields.backdrop}")`);
  let resolution;
  if (fields.resolution) {
    resolution = Number(fields.resolution.replace(/\s*%$/, ''));
    if (!Number.isInteger(resolution) || resolution < 25 || resolution > 100) {
      errors.push(`@resolution must be a percent from 25 to 100, like 50% (got "${fields.resolution}")`);
    }
  }
  // Pictures: `@image <file>`, read with `sunbird_image(uv)`, and `@image <name> <file>`, read with
  // `sunbird_image_<name>(uv)`. Each file sits next to the theme, and the store puts it in the file.
  const images = [];
  for (const value of headerTags(css, 'image')) {
    const words = value.split(/\s+/);
    const [name, file] = words.length === 1 ? ['', words[0]] : words;
    if (words.length > 2) {
      errors.push(`@image ${value}: give a file, or a name then a file`);
    } else if (name && !imageName(name)) {
      errors.push(`@image ${name}: a picture's name is a WGSL name (letters, digits, _), not "size", "texel" or "texture" and not ending in _size`);
    } else if (!IMAGE_FILE.test(file)) {
      errors.push(`@image ${value}: the picture is a .png or .jpg file next to the theme, named in lowercase`);
    } else if (images.some((image) => image.name === name)) {
      errors.push(name ? `@image ${name} is given twice` : 'the theme has two unnamed @image: name all but one');
    } else {
      images.push({ name, file });
    }
  }
  if (images.length > MAX_IMAGES) errors.push(`the theme names ${images.length} pictures, over Shader Background's ${MAX_IMAGES}`);

  if (!background) {
    for (const key of ['backdrop', 'resolution']) if (fields[key]) warnings.push(`@${key} only applies to a theme with a @shader background`);
    if (images.length) warnings.push('@image only applies to a theme with a @shader background');
    return null;
  }
  if (paramLayout(params).length < params.length) errors.push(`the settings take more than ${PARAM_BYTES} bytes the shader reads: use fewer colors`);

  const bytes = new TextEncoder().encode(background.code).length;
  if (bytes > MAX_SHADER_BYTES) errors.push(`the shader is ${bytes} bytes, over Sunbird's limit of ${MAX_SHADER_BYTES}`);
  const code = uncommented(background.code);
  const entries = [...code.matchAll(/@fragment\s+fn\s+([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]);
  const state = entries.includes('state');
  const mains = entries.filter((entry) => entry !== 'state');
  if (!mains.length) errors.push('the shader has no @fragment function: it needs one returning @location(0) vec4f');
  if (mains.length > 1) errors.push('the shader has more than one @fragment function: keep one, plus `state` for a buffer');
  if (/\bsunbird_(?:buffer|texel)\b/.test(code) && !state) {
    errors.push('sunbird_buffer reads what `state` draws: add a @fragment fn state returning @location(0) vec4f');
  }
  // The pictures it reads are the ones the header names.
  for (const match of code.matchAll(/\bsunbird_(image|cover)(?:_([A-Za-z0-9_]+))?\s*\(/g)) {
    let name = match[2] ?? '';
    if (match[1] === 'image' && ['size', 'texel'].includes(name)) name = '';
    else if (match[1] === 'image' && name.endsWith('_size')) name = name.slice(0, -'_size'.length);
    const named = images.some((image) => image.name === name) || (!name && images.length);
    if (!named) errors.push(name ? `the shader reads the picture "${name}": add "@image ${name} <file>"` : 'the shader reads a picture: add "@image <file>" to the header');
  }
  // And the settings it reads are the ones it declares, each by its name.
  for (const match of code.matchAll(/\bsunbird\s*\.\s*param\b(\s*\.\s*([A-Za-z_][A-Za-z0-9_]*))?/g)) {
    if (!match[2]) errors.push('read each setting as sunbird.param.<name>, not sunbird.param as a whole');
    else if (!params.some((param) => param.name === match[2])) errors.push(`the shader reads sunbird.param.${match[2]}: add "@param ${match[2]} ..." to the header`);
  }
  for (const param of params) {
    if (!new RegExp(`\\bparam\\s*\\.\\s*${param.name}\\b`).test(code) && !cssReads.has(param.name)) {
      warnings.push(`@param ${param.name} is never read: not by the shader (sunbird.param.${param.name}) nor by the CSS (var(--param-${param.name}))`);
    }
  }

  const reads = new Set();
  for (const match of code.matchAll(/\.\s*([a-z_]+)\b/g)) if (SIGNALS.includes(match[1])) reads.add(match[1]);
  return {
    code: background.code,
    line: background.line,
    entry: mains[0] ?? null,
    state,
    ...(backdrop ? { backdrop } : {}),
    ...(resolution ? { resolution } : {}),
    reads: SIGNALS.filter((signal) => reads.has(signal)),
    ...(params.length ? { params } : {}),
    ...(images.length ? { images } : {}),
  };
}

/*
 * Tags sort the site's catalog. A theme gives its own in the header, `@tags games, nature`, from
 * TAGS. The store adds AUTO_TAGS itself, from what the shader does.
 */
export const TAGS = {
  games: 'Video games',
  anime: 'Anime',
  nature: 'Nature',
  space: 'Space',
  abstract: 'Abstract',
  retro: 'Retro',
  minimal: 'Minimal',
  pastel: 'Pastel',
  'see-through': 'See-through',
  editor: 'Code editor',
  fractal: 'Fractal',
  psychedelic: 'Psychedelic',
  horror: 'Horror',
  liminal: 'Liminal',
};
export const AUTO_TAGS = {
  animated: 'Animated',
  interactive: 'Interactive',
  audio: 'Audio visualizer',
};
export const MAX_TAGS = 4;
/** What happens in Discord: a shader that reads one of these reacts to it. */
const EVENTS = ['message', 'mention', 'dm', 'sent', 'typing', 'typed', 'began_typing', 'voice_changed', 'in_voice', 'messages'];

/** The tags of one `@tags` line, split on commas and spaces. */
export function parseTags(value) {
  return value.toLowerCase().split(/[\s,]+/).filter(Boolean);
}

/** The tags the store adds from what the theme's shader (see checkShaders) does. */
export function autoTags(shader) {
  if (!shader) return [];
  return [
    'animated',
    ...(shader.reads.some((signal) => EVENTS.includes(signal)) ? ['interactive'] : []),
    ...(shader.reads.includes('audio') ? ['audio'] : []),
  ];
}

/**
 * The theme without the `@tags` lines of its header, which only the store reads: the file people
 * download stays the same when its tags change, so they need no new version.
 */
export function withoutTags(css) {
  const header = /\/\*[\s\S]*?\*\//.exec(css);
  if (!header) return css;
  const kept = header[0].replace(/^[ \t]*\*?[ \t]*@tags\b.*(?:\r?\n|$)/gm, '');
  return css.slice(0, header.index) + kept + css.slice(header.index + header[0].length);
}

/** The theme's own tags, from its `@tags` line. */
function checkTags(css, errors) {
  const lines = headerTags(css, 'tags');
  if (lines.length > 1) errors.push('give @tags once, with the tags separated by commas');
  const tags = [];
  for (const tag of parseTags(lines.join(','))) {
    if (Object.hasOwn(AUTO_TAGS, tag)) errors.push(`@tags: the store adds "${tag}" itself, from the shader, so leave it out`);
    else if (!Object.hasOwn(TAGS, tag)) errors.push(`@tags: "${tag}" is not one of the store's tags (${Object.keys(TAGS).join(', ')})`);
    else if (tags.includes(tag)) errors.push(`@tags: "${tag}" is given twice`);
    else tags.push(tag);
  }
  if (tags.length > MAX_TAGS) errors.push(`@tags: keep up to ${MAX_TAGS} tags, the ones that fit best (got ${tags.length})`);
  return tags;
}

/** The `@key value` lines of the first block comment. */
function parseHeader(css) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const fields = {};
  for (const line of comment.split(/\r?\n/)) {
    const match = /@(\w+)\s+(.*)$/.exec(line);
    if (match && !(match[1] in fields)) fields[match[1]] = match[2].trim();
  }
  return fields;
}

/*
 * Element rules (Sunbird 0.8.2, docs/element-rules.md): rules beside the tokens whose selectors
 * name Discord's elements by their IDs (`#sidebar-nav`) and component types, with a set of CSS
 * properties. Read here as `crates/themes/src/elements` reads them, so a rule Sunbird would leave
 * out is caught before the merge.
 */

/** How many rules, and declarations in them, Sunbird reads in each mode. */
export const MAX_RULES = 4096;
const MAX_DECLARATIONS = 65536;
const MAX_SELECTOR_BYTES = 1024;
const MAX_CONTENT_BYTES = 200;
/** What a selector ends in, past a container: what the element paints, or one added to it. */
const ENDINGS = ['text', 'icon', 'image', 'box', 'before', 'after'];
/** Selectors that are the token reader's, like `:root`: a property in them does nothing. */
const TOKEN_READER = new Set(['*', 'body', '#app-mount', 'html']);

/** `text` split on `separator` where it is outside quotes and parentheses. */
function splitTop(text, separator) {
  const out = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (separator === ' ' ? /\s/.test(c) : c === separator)) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((part) => part.trim()).filter((part) => part !== '');
}

/** What one part of a selector says, or why Sunbird would leave the selector out. */
function readPart(part, last) {
  if (part.startsWith('.')) return { error: `there are no classes: an ID is written #${part.slice(1).split(/[:[]/)[0]}` };
  if (part === 'img') return { error: 'the images an element paints are #x::image' };
  if (/^div#/.test(part)) return { error: `an ID stands alone: ${part.slice(3).split(/[:[]/)[0]}` };
  // The ending: `::text`, `::before`... always last.
  let rest = part;
  let ending = null;
  const endAt = rest.search(/::(?:text|icon|image|box|before|after)$/);
  if (endAt > 0) {
    ending = rest.slice(endAt + 2);
    rest = rest.slice(0, endAt);
  }
  const name = /^(#[A-Za-z0-9_*{}-]+|\*|div|svg|node|[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)/.exec(rest)?.[1];
  if (!name) return { error: `"${part}": a part starts with an #id, a type name, * or div` };
  rest = rest.slice(name.length);
  const kind = name.startsWith('#') ? 'id' : ['*', 'div', 'svg', 'node'].includes(name) ? name : 'type';
  if (kind === 'id' && name.length === 1) return { error: `"${part}" is not an ID` };
  let position = null;
  let hover = false;
  while (rest) {
    let match;
    if (rest.startsWith('::')) {
      return { error: `"${rest}" is not an ending here: the endings are ::text, ::icon, ::image, ::box, ::before and ::after, and they go last` };
    } else if ((match = /^\[([^\]]*)\]/.exec(rest))) {
      if (match[1].trim() !== 'id' || !['div', '*'].includes(kind)) return { error: `"${part}": the one attribute is [id], on div, a container that has an ID` };
    } else if ((match = /^:not\(([^()]*(?:\([^()]*\))?[^()]*)\)/.exec(rest))) {
      const inner = match[1].trim();
      if (/[,]/.test(inner)) return { error: `"${part}": :not(a, b) is written :not(a):not(b)` };
      if (/[\s>]/.test(inner)) return { error: `"${part}": :not() holds one part, without spaces or >` };
      if (inner.startsWith(':not')) return { error: `"${part}": :not() holds no :not()` };
      if (!/^(?:#[A-Za-z0-9_*{}-]+|div|\[id\]|[A-Za-z_][A-Za-z0-9_:]*|:first-child|:last-child|:nth-child\((?:\d+|odd|even)\)|:nth-last-child\(\d+\))$/.test(inner)) {
        return { error: `"${part}": :not() takes a name, div, [id] or a position` };
      }
    } else if ((match = /^:(first-child|last-child)(?![\w-])/.exec(rest)) || (match = /^:(nth-child|nth-last-child)\(([^)]*)\)/.exec(rest))) {
      if (position) return { error: `"${part}": one position to a part` };
      const arg = match[2]?.trim();
      if (match[1] === 'nth-child' && !/^(?:[1-9]\d*|odd|even)$/.test(arg)) return { error: `"${part}": a position is a number from 1, odd or even` };
      if (match[1] === 'nth-last-child' && !/^[1-9]\d*$/.test(arg)) return { error: `"${part}": a position from the end is a number from 1` };
      position = match[0];
    } else if ((match = /^:hover(?![\w-])/.exec(rest))) {
      hover = true;
    } else if ((match = /^:([\w-]+)/.exec(rest))) {
      return { error: `"${part}": :${match[1]} is not read, :hover is the one state` };
    } else {
      return { error: `"${part}" is not a selector part Sunbird reads` };
    }
    rest = rest.slice(match[0].length);
  }
  if (hover && (!last || ending || kind !== 'id')) return { error: `"${part}": :hover goes at the very end, on a container with an ID` };
  if ((kind === 'svg' || kind === 'node' || ending) && !last) return { error: `"${part}": svg, node and an ending like ::text go last` };
  if (ending && position) return { error: `"${part}": what is painted is found by names alone, without a position` };
  if (kind === 'type' && last && !ending) return { error: `"${part}": a type name is never what a rule styles, name a container under it` };
  return { kind, ending, hover };
}

/** What a selector styles, `{ target, hover }`, or `{ error }`. */
export function readSelector(selector) {
  if (new TextEncoder().encode(selector).length > MAX_SELECTOR_BYTES) return { error: `a selector is at most ${MAX_SELECTOR_BYTES} bytes` };
  if (TOKEN_READER.has(selector)) return { error: `"${selector}" holds variables, like :root: put them in :root and name an element (#id) to style it` };
  if (/[+~]/.test(selector.replace(/\([^)]*\)/g, ''))) return { error: `"${selector}": there are no sibling combinators, a path holds an element's ancestors` };
  const words = selector.replace(/>/g, ' > ').trim().split(/\s+/);
  if (words[0] === '>' || words.at(-1) === '>' || words.some((word, i) => word === '>' && words[i + 1] === '>')) {
    return { error: `"${selector}": > needs an element on both sides` };
  }
  const parts = words.filter((word) => word !== '>');
  let read;
  for (const [i, part] of parts.entries()) {
    read = readPart(part, i === parts.length - 1);
    if (read.error) return read;
  }
  const target = read.ending ?? (['svg', 'node'].includes(read.kind) ? read.kind : 'div');
  return { target, hover: read.hover };
}

const ALIGN = ['start', 'end', 'flex-start', 'flex-end', 'center', 'baseline', 'stretch'];
const FLEX = {
  'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
  'align-items': ALIGN,
  'align-self': ALIGN,
  'justify-content': ['start', 'end', 'flex-start', 'flex-end', 'center', 'stretch', 'space-between', 'space-evenly', 'space-around'],
};

/** A length's kind: px, dpx, fraction or auto, or null. */
function lengthKind(text) {
  const number = (value) => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value);
  if (text === 'auto') return 'auto';
  if (text.endsWith('%') && number(text.slice(0, -1))) return 'fraction';
  if (text.endsWith('dpx') && number(text.slice(0, -3))) return 'dpx';
  if (text.endsWith('px') && number(text.slice(0, -2))) return 'px';
  if (text === '0') return 'px';
  return null;
}

/** The sides a name sets: `[edges, count]` for padding, margin, inset, border widths and corners. */
function edgeOf(name) {
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const LOGICAL_ONE = ['block-start', 'inline-end', 'block-end', 'inline-start'];
  const two = (word) => (word === 'inline' || word === 'block' ? 2 : LOGICAL_ONE.includes(word) ? 1 : null);
  const side = (word) => two(word) ?? (SIDES.includes(word) ? 1 : null);
  if (SIDES.includes(name)) return ['inset', 1];
  for (const edges of ['padding', 'margin', 'inset']) {
    if (name === edges) return [edges, 4];
    if (name.startsWith(`${edges}-`)) {
      const rest = name.slice(edges.length + 1);
      const count = edges === 'inset' ? two(rest) : side(rest);
      return count ? [edges, count] : null;
    }
  }
  if (name === 'border-width') return ['border-width', 4];
  if (name === 'border-radius') return ['radius', 4];
  const width = /^border-(.+)-width$/.exec(name);
  if (width && side(width[1])) return ['border-width', side(width[1])];
  const corner = /^border-(top-left|top-right|bottom-right|bottom-left)-radius$/.exec(name);
  if (corner) return ['radius', 1];
  return null;
}

/**
 * What one declaration sets, as a list of kinds such as `background` or `edge:padding`, or a
 * string saying why Sunbird leaves it out. `var()` is resolved already, `color` reads a color.
 */
export function readDeclaration(name, text, color) {
  if (/!\s*important\s*$/i.test(text)) return 'there is no !important: a later rule wins';
  const parts = splitTop(text, ' ');
  const one = () => (parts.length === 1 ? parts[0] : null);
  const edge = edgeOf(name);
  if (edge) {
    const [edges, count] = edge;
    const fits = count === 4 ? parts.length >= 1 && parts.length <= 4 : count === 2 ? parts.length <= 2 : parts.length === 1;
    if (!parts.length || !fits) return `${name}: one to four lengths for four sides, one or two for two, one for one`;
    for (const part of parts) {
      const kind = lengthKind(part);
      if (!kind) return `${name}: "${part}" is not a length (12px, 1dpx, 50% or auto)`;
      if (kind === 'fraction' && ['border-width', 'radius'].includes(edges)) return `${name} cannot be ${part}: write px`;
      if (kind === 'auto' && !['margin', 'inset'].includes(edges)) return `${name} cannot be auto`;
    }
    return [`edge:${edges}`];
  }
  if (name in FLEX) return FLEX[name].includes(one()) ? ['flex'] : `${name} is one of ${FLEX[name].join(', ')}`;
  const isColor = (value) => value !== null && color(value);
  const number = (unit, least, most) => {
    const value = one();
    if (value === null || !value.endsWith(unit)) return false;
    const n = Number(value.slice(0, value.length - unit.length));
    return value.length > unit.length && Number.isFinite(n) && n >= least && n <= most;
  };
  switch (name) {
    case 'background':
    case 'background-color':
      return isColor(one()) ? ['background'] : `${name}: "${text}" is not a color Sunbird reads (pictures and gradients are not)`;
    case 'background-tint':
      return isColor(one()) ? ['background-tint'] : `${name}: "${text}" is not a color`;
    case 'color':
      return isColor(one()) ? ['color'] : `color: "${text}" is not a color`;
    case 'border-color':
      return isColor(one()) ? ['border-color'] : `border-color: "${text}" is not a color`;
    case 'border': {
      const said = parts.filter((part) => part !== 'solid');
      if (said.length !== 2) return 'border is <width> solid <color>, and solid is the one style';
      const kind = lengthKind(said[0]);
      if (kind !== 'px' && kind !== 'dpx') return 'border: the width is a length in px';
      return isColor(said[1]) ? ['edge:border-width', 'border-color'] : `border: "${said[1]}" is not a color`;
    }
    case 'opacity':
      return number('', 0, 1) ? ['opacity'] : 'opacity is a number from 0 to 1';
    case 'gap':
      if (one() === 'auto') return 'gap cannot be auto';
      return one() && lengthKind(one()) ? ['gap'] : 'gap is one length';
    case 'width':
    case 'height':
    case 'min-width':
    case 'min-height':
    case 'max-width':
    case 'max-height':
      return one() && lengthKind(one()) ? [name.startsWith('m') ? 'size:limit' : 'size'] : `${name} is one length: 12px, 1dpx, 50% or auto`;
    case 'position':
      return ['absolute', 'relative'].includes(one()) ? ['position'] : 'position is absolute or relative';
    case 'display':
      return one() === 'none' ? ['hidden'] : 'display is none: an element is flex or block as Discord made it';
    case 'overflow':
      return ['visible', 'clip', 'hidden'].includes(one()) ? ['overflow'] : 'overflow is visible, clip or hidden';
    case 'font-size':
    case 'line-height':
      return number('px', 1, 1000) ? ['font'] : `${name} is 1px to 1000px`;
    case 'font-weight':
      return number('', 1, 1000) ? ['font'] : 'font-weight is a number from 1 to 1000';
    case 'font-family':
      return /^(["'])[^"']+\1/.test(text.trim()) ? ['font'] : 'font-family names a family in quotes, such as "DM Mono"';
    case 'content': {
      const quoted = /^(["'])(.*)\1$/s.exec(text.trim());
      if (!quoted || quoted[2].includes(quoted[1]) || /[\\\n]/.test(quoted[2]) || new TextEncoder().encode(quoted[2]).length > MAX_CONTENT_BYTES) {
        return `content is one quoted line of up to ${MAX_CONTENT_BYTES} bytes, without escapes`;
      }
      return ['content'];
    }
    default:
      return `unknown property "${name}"`;
  }
}

/** Whether a kind from `readDeclaration` does anything on `target`, in a `:hover` block or not. */
function accepts(target, hover, kind) {
  const rectangle = ['background', 'border-color', 'edge:border-width', 'edge:radius'].includes(kind);
  if (target === 'div') return kind !== 'font' && kind !== 'content';
  if (hover) return false;
  switch (target) {
    case 'svg':
      return ['color', 'size', 'opacity', 'hidden'].includes(kind);
    case 'node':
      return ['edge:padding', 'edge:margin', 'edge:inset', 'size', 'size:limit', 'gap', 'position', 'hidden'].includes(kind);
    case 'text':
    case 'icon':
      return kind === 'color';
    case 'image':
      return kind === 'edge:radius';
    case 'box':
      return rectangle || kind === 'background-tint';
    default: // before, after
      return rectangle || ['font', 'edge:inset', 'edge:padding', 'size', 'content', 'color', 'opacity', 'position'].includes(kind);
  }
}

const WHAT = {
  div: 'a container', svg: 'an svg', node: 'a node', text: '::text', icon: '::icon', image: '::image',
  box: '::box', before: '::before', after: '::after',
};

/**
 * Checks the element rules of one mode: `rules` as `[{ selector, body, line }]`, `vars` its
 * variables. Returns how many rules Sunbird keeps. `resolve` puts in `var()`.
 */
export function checkRules(rules, vars, resolve, color, errors, warnings, label = '') {
  let count = 0;
  let declarations = 0;
  const withContent = new Set();
  const added = [];
  for (const { selector: list, body } of rules) {
    const selectors = splitTop(list, ',');
    const reads = selectors.map((selector) => [selector, readSelector(selector)]);
    for (const [selector, read] of reads) if (read.error) errors.push(`${label}${read.error}`);
    const kept = reads.filter(([, read]) => !read.error);
    count += kept.length;
    for (const item of splitTop(body, ';')) {
      const at = item.indexOf(':');
      if (at < 0) {
        errors.push(`${label}${list}: "${item}" is not a declaration`);
        continue;
      }
      const name = item.slice(0, at).trim().toLowerCase();
      const raw = item.slice(at + 1).trim();
      declarations++;
      if (name.startsWith('--')) {
        errors.push(`${label}${list}: variables go in :root, .theme-dark or .theme-light, not in an element rule`);
        continue;
      }
      const value = resolve(raw, vars);
      if (value === null) {
        errors.push(`${label}${list} { ${name}: ${raw} } refers to a variable the theme does not set`);
        continue;
      }
      const kinds = readDeclaration(name, value, color);
      if (typeof kinds === 'string') {
        errors.push(`${label}${list}: ${kinds}`);
        continue;
      }
      for (const [selector, read] of kept) {
        for (const kind of kinds) {
          if (!accepts(read.target, read.hover, kind)) {
            errors.push(`${label}${selector}: ${name} does nothing on ${read.hover ? 'a :hover of anything but a container' : WHAT[read.target]}`);
            break;
          }
        }
        if (name === 'content') withContent.add(selector);
      }
    }
    for (const [selector, read] of kept) if (read.target === 'before' || read.target === 'after') added.push(selector);
  }
  for (const selector of new Set(added)) {
    if (!withContent.has(selector)) warnings.push(`${label}${selector} is added only with a content, even content: ""`);
  }
  if (count > MAX_RULES) errors.push(`${label}the theme has ${count} element rules, over Sunbird's ${MAX_RULES}`);
  if (declarations > MAX_DECLARATIONS) errors.push(`${label}the element rules hold ${declarations} declarations, over Sunbird's ${MAX_DECLARATIONS}`);
  return count;
}

/**
 * The element rules of one mode as Sunbird keeps them, in the file's order and with `var()` put in:
 * `[{ selectors, declarations: [[name, value]] }]`, which the site's preview draws. What Sunbird
 * would leave out is left out here too.
 */
export function keptRules(rules, vars, resolve, color) {
  const out = [];
  for (const { selector: list, body } of [...rules].sort((a, b) => a.place - b.place)) {
    const selectors = splitTop(list, ',').filter((selector) => !readSelector(selector).error);
    if (!selectors.length) continue;
    const declarations = [];
    for (const item of splitTop(body, ';')) {
      const at = item.indexOf(':');
      const name = item.slice(0, at).trim().toLowerCase();
      if (at < 0 || name.startsWith('--')) continue;
      const value = resolve(item.slice(at + 1).trim(), vars);
      if (value !== null && typeof readDeclaration(name, value, color) !== 'string') declarations.push([name, value]);
    }
    if (declarations.length) out.push({ selectors, declarations });
  }
  return out;
}

/** One `@font-face`: the families it brings. A store theme is one file, so only `local()` works. */
export function checkFontFace(body, errors, warnings) {
  const descriptors = {};
  for (const item of splitTop(body, ';')) {
    const at = item.indexOf(':');
    if (at > 0) descriptors[item.slice(0, at).trim().toLowerCase()] = item.slice(at + 1).trim();
  }
  const family = /^(["'])([^"']+)\1$/.exec(descriptors['font-family'] ?? '')?.[2];
  if (!family) {
    errors.push('@font-face needs font-family: a family in quotes, such as "gg sans"');
    return null;
  }
  const src = descriptors.src ?? '';
  const local = /^local\(\s*(["'])([^"']+)\1\s*\)$/i.exec(src)?.[2];
  if (/^url\(/i.test(src)) {
    errors.push(`@font-face "${family}": the store gives out the theme as one file, so it cannot bring font files. Use src: local("Family") with a font people may have`);
    return null;
  }
  if (!local) {
    errors.push(`@font-face "${family}": src is local("Family")`);
    return null;
  }
  for (const key of Object.keys(descriptors)) {
    if (!['font-family', 'src'].includes(key)) warnings.push(`@font-face "${family}": ${key} is left out, the font's own weights and styles are used`);
  }
  warnings.push(`@font-face "${family}" uses "${local}", so it changes Discord's font only for people who have it installed`);
  return { family, local };
}

/**
 * The items of a block's body: declarations `{ name, value }` and nested blocks
 * `{ selector, body }`, in order, as `{ items, error }`.
 */
export function blockItems(text) {
  const items = [];
  let i = 0;
  let start = 0;
  let quote = null;
  let parens = 0;
  while (i < text.length) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '(') {
      parens++;
    } else if (c === ')') {
      parens = Math.max(0, parens - 1);
    } else if (parens === 0 && c === ';') {
      const decl = text.slice(start, i).trim();
      if (decl) items.push({ declaration: decl });
      start = i + 1;
    } else if (parens === 0 && c === '{') {
      const selector = text.slice(start, i).trim();
      let depth = 1;
      let j = i + 1;
      let inner = null;
      for (; j < text.length; j++) {
        if (inner) {
          if (text[j] === inner) inner = null;
        } else if (text[j] === '"' || text[j] === "'") {
          inner = text[j];
        } else if (text[j] === '{') {
          depth++;
        } else if (text[j] === '}' && --depth === 0) {
          break;
        }
      }
      if (depth) return { items, error: 'a block is not closed' };
      items.push({ selector, body: text.slice(i + 1, j) });
      i = j;
      start = j + 1;
    } else if (parens === 0 && c === '}') {
      return { items, error: 'a } closes nothing' };
    }
    i++;
  }
  const tail = text.slice(start).trim();
  if (tail) items.push({ declaration: tail });
  return { items, error: null };
}

/*
 * The stylesheet: `selector { --name: value; }` blocks, and `@media (prefers-color-scheme)` around them,
 * element rules beside them or nested in a mode's block, and `@font-face`.
 */

const SCOPES = { ':root': 'root', '.theme-dark': 'dark', '.theme-light': 'light' };

/** The `{ ... }` blocks of `text` as `[selector, body]`, or an error for anything else. */
function blocks(text, errors) {
  const out = [];
  let rest = text.trim();
  while (rest) {
    const open = rest.indexOf('{');
    if (open < 0) {
      errors.push(`unexpected "${rest.slice(0, 40)}" outside a block`);
      break;
    }
    let depth = 0;
    let end = open;
    for (; end < rest.length; end++) {
      if (rest[end] === '{') depth++;
      else if (rest[end] === '}' && --depth === 0) break;
    }
    if (depth) {
      errors.push('a block is not closed');
      break;
    }
    out.push([rest.slice(0, open).trim(), rest.slice(open + 1, end)]);
    rest = rest.slice(end + 1).trim();
  }
  return out;
}

/**
 * The custom properties of each scope, `scopes: { root, dark, light }` each `{ name: value }`, the
 * element rules of each (`rules`, `[{ selector, body }]`, root's for both modes) and the fonts.
 * `order` gets the scope of each variable block, in the file's order.
 */
function parseScopes(body, errors, warnings, order) {
  const scopes = { root: {}, dark: {}, light: {} };
  const rules = { root: [], dark: [], light: [] };
  const fonts = [];
  // Each rule's place in the file: Sunbird applies them in that order, whatever their block.
  let place = 0;
  const read = (selector, inner, forced) => {
    const scope = SCOPES[selector];
    // Under `@media (prefers-color-scheme: light)`, `:root` is the light mode's.
    const into = forced && scope === 'root' ? forced : scope;
    if (forced && into !== forced) {
      errors.push(`${selector} inside a ${forced} @media block never applies`);
      return;
    }
    const { items, error } = blockItems(inner);
    // Only variables count for older Sunbird's order, which reads no element rules.
    if (items.some((item) => item.declaration !== undefined)) order.push(into);
    if (error) errors.push(`${selector}: ${error}`);
    for (const item of items) {
      if (item.selector !== undefined) {
        if (item.selector.startsWith('@') || SCOPES[item.selector]) errors.push(`"${item.selector}" inside ${selector} is not read`);
        else rules[into].push({ selector: item.selector, body: item.body, place: place++ });
        continue;
      }
      const match = /^\s*--([^:\s]+)\s*:\s*(.+?)\s*$/s.exec(item.declaration);
      if (!match) {
        errors.push(`not a custom property: "${item.declaration}" (${selector} holds variables: style an element in a rule of its own, like #sidebar-nav { ... })`);
        continue;
      }
      const [, key, value] = match;
      if (!VARIABLE.test(key)) errors.push(`--${key}: names are lowercase letters, digits and dashes`);
      else if (key in scopes[into]) errors.push(`--${key} is set twice in ${selector}`);
      else scopes[into][key] = value.replace(/\s+/g, ' ');
    }
  };
  const top = blockItems(body);
  if (top.error) errors.push(top.error);
  for (const item of top.items) {
    if (item.selector === undefined) {
      errors.push(`unexpected "${item.declaration.slice(0, 40)}" outside a block`);
      continue;
    }
    const { selector, body: inner } = item;
    const media = /^@media\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)$/i.exec(selector);
    if (media) {
      const mode = media[1].toLowerCase();
      const nested = blockItems(inner);
      if (nested.error) errors.push(`${selector}: ${nested.error}`);
      for (const n of nested.items) {
        if (n.selector === undefined) errors.push(`unexpected "${n.declaration.slice(0, 40)}" in ${selector}`);
        else if (SCOPES[n.selector]) read(n.selector, n.body, mode);
        else if (n.selector.startsWith('@')) errors.push(`"${n.selector}" inside ${selector} is not read`);
        else rules[mode].push({ selector: n.selector, body: n.body, place: place++ });
      }
    } else if (/^@font-face$/i.test(selector)) {
      const face = checkFontFace(inner, errors, warnings);
      if (face) fonts.push(face);
    } else if (selector.startsWith('@')) {
      errors.push(`"${selector}" is not read: only @media (prefers-color-scheme: dark|light), @font-face and @shader background`);
    } else if (SCOPES[selector]) {
      read(selector, inner, null);
    } else {
      rules.root.push({ selector, body: inner, place: place++ });
    }
  }
  return { scopes, rules, fonts };
}

/** `value` with every `var(--name, fallback)` replaced from `vars`, or null when one is missing. */
function resolve(value, vars, seen = []) {
  let out = '';
  let rest = value;
  for (;;) {
    const at = rest.search(/var\(/i);
    if (at < 0) return out + rest;
    out += rest.slice(0, at);
    let depth = 0;
    let end = at + 3;
    for (; end < rest.length; end++) {
      if (rest[end] === '(') depth++;
      else if (rest[end] === ')' && --depth === 0) break;
    }
    if (depth) return null;
    const inner = rest.slice(at + 4, end);
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim().replace(/^--/, '');
    const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
    let replaced = null;
    if (name in vars && !seen.includes(name) && seen.length < 16) replaced = resolve(vars[name], vars, [...seen, name]);
    if (replaced === null && fallback !== null) replaced = resolve(fallback, vars, seen);
    if (replaced === null) return null;
    out += replaced;
    rest = rest.slice(end + 1);
  }
}

/** The names `var()` refers to anywhere in the theme: palette variables rather than Discord colors. */
function referenced(scopes, rules = {}) {
  const names = new Set();
  const texts = [...Object.values(scopes).flatMap((vars) => Object.values(vars)),
    ...Object.values(rules).flat().map((rule) => rule.body)];
  for (const value of texts) {
    for (const match of value.matchAll(/var\(\s*--([a-z0-9-]+)/gi)) names.add(match[1].toLowerCase());
  }
  return names;
}

/** What Discord shows in `mode`: the broad colors (derived like Sunbird when left out), the other tokens, the rounding. */
function look(scopes, mode, errors, label, rules, settings = {}) {
  const own = { ...scopes.root, ...scopes[mode] };
  const vars = { ...settings, ...own };
  const resolved = {};
  for (const [key, value] of Object.entries(own)) {
    const out = resolve(value, vars);
    if (out === null) errors.push(`${label}--${key}: "${value}" refers to a variable the theme does not set`);
    else resolved[key] = out;
  }
  const helpers = referenced(scopes, rules);
  const rgba = {};
  for (const [key, value] of Object.entries(resolved)) {
    if (key in CONTROLS || key === 'override-nitro') continue;
    const color = parseColor(value);
    if (color) rgba[key] = color;
    // A palette variable can hold a part of a color, which only the colors using it need to make sense.
    else if (!helpers.has(key)) errors.push(`${label}--${key}: "${value}" is not a color Sunbird reads (hex, rgb() or hsl())`);
  }

  const base = {};
  for (const [key, names] of Object.entries(BASE)) {
    const name = names.find((n) => rgba[n]);
    if (name) base[key] = rgba[name];
  }
  // As Sunbird does: the levels left out follow the chat's, one step darker each (lighter in light mode).
  const chat = base['bg-primary'] ?? base['bg-secondary'] ?? base['bg-tertiary'] ?? base['bg-elevated'];
  if (chat) {
    const step = mode === 'light' ? -1 : 1;
    base['bg-primary'] ??= chat;
    base['bg-secondary'] ??= shiftLightness(base['bg-primary'], -0.03);
    base['bg-tertiary'] ??= shiftLightness(base['bg-secondary'], -0.03);
    base['bg-elevated'] ??= shiftLightness(base['bg-primary'], 0.05 * step);
  }

  const aliases = new Set(Object.values(BASE).flat());
  const tokens = Object.fromEntries(Object.entries(rgba).filter(([key]) => !aliases.has(key) && !helpers.has(key)));
  let radiusScale;
  if ('radius-scale' in resolved) {
    const scale = Number(resolved['radius-scale']);
    const [min, max] = CONTROLS['radius-scale'];
    if (resolved['radius-scale'].trim() === '' || !(scale >= min && scale <= max)) {
      errors.push(`${label}--radius-scale must be a number from ${min} to ${max} (got "${resolved['radius-scale']}")`);
    } else {
      radiusScale = scale;
    }
  }

  for (const [text, bg, min] of CONTRAST) {
    if (!base[text] || !base[bg]) continue;
    const ratio = contrast(base[text], base[bg]);
    if (ratio < min) errors.push(`${label}--${text} on --${bg} is ${ratio.toFixed(2)}:1, under ${min}:1, so text is hard to read`);
  }
  const hex = (map) => Object.fromEntries(Object.entries(map).map(([key, value]) => [key, toHex(value)]));
  return { colors: hex(base), tokens: hex(tokens), radiusScale, light: chat ? luminance(base['bg-primary']) > 0.4 : null };
}

/**
 * Checks the theme `css` that lives in `themes/<name>/<name>.theme.css`. `errors` block the merge,
 * `warnings` are for the reviewer.
 */
export function checkTheme(name, css, { settings: picked = {} } = {}) {
  const file = `${name}.theme.css`;
  const errors = [];
  const warnings = [];
  const fields = parseHeader(css);

  if (!NAME.test(name)) errors.push(`folder name must be lowercase words joined by dashes (got "${name}")`);
  for (const key of REQUIRED) if (!fields[key]) errors.push(`missing "@${key}" in the header comment`);
  if (fields.version && !SEMVER.test(fields.version)) errors.push(`@version must look like 1.2.3 (got "${fields.version}")`);
  // A theme made from someone else's palette links to it and says under which license it is shared.
  if (fields.source && !/^https:\/\/\S+$/.test(fields.source)) errors.push(`@source must be an https link (got "${fields.source}")`);
  if (fields.source && !fields.license) errors.push('"@source" needs "@license": the original palette\'s license and copyright line');
  const mode = fields.mode?.toLowerCase();
  if (mode && !['dark', 'light'].includes(mode)) errors.push(`@mode must be dark or light (got "${fields.mode}")`);

  const { rest, shaders } = extractShaders(css);
  const body = rest.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const params = themeParams(css, errors);
  const cssReads = new Set([...body.matchAll(/var\(\s*--param-([A-Za-z0-9_]+)/g)].map((match) => match[1]));
  for (const read of cssReads) {
    if (!params.some((param) => param.name === read)) errors.push(`the CSS reads var(--param-${read}): add "@param ${read} ..." to the header`);
  }
  const shader = checkShaders(shaders, fields, errors, warnings, css, params, cssReads);
  if (!shader) {
    for (const param of params) if (!cssReads.has(param.name)) warnings.push(`@param ${param.name} is never read: the CSS reads it as var(--param-${param.name})`);
  }
  const tags = checkTags(css, errors);

  // Variables, element rules and fonts: no imports, pictures or scripts, which Sunbird leaves out.
  if (/@import|expression\(/i.test(body)) errors.push('a theme is one file: no @import or scripts');
  if (/url\(/i.test(body.replace(/@font-face\s*\{[^}]*\}/gi, ''))) errors.push('element rules take colors, not pictures: no url()');
  const order = [];
  const { scopes, rules, fonts } = parseScopes(body, errors, warnings, order);
  const settings = paramVars(params, picked);
  // Sunbird 0.3.1 and older read every block and keep the last value: with the light colors last,
  // they would show them in dark mode too.
  if (order.lastIndexOf('light') > Math.min(...['root', 'dark'].map((s) => order.indexOf(s)).filter((i) => i >= 0))) {
    errors.push('put the light colors first, before :root and .theme-dark: Sunbird 0.3.1 and older keep the last value of each variable, whatever its block');
  }

  const values = { ...scopes.root, ...scopes.dark, ...scopes.light };
  const anyRules = Object.values(rules).some((list) => list.length);
  if (!Object.keys(values).length && !anyRules) errors.push('the theme sets no variable and styles no element');
  const helpers = referenced(scopes, rules);
  // Settings, element rules and fonts need Sunbird 0.8.2, which reads var() everywhere.
  const recent = params.length > 0 || anyRules || fonts.length > 0;
  for (const [key, names] of Object.entries(BASE)) {
    const name = names.find((n) => n in values);
    if (!recent && name && /var\(/i.test(values[name])) {
      warnings.push(`--${name} uses var(), which Sunbird 0.3.1 and older skip: there ${key === name ? 'it' : `--${key}`} keeps Discord's color`);
    }
  }
  for (const key of Object.keys(values)) {
    if (key === 'override-nitro') {
      errors.push('--override-nitro is gone since Sunbird 0.3: remove it');
    } else if (!(key in CONTROLS) && !TOKENS.has(key) && !helpers.has(key)) {
      warnings.push(`--${key} is not a color Sunbird writes itself: it only applies if Discord has a color by that name`);
    }
  }

  // `@mode` pins one mode. Otherwise `.theme-light` makes it follow Discord's mode.
  const adapts = !mode && (Object.keys(scopes.light).length > 0 || rules.light.length > 0);
  if (mode && Object.keys(scopes[mode === 'dark' ? 'light' : 'dark']).length) {
    warnings.push(`@mode ${mode} pins the theme, so its .theme-${mode === 'dark' ? 'light' : 'dark'} block never applies`);
  }
  const primary = mode ?? 'dark';
  const main = look(scopes, primary, errors, adapts ? 'dark mode: ' : '', rules, settings);
  const light = adapts ? look(scopes, 'light', errors, 'light mode: ', rules, settings) : null;

  // Element rules, checked in each mode the theme shows, with that mode's variables.
  const shown = adapts ? ['dark', 'light'] : [primary];
  let elements = 0;
  for (const shownMode of shown) {
    const vars = { ...settings, ...scopes.root, ...scopes[shownMode] };
    // The rules for both modes say the same in each, so their problems are said once.
    const both = checkRules(rules.root, vars, resolve, parseColor, errors, warnings);
    const own = checkRules(rules[shownMode], vars, resolve, parseColor, errors, warnings, adapts ? `${shownMode} mode: ` : '');
    elements = Math.max(elements, both + own);
  }
  // What the preview draws in each mode.
  const drawnRules = (shownMode) => keptRules([...rules.root, ...rules[shownMode]],
    { ...settings, ...scopes.root, ...scopes[shownMode] }, resolve, parseColor);
  for (const other of ['dark', 'light'].filter((m) => !shown.includes(m))) {
    if (rules[other].length) warnings.push(`the theme never shows in ${other} mode, so its ${other} element rules never apply`);
  }
  if (elements) warnings.push(`the theme has ${elements} element rules: they need Sunbird 0.8.2 or newer on desktop, and phones show its colors only`);
  if (!mode && !adapts && main.light) {
    warnings.push('the chat is light: add "@mode light" to the header, so Sunbird shades it as a light theme');
  }
  // See-through backgrounds let the shader show, so the contrast above only holds where it is dark.
  if (shader) {
    const clear = ['bg-primary', 'bg-secondary'].filter((key) => main.colors[key]?.length === 9);
    if (clear.length) {
      warnings.push(`${clear.map((key) => `--${key}`).join(' and ')} ${clear.length > 1 ? 'are' : 'is'} see-through: text also sits on the shader, so check it stays readable over its brightest parts`);
    }
  }

  return {
    name,
    file,
    css,
    fields,
    mode,
    adapts,
    values,
    colors: main.colors,
    tokens: main.tokens,
    radiusScale: main.radiusScale,
    ...(light ? { lightColors: light.colors, lightTokens: light.tokens } : {}),
    shader,
    // Its settings, read by the CSS as var(--param-<name>) and by the shader as sunbird.param.<name>.
    params,
    cssParams: params.filter((param) => cssReads.has(param.name)).map((param) => param.name),
    // How many element rules it has, and the fonts it swaps in.
    elements,
    // The element rules themselves, for the preview: in its main look, and in its light one.
    elementRules: elements ? drawnRules(primary) : [],
    ...(light && elements ? { lightElementRules: drawnRules('light') } : {}),
    fonts,
    // The theme's own tags, then the ones the store adds.
    tags,
    autoTags: autoTags(shader),
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
  };
}
