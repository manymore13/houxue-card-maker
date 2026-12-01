#!/usr/bin/env node
/**
 * card-suite — 多卡片联动套件编排工具（零依赖）
 *
 * 解决多卡联动时的 4 个核心工程问题：
 *   1. 全套件体检与链路校验（防断链、防自跳、防孤岛子卡、防视觉漂移、防 @slug 漏替换）
 *   2. 离线可互跳预览（把 @slug 与 publicId 映射为同目录 .html，本地浏览器点得动）
 *   3. 绑定云端 pageId / publicId 到 suite.json
 *   4. 发布前一键把所有 page.md 中的 data-id="@slug" 解析替换为真实 26 位 publicId
 *
 * 用法：
 *   node scripts/card-suite.mjs check <suiteDir> [--design-strict] [--allow-refs] [--json]
 *   node scripts/card-suite.mjs preview <suiteDir> [--out <dir>] [--json]
 *   node scripts/card-suite.mjs bind <suiteDir> <slug> <pageId> [publicId]
 *   node scripts/card-suite.mjs resolve <suiteDir> [--dry-run] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyze,
  loadSource,
  parseFrontMatter,
  extractFence,
  parseTemplate,
  DEFAULT_OPTIONS,
} from './card-lint.mjs';
import { renderFile } from './local-preview.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,48}$/i;
const PUBLIC_ID_RE = /^[0-9a-z]{20,32}$/;

function derivePublicId(pageId, explicitPublicId = '') {
  const explicit = String(explicitPublicId || '').trim().toLowerCase();
  if (explicit) return explicit;
  const raw = String(pageId || '').trim();
  if (/^card_[0-9a-z]{20,32}$/i.test(raw)) return raw.slice(5).toLowerCase();
  if (PUBLIC_ID_RE.test(raw.toLowerCase())) return raw.toLowerCase();
  return '';
}

function loadSuite(suiteDirArg) {
  const suiteDir = path.resolve(suiteDirArg);
  const manifestPath = path.join(suiteDir, 'suite.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`找不到套件清单：${manifestPath}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`suite.json 解析失败：${err.message}`);
  }
  if (!Array.isArray(manifest.cards) || manifest.cards.length < 2) {
    throw new Error('suite.json 的 cards 至少需要 2 张卡片（1 张首页 + ≥1 张子卡）');
  }
  const seen = new Set();
  const cards = manifest.cards.map((item, idx) => {
    const slug = String(item?.slug || '').trim();
    if (!slug || !SLUG_RE.test(slug)) {
      throw new Error(`第 ${idx + 1} 张卡的 slug 不合法：「${slug}」（只用小写字母、数字和连字符）`);
    }
    if (seen.has(slug)) throw new Error(`suite.json 中存在重复 slug：「${slug}」`);
    seen.add(slug);
    const relDir = String(item.dir || slug).trim();
    const cardDir = path.resolve(suiteDir, relDir);
    const mdPath = path.join(cardDir, 'page.md');
    const cssPath = fs.existsSync(path.join(cardDir, 'page.css'))
      ? path.join(cardDir, 'page.css')
      : (fs.existsSync(path.join(cardDir, 'style.css')) ? path.join(cardDir, 'style.css') : '');
    const publicId = derivePublicId(item.pageId, item.publicId);
    return {
      slug,
      role: item.role === 'hub' ? 'hub' : 'detail',
      title: String(item.title || slug),
      dir: relDir,
      cardDir,
      mdPath,
      cssPath,
      pageId: String(item.pageId || '').trim(),
      publicId,
    };
  });
  const entry = String(manifest.entry || cards.find((c) => c.role === 'hub')?.slug || cards[0].slug).trim();
  if (!seen.has(entry)) {
    throw new Error(`suite.json 的 entry「${entry}」不在 cards 列表中`);
  }
  return { suiteDir, manifestPath, manifest, entry, cards };
}

function walkTree(node, visitor) {
  if (!node) return;
  visitor(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkTree(child, visitor);
  }
}

function extractCardLinks(mdContent) {
  const { meta, body } = parseFrontMatter(mdContent);
  const fences = extractFence(body).filter((fence) => /^```html\s+(?:card|mado)\b/i.test(fence.info));
  const links = [];
  if (fences.length === 1) {
    const parsed = parseTemplate(fences[0].content, fences[0].line + 1, { allowCardRef: true });
    walkTree(parsed.root, (node) => {
      if (node.tag === 'button' && node.attrs?.action === 'card') {
        const raw = String(node.attrs['data-id'] || node.attrs['data-publicId'] || '').trim();
        links.push({
          line: node.line,
          text: String(node.attrs.text || ''),
          target: raw,
          isDraftRef: raw.startsWith('@'),
        });
      }
    });
  }
  return { meta, links };
}

function checkSuite(suiteDirArg, options = {}) {
  const suite = loadSuite(suiteDirArg);
  const designStrict = Boolean(options.designStrict);
  const allowRefs = Boolean(options.allowRefs);

  const bySlug = new Map(suite.cards.map((c) => [c.slug, c]));
  const byPublicId = new Map();
  for (const card of suite.cards) {
    if (card.publicId) byPublicId.set(card.publicId.toLowerCase(), card);
  }

  const suiteRed = [];
  const suiteYellow = [];
  const cardReports = [];
  const incoming = new Map(suite.cards.map((c) => [c.slug, new Set()]));
  const outgoing = new Map(suite.cards.map((c) => [c.slug, new Set()]));
  const brandSet = new Set();

  for (const card of suite.cards) {
    if (!fs.existsSync(card.mdPath)) {
      suiteRed.push(`[${card.slug}] 缺少源码文件：${card.mdPath}`);
      cardReports.push({ slug: card.slug, role: card.role, red: [`缺少 ${card.mdPath}`], yellow: [], links: [] });
      continue;
    }
    const source = loadSource(card.mdPath, card.cssPath);
    const analysis = analyze(source, { ...DEFAULT_OPTIONS, designStrict, allowCardRef: allowRefs });
    const { meta, links } = extractCardLinks(source.md);

    if (meta?.tokens?.brand) brandSet.add(String(meta.tokens.brand).trim().toLowerCase());

    const resolvedLinks = [];
    for (const link of links) {
      let targetSlug = null;
      if (link.isDraftRef) {
        const refSlug = link.target.slice(1);
        if (!bySlug.has(refSlug)) {
          suiteRed.push(`[${card.slug}] L${link.line}: 断链——草稿引用「${link.target}」在 suite.json 中不存在`);
        } else {
          targetSlug = refSlug;
        }
        if (!allowRefs) {
          suiteRed.push(`[${card.slug}] L${link.line}: 草稿引用「${link.target}」尚未解析，上线前请运行 card-suite resolve`);
        }
      } else if (link.target) {
        const matched = byPublicId.get(link.target.toLowerCase());
        if (matched) targetSlug = matched.slug;
      }

      if (targetSlug === card.slug) {
        suiteRed.push(`[${card.slug}] L${link.line}: 卡片自跳——不能跳转到自己（${link.target}）`);
      } else if (targetSlug) {
        incoming.get(targetSlug).add(card.slug);
        outgoing.get(card.slug).add(targetSlug);
      }

      resolvedLinks.push({ ...link, targetSlug });
    }

    cardReports.push({
      slug: card.slug,
      role: card.role,
      title: card.title,
      publicId: card.publicId,
      look: analysis.look,
      red: analysis.red,
      yellow: analysis.yellow,
      links: resolvedLinks,
    });
  }

  // 链路结构检查
  for (const card of suite.cards) {
    if (card.slug === suite.entry) {
      if (outgoing.get(card.slug).size === 0) {
        suiteYellow.push(`首页 [${card.slug}] 没有任何指向子卡的 action="card" 跳转入口`);
      }
      continue;
    }
    if (incoming.get(card.slug).size === 0) {
      suiteYellow.push(`孤岛子卡 [${card.slug}]：没有任何其他卡片指向它，用户从首页无法进入`);
    }
    if (!outgoing.get(card.slug).has(suite.entry)) {
      suiteYellow.push(`子卡 [${card.slug}] 缺少返回首页 [${suite.entry}] 的 action="card" 按钮（建议放页尾，方便 H5 或直接扫码进入的用户回首页）`);
    }
  }

  // 视觉家族一致性提醒
  if (brandSet.size > 2) {
    suiteYellow.push(`同套件内出现了 ${brandSet.size} 个不同的 tokens.brand（${[...brandSet].join(' / ')}），建议整套卡保持统一品牌色系`);
  }

  const totalCardRed = cardReports.reduce((sum, item) => sum + item.red.length, 0);
  const totalCardYellow = cardReports.reduce((sum, item) => sum + item.yellow.length, 0);
  const ok = suiteRed.length === 0 && totalCardRed === 0;

  return {
    ok,
    suiteDir: suite.suiteDir,
    name: suite.manifest.name || path.basename(suite.suiteDir),
    entry: suite.entry,
    cardCount: suite.cards.length,
    suiteRed,
    suiteYellow,
    totalRed: suiteRed.length + totalCardRed,
    totalYellow: suiteYellow.length + totalCardYellow,
    cards: cardReports,
  };
}

function previewSuite(suiteDirArg, outDirArg = '') {
  const suite = loadSuite(suiteDirArg);
  const outDir = path.resolve(outDirArg || path.join(suite.suiteDir, '.suite-preview'));
  fs.mkdirSync(outDir, { recursive: true });

  const cardLinks = {};
  for (const card of suite.cards) {
    const htmlFile = `${card.slug}.html`;
    cardLinks[`@${card.slug}`] = htmlFile;
    if (card.publicId) {
      cardLinks[card.publicId] = htmlFile;
      cardLinks[card.publicId.toLowerCase()] = htmlFile;
    }
  }

  const outputs = [];
  for (const card of suite.cards) {
    if (!fs.existsSync(card.mdPath)) {
      throw new Error(`[${card.slug}] 缺少源码文件：${card.mdPath}`);
    }
    const { html, meta } = renderFile(card.mdPath, card.cssPath || null, {
      cardLinks,
      allowCardRef: true,
    });
    const outFile = path.join(outDir, `${card.slug}.html`);
    fs.writeFileSync(outFile, html, 'utf8');
    outputs.push({
      slug: card.slug,
      role: card.role,
      title: meta.title || card.title,
      out: outFile,
      bytes: Buffer.byteLength(html),
    });
  }

  return {
    ok: true,
    outDir,
    entry: path.join(outDir, `${suite.entry}.html`),
    outputs,
  };
}

function bindCard(suiteDirArg, slug, pageId, explicitPublicId = '') {
  const suite = loadSuite(suiteDirArg);
  const target = suite.manifest.cards.find((c) => c.slug === slug);
  if (!target) {
    throw new Error(`suite.json 中找不到 slug：「${slug}」`);
  }
  const cleanPageId = String(pageId || '').trim();
  const publicId = derivePublicId(cleanPageId, explicitPublicId);
  if (!publicId || !PUBLIC_ID_RE.test(publicId)) {
    throw new Error(`无法推导出合法的 26 位 publicId（pageId="${cleanPageId}", publicId="${explicitPublicId}"）`);
  }
  target.pageId = cleanPageId;
  target.publicId = publicId;
  fs.writeFileSync(suite.manifestPath, `${JSON.stringify(suite.manifest, null, 2)}\n`, 'utf8');
  return { ok: true, slug, pageId: cleanPageId, publicId, manifestPath: suite.manifestPath };
}

function resolveSuite(suiteDirArg, { dryRun = false } = {}) {
  const suite = loadSuite(suiteDirArg);
  const bySlug = new Map(suite.cards.map((c) => [c.slug, c]));
  const missingBindings = new Set();
  const unknownRefs = [];
  const changes = [];

  const attrRe = /(data-(?:id|publicId)\s*=\s*)(["'])@([a-z0-9][a-z0-9_-]{0,48})\2/gi;

  for (const card of suite.cards) {
    if (!fs.existsSync(card.mdPath)) continue;
    const before = fs.readFileSync(card.mdPath, 'utf8');
    let count = 0;
    const after = before.replace(attrRe, (full, prefix, quote, refSlug) => {
      const target = bySlug.get(refSlug);
      if (!target) {
        unknownRefs.push(`[${card.slug}] 引用了未知卡片 @${refSlug}`);
        return full;
      }
      if (!target.publicId) {
        missingBindings.add(refSlug);
        return full;
      }
      count += 1;
      return `${prefix}${quote}${target.publicId}${quote}`;
    });
    if (count > 0) {
      changes.push({ slug: card.slug, mdPath: card.mdPath, replaced: count, after });
    }
  }

  if (unknownRefs.length || missingBindings.size) {
    const reasons = [
      ...unknownRefs,
      ...[...missingBindings].map((slug) => `子卡「${slug}」尚未绑定 publicId，请先 create 并执行 card-suite bind`),
    ];
    return { ok: false, dryRun, errors: reasons, changes: [] };
  }

  if (!dryRun) {
    for (const item of changes) {
      fs.writeFileSync(item.mdPath, item.after, 'utf8');
    }
  }

  return {
    ok: true,
    dryRun,
    errors: [],
    changes: changes.map(({ slug, mdPath, replaced }) => ({ slug, mdPath, replaced })),
  };
}

const USAGE = `card-suite — 多卡片联动套件编排工具（零依赖）

  check <suiteDir> [--design-strict] [--allow-refs] [--json]
     全套件体检：逐张跑 card-lint + 校验断链 / 自跳 / 孤岛子卡 / 返回首页入口 / 视觉统一。
     草稿阶段用 --allow-refs 允许 data-id="@slug"；上线前不加该参数确保全部替换为真实 publicId。

  preview <suiteDir> [--out <dir>] [--json]
     生成整套离线可互跳 HTML 预览（默认输出到 <suiteDir>/.suite-preview/），浏览器直接点通全链路。

  bind <suiteDir> <slug> <pageId> [publicId]
     将 card-cms create 得到的 pageId（自动推导 publicId）写入 suite.json。

  resolve <suiteDir> [--dry-run] [--json]
     将套件内所有 page.md 的 data-id="@slug" 替换为 suite.json 里的真实 publicId。`;

function parseCli(argv) {
  const options = { designStrict: false, allowRefs: false, json: false, dryRun: false, out: '', help: false };
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--design-strict') options.designStrict = true;
    else if (arg === '--allow-refs' || arg === '--allow-card-ref') options.allowRefs = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--out' || arg === '-o') options.out = argv[++i] || '';
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('-')) throw new Error(`未知参数：${arg}`);
    else positionals.push(arg);
  }
  return { options, positionals };
}

function main(argv) {
  const { options, positionals } = parseCli(argv);
  const cmd = positionals.shift();
  if (options.help || !cmd || cmd === 'help') {
    console.log(USAGE);
    return 0;
  }

  if (cmd === 'check') {
    const dir = positionals.shift();
    if (!dir) throw new Error('用法：card-suite check <suiteDir> [--design-strict] [--allow-refs] [--json]');
    const report = checkSuite(dir, options);
    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`\n■ 多卡套件：${report.name}（共 ${report.cardCount} 张，入口：${report.entry}）`);
      for (const r of report.suiteRed) console.log(`  🔴 [套件] ${r}`);
      for (const y of report.suiteYellow) console.log(`  🟡 [套件] ${y}`);
      for (const c of report.cards) {
        const badge = c.slug === report.entry ? '首页' : '子卡';
        console.log(`\n  ▸ [${badge}] ${c.slug}（${c.title}）${c.publicId ? ` · ${c.publicId}` : ''}`);
        for (const r of c.red) console.log(`    🔴 ${r}`);
        for (const y of c.yellow) console.log(`    🟡 ${y}`);
        if (!c.red.length && !c.yellow.length) console.log('    ✓ 红黄灯清零');
      }
      console.log(report.ok
        ? `\n✓ 套件校验通过（红灯 0，黄灯 ${report.totalYellow}）`
        : `\n✗ 套件校验未通过（红灯 ${report.totalRed}，黄灯 ${report.totalYellow}）`);
    }
    return report.ok ? 0 : 1;
  }

  if (cmd === 'preview') {
    const dir = positionals.shift();
    if (!dir) throw new Error('用法：card-suite preview <suiteDir> [--out <dir>] [--json]');
    const result = previewSuite(dir, options.out);
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`已生成多卡可互跳预览（${result.outputs.length} 张）：`);
      console.log(`  入口首页：${result.entry}`);
      for (const item of result.outputs) {
        console.log(`  - [${item.slug}] ${item.out} (${item.bytes} B)`);
      }
    }
    return 0;
  }

  if (cmd === 'bind') {
    const [dir, slug, pageId, publicId] = positionals;
    if (!dir || !slug || !pageId) throw new Error('用法：card-suite bind <suiteDir> <slug> <pageId> [publicId]');
    const result = bindCard(dir, slug, pageId, publicId);
    if (options.json) console.log(JSON.stringify(result, null, 2));
    else console.log(`已绑定 [${result.slug}] → pageId=${result.pageId} / publicId=${result.publicId}`);
    return 0;
  }

  if (cmd === 'resolve') {
    const dir = positionals.shift();
    if (!dir) throw new Error('用法：card-suite resolve <suiteDir> [--dry-run] [--json]');
    const result = resolveSuite(dir, { dryRun: options.dryRun });
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (!result.ok) {
      console.log('✗ 解析失败：');
      for (const e of result.errors) console.log(`  🔴 ${e}`);
    } else {
      const verb = options.dryRun ? '预计替换' : '已替换';
      if (!result.changes.length) console.log('✓ 没有待替换的 @slug 草稿引用');
      else {
        for (const item of result.changes) console.log(`  ✓ [${item.slug}] ${verb} ${item.replaced} 处引用`);
      }
    }
    return result.ok ? 0 : 1;
  }

  throw new Error(`未知命令：${cmd}\n${USAGE}`);
}

const isMain = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(path.resolve(entry)) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (cause) {
    console.error(`card-suite: ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 2;
  }
}

export { loadSuite, checkSuite, previewSuite, bindCard, resolveSuite, derivePublicId, main };
