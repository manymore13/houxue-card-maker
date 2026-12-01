---
version: 2
title: "小区停电通知"
label: "停电通知（种子）"
description: "本周六 08:00—12:00 计划停电，请提前准备。"
tokens:
  brand: "#1e4d63"
  ink: "#121c24"
  paper: "#eef1f4"
  accent: "#c0392b"
  borderRadius: 14
---

```html card
<view class="page">
  <view class="head safe-top capsule-gutter">
    <view class="head-inner">
      <view class="status-pill">
        <text class="status-pill-text">计划检修（11 月 28 日生效）</text>
      </view>
      <text class="title">周六上午</text>
      <text class="title">全园停电四小时</text>
      <text class="lead">08:00 至 12:00 停电检修，电梯、水泵、宽带同步暂停。</text>
    </view>
  </view>

  <view class="time-wrap">
    <view class="time-card">
      <view class="time-head">
        <text class="time-title">24 小时受影响时段</text>
        <text class="time-range">08:00 — 12:00</text>
      </view>
      <view class="timeline-track">
        <view class="slot slot-night"></view>
        <view class="slot slot-off"></view>
        <view class="slot slot-day"></view>
      </view>
      <view class="timeline-marks">
        <text class="mark">00:00</text>
        <text class="mark mark-alert">08:00 停电</text>
        <text class="mark mark-alert">12:00 恢复</text>
        <text class="mark">24:00</text>
      </view>
      <view class="meta-strip">
        <view class="meta-item">
          <text class="meta-k">4 小时</text>
          <text class="meta-v">预计时长</text>
        </view>
        <view class="meta-item meta-mid">
          <text class="meta-k">3 栋</text>
          <text class="meta-v">影响楼栋</text>
        </view>
        <view class="meta-item">
          <text class="meta-k">北侧箱</text>
          <text class="meta-v">检修点位</text>
        </view>
      </view>
    </view>
  </view>

  <view class="sec">
    <view class="sec-head">
      <text class="sec-title">检修现场与影响范围</text>
    </view>
    <view class="pad">
      <view class="site-split">
        <image class="site-img" src="https://wcard.value888.site/a/01M83R6NWGDN33J427P0AR02SV" alt="3 栋北侧配电箱检修点" mode="aspectFill" preview />
        <view class="site-body">
          <text class="site-k">施工点位</text>
          <text class="site-name">3 栋北侧配电箱例行更换</text>
          <text class="site-desc">本次作业涉高压开关柜，需全园短时断电。</text>
        </view>
      </view>
      <view class="ledger">
        <view class="row">
          <text class="row-k">电梯</text>
          <text class="row-v">全部停运，请提前十分钟下楼</text>
        </view>
        <view class="row">
          <text class="row-k">水泵</text>
          <text class="row-v">高层住户可能出现短时停水</text>
        </view>
        <view class="row row-last">
          <text class="row-k">网络</text>
          <text class="row-v">楼道宽带与门禁系统同步断开</text>
        </view>
      </view>
    </view>
  </view>

  <view class="sec-break">
    <view class="sec-head">
      <text class="sec-title">提前准备三件事</text>
    </view>
    <view class="pad">
      <view class="ledger">
        <view class="row">
          <text class="row-k">冰箱</text>
          <text class="row-v">调到强冷档，停电后尽量不要开门</text>
        </view>
        <view class="row">
          <text class="row-k">手机</text>
          <text class="row-v">提前把手机与充电宝全部充满</text>
        </view>
        <view class="row row-last">
          <text class="row-k">出行</text>
          <text class="row-v">家中有老人或行动不便住户提前协调</text>
        </view>
      </view>
    </view>
  </view>

  <view class="sec">
    <view class="pad">
      <view class="contact-band">
        <text class="contact-k">江夏花园物业（24 小时值班）</text>
        <text class="contact-v">值班电话 13800000000（江夏区花园路 8 号）</text>
        <button class="btn-primary" text="打电话联系物业" action="call" data-phone="13800000000" />
      </view>
    </view>
  </view>

  <view class="footer">
    <text class="footer-name">江夏花园物业服务中心</text>
    <text class="footer-note">如提前送电不再另行通知，请注意用电安全</text>
  </view>
</view>
```
