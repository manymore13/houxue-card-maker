#!/usr/bin/env node
/**
 * design-preset — 零依赖设计系统检索与契约生成器（受 ui-ux-pro-max / awesome-design-md 启发）
 *
 * 用法：
 *   node scripts/design-preset.mjs "<需求或行业关键词>" [--seed <name>] [--format card|web] [--emit-contract <design.md>] [--emit-tokens <tokens.css>] [--json]
 *   node scripts/design-preset.mjs --list [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PRESETS_PATH = path.join(ROOT, 'references', 'presets.json');

export function loadPresets() {
  const raw = JSON.parse(fs.readFileSync(PRESETS_PATH, 'utf8'));
  return raw.presets || [];
}

function parseArgs(argv) {
  const opts = {
    query: '',
    seed: '',
    format: 'card',
    emitContract: '',
    emitTokens: '',
    list: false,
    json: false,
    help: false,
  };
  const parts = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--seed') opts.seed = argv[++i] || '';
    else if (arg === '--format') opts.format = (argv[++i] || 'card').toLowerCase();
    else if (arg === '--emit-contract') opts.emitContract = argv[++i] || '';
    else if (arg === '--emit-tokens') opts.emitTokens = argv[++i] || '';
    else if (arg === '--list') opts.list = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('-')) throw new Error(`不认识的参数：${arg}`);
    else parts.push(arg);
  }
  opts.query = parts.join(' ').trim();
  return opts;
}

function scorePreset(preset, query, seedFilter = '') {
  if (seedFilter && preset.seed !== seedFilter) return -1;
  const q = String(query || '').toLowerCase().trim();
  if (!q) return preset.id === 'atelier-floral-bakery' ? 10 : 1;

  let score = 0;
  if (preset.id.toLowerCase() === q) score += 100;
  if (preset.seed.toLowerCase() === q) score += 45;

  const tokens = q.split(/[\s,/，、·+|]+/).filter(Boolean);
  const terms = [q, ...tokens];

  for (const term of terms) {
    for (const ind of preset.industries || []) {
      const low = ind.toLowerCase();
      if (low === term || term.includes(low) || low.includes(term)) score += 30;
    }
    for (const kw of preset.keywords || []) {
      const low = kw.toLowerCase();
      if (low === term || term.includes(low) || low.includes(term)) score += 18;
    }
    if (preset.name.toLowerCase().includes(term)) score += 16;
    if (preset.structure.toLowerCase().includes(term)) score += 6;
    if (preset.inspiration.toLowerCase().includes(term)) score += 6;
  }

  return score;
}

export function matchPresets(query, { seed = '', limit = 3 } = {}) {
  const presets = loadPresets();
  const scored = presets
    .map((p) => ({ preset: p, score: scorePreset(p, query, seed) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return [];
  const positive = scored.filter((item) => item.score > 0);
  const picked = (positive.length ? positive : scored).slice(0, limit);
  return picked.map((item) => item.preset);
}

export function buildContractMarkdown(preset, subject = '') {
  const t = preset.tokens;
  const titleName = subject ? `${subject}（${preset.name}）` : preset.name;
  const fontLine = preset.typography.mode === 'serif'
    ? `display \`Songti SC / Noto Serif SC\`（字重 ${preset.typography.displayWeight}，不混入 PingFang SC）；body \`PingFang SC\`；mono \`SF Mono\``
    : `display/body \`PingFang SC\`（字重 ${preset.typography.displayWeight}）；mono \`SF Mono\``;
  const archetype = preset.archetype || 'editorial-magazine';
  const metaphor = preset.metaphor || preset.inspiration;
  const radiusRule = t.radius === 0
    ? `直角硬边（0px，保留海报/粗野锋利感；主按钮可用直角或硬偏移阴影）`
    : `统一 ${t.radius}px（主按钮可用 100px 胶囊或与原型一致的切角）；严禁整页无节制堆叠同类圆角白框`;
  return `# 设计契约 · ${titleName}

## 1. 定位与骨架（物理载体 + 版式原型）
- 一句话定位：给来访客人看，基于「${preset.name}」快速建立行业辨识度并完成预约/到店/联系动作
- 物理载体隐喻：${metaphor}
- 版式原型 / 种子：\`${archetype}\`（种子 \`${preset.seed}\`，参考：${preset.inspiration}）
- 首屏与母题抓手：${preset.motif_idea}

## 2. 色角色（来自 presets.json，全组对比度校验通过）
| 角色 | token / 变量 | 值 | 来源 |
|---|---|---|---|
| Canvas 底色 | \`tokens.paper\` | \`${t.paper}\` | preset \`${preset.id}\` |
| Surface 浅面 | \`--surface\` | \`${t.surface}\` | 与 Canvas 拉开明度 |
| Ink 主字 | \`tokens.ink\` | \`${t.ink}\` | 对比度 ≥4.5:1 |
| Muted 次字 | \`--muted\` | \`${t.muted}\` | Ink 降透明度保持可读 |
| 主强调 | \`tokens.brand\` | \`${t.brand}\` | 主 CTA（文字 \`${t.ctaInk}\`） |
| 次强调 | \`tokens.accent\` | \`${t.accent}\` | 价格、编号与眉标点缀 |
| 对比色带 | \`--band-bg\` | \`${t.bandBg}\` | 局部对比带/区块（字 \`${t.bandInk}\`） |
| 边框线 | \`--line\` | \`${t.line}\` | 结构分隔线或牌匾边框 |

## 3. 排版、几何与反同质化节奏
- 字体族：${fontLine}
- 字号阶：${preset.typography.scale.slice().reverse().join(' / ')}；中文标题行高 1.25–1.38、字距 0；正文行高 1.65–1.8
- 圆角与几何：${radiusRule}
- 区块结构（必须忠于本原型，不得套回“压字首屏→三列条→7:5→深色带”万能模板）：${preset.structure}

## 4. 图像与安全区
- 图像与安全区：有深色/大图顶边时启用 \`theme: immersive\`，顶部悬浮节点加 \`safe-top capsule-gutter\`（不写 padding 简写）
- 禁用：紫蓝渐变、默认靛蓝、emoji、圆角+左彩条、编造好评、${preset.avoid.join('、')}
`;
}

export function buildTokensCss(preset, format = 'card') {
  const t = preset.tokens;
  const ty = preset.typography;
  if (format === 'web') {
    return `/* Preset: ${preset.id} (${preset.inspiration}) — Web / Tailwind CSS Tokens */
:root {
  --bg: ${t.paper};
  --surface: ${t.surface};
  --ink: ${t.ink};
  --muted: ${t.muted};
  --brand: ${t.brand};
  --cta-ink: ${t.ctaInk};
  --accent: ${t.accent};
  --band-bg: ${t.bandBg};
  --band-ink: ${t.bandInk};
  --line: ${t.line};
  --radius: ${t.radius}px;
  --font-display: ${ty.displayStack};
  --font-sans: ${ty.bodyStack};
  --font-mono: ${ty.monoStack};
}
/* Web Font Pairing Suggestion: Display = ${ty.webPair.display} | Body = ${ty.webPair.body} */
`;
  }
  return `/* Preset: ${preset.id} — 厚雪卡片 :root 变量模板 */
:root {
  --token-brand: ${t.brand};
  --token-ink: ${t.ink};
  --token-paper: ${t.paper};
  --token-accent: ${t.accent};
  --token-border-radius: ${t.radius}px;
  --surface: ${t.surface};
  --band-bg: ${t.bandBg};
  --band-ink: ${t.bandInk};
  --cta-ink: ${t.ctaInk};
  --muted: ${t.muted};
  --line: ${t.line};
  --serif: ${ty.displayStack};
  --sans: ${ty.bodyStack};
  --mono: ${ty.monoStack};
}
`;
}

function formatTextReport(matches, query, opts) {
  if (!matches.length) return '未匹配到设计预设。可用 --list 查看全部预设。';
  const top = matches[0];
  const t = top.tokens;
  const lines = [
    `■ 命中设计预设：${top.name}（id: ${top.id}｜原型: ${top.archetype || 'editorial-magazine'}｜种子: templates/${top.seed}.page.md）`,
    `  物理载体：${top.metaphor || top.inspiration}`,
    `  色调 Token：paper ${t.paper} | surface ${t.surface} | ink ${t.ink} | brand ${t.brand}（CTA字 ${t.ctaInk}）| accent ${t.accent} | band ${t.bandBg}`,
    `  字体排版：display ${top.typography.mode}（字重 ${top.typography.displayWeight}）｜字阶 ${top.typography.scale.join('/')}`,
    `  专属骨架：${top.structure}`,
    `  禁用提醒：${top.avoid.join('；')}`,
  ];
  if (matches.length > 1) {
    lines.push(`  备选方向：${matches.slice(1).map((m) => `${m.id}（${m.seed}：${m.name}）`).join(' / ')}`);
  }
  if (opts.format === 'web') {
    lines.push('', buildTokensCss(top, 'web').trimEnd());
  }
  return lines.join('\n');
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help || (!opts.list && !opts.query && !opts.seed)) {
    process.stdout.write(`design-preset — 确定性行业高定设计系统检索与契约生成

用法：
  node scripts/design-preset.mjs "<行业或需求词>" [--seed <name>] [--format card|web] [--emit-contract design.md] [--emit-tokens tokens.css] [--json]
  node scripts/design-preset.mjs --list [--json]
`);
    return opts.help ? 0 : 2;
  }

  const all = loadPresets();
  if (opts.list) {
    if (opts.json) process.stdout.write(`${JSON.stringify(all, null, 2)}\n`);
    else {
      for (const p of all) {
        process.stdout.write(`${p.id.padEnd(24)} seed=${p.seed.padEnd(10)} ${p.name} (${p.tokens.paper} / ${p.tokens.brand})\n`);
      }
    }
    return 0;
  }

  const matches = matchPresets(opts.query, { seed: opts.seed, limit: 3 });
  if (!matches.length) {
    process.stderr.write(`未找到匹配「${opts.query || opts.seed}」的预设\n`);
    return 1;
  }

  const top = matches[0];
  if (opts.emitContract) {
    const outPath = path.resolve(opts.emitContract);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buildContractMarkdown(top, opts.query), 'utf8');
  }
  if (opts.emitTokens) {
    const outPath = path.resolve(opts.emitTokens);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buildTokensCss(top, opts.format), 'utf8');
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({
      query: opts.query,
      preset: top,
      alternatives: matches.slice(1).map((m) => ({ id: m.id, name: m.name, seed: m.seed })),
      contractMarkdown: buildContractMarkdown(top, opts.query),
      tokensCss: buildTokensCss(top, opts.format),
    }, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatTextReport(matches, opts.query, opts)}\n`);
    if (opts.emitContract) process.stdout.write(`已写入设计契约：${path.resolve(opts.emitContract)}\n`);
    if (opts.emitTokens) process.stdout.write(`已写入 Token CSS：${path.resolve(opts.emitTokens)}\n`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}
