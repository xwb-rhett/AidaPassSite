# AidaPass Design

**文档版本：V1.1**\
**项目名称：AidaPass**\
**主题名称：Compute Cat Theme / 算力猫主题**\
**文档用途：AidaPass 官网、Console 与后续产品视觉设计基线**

## 1. 核心设计定位

AidaPass 不设计成传统、千篇一律的 LLM API
服务站点，而是建立一个面向高校师生、年轻开发者以及未来 Agent 用户的 AI
算力服务入口。

核心设计特征：

-   极简
-   Compute First
-   Curated Compute
-   Human + Agent Native
-   White Minimal
-   年轻、有品牌人格

主题定义：

> **Minimal Compute × Manga Cat**

整体视觉比例：

> **70% Minimal Tech + 20% Manga + 10% Cute**

坚持 **Young but not childish**。

## 2. 品牌角色：算力猫

**算力猫（Compute Cat）** 是 AidaPass 的品牌角色与 AI 算力向导。

> 算力猫负责帮助人和 Agent 找算力、买算力、使用算力和管理算力。

AidaPass 是 AI 算力服务品牌；算力猫是 AidaPass 的人格化表达。

视觉上采用极简漫画猫形象：简单、可爱、慵懒、非机器人化，黑白灰为主，允许少量品牌紫色。首页默认状态为趴卧，身体小于人物真实比例，尾巴较长，用于轻量互动。

## 3. 产品哲学：Less Models, Better Compute

AidaPass 不做模型超市，只提供少数真正值得使用、性价比高的模型算力。

> **Model is Resource. Compute is Product.**

前台可按能力而非 Provider 表达，例如 FAST、SMART、CODE，必要时增加
VISION。具体模型名称作为第二层信息。

## 4. 操作哲学：极短路径

用户核心路径：

``` text
注册 → 购买算力 → 获得余额/算力券 → 创建 API Key → 开始使用 → 查看剩余算力
```

核心指标是尽可能缩短 **Time to First AI Call**。

New API 可以继续作为技术基础，但复杂后台能力不直接暴露给 C 端用户。

产品内部导航建议保持：

``` text
Home / Compute / Keys / Wallet / Me
```

## 5. Human + Agent Native

AidaPass 从账户体系开始考虑 Human 与 Agent 两种 Identity。

Human 可注册、充值、购买算力券、创建 Key、创建和管理 Agent、分配 Agent
算力预算。

Agent 可获得独立
Credential、消耗算力、查看预算、获得模型权限、接受额度限制并被暂停。

## 6. 视觉系统

采用 **白底极简 Tailwind 风格**：

-   大面积纯白
-   大量留白
-   极浅灰分割线
-   轻边框
-   极少阴影
-   清晰字体层级
-   单一品牌 Accent Color
-   少量漫画线条
-   少量手绘气泡或符号

避免黑底紫蓝渐变、模型 Logo 墙、GPU IDC 重型视觉、Web3
霓虹风、传统教育软件风格、传统 PC 电商风格和复杂 Dashboard。

# 7. 首页 Product Design：Single Hero Homepage

经过视觉方案迭代，AidaPass 首页正式采用 **Single Section Hero**。

首页不再承担传统 Landing Page 的纵向产品介绍功能，不设置
Models、Features、Pricing、FAQ、企业介绍等连续 Section。

首页的任务压缩为：

> **品牌识别 + 算力认知 + 第一次转化**

首页应像一张具有轻微生命感的品牌海报，而不是产品说明书。

## 7.1 首页最终结构

``` text
┌──────────────────────────────────────────────┐
│  [AidaPass Compute Icon] AIDAPASS            │
│                                              │
│                                              │
│           四位年轻人 + 算力猫                 │
│             Manga Hero Scene                 │
│  ─────────────────────────────────────────   │
│                                              │
│          AI 算力，即开即用。                  │
│       Your Access to AI Compute.             │
│                                              │
│              [ 开始使用 → ]                   │
│                                              │
└──────────────────────────────────────────────┘
```

首页原则：

-   **取消传统顶部主导航**
-   左上角只保留品牌标识
-   页面中心只承载 Hero 主视觉
-   Hero 下方保留一句核心主张与一个 CTA
-   业务导航进入产品环境后再出现
-   页面保持最大化白色留白

## 7.2 左上角品牌标识

采用：

> **AidaPass Compute Device Icon + AIDAPASS Wordmark**

图标使用已经确定的桌面算力设备造型：

-   深色外框
-   白色屏幕
-   顶部三个小型彩色接口 / 指示条
-   图标体量小
-   与 AIDAPASS 字标水平排列
-   `AIDA` 深色
-   `PASS` 品牌紫

左上区域不再配置导航菜单。

## 7.3 Hero 人物主视觉

主视觉采用已经确定的四人漫画群像：

-   四位年轻角色一字排开
-   朋克 / 运动 / Techwear 混合穿搭
-   轻松站姿
-   神态带轻微幽默和漫画感
-   携带 Laptop、Keyboard、Tablet 等设备
-   黑白灰为主
-   少量 AidaPass 紫色 Accent
-   人物脚下保留极细地面线
-   背景完全留白

人物不作为独立功能入口。其作用是表达：

> **年轻人正在自然地使用 AI Compute。**

## 7.4 Hero 构图比例

主视觉不能过大，应依靠大量留白建立轻盈感。

桌面设计基准：

-   人物群水平居中
-   主视觉约占视口宽度 `52–60vw`
-   不铺满屏幕
-   品牌区与人物之间保留明显留白
-   地面线形成视觉基准线
-   算力猫位于人物右侧脚下
-   猫明显小于人物，保持合理尺度
-   猫尾巴适度加长，形成视觉延伸和互动区域
-   主视觉与标题之间保持呼吸空间

原则：

> **宁可小一点，也不要让人物群压迫整个页面。**

## 7.5 Hero 文案

主标题：

> **AI 算力，即开即用。**

其中"**即开即用。**"可使用品牌紫色。

英文辅助文案：

> **Your Access to AI Compute.**

主 CTA：

> **开始使用 →**

首页原则上只保留一个 CTA。

## 7.6 首页取消传统导航的含义

首页取消"算力 / 桌面算力 / 算力券 / 排行榜 / 开发者 /
登录"等横向导航，不代表取消站点信息架构。

而是明确区分：

> **Home = Brand Portal**

> **Product = Compute Service**

首页负责品牌和第一次进入；点击"开始使用"后，再进入真正的 AidaPass
产品导航、账户和交易体系。

# 8. Hero Motion Design

首页不是完全静止的海报，但所有动画必须克制。

> **Motion should make the scene feel alive, not animated.**

## 8.1 整体 Idle Motion

人物群只做极轻微的整体呼吸 / 漂浮：

``` text
translateY: 0 → -2px / -3px → 0
duration: 5–7s
ease-in-out
```

## 8.2 Pointer Parallax

桌面鼠标移动时：

``` text
X: ±2px
Y: ±1px
```

人物群作为整体移动，不让四个人分别漂移。

## 8.3 设备微动效

Laptop、Keyboard、Tablet 可偶尔出现非常弱的紫色 Highlight：

``` text
opacity: 0 → 0.12 → 0
```

仅暗示设备正在运行，避免霓虹效果。

# 9. 算力猫 Hero Interaction

算力猫是首页唯一拥有相对明显互动反馈的角色。

## 9.1 首页形象

-   人物群右侧脚下
-   趴卧
-   简单、可爱、慵懒
-   不戴墨镜
-   不机器人化
-   比例明显小于人物
-   尾巴较长

## 9.2 默认状态

-   身体基本静止
-   偶尔轻微 Blink
-   尾巴静止或极低频摆动

## 9.3 Mouse Hover

鼠标进入猫附近：

-   轻微眨眼
-   尾巴摆动 2--3 次
-   完成后回到静止

不无限循环。

## 9.4 Tail Hover

尾巴作为独立 Hot Area。

鼠标划过：

``` text
0° → +8° → -10° → +6° → 0°
```

时长约 `0.8–1.2s`。

动作应像慵懒猫受到轻微打扰后的自然甩尾。

## 9.5 Easter Egg

连续互动数次后，猫可轻微抬头并出现约 1.5 秒的小气泡：

> **喵？**

或：

> **要算力？**

不能弹窗，也不能打断主要操作。

# 10. Hero Asset 工程拆层

生产环境不建议把 Hero 烘焙成单张 JPEG。

建议：

``` text
HeroScene
├── People Layer
├── Ground Line
└── Compute Cat
    ├── Cat Body
    └── Cat Tail
```

推荐资源：

``` text
hero-people.webp
hero-ground.svg
compute-cat-body.webp / svg
compute-cat-tail.svg
```

尾巴必须单独成为动画图层，并以尾巴根部作为 transform origin。

# 11. 首屏进入动画

整个 Load Sequence 控制在约 800ms：

``` text
0ms    AidaPass Brand Mark fade in
100ms  Hero characters opacity 0→1 / translateY 6px→0
280ms  Headline fade + up
400ms  Subtitle + CTA fade + up
650ms  算力猫尾巴轻摆一次
```

最后一次甩尾作为算力猫第一次"自我介绍"。

# 12. Responsive Design

## 12.1 Desktop

保持：

-   大量留白
-   Hero 居中
-   品牌标识左上
-   无主导航
-   人物群完整
-   算力猫完整
-   文案位于主视觉下方

## 12.2 Mobile

移动端不简单等比例缩小 Desktop，可调整为：

``` text
[AidaPass]

AI 算力，
即开即用。

[ 开始使用 ]

[ 人物群 + 算力猫 ]
```

移动端没有 Hover，因此算力猫可每隔约 8--15 秒低频随机轻摆尾巴。

启用 `prefers-reduced-motion` 时关闭所有非必要动画。

# 13. 产品级导航与站点结构

首页无主导航，但进入产品后仍保留简化导航：

``` text
Home
Compute
Keys
Wallet
Me
```

长期业务页面仍可覆盖：

-   Cloud Compute
-   Desktop Compute
-   Compute Credits
-   Ranking
-   Developer Docs

这些内容不再堆叠在品牌首页。

# 14. 算力券设计

Compute Credits / 算力券是 AidaPass 的重要视觉资产，承担：

-   校园运营
-   活动奖励
-   排行榜
-   用户增长
-   课程激励
-   Agent Challenge
-   邀请奖励

算力券采用极简数字票券语言，算力猫可作为角标、印章或领取提示角色。

# 15. Desktop Compute 主题延续

桌面算力服务器不能设计成传统 PC 商城。

核心表达：

> **Want your own compute?**

> **想拥有自己的算力？**

第一层按照 AI 使用场景分类，例如：

-   Mini / Personal AI
-   Studio / Creator & Agent
-   Max / Heavy Local AI

硬件参数作为第二层证明信息。

# 16. Cloud + Desktop 统一表达

AidaPass 不是"API 网站 + 硬件商城"，而是：

> **Your Compute**

Cloud Compute：

> **Use compute.**

Desktop Compute：

> **Own compute.**

长期表达：

> **Use Compute. Own Compute.**

# 17. 算力猫基础动作体系

首期标准状态：

1.  Welcome Cat
2.  Compute Cat
3.  Key Cat
4.  Coding Cat
5.  Agent Cat
6.  Low Battery Cat
7.  Server Cat
8.  Ranking Cat
9.  **Lazy Hero Cat** --- 趴卧、长尾、轻微眨眼和甩尾，作为首页默认状态

# 18. 设计不变量

1.  **Less is More** --- 模型少、页面少、按钮少、设置少。
2.  **Compute First** --- 永远优先表达算力。
3.  **Curated Compute** --- 只提供真正值得使用的优势模型。
4.  **Shortest Path** --- 注册、购买、Key、使用保持极短路径。
5.  **Human + Agent Native** --- 从账户体系开始考虑 Agent。
6.  **White Minimal** --- 白底、轻边框、大留白、Tailwind 风格。
7.  **Compute Cat Personality** --- 算力猫负责品牌人格和记忆点。
8.  **Young but not Childish** --- 年轻但专业可信。
9.  **Consumer First** --- 首先是优秀 C 端产品，其次才是 Developer
    Infrastructure。
10. **New API is Backend** --- New API 不成为 AidaPass 前台模板。
11. **Homepage is a Brand Portal** ---
    首页只负责品牌、算力认知与首次转化。
12. **Motion is Micro** --- 动态只让画面有生命，不制造视觉噪音。

# 19. 设计主题总结

AidaPass 应像一个属于 Agentic 时代的新型 AI 算力消费产品：

> 少数精选模型。\
> 极简单的购买与使用。\
> 人和 Agent 都能拥有算力账户。\
> 云端算力和桌面算力属于同一个入口。\
> 首页像一张有轻微生命感的品牌海报。\
> 算力猫让这个入口具有自己的品牌人格。

最终主题：

> **AidaPass --- Minimal Compute × Manga Cat**

品牌体验关键词：

> **Simple. Curated. Friendly. Agentic.**

首页 Product Design 原则：

> **Single Hero. No Navigation. Maximum White Space. Micro Motion.
> Compute Cat.**

AidaPass 的目标不是成为模型最多的平台，而是成为用户最容易开始使用 AI
算力的地方。
