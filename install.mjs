#!/usr/bin/env node
// Install this skill into a shared agent skills folder so every skills-aware
// agent (WorkBuddy / Claude Code / Codex / DeepSeek Harness …) can find it.
//
//   node install.mjs                 # copy into ~/.agents/skills/houxue-card-maker
//   node install.mjs --link          # junction/symlink instead of copy (stays in sync)
//   node install.mjs --target <dir>  # install into <dir>/houxue-card-maker
//   node install.mjs --force         # replace an existing installation
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const NAME = 'houxue-card-maker';

/**
 * @param {string[]} argv
 * @returns {{ link: boolean, force: boolean, target: string }}
 */
function parse(argv) {
  const options = { link: false, force: false, target: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--link') options.link = true;
    else if (token === '--force') options.force = true;
    else if (token === '--target') {
      options.target = argv[index + 1] || '';
      index += 1;
    }
  }
  return options;
}

const options = parse(process.argv.slice(2));
const agentsHome = process.env.DSH_AGENTS_HOME || path.join(os.homedir(), '.agents');
const targetRoot = options.target ? path.resolve(options.target) : path.join(agentsHome, 'skills');
const destination = path.join(targetRoot, NAME);

await fs.mkdir(targetRoot, { recursive: true });

const existing = await fs.lstat(destination).catch(() => null);
const exists = Boolean(existing);
// 防止 `install --target <技能所在目录>`：destination 会等于 SOURCE 自己，
// 带 --force 时先 rm 再 cp 会把唯一一份源目录删掉。直接拒绝，让人换 target。
const sameAsSource = path.resolve(destination) === path.resolve(SOURCE);
if (sameAsSource) {
  console.error(`目标就是技能源目录本身：${destination}\n换一个 --target，避免 --force 把源目录删掉。`);
  process.exitCode = 1;
} else if (exists && !options.force) {
  console.error(`目标已存在：${destination}\n加 --force 覆盖。`);
  process.exitCode = 1;
} else {
  if (existing) {
    // --link 装出来的是 junction/symlink：只删链接本身，绝不递归跟进目标目录，
    // 否则 --force 重装可能顺着链接把源目录删掉。
    if (existing.isSymbolicLink()) await fs.unlink(destination);
    else await fs.rm(destination, { recursive: true, force: true });
  }
  if (options.link) {
    // A junction keeps the installed skill in sync with this folder on Windows
    // and needs no elevation; other platforms get a plain directory symlink.
    await fs.symlink(SOURCE, destination, process.platform === 'win32' ? 'junction' : 'dir');
    console.log(`已链接：${destination} → ${SOURCE}`);
  } else {
    await fs.cp(SOURCE, destination, { recursive: true });
    console.log(`已复制：${SOURCE} → ${destination}`);
  }
  console.log('任何支持 skills 的 Agent 都会在目录里看到它。');
  console.log(`试试：node "${path.join(destination, 'scripts', 'card-cms.mjs')}" status`);
}
