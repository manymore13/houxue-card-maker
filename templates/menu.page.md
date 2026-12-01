---
version: 2
title: "炭火食堂 · 今日菜单"
label: "炭火食堂（种子）"
description: "每天 18:00 起炭，卖完收工。"
theme: immersive
tokens:
  brand: "#e4572e"
  ink: "#f4ead9"
  paper: "#12100e"
  accent: "#f0b429"
  borderRadius: 14
---

```html card
<view class="page">
  <view class="hero">
    <image class="hero-img" src="https://wcard.value888.site/a/01M83R506AK516MYVTQ0YCGR8H" alt="炭火上的烤串" mode="aspectFill" />
    <view class="hero-shade"></view>
    <view class="hero-top safe-top capsule-gutter">
      <view class="hero-top-inner">
        <view class="hero-pill">
          <text class="hero-pill-text">江夏区 / 晚市 18:00 起炭</text>
        </view>
      </view>
    </view>
    <view class="hero-copy">
      <text class="title">炭火起</text>
      <text class="title">今晚六点见</text>
      <text class="lead">每天只起一炉炭，32 款现穿现烤，卖完收工。</text>
      <view class="hero-actions no-tabs">
        <button class="btn-primary" text="打电话留位" action="call" data-phone="13800000000" />
        <button class="btn-ghost" text="看今日菜单" action="scroll-to" target="menu" />
      </view>
    </view>
  </view>

  <view class="sec">
    <view class="sec-head">
      <text class="sec-title">今夜必点</text>
      <text class="sec-desc">点击图片可放大查看</text>
    </view>
    <view class="featured-grid">
      <view class="feat-card">
        <image class="feat-img" src="https://wcard.value888.site/a/01M83R506AK516MYVTQ0YCGR8H" alt="炭烤鸡腿肉" mode="aspectFill" preview />
        <view class="feat-shade"></view>
        <view class="feat-info">
          <text class="feat-tag">招牌</text>
          <text class="feat-name">炭烤鸡腿肉</text>
          <text class="feat-price">¥12 / 串</text>
        </view>
      </view>
      <view class="feat-card">
        <image class="feat-img" src="https://wcard.value888.site/a/01M83R506AK516MYVTQ0YCGR8H" alt="厚切牛舌" mode="aspectFill" preview />
        <view class="feat-shade"></view>
        <view class="feat-info">
          <text class="feat-tag">限量</text>
          <text class="feat-name">厚切牛舌</text>
          <text class="feat-price">¥28 / 份</text>
        </view>
      </view>
    </view>
  </view>

  <view id="menu" class="sec-break">
    <view class="sec-head">
      <text class="sec-title">今日单品价目</text>
      <text class="sec-desc">菜单随每日进货微调，整晚现烤</text>
    </view>
    <view class="menu-wrap">
      <view class="menu-card">
        <view class="item">
          <view class="item-main">
            <text class="item-name">炭烤鸡腿肉（带皮海盐）</text>
            <text class="item-note">外焦里嫩，只撒海盐提鲜</text>
          </view>
          <text class="item-price">¥12</text>
        </view>
        <view class="item item-line">
          <view class="item-main">
            <text class="item-name">厚切牛舌</text>
            <text class="item-note">每日限量，烤到七分熟切片</text>
          </view>
          <text class="item-price">¥28</text>
        </view>
        <view class="item item-line">
          <view class="item-main">
            <text class="item-name">整条烤青花鱼</text>
            <text class="item-note">配现磨白萝卜泥与柠檬</text>
          </view>
          <text class="item-price">¥32</text>
        </view>
        <view class="item item-line">
          <view class="item-main">
            <text class="item-name">盐烤大葱鸡肉串</text>
            <text class="item-note">鲜甜京葱夹嫩腿肉</text>
          </view>
          <text class="item-price">¥14</text>
        </view>
      </view>
    </view>
  </view>

  <view class="sec">
    <view class="sec-head">
      <text class="sec-title">到店指引</text>
    </view>
    <view class="visit-wrap">
      <view class="visit-row">
        <view class="visit-inner">
          <view class="visit-text-wrap">
            <text class="visit-k">江夏区大桥新区渔牧小区 12 号铺面</text>
            <text class="visit-sub">周一至周六 18:00–23:30 营业</text>
          </view>
          <text class="visit-arrow">›</text>
        </view>
        <button class="visit-hit" action="map" data-name="炭火食堂" data-address="江夏区大桥新区渔牧小区12号铺面" />
      </view>
      <view class="visit-actions">
        <button class="btn-primary" text="导航到店" action="map" data-name="炭火食堂" data-address="江夏区大桥新区渔牧小区12号铺面" />
        <button class="btn-ghost" text="打电话留位" action="call" data-phone="13800000000" />
      </view>
    </view>
  </view>

  <view class="footer">
    <text class="footer-name">炭火食堂</text>
    <text class="footer-note">只做晚市，留位电话 13800000000</text>
  </view>
</view>
```
