#!/usr/bin/env node
// card-lint — 零依赖的卡片页面体检。
//
//   node card-lint.mjs check page.md --css page.css [--json] [--min-body 14] [--min-label 12] [--min-tap 44]
//   node card-lint.mjs compare dir-1.md dir-2.md dir-3.md [--css-dir <dir>] [--json]
//   node card-lint.mjs ledger [list] [--last 8] [--json]
//   node card-lint.mjs ledger add page.md --project 店名 [--note "方向：店刊"]
//
// 三类检查：
//   红灯  会 422 或会坏：方言（标签/属性/CSS 白名单/变量/图片地址）、对比度、字号、无 CTA
//   黄灯  设计动作：模板装饰、字号/颜色档位、卡片套件、单一 CTA 缺失、疑似编造
//   提示  外观家族与指纹：只用于三方向比较和外观账本，本身不是毛病
//
// 判定规则对齐 页面引擎 0.1.0-alpha.10 的实测行为；改引擎时先跑 test/lint.mjs。

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LEDGER_HOME = process.env.CARD_DATA_DIR
  ? path.resolve(process.env.CARD_DATA_DIR)
  : path.join(os.homedir(), '.houxue-card');
const LEDGER_FILE = path.join(LEDGER_HOME, 'design-ledger.jsonl');

// 演示素材白名单：页面 src 命中就提示「发布前换成用户自己的图」。
// 清单为空时不检查；上传演示图后把 assetId 填进 references/demo-assets.json 即可生效。
const DEMO_ASSETS_FILE = path.join(SKILL_DIR, 'references/demo-assets.json');
const demoAssetIds = new Set();
try {
  const manifest = JSON.parse(fs.readFileSync(DEMO_ASSETS_FILE, 'utf8'));
  for (const id of manifest.assetIds || []) demoAssetIds.add(String(id));
} catch {
  // 没有清单 = 没有演示图，跳过检查（安装副本缺文件也不该报错）
}

const DEFAULT_OPTIONS = {
  minBody: 14,
  minLabel: 12,
  minTap: 44,
  width: 375,
  designStrict: false,
  allowCardRef: false,
};

// 反 AI 味的 P0 常量。和 references/anti-slop.md 保持同步。
const AI_DEFAULT_INDIGO = new Set(['#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#8b5cf6', '#7c3aed', '#a855f7']);
const WARM_PAPERS = new Set(['#f4f1ea', '#f5f1e8', '#faf8f2', '#f7f5ef', '#f2ece0', '#efe9db']);
const WARM_ACCENTS = new Set(['#d97757', '#b0543a', '#c8452d', '#e0662a', '#a8402c']);

// ---------------------------------------------------------------------------
// 颜色：解析、对比度、oklab 距离
// ---------------------------------------------------------------------------

const NAMED_COLORS = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  gray: '#808080',
  grey: '#808080',
  orange: '#ffa500',
  purple: '#800080',
  yellow: '#ffff00',
  pink: '#ffc0cb',
  navy: '#000080',
  teal: '#008080',
};

function parseColor(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (!value || value === 'transparent' || value === 'inherit' || value === 'currentColor') return null;
  const named = NAMED_COLORS[value.toLowerCase()];
  if (named) return parseColor(named);
  if (/^#[0-9a-f]{3,8}$/i.test(value)) {
    let hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length !== 6 && hex.length !== 8) return null;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a, hex: `#${hex.slice(0, 6).toUpperCase()}` };
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value);
  if (rgb) {
    const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if ([r, g, b].some((n) => n > 255)) return null;
    const a = rgb[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(rgb[4])));
    return { r, g, b, a, hex: hexOf({ r, g, b }) };
  }
  return null;
}

function hexOf({ r, g, b }) {
  return `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function mergeColor(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function oklab({ r, g, b }) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.782771766 * m - 0.808675766 * s,
  ];
}

function lch(color) {
  const [L, a, b] = oklab(color);
  return { L, C: Math.hypot(a, b), H: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

function colorDistance(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// ---------------------------------------------------------------------------
// CSS 白名单：对齐引擎的 kinds 表
// ---------------------------------------------------------------------------

const ENUMS = {
  display: ['flex', 'block', 'inline', 'inline-block', 'none', 'grid', 'inline-grid'],
  position: ['static', 'relative', 'absolute', 'fixed', 'sticky'],
  'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'align-items': ['stretch', 'center', 'flex-start', 'flex-end', 'baseline', 'start', 'end'],
  'align-self': ['auto', 'stretch', 'center', 'flex-start', 'flex-end', 'baseline', 'start', 'end'],
  'align-content': ['stretch', 'center', 'flex-start', 'flex-end', 'space-between', 'space-around', 'space-evenly', 'start', 'end'],
  'justify-content': ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'start', 'end'],
  'justify-items': ['start', 'end', 'center', 'stretch'],
  'justify-self': ['auto', 'start', 'end', 'center', 'stretch'],
  'grid-auto-flow': ['row', 'column', 'dense', 'row dense', 'column dense'],
  'text-align': ['left', 'right', 'center', 'justify'],
  'object-fit': ['contain', 'cover', 'fill', 'none', 'scale-down'],
  'box-sizing': ['border-box', 'content-box'],
  overflow: ['visible', 'hidden', 'auto', 'scroll'],
  'white-space': ['normal', 'nowrap', 'pre-wrap', 'pre'],
  'text-decoration': ['none', 'underline', 'line-through', 'underline line-through', 'overline'],
};
const BORDER_STYLES = ['none', 'solid', 'dashed', 'dotted', 'double'];

const KINDS = {
  width: 'lengthAuto',
  height: 'lengthAuto',
  'min-width': 'length',
  'min-height': 'length',
  'max-width': 'lengthNone',
  'max-height': 'lengthNone',
  'flex-basis': 'lengthAuto',
  'font-size': 'length',
  gap: 'length',
  'row-gap': 'length',
  'column-gap': 'length',
  'border-width': 'length',
  'border-radius': 'radius',
  'border-top-left-radius': 'length',
  'border-top-right-radius': 'length',
  'border-bottom-right-radius': 'length',
  'border-bottom-left-radius': 'length',
  margin: 'spacing',
  padding: 'spacing',
  'margin-top': 'spacing',
  'margin-right': 'spacing',
  'margin-bottom': 'spacing',
  'margin-left': 'spacing',
  'padding-top': 'spacing',
  'padding-right': 'spacing',
  'padding-bottom': 'spacing',
  'padding-left': 'spacing',
  top: 'lengthAuto',
  right: 'lengthAuto',
  bottom: 'lengthAuto',
  left: 'lengthAuto',
  inset: 'inset',
  'border-top-width': 'length',
  'border-right-width': 'length',
  'border-bottom-width': 'length',
  'border-left-width': 'length',
  'border-top-color': 'color',
  'border-right-color': 'color',
  'border-bottom-color': 'color',
  'border-left-color': 'color',
  'border-color': 'color',
  'letter-spacing': 'letterSpacing',
  color: 'color',
  'background-color': 'color',
  'font-family': 'fontFamily',
  background: 'paint',
  'background-image': 'gradient',
  'line-height': 'lineHeight',
  'font-weight': 'fontWeight',
  order: 'order',
  'z-index': 'zIndex',
  'flex-grow': 'number',
  'flex-shrink': 'number',
  flex: 'flex',
  opacity: 'opacity',
  border: 'border',
  'border-top': 'borderSide',
  'border-right': 'borderSide',
  'border-bottom': 'borderSide',
  'border-left': 'borderSide',
  'box-shadow': 'shadow',
  transform: 'transform',
  'transform-origin': 'origin',
  'grid-template-columns': 'trackList',
  'grid-template-rows': 'trackList',
  'grid-auto-columns': 'trackList',
  'grid-auto-rows': 'trackList',
  'grid-column': 'gridLine',
  'grid-row': 'gridLine',
  // 项目级扩展：server/src/card/style-extensions.mjs 只放行 transition-*。
  transition: 'transition',
  'transition-property': 'transitionProperty',
  'transition-duration': 'transitionTime',
  'transition-delay': 'transitionTime',
  'transition-timing-function': 'transitionEasing',
  // 项目级扩展：苹果式毛玻璃。
  '-webkit-backdrop-filter': 'backdropFilter',
  'backdrop-filter': 'backdropFilter',
};
for (const [name, values] of Object.entries(ENUMS)) KINDS[name] = ['enum', values];
KINDS['border-style'] = ['enum', BORDER_STYLES];
for (const side of ['top', 'right', 'bottom', 'left']) KINDS[`border-${side}-style`] = ['enum', BORDER_STYLES];

const NUMBER = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;
const LENGTH = /^(?:0|-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%))$/;
const GRADIENT = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(\s*[^;{}<>]*\)$/i;
const GENERIC_FONT = /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|inherit)$/i;
const FONT_NAME = /^(?:"[^"\\\r\n]{1,64}"|'[^'\\\r\n]{1,64}'|[A-Za-z\u3400-\u9fff][A-Za-z0-9 _\-\u3400-\u9fff]{0,63})$/;
const GRID_LINE = /^(?:auto|\d{1,3}|span\s+[1-9]\d{0,2})(?:\s*\/\s*(?:auto|\d{1,3}|span\s+[1-9]\d{0,2}))?$/i;
const TRANSFORM_FN = /^(?:translate|translate3d|translateX|translateY|translateZ|scale|scale3d|scaleX|scaleY|rotate|rotate3d|rotateX|rotateY|rotateZ|skew|skewX|skewY|matrix|matrix3d)$/i;

function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === separator && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

function splitTokens(value) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (/\s/.test(ch) && depth === 0) {
      if (current) out.push(current);
      current = '';
    } else current += ch;
  }
  if (current) out.push(current);
  return out;
}

function isColor(value) {
  if (/^(?:transparent|currentColor|inherit)$/i.test(value)) return true;
  if (Object.hasOwn(NAMED_COLORS, value.toLowerCase())) return true;
  return Boolean(parseColor(value));
}

function isShadow(value) {
  const parts = splitTopLevel(value, ',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return false;
  return parts.every((part) => {
    const tokens = splitTokens(part.replace(/^inset\s+/i, ''));
    let lengths = 0;
    let colors = 0;
    for (const token of tokens) {
      if (LENGTH.test(token)) lengths += 1;
      else if (isColor(token)) colors += 1;
      else return false;
    }
    return lengths >= 2 && lengths <= 4 && colors <= 1;
  });
}

function isTransform(value) {
  if (/^none$/i.test(value)) return true;
  const compact = value.replace(/\s+/g, ' ');
  const calls = compact.match(/[a-z][a-z0-9]*\([^()]*\)/gi);
  if (!calls || calls.join('').replace(/\s+/g, '') !== compact.replace(/\s+/g, '')) return false;
  return calls.every((call) => {
    const m = /^([a-z][a-z0-9]*)\(([^()]*)\)$/i.exec(call);
    if (!m || !TRANSFORM_FN.test(m[1])) return false;
    return splitTopLevel(m[2], ',').map((v) => v.trim()).filter(Boolean)
      .every((v) => LENGTH.test(v) || /^-?\d+(?:\.\d+)?(?:deg|rad|turn)?$/.test(v));
  });
}

function isTrackBreadth(token) {
  const t = token.trim();
  if (/^(?:auto|min-content|max-content)$/i.test(t)) return true;
  if (/^\d+(?:\.\d+)?fr$/i.test(t)) return true;
  return LENGTH.test(t);
}

function isTrackList(value) {
  const tokens = splitTokens(value);
  if (!tokens.length || tokens.length > 24) return false;
  return tokens.every((token) => {
    const repeat = /^repeat\(\s*(?:(\d{1,2})|(auto-fill|auto-fit))\s*,\s*([^;{}<>]+)\)$/i.exec(token);
    if (repeat) {
      if (repeat[1] && (Number(repeat[1]) < 1 || Number(repeat[1]) > 24)) return false;
      return isTrackList(repeat[3]);
    }
    const minmax = /^minmax\(\s*([^,]+?)\s*,\s*([^,]+?)\s*\)$/i.exec(token);
    if (minmax) return isTrackBreadth(minmax[1]) && isTrackBreadth(minmax[2]);
    return isTrackBreadth(token);
  });
}

function isFontFamily(value) {
  const parts = splitTopLevel(value, ',').map((p) => p.trim());
  return parts.length > 0 && parts.length <= 8 && parts.every((p) => GENERIC_FONT.test(p) || FONT_NAME.test(p));
}

function isBorderLike(value) {
  if (value === 'none') return true;
  const words = splitTokens(value);
  if (words.length < 3) return false;
  const widthOk = LENGTH.test(words[0]) && !words[0].startsWith('-');
  const styleOk = BORDER_STYLES.includes(words[1]);
  const colorOk = isColor(words.slice(2).join(' '));
  return widthOk && styleOk && colorOk;
}

const TRANSITION_TIME = /^\d*\.?\d+m?s$/i;
const TRANSITION_EASING = /^(?:ease|linear|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\([^()]*\)|steps\([^()]*\))$/i;
const TRANSITION_PROPERTY = /^(?:all|none|[a-z][a-z0-9-]*)$/i;

function isTransitionTimeList(value) {
  return splitTopLevel(value, ',').every((time) => TRANSITION_TIME.test(time.trim()));
}

function isTransitionEasingList(value) {
  return splitTopLevel(value, ',').every((easing) => TRANSITION_EASING.test(easing.trim()));
}

function isTransitionPropertyList(value) {
  const parts = splitTopLevel(value, ',').map((part) => part.trim());
  if (parts.length === 1 && /^none$/i.test(parts[0])) return true;
  return parts.every((property) => TRANSITION_PROPERTY.test(property) && !/^none$/i.test(property));
}

function isTransition(value) {
  return splitTopLevel(value, ',').every((part) => {
    const tokens = splitTokens(part.trim());
    if (!tokens.length) return false;
    if (tokens.length === 1 && /^none$/i.test(tokens[0])) return true;
    let properties = 0;
    let times = 0;
    let easings = 0;
    for (const token of tokens) {
      if (TRANSITION_TIME.test(token)) {
        times += 1;
        if (times > 2) return false;
      } else if (TRANSITION_EASING.test(token)) {
        easings += 1;
        if (easings > 1) return false;
      } else if (TRANSITION_PROPERTY.test(token) && !/^none$/i.test(token)) {
        properties += 1;
        if (properties > 1) return false;
      } else return false;
    }
    return times >= 1;
  });
}

const BACKDROP_FN = /^(?:blur|brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)\([^()]*\)$/i;

function isBackdropFilter(value) {
  if (/^none$/i.test(value)) return true;
  return splitTokens(value).every((token) => BACKDROP_FN.test(token));
}

/** 返回 null 表示合法，否则返回给用户看的错误。 */
function validateValue(prop, rawValue) {
  const kind = KINDS[prop];
  if (!kind) return `不支持的属性：${prop}`;
  const value = rawValue.trim();
  if (!value) return `空值：${prop}`;
  if (/[;{}<>]/.test(value)) return `值里有非法字符：${prop}: ${value}`;
  if (Array.isArray(kind)) return kind[1].includes(value) ? null : `不支持的值：${prop}: ${value}`;
  switch (kind) {
    case 'color':
      return isColor(value) ? null : `不支持的颜色：${prop}: ${value}`;
    case 'paint':
      return isColor(value) || GRADIENT.test(value) ? null : `不支持的背景：${prop}: ${value}`;
    case 'gradient':
      return GRADIENT.test(value) ? null : `不支持的渐变：${prop}: ${value}（不能用 url() 背景）`;
    case 'fontFamily':
      return isFontFamily(value) ? null : `不支持的字体栈：${value}`;
    case 'length':
      return LENGTH.test(value) ? null : `不支持的值：${prop}: ${value}（只支持 px/%）`;
    case 'lengthAuto':
      return value === 'auto' || LENGTH.test(value) ? null : `不支持的值：${prop}: ${value}（只支持 auto/px/%）`;
    case 'lengthNone':
      return value === 'none' || LENGTH.test(value) ? null : `不支持的值：${prop}: ${value}（只支持 none/px/%）`;
    case 'spacing': {
      const words = value.split(/\s+/);
      if (words.length > 4) return `间距最多 4 个值：${prop}: ${value}`;
      const ok = words.every((w) => (prop.startsWith('margin') && w === 'auto') || (prop.startsWith('padding') ? LENGTH.test(w) && !w.startsWith('-') : LENGTH.test(w)));
      return ok ? null : `不支持的值：${prop}: ${value}（px/%）`;
    }
    case 'inset': {
      const words = value.split(/\s+/);
      return words.length <= 4 && words.every((w) => w === 'auto' || LENGTH.test(w)) ? null : `不支持的值：${prop}: ${value}`;
    }
    case 'radius': {
      const words = value.split(/\s+/);
      return words.length <= 4 && words.every((w) => LENGTH.test(w) && !w.startsWith('-')) ? null : `不支持的值：${prop}: ${value}`;
    }
    case 'lineHeight':
      return value === 'normal' || NUMBER.test(value) || LENGTH.test(value) ? null : `不支持的行高：${value}（不要带 em）`;
    case 'fontWeight':
      return /^(?:normal|bold|[1-9]00)$/.test(value) ? null : `不支持的字重：${value}`;
    case 'order':
    case 'zIndex':
      return value === 'auto' || /^-?\d+$/.test(value) ? null : `不支持的值：${prop}: ${value}`;
    case 'number':
      return NUMBER.test(value) && Number(value) >= 0 ? null : `不支持的值：${prop}: ${value}`;
    case 'opacity':
      return NUMBER.test(value) && Number(value) >= 0 && Number(value) <= 1 ? null : `不支持的透明度：${value}`;
    case 'letterSpacing':
      return value === 'normal' || LENGTH.test(value) || /^-?\d+(?:\.\d+)?em$/.test(value) ? null : `不支持的字距：${value}`;
    case 'flex': {
      const words = value.split(/\s+/);
      if (['none', 'auto', 'initial'].includes(value)) return null;
      if (words.length > 3) return `不支持的 flex：${value}`;
      return words.every((w, i) => (i === 2 ? LENGTH.test(w) || w === 'auto' : NUMBER.test(w) && Number(w) >= 0)) ? null : `不支持的 flex：${value}`;
    }
    case 'shadow':
      return isShadow(value) ? null : `不支持的阴影：${value}`;
    case 'transform':
      return isTransform(value) ? null : `不支持的 transform：${value}`;
    case 'origin':
      return value === 'center' || (value.split(/\s+/).length <= 2 && value.split(/\s+/).every((w) => LENGTH.test(w) || ['center', 'top', 'bottom', 'left', 'right'].includes(w)))
        ? null : `不支持的 transform-origin：${value}`;
    case 'trackList':
      return isTrackList(value) ? null : `不支持的网格轨道：${value}`;
    case 'gridLine':
      return GRID_LINE.test(value) ? null : `不支持的网格线：${value}`;
    case 'border':
      return isBorderLike(value) ? null : `不支持的边框：${value}`;
    case 'borderSide':
      return value === 'none' || isBorderLike(value) ? null : `不支持的边框：${value}`;
    case 'transition':
      return isTransition(value) ? null : `不支持的 transition：${value}（写成 max-height .28s ease, opacity .28s ease）`;
    case 'transitionTime':
      return isTransitionTimeList(value) ? null : `不支持的 transition 时长：${value}`;
    case 'transitionEasing':
      return isTransitionEasingList(value) ? null : `不支持的 transition 缓动：${value}`;
    case 'transitionProperty':
      return isTransitionPropertyList(value) ? null : `不支持的 transition-property：${value}`;
    case 'backdropFilter':
      return isBackdropFilter(value) ? null : `不支持的 backdrop-filter：${value}（写成 blur(24px) saturate(180%)）`;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// CSS 解析
// ---------------------------------------------------------------------------

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseCss(cssText) {
  const result = { rules: [], rootVars: {}, errors: [], rawRootVars: {} };
  const css = stripCssComments(cssText || '');
  let index = 0;
  let order = 0;
  while (index < css.length) {
    while (index < css.length && /\s/.test(css[index])) index += 1;
    if (index >= css.length) break;
    if (css[index] === '@') {
      const at = /^@[A-Za-z-]+/.exec(css.slice(index));
      result.errors.push({ message: `不支持的 @ 规则：${at ? at[0] : '@'}（没有 @media/@font-face/@supports）`, line: lineAt(css, index) });
      const brace = css.indexOf('{', index);
      const close = brace === -1 ? -1 : matchBrace(css, brace);
      index = close === -1 ? css.length : close + 1;
      continue;
    }
    const brace = css.indexOf('{', index);
    if (brace === -1) break;
    const close = matchBrace(css, brace);
    if (close === -1) {
      result.errors.push({ message: 'CSS 花括号没有闭合', line: lineAt(css, index) });
      break;
    }
    const selectorText = css.slice(index, brace).trim();
    const body = css.slice(brace + 1, close);
    index = close + 1;
    order += 1;
    const declarations = [];
    for (const chunk of splitTopLevel(body, ';')) {
      const text = chunk.trim();
      if (!text) continue;
      const colon = text.indexOf(':');
      if (colon === -1) {
        result.errors.push({ message: `CSS 声明缺少冒号：${text.slice(0, 40)}`, line: lineAt(css, brace) });
        continue;
      }
      const prop = text.slice(0, colon).trim();
      const value = text.slice(colon + 1).replace(/!important/i, '').trim();
      declarations.push({ prop, value, line: lineAt(css, brace) });
    }
    const selectors = selectorText.split(',').map((s) => s.trim()).filter(Boolean);
    for (const selector of selectors) {
      if (selector === ':root') {
        for (const decl of declarations) {
          if (!decl.prop.startsWith('--')) {
            result.errors.push({ message: `:root 里只能定义 CSS 变量（--name），不能写 ${decl.prop}`, line: decl.line });
            continue;
          }
          if (!/^--[A-Za-z_][\w-]*$/.test(decl.prop)) {
            result.errors.push({ message: `非法的变量名：${decl.prop}`, line: decl.line });
            continue;
          }
          result.rawRootVars[decl.prop] = decl.value;
        }
        continue;
      }
      const parts = selector.split(/\s+/);
      const bad = parts.find((part) => !/^(?:\.[A-Za-z_][\w-]*)+$/.test(part));
      if (bad) {
        result.errors.push({
          message: `不支持的选择器：${selector}（只能用 class、复合 class、后代空格；不能用 >、伪类、伪元素、元素名、#id）`,
          line: declLine(declarations),
        });
        continue;
      }
      const classParts = parts.map((part) => part.slice(1).split('.'));
      result.rules.push({
        selector,
        parts: classParts,
        specificity: classParts.reduce((sum, p) => sum + p.length, 0),
        order,
        declarations,
      });
    }
  }
  // 变量定义也要校验：值在解析阶段先做一次结构检查
  for (const [name, raw] of Object.entries(result.rawRootVars)) {
    if (/var\(#[^)]*\)/i.test(raw)) {
      result.errors.push({ message: `变量 ${name} 的 var() 里不能带 fallback`, line: 0 });
    }
  }
  return result;
}

function declLine(declarations) {
  return declarations.length ? declarations[0].line : 0;
}

function matchBrace(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === '\n') line += 1;
  return line;
}

function resolveVars(rawValue, vars, stack = []) {
  let value = rawValue;
  let guard = 0;
  while (value.includes('var(')) {
    if (guard > 32) throw new Error('CSS 变量展开层数过多');
    guard += 1;
    value = value.replace(/var\(([^()]*)\)/gi, (_match, inner) => {
      const name = inner.trim();
      if (!/^--[A-Za-z_][\w-]*$/.test(name)) {
        throw new Error(`不支持的 var()：var(${inner})（只能 var(--name)，不能带 fallback）`);
      }
      if (stack.includes(name)) throw new Error(`CSS 变量循环引用：${[...stack, name].join(' → ')}`);
      if (!(name in vars)) throw new Error(`CSS variable 未定义：${name}（在 :root 里补上默认值）`);
      return resolveVars(vars[name], vars, [...stack, name]);
    });
  }
  if (/var\(/i.test(value)) throw new Error('不支持的 var() 写法');
  return value;
}

function collectRootVars(parsed) {
  const vars = {};
  for (const [name, raw] of Object.entries(parsed.rawRootVars)) vars[name] = raw;
  return vars;
}

/** 逐条校验所有声明（不只是被元素命中的），对齐引擎「任何一条不合法就 422」。 */
function validateRuleDeclarations(parsed, vars) {
  const errors = [];
  for (const rule of parsed.rules) {
    for (const decl of rule.declarations) {
      if (decl.prop.startsWith('--')) {
        errors.push({ line: decl.line, message: `作用域变量 ${decl.prop} 只能定义在 :root` });
        continue;
      }
      try {
        const value = resolveVars(decl.value, vars);
        const problem = validateValue(decl.prop, value);
        if (problem) errors.push({ line: decl.line, message: `${problem}（选择器 ${rule.selector}）` });
        else if (decl.prop === 'font-size' && Number.parseFloat(value) <= 0) {
          errors.push({ line: decl.line, message: `字号必须大于 0：${value}（选择器 ${rule.selector}）` });
        }
      } catch (cause) {
        errors.push({ line: decl.line, message: `${cause.message}（选择器 ${rule.selector}）` });
      }
    }
  }
  return errors;
}

/** 解析后的规则应用到一个元素上（含祖先匹配），返回 prop → value。 */
function styleOf(element, ancestors, rules, vars) {
  const own = new Map();
  for (const rule of rules) {
    if (!matchesSelector(element, ancestors, rule.parts)) continue;
    for (const decl of rule.declarations) {
      if (decl.prop.startsWith('--')) continue;
      const previous = own.get(decl.prop);
      const score = rule.specificity * 10000 + rule.order;
      if (!previous || score >= previous.score) {
        own.set(decl.prop, { raw: decl.value, score, line: decl.line, selector: rule.selector });
      }
    }
  }
  return own;
}

function matchesSelector(element, ancestors, parts) {
  const classesOf = (el) => new Set([el.tag, ...el.classes]);
  let cursor = ancestors.length - 1;
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const needed = parts[i];
    if (i === parts.length - 1) {
      const set = classesOf(element);
      if (!needed.every((c) => set.has(c))) return false;
      continue;
    }
    let found = false;
    while (cursor >= 0) {
      const set = classesOf(ancestors[cursor]);
      cursor -= 1;
      if (needed.every((c) => set.has(c))) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// 页面源码解析：frontmatter + fence + 组件树 + 围栏里的 markdown
// ---------------------------------------------------------------------------

const STATIC_TAGS = new Set(['view', 'text', 'image', 'button', 'section']);
const ALL_TAGS = new Set([
  'view', 'text', 'image', 'button', 'section', 'input', 'switch', 'scroll-view',
  'swiper', 'video', 'channel-video', 'channel-live',
  // 项目级扩展组件（server/src/card/faq.mjs）。
  'faq', 'faq-item',
]);
const SELF_CLOSING = new Set(['image', 'button', 'input', 'switch', 'video', 'channel-video', 'channel-live', 'swiper', 'scroll-view']);
const ATTRS = {
  view: ['class', 'id'],
  text: ['class', 'id', 'user-select'],
  image: ['class', 'id', 'src', 'alt', 'title', 'mode', 'lazy-load', 'show-menu-by-longpress', 'preview'],
  button: ['class', 'id', 'text', 'action', 'target', 'type', 'size', 'plain', 'disabled', 'loading', 'open-type', 'form-type'],
  section: ['class', 'id', 'title'],
  video: ['class', 'id', 'src', 'poster', 'controls', 'autoplay', 'loop', 'muted', 'object-fit'],
  faq: ['class'],
  'faq-item': ['class', 'question', 'open', 'open-height', 'indicator', 'rotate'],
};
const IMAGE_MODES = ['scaleToFill', 'aspectFit', 'aspectFill', 'widthFix', 'heightFix'];

function parseFrontMatter(text) {
  const src = text.replace(/^\uFEFF/, '');
  if (!src.startsWith('---')) return { meta: {}, body: src, error: null };
  const end = src.indexOf('\n---', 3);
  if (end === -1) return { meta: {}, body: src, error: 'frontmatter 没有结束的 ---' };
  const header = src.slice(3, end).replace(/^\r?\n/, '');
  const body = src.slice(end + 4).replace(/^\r?\n/, '');
  const meta = {};
  let block = null;
  for (const rawLine of header.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = /^\s*/.exec(rawLine)[0].length;
    const m = /^\s*([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(rawLine);
    if (!m) continue;
    const key = m[1];
    const value = m[2].trim();
    if (indent > 0) {
      if (block) block[key] = unquote(value);
      continue;
    }
    // 只有 tokens / share 是嵌套块；别的顶层键照旧存字符串。
    block = null;
    if (key === 'tokens' || key === 'share') {
      block = {};
      meta[key] = block;
      continue;
    }
    meta[key] = unquote(value);
  }
  return { meta, body, error: null };
}

function unquote(value) {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  // 引号外还能跟 YAML 注释：`image: https://… # 封面`
  const quoted = /^(['"])(.*?)\1/.exec(v);
  if (quoted) return quoted[2].trim();
  const bare = v.replace(/\s+#.*$/, '').trim();
  if (/^-?\d+$/.test(bare)) return Number(bare);
  return bare;
}

function extractFence(body) {
  const fences = [];
  const re = /^```[^\n]*\n([\s\S]*?)^```\s*$/gm;
  let m;
  while ((m = re.exec(body)) !== null) {
    const info = body.slice(m.index, m.index + 40).split('\n')[0].trim();
    fences.push({ info, content: m[1], line: lineAt(body, m.index) });
  }
  return fences;
}

/** 逐行判定类型，多行注释整体算 comment（不能只看首行）。 */
function lineKinds(lines) {
  const kinds = [];
  let inComment = false;
  for (const raw of lines) {
    const text = raw.trim();
    if (inComment) {
      kinds.push('comment');
      if (text.includes('-->')) inComment = false;
      continue;
    }
    if (!text) {
      kinds.push('blank');
      continue;
    }
    if (text.startsWith('<!--')) {
      kinds.push('comment');
      if (!text.includes('-->')) inComment = true;
      continue;
    }
    kinds.push(text.startsWith('<') ? 'tag' : 'md');
  }
  return kinds;
}

function neighborKind(kinds, index, step) {
  for (let i = index + step; i >= 0 && i < kinds.length; i += step) {
    if (kinds[i] !== 'comment') return kinds[i];
  }
  return 'blank';
}

function parseTemplate(content, startLine, opts = {}) {
  const root = { tag: 'root', classes: [], attrs: {}, children: [], text: null, line: 0 };
  const stack = [root];
  const errors = [];
  const warnings = [];
  const lines = content.split(/\r?\n/);
  const kinds = lineKinds(lines);
  let nodeCount = 0;

  const current = () => stack[stack.length - 1];
  const add = (node) => {
    current().children.push(node);
    nodeCount += 1;
  };

  lines.forEach((rawLine, i) => {
    const line = startLine + i;
    const text = rawLine.trim();
    if (!text) return;
    if (kinds[i] === 'comment') {
      const indent = /^[ \t]*/.exec(rawLine)[0].replace(/\t/g, '    ').length;
      if (text.startsWith('<!--') && indent >= 4) {
        errors.push({ line, message: '缩进 ≥4 的注释会被当成代码块渲染出来：注释顶格或最多 3 个空格' });
      }
      const tagMatch = /<([a-zA-Z][\w-]*)/.exec(text);
      if (tagMatch && !ALL_TAGS.has(tagMatch[1])) {
        errors.push({ line, message: `注释里写了未知标签 <${tagMatch[1]}>，引擎仍会把它当组件报错（用 assetId 这类写法代替）` });
      }
      return;
    }
    if (kinds[i] === 'md') {
      if (text.includes('<')) {
        errors.push({ line, message: '标签要在行首（这一行像是文字里混了 <）' });
        return;
      }
      const indent = /^[ \t]*/.exec(rawLine)[0].replace(/\t/g, '    ').length;
      if (indent >= 4) {
        errors.push({
          line,
          message: 'markdown 行缩进 ≥4 个空格会被当成「缩进代码块」：链接会渲染成代码、还可能吞掉后面的标签。顶格或最多 3 个空格',
        });
      }
      if (neighborKind(kinds, i, -1) === 'tag') errors.push({ line, message: 'markdown 行前面要和标签空一行（否则 MAP_ERROR）' });
      if (neighborKind(kinds, i, 1) === 'tag') errors.push({ line, message: 'markdown 行后面要和标签空一行（否则 MAP_ERROR）' });
      add(parseMarkdownLine(text, line, errors));
      return;
    }

    const pair = /^<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)>([^<]*)<\/\1>$/.exec(text);
    if (pair) {
      const tag = pair[1];
      const node = makeElement(tag, pair[2], line, errors, warnings, opts);
      node.text = pair[3].trim();
      if (node.text) nodeCount += 1;
      if (node.text && /\[[^\]]+\]\([^)]+\)/.test(node.text)) {
        errors.push({ line, message: '<text> 里不能放 markdown 链接（会 MAP_ERROR）；链接要单独占一行' });
      }
      add(node);
      return;
    }
    const open = /^<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>$/.exec(text);
    if (open) {
      const tag = open[1];
      const selfClosing = /\/\s*$/.test(open[2]);
      const attrText = selfClosing ? open[2].replace(/\/\s*$/, '') : open[2];
      const node = makeElement(tag, attrText, line, errors, warnings, opts);
      if (selfClosing) {
        if (!SELF_CLOSING.has(tag)) {
          errors.push({ line, message: `<${tag} /> 不能自闭合：页面要求 <${tag}>…</${tag}>` });
        }
        add(node);
        return;
      }
      add(node);
      stack.push(node);
      return;
    }
    const close = /^<\/([a-zA-Z][\w-]*)>$/.exec(text);
    if (close) {
      const tag = close[1];
      if (stack.length === 1) {
        errors.push({ line, message: `多余的闭合标签 </${tag}>` });
        return;
      }
      if (current().tag !== tag) {
        errors.push({ line, message: `闭合标签不匹配：期望 </${current().tag}>，收到 </${tag}>` });
        // 尽量恢复：弹到匹配位置
        const index = stack.map((n) => n.tag).lastIndexOf(tag);
        if (index > 0) stack.length = index;
        return;
      }
      stack.pop();
      return;
    }
    errors.push({
      line,
      message: '一行只能放一个标签，且标签前后不能有文字（同行多个标签/尾巴文字会 MAP_ERROR）',
    });
  });
  if (stack.length > 1) {
    errors.push({ line: startLine, message: `标签没有闭合：<${stack[stack.length - 1].tag}>` });
  }
  return { root, errors, warnings, nodeCount };
}

function makeElement(tag, attrText, line, errors, warnings, opts = {}) {
  const node = { tag, classes: [], attrs: {}, children: [], text: null, line };
  if (!ALL_TAGS.has(tag)) {
    errors.push({ line, message: `「${tag}」不是卡片组件（只能用 view/text/image/button/section 等）` });
    return node;
  }
  if (!STATIC_TAGS.has(tag) && tag !== 'input' && tag !== 'switch') {
    if (tag === 'scroll-view' || tag === 'swiper' || tag === 'video' || tag.startsWith('channel')) {
      warnings.push({ line, message: `<${tag}> 是交互/媒体组件，落地页一般用不到；确认真的需要` });
    }
  }
  const attrRe = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = attrRe.exec(attrText)) !== null) {
    const name = m[1];
    const value = m[3] ?? m[4] ?? m[5] ?? '';
    node.attrs[name] = value;
    if (name === 'class') node.classes = value.split(/\s+/).filter(Boolean);
  }
  const allowed = ATTRS[tag];
  if (allowed) {
    for (const name of Object.keys(node.attrs)) {
      if (allowed.includes(name) || /^data-[a-z0-9-]+$/i.test(name)) continue;
      if (tag === 'video') errors.push({ line, message: `<video> 不支持属性 ${name}（写了会 MAP_ERROR；SSR 会自动补 playsinline）` });
      else warnings.push({ line, message: `<${tag}> 不认识属性 ${name}（会被忽略）` });
    }
  }
  if (tag === 'image') {
    if (!node.attrs.src) errors.push({ line, message: '<image> 缺少 src' });
    if (node.attrs.mode && !IMAGE_MODES.includes(node.attrs.mode)) {
      errors.push({ line, message: `image.mode 不支持「${node.attrs.mode}」（用 ${IMAGE_MODES.join('/')}）` });
    }
    // alpha.7 起 preview 是引擎行为开关：只接受布尔字面量，绑定会 MAP_ERROR。
    if (Object.hasOwn(node.attrs, 'preview')) {
      const v = String(node.attrs.preview);
      if (v.includes('{{') || v.includes('}}')) {
        errors.push({ line, message: 'image.preview 不接受绑定（preview="{{state.x}}" 会 MAP_ERROR）；只写 preview 或 preview=false' });
      } else if (v !== '' && v !== 'true' && v !== 'false') {
        errors.push({ line, message: `image.preview 只接受布尔字面量；「${v}」会 MAP_ERROR` });
      }
    }
  }
  if (tag === 'video' && !node.attrs.src) errors.push({ line, message: '<video> 缺少 src' });
  if (tag === 'button' && node.attrs.href) {
    errors.push({ line, message: '<button> 不能写 href（URL_ERROR）；轻交互用 action + data-*，普通链接用 markdown' });
  }
  if (tag === 'button' && node.attrs.action) {
    const action = node.attrs.action;
    const data = (name) => node.attrs[`data-${name}`] || '';
    const need = (ok, message) => {
      if (!ok) errors.push({ line, message });
    };
    const known = ['call', 'sms', 'map', 'wifi', 'document', 'audio', 'copy', 'toggle', 'scroll-to', 'card'];
    if (!known.includes(action)) {
      warnings.push({ line, message: `未知 action「${action}」：宿主只认 ${known.join(' / ')}` });
    }
    if (action === 'call') need(Boolean(data('phone') || data('tel')), 'action="call" 需要 data-phone="13800000000"');
    if (action === 'sms') need(Boolean(data('phone') || data('tel')), 'action="sms" 需要 data-phone="13800000000"（可选 data-body="短信内容"）');
    if (action === 'map') {
      const lat = data('latitude');
      const lng = data('longitude');
      const hasPoint = Boolean(lat && lng && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)));
      need(Boolean(data('address') || data('url') || hasPoint), 'action="map" 需要 data-address 或 data-url（或 data-latitude + data-longitude）');
    }
    if (action === 'wifi') need(Boolean(data('ssid') || data('name')), 'action="wifi" 需要 data-ssid（和 data-password）');
    if (action === 'document' || action === 'audio') need(/^https:\/\//i.test(data('url')), `action="${action}" 需要 data-url="https://…"`);
    if (action === 'copy') need(Boolean(data('text') || data('value')), 'action="copy" 需要 data-text');
    if (action === 'card') {
      // 卡片间跳转：data-id 是目标卡的 publicId（/c/<publicId> 那一段），不是卡片标题也不是完整网址。
      // 多卡套件草稿阶段可用 data-id="@<slug>"（需配合 --allow-card-ref），发布前须由 card-suite resolve 替换为真实 publicId。
      const id = String(data('id') || data('publicId') || '').trim();
      need(Boolean(id), 'action="card" 需要 data-id="目标卡的 publicId"（/c/ 后面那一段，26 位小写字母数字）');
      const isDraftRef = /^@[a-z0-9][a-z0-9_-]{0,48}$/i.test(id);
      if (id && isDraftRef) {
        if (!opts.allowCardRef) {
          errors.push({ line, message: `action="card" 的 data-id「${id}」是草稿引用，上线前必须用 card-suite resolve 替换为真实 26 位 publicId` });
        }
      } else if (id && !/^[0-9a-z]{20,32}$/.test(id.toLowerCase())) {
        errors.push({ line, message: `action="card" 的 data-id 不像 publicId：「${id}」；用「我的卡片」列表里 /c/ 后面那一段，不要写完整网址` });
      }
    }
    if (action === 'toggle') need(Boolean(data('target')), 'action="toggle" 需要 data-target（答案节点 id）');
    if (action === 'scroll-to') {
      const raw = node.attrs.target !== undefined ? node.attrs.target : data('target');
      const target = String(raw || '').trim();
      need(Boolean(target), 'action="scroll-to" 需要 target="目标节点的 id"（如 target="today-menu"，不带 #）');
      if (target.startsWith('#')) {
        errors.push({ line, message: `action="scroll-to" 的 target 不要带 #：「${target}」写成「${target.replace(/^#+/, '')}」` });
      } else if (target && !/^[A-Za-z][A-Za-z0-9_-]*$/.test(target)) {
        warnings.push({ line, message: `锚点 id「${target}」建议用英文小写 + 连字符（小程序滚动更稳）` });
      }
    }
  }
  if (tag === 'button' && node.attrs.target !== undefined && node.attrs.action !== 'scroll-to') {
    warnings.push({ line, message: `button 的 target 只对 action="scroll-to" 生效，「${node.attrs.target}」会被忽略` });
  }
  return node;
}

function parseMarkdownLine(text, line, errors) {
  const heading = /^(#{1,3})\s+(.*)$/.exec(text);
  if (heading) {
    const tag = `h${heading[1].length}`;
    return { tag, classes: ['heading'], attrs: {}, children: [textNode(heading[2])], text: null, line, md: true };
  }
  const list = /^[-*]\s+(.*)$/.exec(text);
  if (list) {
    return {
      tag: 'ul',
      classes: ['list'],
      attrs: {},
      children: [{ tag: 'li', classes: ['list-item'], attrs: {}, children: [paragraph(list[1], line, errors)], text: null, line, md: true }],
      text: null,
      line,
      md: true,
    };
  }
  return paragraph(text, line, errors);
}

function paragraph(text, line, errors) {
  const link = /^\[([^\]]+)\]\(([^)]*)\)$/.exec(text.trim());
  if (link) {
    checkHref(link[2], line, errors);
    return {
      tag: 'p',
      classes: ['paragraph'],
      attrs: {},
      children: [{ tag: 'a', classes: ['link'], attrs: { href: link[2] }, children: [textNode(link[1])], text: null, line, md: true }],
      text: null,
      line,
      md: true,
    };
  }
  const inlineLink = /\[[^\]]+\]\([^)]+\)/.exec(text);
  if (inlineLink) errors.push({ line, message: 'markdown 链接要单独占一行，不要和别的文字混在一段里' });
  return {
    tag: 'p',
    classes: ['paragraph'],
    attrs: {},
    children: [textNode(text)],
    text: null,
    line,
    md: true,
  };
}

function textNode(text) {
  return { tag: 'text', classes: ['text'], attrs: {}, children: [], text, line: 0, md: true };
}

function checkHref(href, line, errors) {
  if (/^tel:[+\d-]+$/i.test(href)) return;
  if (/\s/.test(href)) {
    errors.push({ line, message: `链接里有空格：${href}（tel: 和 https: 都不能带空格）` });
    return;
  }
  if (/^https:\/\//i.test(href)) return;
  if (/^http:\/\//i.test(href)) {
    errors.push({ line, message: `链接用了 http://（混合内容）：${href}` });
    return;
  }
  errors.push({ line, message: `不支持的链接地址：${href}（只支持 tel: 和 https:）` });
}

/** 把 md 里的连续列表项合并成一个 ul（与编译器行为接近，够用来检查样式）。 */
function normalizeTree(root) {
  const walk = (node) => {
    if (node.children.length) {
      const merged = [];
      for (const child of node.children) {
        const last = merged[merged.length - 1];
        if (child.tag === 'ul' && last && last.tag === 'ul' && last.classes.includes('list') && child.classes.includes('list')) {
          last.children.push(...child.children);
          continue;
        }
        merged.push(child);
      }
      node.children = merged;
      node.children.forEach(walk);
    }
  };
  walk(root);
  return root;
}

// ---------------------------------------------------------------------------
// 计算样式：继承、背景、颜色
// ---------------------------------------------------------------------------

const INHERITED = ['font-size', 'line-height', 'color', 'font-family', 'letter-spacing', 'text-align', 'font-weight'];

function computeTree(root, rules, vars, options) {
  const computed = new Map();
  const errors = [];
  const walk = (element, ancestors) => {
    const own = styleOf(element, ancestors, rules, vars);
    const resolved = new Map();
    const parentStyle = ancestors.length ? computed.get(ancestors[ancestors.length - 1]) : null;
    for (const prop of INHERITED) {
      if (parentStyle && parentStyle.values.has(prop)) resolved.set(prop, parentStyle.values.get(prop));
    }
    for (const [prop, entry] of own) {
      try {
        const value = resolveVars(entry.raw, vars);
        const problem = validateValue(prop, value);
        if (problem) {
          errors.push({ line: entry.line, message: `${problem}（选择器 ${entry.selector}）` });
          continue;
        }
        resolved.set(prop, value);
      } catch (cause) {
        errors.push({ line: entry.line, message: `${cause.message}（选择器 ${entry.selector}）` });
      }
    }
    const style = {
      values: resolved,
      element,
      ancestors,
      fontSize: parseFloat(resolved.get('font-size') || '16'),
      color: parseColor(resolved.get('color') || '') || null,
      bg: backgroundOf({ values: resolved }, ancestors, computed),
      height: lengthToPx(resolved.get('height'), options),
      width: lengthToPx(resolved.get('width'), options),
    };
    computed.set(element, style);
    for (const child of element.children) walk(child, [...ancestors, element]);
  };
  walk(root, []);
  return { computed, errors };
}

function backgroundOf(style, ancestors, computed) {
  const own = style.values;
  if (own.has('background-image') && /gradient/i.test(own.get('background-image'))) return null;
  for (const key of ['background-color', 'background']) {
    if (own.has(key)) {
      const value = own.get(key);
      if (/gradient/i.test(value)) return null;
      const color = parseColor(value);
      if (color && color.a > 0.9) return color;
      if (color && color.a > 0) return color;
    }
  }
  const parent = ancestors.length ? styleOfParent(ancestors[ancestors.length - 1], computed) : null;
  return parent;
}

function styleOfParent(element, computed) {
  const style = computed.get(element);
  return style ? style.bg : null;
}

function lengthToPx(value, options) {
  if (!value) return null;
  if (/%$/.test(value)) return (parseFloat(value) / 100) * options.width;
  if (/px$/.test(value) || value === '0') return parseFloat(value);
  return null;
}

/**
 * 已知盲区（G6 兜底，不要「修」成红灯）：alpha ≤ 0.9 的背景一律当作「没有背景」，
 * 因此压在渐变遮罩 / 半透明层上的文字会整体跳过对比度检查。这是刻意的——
 * 遮罩压字是卡片唯一能做的高级写法，一旦按「无背景」判成白底黑字就会误杀。
 * 代价是「深色遮罩 + 深色字」这种真事故也查不出来，所以压图文字由设计闸门
 * G6（同容器内必须有 linear-gradient 覆盖层）和人工问句兜底，见 references/quality-gate.md。
 */
function effectiveBackground(style) {
  if (style.bg) return style.bg.a > 0.9 ? style.bg : null;
  return null;
}

// ---------------------------------------------------------------------------
// 检查
// ---------------------------------------------------------------------------

const BANNED_FILLER = ['品质保证', '品质保障', '匠心', '欢迎光临', '致力于', '一站式', '赋能', '打造极致', '极致体验', '行业领先', '顶级'];

function isDecorativeText(text) {
  return !/[\u4e00-\u9fff]/.test(text) && text.length <= 28;
}

function isBodyText(text) {
  return /[。！？!?]/.test(text) || text.length >= 30 || cjkCount(text) >= 18;
}

function cjkCount(text) {
  return (text.match(/[\u4e00-\u9fff]/g) || []).length;
}

function collectTexts(root) {
  const out = [];
  const walk = (node, ancestors) => {
    if (node.text && node.text.trim()) out.push({ node, text: node.text.trim(), ancestors });
    for (const child of node.children) walk(child, [...ancestors, node]);
  };
  walk(root, []);
  return out;
}

/**
 * strict 模式的设计 P0。只在新卡 `--design-strict` 下运行；
 * 老卡 / 维护默认不跑，避免一装就红。规则口径见 references/anti-slop.md。
 */
function strictDesignFindings(context) {
  const red = [];
  const { tokens, parsedCss, computed, texts, css, gradients, emojis, cardKit, allText } = context;
  const allowIndigo = /design-contract:\s*allow-indigo/i.test(css);
  const allowWarmPaper = /design-contract:\s*allow-warm-paper/i.test(css);
  const allowPurpleGradient = /design-contract:\s*allow-purple-gradient/i.test(css);

  // 1. 默认靛蓝/紫强调：token 或 :root 外的裸 hex
  const indigoHits = [];
  for (const key of ['brand', 'accent']) {
    const value = String(tokens[key] || '').toLowerCase();
    if (AI_DEFAULT_INDIGO.has(value)) indigoHits.push(`tokens.${key}=${value}`);
  }
  for (const rule of parsedCss.rules) {
    if (rule.selector.trim() === ':root') continue;
    for (const decl of rule.declarations) {
      for (const hex of decl.value.match(/#[0-9a-fA-F]{6}/g) || []) {
        if (AI_DEFAULT_INDIGO.has(hex.toLowerCase())) indigoHits.push(`${rule.selector} ${hex}`);
      }
    }
  }
  if (indigoHits.length && !allowIndigo) {
    red.push(`strict P0：默认靛蓝/紫强调（${[...new Set(indigoHits)].slice(0, 4).join('、')}）。换成 design.md 里从品牌/实拍取的色；品牌真是靛蓝时在 CSS 加 /* design-contract: allow-indigo — 来源 */`);
  }

  // 2. 紫蓝「信任渐变」
  if (!allowPurpleGradient) {
    const purple = [];
    for (const value of gradients) {
      for (const hex of value.match(/#[0-9a-fA-F]{6}/g) || []) {
        const color = parseColor(hex);
        if (!color) continue;
        const { C, H } = lch(color);
        if (C > 0.1 && H > 245 && H < 300) purple.push(hex);
      }
    }
    if (purple.length) {
      red.push(`strict P0：紫/蓝紫渐变（${[...new Set(purple)].slice(0, 4).join('、')}）是上一代 AI 味。改平色 + 字阶，或换成单色系小面积渐变`);
    }
  }

  // 3. emoji 当图标
  if (emojis.length) {
    red.push(`strict P0：${emojis.length} 处 emoji（${emojis.slice(0, 3).map((i) => clip(i.text, 12)).join(' / ')}）。删掉，用真汉字/几何线框`);
  }

  // 4. 编造数据
  const metric = /(\d+(?:\.\d+)?\s*(?:%|倍|×|x)|\d{3,}\+)/i;
  const metricContext = /好评|满意度|复购|增长|提升|效率|客户|用户|回头率|省|赚/;
  if (metric.test(allText) && metricContext.test(allText)) {
    red.push('strict P0：出现「数字 + 好评/增长/效率」这类无来源指标。删掉，或改成用户给的真实数字/「—」占位');
  }

  // 5. filler 文案
  if (/lorem ipsum|feature\s*(one|two|three)|placeholder text|sample content/i.test(allText)) {
    red.push('strict P0：检测到 filler 文案（lorem / feature one / placeholder）。换成具体内容，没有就删区块');
  }

  // 6. 无来源的暖奶油默认（暖纸 + 陶土强调）
  const paper = String(tokens.paper || '').toLowerCase();
  const accents = [String(tokens.brand || '').toLowerCase(), String(tokens.accent || '').toLowerCase()];
  if (!allowWarmPaper && WARM_PAPERS.has(paper) && accents.some((c) => WARM_ACCENTS.has(c))) {
    red.push('strict P0：暖奶油底 + 陶土强调是 2026 年头号 AI 指纹。换成母题表面色；品牌真是这个色时在 CSS 加 /* design-contract: allow-warm-paper — 来源 */');
  }

  // 7. 中文标题行高 / 负字距
  for (const item of texts) {
    if (cjkCount(item.text) < 3) continue;
    const style = computed.get(item.node) || (item.node.md ? computed.get(item.ancestors[item.ancestors.length - 1]) : null);
    if (!style) continue;
    const size = Number.parseFloat(styleValue(item, style, 'font-size', 16));
    if (!Number.isFinite(size) || size < 28) continue;
    const rawLh = style.values.get('line-height') || '';
    if (rawLh) {
      const ratio = rawLh.endsWith('px') ? Number.parseFloat(rawLh) / size : Number.parseFloat(rawLh);
      if (Number.isFinite(ratio) && ratio < 1.28) {
        red.push(`L${item.node.line}: strict P0：中文标题 ${size}px 行高 ${ratio.toFixed(2)} < 1.3，字会上下粘连；调到 1.3-1.4（「${clip(item.text, 14)}」）`);
      }
    }
    const tracking = style.values.get('letter-spacing') || '';
    if (/^-/.test(tracking.trim())) {
      red.push(`L${item.node.line}: strict P0：中文标题写了负字距 ${tracking}；中文用 0，西文标题才用负字距（「${clip(item.text, 14)}」）`);
    }
  }

  // 8. 圆角卡片 + 左侧彩色描边
  for (const rule of parsedCss.rules) {
    const radius = rule.declarations.find((decl) => decl.prop === 'border-radius');
    const left = rule.declarations.find((decl) => decl.prop === 'border-left' || decl.prop === 'border-left-color');
    if (!radius || !left) continue;
    if (/^0(?:px)?$/.test(radius.value.trim())) continue;
    if (/transparent|none|0(?:px)?$/i.test(left.value.trim())) continue;
    red.push(`strict P0：${rule.selector} 同时有圆角和左侧彩条——AI 仪表盘卡片签名。去圆角或去左描边，二选一`);
  }

  // 9. 卡片套件
  if (cardKit >= 4) {
    red.push(`strict P0：${cardKit} 个元素共用同一组「圆角 + 阴影」，是卡片套件。至少一张通栏、一组无卡片信息，圆角统一到 1-2 种`);
  }

  // 10. 全大写英文小标签没有字距
  for (const item of texts) {
    const value = item.text.trim();
    const latin = value.replace(/[^A-Za-z]/g, '');
    if (latin.length < 3 || latin !== latin.toUpperCase() || cjkCount(value) > 0) continue;
    const style = computed.get(item.node) || (item.node.md ? computed.get(item.ancestors[item.ancestors.length - 1]) : null);
    if (!style) continue;
    const size = Number.parseFloat(styleValue(item, style, 'font-size', 16));
    if (!Number.isFinite(size) || size > 14) continue;
    const tracking = style.values.get('letter-spacing') || '';
    let em = 0;
    if (tracking.endsWith('em')) em = Number.parseFloat(tracking);
    else if (tracking.endsWith('px')) em = Number.parseFloat(tracking) / size;
    else if (tracking) em = Number.parseFloat(tracking) / size;
    if (!Number.isFinite(em) || em < 0.055) {
      red.push(`L${item.node.line}: strict P0：全大写英文小标签 ${size}px 字距 ${tracking || '0'}，至少 0.06em（「${clip(value, 16)}」）`);
    }
  }

  // 11. :root 之外裸 hex 过多
  const rawHexes = new Set();
  for (const rule of parsedCss.rules) {
    if (rule.selector.trim() === ':root') continue;
    for (const decl of rule.declarations) {
      for (const hex of decl.value.match(/#[0-9a-fA-F]{6}/g) || []) rawHexes.add(hex.toLowerCase());
    }
  }
  if (rawHexes.size > 12) {
    red.push(`strict P0：:root 之外有 ${rawHexes.size} 个不同 hex，超过 12 个；收敛到 token，渐变里的 hex 也算`);
  }

  return dedupe(red);
}

function analyze(source, options) {
  const red = [];
  const yellow = [];
  const info = [];
  const { meta, body, error: fmError } = parseFrontMatter(source.md);

  if (fmError) red.push(fmError);
  if (!source.css || !source.css.trim()) {
    red.push('没有 CSS：用 --css <file> 指定，或把同名 .css / style.css 放在页面旁边（卡片页面必须有样式）');
  }
  if (!meta.version) red.push('frontmatter 缺少 version（必须是 2）');
  else if (Number(meta.version) !== 2) red.push(`frontmatter version 是 ${meta.version}，落地页请用 2`);
  if (!meta.title) yellow.push('frontmatter 缺少 title（浏览器标题 / 分享标题）');

  // mini-view：小程序端打开方式。只有 native / h5 两个值；写错时服务端按 native 编译，
  // 页面不会坏，但作者以为切了 H5 其实没切，所以在这里拦下来。
  if (meta['mini-view'] !== undefined) {
    const view = String(meta['mini-view']).trim().toLowerCase();
    if (view !== 'native' && view !== 'h5') {
      red.push(`frontmatter mini-view 只能是 native 或 h5（收到 ${meta['mini-view']}）`);
    } else if (view === 'h5') {
      info.push('小程序端会用 web-view 打开这张卡片的 H5：标题栏是微信系统导航栏（无法自绘），正文与 H5 一致');
    }
  }

  // share：分享素材（朋友圈封面 / 海报说明）。服务端只收 https 绝对地址，相对路径或 http
  // 会被丢掉，小程序退回自动选第一张大图——作者以为指定了封面其实没指定，所以在这里拦。
  if (meta.share && typeof meta.share === 'object') {
    const image = meta.share.image;
    const title = meta.share.title;
    if (image !== undefined) {
      const text = String(image).trim();
      if (!/^https:\/\/\S+$/i.test(text)) {
        red.push(`share.image 必须是 https:// 开头的绝对地址（收到 ${image}）`);
      } else if (text.length > 1024) {
        red.push('share.image 超过 1024 个字符，换个短一点的地址');
      } else {
        info.push('朋友圈封面和海报主图会用 share.image 指定的这张图');
      }
    }
    if (title !== undefined && String(title).trim().length > 60) {
      yellow.push('share.title 超过 60 字：海报上只有一行，超出会被截断');
    }
  }

  const tokens = meta.tokens || {};
  for (const key of ['brand', 'ink', 'paper', 'accent']) {
    if (tokens[key] !== undefined && !/^#[0-9a-fA-F]{3,8}$/.test(String(tokens[key]))) {
      red.push(`tokens.${key} 必须是 #hex（收到 ${tokens[key]}）`);
    }
  }
  if (tokens.borderRadius !== undefined && !Number.isFinite(Number(tokens.borderRadius))) {
    red.push('tokens.borderRadius 必须是数字（单位 px）');
  }

  const fences = extractFence(body);
  if (fences.length === 0) red.push('没有找到 ```html card 围栏');
  if (fences.length > 1) red.push(`找到 ${fences.length} 个围栏，只能有一个`);
  const fence = fences[0];

  let root = { tag: 'root', classes: [], attrs: {}, children: [], text: null, line: 0 };
  let parsed = { root, errors: [], warnings: [], nodeCount: 0 };
  if (fence) {
    const firstContentLine = lineAt(source.md, source.md.indexOf(fence.content));
    parsed = parseTemplate(fence.content, firstContentLine, { allowCardRef: Boolean(options.allowCardRef) });
    root = normalizeTree(parsed.root);
  }
  for (const err of parsed.errors) red.push(`L${err.line}: ${err.message}`);
  for (const warn of parsed.warnings) yellow.push(`L${warn.line}: ${warn.message}`);

  // 图片与视频地址
  walkTree(root, (node) => {
    // 内联样式里的百分比不能写在插值外面：`width: {{n}}%` 会被开发者工具的 CSS 校验
    // 判成 semi-colon expected（% 必须紧跟数字），编辑器一开就一个红叉。宽度改成数据里
    // 拼好的字符串（"42%"）。px / rpx 在微信里能跑、IDE 也不报，但同样别把单位写外面。
    if (/\}\}\s*%/.test(node.attrs.style || '')) {
      yellow.push(`L${node.line}: style 里写 {{n}}% 会让 IDE 报 css-semicolonExpected，把 % 拼进数据再绑定（"42%"）`);
    }
    if (node.tag === 'image') {
      const src = node.attrs.src || '';
      if (!src) red.push(`L${node.line}: <image> 缺少 src`);
      else if (/^http:\/\//i.test(src)) red.push(`L${node.line}: 图片用 http:// 会混合内容，改 https://`);
      else if (!/^https:\/\//i.test(src)) red.push(`L${node.line}: 图片必须是绝对地址，先 upload 拿 https://wcard.value888.site/a/<id>`);
      const anchorAt = src.indexOf('/a/');
      if (anchorAt >= 0) {
        const assetId = src.slice(anchorAt + 3).split('?')[0].split('#')[0];
        if (demoAssetIds.has(assetId)) {
          yellow.push(`L${node.line}: 这张是演示图（assetId ${assetId}），发布前必须换成用户自己的实拍图`);
        }
      }
      if (!node.attrs.alt) yellow.push(`L${node.line}: <image> 没有 alt（无障碍与加载失败都有用）`);
      return;
    }
    if (node.tag === 'video') {
      const src = node.attrs.src || '';
      if (!src) red.push(`L${node.line}: <video> 缺少 src`);
      else if (/^http:\/\//i.test(src)) red.push(`L${node.line}: 视频用 http:// 会混合内容，改 https://`);
      else if (!/^https:\/\//i.test(src)) red.push(`L${node.line}: 视频必须是绝对地址，先 upload 拿 https://wcard.value888.site/a/<id>`);
      if (node.attrs.poster && !/^https:\/\//i.test(node.attrs.poster)) red.push(`L${node.line}: 视频 poster 必须是 https 绝对地址`);
      if (!node.attrs.poster) yellow.push(`L${node.line}: <video> 没有 poster，首帧多半是黑的`);
      if (node.attrs.autoplay !== undefined && node.attrs.muted === undefined) {
        yellow.push(`L${node.line}: 视频 autoplay 但没 muted，微信里多半不会自动播`);
      }
      if (node.attrs.controls === undefined) yellow.push(`L${node.line}: <video> 没写 controls，用户可能无法播放`);
    }
  });

  // CSS
  const css = source.css || '';
  // 安全红线：CSS 会被原样拼进 <style>，注释里藏 `</style><script>` 能突破成脚本。
  // 这里必须在 stripCssComments 之前检查，否则注释被剥掉就看不见了。
  if (/<\s*\/\s*style/i.test(css)) {
    red.push('CSS 包含 </style：会提前闭合样式标签，页面可被注入脚本；删掉这段注释/内容');
  }
  const parsedCss = parseCss(css);
  for (const err of parsedCss.errors) red.push(`CSS${err.line ? ` L${err.line}` : ''}: ${err.message}`);
  const vars = collectRootVars(parsedCss);

  // token 变量：frontmatter 里的值只用于渲染期覆盖；编译期必须在 :root 里有默认值
  const tokenVars = {};
  for (const key of ['brand', 'ink', 'paper', 'accent']) {
    if (tokens[key]) tokenVars[`--token-${key}`] = String(tokens[key]);
  }
  if (Number.isFinite(Number(tokens.borderRadius))) tokenVars['--token-border-radius'] = `${Number(tokens.borderRadius)}px`;
  const effectiveVars = { ...vars, ...tokenVars };
  for (const name of Object.keys(effectiveVars)) {
    try {
      resolveVars(effectiveVars[name], effectiveVars, [name]);
    } catch (cause) {
      red.push(`CSS 变量 ${name}: ${cause.message}`);
    }
  }
  for (const name of Object.keys(tokenVars)) {
    if (!(name in vars)) red.push(`${name} 没有在 CSS :root 里定义（编译期会 422；CMS 的 token 只在渲染时注入）`);
  }

  for (const err of validateRuleDeclarations(parsedCss, effectiveVars)) {
    red.push(`CSS${err.line ? ` L${err.line}` : ''}: ${err.message}`);
  }

  // 逐元素算样式
  const computedResult = computeTree(root, parsedCss.rules, effectiveVars, options);
  for (const err of computedResult.errors) red.push(`CSS${err.line ? ` L${err.line}` : ''}: ${err.message}`);
  const computed = computedResult.computed;

  // 文本检查
  const texts = collectTexts(root);
  const sizes = new Set();
  const fontFamilies = new Set();
  for (const item of texts) {
    const style = computed.get(item.node) || (item.node.md ? computed.get(item.ancestors[item.ancestors.length - 1]) : null);
    const size = styleValue(item, style, 'font-size', 16);
    const px = Number.parseFloat(size);
    if (Number.isFinite(px)) sizes.add(Math.round(px * 10) / 10);
    const family = styleValue(item, style, 'font-family', '');
    if (family) fontFamilies.add(family.split(',')[0].replace(/["']/g, '').trim());

    const cjk = cjkCount(item.text);
    const decorative = isDecorativeText(item.text);
    const bodyish = isBodyText(item.text);
    if (Number.isFinite(px)) {
      if (decorative) {
        if (px < 9) red.push(`L${item.node.line}: 装饰性英文标签 ${px}px，小于 9px 读不了`);
        else if (px < 10) yellow.push(`L${item.node.line}: 装饰性英文标签 ${px}px，建议 ≥10px`);
      } else if (bodyish) {
        if (px < options.minBody) red.push(`L${item.node.line}: 正文 ${px}px 低于下限 ${options.minBody}px：「${clip(item.text)}」`);
        else if (px < options.minBody + 1) yellow.push(`L${item.node.line}: 正文 ${px}px 偏小，建议 ${options.minBody + 1}-16px`);
      } else if (px < Math.min(11, options.minLabel)) {
        red.push(`L${item.node.line}: 文字 ${px}px 太小：「${clip(item.text)}」`);
      } else if (px < options.minLabel) {
        yellow.push(`L${item.node.line}: 中文小字 ${px}px 偏小（建议 ≥${options.minLabel}px）：「${clip(item.text)}」`);
      }
    }

    // 对比度
    const colorRaw = styleValue(item, style, 'color', '');
    const fg = parseColor(colorRaw);
    const bg = style ? effectiveBackground(style) : null;
    if (fg && bg) {
      const merged = fg.a < 1 ? mergeColor(fg, bg) : fg;
      const ratio = contrastRatio(merged, bg);
      const large = px >= 24 || (px >= 18.66 && Number(styleValue(item, style, 'font-weight', 400)) >= 700);
      const min = large ? 3 : 4.5;
      if (ratio < min) {
        red.push(`L${item.node.line}: 对比度 ${ratio.toFixed(2)}:1 低于 ${min}:1（${fg.hex} on ${bg.hex}）：「${clip(item.text)}」`);
      }
    }

    // 行长
    if (cjk >= 8) {
      const contentWidth = options.width - pagePadding(root, computed);
      const charsPerLine = Math.floor(contentWidth / Math.max(px, 12));
      if (charsPerLine > 34) yellow.push(`L${item.node.line}: 一行约 ${charsPerLine} 字，超过 30 会难读`);
    }

    // 文案
    for (const word of BANNED_FILLER) {
      if (item.text.includes(word)) yellow.push(`L${item.node.line}: 「${word}」是零信息词，换成具体事实`);
    }
    if (/\*\*|__/.test(item.text)) yellow.push(`L${item.node.line}: <text> 里的 ** 加粗不会生效（会被吞掉），去掉标记或换字重`);
    if (item.text.length > 140) yellow.push(`L${item.node.line}: 一段 ${item.text.length} 字，手机上一屏读不完，拆成两段`);
    if (/\{\{[^}]+\}\}/.test(item.text)) info.push(`占位符待补：${item.text.trim()}`);
  }

  // 可点 CTA
  const links = [];
  const walkLinks = (node, ancestors) => {
    if (node.tag === 'a') links.push({ node, ancestors });
    for (const child of node.children) walkLinks(child, [...ancestors, node]);
  };
  walkLinks(root, []);
  const buttons = [];
  walkTree(root, (node) => {
    if (node.tag === 'button') buttons.push(node);
  });
  const tappable = links.filter((entry) => /^tel:|^https:/i.test(entry.node.attrs.href || ''));
  const actionButtons = buttons.filter((node) => node.attrs.action);
  // 锚点不是主动作：只有 scroll-to 的页面仍然没有 CTA。
  const primaryActions = actionButtons.filter((node) => node.attrs.action !== 'scroll-to');
  if (tappable.length === 0 && primaryActions.length === 0) {
    red.push('没有可点的 CTA：至少放一个 action 按钮（action="call"/"map"/"wifi"/"document"/"audio"/"card"）或 markdown 链接 [文字](tel:… / https://…)');
  }
  // 锚点：scroll-to 的 target 必须指向本页真实存在、且唯一的 id。
  const ids = new Map();
  walkTree(root, (node) => {
    const id = node.attrs && node.attrs.id;
    if (!id) return;
    ids.set(id, (ids.get(id) || 0) + 1);
  });
  for (const [id, count] of ids) {
    if (count > 1) red.push(`id「${id}」出现了 ${count} 次：锚点只会跳到第一个，改成不重复的 id`);
  }
  for (const node of actionButtons) {
    if (node.attrs.action !== 'scroll-to') continue;
    const target = String(node.attrs.target !== undefined ? node.attrs.target : node.attrs['data-target'] || '')
      .trim()
      .replace(/^#+/, '');
    if (target && !ids.has(target)) {
      red.push(`L${node.line}: action="scroll-to" 找不到 id="${target}" 的节点（目标不存在时点了不动）`);
    }
  }
  // 成组锚点 = 导航条：宿主统一重排并给选中态，卡片不需要（也不该）写 .is-active CSS。
  const NAV_ROLE = /(?:^|[-_])(nav|navi|navbar|tab|tabs|tabbar|menu|menus|segment|segments|anchor|anchors|jump|quick)(?:$|[-_])/i;
  // 作者显式排除：容器或按钮带 no-tabs / no-nav / keep-buttons，宿主就不接管。
  const NAV_OPT_OUT = /(?:^|[-_])(no-tabs?|no-nav|keep-buttons?|not-tabs?|not-nav)(?:$|[-_])/i;
  const navName = (element) => (element.classes || []).some((name) => NAV_ROLE.test(name));
  const navOptOut = (element) => (element.classes || []).some((name) => NAV_OPT_OUT.test(name));
  // 首屏「预约 + 认识品牌」也是两个 scroll-to：有填充/圆角/边框的真按钮不能被当成文字 tab。
  const filledButton = (element) => {
    const style = computed.get(element);
    if (!style) return false;
    const values = style.values;
    let radius = 0;
    for (const [prop, value] of values) {
      if (prop !== 'border-radius' && !/^border-(?:top|bottom)-(?:left|right)-radius$/.test(prop)) continue;
      radius = Math.max(radius, parseFloat(value) || 0);
    }
    if (radius >= 2) return true;
    const background = String(values.get('background-color') || values.get('background') || '');
    if (/gradient\(|url\(/i.test(background)) return true;
    const color = parseColor(background) || parseColor((/#[0-9a-f]{3,8}|rgba?\([^)]*\)/i.exec(background) || [])[0] || '');
    if (color && color.a > 0.18) return true;
    const shorthand = String(values.get('border') || '');
    const width = parseFloat(values.get('border-top-width') || values.get('border-width') || (/[0-9]/.test(shorthand) ? shorthand : '0')) || 0;
    const borderStyle = String(values.get('border-top-style') || values.get('border-style') || (/solid|dashed|dotted/i.test(shorthand) ? 'solid' : ''));
    return width >= 1 && !/^(none|hidden)$/i.test(borderStyle);
  };
  const stickyContainer = (element) => {
    const style = computed.get(element);
    return Boolean(style && String(style.values.get('position') || '').toLowerCase() === 'sticky');
  };
  let navTabCount = 0;
  walkTree(root, (node) => {
    const tabs = (node.children || []).filter(
      (child) => child.tag === 'button' && child.attrs.action === 'scroll-to',
    );
    if (tabs.length < 2) return;
    // 优先级和宿主一致：显式排除（含外层/整卡）> 显式导航 > 自动判断。
    const ancestors = (computed.get(node) && computed.get(node).ancestors) || [];
    if (navOptOut(node) || tabs.some(navOptOut) || ancestors.some(navOptOut)) return;
    const explicitNav = navName(node) || tabs.some(navName);
    const isNav = explicitNav
      || (!tabs.some(filledButton) && (stickyContainer(node) || tabs.length >= 3));
    if (!isNav) return;
    navTabCount = Math.max(navTabCount, tabs.length);
    const broken = tabs.filter((tab) => {
      const target = String(tab.attrs.target ?? tab.attrs['data-target'] ?? '').trim().replace(/^#+/, '');
      return target && !ids.has(target);
    });
    if (broken.length) {
      yellow.push(`导航条里 ${broken.length} 个 tab 的 target 找不到对应 id，选中态和滚动联动会失效`);
    }
    const noText = tabs.filter((tab) => !String(tab.attrs.text || '').trim());
    if (noText.length) {
      yellow.push(`导航条里 ${noText.length} 个 tab 没写 text 属性：小程序吸顶后宿主靠 text 重绘 Tab，只把文字放在子节点里会拿不到文案`);
    }
  });

  // 全屏 fixed 层会盖住壳层的页脚 / 返回键：宿主已经用 .cms-page 的层叠上下文兜底，
  // 但写成 absolute 或补 z-index: -1 更稳，至少别让下一张卡再靠兜底活着。
  let fullScreenFixed = 0;
  walkTree(root, (node) => {
    const style = computed.get(node);
    if (!style) return;
    if (String(style.values.get('position') || '').toLowerCase() !== 'fixed') return;
    const width = String(style.values.get('width') || '').trim();
    const height = String(style.values.get('height') || '').trim();
    if (width === '100%' && height === '100%') fullScreenFixed += 1;
  });
  if (fullScreenFixed) {
    yellow.push(
      `${fullScreenFixed} 个全屏 fixed 层（宽高 100%）：会盖住壳层页脚和返回键，`
      + '改成 position: absolute（铺满卡片）或补 z-index: -1',
    );
  }

  // 顶部渐隐：壳层滚动时按 tokens.paper 取色画一层，首屏自己铺了背景（图 / 不同底色）
  // 就会打架——米白纸配深绿首屏是灰雾，深色纸配深色首屏是一层闷掉的暗块。
  const immersiveTheme = String((meta && meta.theme) || '').trim() === 'immersive';
  if (!immersiveTheme) {
    const firstBlock = (() => {
      let node = root;
      for (let depth = 0; depth < 3 && node; depth += 1) {
        const next = (node.children || []).filter((child) => child && child.tag !== 'br')[0];
        if (!next) return null;
        if (next.tag !== 'view') return next;
        node = next;
        if (depth >= 1) return node;
      }
      return node;
    })();
    if (firstBlock) {
      const classes = firstBlock.classes || [];
      const style = computed.get(firstBlock);
      const values = (style && style.values) || new Map();
      const background = String(values.get('background') || values.get('background-color') || '').trim();
      const paper = String((meta && meta.tokens && meta.tokens.paper) || '#F5F1E6').trim();
      const norm = (value) => {
        const hex = String(value || '').trim().toLowerCase().replace('#', '');
        return /^[0-9a-f]{3}$/.test(hex) ? hex.split('').map((c) => c + c).join('') : hex;
      };
      const isImageCover = firstBlock.tag === 'image'
        && ['bg', 'hero', 'cover'].some((name) => classes.indexOf(name) !== -1);
      const ownBackground = background && !background.startsWith('rgba(0, 0, 0, 0)') && norm(background) !== norm(paper);
      if (isImageCover || ownBackground) {
        const what = isImageCover ? '是一张铺满的图' : `自己铺了 ${background}（纸色 ${paper}）`;
        yellow.push(
          `首屏${what}：滚动时壳层会按纸色画一层顶部渐隐，压在首屏上会发灰/发闷。`
          + '加 theme: "immersive" 关掉，顶部交给卡片自己',
        );
      }
    }
  }
  if (navTabCount >= 2) {
    info.push(`检测到 ${navTabCount} 个成组的 scroll-to 按钮：宿主会当导航条处理，自动加选中态（默认第一个 + 点击切换 + 滚动跟随），小程序会统一重排并在吸顶后与 TitleBar 合并成一层玻璃；颜色取 tokens.accent/ink/paper`);
  }
  // 顶部安全区是宿主注入的内边距（safe-top 让状态栏、capsule-gutter 让胶囊）：
  // 作者在同一边写得更小会被顶掉，改半天没反应，所以直接提示把留白挪到内层。
  walkTree(root, (node) => {
    const names = node.classes || [];
    if (names.indexOf('safe-top') === -1 && names.indexOf('capsule-gutter') === -1) return;
    const style = computed.get(node);
    if (!style) return;
    if (names.indexOf('safe-top') !== -1 && style.values.has('padding-top')) {
      yellow.push('safe-top 节点自己写了 padding-top：宿主取「你的值」和「状态栏 + 8px」的较大者，写小了会被顶掉。额外留白放到内层容器或 margin 上');
    }
    if (names.indexOf('capsule-gutter') !== -1 && style.values.has('padding-right')) {
      yellow.push('capsule-gutter 节点自己写了 padding-right：宿主取「你的值」和「胶囊宽度 + 8px」的较大者，写小了会被顶掉。额外留白放到内层容器或 margin 上');
    }
  });
  for (const rule of parsedCss.rules) {
    if (!rule.parts.some((part) => part.includes('is-active'))) continue;
    yellow.push(`CSS 里的 .is-active 选中态不会生效：编译器把按钮样式内联，宿主已统一按 token 生成选中态，删掉「${rule.selector}」`);
    break;
  }
  // 卡片是满宽画布：.page 写死 max-width 会在宽屏两侧留出壳层底色，深色卡看起来就是黑边。
  const pageRule = parsedCss.rules.find((rule) => rule.parts.some((part) => Array.isArray(part) && part.length === 1 && part[0] === 'page'));
  for (const rule of parsedCss.rules) {
    if (!rule.parts.some((part) => Array.isArray(part) && part.length === 1 && part[0] === 'page')) continue;
    const maxWidth = rule.declarations.find((decl) => decl.prop === 'max-width');
    if (!maxWidth) continue;
    const value = String(maxWidth.value || '').trim();
    if (/^\d+(?:\.\d+)?px$/i.test(value)) {
      yellow.push(`L${maxWidth.line}: .page 写了 max-width:${value}，会把页面缩窄、两侧留边；卡片要满宽，删掉 max-width（要版心就只给文字区块加 padding）`);
    }
  }
  // 满宽不要靠负 margin：H5 认，小程序渲染端不认——通栏块会退回版心，两侧各露出 20px 黑边。
  // 触发器是「.page 有横向 padding + 某条规则用负横向 margin 抵消」，这正是会坏的那套写法。
  if (pageRule) {
    const padPx = (decl) => {
      const raw = String(decl.value || '').trim();
      const words = raw.split(/\s+/).filter(Boolean);
      const pick = () => {
        const n = parseFloat(words[0]);
        return Number.isFinite(n) ? n : 0;
      };
      if (decl.prop === 'padding') {
        // padding: T R B L —— 2/3 值时水平方向取第二项
        const h = words.length >= 2 ? parseFloat(words[1]) : parseFloat(words[0]);
        return Number.isFinite(h) ? h : 0;
      }
      if (decl.prop === 'padding-left' || decl.prop === 'padding-right') return pick();
      return null;
    };
    let pagePad = 0;
    for (const decl of pageRule.declarations) {
      const px = padPx(decl);
      if (px !== null && px > 0) pagePad = Math.max(pagePad, px);
    }
    if (pagePad > 0) {
      let hit = null;
      let count = 0;
      for (const rule of parsedCss.rules) {
        for (const decl of rule.declarations) {
          if (!/^margin(?:-left|-right)?$/.test(decl.prop)) continue;
          const words = String(decl.value || '').trim().split(/\s+/).filter(Boolean);
          const horizontal = decl.prop === 'margin'
            ? [words[1] ?? words[0], words[3] ?? words[0]]
            : [words[0]];
          if (!horizontal.some((word) => /^-\d/.test(String(word)))) continue;
          count += 1;
          if (!hit) hit = { rule, decl };
          break;
        }
      }
      if (hit) {
        red.push(`L${hit.decl.line}: .page 有 ${pagePad}px 横向 padding，另有 ${count} 处用负横向 margin 抵消（如「${hit.rule.selector}」）。小程序端负边距不生效，通栏块会缩回版心、两侧露出黑边。改成：页面根不写横向 padding，正文包一层 .pad { padding: 0 20px }，通栏块（首屏图 / 导航 / 通栏图 / 通栏行动区）直接作为页面根的 100% 宽子节点。`);
      }
    }
  }
  const deadButtons = buttons.filter((node) => !node.attrs.action && node.classes.some((c) => /btn|cta|button/i.test(c)));
  if (deadButtons.length) {
    yellow.push(`有 ${deadButtons.length} 个 <button> 没有 action，点了不会跳转；加 action + data-*，或改成 markdown 链接`);
  }
  for (const node of actionButtons) {
    const style = computed.get(node);
    const height = heightOf(node, style, computed, options);
    if (height !== null && height < options.minTap) {
      yellow.push(`L${node.line}: 动作按钮高度 ${Math.round(height)}px，小于 ${options.minTap}px 不好点`);
    }
    // 小程序 button 默认 line-height:2.55；固定高度又不写 line-height / flex 居中时，
    // 文字会偏下，看起来“没居中”。这是设计问题，不阻塞编译，只提醒。
    const values = style?.values;
    const label = textOf(node).trim() || String(node.attrs.text || '').trim();
    const opacityVal = values?.get('opacity');
    if (opacityVal !== undefined && Number.parseFloat(opacityVal) === 0 && label) {
      red.push(`L${node.line}: 透明热区按钮（opacity: 0）不要写 text 属性：小程序按压态会把透明度提到 0.7，导致黑字浮出遮挡内容`);
    }
    if (values?.has('height') && label) {
      const display = values.get('display');
      const flex = display === 'flex' || display === 'inline-flex';
      const flexCentered = flex && values.has('align-items') && values.has('justify-content');
      // 继承来的 line-height（常见是 1.7）不等于“垂直居中”；要接近按钮高度才算。
      const rawLineHeight = values.get('line-height');
      const lineHeightPx = rawLineHeight
        ? /px$/i.test(rawLineHeight)
          ? parseFloat(rawLineHeight)
          : parseFloat(rawLineHeight) * style.fontSize
        : null;
      const lineCentered = Number.isFinite(lineHeightPx) && height !== null && Math.abs(lineHeightPx - height) <= 2;
      if (!flexCentered && !lineCentered) {
        yellow.push(`L${node.line}: 按钮写了固定高度但没写同值 line-height 或 flex 居中，小程序里文字会偏下`);
      }
    }
  }
  for (const entry of links) {
    const node = entry.node;
    const style = computed.get(node);
    const height = heightOf(node, style, computed, options);
    const isCta = entry.ancestors.some((ancestor) => ancestor.classes.some((c) => /cta|action|btn|button/i.test(c)))
      || /预约|预订|留座|打电话|拨号|导航|领券|下单|报名|购买|咨询|加微信/.test(textOf(node));
    if (!isCta) continue;
    if (height !== null && height < options.minTap) {
      yellow.push(`L${node.line}: CTA 高度 ${Math.round(height)}px，小于 ${options.minTap}px 不好点`);
    } else if (height === null) {
      yellow.push(`L${node.line}: CTA 没写高度，点到的地方只有文字本身（建议 ≥${options.minTap}px）`);
    }
  }

  // 能力块：文档 / 音频 / 地图 / action
  const DOC_URL = /\.(?:pdf|docx?|xlsx?|pptx?|pages|key)(?:[?#]|$)/i;
  const AUDIO_URL = /\.(?:mp3|m4a|aac|wav|ogg)(?:[?#]|$)/i;
  for (const entry of links) {
    const node = entry.node;
    const href = node.attrs.href || '';
    const label = textOf(node).trim();
    if (DOC_URL.test(href)) {
      if (!/(pdf|文档|文件|下载|大小|\d+(?:\.\d+)?\s*(?:MB|KB))/i.test(label)) {
        yellow.push(`L${node.line}: 文档链接没写类型/大小（用户不知道点下去是下载）：「${clip(label)}」`);
      } else {
        info.push(`文档链接「${clip(label)}」：H5 下载/打开，小程序复制链接`);
      }
    }
    if (AUDIO_URL.test(href)) {
      yellow.push(`L${node.line}: 音频链接（小程序端只会复制；建议做成带封面的视频或在文案里说明）：「${clip(label)}」`);
    }
    if (/maps\.(?:google|apple)|map\.baidu\.com|goo\.gl\/maps/i.test(href)) {
      yellow.push(`L${node.line}: 地图链接建议用高德 URI（uri.amap.com），微信里更稳`);
    }
  }
  const formTags = [];
  walkTree(root, (node) => {
    if (node.tag === 'input' || node.tag === 'switch') formTags.push(node);
  });
  if (formTags.length) {
    yellow.push(`页面有 ${formTags.length} 个 input/switch，但卡片没有表单提交：要收集信息请外链表单或留电话`);
  }

  // 固定宽度溢出（百分比宽度不算固定）
  for (const [node, style] of computed) {
    if (!node.tag || node.tag === 'root') continue;
    const rawWidth = style.values.get('width');
    if (rawWidth && /^\d+(?:\.\d+)?px$/.test(rawWidth.trim())) {
      const widthPx = Number.parseFloat(rawWidth);
      if (widthPx > options.width) red.push(`L${node.line}: 固定宽度 ${Math.round(widthPx)}px 超过屏宽 ${options.width}px，会横向溢出`);
      else if (widthPx > options.width - 24) yellow.push(`L${node.line}: 固定宽度 ${Math.round(widthPx)}px 接近屏宽，检查两边留白`);
    }
    if (node.tag === 'image' && ['aspectFill', 'scaleToFill', 'heightFix'].includes(node.attrs.mode || '') && !style.values.has('height')) {
      yellow.push(`L${node.line}: 图片 mode=${node.attrs.mode} 但没写高度，会按原图尺寸撑开（或改用固定比例框）`);
    }
    if (node.tag === 'image' && node.attrs.mode === 'widthFix' && !style.values.has('height')) {
      yellow.push(`L${node.line}: 图片 mode=widthFix 且没有预留高度，进入视口时才解码量高；长页跳转落点会闪一下，改用固定比例框或固定高度 + aspectFill`);
    }
    if (node.tag === 'video' && !style.values.has('height')) {
      yellow.push(`L${node.line}: 视频没写高度，可能显示成 0 高或按原尺寸撑开`);
    }
  }

  // 结构
  const page = findPage(root);
  const depth = treeDepth(root);
  if (depth > 12) yellow.push(`标签嵌套 ${depth} 层，小程序递归渲染会慢，用 flex/grid 拍平一点`);
  const nodeTotal = countNodes(root);
  if (nodeTotal > 300) yellow.push(`节点 ${nodeTotal} 个，接近小程序 setData 的压力区，考虑精简`);
  if (source.md.length > 60000 || css.length > 60000) yellow.push('源码超过 60KB，编译和加载都会变慢，考虑拆分或精简 CSS');
  const sections = page ? page.children.filter((child) => child.tag !== 'text' || child.classes.some((c) => /section|block|card/i.test(c))) : [];
  if (sections.length && sections.length < 3) yellow.push(`页面只有 ${sections.length} 个区块，传单通常至少 3 个（首屏/关键信息/行动）`);
  if (sections.length > 9) yellow.push(`页面有 ${sections.length} 个区块，超过 9 个在手机上会太长`);

  // 颜色、字号、圆角、字体
  const palette = collectPalette(parsedCss, tokens, computed);
  const chromatic = palette.filter((c) => lch(c.color).C > 0.05);
  if (chromatic.length > 5) yellow.push(`有 ${chromatic.length} 个有彩色（${chromatic.slice(0, 5).map((c) => c.hex).join(' ')}），超过 5 个会乱`);
  const contentSizes = [...sizes].filter((s) => s >= 9 && s <= 60);
  if (contentSizes.length > 6) yellow.push(`有 ${contentSizes.length} 档字号（${contentSizes.sort((a, b) => a - b).join('/')}px），超过 6 档层级会贬值`);
  const radii = collectValues(parsedCss, 'border-radius');
  if (radii.size > 3) yellow.push(`圆角有 ${radii.size} 种（${[...radii].join(' / ')}），统一成 1-2 种`);
  const textFamilies = [...fontFamilies].filter((f) => !/mono|courier|menlo|consolas|monospace/i.test(f));
  if (textFamilies.length > 2) yellow.push(`用了 ${textFamilies.length} 个非等宽字体族（${textFamilies.join(' / ')}），中文最多 2 个`);

  // ---- 质感闸门（G1-G6，全部只给提示，永不进红灯；口径见 references/quality-gate.md）----
  const allSizes = [...sizes];
  const maxFont = allSizes.length ? Math.max(...allSizes) : 0;
  const bodyCount = new Map();
  for (const item of texts) {
    if (cjkCount(item.text) < 8) continue;
    const style = computed.get(item.node) || (item.node.md ? computed.get(item.ancestors[item.ancestors.length - 1]) : null);
    const px = Number.parseFloat(styleValue(item, style, 'font-size', 16));
    if (Number.isFinite(px)) bodyCount.set(px, (bodyCount.get(px) || 0) + 1);
  }
  let bodyFont = 0;
  let bodyHits = 0;
  for (const [px, hits] of bodyCount) {
    if (hits > bodyHits || (hits === bodyHits && px < bodyFont)) { bodyFont = px; bodyHits = hits; }
  }
  if (maxFont && bodyFont && maxFont / bodyFont < 2) {
    yellow.push(`质感 G1：最大字号 ${maxFont}px ÷ 正文 ${bodyFont}px = ${(maxFont / bodyFont).toFixed(2)}，不到 2 倍——标题和正文分不出主次（craft.md §4）`);
  }
  if (contentSizes.length && contentSizes.length < 3) {
    info.push(`质感 G2：全页只有 ${contentSizes.length} 档字号，缺中间层级（小标签 / 副标 / 数字）`);
  }

  let imageCount = 0;
  let tallImageCount = 0;
  const imageHeights = new Set();
  const gradientNodes = new Set();
  for (const [node, style] of computed) {
    if (node.tag === 'image') {
      imageCount += 1;
      if (style.height) {
        imageHeights.add(Math.round(style.height));
        if (style.height >= 100) tallImageCount += 1;
      }
    }
    const bgImage = style.values.get('background-image') || '';
    const bgShort = style.values.get('background') || '';
    if (/gradient/i.test(bgImage) || /gradient/i.test(bgShort)) gradientNodes.add(node);
  }

  const tallHeights = [...imageHeights].filter((h) => h >= 100);
  if (tallHeights.length >= 4) {
    const span = Math.max(...tallHeights) - Math.min(...tallHeights);
    if (span >= 100) info.push(`质感 G3：图片高度有 ${tallHeights.length} 种（${tallHeights.join('/')}px），像临时值堆出来的；固定成 2-3 种（craft.md C03/C10）`);
  }
  if (tallImageCount >= 4 && tallHeights.length === 1) {
    info.push(`质感 G3：${tallImageCount} 张内容图全是 ${tallHeights[0]}px 高，图墙会有复制感`);
  }

  const gapValues = new Set();
  for (const rule of parsedCss.rules) {
    for (const decl of rule.declarations) {
      if (!/^(margin|padding)-(top|bottom)$/.test(decl.prop)) continue;
      const px = Number.parseFloat(decl.value);
      if (Number.isFinite(px) && px >= 32) gapValues.add(Math.round(px));
    }
  }
  if (sections.length >= 3 && gapValues.size === 1) {
    yellow.push(`质感 G4：全页区块间距只有 ${[...gapValues][0]}px 一种值，节奏是一条直线——留一处断点（craft.md C09）`);
  }

  if (imageCount === 0 && maxFont && maxFont < 36) {
    yellow.push(`质感 G5：没有图片，最大字号只有 ${maxFont}px——纯文字排版没有视觉锚点，要么给图，要么放大字（≥36px）`);
  }

  let unmasked = 0;
  for (const [node, style] of computed) {
    if (node.tag !== 'image') continue;
    const parent = style.ancestors[style.ancestors.length - 1];
    if (!parent) continue;
    const siblings = parent.children || [];
    const hasAbsText = siblings.some((child) => {
      const childStyle = computed.get(child);
      if (!childStyle || childStyle.values.get('position') !== 'absolute') return false;
      return child.tag === 'text' || (child.children || []).some((grand) => grand.tag === 'text');
    });
    if (!hasAbsText) continue;
    const hasMask = gradientNodes.has(parent) || siblings.some((child) => gradientNodes.has(child));
    if (!hasMask) unmasked += 1;
  }
  if (unmasked) {
    yellow.push(`质感 G6：${unmasked} 处文字压在图上却没有渐变遮罩——深色遮罩配深色字 lint 查不出来，补一层 linear-gradient（craft.md Q01）`);
  }

  // slop：模板装饰
  const upperLabels = texts.filter((item) => {
    const value = item.text;
    const latin = value.replace(/[^A-Za-z]/g, '');
    return latin.length >= 3 && latin === latin.toUpperCase() && cjkCount(value) === 0;
  });
  if (upperLabels.length >= 3) yellow.push(`全大写英文小标签 ${upperLabels.length} 个（${upperLabels.slice(0, 3).map((i) => clip(i.text, 16)).join(' / ')}），是模板装饰`);

  const dotCount = texts.reduce((sum, item) => sum + (item.text.match(/\s·\s/g) || []).length, 0);
  if (dotCount >= 2) yellow.push(`「A · B · C」中点连接 ${dotCount} 处`);
  const numbered = texts.filter((item) => /^0\d$/.test(item.text));
  if (numbered.length >= 3) yellow.push(`${numbered.length} 处 01/02 编号——内容真是序列吗？`);
  const arrows = texts.filter((item) => /→\s*$/.test(item.text));
  if (arrows.length >= 2) yellow.push(`${arrows.length} 处文字尾巴加「→」`);

  const emojis = texts.filter((item) => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(item.text));
  if (emojis.length) yellow.push(`有 ${emojis.length} 处 emoji（除非品牌本身用，否则去掉）`);

  const cardSignatures = new Map();
  for (const [node, style] of computed) {
    if (!node.tag) continue;
    const radius = style.values.get('border-radius') || style.values.get('border-top-left-radius');
    const shadow = style.values.get('box-shadow');
    if (radius && shadow && shadow !== 'none') {
      const signature = `${radius}|${shadow}`;
      cardSignatures.set(signature, (cardSignatures.get(signature) || 0) + 1);
    }
  }
  const kit = Math.max(0, ...cardSignatures.values());
  if (kit >= 4) yellow.push(`同一圆角+阴影的卡片出现 ${kit} 次（卡片套件），至少让一张通栏或去掉卡片`);

  // G7：纯圆角边框白框堆叠过多（没有 shadow 但满屏都是圆角边框卡），提示改用 1px 细线排版或插入深浅通栏翻页带
  const boxSignatures = new Map();
  for (const [node, style] of computed) {
    if (!node.tag) continue;
    const radius = parseFloat(style.values.get('border-radius') || style.values.get('border-top-left-radius') || '0') || 0;
    if (radius < 8 || radius >= 90) continue;
    const hasBorder = Boolean(
      style.values.get('border')
      || style.values.get('border-top-width')
      || style.values.get('border-color'),
    );
    const bgHex = style.bg ? style.bg.hex : '';
    if (hasBorder && bgHex) {
      const sig = `${Math.round(radius)}|${bgHex}`;
      boxSignatures.set(sig, (boxSignatures.get(sig) || 0) + 1);
    }
  }
  const boxSoup = Math.max(0, ...boxSignatures.values());
  if (boxSoup >= 6) {
    yellow.push(`质感 G7：同款圆角边框卡片连续出现 ${boxSoup} 次，容易显“表单列表味”；建议拆掉部分外框改用 1px 细线排版，或插入一处深浅通栏宣言翻页带（component-recipes.md）`);
  }

  const gradients = collectValues(parsedCss, 'background-image');
  if (gradients.size) {
    info.push(`用了渐变（${[...gradients].length} 处），确认不是大面积装饰`);
    for (const value of gradients) {
      const colors = (value.match(/#[0-9a-fA-F]{6}/g) || []).map(parseColor).filter(Boolean);
      for (const color of colors) {
        const { C, H } = lch(color);
        if (C > 0.12 && H > 250 && H < 300) yellow.push(`紫/蓝紫渐变（${color.hex}）是上一代 AI 味，换一个从题材里取的色`);
      }
    }
  }

  const singleSideBorders = collectValues(parsedCss, 'border-left').size + collectValues(parsedCss, 'border-right').size;
  if (singleSideBorders) info.push('有单边描边：确认是分隔线而不是「圆角卡片左侧彩条」的 AI 卡片签名');

  // 信息完整性
  const allText = texts.map((t) => t.text).join('\n');
  if (/WiFi|Wi-Fi|无线|密码/i.test(allText)) {
    for (const item of texts) {
      const value = item.text.trim();
      if (!/^[A-Za-z][A-Za-z0-9_@.-]{5,31}$/.test(value)) continue;
      if (!/\d/.test(value)) continue;
      const selectable = item.node.attrs && item.node.attrs['user-select'] !== undefined;
      if (!selectable) yellow.push(`L${item.node.line}: 看起来是 WiFi 密码「${value}」，加 user-select 让用户长按复制`);
    }
  }
  if (!tappable.length) {
    // 已在上面报红
  }
  if (!/市|区|路|街|号|栋|层|巷|广场|中心|园区/.test(allText)) yellow.push('页面上没找到地址/地点信息（传单通常需要）');
  if (!/营业|点—|:00|—\d|周[一二三四五六日]/.test(allText)) info.push('没找到时间信息（营业/活动时间，有就补，没有不用编）');
  if (!/电话|tel:|\d{7,}/.test(allText)) info.push('没找到电话（有就补）');
  if (!/¥|元|免费|免票|不收/.test(allText)) info.push('没找到价格/门槛（涉及消费的传单建议给一个价格锚点或写「免费」）');

  // strict 设计闸门：只在新卡 `--design-strict` 下运行；老卡默认行为不变。
  if (options.designStrict) {
    if (!source.design || !source.design.trim()) {
      red.push('strict P0：同目录缺少 design.md（设计契约）。先按 references/design-contract.md 写契约，再写页面；不要建空文件糊弄');
    } else if (source.design.trim().length < 200) {
      red.push('strict P0：design.md 太短（不足 200 字），按 references/design-contract.md 写清定位骨架、色角色、排版节奏与安全区禁项');
    }
    red.push(...strictDesignFindings({
      tokens,
      parsedCss,
      computed,
      texts,
      css,
      gradients,
      emojis,
      cardKit: kit,
      allText,
    }));
  }

  // 指纹
  const fingerprint = buildFingerprint({ root, page, computed, palette, sizes, fontFamilies, sections });

  return {
    red: dedupe(red),
    yellow: dedupe(yellow),
    info: dedupe(info),
    look: describeLook(fingerprint, palette),
    fingerprint,
    meta,
    stats: {
      sections: sections.length,
      texts: texts.length,
      sizes: [...sizes].sort((a, b) => a - b),
      colors: palette.length,
    },
  };
}

function styleValue(item, style, prop, fallback) {
  if (style && style.values.has(prop)) return style.values.get(prop);
  // md 节点没有自己的 class 时，退到父元素的继承值
  return fallback;
}

function heightOf(node, style, computed, options) {
  if (style && style.values.has('height')) {
    const px = lengthToPx(style.values.get('height'), options);
    if (px !== null) return px;
  }
  if (style) {
    const paddingTop = lengthToPx(style.values.get('padding-top') || style.values.get('padding'), options) || 0;
    const paddingBottom = lengthToPx(style.values.get('padding-bottom') || style.values.get('padding'), options) || 0;
    const fontSize = style.fontSize || 16;
    const lineHeight = Number(style.values.get('line-height')) || 1.4;
    return paddingTop + paddingBottom + fontSize * lineHeight;
  }
  return null;
}

function pagePadding(root, computed) {
  const page = findPage(root);
  if (!page) return 0;
  const style = computed.get(page);
  if (!style) return 0;
  const padding = style.values.get('padding');
  if (padding) {
    const parts = padding.split(/\s+/);
    const left = parts[3] ?? parts[1] ?? parts[0] ?? '0';
    const right = parts[1] ?? parts[0] ?? '0';
    return (parseFloat(left) || 0) + (parseFloat(right) || 0);
  }
  return (parseFloat(style.values.get('padding-left') || '0') || 0) + (parseFloat(style.values.get('padding-right') || '0') || 0);
}

function findPage(root) {
  let found = null;
  walkTree(root, (node) => {
    if (!found && node.classes.includes('page')) found = node;
  });
  return found || (root.children.length === 1 ? root.children[0] : null);
}

function walkTree(node, visit) {
  visit(node);
  for (const child of node.children) walkTree(child, visit);
}

function textOf(node) {
  if (node.text) return node.text;
  return (node.children || []).map(textOf).join('');
}

function treeDepth(node) {
  if (!node.children.length) return 1;
  return 1 + Math.max(...node.children.map(treeDepth));
}

function countNodes(node) {
  return 1 + node.children.reduce((sum, child) => sum + countNodes(child), 0);
}

function collectValues(parsedCss, prop) {
  const out = new Set();
  for (const rule of parsedCss.rules) {
    for (const decl of rule.declarations) if (decl.prop === prop) out.add(decl.value.trim());
  }
  return out;
}

function collectPalette(parsedCss, tokens, computed) {
  const counts = new Map();
  const add = (value, weight = 1) => {
    const color = parseColor(value);
    if (!color || color.a < 0.3) return;
    const key = color.hex;
    const entry = counts.get(key) || { color, hex: color.hex, weight: 0 };
    entry.weight += weight;
    counts.set(key, entry);
  };
  for (const key of ['brand', 'ink', 'paper', 'accent']) if (tokens[key]) add(String(tokens[key]), 3);
  for (const rule of parsedCss.rules) {
    for (const decl of rule.declarations) {
      if (!/color|background|border/.test(decl.prop)) continue;
      const colors = decl.value.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)/g) || [];
      for (const value of colors) add(value, 1);
    }
  }
  for (const style of computed.values()) {
    if (style.color) add(style.color.hex, 2);
    if (style.bg) add(style.bg.hex, 1);
  }
  return [...counts.values()].sort((a, b) => b.weight - a.weight);
}

function buildFingerprint({ root, page, computed, palette, sizes, fontFamilies, sections }) {
  const pageStyle = page ? computed.get(page) : null;
  const bg = pageStyle && pageStyle.bg ? pageStyle.bg : null;
  const layoutKids = page ? page.children.map((child) => describeChild(child, computed)) : [];
  const displayFont = displayFontOf(computed);
  return {
    bg: bg ? bg.hex : null,
    bgClass: bg ? bgClass(bg) : '未知',
    displayFont,
    serif: /song|serif|georgia|times|garamond|mincho|宋|明朝/i.test(displayFont || ''),
    palette: palette.slice(0, 6).map((c) => ({ hex: c.hex, weight: c.weight, oklab: oklab(c.color) })),
    sizes: [...sizes].sort((a, b) => a - b),
    fonts: [...fontFamilies],
    skeleton: layoutKids.join(' > '),
    sections: sections.length,
  };
}

function describeChild(node, computed) {
  const flags = [];
  let hasImage = false;
  let hasLink = false;
  let hasPrice = false;
  let bigType = false;
  let hasGrid = false;
  walkTree(node, (child) => {
    if (child.tag === 'image') hasImage = true;
    if (child.tag === 'a') hasLink = true;
    if (child.text && /¥|\d+\s*元/.test(child.text)) hasPrice = true;
    const style = computed && computed.get(child);
    if (style) {
      if ((style.fontSize || 0) >= 30) bigType = true;
      if ((style.values.get('display') || '') === 'grid') hasGrid = true;
    }
  });
  if (hasImage) flags.push('M');
  if (bigType) flags.push('B');
  if (hasPrice) flags.push('L');
  if (hasGrid) flags.push('G');
  if (hasLink) flags.push('C');
  return flags.length ? flags.join('') : 'T';
}

function displayFontOf(computed) {
  let best = null;
  for (const [node, style] of computed) {
    if (!node.tag || node.tag === 'root') continue;
    if (!node.text && !(node.children || []).length) continue;
    const size = style.fontSize || 0;
    if (!best || size > best.size) best = { size, font: style.values.get('font-family') || '' };
  }
  return best ? best.font.split(',')[0].replace(/["']/g, '').trim() : null;
}

function bgClass(color) {
  const { L, C, H } = lch(color);
  if (L > 0.9) {
    if (C < 0.008) return '浅·中性白';
    return H >= 40 && H <= 110 ? '浅·暖纸' : '浅·有色';
  }
  if (L < 0.3) return C < 0.04 ? '深·近黑' : '深·有色';
  return C > 0.05 ? '中明度·有色' : '中明度·灰';
}

function styleFamily(fp) {
  const families = [];
  const bgColor = fp.bg ? parseColor(fp.bg) : null;
  const L = bgColor ? lch(bgColor).L : 1;
  const warmPaper = fp.bgClass === '浅·暖纸';
  if (warmPaper && fp.serif) families.push('暖纸衬线');
  if (L < 0.3) families.push('深底单点缀');
  if (fp.sizes.length && fp.sizes[fp.sizes.length - 1] >= 36 && fp.palette.length <= 3) families.push('大字宣言');
  return families;
}

function describeLook(fp, palette) {
  const accents = palette.filter((c) => lch(c.color).C > 0.06).slice(0, 2).map((c) => c.hex);
  return `${fp.bgClass}底 ${fp.bg || '?'}，${fp.serif ? '衬线' : '无衬线'}标题（${fp.displayFont || '?'}），字号 ${fp.sizes.join('/')}px` + (accents.length ? `，主色 ${accents.join('/')}` : '');
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((item) => {
    if (seen.has(item)) return false;
    seen.add(item);
    return true;
  });
}

function clip(text, n = 18) {
  return text.length > n ? `${text.slice(0, n)}…` : text;
}

// ---------------------------------------------------------------------------
// compare / ledger
// ---------------------------------------------------------------------------

function paletteDistance(a, b) {
  const chromatic = (entry) => entry.palette.filter((c) => Math.hypot(c.oklab[1], c.oklab[2]) > 0.045);
  const pa = chromatic(a);
  const pb = chromatic(b);
  if (!pa.length || !pb.length) return pa.length === pb.length ? 0.5 : 1;
  const one = (x, y) => {
    let total = 0;
    let weight = 0;
    for (const c of x) {
      let best = 1;
      for (const d of y) best = Math.min(best, Math.hypot(c.oklab[0] - d.oklab[0], c.oklab[1] - d.oklab[1], c.oklab[2] - d.oklab[2]));
      total += best * c.weight;
      weight += c.weight;
    }
    return weight ? total / weight : 1;
  };
  return (one(pa, pb) + one(pb, pa)) / 2;
}

function comparePages(entries) {
  const lines = [];
  let clashes = 0;
  const labels = entries.map((entry) => {
    const base = path.basename(entry.path);
    const parent = path.basename(path.dirname(entry.path));
    return hasUsefulParent(parent) ? `${parent}/${base}` : base;
  });
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i].analysis.fingerprint;
      const b = entries[j].analysis.fingerprint;
      const distance = paletteDistance(a, b);
      const hits = [];
      if (distance < 0.055) hits.push(`主色板几乎相同（距离 ${distance.toFixed(3)}）`);
      if (a.skeleton === b.skeleton) hits.push(`骨架相同（${a.skeleton}）`);
      if (a.bgClass === b.bgClass && a.serif === b.serif && (a.displayFont || '') === (b.displayFont || '')) {
        hits.push(`同一底色类+同一标题字体（${a.bgClass}、${a.displayFont}）`);
      }
      lines.push({ a: entries[i].path, b: entries[j].path, labelA: labels[i], labelB: labels[j], distance: Number(distance.toFixed(3)), hits });
      if (hits.length) clashes += 1;
    }
  }
  const familySets = entries.map((e) => new Set(styleFamily(e.analysis.fingerprint)));
  let shared = null;
  if (familySets.length >= 3) {
    shared = [...familySets[0]].filter((f) => familySets.every((s) => s.has(f)));
  }
  return { lines, clashes, shared, labels };
}

function hasUsefulParent(name) {
  return Boolean(name) && name !== '.' && name !== 'templates';
}

function ledgerRows() {
  try {
    const text = fs.readFileSync(LEDGER_FILE, 'utf8');
    return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function ledgerSummary(rows) {
  if (!rows.length) return `外观账本是空的（${LEDGER_FILE}）。交付后记一笔，下次才知道要避开什么。`;
  const lines = [`最近 ${rows.length} 个交付的样子（新项目主动避开反复出现的那几样）：`];
  for (const row of rows) lines.push(`  ${row.date} ${row.project}：${row.look}${row.note ? `　// ${row.note}` : ''}`);
  const tally = {};
  for (const row of rows) {
    for (const key of [row.bgClass, row.family, row.displayFont ? `字体 ${row.displayFont}` : null]) {
      if (key) tally[key] = (tally[key] || 0) + 1;
    }
  }
  const repeated = Object.entries(tally).filter(([, n]) => n >= Math.max(2, rows.length * 0.5)).sort((a, b) => b[1] - a[1]);
  if (repeated.length) lines.push(`反复出现：${repeated.map(([k, n]) => `${k} ${n}/${rows.length}`).join('、')}——这次至少有一个方向别再落在这里`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 命令行
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const options = { ...DEFAULT_OPTIONS, json: false, css: '', cssDir: '', project: '', note: '', last: 8, design: '' };
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--json') options.json = true;
    else if (token === '--design-strict') options.designStrict = true;
    else if (token === '--allow-card-ref') options.allowCardRef = true;
    else if (token === '--design') options.design = argv[++i] || '';
    else if (token === '--css') options.css = argv[++i] || '';
    else if (token === '--css-dir') options.cssDir = argv[++i] || '';
    else if (token === '--project') options.project = argv[++i] || '';
    else if (token === '--note') options.note = argv[++i] || '';
    else if (token === '--last') options.last = Number(argv[++i]) || 8;
    else if (token === '--min-body') options.minBody = Number(argv[++i]) || options.minBody;
    else if (token === '--min-label') options.minLabel = Number(argv[++i]) || options.minLabel;
    else if (token === '--min-tap') options.minTap = Number(argv[++i]) || options.minTap;
    else if (token === '--width') options.width = Number(argv[++i]) || options.width;
    else if (token === '--help' || token === '-h') options.help = true;
    else if (token.startsWith('--')) throw new Error(`未知参数：${token}`);
    else positionals.push(token);
  }
  return { options, positionals };
}

function loadSource(mdPath, cssPath, designPath = '') {
  let mdFile = mdPath;
  let cssFile = cssPath;
  if (fs.existsSync(mdFile) && fs.statSync(mdFile).isDirectory()) {
    const dir = mdFile;
    mdFile = path.join(dir, 'page.md');
    cssFile = cssFile || path.join(dir, 'style.css');
  }
  if (!fs.existsSync(mdFile)) throw new Error(`找不到文件：${mdFile}`);
  const md = fs.readFileSync(mdFile, 'utf8');
  if (!cssFile) {
    const candidates = [`${mdFile.replace(/\.md$/, '')}.css`, path.join(path.dirname(mdFile), 'style.css')];
    cssFile = candidates.find((p) => fs.existsSync(p)) || '';
  }
  if (cssFile && !fs.existsSync(cssFile)) throw new Error(`找不到 CSS 文件：${cssFile}`);
  // design.md 是 strict 模式的契约文件；同目录自动发现（支持 <name>.page.md 配对 <name>.design.md），也允许 --design 显式指定。
  const stemDesign = /\.page\.md$/i.test(mdFile) ? mdFile.replace(/\.page\.md$/i, '.design.md') : '';
  const designCandidate = designPath
    || (stemDesign && fs.existsSync(stemDesign) ? stemDesign : path.join(path.dirname(mdFile), 'design.md'));
  const design = fs.existsSync(designCandidate) ? fs.readFileSync(designCandidate, 'utf8') : '';
  return { path: mdFile, md, css: cssFile ? fs.readFileSync(cssFile, 'utf8') : '', design };
}

function printReport(result, options) {
  const out = [];
  out.push(`\n■ ${result.path}`);
  if (options.designStrict) out.push('  模式：design-strict（设计契约 + P0 硬失败）');
  out.push(`  样子：${result.look}`);
  for (const item of result.red) out.push(`  🔴 ${item}`);
  for (const item of result.yellow) out.push(`  🟡 ${item}`);
  for (const item of result.info) out.push(`  ℹ️  ${item}`);
  if (!result.red.length && !result.yellow.length) out.push('  ✓ 没有红灯，也没有模板装饰');
  if (result.red.length) out.push(`\n→ ${result.red.length} 个红灯必须修；黄灯 ${result.yellow.length} 个，按这次方向判断。`);
  else out.push(`\n→ 红灯清零。黄灯 ${result.yellow.length} 个是设计动作，不需要就删掉那个结构。`);
  return out.join('\n');
}

function main(argv) {
  const { options, positionals } = parseArgs(argv);
  const command = positionals.shift() || 'check';
  if (options.help || command === 'help') {
    console.log(USAGE);
    return 0;
  }
  if (command === 'check') {
    if (!positionals.length) throw new Error('用法：card-lint check <page.md> [--css <file>]');
    const results = [];
    for (const file of positionals) {
      const source = loadSource(file, options.css, options.design);
      results.push({ path: source.path, ...analyze(source, options) });
    }
    if (options.json) {
      console.log(JSON.stringify(results, null, 2));
    } else {
      for (const result of results) console.log(printReport(result, options));
    }
    return results.some((r) => r.red.length) ? 1 : 0;
  }
  if (command === 'compare') {
    if (positionals.length < 2) throw new Error('用法：card-lint compare <a.md> <b.md> [<c.md>]');
    const entries = positionals.map((file) => {
      const source = loadSource(file, options.css || cssFor(file, options.cssDir));
      return { path: source.path, analysis: analyze(source, options) };
    });
    const { lines, clashes, shared, labels } = comparePages(entries);
    if (options.json) {
      console.log(JSON.stringify({ entries: entries.map((e, i) => ({ path: e.path, label: labels[i], fingerprint: e.analysis.fingerprint, look: e.analysis.look })), pairs: lines, sharedFamilies: shared }, null, 2));
    } else {
      console.log('\n三个方向的外观：');
      entries.forEach((entry, i) => console.log(`  ${labels[i]}：${entry.analysis.look}`));
      for (const line of lines) {
        const hit = line.hits.length ? ` → 撞了：${line.hits.join('；')}` : '';
        console.log(`  ${line.labelA} ↔ ${line.labelB}：主色板距离 ${line.distance}${hit}`);
      }
      if (shared && shared.length) console.log(`  🟡 三版落在同一个外观家族（${shared.join('、')}）——至少换掉一个`);
      console.log(clashes ? '  → 撞了的这版回方向卡重做：换骨架或换来源，不是换颜色' : '  ✓ 方向之间拉开了');
    }
    return clashes ? 1 : 0;
  }
  if (command === 'ledger') {
    const action = positionals.shift() || 'list';
    if (action === 'add') {
      const file = positionals.shift();
      if (!file) throw new Error('用法：card-lint ledger add <page.md> --project 店名');
      if (!options.project) throw new Error('ledger add 需要 --project');
      const source = loadSource(file, options.css);
      const analysis = analyze(source, options);
      const fp = analysis.fingerprint;
      const row = {
        date: new Date().toISOString().slice(0, 10),
        project: options.project,
        file: path.resolve(source.path),
        note: options.note || '',
        look: analysis.look,
        bg: fp.bg,
        bgClass: fp.bgClass,
        displayFont: fp.displayFont,
        serif: fp.serif,
        family: styleFamily(fp).join('+') || '中性',
        sizes: fp.sizes,
        skeleton: fp.skeleton,
      };
      fs.mkdirSync(path.dirname(LEDGER_FILE), { recursive: true });
      fs.appendFileSync(LEDGER_FILE, `${JSON.stringify(row)}\n`, 'utf8');
      console.log(`已记账 → ${LEDGER_FILE}\n  ${row.project}：${row.look}`);
      return 0;
    }
    const rows = ledgerRows().slice(-options.last);
    if (options.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(ledgerSummary(rows));
    return 0;
  }
  throw new Error(`未知命令：${command}\n${USAGE}`);
}

function cssFor(file, dir) {
  if (!dir) return '';
  const base = path.basename(file, '.md');
  const candidate = path.join(dir, `${base}.css`);
  return fs.existsSync(candidate) ? candidate : '';
}

const USAGE = `card-lint — 卡片页面体检（零依赖）

  check <page.md> [--css <file>] [--json] [--min-body 14] [--min-label 12] [--min-tap 44] [--allow-card-ref]
  check <page.md> --design-strict [--design <design.md>] [--allow-card-ref]
     检查方言（会 422 的写法）、可读性（字号/对比度/触控）、设计动作（模板装饰/档位/CTA）。
     --design-strict 追加新卡 P0 反 AI 味检查，并要求同目录 design.md 设计契约。
     只给 .md 时会自动找同名 .css 或同目录 style.css。

  compare <a.md> <b.md> [<c.md>] [--css-dir <dir>] [--json]
     三方向撞没撞：色板距离、骨架、底色类+标题字体。

  ledger [list] [--last 8] [--json]
  ledger add <page.md> --project <名字> [--note "方向：店刊"]
     外观账本存在 ~/.houxue-card/design-ledger.jsonl（CARD_DATA_DIR 可改）。

退出码：有红灯为 1，否则 0。`;

// `install.mjs --link` 装出来的是 junction/symlink：Node 把 import.meta.url 解析到真实路径，
// process.argv[1] 却仍是链接路径。两边都 realpath 再比较，否则 CLI 会静默退出。
const isMain = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const self = fileURLToPath(import.meta.url);
    return fs.realpathSync(path.resolve(entry)) === fs.realpathSync(self);
  } catch {
    try {
      return path.resolve(entry) === fileURLToPath(import.meta.url);
    } catch {
      return false;
    }
  }
})();

if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (cause) {
    console.error(`card-lint: ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 2;
  }
}

export {
  analyze,
  comparePages,
  loadSource,
  parseCss,
  parseFrontMatter,
  extractFence,
  parseTemplate,
  validateValue,
  DEFAULT_OPTIONS,
  demoAssetIds as DEMO_ASSET_IDS,
};
