---
version: 2
title: "山隅面包 · 一炉火"
label: "山隅面包（示例）"
description: "一天只烤一炉的面包，和一张随时能改的到店页。"
theme: immersive
tokens:
  brand: "#e0662a"
  ink: "#f2e7da"
  paper: "#17110d"
  accent: "#f2b544"
  borderRadius: 0
---

```html card
<view class="page">
  <view class="hero">
    <image class="hero-img" src="https://wcard.value888.site/a/01M83R8PJPF7558EQG0R7X1H44" alt="刚出炉的酸面包" mode="aspectFill" />
    <view class="hero-fade"></view>
    <view class="hero-inner">
      <text class="kicker">山隅面包 · 江夏</text>
      <text class="title">一炉火</text>
      <text class="title">烤到 180 度</text>
      <text class="lead">长棍、碱水、乡村包，一天只有一炉。出炉就上架，卖完收工。</text>
      <view class="hero-actions">
        <button class="btn-primary" text="打电话预留" action="call" data-phone="13800001234" />
        <button class="btn-ghost" text="看今日出炉" action="scroll-to" target="menu" />
      </view>
    </view>
    <view class="band">
      <view class="scale">
        <view class="scale-tick"></view>
        <view class="scale-tick"></view>
        <view class="scale-tick"></view>
        <view class="scale-tick"></view>
      </view>
      <view class="band-bar"></view>
      <view class="band-fade-top"></view>
      <view class="band-fade-bot"></view>
      <view class="band-marks">
        <text class="mark">入炉 240°</text>
        <text class="mark">220°</text>
        <text class="mark">180°</text>
        <text class="mark">出炉</text>
      </view>
    </view>
  </view>

  <view class="facts">
    <view class="fact">
      <text class="fact-k">07:00</text>
      <text class="fact-v">开门</text>
    </view>
    <view class="fact fact-mid">
      <text class="fact-k">12 款</text>
      <text class="fact-v">当日现烤</text>
    </view>
    <view class="fact">
      <text class="fact-k">16 元起</text>
      <text class="fact-v">整条价格</text>
    </view>
  </view>

  <view id="menu" class="sec">
    <view class="sec-head">
      <view class="sec-rule"></view>
      <text class="sec-title">今日出炉</text>
    </view>
    <view class="menu">
      <view class="item">
        <view class="item-main">
          <text class="item-name">海盐长棍</text>
          <text class="item-note">外脆内软，麦香重，回甘明显</text>
        </view>
        <text class="item-price">18</text>
      </view>
      <view class="item item-line">
        <view class="item-main">
          <text class="item-name">黑麦碱水结</text>
          <text class="item-note">碱味干净，配咖啡或啤酒都行</text>
        </view>
        <text class="item-price">16</text>
      </view>
      <view class="item item-line">
        <view class="item-main">
          <text class="item-name">核桃乡村包</text>
          <text class="item-note">半斤一个，切片冷冻能放两周</text>
        </view>
        <text class="item-price">28</text>
      </view>
    </view>
    <text class="menu-note">每天只做一炉，卖完就收；留货请直接打电话。</text>
  </view>

  <view class="visit">
    <view class="sec-head">
      <view class="sec-rule"></view>
      <text class="sec-title">到店</text>
    </view>
    <view class="visit-addr-row">
      <text class="visit-addr">江夏区大桥新区渔牧小区 12 号铺面</text>
      <text class="visit-arrow">›</text>
      <button class="visit-hit" action="map" data-name="山隅面包" data-address="江夏区大桥新区渔牧小区 12 号铺面" />
    </view>
    <text class="visit-time">周一至周六 07:00–19:00，周日休息</text>
    <view class="visit-actions">
      <button class="btn-ghost" text="导航到店" action="map" data-name="山隅面包" data-address="江夏区大桥新区渔牧小区12号铺面" />
      <button class="btn-ghost" text="复制地址" action="copy" data-text="江夏区大桥新区渔牧小区 12 号铺面" />
    </view>
  </view>

  <view class="faq-sec">
    <view class="sec-head">
      <view class="sec-rule"></view>
      <text class="sec-title">常问的几件事</text>
    </view>
    <faq>
      <faq-item class="faq-item-first" question="可以提前留货吗？" open>
        <text class="faq-answer">可以，出炉前一小时打电话说数量和取货时间，我们给你留在柜台。</text>
      </faq-item>
      <faq-item question="面包买多了怎么存？" open>
        <text class="faq-answer">切片装袋冷冻，吃之前喷点水，180 度回烤 5 分钟，和刚出炉差不多。</text>
      </faq-item>
    </faq>
  </view>

  <view class="footer">
    <text class="footer-name">山隅面包</text>
    <text class="footer-note">示例页面，由厚雪卡片技能生成；改价格、换活动不用重印</text>
  </view>
</view>
```
