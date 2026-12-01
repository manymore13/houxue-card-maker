# 多卡片联动套件（Hub + Spoke）制作指南

> 一张好卡片不是把所有内容硬塞进 8 屏长图，而是像一本装帧精良的迷你官网：首页精炼定调、点开即入详情、底部从容回流。

---

## 1. 自动判断：什么时候做单卡，什么时候自动拆成多卡？

收到需求时，Agent 必须**主动评估信息结构**，不要无脑全塞单页，也不要为简单需求过度拆分。

### 决策矩阵

| 判断维度 | 保持单卡（Single Card） | 自动拆为多卡套件（Multi-Card Suite） |
|---|---|---|
| **内容体量** | 总信息量 ≤ 3 屏，线性读完即可决策 | 硬塞一页将超过 4 屏，出现明显滚动疲劳 |
| **子实体数量** | 只有单一主体（一家小店、一张挪车牌、一份通知、单场小型活动） | 存在 **≥ 2 个需要独立深度浏览的子实体**（如：多位老师简历、专门作品集、多款核心课程/产品大纲、多校区/分店、活动嘉宾 + 详细交通攻略） |
| **用户阅读路径** | 从上到下顺序看完 → 拨号 / 导航 | **总览 → 按兴趣下钻**（点感兴趣的老师看履历，点作品集看大图，不强迫所有人滑过全部内容） |
| **用户明确信号** | “做一张简洁通知 / 挪车卡 / 菜单” | 提到「点某老师跳详情」「作品集单独一页」「多个分店/课程」「做一套卡片」 |

### 典型多卡行业结构参考（默认控制在 3~5 张，最多不超过 6 张）

- **画画 / 音乐 / 艺考 / 教培机构**：`home`（画塾首页：理念 + 课程体系概览 + 师资墙入口 + 作品集入口 + 试听预约）→ `teacher-a` / `teacher-b`（主理导师个人档案与代表作）+ `portfolio`（学员/导师精选作品集）
- **多门店 / 连锁品牌**：`home`（品牌总览 + 门店导航）→ `store-a` / `store-b`（各分店独立地址、经纬度、电话、营业时间与门店实拍）
- **高客单产品 / 摄影 / 工作室**：`home`（品牌主页 + 套系速览）→ `lookbook`（样片作品集）+ `pricing`（价目与档期说明）
- **大型活动 / 峰会 / 市集**：`home`（主视觉票根 + 议程概览）→ `speakers`（嘉宾全阵容）+ `guide`（场地交通、停车与周边指南）

### 卡位自检与优雅降级（必做）

决定拆分多卡后，**动手建线上卡前**必须先评估账号卡位：
1. 若已登录，先跑 `card-cms status` 查看剩余卡位；
2. 明确告诉用户本次规划了 **几张卡（1 张首页 + N 张详情卡）** 及各自角色；
3. 若当前账号卡位不足（例如免费版仅剩 1 张卡位），**不要默默只做一半**，给用户清晰二选一：
   - **方案 A**：先在本地生成完整多卡套件并跑 `card-suite preview` 体验互跳效果，满意后再升级套餐上线全套；
   - **方案 B**：降级为单卡 + 顶部 `scroll-to` 吸顶分段导航。

---

## 2. 架构与美学规范（同品牌、不同密度、层级 ≤ 2 层）

### 铁律一：星型两层结构（Hub ↔ Spoke），严禁迷宫套娃
- 微信小程序 `wx.navigateTo` 页面栈上限为 **10 层**（满栈会降级 `redirectTo`）。
- 多卡套件严格保持 **2 层结构**：**首页（Hub）↔ 子卡（Detail）**。
- 首页负责分发到各子卡；子卡页尾提供「返回首页」入口，**避免子卡之间互相循环跳转**。

### 铁律二：同品牌视觉家族，差异化信息密度
- **视觉统一**：整套卡必须共享同一份设计体系——相同的 `tokens.paper`、`tokens.ink`、`tokens.brand`、`tokens.accent` 与字体栈（`--serif` / `--sans`）。首页是宣纸画框风，子卡也必须是同色宣纸与同一套朱砂/靛青点缀，**绝不能每张子卡换一套配色变成拼盘**。
- **密度分层**：
  - **首页（Hub）**：控制在 **2~3.5 屏**。首屏定调 + 模块精炼摘要（每位老师只给姓名、头衔、1 句标签和「看履历 ›」入口，绝不把长简历塞进首页）+ 底部核心转化 CTA。
  - **子卡（Detail）**：聚焦单一主题，**不做 520px 巨型压字首屏**，改用紧凑档案头（画框标本头 / 名片眉标 / 展陈题签），把空间留给人物故事、教学主张或作品大图。
- **子卡页尾双动作收尾**：
  - 主动作：承接转化（如 `action="call"` 预约林老师试听 / `action="copy"` 咨询课程）；
  - 辅助动作：`action="card" data-id="@home"` 返回主页（小程序左上角虽有返回键，但 H5 浏览器和直接扫子卡小程序码进入的用户必须有明确回首页路径）。

### 整行 / 卡片热区跳转子卡（422-safe 积木）

想让老师介绍行或作品集入口卡「整行可点」，复用透明绝对定位 `<button>` 热区（与 `capabilities.md` 地址行同款，保证 ≥44px 触控区）：

```html card
<view class="link-row">
  <view class="link-row-body">
    <text class="link-row-title">林深 · 油画与素描主理</text>
    <text class="link-row-sub">央美壁画系 · 11 年基础造型教学</text>
  </view>
  <text class="link-row-arrow">看履历 ›</text>
  <button class="link-row-hit" action="card" data-id="@teacher-lin" />
</view>
```

```css
.link-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 64px;
  padding: 14px 0;
  border-bottom: 1px solid rgba(28, 25, 23, 0.12);
}
.link-row-body {
  flex: 1;
  min-width: 0;
  padding-right: 12px;
}
.link-row-title {
  display: block;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--token-ink);
}
.link-row-sub {
  display: block;
  margin-top: 4px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--muted);
}
.link-row-arrow {
  display: block;
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--token-brand);
}
.link-row-hit {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  border: none;
  background: transparent;
}
```

> **注意**：
> 1. **透明热区按钮绝不能写 `text` 属性**：微信小程序原生 `<button>` 按压态（`button-hover`）会把 `opacity: 0` 提到 `0.7`，写了 `text` 会瞬间浮出黑字盖在内容上；只写 `action` + `data-*` 即可。
> 2. 整行热区容器内不要再放第二个独立按钮（电话/复制），避免点击重叠误触；如果卡片内有多个动作，改为把跳转做成独立的显式按钮（高度 ≥44px、`width: 100%`、`line-height: 1.2`）。

---

## 3. 目录结构与 `suite.json` 协议

多卡项目统一放在同一个项目目录下，用 `suite.json` 登记全套卡片：

```text
<project-dir>/
├── suite.json              # 套件清单（必建）
├── home/                   # 首页（hub）
│   ├── design.md
│   ├── page.md
│   └── page.css
├── teacher-lin/            # 子卡 1：林深老师详情
│   ├── design.md
│   ├── page.md
│   └── page.css
└── portfolio/              # 子卡 2：学员作品集
    ├── design.md
    ├── page.md
    └── page.css
```

`suite.json` 最小模板：

```json
{
  "version": 1,
  "name": "群青画塾",
  "entry": "home",
  "cards": [
    { "slug": "home", "role": "hub", "title": "群青画塾 · 主页", "pageId": "", "publicId": "" },
    { "slug": "teacher-lin", "role": "detail", "title": "林深 · 主理导师", "pageId": "", "publicId": "" },
    { "slug": "portfolio", "role": "detail", "title": "学员精选作品集", "pageId": "", "publicId": "" }
  ]
}
```

---

## 4. 标准执行流：草稿互跳 → 本地验收 → 绑定 ID → 顺序上线

### 阶段一：本地起稿与可互跳预览（无需登录、先用 `@slug`）
1. 写 `suite.json`，在各子目录写齐 `design.md`、`page.md`、`page.css`；
2. 卡片间跳转全部先写语义化草稿引用：`action="card" data-id="@teacher-lin"`、`action="card" data-id="@home"`；
3. 跑全套件草稿体检（校验方言、设计契约、断链、自跳、孤岛卡、返回首页入口、色系一致）：
   ```bash
   node <技能目录>/scripts/card-suite.mjs check <project-dir> --design-strict --allow-refs
   ```
4. 生成**本地可互跳离线预览** + 逐张跑 `render-qa.mjs` 截 375px 图自审：
   ```bash
   node <技能目录>/scripts/card-suite.mjs preview <project-dir>
   ```
   打开生成的 `<project-dir>/.suite-preview/home.html`，所有 `@slug` 按钮都可以直接点进对应子卡再点回首页。
5. 把「卡片清单 + 跳转关系图 + 关键页面截图」发给用户确认。

### 阶段二：云端建卡与 `publicId` 自动解析（用户确认后）
1. **为套件里每一张卡执行 `card-cms create` 拿到 `pageId`**，并用 `bind` 写入 `suite.json`（自动推导 26 位小写 `publicId`）：
   ```bash
   node <技能目录>/scripts/card-cms.mjs create "群青画塾" --title "群青画塾 · 主页"
   node <技能目录>/scripts/card-suite.mjs bind <project-dir> home <homePageId>

   node <技能目录>/scripts/card-cms.mjs create "林深 · 主理导师" --title "林深 · 群青画塾"
   node <技能目录>/scripts/card-suite.mjs bind <project-dir> teacher-lin <linPageId>
   ```
2. **一键替换所有 `@slug` 为真实 `publicId`**：
   ```bash
   node <技能目录>/scripts/card-suite.mjs resolve <project-dir>
   ```
3. **上线前终检（不带 `--allow-refs`）**，确保零红灯、零未解析 `@slug`：
   ```bash
   node <技能目录>/scripts/card-suite.mjs check <project-dir> --design-strict
   ```
4. 如有本地图片，按对应 `pageId` 逐张 `card-cms upload` 并替换图片 URL；然后逐张 `card-cms write`。

### 阶段三：上线发布顺序铁律（防 404）
> 遵循铁律 1：仅在用户明确授权「发布 / 上线」后执行。

1. **先发全部子卡**：逐张 `card-cms publish <detailPageId>`；
2. **最后发首页**：`card-cms publish <homePageId>`（此时首页里指向所有子卡的按钮都已可正常打开，绝不会 404）；
3. **下载首页小程序码**（主入口只需印首页的小程序码；如用户需要单独张贴某位老师/作品集海报，再额外下对应子卡小程序码）：
   ```bash
   node <技能目录>/scripts/card-cms.mjs mini-code <homePageId> --out <project-dir>/home/mini-code
   ```
4. **交付清单**：一次给齐「首页公开链接 + 首页小程序码 + 各子卡公开链接一览表 + 2 行内群转发语」。
