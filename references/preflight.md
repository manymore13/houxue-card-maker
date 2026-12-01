# Preflight：动笔写源码前的 10 秒检查

> 不用在对话里贴长篇八股文，写 CSS 前快速核对以下 6 项即可（已包含在 `design.md` 中的直接对齐）：

```text
[1] 定位与骨架：选用哪个种子（boutique / editorial / noir / showcase / menu / activity / guide / notice），混搭哪 2-3 种积木？
[2] 颜色收敛：Canvas / Surface / Brand / Ink 全写进 frontmatter 与 :root（禁止裸 hex 超 12 个、禁止无来源暖奶油+陶土或紫蓝渐变）
[3] 排版红线：中文大标题 ≥28px 时 line-height ≥1.3、letter-spacing = 0；手动分行防孤字
[4] 满宽与安全区：.page 绝不写固定 max-width 与横向 padding（严禁负横向 margin）；首屏有图/深色背景标 theme: immersive，顶部标签带 safe-top capsule-gutter 且不写 padding 简写
[5] 图与图标：无图走强排版或先生成占位图；严禁 emoji 与 <svg>；图片首帧定高（aspectFill 给高度或比例框）
[6] 真实动作：至少 1 个带 action 的按钮（call/map/wifi/document/audio/copy/card），地址行整行可点
```

## 选种子速查（不从空白写 CSS）

| 场景 | 优先选 | 特征 |
|---|---|---|
| 门店 / 美业 / 花艺 / 烘焙 / 生活方式 | `templates/boutique.page.md` | 520px 沉浸压字首屏 + 3 列细线带 + 260px 大图与 7:5 分栏 + 深色宣言带 |
| 茶室 / 画廊 / 独立书店 / 品牌故事 / 请柬 | `templates/editorial.page.md` | 刊号页眉细线 + 40px 宋体刊题 + 260px 主图图注 + 1px 引语带 + 细线名录（零方框） |
| 摄影 / 建筑 / 高定 / 健身 / 主理人名片 | `templates/noir.page.md` | 440px 暗场压字首屏 + 42px 宋体跳跃 + 3 列标尺 + 7:5 代表作 + 零方框细线委托表 |
| 品牌 / 课程 / 机构 / 招商 / 无图展示 | `templates/showcase.page.md` | 深石板排版抬头 + 112px 水印序号 + 吸顶分段导航 + Bento 2+1 + 细线流程 |
| 餐饮 / 咖啡 / 酒馆 / 夜宵菜单 | `templates/menu.page.md` | 暗调实拍首屏 + 双列招牌图卡 + 暗木单卡细线价目表 + 细线到店行 |
| 活动 / 展演 / 市集 / 沙龙 | `templates/activity.page.md` | 荧光高反差 + 唯一半圆撕口演出票根 + 去框细线日程轴 |
| 文旅 / 景点 / 民宿 / 导览 | `templates/guide.page.md` | 林雾纸感 + 3 列参数条 + 里程胶囊路线轴 + 7:5 看点分栏 + 深松绿贴士带 |
| 通知 / 公告 / 物业 / 停水停电 | `templates/notice.page.md` | 状态胶囊 + 唯一 24h 可视化进度条主卡 + 7:5 现场分栏 + 去白框细线清单 |
