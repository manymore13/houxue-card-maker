# 轻交互能力：电话 / 地图 / WiFi / 文档 / 音频 / 复制 / 页内锚点

> 页面不是静态海报，也不是一张图：能拨号、能导航、能展示 WiFi、能打开文档和音频、能在长页里跳转，才算比一张纸强。
> 从 `页面引擎 0.1.0-alpha.6` 起，按钮可以带 `action` + `data-*`，由 H5 和小程序宿主执行；**没有 action 的按钮仍然不会跳转**。

## 协议：`action` + `data-*`

```html card
<button class="btn" text="打电话" action="call" data-phone="13800000000" />
<button class="btn" text="发短信" action="sms" data-phone="13800000000" data-body="您好，麻烦挪一下车，谢谢！" />
<button class="btn" text="导航" action="map" data-address="江夏区大桥新区渔牧小区" />
<button class="btn" text="连 WiFi" action="wifi" data-ssid="shuxia-guest" data-password="shuxia2026" />
<button class="btn" text="看菜单" action="document" data-url="https://wcard.value888.site/a/menu.pdf" />
<button class="btn" text="听导览" action="audio" data-url="https://wcard.value888.site/a/guide.mp3" />
<button class="btn" text="复制地址" action="copy" data-text="江夏区大桥新区渔牧小区 3 栋" />
<button class="btn" text="看今日豆单 ↓" action="scroll-to" target="today-menu" />
<button class="btn" text="看分店页 →" action="card" data-id="01jc8v3kq7m2n5p8r9s0t1u2v3" />
```

- `action` 是动作名，`data-*` 是参数；所有 `data-*` 都会进编译后的节点，宿主按 `action + data` 执行。
- 只有页内锚点是例外：它用 `target="目标id"`，不是 `data-target`，也别带 `#`（见第 7 节）。
- 动作按钮要写高度（≥44px）和样式；它就是普通 `<button>`，只是多了一个动作。
- 需要行内文字链接时，markdown 链接仍然可用（`[打电话](tel:…)`），但按钮的身份更明确、也更好点。
- 预览 HTML 会内联 H5 运行时，本地打开也能点动作；发布页走 `/h5.js`。

## 动作矩阵

| action | data | H5（微信里打开） | 小程序 | 说明 |
|---|---|---|---|---|
| `call` | `phone` | 唤起拨号 | `wx.makePhoneCall` | 号码只留数字和 `+` |
| `sms` | `phone`、可选 `body` | 唤起系统短信并预填收信人和正文（`sms:`） | `wx.sendSms`（基础库 ≥2.25.0），不支持/失败自动降级复制 | 仅拉起编辑界面，需用户点击发送 |
| `map` | `address` / `url` / `latitude`+`longitude` | 打开高德 H5 | 有经纬度拉起微信地图；否则复制地址 | 光有地址拿不到经纬度，别承诺「一键导航」 |
| `wifi` | `ssid`、`password`、可选 `connect="1"` | 底部弹层展示名称/密码 + 复制 | 弹窗展示 + 复制；安卓可选尝试 `connectWifi` | iOS 不支持直连，默认展示密码 |
| `document` | `url`（https） | 下载/交给系统打开 | `downloadFile` + `openDocument`，失败复制链接 | 文案写「PDF · 大小」，不写「在线预览」 |
| `audio` | `url`（https） | `Audio` 播放/暂停 | `InnerAudioContext` 播放/暂停 | 没有 `<audio>` 组件；音频也可以用带封面的视频 |
| `copy` | `text` | 剪贴板 + 轻提示 | `wx.setClipboardData` | 复制微信号、地址、订单号都行 |
| `scroll-to` | `target`（目标节点 id） | 浏览器原生平滑滚动 | 宿主页内滚动 | 目标是本页已有 `id` 的节点；重点几屏的跳转和「回到顶部」 |
| `card` | `id`（目标卡 publicId） | 同源打开 `/c/<publicId>`，顶部细进度条 | `navigateTo` 原生卡片页，带返回键 | 目标卡 `/c/` 后面那 26 位；栈满降级 `redirectTo`；自跳与朋友圈单页模式会提示 |

**没有 action 的按钮**：H5 和小程序都不会有反应。要么加 action，要么用 markdown 链接。

## 1. 电话

```html card
<button class="btn-primary" text="打电话预留" action="call" data-phone="13800000000" />
```

- 号码写纯数字（`data-phone="13800000000"`），页面上展示时可以排版成 `138 0000 0000`。
- 首屏和页尾用同一个动词。

## 2. 地图

```html card
<button class="btn-ghost" text="导航到店" action="map" data-address="江夏区大桥新区渔牧小区" />
```

- `data-address` 写**能搜到的完整地址**（区 + 路 + 号 + 店名）。
- 有经纬度就再给 `data-name` / `data-latitude` / `data-longitude`，小程序能直接拉起地图，显示「地点名 + 地址 + 导航」。
- 查经纬度：用腾讯位置服务「坐标拾取器」<https://lbs.qq.com/getPoint/>（搜地点 → 点准位置），纬度填 `data-latitude`、经度填 `data-longitude`；高德坐标拾取器 <https://lbs.amap.com/tools/picker> 同理。国内地图都是 GCJ-02（火星坐标），别填手机 GPS 的 WGS84 原始坐标，否则会偏几百米。
- 页面上始终写出可读地址和交通提示（地铁几号线、几号口、步行几分钟）。

### 地址文字本身也要能点

只放一个「导航到店」按钮不够：用户第一反应是点页面上的地址。把地址行做成透明热区按钮（整行 ≥44px），动作与导航按钮一致；行尾放一个细的 `›`，让人知道可以点。

```html card
<view class="addr-row">
  <text class="addr-text">江夏区大桥新区渔牧小区 12 号铺面</text>
  <text class="addr-arrow">›</text>
  <button class="addr-hit" action="map" data-name="山隅面包" data-address="江夏区大桥新区渔牧小区 12 号铺面" data-latitude="30.386904" data-longitude="114.319229" />
</view>
```

```css
.addr-row { position: relative; display: flex; align-items: center; min-height: 44px; }
.addr-text { display: block; flex: 1; min-width: 0; font-size: 15px; line-height: 1.7; }
.addr-arrow { display: block; flex-shrink: 0; margin-left: 10px; font-size: 20px; line-height: 1; color: var(--token-brand); }
.addr-hit { position: absolute; top: 50%; left: 0; right: 0; height: 44px; transform: translateY(-50%); opacity: 0; border: none; background: transparent; }
```

- 不要把整张到店卡都做成热区：里面通常还有电话、导航按钮，整卡可点会误触。
- 没有经纬度就只写 `data-address`：小程序会复制地址，不会假装能一键导航；要真跳地图页必须先拿到坐标。
- 预览里把地址行点一下，确认能打开地图页再交付。

## 3. WiFi

```html card
<button class="btn-ghost" text="连接 WiFi" action="wifi" data-ssid="shuxia-guest" data-password="shuxia2026" />
```

- H5：底部弹层显示名称/密码，可一键复制；网页无法直接连接，弹层里直说。
- 小程序：弹窗展示 + 复制；只有部分安卓机型支持 `connectWifi`，失败会回退到展示密码，别写成「一键连」。
- 也可以只展示：`<text user-select>shuxia2026</text>` + 「长按复制」。

## 4. 文档

```bash
node scripts/card-cms.mjs upload <pageId> ./menu.pdf   # → https://wcard.value888.site/a/<id>
```

```html card
<button class="btn-ghost" text="看菜单（PDF · 1.2MB）" action="document" data-url="https://wcard.value888.site/a/menu.pdf" />
```

- PDF 最稳；Word/Excel 先导成 PDF。
- 链接/按钮文案写清文件类型和大小，用户才知道点下去会发生什么。
- H5 是下载/系统打开，不是页面内预览；小程序会先下载再打开。

## 5. 音频

```html card
<button class="btn-ghost" text="听语音导览" action="audio" data-url="https://wcard.value888.site/a/guide.mp3" />
```

- H5 用 `Audio` 播放；小程序用 `InnerAudioContext`，再点一次暂停。
- 音频更适合做成带封面的视频（`<video src="…mp4" poster="…" controls>`），两端体验一致、还能显示画面。
- 文案写时长（「1 分 20 秒」），别让用户不知道要点多久。

## 6. 视频

```html card
<video class="film" src="https://wcard.value888.site/a/demo.mp4" poster="https://wcard.value888.site/a/poster.jpg" controls object-fit="cover" />
```

- 必须写宽高；没有 `playsinline`（SSR 自己会补）；`autoplay` 只在 `muted` 时可靠。

## 7. 页内跳转（锚点）

长页面（价目表、导览、说明书、常见问题）首屏放一个「往下看」，比让用户自己滑更省力：

```html card
<button class="btn-ghost" text="看今日豆单 ↓" action="scroll-to" target="today-menu" />

<view id="today-menu" class="section">
  <text class="section-title">今日豆单</text>
</view>
```

- `target` 是你要滚到的那个节点的 `id`，**不带 `#`**；写 `target="#today-menu"` 会找不到。
- 用的是 `target` 属性，不是 `data-target`（`data-*` 是另外几个动作的参数）。
- `id` 放要滚到的那个 `view` 上，全页唯一；同一个 `id` 写两次只会认第一个。
- 两端都支持：H5 是浏览器原生平滑滚动（可重复点），小程序由宿主做页内滚动。
- 目标不存在时按钮不会动，H5 会轻提示「找不到要跳转的位置」，所以交付前用 `card-lint` 过一遍：它会报「找不到 id」和重复 id。
- 也能做「回到顶部」：给首屏那个 `view` 一个 `id="top"`，页尾按钮 `action="scroll-to" target="top"`。
- 不适合：跨页面跳转（那是 markdown 链接）、表单定位（卡片没有表单）。锚点不是主动作，页面仍然要有一个电话/导航/文档的主 CTA。

### 成组锚点 = 吸顶导航条（小程序宿主统一重排）

把 **同一父节点下的 ≥2 个** `scroll-to` 按钮排成一行、放进导航容器（`position: sticky; top: 0`，或 class / id 带 `nav`、`tab`、`menu` 之类的语义），就是产品页常见的导航条（「产品信息 / 品牌介绍 / 酒款品鉴 / 温馨提示 / 联系我们」）。按钮文案写在 **`text` 属性**里，宿主靠它重绘吸顶后的 Tab；**不需要写任何 `.is-active` CSS**：

```html card
<view class="nav">
  <button class="nav-btn" text="产品信息" action="scroll-to" target="sec-info" />
  <button class="nav-btn" text="品牌介绍" action="scroll-to" target="sec-brand" />
  <button class="nav-btn" text="联系我们" action="scroll-to" target="sec-contact" />
</view>

<view id="sec-info" class="sec">…</view>
<view id="sec-brand" class="sec">…</view>
<view id="sec-contact" class="sec">…</view>
```

- 导航容器写 `position: sticky; top: 0`（小程序宿主会自动改到胶囊下方，卡片不用管机型状态栏）。
- 默认高亮第一个 tab；点 tab 立即切换；滚动到对应区块后自动跟随（两端交互一致）。
- **小程序会统一重排导航条**：去掉卡片自带的渐变、竖向分段线、阴影和满宽下划线，改成 48px 纸色导航带、13px 低对比字色；选中态由宿主生成（默认「高对比字色 + 20px 居中短线」，app 级可选胶囊/圆点），换主题自动跟着换。
- **TitleBar 只属于吸顶导航**：卡片默认整屏、没有标题栏；只有存在 `position: sticky` 的**顶部**导航时，宿主才在导航吸顶时淡化出一条 TitleBar，并把 Tab 重绘进去。没有吸顶导航的卡片（小票式店名、纯图文长页）全程不出现标题栏——页面内容自己就是标题。`position: sticky; bottom: 0` 的底部悬浮条不算导航，不会触发 TitleBar。
- **真正吸顶后**：宿主把 TitleBar 向下延伸 48px，在 TitleBar 内部重绘同款 Tab，并把卡片原来的 sticky Tab 透明隐藏；标题和 Tab 共用同一层玻璃背景，不会再出现两块背景拼接。卡片里的导航外观只在**未吸顶**时可见。
- 条件：按钮必须是同一个父节点的直接子节点，每个 `target` 指向本页存在的 `id`；区块顺序要和 tab 顺序一致。整页正文不要再套一层 `<scroll-view scroll-y>`，宿主已经用独立滚动容器承载正文。
- **导航条里的 tab 要写成文字按钮**：透明底，无圆角、无边框。首屏「预约免费参观 + 认识 NOVA」这类双 CTA 也满足「同一父节点下两个 scroll-to」，但按钮自带填充色 / 圆角 / 边框，宿主会按普通按钮保留原样，不会重排成下划线 tab。
- 没有导航语义（容器不 sticky、class/id 也没有 nav/tab/menu）、只有 2 个、且是透明文字按钮时，宿主按 CTA 处理；3 个以上才自动当导航。
- **作者可以显式控制，不必让宿主猜**：
  - 容器或任一按钮加 `no-tabs` / `no-nav` / `keep-buttons`：宿主永不接管。首屏「预约 + 认识」这类双 CTA 想彻底稳定，就给容器写 `class="hero-actions no-tabs"`；写在更外层（例如整张卡片的根节点）也可以，是全卡总开关。
  - 容器加 `nav` / `tabs` / `tabbar` / `menu`：强制当导航，2 个也行，按钮有填充/圆角也算；宿主仍会按 48px 导航带统一重排（不是保留胶囊外观）。
  - 两边都不写，才走上面的自动判断。
- 首屏孤立的「往下看」、页脚「回到顶部」只有 1 个按钮，不会被误当成导航条。
- **不要在卡片 CSS 里写 `.nav-btn.is-active` 或依赖自带渐变/分段线/满宽下划线**：编译器把按钮样式全内联，class 规则在 H5 和小程序里都压不过内联样式；小程序宿主还会统一重排，写了也不生效（`card-lint` 会提示 `.is-active`）。
- H5 也同步这套 48px Tab、居中短线和吸顶玻璃；H5 没有微信 TitleBar，所以只同步 Tab 条本身，不同步标题行/返回键。
- 这是宿主能力，**已发布的卡片不用重新发布**就会生效。

## 8. 卡片互跳（多卡联动）

```html card
<button class="btn-ghost" text="查看林深老师详情 →" action="card" data-id="01jc8v3kq7m2n5p8r9s0t1u2v3" />
```

- `data-id` 必须是目标卡的 **26 位小写 `publicId`**（即公开链接 `/c/<publicId>` 后面那一段），不要写 `card_` 前缀，也不要写完整网址。
- **多卡草稿期**：还没在云端 `create` 拿到 `publicId` 时，可先用 `data-id="@<slug>"`（配合 `card-suite.mjs` 管理 `suite.json`），本地 `card-suite preview` 可直接点通全链路；上线前运行 `card-suite resolve` 一键替换为真实 `publicId`。
- **两端行为**：H5 同源打开 `/c/<publicId>`；小程序用 `wx.navigateTo` 打开原生卡片页（自带返回键，栈深上限 10 层，满栈降级 `redirectTo`）。
- **两层上限 + 先子卡后首页发布**：多卡套件保持「首页（Hub）↔ 子卡（Detail）」两层结构，上线时先发布所有子卡再发布首页，避免点进去 404。完整多卡判断标准与编排流程见 [`references/multi-card.md`](multi-card.md)。

## 9. 复制与表单

- `action="copy"`：微信号、地址、订单号、暗号都能复制。
- **表单不做**：卡片没有表单容器/提交/校验；需要收集信息就外链表单（腾讯问卷/金数据/飞书表单），H5 能打开，小程序会复制链接。

## 为什么这张页比一张图、一张纸强（写文案、答用户时可以用）

- **不用开发**：不写代码、不买服务器、不用注册和提交小程序审核，说清楚就能上线。
- **两条路都能进**：H5 链接能发群和朋友圈，小程序码能印在门贴、桌牌、外卖袋上；扫码即开，不用下载、不用关注。
- **改了不用重印**：价格、时间、菜单改一行就生效；纸质传单印错只能重来。
- **内容放得下**：文档、视频、音频、地图、WiFi 都能挂，纸质只能印二维码。
- **能被转发**：发群、发朋友圈、印在物料上扫码即开；纸质只能一张张发。
- **不会发完**：二维码/链接长期有效，活动结束还能改成下一期。
- **知道用户在哪一步**：需要电话就拨号、需要导航就拉起地图，不用让用户自己搜。

写文案时把这些变成用户能感知的好处，不要写「数字化转型」这种词。

## 交付前检查

- [ ] 每个动作按钮都写了 `action`，参数齐全（`data-phone` / `data-address` / `data-ssid`+`data-password` / `data-url`）
- [ ] 锚点按钮的 `target` 指向本页真实存在、且唯一的 `id`，没有带 `#`
- [ ] 成组锚点（导航条）的按钮是同一个父节点的直接子节点，放在 sticky 或带 `nav` / `tab` / `menu` 语义的容器里，按钮为透明底/无圆角/无边框，文案写在 `text` 属性里，且区块顺序与 tab 顺序一致
- [ ] 没有写 `.is-active`，也没有依赖自带渐变/分段线/满宽下划线（宿主统一重排，写了不生效）
- [ ] 按钮高度 ≥44px，样式和页面其他按钮一致
- [ ] 文档文案写了类型和大小，没有「在线预览」这种承诺
- [ ] 地图有完整地址，页面同时写了地址和交通
- [ ] WiFi 写了名称/密码，没说「一键连接」
- [ ] 需要表单的地方是外链或电话，没有假输入框
- [ ] 没有只靠 markdown 链接撑起全部动作（按钮更适合动作，链接适合正文里的补充）
