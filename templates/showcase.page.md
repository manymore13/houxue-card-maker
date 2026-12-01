---
version: 2
title: "岸线空间 · 商业空间设计"
label: "品牌展示（种子）"
description: "小型门店与工作室改造方案、标准周期与费用区间一目了然。"
theme: immersive
tokens:
  brand: "#1b5e91"
  ink: "#141d29"
  paper: "#f3f5f8"
  accent: "#a84410"
  borderRadius: 16
---

```html card
<view class="page">
  <view class="hero safe-top">
    <view class="hero-geo">
      <view class="geo-ring"></view>
      <view class="geo-line"></view>
    </view>
    <view class="hero-inner">
      <view class="hero-badge">
        <text class="hero-badge-text">武汉本地 / 小型商业空间</text>
      </view>
      <text class="hero-title">把老铺面改造成</text>
      <text class="hero-title">好拍又好用的店</text>
      <text class="hero-lead">专做 30 到 120 平米餐饮与买手店，动线、灯光与施工图一次给齐。</text>
      <view class="hero-actions no-tabs">
        <button class="btn-primary" text="复制微信约看场地" action="copy" data-text="anxian-design" />
        <button class="btn-ghost-dark" text="看服务与报价" action="scroll-to" target="sec-scope" />
      </view>
    </view>
  </view>

  <view class="nav">
    <button class="nav-btn" text="服务范围" action="scroll-to" target="sec-scope" />
    <button class="nav-btn" text="合作流程" action="scroll-to" target="sec-flow" />
    <button class="nav-btn" text="联系到访" action="scroll-to" target="sec-contact" />
  </view>

  <view id="sec-scope" class="sec">
    <view class="sec-head">
      <text class="sec-title">核心服务模块</text>
      <text class="sec-desc">按平方与设计深度透明计费，不捆绑施工队</text>
    </view>
    <view class="bento">
      <view class="bento-hero">
        <view class="bento-top">
          <text class="bento-k">全案改造</text>
          <text class="bento-price">¥280 / 平米</text>
        </view>
        <text class="bento-main">动线规划 / 灯光照度 / 全套施工图</text>
        <text class="bento-sub">含开工前 2 次现场交底与软装选品清单</text>
      </view>
      <view class="bento-pair">
        <view class="bento-card">
          <text class="bento-num">14 天</text>
          <text class="bento-label">出全套可施工图纸</text>
        </view>
        <view class="bento-card bento-card-warm">
          <text class="bento-num">30–120 ㎡</text>
          <text class="bento-label">最擅长的店铺面积</text>
        </view>
      </view>
    </view>
  </view>

  <view id="sec-flow" class="sec-break">
    <view class="sec-head">
      <text class="sec-title">三步交付节奏</text>
      <text class="sec-desc">每一阶段确认后再付下一笔</text>
    </view>
    <view class="steps">
      <view class="step-card">
        <view class="step-badge">
          <text class="step-no">阶段一</text>
        </view>
        <view class="step-body">
          <text class="step-name">免费上门量房与预算评估</text>
          <text class="step-desc">带红外测距仪现场核对排烟、上下水与承重墙。</text>
        </view>
      </view>
      <view class="step-card">
        <view class="step-badge">
          <text class="step-no">阶段二</text>
        </view>
        <view class="step-body">
          <text class="step-name">平面动线与立面材质定稿</text>
          <text class="step-desc">先定吧台效率与座位间距，再配真实材料小样。</text>
        </view>
      </view>
      <view class="step-card step-card-last">
        <view class="step-badge">
          <text class="step-no">阶段三</text>
        </view>
        <view class="step-body">
          <text class="step-name">施工图交付与现场交底</text>
          <text class="step-desc">标注每一盏射灯瓦数和色温，施工队拿图就能干。</text>
        </view>
      </view>
    </view>
  </view>

  <view id="sec-contact" class="sec">
    <view class="sec-head">
      <text class="sec-title">预约沟通与到访地址</text>
    </view>
    <view class="contact-box">
      <view class="visit-row">
        <view class="visit-inner">
          <view class="visit-text-wrap">
            <text class="visit-k">工作室地址（点击导航）</text>
            <text class="visit-addr">江岸区沿江大道黎黄陂路 18 号 2 楼</text>
          </view>
          <text class="visit-arrow">›</text>
        </view>
        <button class="visit-hit" action="map" data-name="岸线空间设计" data-address="江岸区沿江大道黎黄陂路18号" />
      </view>
      <view class="contact-btns">
        <button class="btn-primary" text="打电话聊铺面" action="call" data-phone="13800000000" />
        <button class="btn-ghost-light" text="复制微信号" action="copy" data-text="anxian-design" />
      </view>
    </view>
  </view>

  <view class="footer">
    <text class="footer-name">岸线空间设计</text>
    <text class="footer-note">周一至周六 10:00–19:00（量房请提前一天预约）</text>
  </view>
</view>
```
