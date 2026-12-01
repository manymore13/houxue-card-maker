#!/usr/bin/env node
// 厚雪卡片制作 CLI — a standalone driver for card pages.
//
// It is the portable half of the `houxue-card-maker` skill: any agent that can
// run a shell (WorkBuddy, Claude Code, Codex, …) can create, upload, preview and
// publish card landing pages without the DeepSeek Harness plugin.
//
// Node 18+ only (global fetch/FormData/Blob). No npm dependencies.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { qrPng } from './qr-png.mjs';

const DEFAULT_CMS_BASE = 'https://wcard.value888.site';
const DEFAULT_SITE_BASE = 'https://wcard.value888.site';
const POLL_INTERVAL_MS = 2000;
/** 只允许把 token / 上传内容发到平台自己的域名；自建环境必须显式开启逃生门。 */
const TRUSTED_HOSTS = new Set(['wcard.value888.site']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * 校验一个 base URL 能不能作为凭据目标。只放行 HTTPS + 平台域名（本机调试除外），
 * 防止 `CARD_API_BASE=https://attacker.example` 把 Bearer/refreshToken/verifier 全送出去。
 * 自建部署用 `CARD_ALLOW_CUSTOM_BASE=1` 显式承担风险。
 * @param {URL} parsed
 * @param {string} label
 * @param {Record<string, string | undefined>} env
 */
function assertTrustedHost(parsed, label, env) {
  if (parsed.username || parsed.password) throw new Error(`${label} 不能包含用户名/密码`);
  const loopback = LOOPBACK_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !loopback) {
    throw new Error(`${label} 必须使用 https://（本机调试除外）`);
  }
  if (!loopback && !TRUSTED_HOSTS.has(parsed.hostname) && env.CARD_ALLOW_CUSTOM_BASE !== '1') {
    throw new Error(
      `${label} 指向未授权域名 ${parsed.hostname}：只允许 ${[...TRUSTED_HOSTS].join(', ')}；`
      + '确有自建环境请显式设置 CARD_ALLOW_CUSTOM_BASE=1，否则 token 可能被发往第三方',
    );
  }
}

/**
 * @param {string} raw
 * @param {string} label
 * @param {Record<string, string | undefined>} env
 * @returns {URL}
 */
function checkBase(raw, label, env) {
  let parsed;
  try {
    parsed = new URL(String(raw));
  } catch {
    throw new Error(`${label} 不是合法地址：${raw}`);
  }
  assertTrustedHost(parsed, label, env);
  if (parsed.search || parsed.hash) throw new Error(`${label} 不能带查询参数或锚点`);
  return parsed;
}

/**
 * Print one line to the command's stdout.
 * @param {{ out: (line: string) => void }} io
 * @param {string} line
 */
function say(io, line) {
  io.out(line);
}

/**
 * Read a small JSON file, returning `null` when it is missing or damaged.
 * @param {string} file
 * @returns {Promise<any | null>}
 */
async function readJsonFile(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Best-effort tighten a file so only the current user can read it. Session files
 * carry bearer/refresh tokens, so we don't want group/other read on POSIX; on
 * Windows we fall back to an icacls grant for the current user only. Failures
 * are ignored — permission hardening must never break a normal command.
 * @param {string} file
 * @returns {Promise<void>}
 */
async function restrictFile(file) {
  if (process.platform === 'win32') {
    try {
      const { execFile } = await import('node:child_process');
      const user = process.env.USERNAME || process.env.USER;
      if (user) {
        // 只给 icacls 它需要的系统变量，不把 CARD_TOKEN 等凭据继承给子进程。
        const cleanEnv = {
          SystemRoot: process.env.SystemRoot,
          PATH: process.env.PATH,
          USERPROFILE: process.env.USERPROFILE,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
        };
        await new Promise((resolve) => {
          execFile('icacls', [file, '/inheritance:r', '/grant:r', `${user}:F`], { env: cleanEnv }, () => resolve(undefined));
        });
      }
    } catch {
      /* best effort */
    }
    return;
  }
  try {
    await fs.chmod(file, 0o600);
  } catch {
    /* best effort */
  }
}

/**
 * Write JSON atomically (temp file + rename), creating the directory first.
 * The temp file is created 0600 so tokens are never briefly world-readable, and
 * the final file is tightened again afterwards.
 * @param {string} file
 * @param {unknown} value
 * @returns {Promise<void>}
 */
async function writeJsonFile(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(temporary, file);
  await restrictFile(file);
}

/**
 * Create the data directory and keep it out of git when it lives inside a repo
 * (sandboxed agents point `CARD_DATA_DIR` at the workspace).
 * @param {string} directory
 * @returns {Promise<void>}
 */
async function ensureDataDir(directory) {
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, '.gitignore'), '*\n', { flag: 'wx' }).catch(() => undefined);
}

/**
 * Split argv into a command, positional arguments and `--flag value` options.
 * A flag given twice keeps every value as an array (e.g. repeated `--set`).
 * @param {string[]} argv
 * @returns {{ command: string, args: string[], options: Record<string, string | boolean | string[]> }}
 */
function parseArgs(argv) {
  const args = [];
  const options = {};
  const assign = (key, value) => {
    if (options[key] === undefined) options[key] = value;
    else if (Array.isArray(options[key])) options[key].push(value);
    else options[key] = [options[key], value];
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      args.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      assign(key, true);
      continue;
    }
    assign(key, next);
    index += 1;
  }
  return { command: args.shift() || 'help', args, options };
}

/**
 * Every value of a possibly repeated flag.
 * @param {string | boolean | string[] | undefined} value
 * @returns {string[]}
 */
function asList(value) {
  if (value === undefined || value === true) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Build the runtime context: resolved endpoints, data directory and I/O.
 * @param {{ out?: (line: string) => void, err?: (line: string) => void, env?: Record<string, string | undefined> }} [io]
 * @returns {{ cmsBase: string, siteBase: string, dataDir: string, sessionFile: string, out: (line: string) => void, err: (line: string) => void, env: Record<string, string | undefined> }}
 */
function createContext(io = {}) {
  const env = io.env || process.env;
  const dataDir = env.CARD_DATA_DIR || path.join(os.homedir(), '.houxue-card');
  return {
    cmsBase: String(env.CARD_API_BASE || DEFAULT_CMS_BASE).replace(/\/+$/, ''),
    siteBase: String(env.CARD_SITE_BASE || DEFAULT_SITE_BASE).replace(/\/+$/, ''),
    dataDir,
    sessionFile: path.join(dataDir, 'sessions.json'),
    pendingFile: path.join(dataDir, 'login-pending.json'),
    deviceFile: path.join(dataDir, 'device.json'),
    out: io.out || ((line) => process.stdout.write(`${line}\n`)),
    err: io.err || ((line) => process.stderr.write(`${line}\n`)),
    env,
  };
}

/**
 * The CLI is one "device": keep a stable id so logging in again replaces the
 * previous CLI session instead of piling up a new entry under 登录设备.
 * @param {ReturnType<typeof createContext>} context
 * @returns {Promise<string>}
 */
async function cliDeviceId(context) {
  const cached = await readJsonFile(context.deviceFile);
  const existing = cached && typeof cached.id === 'string' ? cached.id : '';
  if (/^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
  const id = `cli_${randomUUID().replace(/-/g, '')}`.slice(0, 64);
  await writeJsonFile(context.deviceFile, { id, createdAt: new Date().toISOString() }).catch(() => undefined);
  return id;
}

/**
 * One CMS request; non-2xx answers become an Error carrying the CMS code.
 * @param {ReturnType<typeof createContext>} context
 * @param {string} pathname
 * @param {{ token?: string, method?: string, json?: unknown, body?: BodyInit, headers?: Record<string, string>, timeoutMs?: number }} [options]
 * @returns {Promise<{ status: number, text: string, headers: Headers }>}
 */
async function api(context, pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  headers['x-device-id'] = await cliDeviceId(context);
  let body = options.body;
  if (options.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  const target = `${context.cmsBase}${pathname}`;
  // Bearer token 只会发到 HTTPS（本机调试除外）；别人让你改 CARD_API_BASE 时，
  // 这一条能挡住把 token 明文发到 http:// 第三方地址的最常见事故。
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    throw new Error(`CMS 地址不合法：${context.cmsBase}`);
  }
  // 关键：只校验协议不够，必须校验 host——否则攻击者给的 https://attacker.example
  // 仍会收到 Authorization 头、refreshToken 和 verifier。
  assertTrustedHost(parsed, 'CARD_API_BASE', context.env);

  let response;
  try {
    response = await fetch(target, {
      method: options.method || 'GET',
      headers,
      body,
      // 不跟随重定向：避免把 Authorization 带到别的源；也不让挂起的端点卡死 Agent。
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs || 30_000),
    });
  } catch (error) {
    throw new Error(`无法连接 CMS（${context.cmsBase}）：${error instanceof Error ? error.message : error}`);
  }
  const text = await response.text();
  if (response.status >= 400) {
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    // 402 是套餐闸门（卡位满 / 小程序码 / 素材类型或容量超限）。引导留在 Agent 内用 buy / redeem 解决，不跳转 Web 后台。
    const code = String(parsed?.code || `cms_${response.status}`);
    let hint = '';
    if (response.status === 402) {
      hint = '\n在 Agent 内查看并开通套餐：card-cms buy（有体验券可用：card-cms redeem <券码>）';
    } else if (code === 'max_term_exceeded') {
      hint = '\n账号剩余有效期叠加已达 5 年上限，暂无需继续续费。';
    }
    throw new Error(`[${code}] ${parsed?.error || text.slice(0, 300) || `HTTP ${response.status}`}${hint}`);
  }
  return { status: response.status, text, headers: response.headers };
}

/**
 * Parse a JSON CMS body, tolerating an empty one.
 * @param {{ text: string }} response
 * @returns {any}
 */
function bodyOf(response) {
  try {
    return response.text ? JSON.parse(response.text) : null;
  } catch {
    return null;
  }
}

/**
 * Newest stored session, or null.
 * @param {any} store
 * @returns {any | null}
 */
function pickSession(store) {
  if (!store || !Array.isArray(store.sessions) || store.sessions.length === 0) return null;
  const preferred = store.sessions.find((entry) => entry.sid === store.lastSid);
  return preferred || store.sessions[store.sessions.length - 1];
}

/**
 * Persist a refreshed session back into the shared store.
 * @param {ReturnType<typeof createContext>} context
 * @param {any} record
 * @returns {Promise<void>}
 */
async function saveSession(context, record) {
  await ensureDataDir(context.dataDir);
  const store = (await readJsonFile(context.sessionFile)) || { sessions: [], lastSid: null };
  store.sessions = (Array.isArray(store.sessions) ? store.sessions : []).filter((entry) => entry.sid !== record.sid);
  store.sessions.push(record);
  store.lastSid = record.sid;
  await writeJsonFile(context.sessionFile, store);
}

/**
 * Access token for the next call: `CARD_TOKEN`, or the stored session refreshed
 * when it is about to expire.
 * @param {ReturnType<typeof createContext>} context
 * @returns {Promise<string>}
 */
async function accessToken(context) {
  if (context.env.CARD_TOKEN) return context.env.CARD_TOKEN;
  const store = await readJsonFile(context.sessionFile);
  const record = pickSession(store);
  if (!record) throw new Error('还没有登录：先运行 `card-cms.mjs login`（或设置 CARD_TOKEN）');
  if (record.refreshExpiresAt && record.refreshExpiresAt < Date.now()) {
    throw new Error('登录已过期：重新运行 `card-cms.mjs login`');
  }
  if (record.expiresAt - 90_000 < Date.now() && record.refreshToken) {
    const refreshed = bodyOf(await api(context, '/api/auth/refresh', {
      method: 'POST',
      json: { refreshToken: record.refreshToken },
    }));
    const now = Date.now();
    const next = {
      ...record,
      token: String(refreshed.token || ''),
      refreshToken: String(refreshed.refreshToken || record.refreshToken),
      expiresAt: now + Number(refreshed.expiresIn || 7200) * 1000,
      refreshExpiresAt: refreshed.refreshExpiresIn ? now + Number(refreshed.refreshExpiresIn) * 1000 : record.refreshExpiresAt,
      user: refreshed.user || record.user,
      workspace: refreshed.workspace || record.workspace,
      role: refreshed.role || record.role,
      permissions: Array.isArray(refreshed.permissions) ? refreshed.permissions : record.permissions,
      updatedAt: now,
    };
    await saveSession(context, next);
    return next.token;
  }
  return record.token;
}

/**
 * Save a data-URL QR code next to the session store.
 * @param {ReturnType<typeof createContext>} context
 * @param {string} ticket
 * @param {string} qr
 * @returns {Promise<string>} file path, or '' when the payload was not an image
 */
async function saveQr(context, ticket, qr, customOut) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(qr || ''));
  if (!match) return '';
  const extension = match[1].includes('jpeg') ? 'jpg' : 'png';
  let file;
  if (typeof customOut === 'string' && customOut.trim()) {
    file = resolveQrOut(customOut, `.${extension}`);
    await fs.mkdir(path.dirname(file), { recursive: true });
  } else {
    const directory = path.join(context.dataDir, 'login');
    await ensureDataDir(directory);
    file = path.join(directory, `qr-${ticket.replace(/[^\w.-]/g, '_')}.${extension}`);
  }
  await fs.writeFile(file, Buffer.from(match[2], 'base64'), { mode: 0o600 });
  await restrictFile(file);
  return file;
}

async function copyFileOut(src, customOut) {
  try {
    const dest = resolveQrOut(customOut, path.extname(src) || '.png');
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(src, dest);
    return dest;
  } catch {
    return '';
  }
}

/**
 * Poll a login ticket until it leaves `pending` or the wait window closes.
 * @param {ReturnType<typeof createContext>} context
 * @param {string} ticket
 * @param {string} verifier
 * @param {number} seconds
 * @returns {Promise<{ status: string, payload: any }>}
 */
async function pollTicket(context, ticket, verifier, seconds) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const query = `ticket=${encodeURIComponent(ticket)}&verifier=${encodeURIComponent(verifier)}`;
    const payload = bodyOf(await api(context, `/api/auth/wechat/status?${query}`));
    const status = String(payload?.status || 'unknown');
    if (status !== 'pending') return { status, payload };
    if (Date.now() >= deadline) return { status, payload };
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

/** @param {string} username */
function userLabel(user) {
  return String(user?.display_name || user?.displayName || user?.nickname || user?.email || user?.id || '未知用户');
}

/**
 * Human summary of `status`.
 * @param {any} me
 * @param {any} pages
 * @param {string} cmsBase
 * @returns {string}
 */
/** 秒级时间戳 → YYYY-MM-DD；空值返回「未知」，不要打成 1970。 */
function dateText(seconds) {
  const value = Number(seconds) || 0;
  if (!value) return '未知';
  const date = new Date(value * 1000);
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 素材落盘用的文件名：只留安全字符，避免 ../ 或 Windows 保留名。 */
function safeFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop() || 'asset';
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned.slice(0, 120) : 'asset';
}

/** 分 → 人看的价格；整数不显示 .00。 */
function money(cents) {
  const value = Number(cents) || 0;
  return `¥${(value / 100).toFixed(value % 100 === 0 ? 0 : 2)}`;
}

/** 用系统默认程序打开文件；失败不抛错，调用方会把路径打出来让人自己点。 */
function openLocalFile(file) {
  const [command, argv] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', file]]
    : process.platform === 'darwin'
      ? ['open', [file]]
      : ['xdg-open', [file]];
  try {
    const child = spawn(command, argv, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/** `buy` 不带参数时的价目表：把当前套餐和可买项放一起，省得再跑一次 status。 */
function buyListText(plans, me) {
  const ent = me?.entitlement || {};
  const name = me?.planName || ent.name || me?.plan || '免费版';
  const lines = [`当前：${name}${ent.expiresAt ? ` · 到期 ${dateText(ent.expiresAt)}` : ' · 不限期限'}`];
  const skus = Array.isArray(plans?.skus) ? plans.skus : [];
  if (!skus.length) {
    lines.push('暂无可售套餐（可能都下架了），联系客服处理。');
    return lines.join('\n');
  }
  lines.push('', '可买套餐：');
  for (const sku of skus) {
    const renew = sku.renewPriceCents ? ` · 续费 ${money(sku.renewPriceCents)}` : ' · 续费同价';
    // 时长用服务端下发的 label（「3 个月」「1 年」），不要自己用 days/30 算。
    const label = sku.label || `${sku.days} 天`;
    const perDay = sku.unitCents ? ` · ${money(sku.unitCents)}/天` : '';
    lines.push(`  ${String(sku.id).padEnd(14)} ${label.padEnd(6)} ${money(sku.priceCents)}${perDay}${renew}`);
  }
  lines.push('', '下单：card-cms buy <套餐ID>（例如 buy brand_year，生成微信收款码）');
  lines.push('有体验券：card-cms redeem <券码>');
  return lines.join('\n');
}

/**
 * 轮询订单直到付款成功。
 * 网络抖动不算失败，继续等；只有 closed/refunded 才提前结束。
 * 超时前自动向服务端发起一次 sync 核单，防止微信回调延迟。
 */
async function waitForOrder(context, token, orderId, seconds, onTick) {
  const deadline = Date.now() + seconds * 1000;
  let lastReport = 0;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    try {
      const data = bodyOf(await api(context, `/api/orders/${encodeURIComponent(orderId)}`, { token }));
      const status = data?.order?.status;
      if (status === 'paid') return { paid: true, status: 'paid' };
      if (status === 'closed' || status === 'refunded') return { paid: false, status };
    } catch {
      // 轮询失败继续等：付款事实在微信侧，本地查不到不代表没付。
    }
    const left = Math.round((deadline - Date.now()) / 1000);
    if (onTick && left > 0 && lastReport - left >= 30) {
      lastReport = left;
      onTick(left);
    }
  }
  // 兜底主动向微信核一次单，避免回调延迟导致明明付了却提示超时。
  try {
    const synced = bodyOf(await api(context, `/api/orders/${encodeURIComponent(orderId)}/sync`, { method: 'POST', token, json: {} }));
    if (synced?.order?.status === 'paid') return { paid: true, status: 'paid' };
  } catch {
    // 忽略核单失败，返回 pending 供用户手动 order-sync
  }
  return { paid: false, status: 'pending' };
}

function mbText(bytes) {
  const value = Number(bytes) || 0;
  if (!value) return '0MB';
  return `${Math.max(1, Math.round(value / 1048576))}MB`;
}

function statusText(me, pages, cmsBase) {
  const used = pages?.quota?.used ?? (Array.isArray(pages?.pages) ? pages.pages.length : '?');
  const limit = pages?.quota?.limit ?? '?';
  const ent = me?.entitlement || {};
  const planName = me?.planName || ent.name || me?.plan || '免费版';
  // 0 = 不限（品牌版）：不要打印「卡位 0」，那看起来像没有额度。
  const quotaText = Number(limit) > 0 ? `卡位 ${used}/${limit}` : `${used} 张页面 · 不限卡位`;
  let planLine = `套餐：${planName}（${quotaText}）`;
  if (ent.inGracePeriod) {
    planLine += `，已于 ${dateText(ent.expiresAt)} 到期（7 天宽限期剩 ${ent.graceDaysLeft || '?'} 天：线上页面暂仍可访问，付费写操作已锁定，续费后立即恢复）`;
  } else if (me?.planExpired || ent.expired) {
    planLine += `，已于 ${dateText(ent.expiresAt)} 到期 —— 线上页面已暂停，续费后立即恢复`;
  } else if (typeof me?.planDaysLeft === 'number' || typeof ent.daysLeft === 'number') {
    const left = typeof me?.planDaysLeft === 'number' ? me.planDaysLeft : ent.daysLeft;
    planLine += `，到期 ${dateText(ent.expiresAt)}（剩 ${left} 天）`;
  } else if ((me?.plan || ent.tier || 'free') === 'free') {
    planLine += '，不限期限，底部带品牌位';
  } else {
    planLine += '，长期有效';
  }
  const quota = me?.quota;
  const assetLine = quota?.assetBytesLimit
    ? `素材空间：${mbText(quota.assetBytes)} / ${mbText(quota.assetBytesLimit)}`
    : '';
  const miniLine = ent.allowMiniCode === false
    ? '小程序码：免费版暂不支持（可生成 H5 链接与 H5 二维码，升级品牌版解锁小程序码）'
    : '小程序码：支持';
  const c = me?.contact || {};
  const contactParts = [
    c.wechat ? `微信 ${c.wechat}` : '',
    c.phone ? `手机 ${c.phone}` : '',
    c.email ? `邮箱 ${c.email}` : '',
  ].filter(Boolean);
  const contactLine = contactParts.length
    ? `提醒联系：${contactParts.join(' / ')}`
    : '提醒联系：未绑定（运行 `card-cms contact --email <邮箱> --wechat <微信号>` 接收到期提醒）';
  return [
    `登录状态：${userLabel(me?.user)}（${me?.role || '未知角色'}）`,
    me?.user?.id ? `账号 ID：${me.user.id}` : '',
    `工作区：${me?.workspace?.name || '未知'}（${cmsBase}）`,
    planLine,
    assetLine,
    miniLine,
    contactLine,
    `页面：${Array.isArray(pages?.pages) ? pages.pages.length : 0} 个，配额 ${Number(limit) > 0 ? limit : '不限'}`,
    `权限：${Array.isArray(me?.permissions) ? me.permissions.join(', ') : '未知'}`,
    '升级 / 续费：card-cms buy（查看价目与微信扫码开通）',
    '联系客服：card-cms support（生成微信客服指引扫码图与账号诊断信息）',
  ].filter(Boolean).join('\n');
}

function expiryNudgeLine(ent) {
  if (!ent || typeof ent !== 'object') return '';
  if (ent.inGracePeriod) {
    return `\n提醒：套餐已进入 7 天宽限期（剩 ${ent.graceDaysLeft || '?'} 天，期满线上页面将暂停），运行 \`card-cms buy\` 可立即续费恢复。`;
  }
  if (ent.expired) {
    return '\n提醒：套餐已到期，线上页面已暂停，运行 `card-cms buy` 可立即续费恢复。';
  }
  if (typeof ent.daysLeft === 'number' && ent.daysLeft > 0 && ent.daysLeft <= 14) {
    return `\n提醒：您的${ent.name || '品牌版'}将于 ${dateText(ent.expiresAt)} 到期（剩 ${ent.daysLeft} 天），运行 \`card-cms buy\` 可提前续费（顺延衔接）。`;
  }
  return '';
}

function reviewLabel(page) {
  const rs = String(page?.reviewStatus || page?.review_status || '');
  if (rs === 'pending') return ' [审核中]';
  if (rs === 'rejected') return ' [审核驳回]';
  return '';
}

/**
 * One readable line per page.
 * @param {any[]} pages
 * @returns {string}
 */
function pageLines(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return '还没有页面。';
  return pages.map((page) => {
    const roleTag = page.accessRole === 'editor' || page.isOwner === false ? '  [协作]' : '';
    const views = Number(page?.stats?.totalViews || 0);
    const statTag = views > 0 ? `  浏览 ${views}` : '';
    return `- ${page.id}  ${page.merchantName}  [${page.status}]${reviewLabel(page)}${roleTag}  /c/${page.publicId}${statTag}`;
  }).join('\n');
}

/**
 * The QR login in progress. A second `login --wait` must poll the same ticket
 * instead of generating a new QR (the user already scanned the first one).
 * @param {ReturnType<typeof createContext>} context
 * @returns {Promise<{ ticket: string, verifier: string, qrPath?: string, expiresAt: number } | null>}
 */
async function readPendingLogin(context) {
  const pending = await readJsonFile(context.pendingFile);
  if (!pending || typeof pending.ticket !== 'string' || typeof pending.verifier !== 'string') return null;
  if (!Number(pending.expiresAt) || Number(pending.expiresAt) < Date.now() + 5_000) {
    await clearPendingLogin(context);
    return null;
  }
  return pending;
}

/**
 * @param {ReturnType<typeof createContext>} context
 * @returns {Promise<void>}
 */
async function clearPendingLogin(context) {
  await fs.rm(context.pendingFile, { force: true }).catch(() => undefined);
}

/**
 * Run one command.
 * @param {string[]} argv
 * @param {{ out?: (line: string) => void, err?: (line: string) => void, env?: Record<string, string | undefined> }} [io]
 * @returns {Promise<number>} process exit code
 */
export async function main(argv, io = {}) {
  const context = createContext(io);
  const { command, args, options } = parseArgs(argv);
  const json = options.json === true;

  try {
    // 任何命令执行前先确认两个 base 都是可信目标，避免后续命令把凭据发到第三方。
    checkBase(context.cmsBase, 'CARD_API_BASE', context.env);
    checkBase(context.siteBase, 'CARD_SITE_BASE', context.env);
    switch (command) {
      case 'help':
      case '--help':
      case '-h': {
        say(context, HELP);
        return 0;
      }
      case 'login': {
        const wait = Number(options.wait === true ? 90 : options.wait ?? 0);
        const explicitTicket = typeof options.ticket === 'string' ? options.ticket : '';
        const explicitVerifier = typeof options.verifier === 'string' ? options.verifier : '';
        let pending = null;
        if (explicitTicket && explicitVerifier) {
          pending = { ticket: explicitTicket, verifier: explicitVerifier, qrPath: '', expiresAt: Date.now() + 300_000 };
        } else if (options.new !== true) {
          pending = await readPendingLogin(context);
        }

        if (!pending) {
          const started = bodyOf(await api(context, '/api/auth/wechat/start', { method: 'POST', json: {} }));
          const ticket = String(started?.ticket || '');
          const verifier = String(started?.verifier || '');
          const confirmCode = String(started?.confirmCode || '');
          if (!ticket) throw new Error('CMS 没有返回登录票据');
          if (!verifier) throw new Error('CMS 没有返回登录校验码（verifier），请升级服务端后重试');
          if (!/^\d{6}$/.test(confirmCode)) throw new Error('CMS 没有返回登录验证码（confirmCode），请升级服务端后重试');
          const qrPath = await saveQr(context, ticket, String(started?.qr || ''), options.out);
          pending = {
            ticket,
            verifier,
            confirmCode,
            qrPath,
            expiresAt: Date.now() + Number(started?.expiresIn || 300) * 1000,
          };
          await writeJsonFile(context.pendingFile, pending);
        } else if (typeof options.out === 'string' && pending.qrPath) {
          const copied = await copyFileOut(pending.qrPath, options.out);
          if (copied) pending = { ...pending, qrPath: copied };
        }

        if (json) {
          say(context, JSON.stringify({
            ticket: pending.ticket,
            confirmCode: pending.confirmCode || '',
            qrPath: pending.qrPath,
            expiresAt: pending.expiresAt,
          }));
        } else {
          say(context, `微信登录二维码：${pending.qrPath || '（继续使用上一次二维码；找不到就加 --new 重新生成）'}`);
          say(context, `电脑端验证码：${pending.confirmCode || '（手动接续模式无验证码）'}`);
          say(context, `ticket: ${pending.ticket}`);
          say(context, wait > 0 ? `等待扫码（最多 ${wait} 秒）…` : '用微信扫码后，在手机确认页输入上面的 6 位验证码，再运行 `login --wait 90`；会继续用这张二维码，不会重新生成。');
        }
        if (!(wait > 0)) return 0;

        const polled = await pollTicket(context, pending.ticket, pending.verifier, wait);
        if (polled.status === 'confirmed' && polled.payload?.token) {
          const now = Date.now();
          const record = {
            sid: `cli_${pending.ticket}`,
            ticket: pending.ticket,
            token: String(polled.payload.token),
            refreshToken: String(polled.payload.refreshToken || ''),
            expiresAt: now + Number(polled.payload.expiresIn || 7200) * 1000,
            refreshExpiresAt: now + Number(polled.payload.refreshExpiresIn || 30 * 24 * 3600) * 1000,
            createdAt: now,
            updatedAt: now,
            user: polled.payload.user || null,
            workspace: polled.payload.workspace || null,
            role: polled.payload.role || null,
            permissions: Array.isArray(polled.payload.permissions) ? polled.payload.permissions : [],
            device: 'card-cms cli',
            address: 'local',
          };
          await saveSession(context, record);
          await clearPendingLogin(context);
          if (json) say(context, JSON.stringify({ signedIn: true, user: record.user, workspace: record.workspace, role: record.role }));
          else say(context, `登录成功：${userLabel(record.user)}（${record.role || '未知角色'}），工作区「${record.workspace?.name || ''}」`);
          return 0;
        }
        if (polled.status === 'expired' || polled.status === 'consumed') {
          await clearPendingLogin(context);
          say(context, `二维码已失效（${polled.status}），重新运行 login --new。`);
          return 1;
        }
        say(context, `还没确认扫码（${polled.status}）。扫码后运行 login --wait 90（会继续用这张二维码）。`);
        return 2;
      }
      case 'redeem': {
        // 体验券：后台发码，用户/Agent 自己兑，不用找管理员开号。
        const code = args[0];
        if (!code) throw new Error('用法：redeem <券码>（形如 HX-7F3K-9M2Q-ABCD）');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, '/api/me/redeem', { method: 'POST', token, json: { code } }));
        if (json) {
          say(context, JSON.stringify(data, null, 2));
          return 0;
        }
        say(context, `已兑换：${data.planName || data.plan} · ${data.days} 天 · 到期 ${dateText(data.expiresAt)}`);
        if (data.upgraded) say(context, '（本次兑换把套餐升到了更高档）');
        if (typeof data.remainingUses === 'number') say(context, `这张券还剩 ${data.remainingUses} 次`);
        return 0;
      }
      case 'buy': {
        const token = await accessToken(context);
        const resumeId = typeof options.order === 'string' ? options.order : '';
        const planId = args[0] || '';
        if (!resumeId && !planId) {
          const plans = bodyOf(await api(context, '/api/plans', { token }));
          const me = bodyOf(await api(context, '/api/me', { token }));
          say(context, json ? JSON.stringify({ plans, me }, null, 2) : buyListText(plans, me));
          return 0;
        }

        let order = null;
        let codeUrl = '';
        if (resumeId) {
          // 续看上一笔：二维码 15 分钟有效，但订单还在，重新渲染即可，不重复下单。
          const data = bodyOf(await api(context, `/api/orders/${encodeURIComponent(resumeId)}`, { token }));
          order = data?.order || null;
          if (!order) throw new Error(`订单不存在：${resumeId}`);
          if (order.status === 'paid') {
            const me = bodyOf(await api(context, '/api/me/entitlements', { token }));
            const ent = me?.entitlement || {};
            if (json) say(context, JSON.stringify({ order, paid: true, entitlement: ent }, null, 2));
            else say(context, `这笔订单已开通：${order.planId} · ${order.days} 天 · 到期 ${dateText(ent.expiresAt)}`);
            return 0;
          }
          if (order.status !== 'pending') {
            say(context, `订单状态是 ${order.status}，不能再支付。重新下单：buy ${order.planId}`);
            return 1;
          }
          codeUrl = String(order.codeUrl || '');
          if (!codeUrl) throw new Error('这笔订单没有二维码（可能已关闭），请重新下单。');
        } else {
          const quantity = Math.max(1, Number(options.qty || 1) || 1);
          const data = bodyOf(await api(context, '/api/orders', {
            method: 'POST',
            token,
            json: { planId, quantity },
          }));
          order = data?.order || null;
          codeUrl = String(data?.pay?.codeUrl || order?.codeUrl || '');
          if (!codeUrl) {
            say(context, data?.hint || '订单已创建，但没拿到支付二维码；请稍后重试或联系客服。');
            return 1;
          }
        }

        const file = typeof options.out === 'string'
          ? resolveQrOut(options.out)
          : path.join(context.dataDir, `pay-${order.id}.png`);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, qrPng(codeUrl, { scale: 9 }));
        if (options.open === true && context.env.CARD_NO_OPEN !== '1') openLocalFile(file);

        const hasWait = options.wait !== undefined;
        if (!hasWait) {
          if (json) {
            say(context, JSON.stringify({ order, qrPath: file, waiting: false }, null, 2));
          } else {
            say(context, `订单 ${order.id}（单号 ${order.outTradeNo || order.id}）：${order.planId} · ${order.days} 天 · ${money(order.amountCents)}`);
            say(context, `收款二维码已保存：${file}`);
            say(context, `把收款码发给用户用微信扫码付款；用户扫码后运行 \`buy --order ${order.id} --wait 90\` 等待自动开通。`);
          }
          return 0;
        }

        const waitSeconds = Math.max(5, Math.min(900, Number(options.wait === true ? 90 : options.wait) || 90));
        if (!json) {
          say(context, `订单 ${order.id}（${money(order.amountCents)}），收款二维码：${file}`);
          say(context, `等待微信扫码付款（最多 ${waitSeconds} 秒）…`);
        }
        const outcome = await waitForOrder(context, token, order.id, waitSeconds, (left) => {
          if (!json) say(context, `等待付款… 还剩 ${left} 秒`);
        });
        if (!outcome.paid) {
          if (json) {
            say(context, JSON.stringify({ order, qrPath: file, paid: false, status: outcome.status }, null, 2));
          } else if (outcome.status === 'closed' || outcome.status === 'refunded') {
            say(context, `订单已结束（${outcome.status}），请重新下单：buy ${order.planId}`);
          } else {
            say(context, `还没收到付款结果。若用户已付款，可运行 \`order-sync ${order.id}\` 核单，或运行 \`buy --order ${order.id} --wait 90\` 继续等待。`);
          }
          return outcome.status === 'closed' || outcome.status === 'refunded' ? 1 : 2;
        }
        const me = bodyOf(await api(context, '/api/me/entitlements', { token }));
        const ent = me?.entitlement || {};
        if (json) {
          say(context, JSON.stringify({ order, paid: true, entitlement: ent }, null, 2));
        } else {
          const daysLeft = typeof ent.daysLeft === 'number' ? `（剩 ${ent.daysLeft} 天）` : '';
          say(context, `已开通：${ent.name || order.tier} · 到期 ${dateText(ent.expiresAt)}${daysLeft}`);
          say(context, '建议：运行 `card-cms contact --email <邮箱> --wechat <微信号>` 绑定到期提醒；有问题可运行 `card-cms support` 获取微信官方客服指引与诊断信息。');
        }
        return 0;
      }
      case 'support': {
        const pub = bodyOf(await api(context, '/api/public/support').catch(() => ({ text: '{}' }))) || {};
        const cfg = pub.support || {
          pageUrl: `${context.siteBase}/support`,
          qrUrl: `${context.siteBase}/support`,
          wechat: '',
          email: '',
          hours: '工作日 09:30–19:00',
        };
        let diag = null;
        try {
          const token = await accessToken(context);
          const [me, ord] = await Promise.all([
            api(context, '/api/me/entitlements', { token }).then(bodyOf).catch(() => null),
            api(context, '/api/orders?limit=1', { token }).then(bodyOf).catch(() => null),
          ]);
          const latest = Array.isArray(ord?.orders) ? ord.orders[0] : null;
          if (me) {
            diag = {
              accountId: me.accountId || '',
              plan: me.entitlement?.name || me.entitlement?.tier || '免费版',
              expiresAt: me.entitlement?.expiresAt || null,
              latestOrder: latest ? { id: latest.id, outTradeNo: latest.outTradeNo, status: latest.status } : null,
            };
          }
        } catch {
          // 未登录也能获取客服入口
        }
        const qrTarget = String(cfg.qrUrl || cfg.pageUrl || `${context.siteBase}/support`);
        const qrFile = typeof options.out === 'string'
          ? resolveQrOut(options.out)
          : path.join(process.cwd(), '.card-preview', 'support-qr.png');
        await fs.mkdir(path.dirname(qrFile), { recursive: true });
        await fs.writeFile(qrFile, qrPng(qrTarget, { scale: 9 }));
        if (json) {
          say(context, JSON.stringify({ support: cfg, qrPath: qrFile, diagnostic: diag }, null, 2));
        } else {
          say(context, `客服扫码图片已保存：${qrFile}（微信扫码打开客服指引页）`);
          say(context, `微信官方客服：打开微信小程序「厚雪微卡片 → 我的 → 联系客服」`);
          say(context, `客服页链接：${cfg.pageUrl || `${context.siteBase}/support`}`);
          if (cfg.wechat) say(context, `客服微信号：${cfg.wechat}`);
          if (cfg.email) say(context, `支持邮箱：${cfg.email}`);
          if (cfg.hours) say(context, `服务时间：${cfg.hours}`);
          if (diag) {
            const parts = [
              diag.accountId ? `账号 ID：${diag.accountId}` : '',
              `套餐：${diag.plan}${diag.expiresAt ? `（到期 ${dateText(diag.expiresAt)}）` : ''}`,
              diag.latestOrder ? `最近单号：${diag.latestOrder.outTradeNo || diag.latestOrder.id} [${diag.latestOrder.status}]` : '',
            ].filter(Boolean);
            say(context, `\n发给客服的诊断摘要（直接复制）：\n  ${parts.join(' | ')}`);
          }
        }
        return 0;
      }
      case 'contact': {
        const token = await accessToken(context);
        const hasPatch = options.wechat !== undefined || options.phone !== undefined || options.email !== undefined;
        if (!hasPatch) {
          const data = bodyOf(await api(context, '/api/me/contact', { token }));
          const c = data?.contact || {};
          if (json) {
            say(context, JSON.stringify(data, null, 2));
          } else {
            const items = [
              c.wechat ? `微信号：${c.wechat}` : '',
              c.phone ? `手机号：${c.phone}` : '',
              c.email ? `邮箱：${c.email}` : '',
            ].filter(Boolean);
            say(context, items.length ? `已绑定到期提醒与售后联系方式：\n  ${items.join('\n  ')}` : '尚未绑定联系方式。运行 `card-cms contact --email <邮箱> --wechat <微信号>` 绑定，避免套餐到期错过续费。');
          }
          return 0;
        }
        const patch = {};
        if (options.wechat !== undefined) patch.wechat = options.wechat === true ? '' : String(options.wechat);
        if (options.phone !== undefined) patch.phone = options.phone === true ? '' : String(options.phone);
        if (options.email !== undefined) patch.email = options.email === true ? '' : String(options.email);
        const data = bodyOf(await api(context, '/api/me/contact', { method: 'PATCH', token, json: patch }));
        if (json) {
          say(context, JSON.stringify(data, null, 2));
        } else {
          say(context, `已保存提醒联系方式：${data?.summary || '已清空'}`);
          say(context, '到期前 7 天、到期前 1 天及宽限期最后 1 天将按已绑定方式提醒您续费。');
        }
        return 0;
      }
      case 'orders': {
        const token = await accessToken(context);
        const data = bodyOf(await api(context, '/api/orders', { token }));
        const orders = Array.isArray(data?.orders) ? data.orders : [];
        if (json) {
          say(context, JSON.stringify({ orders }, null, 2));
          return 0;
        }
        if (orders.length === 0) {
          say(context, '还没有订单记录。');
          return 0;
        }
        for (const item of orders) {
          const trade = item.outTradeNo ? ` (${item.outTradeNo})` : '';
          say(context, `- ${item.id}${trade}  ${item.planId}  ${item.days} 天  ${money(item.amountCents)}  [${item.status}]  ${dateText(item.createdAt)}`);
        }
        const pending = orders.find((item) => item.status === 'pending');
        if (pending) {
          say(context, `\n待支付订单 ${pending.id}：继续等待 \`buy --order ${pending.id} --wait 90\`，核单 \`order-sync ${pending.id}\`，关闭 \`order-close ${pending.id}\`。`);
        }
        return 0;
      }
      case 'order-sync': {
        const orderId = args[0];
        if (!orderId) throw new Error('用法：order-sync <orderId>');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/orders/${encodeURIComponent(orderId)}/sync`, { method: 'POST', token, json: {} }));
        const order = data?.order || {};
        if (order.status === 'paid') {
          const me = bodyOf(await api(context, '/api/me/entitlements', { token }));
          const ent = me?.entitlement || {};
          if (json) say(context, JSON.stringify({ ...data, entitlement: ent }, null, 2));
          else say(context, `订单 ${order.id || orderId} 已支付并开通：${ent.name || order.tier || '品牌版'} · 到期 ${dateText(ent.expiresAt)}`);
          return 0;
        }
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `订单 ${order.id || orderId} 暂未付款（状态 ${order.status || 'pending'}${data?.tradeState ? ` / 微信 ${data.tradeState}` : ''}）。`);
        return 0;
      }
      case 'order-close': {
        const orderId = args[0];
        if (!orderId) throw new Error('用法：order-close <orderId>');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/orders/${encodeURIComponent(orderId)}/close`, { method: 'POST', token, json: {} }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `已关闭订单 ${data?.order?.id || orderId}。`);
        return 0;
      }
      case 'status': {
        const token = await accessToken(context);
        const me = bodyOf(await api(context, '/api/me', { token }));
        const pages = bodyOf(await api(context, '/api/pages', { token }));
        say(context, json ? JSON.stringify({ me, pages }, null, 2) : statusText(me, pages, context.cmsBase));
        return 0;
      }
      case 'pages': {
        const token = await accessToken(context);
        const data = bodyOf(await api(context, '/api/pages', { token }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `${pageLines(data?.pages)}${expiryNudgeLine(data?.entitlement)}`);
        return 0;
      }
      case 'page': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：page <pageId>');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { token }));
        const source = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/source`, { token }));
        if (json) {
          say(context, JSON.stringify({ page: data?.page, source }, null, 2));
          return 0;
        }
        const page = data?.page || {};
        const custom = Boolean(page.customSource || source?.customSource || source?.md || source?.css);
        const reviewStatus = String(page.reviewStatus || page.review_status || '');
        const reviewText = reviewStatus ? `，审核 ${reviewStatus}` : '';
        say(context, `页面：${page.merchantName}（${page.status}${reviewText}，${custom ? '自定义源码' : '还没有写源码'}）`);
        if (page.rejectReason) say(context, `驳回原因：${page.rejectReason}`);
        say(context, `公开地址：${context.siteBase}/c/${page.publicId}`);
        say(context, `源码：md ${source?.md?.length || 0} 字符 / css ${source?.css?.length || 0} 字符`);
        say(context, `素材：${Array.isArray(page.assets) ? page.assets.length : 0} 个`);
        if (page.stats) {
          const s = page.stats;
          say(context, `访问统计：累计 ${Number(s.totalViews || 0)} 次浏览 / ${Number(s.totalClicks || 0)} 次点击（近 7 天 ${Number(s.views7 || 0)} 浏览，近 30 天 ${Number(s.views30 || 0)} 浏览）`);
        }
        return 0;
      }
      case 'create': {
        const merchantName = args[0];
        if (!merchantName) throw new Error('用法：create <merchantName> [--title 标题]');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, '/api/pages', {
          method: 'POST',
          token,
          json: { merchantName, ...(typeof options.title === 'string' ? { title: options.title } : {}) },
        }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `已创建：${data?.page?.id}  ${data?.page?.merchantName}  /c/${data?.page?.publicId}`);
        return 0;
      }
      case 'export': {
        // 把一张页面导出成一个目录：源码 + 全部素材 + manifest。
        // 作用有两个：用户随时能带走自己的东西（不锁客），我们也有一条
        // 不依赖 D1/R2 的备份路径。
        const pageId = args[0];
        if (!pageId) throw new Error('用法：export <pageId> [--out 目录]');
        const token = await accessToken(context);
        const pageData = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { token }));
        const page = pageData?.page || {};
        const source = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/source`, { token }));
        const assetsData = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/assets`, { token }));
        const assets = Array.isArray(assetsData?.assets) ? assetsData.assets : [];

        const outDir = path.resolve(typeof options.out === 'string' ? options.out : `card-export-${pageId}`);
        await fs.mkdir(path.join(outDir, 'assets'), { recursive: true });
        await fs.writeFile(path.join(outDir, 'page.md'), toCardFence(source?.md), 'utf8');
        await fs.writeFile(path.join(outDir, 'page.css'), String(source?.css || ''), 'utf8');

        const saved = [];
        for (const asset of assets) {
          const name = safeFileName(asset.filename || asset.id);
          const url = String(asset.url || `/a/${asset.id}`);
          const target = /^https?:\/\//i.test(url) ? url : `${context.siteBase}${url}`;
          try {
            // 只对自家域名带 token（素材以后可能改成需要登录才能看）；
            // 外链素材绝不能带，否则等于把 Bearer 送给第三方。
            const headers = target.startsWith(context.siteBase) ? { authorization: `Bearer ${token}` } : {};
            const response = await fetch(target, { headers, signal: AbortSignal.timeout(30_000) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const buffer = Buffer.from(await response.arrayBuffer());
            await fs.writeFile(path.join(outDir, 'assets', name), buffer);
            saved.push({ file: `assets/${name}`, bytes: buffer.length, url });
          } catch (error) {
            // 单个素材失败不中断导出：源码才是最重要的，缺文件在 manifest 里标出来。
            saved.push({ file: '', url, error: error instanceof Error ? error.message : String(error) });
          }
        }

        const manifest = {
          pageId,
          title: page.title || '',
          merchantName: page.merchantName || '',
          publicId: page.publicId || '',
          status: page.status || '',
          exportedAt: new Date().toISOString(),
          source: { md: 'page.md', css: 'page.css' },
          assets: saved,
        };
        await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

        if (json) {
          say(context, JSON.stringify(manifest, null, 2));
        } else {
          const okCount = saved.filter((item) => item.file).length;
          say(context, `已导出到：${outDir}`);
          say(context, `源码：page.md（${String(source?.md || '').length} 字符） / page.css（${String(source?.css || '').length} 字符）`);
          say(context, `素材：成功 ${okCount} / 共 ${saved.length}`);
          for (const item of saved.filter((row) => row.error)) {
            say(context, `  下载失败 ${item.url}：${item.error}`);
          }
        }
        return 0;
      }
      case 'source': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：source <pageId>');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/source`, { token }));
        const md = toCardFence(data?.md);
        if (json) say(context, JSON.stringify({ ...data, md }, null, 2));
        else {
          say(context, `<!-- md (${md.length} chars) -->`);
          say(context, md);
          say(context, `<!-- css (${data?.css?.length || 0} chars) -->`);
          say(context, String(data?.css || ''));
        }
        return 0;
      }
      case 'write': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：write <pageId> --md <file|-> [--css <file|->]');
        const md = toEngineFence(await readInput(options.md, context));
        if (!md || !md.trim()) throw new Error('write 需要 --md <file>（页面 Markdown）');
        const css = await readInput(options.css, context);
        const token = await accessToken(context);
        const patch = { mdSource: md };
        if (css !== undefined) patch.cssSource = css;
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { method: 'PATCH', token, json: patch }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `已写入 ${md.length} 字符 Markdown${css !== undefined ? ` / ${css.length} 字符 CSS` : ''}。下一步 preview。`);
        return 0;
      }
      case 'upload': {
        const [pageId, file] = args;
        if (!pageId || !file) throw new Error('用法：upload <pageId> <file>');
        const absolute = path.resolve(file);
        const stat = await fs.stat(absolute).catch(() => null);
        if (!stat || !stat.isFile()) throw new Error(`读不到文件：${absolute}`);
        if (stat.size > 25 * 1024 * 1024) throw new Error('文件超过 25MB：先压缩，或改用 PDF/图片');
        const bytes = await fs.readFile(absolute);
        const form = new FormData();
        form.append('file', new Blob([bytes], { type: mimeOf(absolute) }), path.basename(absolute));
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/assets`, {
          method: 'POST',
          token,
          body: form,
          timeoutMs: 120_000,
        }));
        const asset = data?.asset || {};
        const url = `${context.siteBase}${asset.url || `/a/${asset.id}`}`;
        const size = Number(asset.sizeBytes ?? asset.size ?? bytes.length);
        if (json) say(context, JSON.stringify({ asset, url }, null, 2));
        else say(context, `已上传：${asset.filename || path.basename(absolute)}（${asset.kind || 'file'}，${Math.round(size / 1024)}KB，检测 ${asset.checkStatus || 'pending'}）\n${url}\n注意：素材是公开地址，别传身份证、合同等私密文件；上传后会异步做内容检测，判违规的素材会被删除。`);
        return 0;
      }
      case 'assets': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：assets <pageId>');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/assets`, { token }));
        const assets = Array.isArray(data?.assets) ? data.assets : [];
        if (json) say(context, JSON.stringify({ assets, siteBase: context.siteBase }, null, 2));
        else if (assets.length === 0) say(context, '这个页面还没有素材。');
        else say(context, assets.map((asset) => {
          const size = Number(asset.sizeBytes ?? asset.size ?? 0);
          const url = asset.url || `/a/${asset.id}`;
          return `- ${asset.filename}  ${asset.kind || 'file'}  ${Math.round(size / 1024)}KB  [${asset.checkStatus || 'legacy'}]\n  ${context.siteBase}${url}`;
        }).join('\n'));
        return 0;
      }
      case 'update': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：update <pageId> [--merchant-name 名称] [--title 标题]');
        const patch = {};
        if (typeof options['merchant-name'] === 'string') patch.merchantName = options['merchant-name'];
        if (typeof options.title === 'string') patch.title = options.title;
        if (Object.keys(patch).length === 0) {
          throw new Error('update 没有要改的内容：用 --merchant-name / --title');
        }
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { method: 'PATCH', token, json: patch }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else say(context, `已更新「${data?.page?.merchantName}」：${Object.keys(patch).join(', ')}`);
        return 0;
      }
      case 'texts': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：texts <pageId> [--json]');
        const token = await accessToken(context);
        const response = await api(context, `/api/pages/${encodeURIComponent(pageId)}/preview`, {
          method: 'POST',
          token,
          headers: { 'content-type': 'application/json' },
          json: {},
        });
        const map = parseTextMap(response.text);
        const entries = Object.entries(map).map(([key, value]) => ({ key, text: String(value?.text ?? '') }));
        if (json) say(context, JSON.stringify({ texts: entries }, null, 2));
        else if (entries.length === 0) say(context, '没有找到可编辑的文字节点（页面可能是空的）。');
        else say(context, entries.map((entry, index) => `${index + 1}. [${entry.key}] ${entry.text}`).join('\n'));
        return 0;
      }
      case 'text': {
        const pageId = args[0];
        if (!pageId) throw new Error("用法：text <pageId> --set c19='新文案' [--unset c20] [--json]");
        const sets = asList(options.set);
        const unsets = asList(options.unset);
        if (sets.length === 0 && unsets.length === 0) throw new Error('text 需要 --set key=文案 或 --unset key');
        const token = await accessToken(context);
        const pageData = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { token }));
        const overrides = { ...(pageData?.page?.textOverrides || {}) };
        for (const pair of sets) {
          const index = pair.indexOf('=');
          if (index <= 0) throw new Error(`--set 需要 key=文案，收到：${pair}`);
          overrides[pair.slice(0, index)] = pair.slice(index + 1);
        }
        for (const key of unsets) delete overrides[key];
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/text`, {
          method: 'PATCH',
          token,
          json: { textOverrides: overrides },
        }));
        if (json) say(context, JSON.stringify(data, null, 2));
        else {
          say(context, `已保存文字覆盖（共 ${Object.keys(overrides).length} 条）`);
          for (const pair of sets) say(context, `- ${pair}`);
          if (unsets.length) say(context, `已清除：${unsets.join(', ')}`);
        }
        return 0;
      }
      case 'delete': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：delete <pageId> --yes');
        if (options.yes !== true) throw new Error('删除页面不可撤销：确认后加 --yes');
        const token = await accessToken(context);
        await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { method: 'DELETE', token });
        say(context, `已删除页面 ${pageId}。`);
        return 0;
      }
      case 'delete-asset': {
        const assetId = args[0];
        if (!assetId) throw new Error('用法：delete-asset <assetId> --yes');
        if (options.yes !== true) throw new Error('删除素材不可撤销：确认后加 --yes');
        const token = await accessToken(context);
        await api(context, `/api/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE', token });
        say(context, `已删除素材 ${assetId}。`);
        return 0;
      }
      case 'qr': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：qr <pageId> [--out <file>] [--json]');
        const token = await accessToken(context);
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}`, { token }));
        const page = data?.page || {};
        if (!page.publicId) throw new Error(`页面 ${pageId} 缺少 publicId`);
        const publicUrl = `${context.siteBase}/c/${page.publicId}`;
        const file = typeof options.out === 'string'
          ? resolveQrOut(options.out)
          : path.join(process.cwd(), '.card-preview', `qr-${page.publicId}.png`);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, qrPng(publicUrl, { scale: 9 }));
        if (json) {
          say(context, JSON.stringify({ pageId: page.id || pageId, publicId: page.publicId, status: page.status, publicUrl, qrPath: file }, null, 2));
        } else {
          say(context, `H5 二维码已生成：${file}`);
          say(context, `公开地址：${publicUrl}`);
          if (page.status !== 'published') say(context, `提示：该页面当前为 ${page.status} 状态，发布后扫码即可打开。`);
        }
        return 0;
      }
      case 'mini-code': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：mini-code <pageId> [--refresh] [--out <stem>]');
        const token = await accessToken(context);
        const query = options.refresh === true ? '?refresh=1' : '';
        const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/mini-code${query}`, { token }));
        const stem = typeof options.out === 'string'
          ? assertSafeOutput(options.out)
          : path.join(process.cwd(), '.card-preview', `mini-${pageId.replace(/[^\w.-]/g, '_')}`);
        const file = await saveDataUrl(stem, data?.qr);
        if (json) {
          const { qr, ...rest } = data || {};
          say(context, JSON.stringify({ ...rest, qrPath: file }, null, 2));
        } else {
          say(context, `小程序码：${file}`);
          say(context, `公开地址：${data?.publicUrl || `${context.siteBase}/c/${data?.publicId || ''}`}（环境 ${data?.envVersion || '未知'}）`);
        }
        return 0;
      }
      case 'preview': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：preview <pageId> [--md <file>] [--css <file>] [--out <file>] [--link]');
        const token = await accessToken(context);
        const body = {};
        if (typeof options.md === 'string') {
          const md = toEngineFence(await readInput(options.md, context));
          if (!md.trim()) throw new Error('--md 文件是空的');
          body.mdSource = md;
          const css = await readInput(options.css, context);
          if (css !== undefined) body.cssSource = css;
        }
        const response = await api(context, `/api/pages/${encodeURIComponent(pageId)}/preview`, {
          method: 'POST',
          token,
          headers: { 'content-type': 'application/json' },
          json: body,
        });
        const out = typeof options.out === 'string'
          ? assertSafeOutput(options.out)
          : path.join(process.cwd(), '.card-preview', `${pageId.replace(/[^\w.-]/g, '_')}.html`);
        await fs.mkdir(path.dirname(out), { recursive: true });
        await fs.writeFile(out, response.text, { encoding: 'utf8', mode: 0o600 });
        let previewUrl = '';
        if (options.link === true) {
          const link = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/preview-link`, {
            method: 'POST',
            token,
            json: {},
          }));
          previewUrl = String(link?.url || '');
        }
        if (json) {
          say(context, JSON.stringify({
            previewPath: out,
            previewUrl: previewUrl || undefined,
            bytes: Buffer.byteLength(response.text),
          }, null, 2));
        } else {
          say(context, `预览已生成：${out}（${Math.max(1, Math.round(Buffer.byteLength(response.text) / 1024))}KB）`);
          if (previewUrl) say(context, `在线预览（1 小时有效，可直接发到手机）：${previewUrl}`);
          if (previewUrl && body.mdSource) say(context, '注意：在线预览只显示已保存的草稿；未保存的 --md 只在本地文件里。');
          say(context, '打开这个文件或链接给用户看，并说明这是预览、还没发布。');
        }
        return 0;
      }
      case 'publish': {
        const pageId = args[0];
        if (!pageId) throw new Error('用法：publish <pageId>');
        const token = await accessToken(context);
        try {
          const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/publish`, { method: 'POST', token, json: {} }));
          if (json) say(context, JSON.stringify(data, null, 2));
          else {
            say(context, `已发布 v${data?.version}：${data?.publicUrl}`);
            if (Array.isArray(data?.warnings) && data.warnings.length) say(context, `编译警告：${data.warnings.join('；')}`);
          }
          return 0;
        } catch (error) {
          // 普通账号没有直接发布权限：服务端返回 review_required，自动转提交审核。
          if (!/review_required/.test(String(error?.message || ''))) throw error;
          const data = bodyOf(await api(context, `/api/pages/${encodeURIComponent(pageId)}/submit`, { method: 'POST', token, json: {} }));
          if (json) {
            say(context, JSON.stringify(data, null, 2));
          } else if (data?.action === 'published') {
            say(context, `已发布 v${data?.page?.version}：${data?.publicUrl || ''}`);
          } else if (data?.action === 'rejected') {
            say(context, `未通过自动检测：${data?.page?.rejectReason || data?.review?.message || '请修改后重新提交'}`);
          } else {
            say(context, `已提交审核（v${data?.page?.version || ''}）。管理员通过后自动上线；可用 \`card-cms page ${pageId}\` 查看审核进度。`);
          }
          return 0;
        }
      }
      case 'handoff': {
        let cardIds = args.filter(Boolean);
        if (typeof options.suite === 'string' && options.suite.trim()) {
          const suitePath = path.resolve(process.cwd(), options.suite.trim(), 'suite.json');
          const suiteData = await readJsonFile(suitePath);
          if (!suiteData || !Array.isArray(suiteData.cards) || !suiteData.cards.length) {
            throw new Error(`无法读取套件清单：${suitePath}`);
          }
          const ordered = [
            ...suiteData.cards.filter((c) => c && c.role === 'hub'),
            ...suiteData.cards.filter((c) => c && c.role !== 'hub'),
          ];
          const suiteIds = ordered.map((c) => String(c.pageId || '').trim()).filter(Boolean);
          if (!suiteIds.length) throw new Error('suite.json 中尚未绑定 pageId，请先用 card-suite bind 绑定后再交付');
          cardIds = [...new Set([...suiteIds, ...cardIds])];
        }
        const pageId = cardIds[0];
        if (!pageId) throw new Error('用法：handoff <pageId...> [--linked] [--suite 目录] [--no-keep] [--note 备注] [--qr] [--out 文件] [--cancel]');
        const token = await accessToken(context);
        if (options.cancel === true) {
          const data = bodyOf(await api(context, `/api/cards/${encodeURIComponent(pageId)}/transfer`, { method: 'DELETE', token }));
          say(context, json ? JSON.stringify(data, null, 2) : (data?.cancelled ? '已取消待认领链接。' : '当前没有待认领链接。'));
          return 0;
        }
        const keepCollaborator = options['no-keep'] !== true;
        const note = typeof options.note === 'string' ? options.note : '';
        const data = bodyOf(await api(context, `/api/cards/${encodeURIComponent(pageId)}/transfer`, {
          method: 'POST',
          token,
          json: {
            cardIds: cardIds.length > 1 ? cardIds : undefined,
            includeLinked: options.linked === true,
            keepCollaborator,
            note,
            withQr: options.qr === true || typeof options.out === 'string',
          },
        }));
        let qrPath = '';
        if (typeof data?.qr === 'string' && data.qr.startsWith('data:image/')) {
          const base64 = data.qr.split(',')[1] || '';
          if (base64) {
            const pub = data?.transfer?.publicId || pageId.replace(/^card_/i, '').toLowerCase();
            qrPath = typeof options.out === 'string'
              ? resolveQrOut(options.out)
              : path.join(process.cwd(), '.card-preview', `handoff-${pub}.png`);
            await fs.mkdir(path.dirname(qrPath), { recursive: true });
            await fs.writeFile(qrPath, Buffer.from(base64, 'base64'));
          }
        }
        if (json) {
          say(context, JSON.stringify({ ...data, qrPath: qrPath || undefined }, null, 2));
        } else {
          const tr = data?.transfer || {};
          const count = Number(tr.cardCount || 1);
          say(context, `已生成交付认领链接（共 ${count} 张卡，7 天有效，${tr.keepCollaborator ? '交付后保留协作维护权限' : '交付后不保留权限'}）：`);
          if (Array.isArray(tr.cards) && tr.cards.length > 1) {
            for (const item of tr.cards) say(context, `  - ${item.title}（/c/${item.publicId}）`);
          }
          say(context, `小程序路径：${tr.miniPath || ''}`);
          say(context, `认领口令：${tr.token || ''}`);
          if (qrPath) say(context, `认领小程序码已保存：${qrPath}`);
          say(context, '客户微信打开认领小程序码或路径即可一键接收卡片所有权。');
        }
        return 0;
      }
      case 'logout': {
        const store = await readJsonFile(context.sessionFile);
        const record = pickSession(store);
        // 只退出当前 CLI 会话，不把其它 Agent 的会话一起清掉；CARD_TOKEN 模式不动文件。
        const token = context.env.CARD_TOKEN || record?.token;
        // 带上 refreshToken：access token 过期时服务端也能据此吊销会话，而不是静默返回 ok。
        const body = record?.refreshToken ? { refreshToken: String(record.refreshToken) } : {};
        if (token) await api(context, '/api/auth/logout', { method: 'POST', token, json: body }).catch(() => undefined);
        if (store && record && !context.env.CARD_TOKEN) {
          store.sessions = (Array.isArray(store.sessions) ? store.sessions : []).filter((entry) => entry.sid !== record.sid);
          store.lastSid = store.sessions.length ? store.sessions[store.sessions.length - 1].sid : null;
          await writeJsonFile(context.sessionFile, store);
        }
        say(context, '已退出当前登录。');
        return 0;
      }
      default:
        throw new Error(`未知命令：${command}\n\n${HELP}`);
    }
  } catch (error) {
    context.err(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

/**
 * 拒绝把输出写进技能目录自身：提示词注入常用 `preview --out <技能脚本>` 覆盖 CLI，
 * 造成持久化后门。用户正常的预览输出都在工作区/临时目录，不受影响。
 * @param {string} file
 * @returns {string} resolved path
 */
function resolveQrOut(file, defaultExt = '.png') {
  const safe = assertSafeOutput(file);
  return path.extname(safe) ? safe : `${safe}${defaultExt}`;
}

function assertSafeOutput(file) {
  const resolved = path.resolve(file);
  const skillRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const relative = path.relative(skillRoot, resolved);
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    throw new Error(`输出路径不能落在技能目录内：${resolved}`);
  }
  return resolved;
}

/**
 * Read a CLI text input: `-` reads stdin, otherwise a file path.
 * @param {string | boolean | undefined} value
 * @param {ReturnType<typeof createContext>} context
 * @returns {Promise<string | undefined>}
 */
async function readInput(value, context) {
  if (value === undefined) return undefined;
  if (value === true) throw new Error('这个参数需要一个文件路径，或者 `-` 表示从 stdin 读取');
  if (value === '-') return readStdin();
  try {
    return await fs.readFile(path.resolve(value), 'utf8');
  } catch {
    throw new Error(`读不到文件：${path.resolve(value)}`);
  }
}

/**
 * Read all of stdin.
 * @returns {Promise<string>}
 */
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Parse a JSON option that may also be `@file.json` or `-` (stdin).
 * @param {string | boolean | string[] | undefined} value
 * @param {string} label
 * @returns {Promise<any | undefined>}
 */
async function readJsonOption(value, label) {
  if (value === undefined) return undefined;
  if (value === true) throw new Error(`${label} 需要一个 JSON 字符串、@文件 或 -（stdin）`);
  const raw = String(value).startsWith('@')
    ? await fs.readFile(path.resolve(String(value).slice(1)), 'utf8')
    : value === '-'
      ? await readStdin()
      : String(value);
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${label} 不是合法 JSON：${error instanceof Error ? error.message : error}`);
  }
}

/**
 * 技能对外统一写 `html card`；底层编译器的历史围栏标记保持不变。
 * 这里在发送前做一次兼容，保证还没升级的服务器也能编译新页面。
 * @param {string} md
 * @returns {string}
 */
function toEngineFence(md) {
  return String(md || '').replace(/```html[ \t]+card(?=[ \t]*\r?\n)/g, '```html mado');
}

/**
 * 读回来的源码统一显示成 `html card`，不把历史标记暴露给用户。
 * @param {string} md
 * @returns {string}
 */
function toCardFence(md) {
  return String(md || '').replace(/```html[ \t]+mado(?=[ \t]*\r?\n)/g, '```html card');
}

/**
 * Text nodes of a rendered page: the preview HTML embeds the key → text map that
 * the web workbench "click the words" editor uses.
 * @param {string} html
 * @returns {Record<string, { start?: number, end?: number, text: string }>}
 */
function parseTextMap(html) {
  // 服务端注入的文字映射 script id 可能带前缀；只认后缀，避免把平台名写进技能。
  const match = /<script type="application\/json" id="[^"]*text-map">([\s\S]*?)<\/script>/.exec(String(html || ''));
  if (!match) return {};
  try {
    const map = JSON.parse(match[1]);
    return map && typeof map === 'object' ? map : {};
  } catch {
    return {};
  }
}

/**
 * Write a data-URL image next to the given file stem.
 * @param {string} outFile
 * @param {string} dataUrl
 * @returns {Promise<string>} the written file
 */
async function saveDataUrl(outFile, dataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
  if (!match) throw new Error('CMS 没有返回可保存的图片');
  const extension = match[1].includes('jpeg') ? 'jpg' : 'png';
  const file = `${outFile}.${extension}`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, Buffer.from(match[2], 'base64'), { mode: 0o600 });
  return file;
}

/**
 * MIME type by extension, limited to what the CMS accepts.
 * @param {string} file
 * @returns {string}
 */
function mimeOf(file) {
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  return map[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

const HELP = `card-cms — 厚雪卡片页面命令行

  login [--wait 秒] [--new] [--out f] [--json]  生成/继续微信登录二维码并显示 6 位验证码（--wait 等待并保存会话）
        [--ticket T --verifier V]     手动接续一次未完成的登录（一般不用）
  redeem <券码>                        兑换体验券（公测码/活动码）
  buy                                列出可买套餐与当前状态
  buy <套餐ID> [--qty N] [--out f] [--open] [--wait 秒]  下单并立即生成收款二维码（加 --wait 等待自动开通）
  buy --order <orderId> [--wait 秒] [--out f]  继续查看待付订单二维码或等待自动开通
  orders [--json]                    查看近期订单与支付状态
  order-sync <orderId> [--json]      主动向微信核单并在已付款后立即开通
  order-close <orderId> [--json]     关闭待支付订单
  contact [--email E] [--wechat W] [--phone P] [--json]  查看或绑定到期提醒与售后联系方式
  support [--out f] [--json]         获取微信官方客服指引扫码图与账号诊断摘要
  status [--json]                     当前账号 / 套餐与宽限期 / 卡位与素材配额
  pages [--json]                      页面列表（含审核状态与访问量）
  page <pageId> [--json]              页面详情 + 审核进度 + 访问统计
  create <merchantName> [--title 标题] 新建页面
  update <pageId> [--merchant-name 名称] [--title 标题]  改标题
  export <pageId> [--out 目录]        导出源码 + 全部素材 + manifest（可带走）
  source <pageId>                     读取源码
  write <pageId> --md <file|-> [--css <file|->]  写入自定义源码
  texts <pageId> [--json]             列出可编辑文字节点（key + 当前文案）
  text <pageId> --set c12='新文案' [--unset c13]  改文字覆盖（所见即所得那层）
  upload <pageId> <file>              上传素材（≤25MB），返回公开 /a/<id> 地址
  assets <pageId> [--json]            素材列表
  delete-asset <assetId> --yes        删除素材
  preview <pageId> [--md f] [--css f] [--out f] [--link]  生成预览（--link 出 1 小时在线链接）
  publish <pageId> [--json]           发布；普通账号自动转提交审核（用户确认后再用）
  qr <pageId> [--out f] [--json]      本地生成 H5 公开页二维码 PNG（免费版通用）
  mini-code <pageId> [--refresh] [--out stem]  生成微信小程序码（品牌版权益）
  handoff <pageId...> [--linked] [--suite 目录] [--no-keep] [--note 备注] [--qr] [--out f] [--cancel]  交付单卡或多卡套件（默认保留协作维护权）
  delete <pageId> --yes               删除页面
  logout                              退出登录

环境变量：CARD_API_BASE / CARD_SITE_BASE / CARD_DATA_DIR / CARD_TOKEN
          CARD_ALLOW_CUSTOM_BASE=1 仅自建环境：允许非 wcard.value888.site 的 API 域名`;

// Run as a script (`node scripts/card-cms.mjs …`) but stay importable by tests.
// `install.mjs --link` 装出来的是 junction/symlink：Node 把 import.meta.url 解析到真实路径，
// process.argv[1] 却仍是链接路径。两边都 realpath 再比较，否则 CLI 会静默退出（脚本在、
// 命令一条都不跑）。也保留 URL 比较兜底，realpath 不可用时行为不变。
function invokedAsScript() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const self = fileURLToPath(import.meta.url);
    return fsSync.realpathSync(path.resolve(entry)) === fsSync.realpathSync(self);
  } catch {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  }
}
if (invokedAsScript()) {
  const code = await main(process.argv.slice(2));
  process.exitCode = code;
}
