#!/usr/bin/env node
/**
 * render-qa — 零依赖调用本机 Edge/Chrome Headless 渲染真实 375px 手机截图
 *
 * 用法：
 *   node scripts/render-qa.mjs <page.md|preview.html> [--css <page.css>] [--out-dir <dir>] [--name <stem>] [--local-hero <imgPath>] [--json]
 *
 * 输出：
 *   <out-dir>/<name>-hero.png  (375x812 首屏视口)
 *   <out-dir>/<name>-full.png  (375xN 整页长图)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { renderFile } from './local-preview.mjs';

const VIEWPORT_W = 375;
const HERO_H = 812;
const BROWSER_WINDOW_W = 540; // 避开 Windows 最小桌面窗口宽度限制，随后裁剪回 375px
const MAX_FULL_H = 4200;

function parseArgs(argv) {
  const opts = {
    input: null,
    css: null,
    outDir: null,
    name: null,
    localHero: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--css') opts.css = argv[++i];
    else if (arg === '--out-dir' || arg === '-o') opts.outDir = argv[++i];
    else if (arg === '--name') opts.name = argv[++i];
    else if (arg === '--local-hero') opts.localHero = argv[++i];
    else if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('-')) throw new Error(`不认识的参数：${arg}`);
    else if (!opts.input) opts.input = arg;
    else throw new Error(`多给了一个输入文件：${arg}`);
  }
  return opts;
}

function findBrowser() {
  const candidates = [];
  if (process.env.CARD_QA_BROWSER) candidates.push(process.env.CARD_QA_BROWSER);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    );
  }
  for (const bin of candidates) {
    if (bin && fs.existsSync(bin)) return bin;
  }
  return null;
}

// ---- 纯 Node PNG 左裁剪（把 540px 视口精确裁成 375px 手机宽度） ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function cropPngLeft(pngPath, targetWidth, targetHeight) {
  const buf = fs.readFileSync(pngPath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig)) return false;

  let pos = 8;
  let ihdr = null;
  const idatParts = [];
  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') ihdr = Buffer.from(data);
    else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  if (!ihdr || !idatParts.length) return false;

  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  const interlace = ihdr[12];
  if (bitDepth !== 8 || interlace !== 0) return false;
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) return false;

  const outW = Math.min(width, targetWidth);
  const outH = targetHeight ? Math.min(height, targetHeight) : height;
  if (outW === width && outH === height) return true;

  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const inStride = width * bpp + 1;
  const outStride = outW * bpp + 1;
  const outRaw = Buffer.alloc(outH * outStride);
  let prevLine = Buffer.alloc(width * bpp);

  for (let y = 0; y < outH; y += 1) {
    const rowStart = y * inStride;
    const filter = raw[rowStart];
    const line = Buffer.alloc(width * bpp);
    for (let x = 0; x < line.length; x += 1) {
      const val = raw[rowStart + 1 + x];
      const a = x >= bpp ? line[x - bpp] : 0;
      const b = prevLine[x];
      const c = x >= bpp ? prevLine[x - bpp] : 0;
      if (filter === 0) line[x] = val;
      else if (filter === 1) line[x] = (val + a) & 0xff;
      else if (filter === 2) line[x] = (val + b) & 0xff;
      else if (filter === 3) line[x] = (val + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) line[x] = (val + paeth(a, b, c)) & 0xff;
      else return false;
    }
    const outRowStart = y * outStride;
    outRaw[outRowStart] = 0; // None filter for cropped rows
    line.copy(outRaw, outRowStart + 1, 0, outW * bpp);
    prevLine = line;
  }

  const newIhdr = Buffer.from(ihdr);
  newIhdr.writeUInt32BE(outW, 0);
  newIhdr.writeUInt32BE(outH, 4);
  const compressed = zlib.deflateSync(outRaw, { level: 6 });
  const outPng = Buffer.concat([
    sig,
    makeChunk('IHDR', newIhdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(pngPath, outPng);
  return true;
}

function buildQaHtml(baseHtml, { localHeroUrl = '' } = {}) {
  let html = baseHtml
    .replace(/\s+loading="lazy"/g, '')
    .replace(/\s+decoding="async"/g, ' decoding="sync"');
  if (localHeroUrl) {
    html = html.replace(/https:\/\/wcard\.value888\.site\/a\/[A-Za-z0-9_-]+/g, localHeroUrl);
  }
  const injectCss = `<style id="qa-viewport-lock">
html, body { margin: 0 !important; padding: 0 !important; width: ${VIEWPORT_W}px !important; overflow-x: hidden !important; }
body > .page { width: ${VIEWPORT_W}px !important; max-width: ${VIEWPORT_W}px !important; margin: 0 !important; }
</style>`;
  const injectJs = `<script>
window.addEventListener('load', function () {
  var h = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
  document.body.setAttribute('data-qa-height', String(h));
  try {
    var pageEl = document.querySelector('body > .page');
    var overflowX = Math.max(document.body.scrollWidth, pageEl ? pageEl.scrollWidth : 0) > ${VIEWPORT_W};
    var brokenImgs = [];
    Array.prototype.forEach.call(document.querySelectorAll('img'), function (img) {
      if (!img.complete || img.naturalWidth === 0) brokenImgs.push(img.getAttribute('alt') || img.src);
    });
    var smallButtons = [];
    Array.prototype.forEach.call(document.querySelectorAll('button.button, button[data-action]'), function (btn) {
      var rect = btn.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.height < 42) smallButtons.push(btn.textContent.trim() + '(' + Math.round(rect.height) + 'px)');
    });
    var orphans = [];
    Array.prototype.forEach.call(document.querySelectorAll('.text, .paragraph'), function (el) {
      var txt = (el.textContent || '').trim();
      if (txt.length < 14 || !/[\\u4e00-\\u9fff]/.test(txt)) return;
      var range = document.createRange();
      var lines = [];
      var curTop = null;
      var curChars = '';
      Array.prototype.forEach.call(el.childNodes, function (node) {
        if (node.nodeType !== 3) return;
        var val = node.nodeValue || '';
        for (var i = 0; i < val.length; i += 1) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          var rects = range.getClientRects();
          if (!rects.length) continue;
          var top = Math.round(rects[0].top / 6);
          if (curTop === null || Math.abs(top - curTop) > 1) {
            if (curChars) lines.push(curChars);
            curTop = top;
            curChars = val[i];
          } else {
            curChars += val[i];
          }
        }
      });
      if (curChars) lines.push(curChars);
      if (lines.length >= 2) {
        var tail = lines[lines.length - 1].trim();
        var cleanTail = tail.replace(/[。，、！？；：「」『』（）《》\\s]/g, '');
        if (cleanTail.length <= 1 && tail.length <= 2) {
          orphans.push({ tail: tail, text: txt.slice(0, 22) + (txt.length > 22 ? '…' : '') });
        }
      }
    });
    var audit = { overflowX: overflowX, brokenImgs: brokenImgs, smallButtons: smallButtons, orphans: orphans };
    document.body.setAttribute('data-qa-audit', JSON.stringify(audit));
  } catch (e) {}
});
</script>`;
  html = html.replace('</head>', `${injectCss}\n</head>`);
  html = html.replace('</body>', `${injectJs}\n</body>`);
  return html;
}

function runBrowser(browser, args) {
  return execFileSync(browser, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help || !opts.input) {
    process.stdout.write(`render-qa — 渲染真实 375px 手机截图用于视觉自检

  node scripts/render-qa.mjs <page.md|preview.html> [--css page.css] [--out-dir .card-preview] [--name stem] [--local-hero img] [--json]
`);
    return opts.help ? 0 : 2;
  }

  const inputPath = path.resolve(opts.input);
  if (!fs.existsSync(inputPath)) throw new Error(`找不到输入文件：${inputPath}`);

  const isHtml = /\.html?$/i.test(inputPath);
  const rawHtml = isHtml
    ? fs.readFileSync(inputPath, 'utf8')
    : renderFile(inputPath, opts.css, { allowCardRef: true }).html;

  const browser = findBrowser();
  if (!browser) {
    const out = { ok: false, skipped: true, reason: '未找到本机 Edge/Chrome，跳过自动截图（请人工打开 local-preview HTML 检查）' };
    if (opts.json) process.stdout.write(`${JSON.stringify(out)}\n`);
    else process.stdout.write(`${out.reason}\n`);
    return 0;
  }

  const stem = opts.name
    || (path.basename(inputPath, path.extname(inputPath)) === 'page'
      ? path.basename(path.dirname(inputPath))
      : path.basename(inputPath, path.extname(inputPath)));
  const outDir = path.resolve(opts.outDir || path.join(path.dirname(inputPath), '.card-preview'));
  fs.mkdirSync(outDir, { recursive: true });

  let localHeroUrl = '';
  if (opts.localHero) {
    localHeroUrl = pathToFileURL(path.resolve(opts.localHero)).href;
  } else if (!isHtml) {
    const dir = path.dirname(inputPath);
    const stemHero = /\.page\.md$/i.test(inputPath) ? inputPath.replace(/\.page\.md$/i, '.hero.jpg') : '';
    const fallbackHero = [stemHero, path.join(dir, 'hero.jpg'), path.join(dir, 'assets', 'hero.jpg')]
      .find((p) => p && fs.existsSync(p));
    if (fallbackHero) {
      // 不覆盖网络加载；仅当未指定时保持原 URL，除非离线标志开启
    }
  }

  const qaHtml = buildQaHtml(rawHtml, { localHeroUrl });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'houxue-qa-'));
  const userDataDir = path.join(tmpDir, 'profile');
  fs.mkdirSync(userDataDir, { recursive: true });
  const tmpHtml = path.join(tmpDir, 'qa.html');
  fs.writeFileSync(tmpHtml, qaHtml, 'utf8');
  const htmlUrl = pathToFileURL(tmpHtml).href;

  const heroPng = path.join(outDir, `${stem}-hero.png`);
  const fullPng = path.join(outDir, `${stem}-full.png`);

  try {
    const baseFlags = [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--user-data-dir=${userDataDir}`,
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--virtual-time-budget=2000',
    ];

    const dom = runBrowser(browser, [...baseFlags, `--window-size=${BROWSER_WINDOW_W},${HERO_H}`, '--dump-dom', htmlUrl]);
    const hMatch = /data-qa-height="(\d+)"/.exec(dom);
    const fullH = Math.min(MAX_FULL_H, Math.max(HERO_H, Number(hMatch?.[1] || 2200) + 40));
    let audit = { overflowX: false, brokenImgs: [], smallButtons: [], orphans: [] };
    const auditMatch = /data-qa-audit="([^"]*)"/.exec(dom);
    if (auditMatch) {
      try {
        audit = JSON.parse(auditMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
      } catch {}
    }

    runBrowser(browser, [...baseFlags, `--window-size=${BROWSER_WINDOW_W},${HERO_H}`, `--screenshot=${heroPng}`, htmlUrl]);
    cropPngLeft(heroPng, VIEWPORT_W, HERO_H);

    runBrowser(browser, [...baseFlags, `--window-size=${BROWSER_WINDOW_W},${fullH}`, `--screenshot=${fullPng}`, htmlUrl]);
    cropPngLeft(fullPng, VIEWPORT_W, fullH);

    const out = { ok: true, browser, width: VIEWPORT_W, fullHeight: fullH, hero: heroPng, full: fullPng, audit };
    if (opts.json) process.stdout.write(`${JSON.stringify(out)}\n`);
    else {
      process.stdout.write(`已渲染 375px 视觉 QA 截图：\n  首屏：${heroPng}\n  整页：${fullPng}（高 ${fullH}px）\n`);
      const flags = [];
      if (audit.overflowX) flags.push('检测到 375px 水平溢出');
      if (audit.brokenImgs?.length) flags.push(`未加载图片 ${audit.brokenImgs.length} 张（离线检查可配 --local-hero）`);
      if (audit.smallButtons?.length) flags.push(`偏矮按钮：${audit.smallButtons.join('、')}`);
      if (audit.orphans?.length) flags.push(`末行孤字（${audit.orphans.length} 处）：${audit.orphans.map((o) => `「${o.tail}」← ${o.text}`).join('；')}`);
      if (flags.length) process.stdout.write(`  版面探针：${flags.join('｜')}\n`);
      else process.stdout.write('  版面探针：无水平溢出 / 图片就绪 / 无 1 字孤行\n');
    }
    return 0;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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
    console.error(`render-qa: ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 1;
  }
}

export { main, cropPngLeft, findBrowser };
