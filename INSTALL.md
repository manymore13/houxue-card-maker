# 厚雪卡片制作 · 安装与接入 Agent 平台

这个技能是「一个精简的 `SKILL.md` + 零依赖 Node 脚本（`card-cms` / `card-lint` / `local-preview` / `render-qa`）」，不绑定具体平台。只要 Agent 能读技能目录、能执行 shell，就能用。

## 1. 前置

- Node.js **18+**（需要全局 `fetch` / `FormData` / `Blob` / `AbortSignal.timeout`）；
- 能访问 `https://wcard.value888.site`（或你自己的 `CARD_API_BASE`）；
- 一个厚雪卡片账号（微信扫码登录）；
- Agent 有 **shell / 终端** 工具，并允许写工作目录（预览 HTML、二维码、会话文件）。

不需要 `npm install`，技能本身没有 npm 依赖。

## 2. 安装

```bash
# 默认装到 ~/.agents/skills/houxue-card-maker
node install.mjs

# 装到某个平台的 skills 根目录
node install.mjs --target "<平台的 skills 目录>"

# 开发时用软链，改仓库里的源码立即生效
node install.mjs --link

# 已装过（默认复制方式）后，源码更新了要重装覆盖
node install.mjs --force
```

> **复制安装会过期**：`node install.mjs`（不带 `--link`）是把当时的文件复制一份到技能目录，
> 之后仓库里改了文档/脚本，已安装的那份不会跟着变。改完 skill 记得跑一次 `--force` 重装；
> 开发期建议直接用 `--link`（Windows 是 junction，不需要管理员权限），源码改完即时生效。
> 检查是否过期：比对技能目录与仓库里 `NOTES.md` / `SKILL.md` 的大小或哈希。
>
> **`--link` 与 CLI 入口判断**：软链安装时 Node 会把 `import.meta.url` 解析到真实路径，
> 而 `process.argv[1]` 仍是链接路径。`card-cms.mjs` / `card-lint.mjs` 已用 `realpathSync`
> 比较两边，链接方式下 CLI 正常运行（`test/cli.mjs` 有 junction smoke 测试）。
> 如果发现「脚本在、命令却一条都不跑、退出码 0」，八成是这两个入口判断被改回了直接比较，把它改回 realpath 版本。

平台常见的 skills 根目录（以你当前版本为准，路径不存在就换成平台设置里显示的目录）：

| 平台 / 分发渠道 | 安装方式 |
| --- | --- |
| **官网 / 社群 zip 包** | 解压后进入 `houxue-card-maker/`，运行 `node install.mjs`（默认装到 `~/.agents/skills/houxue-card-maker`） |
| **Claude Code** | `node install.mjs --target ~/.claude/skills` 或项目 `.claude/skills` |
| **Codex / Cursor / OpenClaw / DeepSeek Harness** | `node install.mjs`（默认 `~/.agents/skills/`）或 `--target` 指定平台技能目录 |
| **WorkBuddy / Skill 商店** | 直接上传官方打包的 `houxue-card-maker-skill-v*-public.zip`，或在「技能 / 插件」里导入解压后的 `houxue-card-maker` 文件夹 |
| **GitHub / 公开仓库** | `git clone` 后进入 `skills/houxue-card-maker` 运行 `node install.mjs`，或使用支持 `SKILL.md` 的包工具（如 `npx skills add`）指向技能目录 |

安装后自检：

```bash
node <技能目录>/scripts/selfcheck.mjs      # 不联网、不登录：包完整性 + 示例卡片 + 8 套高颜值种子 + 离线渲染
node <技能目录>/scripts/card-cms.mjs help
node <技能目录>/scripts/card-cms.mjs status
node <技能目录>/scripts/render-qa.mjs templates/demo.page.md  # 可选：调用本机 Edge/Chrome 截出 375px 效果图
```

`selfcheck` 任何一项失败都会点名原因并以 1 退出，适合装完、提审前、评测沙箱里跑；`help` 不需要登录；`status` 没登录会提示先 `login`。

包里的 `templates/demo.*` 是一张完整示例卡：`demo.page.md` + `demo.page.css` 是源码，`demo.preview.png` 是它渲染出来的样子；不想登录时可以先打开截图看外观。

## 3. 第一次使用

```bash
CLI="node <技能目录>/scripts/card-cms.mjs"

$CLI login --out .card-preview/login.png  # 生成二维码到工作区，立即返回不阻塞
# 把二维码图片 + 6 位验证码给用户；用户扫码后：
$CLI login --wait 90                      # 继续同一张码，成功后写入 ~/.houxue-card/sessions.json

$CLI status
$CLI pages
$CLI create "店名"
```

Windows / PowerShell：

```powershell
$SkillDir = Join-Path $env:USERPROFILE '.agents\skills\houxue-card-maker'
$Cli = Join-Path $SkillDir 'scripts\card-cms.mjs'
node $Cli login --out .card-preview/login.png
node $Cli login --wait 90
node $Cli status
```

Agent 应把二维码图片作为附件/图片消息展示给用户；沙箱型 Agent 务必传 `--out .card-preview/xxx.png` 将二维码落盘在工作区内，方便直接展示。**不要把 ticket/verifier 发到群里。**

如需在 Agent 内升级套餐或续费，同样采用两步扫码流（无需打开 Web 后台）：
1. `$CLI buy` 查看套餐与当前宽限期/配额；
2. `$CLI buy <套餐ID> --out .card-preview/pay.png` 立即生成收款码，展示给用户后运行 `$CLI buy --order <orderId> --wait 90` 等待自动开通（超时或回调延迟可运行 `$CLI order-sync <orderId>` 主动向微信核单）；
3. 开通后建议运行 `$CLI contact --email <邮箱> --wechat <微信号>` 绑定到期提醒；遇到任何支付、审核或使用问题，运行 `$CLI support --out .card-preview/support.png` 一键生成微信客服指引扫码图与账号诊断摘要（也可直接访问 `https://wcard.value888.site/support` 或在微信小程序「厚雪微卡片 → 我的 → 联系客服」中发起对话）。

## 4. 受限环境

- 没有网络 / 没有账号（评测沙箱、内网）：先用离线路径出页面，不登录也能跑通「写源码 → `card-lint` → `local-preview`」；发布、在线预览、小程序码仍然要联网 + 扫码。自检用 `node scripts/selfcheck.mjs`；
- 沙箱不能写 home：`CARD_DATA_DIR=.card $CLI login --wait 90`（会在工作区建目录，自带 `.gitignore`）；
- CI / 无扫码：把 access token 放进 `CARD_TOKEN` 环境变量；不要写进命令历史或页面源码；
- 公司代理 / 自建域名：只改自己可信的 `CARD_API_BASE`，CLI 会拒绝非本机 `http://`；
- Windows：`install.mjs --link` 用 junction，不需要管理员权限。

## 5. 平台能力要求

| 能力 | 用途 | 没有时 |
| --- | --- | --- |
| shell | 跑 `card-cms` / `card-lint` / `local-preview` | 这个技能无法工作 |
| 读本地文件 | 读 `page.md` / `page.css` / 上传素材 | 可以让用户把内容贴进对话，再写到临时文件 |
| 写本地文件 | 预览 HTML、二维码、会话 | 用 `CARD_TOKEN` + `preview --link` 仍可发布，但本地预览不可用 |
| 展示图片/文件 | 给用户看二维码和预览 | 用 `preview --link` 发在线链接；二维码让用户从手机看 |
| 网络 | 调 CMS API | 发布 / 在线预览 / 小程序码不可用；先用 `local-preview` 把页面做出来 |

## 6. 故障排查

| 现象 | 处理 |
| --- | --- |
| `还没有登录` | `login` → 扫码 → `login --wait 90` |
| `登录票据校验失败` | 二维码不是这次 CLI 发的/已过期：`login --new` |
| `CARD_API_BASE 必须使用 https://` | 改成正式 https 域名；本机调试才允许 http |
| `不支持的文件类型或大小` | 只传图片/视频/音频/PDF/Office，≤25MB |
| `429` | 等几分钟；不要循环重试 |
| 二维码图片打不开 | 检查 `CARD_DATA_DIR/login/` 下的 PNG；或让用户重新 `login --new` |
| WorkBuddy 里看不到技能 | 确认目录里有 `SKILL.md`，且平台已重启/刷新技能列表 |
| `selfcheck` 报 manifest 哈希不符 | 包被改过或解压损坏：重新拿原始 zip；自己改过文件就重新打包（`npm run skills:pack`） |

更细的接口和踩坑记录在仓库里的 `NOTES.md`，安全模型在 `SECURITY.md`（这两份是内部材料，不随公开包分发；包里以 `SKILL.md` + `references/` 为准）。
