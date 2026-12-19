# CYBERSIGHT Z1 上架资料与验收

日期：2026-11-22。上架范围：本地装备主视觉、首位产品卡、独立产品详情。

## 来源与表达

- 用户目录：gear/cybersignZ1/。
- 资料：261020 - CYBERSIGHT Z1 产品介绍.pdf（12 页）。文本已完整读取，封面渲染并检查；所用七张图片分别检查后复制，未修改产品外观。
- [品牌产品页面](https://cybersight.sg/pages/z1) 与 [官方众筹 FAQ](https://www.kickstarter.com/projects/cybersight/cybersight-z1-audio-sunglasses-built-for-sports/faqs) 用于品牌名称与产品定位交叉核对。
- 页面以运动声学架构表达，未使用“全球首款”作独立事实结论；未采用 82%/37% 减压数字或保证任何路况安全。
- 6 小时续航、IP54 等均注明品牌标示与条件。镜片、近视方案、售价与配送条款以正式上架配置为准。

## 资产映射

public/assets/products/cybersight-z1/ 包含 white-side、white-rear、black-front、black-angle、open-ear、temple-detail、lifestyle 七张原图及 z1-introduction.mov。MOV 采用 controls + preload=none，兼容性不足时提供下载，不承诺所有浏览器内播放。

## 交付边界

用户明确要求先完成上架宣传，微信支付与支付宝支付接口正在申请。未提供人民币售价，显示“待公布”。未实现本轮之外的账号、收款、订单与配送。新产品内容随前端版本管理，未改写 SQLite 历史装备与用户记录。

## 验证结果

类型检查、前后端构建通过。详情页 320/375/768/1024/1440px 均无横向溢出；结果见 responsive.json。已检查装备 Hero 进入详情、六张图切换（含键盘 Enter）、产品页标题、返回机库。购买按钮保持禁用。截图见 gear-desktop.jpg、detail-desktop.jpg、detail-320.jpg、detail-375.jpg。未执行真实下单或付款；MOV 浏览器内解码未验证，保留下载入口。
