---
version: 2
title: "青龙山 · 旧路导览"
label: "山径导览（种子）"
description: "一条 4.2 公里的旧路，三个歇脚点。"
theme: immersive
tokens:
  brand: "#1f4a3c"
  ink: "#1c2620"
  paper: "#f2f4ef"
  accent: "#a84410"
  borderRadius: 6
---

```html card
<view class="page">
  <view class="hero">
    <image class="hero-img" src="https://wcard.value888.site/a/01M83R7QPVKQ3T1D38KGD58N4H" alt="竹林里的旧石阶" mode="aspectFill" />
    <view class="hero-shade"></view>
    <view class="hero-top safe-top capsule-gutter">
      <view class="hero-top-inner">
        <view class="eyebrow-bar">
          <text class="eyebrow-text">青龙山 / 江夏徒步线</text>
        </view>
      </view>
    </view>
    <view class="hero-copy">
      <text class="hero-kicker">全 程 4.2 公 里</text>
      <text class="hero-title">上山，走旧路</text>
      <text class="hero-sub">穿过竹林石阶走两个半小时，去山脊看场日落</text>
      <view class="hero-actions no-tabs">
        <button class="btn-hero-main" text="导航到步道入口" action="map" data-name="青龙山步道入口" data-address="江夏区青龙路尽头青龙山步道入口" />
        <button class="btn-hero-line" text="看路线" action="scroll-to" target="route" />
      </view>
    </view>
  </view>

  <view class="strip">
    <view class="strip-cell">
      <text class="strip-k">4.2 km</text>
      <text class="strip-v">单程总距离</text>
    </view>
    <view class="strip-cell strip-mid">
      <text class="strip-k">2.5 小时</text>
      <text class="strip-v">常规徒步用时</text>
    </view>
    <view class="strip-cell">
      <text class="strip-k">3 处点位</text>
      <text class="strip-v">中途歇脚补水</text>
    </view>
  </view>

  <view id="route" class="sec">
    <view class="sec-head">
      <text class="sec-no">01 / 路线与歇脚点</text>
      <text class="sec-title">按行进公里数拆成三段</text>
      <text class="sec-desc">一路林荫石阶为主，新手也能从容走完</text>
    </view>

    <view class="route-list">
      <view class="stop">
        <view class="stop-km">
          <text class="stop-km-text">0.0 km</text>
        </view>
        <view class="stop-body">
          <text class="stop-name">山口旧门</text>
          <text class="stop-note">石阶起点，入口旁有公厕与补水点。</text>
        </view>
      </view>
      <view class="stop stop-line">
        <view class="stop-km">
          <text class="stop-km-text">1.8 km</text>
        </view>
        <view class="stop-body">
          <text class="stop-name">半山亭</text>
          <text class="stop-note">有石凳和山泉，适合第一次歇脚补水。</text>
        </view>
      </view>
      <view class="stop stop-line">
        <view class="stop-km stop-km-end">
          <text class="stop-km-text stop-km-end-text">4.2 km</text>
        </view>
        <view class="stop-body">
          <text class="stop-name">山脊口观景台</text>
          <text class="stop-note">视野开阔，建议日落前 40 分钟到达。</text>
        </view>
      </view>
    </view>

    <view class="split-block">
      <view class="split-grid">
        <image class="split-img" src="https://wcard.value888.site/a/01M83R7QPVKQ3T1D38KGD58N4H" alt="林荫竹海石阶" mode="aspectFill" preview />
        <view class="split-info">
          <text class="split-tag">前 800 米风貌</text>
          <text class="item-name">雨后老青石阶</text>
          <text class="item-desc">竹荫遮去大半日光，青石带微苔，雨天建议防滑。</text>
        </view>
      </view>
    </view>
  </view>

  <view class="manifesto">
    <text class="manifesto-kicker">山径贴士</text>
    <text class="manifesto-quote">「最后 600 米山脊段没有树荫，晴天备足饮水，四点后上山带头灯。」</text>
    <view class="manifesto-list">
      <view class="manifesto-row">
        <text class="manifesto-label">开放时间</text>
        <text class="manifesto-val">全天免费开放 06:00–18:00</text>
      </view>
      <view class="manifesto-row manifesto-line">
        <text class="manifesto-label">公共交通</text>
        <text class="manifesto-val">公交 903 路到「青龙山站」后步行 8 分钟</text>
      </view>
      <view class="manifesto-row manifesto-line">
        <text class="manifesto-label">管理值守</text>
        <text class="manifesto-val">山口值班与求助电话 13800000000</text>
      </view>
    </view>
  </view>

  <view class="sec-break">
    <view class="sec-head">
      <text class="sec-no">02 / 抵达山口</text>
      <text class="sec-title">导航到入口石牌坊</text>
    </view>
    <view class="visit-block">
      <view class="visit-row">
        <view class="visit-inner">
          <view class="visit-text-wrap">
            <text class="visit-label">入口定位（点击直接拉起地图）</text>
            <text class="visit-addr">江夏区青龙路尽头青龙山步道入口</text>
          </view>
          <text class="visit-arrow">›</text>
        </view>
        <button class="visit-hit" action="map" data-name="青龙山步道入口" data-address="江夏区青龙路尽头青龙山步道入口" />
      </view>
      <view class="visit-actions">
        <button class="btn-primary" text="开始导航" action="map" data-name="青龙山步道入口" data-address="江夏区青龙路尽头青龙山步道入口" />
        <button class="btn-ghost" text="复制地址" action="copy" data-text="江夏区青龙路尽头青龙山步道入口" />
      </view>
    </view>
  </view>

  <view class="footer">
    <text class="footer-name">青龙山步道</text>
    <text class="footer-note">免费开放 06:00–18:00（雨天石阶较滑注意脚下）</text>
  </view>
</view>
```
