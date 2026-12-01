# 厚雪卡片制作 · Houxue Card Maker

> 把门店、活动、通知、品牌做成微信里**扫码即开、点得动的高定页面**（支持单卡与多卡片联动跳转套件），全程在 AI Agent 中一站式完成，无需打开 Web 后台。
>
> Turn a store, event, notice, or brand showcase into editorial-grade mobile pages (single card or linked multi-card suite) that open directly from a QR code in WeChat.

**当前版本**：`v2.6.3` ｜ **运行要求**：Node.js >= 18（零第三方依赖）｜ **官网**：[wcard.value888.site](https://wcard.value888.site)

<p align="center">
  <img src="templates/demo.preview.png" alt="厚雪卡片成品预览" width="320" />
</p>

## 核心能力

- **高定画报设计系统**：内置 7 大差异化版式原型 × 16 套通过 WCAG 对比度校验的行业预设（`scripts/design-preset.mjs`）与 8 套完整种子骨架（`templates/`），告别千篇一律的 AI 塑料卡片味。
- **单卡 & 多卡联动套件**：自动判断单页或「首页 + 师资 / 作品集 / 分店 / 课程详情卡」多卡互跳套件（`scripts/card-suite.mjs`）。
- **零依赖全链路 CLI**：微信扫码登录、素材上传、草稿预览、一键发布（输出 H5 链接 / 二维码 / 小程序码）、微信扫码升级续约与客户转交（`scripts/card-cms.mjs`）。
- **严格质检与 375px 自动截图自审**：内置方言与反 AI 味校验（`scripts/card-lint.mjs`）、离线单文件预览（`scripts/local-preview.mjs`）与本机无头浏览器截图探针（`scripts/render-qa.mjs`）。
- **通用 Agent 兼容**：严格遵循两级目录与标准三目录结构（`references/`、`scripts/`、`templates/`），支持 Claude Code、Codex、Cursor、WorkBuddy、OpenClaw 等主流 Agent / Harness。

## 快速安装

### 方式一：通过 Skills CLI 安装（推荐）

```bash
npx skills add manymore13/houxue-card-maker
```

### 方式二：克隆到本地安装

```bash
git clone https://github.com/manymore13/houxue-card-maker.git
cd houxue-card-maker
node install.mjs --force
```

安装脚本会将技能复制到 `~/.agents/skills/houxue-card-maker`（支持 `--link` 软链接与 `--target <dir>` 自定义目录）。更多安装细节见 [INSTALL.md](INSTALL.md)。

### 方式三：离线沙箱自检（不联网、不登录）

```bash
node scripts/selfcheck.mjs
```

自检会校验 Node 版本、必需文件完整性、8 套种子与示例卡片的 `--design-strict` 体检及离线 HTML 渲染。

## 试试这样对 Agent 说

- “帮我做一张精品咖啡馆门店卡片，包含招牌菜单、一键导航、拨打电话和连店里 WiFi”
- “做一个少儿美术机构的多卡套件：首页介绍 + 两位主讲老师详情卡 + 学员作品集卡，支持卡片间互跳”
- “帮我做一张周末独立音乐市集活动页，带演出时间轴、电子票根和场馆地图导航”

## 目录结构

```text
.
├── SKILL.md           # 技能主定义（含触发路由与工作流）
├── INSTALL.md         # 详细安装与离线预览说明
├── install.mjs        # 跨平台一键安装脚本
├── references/        # 设计规范、方言手册、反 AI 味规则与行业预设数据
├── scripts/           # 零依赖 Node.js CLI（制卡、体检、多卡套件、预览、截图、自检）
└── templates/         # 示例卡（demo.*）与 8 套差异化高定种子模板
```

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
