# 工艺：风格无关的版式手艺

> 风格不锁死，靠的是**工艺可组合**，不是靠「挑一个模板」。
> 每条都给能编译的写法（属性都在 `page-dialect.md` 白名单内）。写了报 422 就去那边查。

## 0. 三条使用纪律

1. **每页至少用 3 条，其中至少 1 条是构图类（C 组）**。只堆质感工艺 = 装饰过的模板。
2. **不连续复用**：`card-lint ledger list --last 5` 看最近用过的编号，相邻两页不要用同一组三条；同一条不得连续 3 页。
3. **一处 120%**：只有一条工艺可以做到极致（出血到满 / 字号到 44 / 留白到 120px），其余做到 70%。均匀用力 = 没有重点。

---

## 1. 构图 C01–C11

### C01 满屏首屏
**解决**：首屏没有「场」，像一张 A4 纸贴在屏幕上。
```css
.hero { position: relative; width: 100%; height: 660px; overflow: hidden; }
.hero-img { display: block; width: 100%; height: 660px; object-fit: cover; }
```
**别用**：没有实拍图（会变成一块死色）；首屏信息超过 3 组（压不下）。

### C02 出血色块
**解决**：正文全被 20px 版心套住，整页像卡片堆。
```css
.page { padding: 0 0 48px; }
.pad { padding: 0 20px; }
.band { width: 100%; padding: 44px 20px; box-sizing: border-box; background: #14100f; color: #f6efe4; }
```
**别用**：整页已有 2 个以上通栏（会碎）。`.page` 有横向 padding 时先清 0，否则触发负边距红灯。

### C03 跨栏图墙
**解决**：多张图排成等高一行，像相册缩略图。
```html card
<view class="wall">
  <image class="wall-wide" src="https://…" alt="环境" mode="aspectFill" />
  <view class="wall-row">
    <image class="wall-cell" src="https://…" alt="细节" mode="aspectFill" />
    <image class="wall-cell" src="https://…" alt="细节" mode="aspectFill" />
  </view>
</view>
```
```css
.wall-wide { display: block; width: 100%; height: 220px; }
.wall-row { display: flex; margin-top: 6px; }
.wall-cell { display: block; flex: 1; height: 150px; margin-right: 6px; }
```
**别用**：图片少于 3 张；四张都是同一主题的重复特写。

### C04 错位咬合
**解决**：每个区块都从同一条基线开始，页面向下平铺。
```css
.plate { position: relative; margin-top: -64px; z-index: 2; }
.plate-inner { margin: 0 20px; padding: 24px 20px; background: #fbf7ee; }
```
**别用**：父级有 `overflow: hidden`（会被裁掉）；负 margin 超过上一块高度的 1/3（像布局坏了）。
**注意**：只做纵向负 margin，横向别做（小程序会露边）。

### C05 压角超大数字
**解决**：价格、年份、编号只是普通字号，没有一眼记住的东西。
```css
.big-num { position: absolute; top: -14px; right: 4px; font-size: 120px; line-height: 1; letter-spacing: -4px; color: rgba(242, 231, 218, 0.08); }
```
**注意**：`card-lint` 的字号档位只统计 9–60px，120px 不计入「≤6 档」，放心用。
**别用**：页面上已有 3 个以上数字（抢主数字）；数字不是真实信息（编造数字违反铁律）。

### C06 满屏引言
**解决**：店主原话被塞进正文，没有呼吸。
```css
.quote { padding: 96px 20px; border-top: 1px solid rgba(242, 231, 218, 0.14); border-bottom: 1px solid rgba(242, 231, 218, 0.14); }
.quote-text { display: block; font-size: 28px; line-height: 1.6; letter-spacing: 0.02em; }
.quote-by { display: block; margin-top: 20px; font-size: 12px; letter-spacing: 0.12em; }
```
**别用**：不是原话（编造评价）；整页第二个引言。

### C07 图文咬合
**解决**：图和字永远「上图下文」，两段互不相干。
```css
.media { position: relative; width: 100%; height: 420px; overflow: hidden; }
.media-img { display: block; width: 100%; height: 420px; object-fit: cover; }
.media-copy { position: relative; margin-top: -120px; margin-left: 20px; width: 68%; padding: 20px; background: #f7f5ef; }
```
**别用**：主体在图片左侧（文字会压住主体）；底色不是纯色时（块会浮起来）。

### C08 不对称分栏
**解决**：所有两栏都是 1:1，页面没有主次。
```css
.split { display: grid; grid-template-columns: 7fr 5fr; gap: 16px; align-items: start; }
```
**别用**：两栏信息量真的相等（不对称会误导优先级）。

### C09 留白断点
**解决**：区块间距全是 32–48，节奏一条直线。
```css
.beat { padding: 120px 20px 40px; }
```
**别用**：整页已 ≥7 屏（用户会放弃下滑）；连续两处都这么断。

### C10 图注系统
**解决**：图片没有说明，也没有编者感。
```css
.fig-img { display: block; width: 100%; height: 190px; }
.fig-cap { display: block; margin-top: 12px; font-size: 12px; letter-spacing: 0.08em; text-align: center; color: rgba(35, 31, 26, 0.6); }
```
**别用**：图注只是重复图片内容（「门店照片」）。

### C11 序号轨道
**解决**：区块靠「卡片 + 圆角 + 阴影」区分，像 SaaS 面板。
```css
.step { position: relative; padding-left: 44px; margin-top: 40px; border-left: 1px solid rgba(35, 31, 26, 0.14); }
.step-num { position: absolute; left: -13px; top: 0; width: 26px; height: 26px; background: #f7f5ef; font-size: 12px; text-align: center; line-height: 26px; }
```
**别用**：内容不是真序列（lint 会对 01/02 报黄灯）；步骤超过 6 个。

---

## 2. 质感 Q01–Q08

### Q01 遮罩阶梯（替代「半透明卡片压字」）
**解决**：压字的唯一老写法是一块 0.82 实心圆角卡，视觉上就是 SaaS 卡片套件。
```css
.hero { position: relative; height: 660px; overflow: hidden; }
.hero-img { display: block; width: 100%; height: 660px; object-fit: cover; }
.hero-shade { position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: linear-gradient(to bottom, rgba(11,9,16,0.68) 0%, rgba(11,9,16,0.10) 22%, rgba(11,9,16,0.04) 38%, rgba(11,9,16,0.80) 62%, rgba(11,9,16,0.97) 84%, #0b0910 100%); }
.hero-copy { position: absolute; right: 20px; bottom: 44px; left: 20px; }
```
**纪律**：文字只放在遮罩 alpha ≥ 0.75 的区间（顶部 0–22%、底部 62% 以下），中间留白露图。
**别用**：图片本身已大面积压暗；图上文字超过 40 字。

### Q02 边缘渐隐（替代 `mask-image`）
**解决**：长图上下被硬裁，边缘一条齐口。
```css
.fade-b { position: absolute; right: 0; bottom: 0; left: 0; height: 120px; background: linear-gradient(to bottom, rgba(11,9,16,0), #0b0910); }
.fade-t { position: absolute; top: 0; right: 0; left: 0; height: 60px; background: linear-gradient(to bottom, #0b0910, rgba(11,9,16,0)); }
```
**注意**：渐变终点必须与下一块底色完全一致，否则出现色带；透明端写 `rgba(11,9,16,0)`，不要写 `transparent`。

### Q03 细线系统（替代伪元素）
**解决**：分隔线只有一条 `border-top`；两端渐隐的线、三列中点竖线都做不了。
```css
.rule { height: 1px; background: rgba(200, 164, 92, 0.20); }
.rule-fade { height: 1px; background: linear-gradient(to right, rgba(200,164,92,0.20), rgba(11,9,16,0)); }
.fact { flex: 1; text-align: center; }
.fact-mid { border-left: 1px solid rgba(200,164,92,0.20); border-right: 1px solid rgba(200,164,92,0.20); }
```
**别用**：整页超过 12 条线（会变成表格）；线宽不用 1px 以外的值（2px 只给「围挡」这类母题）。

### Q04 角标框（替代伪元素画框）
**解决**：想给区块一个取景框，只能画四边框，太重。
```css
.ck { position: absolute; width: 12px; height: 12px; }
.ck-tl { top: 0; left: 0; border-top: 1px solid rgba(200,164,92,0.5); border-left: 1px solid rgba(200,164,92,0.5); }
.ck-br { bottom: 0; right: 0; border-bottom: 1px solid rgba(200,164,92,0.5); border-right: 1px solid rgba(200,164,92,0.5); }
```
（四个角各一个真实 `<view>`，缺的两边不写 border。）
**别用**：页面上已有 2 个以上取景框。

### Q05 渐变实心块（替代 `filter: brightness`）
**解决**：按钮和色块是死平色，没有材质。
```css
.btn-primary { display: flex; align-items: center; justify-content: center; width: 100%; height: 52px; border: none; background: linear-gradient(135deg, #d9b771, #b08c48); color: #1a1208; font-size: 15px; font-weight: 600; }
```
**别用**：整页超过 2 处渐变；渐变里不许出现紫蓝色相（lint 报黄灯）。

### Q06 反白块
**解决**：深色页上全是浅字，没有强调层级。
```css
.rev { background: #efe7d6; color: #120e18; padding: 28px 20px; }
```
**别用**：页面上已有 2 个反白块（互相抵消）。

### Q07 双色分段（替代整段渐变）
**解决**：整页一个底色，缺少翻页感。
```css
.band-a { background: #f2ece0; color: #231f1a; padding: 44px 20px; }
.band-b { background: #14100f; color: #f6efe4; padding: 44px 20px; }
```
**别用**：两段之间没有语义转折（通知→活动这种真转折才用）；超过 3 段。

### Q08 材质替代三件套（发光 / 提亮 / 挪构图）
**解决**：`text-shadow`、`filter`、`object-position` 全不可用，但要有质感。

| 想要 | 方言解法 |
|---|---|
| 发光字 | 同一句话放大 4-6px、accent 色、`opacity: 0.16`，垫在文字下一层（真实 `<text>`） |
| 局部提亮/压暗 | 盖一个 `position: absolute` 的 view：`background: linear-gradient(...)` 或 `rgba(255,255,255,0.06)` |
| 图片只露上半 / 挪构图 | 容器比图矮 + 图给更大高度 + 负纵向 margin：`.box{height:460px;overflow:hidden}` `.img{height:620px;margin-top:-40px}`；或上传前裁好 |

**做不了**：噪点/颗粒、玻璃拟态（滚动层上会白闪）、渐变文字（`background-clip`）、径向光晕。遇到就诚实降级，并在交付说明写「用纯色替代」。

---

## 3. 方言替代对照表

| 想写 | 会 422 的原因 | 换成 |
|---|---|---|
| `text-shadow` | 不在白名单 | Q08 垫层文本 / Q06 反白块 |
| `filter: brightness()` | 不在白名单 | 盖半透明 view |
| `object-position` | 不在白名单 | 超量高度 + 负纵向 margin；或裁图 |
| `::before` / `::after` | 无伪元素 | 真实 `<view>`（Q03 / Q04） |
| `mask-image` | 不在白名单 | Q02 渐变覆盖层 |
| `radial-gradient` | 不在白名单 | 单层 `linear-gradient` + 圆形 view |
| `background-clip: text` | 不在白名单 | 实心字 + 字距 + 字重 |
| `animation` / `:hover` | 无动效、无伪类 | 静态呈现，节奏交给留白 |

---

## 4. 取值纪律（全技能唯一口径）

| 项 | 取值 | 备注 |
|---|---|---|
| 圆角 | `0 / 4 / 8 / 12 / 20 / 28`，或胶囊（= 高度的一半） | 全页 1–2 种，由母题材质决定；不许每块一个 |
| 线宽 | 1px | 只有「围挡 / 缝线」这类母题允许 2-3px |
| 字号阶 | 5–6 档，相邻档 ≥1.25 倍（如 12 / 15 / 20 / 28 / 44） | 15 和 16 并排不叫层级，叫犹豫 |
| 行高 | 正文 1.7–1.8；**中文标题（≥28px）1.3–1.4**；西文标题 1.15–1.3 | 中文 glyph 填满 em box，照搬西文 1.1 会上下粘连 |
| 字距 | 这是方言里唯一的排版质感旋钮 | **中文大标题 `0`（不要负字距）**；西文大标题 `-0.02em`～`-0.01em`；正文 `0`；小标签 `0.12em`～`0.2em`；全大写英文 ≥`0.06em` |
| 间距 | 4 的倍数；区块间 32–56，同组 4–8 | 全页同一套；C09 的断点另算 |
| 有彩色 | 1 个（最多 2 个同族） | 照片有颜色时，页面颜色退到照片后面 |
| 字体 | 标题最多两个族（一个 display + 一个正文）；数字可加等宽 | 没有 `@font-face`，只用系统字体 |

**六组可复用的字距标尺**（直接抄，不要每次现试）：

| 场景 | 字距 |
|---|---|
| 中文大标题（28–44px） | `-0.02em` 或 `0.02em` |
| 中文小节标题（20–24px） | `0.02em` |
| 正文 | `0` |
| 地址 / 时间这类长信息 | `0`，靠行高（1.7）放松 |
| 全大写英文小标（10–12px） | `0.16em`～`0.24em` |
| 数字 / 价格（等宽） | `0`，右对齐 |

**中文排版覆盖规则（v2 新增，优先于上面的通用值）**：

- 中文标题 ≥28px：行高 **1.3–1.4**，字距 **0**；44px 标题至少配 58px 行高；
- 中文正文：行高 1.7–1.8；正文 15-16px；
- 西文标题才用负字距；中文负字距会把字挤在一起，不是「紧致」；
- 全大写英文小标签必须有 ≥0.06em 字距，否则显得局促；
- 同一页混排中英文时，不要把西文的紧行高继承给中文块；
- **断行规则**：首屏说明控制在 22 字以内；超过就手动拆成两行，末行 ≥6 字，不许把词拆开（「网络」不能拆成「网 / 络」）。用两个 `<text>` 分行，不要靠自动换行赌运气。
