#!/usr/bin/env node
/**
 * local-preview — 不连服务端的本地预览（沙箱 / 离线 / 无账号时用）
 *
 * 输入一份 page.md（+ page.css），输出一个可以在浏览器里直接打开的单文件 HTML：
 * 页面结构、CSS、token、常见轻交互（电话 / 地图 / WiFi / 复制 / 文档 / 锚点 / FAQ）都在本地跑，
 * 不需要 login，也不需要网络。
 *
 * 它不是线上 H5 的替代品：不做发布、不读草稿、不注入 H5 运行时的吸顶 Tab 选中态。
 * 用途只有一个——在「拿不到账号」的环境里也能先看到页面、先改设计，而不是卡在第一步。
 *
 * 用法：
 *   node scripts/local-preview.mjs page.md [--css page.css] [--out preview.html] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseFrontMatter, extractFence, parseTemplate } from './card-lint.mjs';

const VERSION = '1.7.0';
const TOKEN_KEYS = {
  brand: '--token-brand',
  ink: '--token-ink',
  paper: '--token-paper',
  accent: '--token-accent',
  borderRadius: '--token-border-radius',
};
const COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function fail(message, code = 2) {
  const error = new Error(message);
  error.exitCode = code;
  throw error;
}

function parseArgs(argv) {
  const options = { md: null, css: null, out: null, json: false, cardLinks: null, allowCardRef: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--css') options.css = argv[++i];
    else if (arg === '--out' || arg === '-o') options.out = argv[++i];
    else if (arg === '--card-links') options.cardLinks = argv[++i];
    else if (arg === '--allow-card-ref') options.allowCardRef = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('-')) fail(`不认识的参数：${arg}`, 2);
    else if (!options.md) options.md = arg;
    else fail(`多给了一个文件：${arg}`, 2);
  }
  return options;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 只放行预览需要的协议；页面源码已经过 card-lint，这里再挡一层。 */
function safeUrl(value, { allowFile = false } = {}) {
  const url = String(value || '').trim();
  if (!url) return '';
  if (/^(?:https?:|tel:|mailto:)/i.test(url)) return url;
  if (allowFile && url.startsWith('file:')) return url;
  if (allowFile && !/^[a-z][a-z0-9+.-]*:/i.test(url)) return url; // 相对路径，由调用方转 file URL
  return '';
}

function classOf(node, extra = '') {
  return [extra, ...node.classes].filter(Boolean).join(' ');
}

function attrsOf(node, allowed) {
  const out = [];
  for (const [name, value] of Object.entries(node.attrs)) {
    if (!allowed.includes(name)) continue;
    out.push(`${name}="${escapeHtml(value)}"`);
  }
  return out.length ? ` ${out.join(' ')}` : '';
}

function renderChildren(node, context) {
  return node.children.map((child) => renderNode(child, context)).join('');
}

function renderMarkdown(node) {
  if (node.text !== null) return escapeHtml(node.text);
  const cls = node.classes.join(' ');
  switch (node.tag) {
    case 'h1':
    case 'h2':
    case 'h3':
      return `<${node.tag} class="${cls}">${renderChildren(node)}</${node.tag}>`;
    case 'ul':
      return `<ul class="${cls}">${renderChildren(node)}</ul>`;
    case 'li':
      return `<li class="${cls}">${renderChildren(node)}</li>`;
    case 'p':
      return `<p class="${cls}">${renderChildren(node)}</p>`;
    case 'a': {
      const href = safeUrl(node.attrs.href);
      const text = renderChildren(node);
      return href
        ? `<a class="${cls}" href="${escapeHtml(href)}">${text}</a>`
        : `<span class="${cls}">${text}</span>`;
    }
    default:
      return renderChildren(node);
  }
}

function renderText(node) {
  const text = node.text ?? renderChildren(node);
  const cls = classOf(node, 'text');
  // <text> 在卡片里通常写成 display:block 的段落；保持 span + class，交给 page.css 决定。
  return `<span class="${cls}"${attrsOf(node, ['id', 'user-select'])}>${escapeHtml(text)}</span>`;
}

function renderImage(node, context) {
  const raw = node.attrs.src || '';
  let src = safeUrl(raw, { allowFile: true });
  if (src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith('/a/')) {
    src = pathToFileURL(path.resolve(context.mdDir, src)).href;
  }
  if (!src && /^\/a\//.test(raw)) src = raw; // 线上素材，本地打不开属于预期
  const mode = node.attrs.mode || 'scaleToFill';
  const fit = { scaleToFill: 'fill', aspectFit: 'contain', aspectFill: 'cover', widthFix: 'none', heightFix: 'none' }[mode] || 'fill';
  const lazy = node.attrs['lazy-load'] === 'false' ? '' : ' loading="lazy"';
  const extra = [
    `src="${escapeHtml(src)}"`,
    `alt="${escapeHtml(node.attrs.alt || '')}"`,
    'decoding="async"',
    `data-mode="${escapeHtml(mode)}"`,
    `style="object-fit:${fit}"`,
  ].join(' ');
  return `<img class="${classOf(node, 'image')}"${lazy} ${extra}>`;
}

function renderButton(node, context) {
  const cls = classOf(node, 'button');
  const extra = attrsOf(node, ['id', 'type', 'size', 'plain', 'disabled', 'loading', 'open-type', 'form-type', 'target']);
  const action = node.attrs.action ? ` data-action="${escapeHtml(node.attrs.action)}"` : '';
  const target = node.attrs.target ? ` data-target="${escapeHtml(node.attrs.target)}"` : '';
  const dataAttrs = Object.entries(node.attrs)
    .filter(([name]) => name.startsWith('data-'))
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join('');
  const text = node.attrs.text ? escapeHtml(node.attrs.text) : (node.text ? escapeHtml(node.text) : renderChildren(node, context));
  return `<button class="${cls}" type="button"${extra}${action}${target}${dataAttrs}>${text}</button>`;
}

function renderVideo(node) {
  const src = safeUrl(node.attrs.src);
  const poster = safeUrl(node.attrs.poster);
  const style = ['object-fit:' + (node.attrs['object-fit'] || 'contain')];
  return `<video class="${classOf(node, 'video')}" src="${escapeHtml(src)}"${poster ? ` poster="${escapeHtml(poster)}"` : ''} controls playsinline style="${style.join(';')}"></video>`;
}

function renderFaqItem(node, context) {
  const open = Object.hasOwn(node.attrs, 'open');
  const indicator = node.attrs.indicator || '›';
  const question = escapeHtml(node.attrs.question || '');
  return `<div class="${classOf(node, 'faq-item')}" data-faq-item>
  <div class="faq-chevron"><span class="faq-chevron-icon">${escapeHtml(indicator)}</span></div>
  <button class="faq-q" type="button">${question}</button>
  <div class="faq-a${open ? ' is-open' : ''}"${open ? ' data-faq-open="1"' : ''}><div class="faq-a-inner">${renderChildren(node, context)}<button class="faq-hit-a" type="button" aria-label="展开或收起"></button></div></div>
  <div class="faq-divider"></div>
</div>`;
}

function renderNode(node, context) {
  if (node.md) return renderMarkdown(node);
  switch (node.tag) {
    case 'view':
      return `<div class="${classOf(node, 'view')}"${attrsOf(node, ['id'])}>${renderChildren(node, context)}</div>`;
    case 'text':
      return renderText(node);
    case 'image':
      return renderImage(node, context);
    case 'button':
      return renderButton(node, context);
    case 'video':
      return renderVideo(node);
    case 'faq':
      return `<div class="${classOf(node, 'faq')}"${attrsOf(node, ['id'])}>${renderChildren(node, context)}</div>`;
    case 'faq-item':
      return renderFaqItem(node, context);
    case 'section':
      return `<section class="${classOf(node, 'section')}"${attrsOf(node, ['id'])}>${node.attrs.title ? `<h2 class="section-title">${escapeHtml(node.attrs.title)}</h2>` : ''}${renderChildren(node, context)}</section>`;
    default:
      // 预览不认识的组件（scroll-view / swiper / input…）：保留子内容并显式标记，避免假装渲染成功
      return `<div class="local-unsupported" data-tag="${escapeHtml(node.tag)}">${renderChildren(node, context)}</div>`;
  }
}

function tokenStyle(tokens = {}) {
  const lines = [];
  for (const [key, name] of Object.entries(TOKEN_KEYS)) {
    const value = tokens[key];
    if (value === undefined || value === null || value === '') continue;
    if (key === 'borderRadius') {
      if (!Number.isFinite(Number(value))) fail(`frontmatter tokens.borderRadius 必须是数字：${value}`);
      lines.push(`  ${name}: ${Number(value)}px;`);
    } else {
      if (!COLOR_RE.test(String(value))) fail(`frontmatter tokens.${key} 只接受 #rgb/#rrggbb：${value}`);
      lines.push(`  ${name}: ${value};`);
    }
  }
  return lines.length ? `:root {\n${lines.join('\n')}\n}` : '';
}

function findCss(mdPath) {
  const dir = path.dirname(mdPath);
  const same = mdPath.replace(/\.md$/i, '.css');
  if (fs.existsSync(same)) return same;
  const fallback = path.join(dir, 'style.css');
  if (fs.existsSync(fallback)) return fallback;
  return null;
}

function buildHtml({ meta, tree, css, mdDir, cardLinks = null }) {
  const title = meta.title || meta.label || '卡片预览';
  const paper = COLOR_RE.test(String(meta.tokens?.paper || '')) ? meta.tokens.paper : '#ffffff';
  const context = { mdDir };
  const body = renderChildren(tree.root, context);
  const safeCardLinks = cardLinks && typeof cardLinks === 'object'
    ? JSON.stringify(cardLinks).replace(/</g, '\\u003c')
    : '{}';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="generator" content="houxue-card-maker/local-preview ${VERSION}">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
html, body { margin: 0; padding: 0; background: ${paper}; }
body { overflow-x: hidden; -webkit-text-size-adjust: 100%; }
img, video { max-width: 100%; }
.page { max-width: 520px; margin: 0 auto; }
.local-unsupported { outline: 1px dashed rgba(200, 60, 60, .5); }
${css}
${tokenStyle(meta.tokens)}
</style>
</head>
<body>
<div class="page">
${body}
</div>
<script>
(function () {
  'use strict';
  var CARD_LINKS = ${safeCardLinks};
  function toast(message) {
    var el = document.createElement('div');
    el.textContent = message;
    el.setAttribute('style', 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);max-width:80%;box-sizing:border-box;padding:10px 16px;border-radius:8px;background:rgba(17,17,17,.9);color:#fff;font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;z-index:99999;text-align:center;transition:opacity .2s');
    document.body.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; }, 1600);
    setTimeout(function () { el.remove(); }, 1900);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制'); }, function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('style', 'position:fixed;left:-9999px;top:0');
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择'); }
      area.remove();
    }
  }
  function sheet(title, rows, primaryText) {
    var wrap = document.createElement('div');
    wrap.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.45);z-index:99998;display:flex;align-items:flex-end');
    var card = document.createElement('div');
    card.setAttribute('style', 'width:100%;box-sizing:border-box;background:#fff;color:#111;border-radius:16px 16px 0 0;padding:20px 20px 26px;font:15px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif');
    var heading = document.createElement('div');
    heading.textContent = title;
    heading.setAttribute('style', 'font-size:18px;font-weight:600;margin-bottom:8px');
    card.appendChild(heading);
    rows.forEach(function (row) {
      var line = document.createElement('div');
      line.textContent = row;
      line.setAttribute('style', 'word-break:break-all;color:#333');
      card.appendChild(line);
    });
    if (primaryText) {
      var primary = document.createElement('button');
      primary.textContent = primaryText;
      primary.setAttribute('style', 'display:block;width:100%;height:46px;margin-top:16px;border:0;border-radius:23px;background:#111;color:#fff;font-size:15px;font-weight:600');
      primary.onclick = function () { copy(rows.join('\\n')); };
      card.appendChild(primary);
    }
    var close = document.createElement('button');
    close.textContent = '关闭';
    close.setAttribute('style', 'display:block;width:100%;height:42px;margin-top:8px;border:0;background:transparent;color:#666;font-size:14px');
    close.onclick = function () { wrap.remove(); };
    card.appendChild(close);
    wrap.appendChild(card);
    wrap.onclick = function (event) { if (event.target === wrap) wrap.remove(); };
    document.body.appendChild(wrap);
  }
  document.addEventListener('click', function (event) {
    var el = event.target.closest('[data-action]');
    if (!el) return;
    var d = el.dataset;
    switch (d.action) {
      case 'call':
        if (d.phone) location.href = 'tel:' + d.phone;
        else toast('这个按钮没写电话号码');
        break;
      case 'sms': {
        var smsPhone = String(d.phone || '').replace(/[^\d+]/g, '');
        var smsBody = String(d.body || d.text || d.content || '').trim();
        if (!smsPhone) { toast('这个按钮没写电话号码'); break; }
        var isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
        location.href = 'sms:' + smsPhone + (smsBody ? (isIos ? '&body=' : '?body=') + encodeURIComponent(smsBody) : '');
        break;
      }
      case 'map':
        if (d.url) window.open(d.url, '_blank', 'noopener');
        else if (d.latitude && d.longitude) window.open('https://uri.amap.com/marker?position=' + d.longitude + ',' + d.latitude + '&callnative=1', '_blank', 'noopener');
        else if (d.address) window.open('https://uri.amap.com/search?keyword=' + encodeURIComponent(d.address) + '&callnative=1', '_blank', 'noopener');
        else toast('这个按钮没写地址');
        break;
      case 'wifi':
        sheet('连接 WiFi', ['网络：' + (d.ssid || ''), '密码：' + (d.password || '')], '复制账号密码');
        break;
      case 'copy':
        copy(d.text || d.value || '');
        break;
      case 'document':
      case 'audio':
        if (d.url) window.open(d.url, '_blank', 'noopener');
        else toast('这个按钮没写文件地址');
        break;
      case 'scroll-to': {
        var target = document.getElementById(String(d.target || '').replace(/^#+/, ''));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else toast('找不到锚点：' + (d.target || ''));
        break;
      }
      case 'toggle': {
        var panel = document.getElementById(String(d.target || ''));
        if (panel) panel.classList.toggle('is-open');
        break;
      }
      case 'card': {
        var cardId = String(d.id || d.publicId || '').trim();
        var mapped = cardId && (CARD_LINKS[cardId] || CARD_LINKS[cardId.toLowerCase()]);
        if (mapped) location.href = mapped;
        else if (cardId) toast('跳转到卡片：' + cardId + '（本地单页预览未链接目标页）');
        else toast('这个按钮没写目标卡片 data-id');
        break;
      }
      default:
        toast('本地预览不执行「' + d.action + '」');
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll('.faq-q, .faq-hit-a'), function (trigger) {
    trigger.addEventListener('click', function () {
      var item = trigger.closest('[data-faq-item]');
      if (!item) return;
      var panel = item.querySelector('.faq-a');
      var open = panel.classList.toggle('is-open');
      panel.style.maxHeight = open ? panel.scrollHeight + 'px' : '0px';
      panel.style.opacity = open ? '1' : '0';
      var chevron = item.querySelector('.faq-chevron');
      if (chevron) chevron.style.transform = open ? 'rotate(180deg)' : 'rotate(0deg)';
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.faq-a[data-faq-open="1"]'), function (panel) {
    panel.style.maxHeight = 'none';
    panel.style.opacity = '1';
    var item = panel.closest('[data-faq-item]');
    var chevron = item ? item.querySelector('.faq-chevron') : null;
    if (chevron) chevron.style.transform = 'rotate(180deg)';
  });
})();
</script>
</body>
</html>
`;
}

/** 读源码 + CSS，返回渲染好的 HTML。给 CLI、card-suite 和 selfcheck 共用，不写文件。 */
function renderFile(mdPath, cssPathArg, options = {}) {
  const source = fs.readFileSync(mdPath, 'utf8');
  const { meta, body, error } = parseFrontMatter(source);
  if (error) fail(`frontmatter 有问题：${error}`);
  if (!meta.version) fail('frontmatter 缺少 version: 2');
  // 两种围栏标签都在用：```html card 与 ```html mado（引擎都认）
  const fences = extractFence(body).filter((fence) => /^```html\s+(?:card|mado)\b/i.test(fence.info));
  if (fences.length !== 1) fail(`要恰好一个 \`\`\`html card 围栏，现在有 ${fences.length} 个`);
  const allowCardRef = Boolean(options.allowCardRef || options.cardLinks);
  const { root, errors } = parseTemplate(fences[0].content, fences[0].line + 1, { allowCardRef });
  if (errors.length) {
    const head = errors.slice(0, 5).map((item) => `第 ${item.line} 行：${item.message}`).join('\n');
    fail(`源码有 ${errors.length} 处会让线上 422 的问题，先用 card-lint 修：\n${head}`);
  }

  const cssPath = cssPathArg ? path.resolve(cssPathArg) : findCss(mdPath);
  if (!cssPath) fail(`没有找到 CSS：${mdPath} 旁边没有同名 .css 或 style.css，用 --css 指定`);
  if (!fs.existsSync(cssPath)) fail(`找不到 CSS：${cssPath}`);
  const css = fs.readFileSync(cssPath, 'utf8');
  if (/<\/style/i.test(css)) fail('CSS 里出现了 </style，会提前闭合样式标签；先跑 card-lint');

  return {
    html: buildHtml({ meta, tree: { root }, css, mdDir: path.dirname(mdPath), cardLinks: options.cardLinks || null }),
    meta,
    cssPath,
  };
}

function main(argv) {
  const options = parseArgs(argv);
  if (options.help || !options.md) {
    process.stdout.write(`local-preview — 不用登录的本地预览（沙箱 / 离线可用）

  node scripts/local-preview.mjs <page.md> [--css <page.css>] [--out <file.html>] [--json]

  --css   不写就找同名 .css 或同目录 style.css
  --out   默认 .card-preview/<文件名>.html
  --json  输出机器可读结果

它只做预览：不发布、不登录、不读线上草稿。轻交互（电话/地图/WiFi/复制/文档/锚点/FAQ）
在本地可用；线上 H5 的吸顶 Tab、素材 CDN 等内容需要 preview 连服务端。
`);
    return options.help ? 0 : 2;
  }

  const mdPath = path.resolve(options.md);
  if (!fs.existsSync(mdPath)) fail(`找不到源码：${mdPath}`);
  let cardLinks = null;
  if (options.cardLinks) {
    const mapPath = path.resolve(options.cardLinks);
    if (!fs.existsSync(mapPath)) fail(`找不到卡片链接映射表：${mapPath}`);
    cardLinks = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  }
  const { html, meta, cssPath } = renderFile(mdPath, options.css, {
    cardLinks,
    allowCardRef: options.allowCardRef,
  });
  const out = path.resolve(options.out || path.join(process.cwd(), '.card-preview', path.basename(mdPath).replace(/\.md$/i, '.html')));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, 'utf8');

  const result = { ok: true, out, bytes: Buffer.byteLength(html), title: meta.title || meta.label || '', css: cssPath };
  if (options.json) process.stdout.write(`${JSON.stringify(result)}\n`);
  else process.stdout.write(`已生成本地预览：${out}\n（离线文件，轻交互可用；发布仍走 card-cms preview + publish）\n`);
  return 0;
}

const isMain = (() => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (cause) {
    console.error(`local-preview: ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = cause?.exitCode || 1;
  }
}

export { buildHtml, renderFile, main };
