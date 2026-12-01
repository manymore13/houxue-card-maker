# 页面方言：能编译的写法（实测版）

> 这份是给写页面的人（模型）用的**事实卡**，不是引擎文档。里面的每一条都在 `页面引擎 0.1.0-alpha.10` 上实测过：能过的写法、会 422 的写法、以及怎么绕。项目级 `styleExtensions` 放行的 `transition-*` / `backdrop-filter` 是厚雪卡片自己的配置，不是引擎内置白名单。
> 写页面之前先扫一眼；`card-lint` 就是按这份卡逐条检查的。

## 0. 源码形状

一份页面源码 = **YAML frontmatter + 恰好一个标了 `html card` 的代码围栏**；CSS 是另一个字符串。

````md
---
version: 2
title: "山隅面包 · 到店"
label: "山隅面包"
description: "山隅面包的到店落地页"
tokens:
  brand: "#a8452d"
  ink: "#231f1a"
  paper: "#f2ece0"
  accent: "#55624a"
  borderRadius: 12
---

```html card
<view class="page">
  <text class="title">早晨七点，出炉。</text>
</view>
```
````

**只有这 5 个 token 会被平台注入成 CSS 变量**：`brand` → `--token-brand`、`ink` → `--token-ink`、`paper` → `--token-paper`、`accent` → `--token-accent`、`borderRadius`（数字，单位 px）→ `--token-border-radius`。
颜色只接受 `#rgb/#rgba/#rrggbb/#rrggbbaa`；写别的键（比如 `muted`）不会变成变量，要自己写在 CSS 的 `:root` 里。

**这 5 个变量必须同时在 CSS 的 `:root` 里写一份默认值。** 编译期只认 CSS 里的定义，CMS 的 token 是渲染时注入覆盖的；只写 `var(--token-brand)` 而 `:root` 没定义，会直接 `CSS variable 未定义：--token-brand`（422）。正确写法：

```css
:root {
  --token-brand: #a8452d;
  --token-ink: #231f1a;
  --token-paper: #f2ece0;
  --token-accent: #55624a;
  --token-border-radius: 12px;
}
```

`version: 2` 必写。`title` 是浏览器标题/分享标题，`label` 是后台列表里的名字，`description` 用于分享描述。

### 小程序打开方式：`mini-view`

默认 `native`（小程序用原生组件渲染同一份内容）。想让小程序里也用 web-view 打开这张卡片的 H5 时，frontmatter 加一行：

```yaml
mini-view: h5
```

- **什么时候用**：卡片依赖原生渲染做不出来的东西（复杂 CSS、Lottie/特效、只在浏览器里成立的交互），或者要求小程序与 H5 严格是同一份渲染结果。
- **代价**：web-view 页面的标题栏是微信**系统导航栏**。微信规定 `navigationStyle: custom` 对 web-view 无效、web-view 又会铺满整页盖住其它组件，所以做不出原生页那套毛玻璃标题栏；宿主只能把系统导航栏的标题（= 卡片 `title`）、底色（= `tokens.paper`）、字色（深纸白字 / 浅纸黑字）对齐卡片，正文本身跟 H5 完全一致。
- **只认** `native` / `h5`；写错值按 `native` 处理（`card-lint` 会拦）。
- **跟着内容版本走**：保存时由服务端编译进 `render.mini.json` 的 `meta.miniView`，改完要重新 `write` 并发布；不会因为只改 frontmatter 就自动切换。

### 分享素材：`share`

小程序转发朋友圈默认抓首张通栏图作封面；想指定封面或给页脚海报配说明，在 frontmatter 加 `share:` 块：

```yaml
share:
  image: https://wcard.value888.site/a/xxxx   # 必须是 https 绝对地址（用 upload 返回值）
  title: 新米现碾，扫码即开                      # 一行说明，最多 60 字
```

- `share.image` 同时用作朋友圈封面与页脚海报主图；写相对路径或 `http://` 服务端会丢弃并退回自动选图（`card-lint` 会拦截）。
- 同样跟着内容版本走，改完需重新 `write` 并发布才生效。

## 1. 一行一个标签（最常见的 422）

围栏里的组件标签按**行**解析：一行只能有一个开标签，标签前后不能有别的文字。

```html card
<!-- ✅ 对 -->
<view class="hero">
  <text class="hero-line">把秋天倒进杯子里</text>
  <text class="hero-desc">浅烘耶加雪菲，白桃与蜂蜜</text>
</view>

<!-- ❌ 错：同一行两个标签 → MAP_ERROR: unsupported 原始 HTML 或未知标签 -->
<view class="row"><text class="a">一</text><text class="b">二</text></view>

<!-- ❌ 错：闭标签后面还有文字 → 同上 -->
<text class="a">一</text> 尾巴
```

- `<view class="x"></view>`（空元素成对写）可以；`<view class="x" />` 不行（`PARSE_ERROR`，view 有子内容时必须成对）。
- `<image ... />`、`<button ... />` 是自闭合标签，可以一行一个。
- **写在 `<view>` 里的 markdown 行（链接、标题、列表）要顶格或最多缩进 3 个空格，并且前后各空一行。** 缩进 ≥4 会被 markdown 当成「缩进代码块」：链接渲染成代码，后面的标签也可能被吞掉——**编译不报错，预览才发现**。缩进与 DOM 归属无关，放在第 6 层 view 里也照样顶格写。
- **`<!-- … -->` 会在编译前被删掉，页面上看不到。** 围栏里外都算，缩进多少都行，所以注释只用来给自己留话；必要信息不要挂在注释里。注意：删注释是 CMS/预览/小程序共用的编译入口做的，用引擎原生命令（`card build`）直接编译时注释仍会被当成正文，写页面时按上面的缩进规则放就行。
- 围栏里不能有 `<div>`、`<br>`、`<span>` 等原生 HTML（`PARSE_ERROR: 「div」不是 卡片组件`）。

## 2. 标签与属性

落地页只用这 4 个：`view` `text` `image` `button`（`section` 也能用，渲染成带标题的块）。

| 标签 | 可用属性 | 说明 |
|---|---|---|
| `view` | `class` `id` | 容器。`id` 能写，但不能用 `#id` 选择器 |
| `text` | `class` `id` `user-select` | 只能放纯文本；里面不能塞标签、markdown 链接、`<br>`（`**加粗**` 会被吞掉，不会生效） |
| `image` | `class` `id` `src`(必填) `alt` `title` `mode` `lazy-load` `show-menu-by-longpress` `preview` | `mode`：`scaleToFill`/`aspectFit`/`aspectFill`/`widthFix`/`heightFix`；`preview` 见第 6 节 |
| `button` | `class` `id` `text` `action` `target` `type` `size` `plain` `disabled` `loading` `open-type` `form-type`，外加任意 `data-*` | 轻交互：`action` + `data-*`，见第 7 节；`target` 只给 `action="scroll-to"` 用；没有 action 的按钮不会跳转 |

`<button>` 的内容写在 `text` 属性里（`<button text="预约" />`），也可以成对写；**不要指望 `href`**：`<button href="tel:…">` 直接 `URL_ERROR`。轻交互写 `action` + `data-*`（第 7 节）。
未知属性一般会被忽略，但别赌——只写表里列出的属性和 `data-*`。

### FAQ 组件（项目扩展）

常见问题用项目级 `<faq>` + `<faq-item>`，**「常见问题」标题留在组件外**：

```html
<view class="sec-head">
  <text class="sec-title">常见问题</text>
</view>

<faq>
  <faq-item class="faq-first" question="1. 智能锁无法开锁，怎么办？" open open-height="160">
    <text class="faq-answer">请检查电池是否电量不足……</text>
  </faq-item>
  <faq-item question="2. 忘记密码，如何重置？" open-height="160">
    <text class="faq-answer">按住重置按钮 3 秒……</text>
  </faq-item>
</faq>
```

- 组件输出：`.faq` → 每个 `.faq-item` 里依次是 `.faq-chevron`（箭头）→ `.faq-q`（问题行，本身就是 button）→ `.faq-a` > `.faq-a-inner` → `.faq-divider`。样式全部在 `page.css` 里写。
- `question` 必填；`open` 初始展开；`open-height` 是小程序端展开高度上限（设计 px，web 用内容高度覆盖）；`indicator` 是箭头字符；`rotate` 是展开时相对折叠态旋转的角度。
- 答案优先写成 `<text class="faq-answer">`；如果写成多段 Markdown，按第 1 节规则顶格或最多缩进 3 个空格。
- 展开/折叠由宿主写 `max-height / opacity / transform` 终值；web 的动画时长和缓动写在 CSS 的 `transition` 里，小程序端由宿主统一覆盖成柔和曲线（见下）。
- **整条问答都是点击区**：问题行是 `width: 100%` 的 button；答案里还有第二个按钮 `.faq-hit-a`（宽铺满、负 `margin-top` 抵消占位，超出 `.faq-a` 的部分被它的 `overflow: hidden` 裁掉，折叠时一起消失）。所以别自己再叠透明热区，也别把 `.faq-q` 当普通 view 写 `flex` 布局——它是 button，文字靠 `line-height` / `padding` 居中。
- 小程序宿主（`miniprogram/utils/faq.js`）会接管外观与动画：把 `.faq-chevron-icon` 替换成小程序包内图片 `img/faq-chevron.svg`，并在 `.faq-chevron` 末尾追加 `position:relative` 与 `transform:rotate(0deg | rotate)`（因此**不要**对 `.faq-chevron` 写 `position: absolute`，否则会被 `position:relative` 覆盖并掉到问题左侧上方；按 `component-recipes.md` §6 用 `margin-left: auto` 靠右 + `.faq-q` 写负 `margin-top` 叠合）。同时网页端用 `.faq-chevron-icon` 纯 `border` 实心三角 + `.faq-chevron { transform: rotate(0deg) }` 保证收起也有平滑旋转。**热区由组件自己生成，宿主不再重排节点**（旧的「把 `.faq-hit` 提到整条」已停用）。FAQ 答案保持纯文本即可。

### 苹果式毛玻璃

`backdrop-filter` / `-webkit-backdrop-filter` 也已通过项目扩展放行；做一个可复用的 `.glass`：

```css
.glass {
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 20px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.06));
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  backdrop-filter: blur(24px) saturate(180%);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}
```

```html
<faq class="glass">…</faq>
```

- 两个前缀都写：iOS WKWebView / 微信内置浏览器走 `-webkit-`，桌面 Chrome 走无前缀。
- 老安卓 X5 可能不支持 `backdrop-filter`，所以背景用半透明渐变兜底；不支持时仍然是正常的深色半透明卡片。
- `drop-shadow()` 暂不放行；毛玻璃只要 `blur/saturate` 等滤镜函数。

## 3. CSS 只能写这些属性

平台用 PostCSS 做白名单校验：**任何一条不支持的声明或值，整页 422**（`CSS_ERROR`），不是忽略。

**支持**（按用途分组）：

- 布局：`display`(flex/block/inline/inline-block/none/grid/inline-grid)、`position`(static/relative/absolute/fixed/sticky)、`top/right/bottom/left/inset`、`z-index`、`width/height/min-*/max-*`、`flex-direction/flex-wrap/flex/flex-grow/flex-shrink/flex-basis`、`align-items/align-self/align-content`、`justify-content/justify-items/justify-self`、`gap/row-gap/column-gap`、`order`、`grid-template-columns/rows`、`grid-auto-*`、`grid-column/grid-row`、`box-sizing`、`overflow`
- 盒模型：`margin*`（可 `auto`）、`padding*`、`border*`（含单边）、`border-radius`（含四角）、`box-shadow`
- 颜色与背景：`color`、`background`/`background-color`、`background-image`（只能是渐变，不能 `url()`）、`opacity`
- 文字：`font-family`、`font-size`、`font-weight`、`line-height`、`letter-spacing`、`text-align`、`text-decoration`、`white-space`、`object-fit`
- 变换：`transform`、`transform-origin`
- 动效与合成（项目扩展）：`transition`、`transition-property`、`transition-duration`、`transition-timing-function`、`transition-delay`、`backdrop-filter`、`-webkit-backdrop-filter`。只放行这 7 个属性，写法示例：`transition: max-height 0.28s ease, opacity 0.28s ease`、`backdrop-filter: blur(24px) saturate(180%)`

**不支持（会 422，别写）**：

| 写法 | 换什么 |
|---|---|
| `vh` / `vw` / `em`（`letter-spacing` 除外）/ `rem` / `calc()` / `clamp()` | 只用 `px` 和 `%`；字号写死 px |
| `@media`、`@font-face`、`@supports`、任何 `@` 规则 | 只做 375 一档；字体只能用系统字体 |
| `:hover` `:active` `:first-child` `::before` `::after` | 没有伪类/伪元素；装饰用真实的 `<view>` 画 |
| `.a > .b`、`text { }`、`#id { }` | 只能 class：`.a .b`、`.text`、`.a.b` |
| `var(--x, #fff)`（带 fallback） | 只能 `var(--x)`；fallback 自己保证变量有定义 |
| `filter`、`animation` | 没有这些动效；`transition` / `backdrop-filter` 已通过项目扩展放行，见上方 |
| `text-transform`、`writing-mode`、`aspect-ratio`、`text-wrap`、`line-break`、`font-synthesis`、`overflow-wrap`、`font` 简写、`background-clip` | 大写直接手打；竖排做不了；标题换行分行写 |
| `url()` 背景图 | 用 `<image>` 标签 |
| `display: inline-flex` | `inline-block` 或 `flex` |

**全屏 `position: fixed` 层会盖住壳层**：卡片里用 `position: fixed` + `width/height: 100%` 铺底图时，它会压在壳层的页脚（分享 / 菜单）和返回键上面——正文能靠自己的 `z-index` 躲开，页脚在正文外面躲不开。壳层已经用 `.cms-page` 的层叠上下文兜底（页脚 `z-index: 1`），但写卡时别依赖它：底图用 `position: absolute`（铺满卡片）或补 `z-index: -1`。`card-lint` 会对全屏 fixed 层报黄灯。

**合法的值写法**：长度 `0 | 12px | 50%`；颜色 `#hex`、`rgb()/rgba()`、少量色名；渐变 `linear-gradient(...)` 任意方向；阴影 `0 2px 0 #000`（最多 4 组、每组 2-4 个长度 + 最多 1 个颜色）；`transform` 只认 `translate*/scale*/rotate*/skew*/matrix`；`grid-template-columns: 1fr 1fr` / `repeat(2, 1fr)`；`letter-spacing` 可以用 `em`（这是唯一例外）。

变量只允许定义在 `:root`，只能 `var(--name)`：

```css
:root {
  --line: rgba(35, 31, 26, 0.14);
  --muted: #6f685e;
  --font-display: "Songti SC", "Noto Serif SC", "SimSun", serif;
}
```

## 4. 版式配方（照抄可编译）

**页面容器**（画布就是屏幕：运行时 100% 宽，宿主宽屏上限 880px。**不要写固定 `max-width`**；H5 渲染器现在也把 `.page` 设为 100% 宽）：

> H5 渲染器会在作者根外面再包一层合成的 `.page`（也带 `page` class）。平台已把外层 `padding` 归零，作者不要把根节点再嵌一层 `.page`，否则会多出一圈内边距、两侧露边。

```css
.page {
  box-sizing: border-box;
  max-width: 100%;
  padding: 0 20px 44px;
  background: var(--token-paper);
  color: var(--token-ink);
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 15px;
  line-height: 1.7;
}
.text { display: block; }
```

**通栏出血**（首屏图铺满左右）：父容器有 20px 内边距时，用负 margin 抵消：

```css
.page { padding: 0 0 48px; }            /* 页面根不留横向 padding */
.pad { padding: 0 20px; }               /* 正文单独收 20px 版心 */
.hero { width: 100%; height: 360px; overflow: hidden; position: relative; }
.hero-img { display: block; width: 100%; height: 360px; object-fit: cover; }
```

**满宽是硬规则**：首屏图、底色、通栏区块必须左右贴边。页面两侧出现黑边、白边或纸色边，一律视为设计事故：检查 `.page` 有没有写 `max-width`、有没有用左右 margin 把整页缩窄。**通栏不要用负 margin 抵消父级 padding**：H5 认这条，小程序渲染端不认——通栏块会停在版心内，两侧各露出 20px 黑边（等于 40rpx）。正确结构是：页面根 `padding: 0`，正文块包一层 `.pad { padding: 0 20px }`，通栏块（首屏 / 导航 / 通栏图 / 通栏行动区）直接做 `.page` 的 100% 宽子节点。检查 `.page` 有横向 padding、又有负横向 margin 的写法，`card-lint` 会直接报红灯。宽屏（768/1024）也要检查：内容可以在 880px 内居中，但底色和首屏图必须连成一片，不能中间一条、两边露底。

**文字压图**：先铺遮罩阶梯，再直接压字。这是默认写法——不做「一块半透明卡片盖在照片上」，那种形态等于评审清单里的「SaaS 卡片套件」。没有伪元素，遮罩用真实的 `<view>`：

```html card
<view class="hero">
  <image class="hero-img" src="https://…" alt="门店" mode="aspectFill" />
  <view class="hero-shade"></view>
  <view class="hero-copy">
    <text class="hero-title">早晨七点，出炉</text>
  </view>
</view>
```

```css
.hero { position: relative; width: 100%; height: 660px; overflow: hidden; }
.hero-img { display: block; width: 100%; height: 660px; object-fit: cover; }
.hero-shade { position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: linear-gradient(to bottom, rgba(11, 9, 16, 0.68) 0%, rgba(11, 9, 16, 0.10) 22%, rgba(11, 9, 16, 0.04) 38%, rgba(11, 9, 16, 0.80) 62%, rgba(11, 9, 16, 0.97) 84%, #0b0910 100%); }
.hero-copy { position: absolute; right: 20px; bottom: 44px; left: 20px; }
```

规律：**文字只放在遮罩 alpha ≥ 0.75 的区间**（顶部 0–22% 和底部 62% 以下）；中间 22–62% 留白露图，别放字。没有 `text-shadow`、没有 `filter`，压图的对比度只能靠这条阶梯。

图上要压的长文本（超过两行）或必须落在图片亮部时，才退回**独立底板**：`background: rgba(20, 18, 16, 0.86); padding: 14px 16px`——它是兜底，不是默认。

**两栏卡片**：`display:flex; gap:10px`；每张 `flex:1; min-width:0`（不加 `min-width:0` 长地址会撑破）。

**细线分隔**：`border-top: 1px solid var(--line)`；不要只给卡片左边描边（AI 味签名）。

**价格/编号右对齐**：`flex-direction:row; justify-content:space-between`，价格加 `white-space:nowrap`；等宽数字只能用等宽字体族，没有 `tabular-nums`。

**硬投影（新粗野）**：`box-shadow: 4px 4px 0 var(--token-ink)`；**按下状态做不了**（没有 `:active`），别承诺。

**旋转/错位**：`transform: rotate(-2deg)` 可用，注意别让元素超出容器被裁。

**网格**：`display:grid; grid-template-columns:repeat(3,1fr); gap:8px` 可用；`aspect-ratio` 不可用，方形格子用固定 `height`。

## 4.6 满宽、图片占位与安全区（小程序）

> 这一节是「露边 / 压状态栏 / 图没占好高度」三类事故的总规则。写源码前过一遍，`card-lint` 会拦其中大部分，但拦不住构图。

- **满宽**：画布是整块屏幕，按 375px 竖屏设计、运行时 100% 宽。首屏图、底色、通栏区块必须左右贴边。**通栏不要用 `margin: 0 -20px` 去抵消父级 padding**：H5 认，小程序渲染端不认，通栏会缩回版心、两侧各露出 20px 黑边（真机实测过，`card-lint` 现在直接红灯）。正确写法——页面根不留横向 padding，正文包一层 `.pad { padding: 0 20px }`，通栏块（首屏 / 导航 / 通栏图 / 通栏行动区）直接做页面根的 100% 宽子节点：

```css
.page { padding: 0 0 48px; }
.pad { padding: 0 20px; }
.hero { width: 100%; height: 360px; }
```

**不要给 `.page` 写固定 `max-width`**（`max-width:100%` 可以），也不要用左右 margin 把整页缩窄——页面两侧出现黑边/白边/纸色边就是设计事故。宽屏（768/1024）检查：底色和首屏图仍要连成一片，内容可以在 880px 内居中，但背景不能断成中间一条。
- **图片必须在首帧就占好高度，不能让解码决定布局**（首屏、通栏图、卡图都算）。比例已知时优先用固定比例框：外层 `height:0 + padding-top:<原图高/宽×100>%`，图片绝对定位 `width/height:100%` + `mode="aspectFill"`（比例一致不裁图）；拿不到比例时退回固定高度 + `aspectFill`。`mode="widthFix"` 只用于「按原比例自适应、且不在滚动热区」的小图；长页、吸顶导航、页内跳转落点一律不要用——小程序会在图片进入视口时才解码量高，中间那一帧高度塌陷/撑开，表现为跳转落点闪一下。完整写法见 `references/page-dialect.md` §6。
- **贴附层不要用 `backdrop-filter`**：顶栏、悬浮条这类会随滚动一直压在内容上的层，真机上每帧都要重采样背后内容，iOS 里会把底下的 `<image>` 反复重新栅格化——表现是 TitleBar 出现/消失那一刻图片白闪。磨砂质感参考「使用说明书」卡片的 `.glass`：**厚纸色半透明底 + 纯 CSS 高光渐变（上亮下暗 + 一道斜向柔光）**，外观恒定、零合成开销。**不要用静态颗粒 / 噪点图（含 base64 内联）模拟磨砂**：深色卡（酒红、近黑）顶栏上颗粒看起来是一层脏噪点，真机验收被否；别为了「更像毛玻璃」把噪点图加回来。静态弹窗/浮层偶尔用一次可以接受，滚动层上不要用。
- **整屏 + 顶部安全区（小程序）**：卡片默认就是整屏——画布从屏幕 y=0 开始，**没有 TitleBar**（只有写了吸顶导航，标题栏才会在导航吸住时出现）。首屏得自己安排顶部：**只有状态栏（0–44）和右上角胶囊（右侧约 100×32，y 48–80）这两块地方不能放内容，其余地方都可以**。
- 首屏文字容器加 `safe-top`：宿主补「状态栏 + 8px」（≈52）。一个 `safe-top` 都不写、首块也不是通顶大图时，宿主会给首块自动补「胶囊下沿 + 8px」（≈88）——不会压字，但也别指望它替你做设计。
- `safe-top` 让到的那条线（≈52）就是**胶囊行**（胶囊 y 48–80、中心 64）：靠左的短标签可以直接停这行；**居中的标题也能停**，条件是标题宽度 < 返回键右侧到胶囊左侧的可用宽度（375 宽下约 225px）——用 `line-height: 40px` 配 `margin-top: -8px` 把标题中心压到 64，30px 字号的五字标题（如「使用说明书」）刚好。满宽标题、多列内容不要停这行，降到胶囊下方（≈88），或加 `capsule-gutter`（宿主补「胶囊宽 + 8px」右内边距）。
- 首屏容器**只写 `padding-left/right`，别写 `padding` 简写**：简写会把 `safe-top` 注入的 `padding-top` 一起盖成 0，标题直接顶到屏幕最上面（H5 里还会被裁掉半个字）。上下留白用 `margin` 或内层容器给。
- **首屏自己铺了背景（图 / 与纸色不同的底色 / 渐变）就加 `theme: immersive`**：壳层滚动时按 `tokens.paper` 取色画一层顶部渐隐（保护状态栏文字），首屏颜色和纸色对不上时那层雾就很脏——米白纸配深绿首屏是灰雾，深色纸配深色首屏是一块闷掉的暗块（案例目录、使用说明书都踩过）。标了 `immersive` 壳层就不画，顶部交给卡片自己，返回箭头也会自动转白。只有「首屏和正文同色」的极简卡不用标。`card-lint` 对这种情况报黄灯。
- 左上角返回键只在页面栈 >1（从首页 / 列表点进来）时出现，扫码直达不画。窄的抬头 / 品牌行加 `back-gutter`（有返回键时宿主补 56px 左内边距，44 热区从 x=12 起，56 才真的让开）；满宽标题、按钮行就整块降到 88 以下，**纵向让位最稳**。
- 留白别写在 `safe-top` / `capsule-gutter` / `back-gutter` 节点自己的同名内边距上：宿主取「你的值」和「安全区」的较大者，写小了会被顶掉。要额外留白就放在内层容器或 `margin` 上。

## 5. 文字与排版

- **没有 `text-transform`**：英文小标签直接打成大写字母。
- **没有 `text-wrap` / `line-break`**：标题要控制换行，就拆成多个 `<text>` 各占一行；不要指望自动平衡。
- **没有 `hanging-punctuation` / `text-spacing-trim`**：中文标点用「」，不要出现行首标点——靠改文案和分行解决。
- **字号**：正文 15-16px（最小 14），辅助信息 12-13px，装饰性英文标签 9-11px 且只放非关键信息；行高 1.6-1.8。
- **字重**：系统字体大多只有 400/500/600/700，`900` 会被合成加粗，中文慎用；标题用 600/700。
- **字体栈**：只能用系统字体（没有 `@font-face`）。中文无衬线：`"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`；中文衬线：`"Songti SC", "Noto Serif SC", "SimSun", serif`；等宽：`"SF Mono", "Menlo", "Consolas", monospace`。西文放在前面可以接管拉丁字符和数字。
- **中文没有斜体**：不要 `font-style: italic`（属性不在白名单，会被 422），强调用字重/字号/颜色。

## 6. 图片

```bash
node scripts/card-cms.mjs upload <pageId> ./hero.jpg
# → https://wcard.value888.site/a/<assetId>
```

```html card
<image class="hero-img" src="https://wcard.value888.site/a/abc123" alt="门店与吧台" mode="aspectFill" />
```

```css
.hero-img { display: block; width: 100%; height: 360px; object-fit: cover; }
```

- `src` 必须是**绝对地址**；相对路径、`http://`（混合内容）都不行。
- 用 `aspectFill` 时**必须有确定高度**，否则图片按原始尺寸撑开。
- **首帧必须占好高度，不能让图片解码决定布局。** 原图比例已知（通栏图、产品图、卡图）时，优先用固定比例框；`750×460` 的 `padding-top` 是 `61.3333%`：

```html card
<view class="wide-frame">
  <image class="wide-img" src="https://wcard.value888.site/a/abc123" alt="品牌介绍" mode="aspectFill" preview />
</view>
```

```css
.wide-frame {
  position: relative;
  width: 100%;
  height: 0;
  margin-top: 18px;
  padding-top: 61.3333%;
  overflow: hidden;
  border-radius: 4px;
  box-sizing: content-box;
}
.wide-img {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: 100%;
  height: 100%;
}
```

- 比例未知时退回**固定高度 + `aspectFill`**（`height:190px` + `width:100%`）。**长页、吸顶导航、页内跳转落点不要用 `widthFix`**：小程序会在图片进入视口时才解码量高，图片盒子从“待定”变成真实高度，`scroll-view` 总高度和锚点位置随之重排，表现就是跳转落点闪一下。只有「按原比例自适应、且不在滚动热区」的小图才可以用 `widthFix`。
- 不能用 `background-image: url()`，想铺图就用 `<image>` 绝对定位垫底。
- 没有实拍图：用纯色块 + 一个真汉字做视觉主体（模板里的「树」就是这么做的），**不要画 SVG 插图、不要 emoji**。
- **点击预览（alpha.7 起）**：给 `<image>` 写裸属性 `preview`，点击打开全屏预览；不写或写 `preview=false` 则完全不响应点击，保持旧行为。v1/v2 都支持，老页面不用升协议。只接受布尔字面量，`preview="{{state.x}}"` 这类绑定会 `MAP_ERROR`；H5 是全屏预览层，小程序是 `wx.previewImage`，图片域名需在小程序 `downloadFile` 合法域名里。

```html card
<image class="hero-img" src="https://wcard.value888.site/a/abc123" alt="门店与吧台" mode="aspectFill" preview />
```

## 7. CTA：action 按钮优先，markdown 链接兜底

从 `0.1.0-alpha.6` 起，按钮可以带 `action` + `data-*`，由 H5（`h5.js`）和小程序（`pages/cms`）执行：

```html card
<view class="page">
  <view class="cta">
    <text class="cta-title">今天想喝点什么？</text>
    <view class="cta-actions">
      <button class="btn-primary" text="微信预约 · 99 元体验" action="call" data-phone="13800000000" />
      <button class="btn-ghost" text="导航到店" action="map" data-address="麓湖生态城 湖畔路 7 号" />
    </view>
  </view>
</view>
```

- 可用 action：`call`（`data-phone`）、`map`（`data-address` / `data-url` / `data-latitude`+`data-longitude`）、`wifi`（`data-ssid`+`data-password`）、`document`（`data-url`）、`audio`（`data-url`）、`copy`（`data-text`）、`scroll-to`（`target`）、`card`（`data-id`）。
- 所有 `data-*` 会跟着节点进编译结果；H5 的动作表由服务端注入页面，按 `data-mado-key` 绑定按钮；小程序由 `runtime-node` 事件带出。
- **没有 action 的按钮仍然不会跳转**，别拿纯样式按钮当 CTA。
- **整行可点：热区按钮的父级不能写 padding，也不能是 flex**。编译后绝对定位的包含块按**内容盒**算，父级那一圈 padding 会变成点不到的死区（案例行只盖住中间一块、FAQ 上下 8px 点不中，都是这个原因）。做法：父级只留 `position: relative`，padding 挪进内层 view；或者把留白并进同一层的 `min-height`（FAQ 就是这样把 48 抬到 64 的）。**容器本身必须留 padding 时**（例如玻璃卡 `.faq.glass` 的左右 16px），热区用负值把它补回来：`left: -16px; right: -16px`，容器有 `overflow: hidden` 就不会越界。热区用 `top/right/bottom/left` 四边定位 + 100% 尺寸，别只写左边。**但小程序里绝对定位本身不可靠**（节点包在 runtime-node 组件里，包含块会算错），更稳的是让按钮留在文档流：父级只留 `position: relative` + 固定高度，排版交给内层 `.xxx-inner`，按钮 `display:block; width:100%; height:<行高>; margin-top:-<行高>`。注意**父级一旦是 flex，负 margin 就失效**（宽度被 shrink、垂直居中偏位）——案例：说明书「联系我们」的三行，原本 flex 容器里放绝对定位热区，改成「行容器 + .c-row-inner + 流内按钮」后 987×46 与行完全重合。
- 行内补充可以用 markdown 链接（写在 `<view>` 里、单独一行、缩进 ≤3、前后空行），渲染成 `<a class="link">`；`tel:` 两端都能拨，`https:` 在小程序里只会复制。
- `tel` / `data-phone` 只留数字和 `+`：`tel:138 0000 0000` 会 `URL_ERROR`。
- 模板渲染的页面另有 `.cta-primary` / `.cta-map` / `.cta-phone` 三个由服务端注入的链接类，只在没有自定义源码时生效。

页内锚点（长页面跳转 / 回到顶部）用 `scroll-to`，目标写 `id`，参数写 `target`：

```html card
<button class="btn-ghost" text="看今日豆单 ↓" action="scroll-to" target="today-menu" />

<view id="today-menu" class="sec">
  <text class="sec-title">今日豆单</text>
</view>
```

- `target` 不带 `#`；不是 `data-target`；目标节点必须有 `id`，且全页唯一。
- H5 用浏览器原生平滑滚动，小程序由宿主滚动；都能重复点，目标不存在时不动。
- 锚点只是辅助跳转，不能替代主 CTA（`card-lint` 会拦「只有锚点按钮」的页面）。

**卡片之间跳转**用 `card`，参数是目标卡的 `publicId`（`/c/` 后面那一段，26 位小写字母数字）：

```html card
<button class="btn-ghost" text="看今日菜单 →" action="card" data-id="01jc8v3kq7m2n5p8r9s0t1u2v3" />
```

- `publicId` 不是卡片标题，也不是完整网址。拿法：`node scripts/card-cms.mjs list` 每行末尾的 `/c/<publicId>`，或发布时打印的「公开地址」。
- **别用完整链接代替**：`[看菜单](https://…/c/…)` 在 H5 能跳，但小程序原生渲染里只会复制链接；`action="card"` 两端都是真跳转，也不会把 staging / production 域名写死在页面里。
- 两端行为：H5 同源打开 `/c/<publicId>`（点击到新页面首字节之间，顶部有一条细进度条）；小程序 `navigateTo` 原生卡片页（带返回键），跳之前会停掉本页音频并预热目标卡内容，页面栈满（10 层）时自动降级 `redirectTo`。
- 自己跳自己会被挡下（提示「已经是这张卡了」）；朋友圈单页模式（scene 1154）没有页面栈，会提示不能跳转。
- 卡片以 `mini-view: h5` 在 web-view 里打开时，`card` 按钮由 H5 接管，相当于在 web-view 里换页：能到，但按返回会直接退出卡片。要原生返回就用默认的原生渲染。
- `card` 算正式 CTA，可以单独当主行动区；`card-lint` 会校验 `data-id` 的格式。

**成组锚点就是导航条**：同一父节点下并排 ≥2 个 `scroll-to` 按钮、放在导航容器里（`position: sticky; top: 0`，或 class/id 带 `nav`、`tab`、`menu` 语义）时，宿主会自动识别并给选中态（默认高亮第一个、点击切换、滚动跟随），颜色取 `tokens.accent / ink / paper`。条件是按钮为直接子节点、`target` 指向本页存在的 `id`、区块顺序与 tab 顺序一致；按钮文案必须写在 `text` 属性里。小程序宿主会自动补偿到胶囊下方。小程序会把导航条统一重排成 48px 简洁纸带，真正吸顶后把它并进 TitleBar、与标题共用同一层玻璃背景。**首屏双 CTA 不会被当成 tab**：按钮自带填充色 / 圆角 / 边框时（如「预约免费参观 + 认识 NOVA」），宿主保留按钮原样；导航 tab 要写成透明底、无圆角、无边框的文字按钮。**作者也可以显式控制**：容器或任一按钮加 `no-tabs` / `no-nav` / `keep-buttons` → 宿主永不接管（写在外层/整卡根节点也可以）；容器加 `nav` / `tabs` / `tabbar` / `menu` → 强制当导航（2 个也行，按钮有填充/圆角也算，宿主仍按 48px 导航带重排）；两边都不写才自动判断。**不要写 `.nav-btn.is-active` 或依赖自带渐变/分段线/满宽下划线**：编译器把按钮样式全内联，class 规则两端都压不过内联样式，宿主也会统一重排，写了不生效（`card-lint` 会提示）。这是宿主能力，已发布卡片不用重新发布。完整说明见 [`capabilities.md`](capabilities.md) 第 7 节。

样式示例（按钮就是普通 `<button>`，只是多了 action）：

```css
.btn-primary {
  display: flex;
  height: 48px;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 24px;
  background: var(--token-brand);
  color: #fff8ec;
  font-size: 15px;
  font-weight: 600;
}
```

小程序 `<button>` 默认 `line-height: 2.55`：只写 `height` 不写 `line-height` 时文字会偏下，看起来“没居中”。上面用 `display:flex + align-items:center + justify-content:center` 是最稳的写法；如果坚持 `display:block`，就把 `height` 和 `line-height` 写成同一个值，并补 `text-align:center`。

## 8. 改字不要重写整篇

平台有一层「文字覆盖」：编译器给每个文字节点生成 key（`c12` 这种），后台/预览里改字只改覆盖值，不动源码。你一重写源码，key 就变了，旧覆盖会失效。所以：

- 只改一句话 → 用 `text --set <key>=<新文案>`；
- 改结构才重写源码；
- 重写完提醒用户：以前在后台点改过的字可能回到源码里的版本。

## 9. 常见 422 对照表

| 报错 | 原因 | 改法 |
|---|---|---|
| `MAP_ERROR：unsupported 原始 HTML 或未知标签` | 一行多个标签 / 标签后有文字 / 用了 `div`、`span`、`br` | 拆行；换 页面标签 |
| `PARSE_ERROR：组件「view」有子内容，应写成 <view>…</view>` | 用了 `<view />` 自闭合 | 成对写 |
| `PARSE_ERROR：代码块缺少结束围栏` | 围栏没闭合，或写了两个围栏 | 只留一个，末尾补上收尾围栏 |
| `CSS_ERROR：unsupported property：xxx` | 属性不在白名单 | 换写法或删掉 |
| `CSS_ERROR：unsupported value：font-size: 1.5em` | 用了 em/rem/vh/vw/calc | 换 px / % |
| `CSS_ERROR：unsupported selector：.a > .b` | 子选择器/元素选择器/伪类 | 只用 class 和后代空格 |
| `CSS_ERROR：unsupported var()：var(--x, #fff)` | var 带 fallback | 去掉 fallback，保证变量有值 |
| `URL_ERROR：不支持的地址协议` | `<button href="tel:…">` 或非法图片地址 | 按钮改用 `action` + `data-*`；图片用 https |
| `MAP_ERROR：image.mode 的值无效：cover` | `mode` 写了 CSS 值 | 用 `aspectFill`/`aspectFit`/`widthFix` 等 |
| lint「找不到 id="…"」或「id 出现了 2 次」 | `scroll-to` 的 `target` 指错、带了 `#`，或 `id` 重复 | 给目标 `view` 补唯一 `id`，`target` 写它本身（不带 `#`） |

### 接口报错速查（401 / 402 / 403 / 409 / 413 / 429）

| 状态码 / 错误码 | 含义 | 处理 |
|---|---|---|
| `401` | 登录会话过期 | 重新 `login` → 扫码 → `login --wait 90` |
| `403 invalid_verifier` | 二维码非本 CLI 发起或已过期 | 用 `login --new` 重新生成 |
| `403` | 角色权限不足（如 viewer） | 请用户更换 owner / editor 账号 |
| `402 card_limit_reached` | 卡位已满（免费版 1 张；品牌版不限量） | 在 Agent 内引导 `card-cms buy` 查看套餐并扫码开通（有券用 `redeem`）；**不要建议删旧卡腾位置，也不要把用户导向 Web 后台** |
| `402 mini_code_requires_plan` | 免费版暂不支持微信小程序码 | 用 `card-cms qr <pageId>` 本地生成 H5 公开页二维码交付，并温和提示升级品牌版可解锁小程序码 |
| `402 rich_asset_requires_plan` | 音视频/文档需品牌版套餐 | 提示用户 `card-cms buy` 开通后上传（且须人工审核） |
| `402 asset_quota_exceeded` / `asset_count_exceeded` | 素材容量或单页素材数超限 | 清理无用素材或提示在 Agent 内 `buy` 升级品牌版 |
| `409 max_term_exceeded` | 账号剩余有效期叠加已达 5 年上限 | 告知用户当前有效期已达上限，暂无需继续续费 |
| `409` | 版本冲突或审核状态不对 | 先 `page <id>` 查当前状态/审核进度再决定 `publish` 或等待审核 |
| `413 asset_too_large` | 单文件超限（免费 2MB / 付费 25MB） | 压缩图片或转紧凑 PDF 后重传 |
| `429` | 请求过于频繁 | 暂停几分钟再试，不要循环重试 |

## 10. 交付前跑一遍

```bash
node "$SKILL_DIR/scripts/card-lint.mjs" check page.md --css page.css   # 方言 + 可读性 + 设计体检
node "$SKILL_DIR/scripts/card-cms.mjs" preview <pageId> --md page.md --css page.css --out preview.html
```

lint 的红灯必须清零；黄灯按「这次的方向需不需要」判断，不需要就删掉那个结构。
