# 高定多原型组件积木库（422-Safe）

> **不要让所有行业都长成同一套“压字首屏 + 三列条 + 7:5 + 深色带”！**
> 先根据行业物理载体选定版式原型（见 `SKILL.md` 7 大原型路由），再从下方挑选对应原型的首屏与模块积木。所有积木均已符合 `page-dialect.md` 与 `card-lint --design-strict`（`solid / dashed / dotted / double` 边框、直角实色硬阴影均在白名单内）。

---

## 0. 多原型差异化首屏与核心积木（打破画报单一模板）

### 0A. 画框标本留白首屏（`framed-specimen`：茶室 / 咖啡豆单 / 农产 / 暗房摄影 / 请柬）
不做满幅压字图，用大面积素纸留白 + 细线画框 + 方形朱砂印章 + 底部编号图签建立器物与档案感：

```html card
<view class="spec-head safe-top">
  <view class="spec-bar">
    <text class="spec-meta">NO.04 / 谷雨茶席</text>
    <text class="spec-seal">茶</text>
  </view>
  <view class="spec-frame">
    <image class="spec-img" src="https://wcard.value888.site/a/..." alt="器物实拍" mode="aspectFill" preview />
    <view class="spec-caption">
      <text class="spec-cap-k">FIG.01 岩茶盖碗席</text>
      <text class="spec-cap-v">武夷正岩 · 炭焙</text>
    </view>
  </view>
  <text class="spec-title">一席一泡，慢喝半日</text>
  <text class="spec-lead">每日仅设六席，现冲武夷岩茶与单丛，附手工茶点两味。</text>
</view>
```

```css
.spec-head { padding: 24px 24px 36px 24px; }
.spec-bar { display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.spec-meta { font-family: var(--mono); font-size: 12px; line-height: 18px; letter-spacing: 0.12em; color: var(--muted); }
.spec-seal { display: block; padding: 3px 6px; border: 1px solid var(--token-accent); color: var(--token-accent); font-family: var(--serif); font-size: 12px; line-height: 16px; font-weight: 600; }
.spec-frame { margin-top: 24px; padding: 10px; border: 1px solid var(--line); background: var(--surface); }
.spec-img { display: block; width: 100%; height: 240px; }
.spec-caption { display: flex; justify-content: space-between; padding-top: 10px; }
.spec-cap-k { font-family: var(--mono); font-size: 12px; line-height: 18px; color: var(--muted); }
.spec-cap-v { font-size: 12px; line-height: 18px; color: var(--token-ink); }
.spec-title { display: block; margin-top: 28px; font-family: var(--serif); font-size: 36px; line-height: 48px; font-weight: 600; color: var(--token-ink); }
.spec-lead { display: block; margin-top: 10px; font-size: 15px; line-height: 26px; color: var(--muted); }
```

### 0B. 双线牌匾首屏 + 虚线引导点菜单（`wooden-menu-ledger`：面馆 / 居酒屋 / 烧烤 / 私房菜）
用 `border: 3px double` 牌匾框与菜名—虚线—价格右对齐的账本排法，直奔点菜，不套画报三列条与深色宣言带：

```html card
<view class="plaque-wrap safe-top">
  <view class="plaque">
    <text class="plaque-kicker">炭火现烤 · 17:30–02:00</text>
    <text class="plaque-title">老街炭炉烧鸟</text>
    <text class="plaque-sub">每日鲜串不隔夜 · 吧台十二席</text>
  </view>
</view>

<view class="ledger">
  <view class="ledger-head">
    <text class="ledger-cat">招牌炭烤</text>
    <text class="ledger-note">两串起烤</text>
  </view>
  <view class="ledger-row">
    <text class="ledger-name">提灯（限量）</text>
    <view class="ledger-dots"></view>
    <text class="ledger-price">¥22</text>
  </view>
  <view class="ledger-row">
    <text class="ledger-name">京葱鸡腿肉</text>
    <view class="ledger-dots"></view>
    <text class="ledger-price">¥14</text>
  </view>
</view>
```

```css
.plaque-wrap { padding: 24px 20px 12px 20px; }
.plaque { padding: 24px 18px; border: 3px double var(--token-accent); text-align: center; background: var(--surface); }
.plaque-kicker { display: block; font-family: var(--mono); font-size: 12px; line-height: 18px; letter-spacing: 0.12em; color: var(--token-accent); }
.plaque-title { display: block; margin-top: 10px; font-family: var(--serif); font-size: 40px; line-height: 52px; font-weight: 600; color: var(--token-ink); }
.plaque-sub { display: block; margin-top: 8px; font-size: 15px; line-height: 22px; color: var(--muted); }
.ledger { padding: 28px 20px 0 20px; }
.ledger-head { display: flex; align-items: baseline; justify-content: space-between; padding-bottom: 10px; border-bottom: 2px solid var(--token-ink); }
.ledger-cat { font-family: var(--serif); font-size: 20px; line-height: 28px; font-weight: 600; color: var(--token-ink); }
.ledger-note { font-size: 12px; line-height: 18px; color: var(--muted); }
.ledger-row { display: flex; align-items: baseline; padding: 14px 0; border-bottom: 1px solid var(--line); }
.ledger-name { flex: none; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--token-ink); }
.ledger-dots { flex: 1; height: 1px; margin: 0 12px; border-bottom: 1px dotted var(--muted); }
.ledger-price { flex: none; font-family: var(--mono); font-size: 17px; line-height: 24px; font-weight: 700; color: var(--token-accent); }
```

### 0C. 粗野撞色大字海报首屏 + 硬阴影格（`brutalist-poster`：健身 / 拳馆 / 街舞 / 潮牌）
上半直接用 `52–56px` 超大无衬线标题 + 高对比色块标 + 直角 `2px solid` 描边与实色硬阴影（`4px 4px 0`），彻底跳出温柔文艺风：

```html card
<view class="poster-hero safe-top">
  <view class="poster-ticker">
    <text class="poster-tag">ROUND 01 / 每日开练</text>
    <text class="poster-code">06:30–22:30</text>
  </view>
  <text class="poster-h1">45 分钟</text>
  <text class="poster-h1">把汗流透</text>
  <view class="poster-stats">
    <view class="poster-cell">
      <text class="poster-num">12</text>
      <text class="poster-lbl">每班上限人数</text>
    </view>
    <view class="poster-cell poster-cell-accent">
      <text class="poster-num poster-num-dark">¥59</text>
      <text class="poster-lbl poster-lbl-dark">首次体验课</text>
    </view>
  </view>
  <button class="poster-cta" text="立即预约首次体验" action="call" data-phone="13800000000" />
</view>
```

```css
.poster-hero { padding: 20px 20px 32px 20px; border-bottom: 2px solid var(--token-ink); }
.poster-ticker { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--token-brand); color: var(--cta-ink); }
.poster-tag { font-family: var(--mono); font-size: 12px; line-height: 18px; font-weight: 700; letter-spacing: 0.08em; color: var(--cta-ink); }
.poster-code { font-family: var(--mono); font-size: 12px; line-height: 18px; font-weight: 700; color: var(--cta-ink); }
.poster-h1 { display: block; margin-top: 12px; font-size: 52px; line-height: 62px; font-weight: 700; color: var(--token-ink); }
.poster-stats { display: flex; gap: 12px; margin-top: 24px; }
.poster-cell { flex: 1; padding: 16px; border: 2px solid var(--token-ink); background: var(--surface); }
.poster-cell-accent { background: var(--token-brand); border-color: var(--token-brand); }
.poster-num { display: block; font-family: var(--mono); font-size: 32px; line-height: 38px; font-weight: 700; color: var(--token-ink); }
.poster-lbl { display: block; margin-top: 4px; font-size: 12px; line-height: 18px; color: var(--muted); }
.poster-num-dark { color: var(--cta-ink); }
.poster-lbl-dark { color: var(--cta-ink); }
.poster-cta { display: flex; align-items: center; justify-content: center; width: 100%; height: 50px; margin-top: 20px; border: 2px solid var(--token-ink); border-radius: 0; background: var(--token-brand); color: var(--cta-ink); font-size: 16px; font-weight: 700; box-shadow: 4px 4px 0 var(--token-ink); }
```

### 0D. 实体票根撕口卡 + 瑞士巨型序号头（`ticket-pass` / `swiss-index-bento`）
演出/市集用带双侧半圆缺口与 `dashed` 撕口的票根卡；建筑/诊所/招聘用 `48px` 等宽章节号 `01` 拉开瑞士网格秩序：

```html card
<view class="ticket-wrap">
  <view class="ticket">
    <view class="ticket-top">
      <text class="ticket-date">NOV 29</text>
      <text class="ticket-time">SAT 20:00 OPEN</text>
    </view>
    <view class="ticket-tear">
      <view class="notch-l"></view>
      <view class="tear-line"></view>
      <view class="notch-r"></view>
    </view>
    <view class="ticket-bot">
      <text class="ticket-venue">VOX LIVEHOUSE · 光谷鲁磨路</text>
      <text class="ticket-price">预售 ¥90 / 现场 ¥120</text>
    </view>
  </view>
</view>
```

```css
.ticket-wrap { padding: 0 20px; }
.ticket { position: relative; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.ticket-top { padding: 22px 20px 18px 20px; }
.ticket-date { display: block; font-family: var(--mono); font-size: 44px; line-height: 50px; font-weight: 700; color: var(--token-brand); }
.ticket-time { display: block; margin-top: 4px; font-family: var(--mono); font-size: 12px; line-height: 18px; letter-spacing: 0.12em; color: var(--muted); }
.ticket-tear { position: relative; display: flex; align-items: center; height: 20px; }
.notch-l { width: 20px; height: 20px; margin-left: -10px; border-radius: 100px; background: var(--token-paper); }
.tear-line { flex: 1; height: 1px; border-top: 1px dashed var(--line); }
.notch-r { width: 20px; height: 20px; margin-right: -10px; border-radius: 100px; background: var(--token-paper); }
.ticket-bot { padding: 16px 20px 22px 20px; }
.ticket-venue { display: block; font-size: 16px; line-height: 24px; font-weight: 700; color: var(--token-ink); }
.ticket-price { display: block; margin-top: 6px; font-family: var(--mono); font-size: 15px; line-height: 22px; color: var(--token-accent); }
```

---

## 1. 全幅沉浸首屏 + 顶部细线眉标 + 暗部一体按钮（仅限 `editorial-magazine` 原型）

优先把按钮融进首屏底部渐变暗部（不再用 `-40px` 白框浮卡把画面腰斩）。记住 `theme: immersive` 写在 frontmatter，`.hero-top` 带 `safe-top capsule-gutter` 且不写 `padding` 简写。

```html card
<view class="hero">
  <image class="hero-img" src="https://wcard.value888.site/a/..." alt="主视觉实拍" mode="aspectFill" />
  <view class="hero-shade"></view>
  <view class="hero-top safe-top capsule-gutter">
    <view class="hero-top-inner">
      <view class="eyebrow-bar">
        <text class="eyebrow-text">品牌名 / 所在片区</text>
      </view>
    </view>
  </view>
  <view class="hero-copy">
    <text class="hero-kicker">核心品类副标</text>
    <text class="hero-title">第一行主标题</text>
    <text class="hero-title">第二行收口句</text>
    <text class="hero-sub">一句具体可验证的事实说明，控制在一行以内</text>
    <view class="hero-actions no-tabs">
      <button class="btn-hero-main" text="加微信选款" action="copy" data-text="wechat-id" />
      <button class="btn-hero-line" text="致电预约" action="call" data-phone="13800000000" />
    </view>
  </view>
</view>
```

```css
.hero { position: relative; width: 100%; height: 520px; background: #18211b; overflow: hidden; }
.hero-img { display: block; width: 100%; height: 520px; }
.hero-shade {
  position: absolute; top: 0; right: 0; bottom: 0; left: 0;
  background: linear-gradient(180deg, rgba(20, 28, 22, 0.46) 0%, rgba(20, 28, 22, 0.10) 28%, rgba(20, 28, 22, 0.56) 48%, rgba(20, 28, 22, 0.88) 72%, rgba(20, 28, 22, 0.97) 100%);
}
.hero-top { position: absolute; top: 0; right: 0; left: 0; z-index: 3; }
.hero-top-inner { padding: 10px 20px 0 20px; }
.eyebrow-bar { display: inline-block; padding-bottom: 6px; border-bottom: 1px solid rgba(255, 255, 255, 0.34); }
.eyebrow-text { display: block; font-size: 12px; line-height: 18px; letter-spacing: 0.10em; color: rgba(255, 255, 255, 0.88); }
.hero-copy { position: absolute; right: 20px; bottom: 28px; left: 20px; z-index: 2; }
.hero-kicker { display: block; margin-bottom: 8px; font-size: 12px; line-height: 18px; letter-spacing: 0.14em; color: var(--forest-gold); }
.hero-title { display: block; font-family: var(--serif); font-size: 36px; line-height: 48px; font-weight: 600; letter-spacing: 0; color: #ffffff; }
.hero-sub { display: block; margin-top: 10px; font-size: 15px; line-height: 24px; color: rgba(255, 255, 255, 0.86); }
.hero-actions { display: flex; gap: 10px; margin-top: 22px; }
.btn-hero-main { display: flex; flex: 2; align-items: center; justify-content: center; height: 46px; border: none; border-radius: 100px; background: #f3efe6; color: #1c211e; font-size: 15px; font-weight: 600; }
.btn-hero-line { display: flex; flex: 1; align-items: center; justify-content: center; height: 46px; border: 1px solid rgba(243, 239, 230, 0.42); border-radius: 100px; background: rgba(24, 33, 27, 0.42); color: #ffffff; font-size: 15px; font-weight: 500; }
```

---

## 2. 极细三列刊物指标带（无白框，直铺画布）

```html card
<view class="strip">
  <view class="strip-cell">
    <text class="strip-k">09:30–20:30</text>
    <text class="strip-v">每日营业接单</text>
  </view>
  <view class="strip-cell strip-mid">
    <text class="strip-k">2 小时</text>
    <text class="strip-v">同城专人送达</text>
  </view>
  <view class="strip-cell">
    <text class="strip-k">先看实拍</text>
    <text class="strip-v">满意后再配送</text>
  </view>
</view>
```

```css
.strip { display: flex; border-bottom: 1px solid var(--line); }
.strip-cell { flex: 1; min-width: 0; padding: 18px 12px; text-align: center; }
.strip-mid { border-left: 1px solid var(--line); border-right: 1px solid var(--line); }
.strip-k { display: block; font-family: var(--mono); font-size: 15px; line-height: 22px; font-weight: 700; color: var(--token-ink); }
.strip-v { display: block; margin-top: 2px; font-size: 12px; line-height: 18px; color: var(--muted); }
```

---

## 3. 大画幅主打图 + `7:5` 不对称图文分栏（替代 84px 小方图）

好摄影图要做主角，不要缩成小方图塞进白色边框盒里，也不要挂多余灰底药丸标签：

```html card
<view class="feature-wide">
  <image class="feature-wide-img" src="https://wcard.value888.site/a/..." alt="主打产品" mode="aspectFill" preview />
  <view class="feature-wide-meta">
    <view class="meta-row">
      <text class="item-name">海盐脆皮长棍</text>
      <text class="item-price">¥18</text>
    </view>
    <text class="item-desc">低温慢发酵 18 小时，外皮薄脆，配黄油或浓汤正好。</text>
  </view>
</view>

<view class="split-block">
  <view class="split-grid">
    <image class="split-img" src="https://wcard.value888.site/a/..." alt="推荐产品" mode="aspectFill" preview />
    <view class="split-info">
      <text class="split-tag">主理人推荐</text>
      <text class="item-name">核桃黑麦乡村包</text>
      <text class="item-price split-price">¥28</text>
      <text class="item-desc">半斤整只可代切片，冷冻保存能放两周。</text>
    </view>
  </view>
</view>
```

```css
.feature-wide { padding: 0 20px; }
.feature-wide-img { display: block; width: 100%; height: 260px; border-radius: 6px; }
.feature-wide-meta { padding-top: 14px; padding-bottom: 24px; border-bottom: 1px solid var(--line); }
.meta-row { display: flex; align-items: baseline; justify-content: space-between; }
.item-name { font-family: var(--serif); font-size: 18px; line-height: 26px; font-weight: 600; color: var(--token-ink); }
.item-price { font-family: var(--mono); font-size: 18px; line-height: 26px; font-weight: 700; color: var(--token-accent); white-space: nowrap; }
.item-desc { display: block; margin-top: 6px; font-size: 15px; line-height: 24px; color: var(--muted); }
.split-block { padding: 24px 20px 0 20px; }
.split-grid { display: grid; grid-template-columns: 7fr 5fr; gap: 16px; align-items: center; }
.split-img { display: block; width: 100%; height: 220px; border-radius: 6px; }
.split-info { min-width: 0; }
.split-tag { display: block; margin-bottom: 6px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--token-brand); }
.split-price { display: block; margin-top: 4px; }
```

---

## 4. 通栏深色宣言翻页带（打破浅底疲劳）

长页面中段插入一整幅深色通栏色带，配衬线引语和 `1px` 细线服务条目，瞬间拉开杂志装帧节奏：

```html card
<view class="manifesto">
  <text class="manifesto-kicker">主理原则</text>
  <text class="manifesto-quote">「每一炉只用当日鲜磨粉，不卖隔夜库存。」</text>
  <view class="manifesto-list">
    <view class="manifesto-row">
      <text class="manifesto-label">现烤现出</text>
      <text class="manifesto-val">上午十点半与午后两点分两批上架</text>
    </view>
    <view class="manifesto-row manifesto-line">
      <text class="manifesto-label">提前留货</text>
      <text class="manifesto-val">出炉前一小时打电话可直接留在柜台</text>
    </view>
  </view>
</view>
```

```css
.manifesto { margin-top: 56px; padding: 48px 20px; background: var(--forest); color: var(--forest-ink); }
.manifesto-kicker { display: block; font-size: 12px; line-height: 18px; letter-spacing: 0.14em; color: var(--forest-gold); }
.manifesto-quote { display: block; margin-top: 12px; font-family: var(--serif); font-size: 24px; line-height: 36px; font-weight: 600; color: var(--forest-ink); }
.manifesto-list { margin-top: 28px; border-top: 1px solid var(--forest-line); }
.manifesto-row { display: flex; align-items: baseline; padding: 14px 0; }
.manifesto-line { border-top: 1px solid var(--forest-line); }
.manifesto-label { flex: none; width: 84px; font-size: 15px; line-height: 24px; font-weight: 600; color: var(--forest-gold); }
.manifesto-val { flex: 1; min-width: 0; font-size: 15px; line-height: 24px; color: var(--forest-muted); }
```

---

## 5. 极简细线到店热区（文档流稳定写法，无多余白盒）

```html card
<view class="visit-block">
  <view class="visit-row">
    <view class="visit-inner">
      <view class="visit-text-wrap">
        <text class="visit-label">门店地址（点击打开高德地图）</text>
        <text class="visit-addr">江岸区黄陂路 24 号一楼临街铺面</text>
      </view>
      <text class="visit-arrow">›</text>
    </view>
    <button class="visit-hit" action="map" data-name="门店名称" data-address="江岸区黄陂路24号" />
  </view>
  <view class="visit-actions">
    <button class="btn-primary" text="打电话预留" action="call" data-phone="13800000000" />
    <button class="btn-ghost" text="连店内 WiFi" action="wifi" data-ssid="guest" data-password="pass2026" />
  </view>
</view>
```

```css
.visit-block { padding: 0 20px; }
.visit-row { position: relative; height: 70px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); overflow: hidden; }
.visit-inner { display: flex; align-items: center; justify-content: space-between; height: 70px; }
.visit-text-wrap { flex: 1; min-width: 0; padding-right: 12px; }
.visit-label { display: block; font-size: 12px; line-height: 18px; color: var(--muted); }
.visit-addr { display: block; margin-top: 2px; font-size: 15px; line-height: 22px; font-weight: 600; color: var(--token-ink); }
.visit-arrow { flex: none; font-size: 24px; line-height: 24px; color: var(--token-brand); }
.visit-hit { display: block; width: 100%; height: 70px; margin-top: -70px; border: none; background: transparent; opacity: 0; }
.visit-actions { display: flex; gap: 10px; margin-top: 20px; }
```

---

## 6. 折叠 FAQ（务必按小程序文档流右对齐写法：`margin-left: auto` + `.faq-q` 负 `margin-top`）

> 微信小程序宿主 `faq.js` 会给 `.faq-chevron` 追加 `position: relative`，千万**不要**给 `.faq-chevron` 写 `position: absolute`（否则在小程序里会掉回问题左侧上方）。用文档流 `margin-left: auto` 靠右 + `.faq-q` 负 `margin-top` 叠合最稳。

```css
.faq { border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.faq-item { position: relative; border-top: 1px solid var(--line); }
.faq-item-first { border-top-width: 0; }
.faq-chevron { display: flex; width: 24px; height: 60px; align-items: center; justify-content: center; margin-left: auto; transform: rotate(0deg); transition: transform 360ms cubic-bezier(0.22, 0.61, 0.36, 1); }
.faq-chevron-icon { display: block; width: 0; height: 0; overflow: hidden; font-size: 1px; line-height: 0; color: transparent; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 7px solid var(--token-brand); }
.faq-q { display: flex; align-items: center; position: relative; z-index: 2; width: 100%; box-sizing: border-box; min-height: 60px; margin: -60px 0 0 0; padding: 18px 36px 18px 0; border: none; background: transparent; text-align: left; font-size: 15px; line-height: 24px; font-weight: 600; color: var(--token-ink); }
.faq-a { max-height: 0; overflow: hidden; opacity: 0; transition: max-height 360ms cubic-bezier(0.22, 0.61, 0.36, 1), opacity 220ms ease-out; }
.faq-a.is-open { max-height: 160px; opacity: 1; }
.faq-a-inner { padding-bottom: 18px; }
.faq-answer { display: block; font-size: 15px; line-height: 25px; color: var(--muted); }
.faq-hit-a { display: block; width: 100%; height: 72px; margin-top: -72px; border: none; background: transparent; opacity: 0; }
```

---

## 7. 指标类 Bento 2+1 网格（仅用于 `showcase` 等结构化卖点区）

> 注意不要全页连着放超过 5 个圆角卡片，否则失去呼吸感。

```css
.bento { padding: 0 20px; }
.bento-hero { padding: 20px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); }
.bento-pair { display: flex; gap: 10px; margin-top: 10px; }
.bento-card { flex: 1; min-width: 0; padding: 18px 16px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); }
.bento-card-warm { background: var(--warm-tint); border-color: transparent; }
```

---

## 8. 无图高颜值纯排版首屏（没照片时兜底）

```html card
<view class="hero safe-top">
  <view class="hero-geo">
    <view class="geo-ring"></view>
    <view class="geo-line"></view>
  </view>
  <view class="hero-inner">
    <view class="hero-badge">
      <text class="hero-badge-text">武汉本地 / 商业空间设计</text>
    </view>
    <text class="hero-title">把老铺面改造成</text>
    <text class="hero-title">好拍又好用的店</text>
    <text class="hero-lead">专做 30 到 120 平米餐饮与买手店，动线与施工图一次给齐。</text>
  </view>
</view>
```

```css
.hero { position: relative; padding-left: 20px; padding-right: 20px; padding-bottom: 36px; background: #101924; color: #f3f5f8; overflow: hidden; }
.hero-geo { position: absolute; top: 0; right: 0; width: 180px; height: 180px; }
.geo-ring { position: absolute; top: -36px; right: -36px; width: 160px; height: 160px; border-radius: 100px; border: 1px solid rgba(255, 255, 255, 0.14); }
.geo-line { position: absolute; top: 44px; right: 20px; width: 64px; height: 1px; background: rgba(255, 255, 255, 0.22); }
.hero-inner { position: relative; z-index: 2; padding-top: 32px; }
.hero-title { display: block; margin-top: 12px; font-size: 36px; line-height: 48px; font-weight: 700; color: #ffffff; }
```
