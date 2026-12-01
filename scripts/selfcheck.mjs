#!/usr/bin/env node
/**
 * selfcheck — 沙箱自检：不联网、不登录，证明这个技能包能跑
 *
 * 审核方 / 评测沙箱 / 刚安装完的用户都可以先跑这一条：
 *   node scripts/selfcheck.mjs
 *
 * 它检查：Node 版本、包内文件是否齐全、manifest 哈希是否对得上、示例与 8 套种子卡片能不能过 strict lint、
 * 离线预览能不能生成、轻交互有没有接上。任何一项失败都会给出原因并以 1 退出。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { analyze, loadSource, DEFAULT_OPTIONS } from './card-lint.mjs';
import { renderFile } from './local-preview.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION = readVersion();

const REQUIRED = [
  'SKILL.md',
  'INSTALL.md',
  'install.mjs',
  'scripts/card-cms.mjs',
  'scripts/card-lint.mjs',
  'scripts/card-suite.mjs',
  'scripts/design-preset.mjs',
  'scripts/local-preview.mjs',
  'scripts/render-qa.mjs',
  'scripts/selfcheck.mjs',
  'scripts/qrcode.mjs',
  'templates/demo.page.md',
  'templates/demo.page.css',
  'templates/demo.design.md',
  'templates/demo.preview.png',
  'references/wish-enricher.md',
  'references/component-recipes.md',
  'references/presets.json',
  'references/capabilities.md',
  'references/design-playbook.md',
  'references/design-review.md',
  'references/design-contract.md',
  'references/brand-extract.md',
  'references/preflight.md',
  'references/anti-slop.md',
  'references/motif.md',
  'references/multi-card.md',
  'references/craft.md',
  'references/art-direction.md',
  'references/quality-gate.md',
  'references/demo-assets.json',
  'references/visual-qa.md',
  'references/page-dialect.md',
  'references/personal-profile.md',
  'references/positioning.md',
  'references/replication.md',
  'references/style-library.md',
  'templates/README.md',
];

const SEEDS = ['boutique', 'editorial', 'noir', 'showcase', 'menu', 'notice', 'activity', 'guide'];

function readVersion() {
  try {
    const skill = fs.readFileSync(path.join(ROOT, 'SKILL.md'), 'utf8');
    return /^version:\s*(\S+)$/m.exec(skill)?.[1] || 'unknown';
  } catch {
    return 'unknown';
  }
}

function parseArgs(argv) {
  const options = { json: false, out: null, quiet: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`不认识的参数：${arg}`);
  }
  return options;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function runChecks() {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });

  const major = Number(process.versions.node.split('.')[0]);
  add('Node 版本', major >= 18, `${process.versions.node}（需要 >=18.0.0）`);

  const missing = REQUIRED.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  add('技能文件', missing.length === 0, missing.length ? `缺少：${missing.join('、')}` : `${REQUIRED.length} 个必需文件都在`);

  const manifestPath = path.join(ROOT, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const entries = Array.isArray(manifest.files) ? manifest.files : [];
      const broken = [];
      for (const entry of entries) {
        const file = path.join(ROOT, entry.path);
        if (!fs.existsSync(file)) {
          broken.push(`${entry.path}（缺失）`);
          continue;
        }
        const buffer = fs.readFileSync(file);
        if (buffer.length !== entry.bytes) broken.push(`${entry.path}（大小不符）`);
        else if (sha256(buffer) !== entry.sha256) broken.push(`${entry.path}（哈希不符）`);
      }
      const extra = REQUIRED.filter((rel) => !entries.some((entry) => entry.path === rel));
      if (extra.length) broken.push(`manifest 没收录：${extra.join('、')}`);
      add('manifest 校验', broken.length === 0 && entries.length > 0, broken.length ? broken.join('；') : `${entries.length} 个文件哈希一致`);
    } catch (cause) {
      add('manifest 校验', false, `读不了 manifest.json：${cause.message}`);
    }
  } else {
    add('manifest 校验', true, '源目录没有 manifest.json（打包时生成），跳过');
  }

  const demoMd = path.join(ROOT, 'templates/demo.page.md');
  const demoCss = path.join(ROOT, 'templates/demo.page.css');
  try {
    const result = analyze(loadSource(demoMd, demoCss), DEFAULT_OPTIONS);
    add('示例卡片体检', result.red.length === 0, result.red.length ? result.red.slice(0, 3).join('；') : `零红灯，黄灯 ${result.yellow.length} 个`);
  } catch (cause) {
    add('示例卡片体检', false, cause.message);
  }

  try {
    const strictOptions = { ...DEFAULT_OPTIONS, designStrict: true };
    const result = analyze(loadSource(demoMd, demoCss), strictOptions);
    add('示例卡片 strict', result.red.length === 0, result.red.length ? result.red.slice(0, 3).join('；') : 'design.md 契约 + P0 反 AI 味全过');
  } catch (cause) {
    add('示例卡片 strict', false, cause.message);
  }

  for (const name of SEEDS) {
    try {
      const md = path.join(ROOT, 'templates', `${name}.page.md`);
      const css = path.join(ROOT, 'templates', `${name}.page.css`);
      const result = analyze(loadSource(md, css), { ...DEFAULT_OPTIONS, designStrict: true });
      add(`种子 ${name}`, result.red.length === 0, result.red.length ? result.red.slice(0, 3).join('；') : `strict 零红灯，黄灯 ${result.yellow.length} 个`);
    } catch (cause) {
      add(`种子 ${name}`, false, cause.message);
    }
  }

  let html = '';
  try {
    html = renderFile(demoMd, demoCss).html;
    const markers = ['class="view page"', 'class="text title"', 'data-action="call"', 'class="faq-q"', 'class="faq-hit-a"'];
    const absent = markers.filter((marker) => !html.includes(marker));
    add('离线预览', absent.length === 0 && html.length > 5000, absent.length ? `缺少标记：${absent.join('、')}` : `${html.length} 字符，结构完整`);
  } catch (cause) {
    add('离线预览', false, cause.message);
  }

  const actions = ['call', 'scroll-to', 'map', 'copy'].filter((action) => html.includes(`data-action="${action}"`));
  add('轻交互接线', actions.length >= 3, actions.length ? `已接线：${actions.join(' / ')}` : '预览里没有 action 按钮');

  return checks;
}

function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(`selfcheck — 沙箱自检（不联网、不登录）

  node scripts/selfcheck.mjs [--json] [--out <预览文件>] [--quiet]

  --json   输出机器可读结果
  --out    把示例页面的离线预览写到指定位置（默认 .card-preview/selfcheck-demo.html）
`);
    return 0;
  }

  const checks = runChecks();
  const failed = checks.filter((check) => !check.ok);

  let previewPath = '';
  if (!failed.length) {
    try {
      const out = path.resolve(options.out || path.join(process.cwd(), '.card-preview', 'selfcheck-demo.html'));
      const { html } = renderFile(path.join(ROOT, 'templates/demo.page.md'), path.join(ROOT, 'templates/demo.page.css'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, html, 'utf8');
      previewPath = out;
    } catch {
      previewPath = '';
    }
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify({ ok: failed.length === 0, version: VERSION, checks, preview: previewPath || undefined })}\n`);
  } else if (!options.quiet) {
    process.stdout.write(`厚雪卡片 · 沙箱自检（技能 ${VERSION}，不联网 / 不登录）\n`);
    for (const check of checks) {
      process.stdout.write(`  ${check.ok ? '✓' : '✗'} ${check.name}：${check.detail}\n`);
    }
    if (previewPath) process.stdout.write(`\n预览已写出：${previewPath}\n`);
    process.stdout.write(failed.length ? `\n→ ${failed.length}/${checks.length} 项失败。\n` : `\n→ ${checks.length}/${checks.length} 项通过。\n`);
  }
  return failed.length ? 1 : 0;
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
    console.error(`selfcheck: ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 2;
  }
}

export { main, runChecks, REQUIRED };
