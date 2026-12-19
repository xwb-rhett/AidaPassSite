# 品牌内容修订记录

日期：2026-11-21。范围：本地站点；未发布到公网，未推送远程仓库。

## 已实现

- 首页和四栏目采用 BRAND.md 的极客潮流定位，移除主路径中的培训报名与测评入口。
- 四栏目按用户确认标题显示，独立文章、玩法和装备详情可直接访问。
- 前线提供 3 篇编辑选题，基地提供 3 篇玩法手册和 1 篇有官方来源的玩家报道导读。
- 装备展台可切换，提供两个选购方向及官方商店入口；不虚构自营库存和价格。
- 能量仓提供阿里云百炼、GPU 云服务器官方购买入口和 OpenCode、Cherry Studio、Ollama 官方下载入口。
- 人物、算力猫、驾驶舱与机械图像继续使用原素材。概念插画标注用途，不冒充对应商品照片。
- 新预算仪表按本地输入计算累计 Token 与金额，不使用虚假余额与在线人数。
- 历史匿名记录和 SQLite 不变；历史清单保留移除与撤销，不重新解释旧商品 ID。

## 资料来源

资料核对日：2026-11-21。正文含外链来源；本站编辑观点与官方产品事实分别表达。

- [阿里云百炼](https://www.aliyun.com/product/bailian)
- [阿里云 GPU 云服务器](https://www.aliyun.com/product/egs)
- [OpenCode](https://opencode.ai/)
- [Cherry Studio 下载](https://cherryai.com/download)
- [Ollama 下载](https://ollama.com/download)
- [Keychron](https://www.keychron.com/)
- [Raspberry Pi 5](https://www.raspberrypi.com/products/raspberry-pi-5/)
- [Raspberry Pi 官方玩家报道](https://www.raspberrypi.com/news/curiously-minty-raspberry-pi-zero-cyberdeck/)

## 验证

- 类型检查与前后端构建通过；原服务测试 8 项通过，涵盖记录持久化、隔离、幂等与备份恢复。
- 浏览器检查首页及四栏目在 320、375、768、1024、1440px 的 25 个组合，未发现页面横向溢出。尺寸结果见 `brand-2026-11-21/responsive.json`。
- 已实测分类筛选、搜索空状态与清除、玩家故事详情、装备展台切换、工具筛选。
- 预算计算：30 次/日 × 2000 Token × 30 天 = 1.8M Token；输入 2 元/M 后显示 3.6 元，与计算一致。
- 视觉与交互证据见 `brand-2026-11-21/`。

## 边界

第三方购买和下载链接只提供官方入口，未代用户购买、开户或安装。没有接入自营支付与算力签发。目录随前端版本更新，旧 SQLite 内容保留以兼容历史记录；本次不宣称旧内容接口完成重构或全部历史数据已重新审核。未做 Ubuntu 实机或 2 核 2GB 容量复测。
