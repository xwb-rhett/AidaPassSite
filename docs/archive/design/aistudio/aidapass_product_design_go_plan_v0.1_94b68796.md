# AidaPass 算力服务站点产品设计方案

**文档版本：V0.1 Go Draft**  
**项目名称：AidaPass / aidapass.com.cn**  
**公司背景：深圳点宽网络科技有限公司**  
**文档用途：用于确认 AidaPass 官网、产品控制台、Agent 服务接口与第一版 MVP 的产品方向**

## 0. Go 判断

本方案可以进入第一轮信息架构、视觉细化和 MVP 原型设计。

Go 的前提不是功能已经完整，而是核心产品判断已经清楚：

> **AidaPass 不是传统 API 官网，也不是重型云控制台，而是一个面向人和 Agent 的 AI 算力账户服务站点。**

人类用户来到 AidaPass，主要负责观察、理解、判断和确认；Agent 则负责执行注册、登录、账户管理、Key 管理、余额查询、预算分配、模型配置等具体操作。

这个产品结构是 AidaPass 的创新重点。

## 1. 品牌定位

### 1.1 一句话定位

> **AidaPass 是人和 Agent 都能使用的 AI 算力通行证。**

### 1.2 对外解释

AidaPass 为高校、开发者、教育科技企业和 Agent 提供即开即用的 AI 模型算力、token 计量、API Key 管理、预算分配和用量审计服务。

它不是模型越多越好的模型超市，而是少数精选模型的统一算力入口。

### 1.3 品牌主张

中文主张：

> **AI 算力，即开即用。**

英文辅助：

> **Your Access to AI Compute.**

长期表达：

> **Use Compute. Own Compute.**

### 1.4 品牌气质

延续 `aidapassDesign_v1.1.md` 已确定的视觉方向：

- Minimal Compute
- Compute First
- Human + Agent Native
- White Minimal
- Young but not childish
- Simple. Curated. Friendly. Agentic.
- 算力猫作为品牌人格与算力向导

## 2. 产品原则

### 2.1 Human as Observer

人类用户不是被迫进入复杂后台的操作者，而是观察者、决策者和确认者。

人类在站点里主要做：

- 看品牌和服务介绍
- 看公告、新闻、更新和维护通知
- 看价格、套餐、教育方案和采购信息
- 看自己的余额、用量、Key 状态和组织状态
- 看 Agent 做了什么
- 对高风险动作做确认

默认减少人类填写表单、配置参数、管理权限和反复点击后台菜单的负担。

### 2.2 Agent as Operator

Agent 是 AidaPass 的一等用户，不是附加脚本。

Agent 可以代替人完成：

- 注册和登录流程中的可自动化步骤
- 创建或完善账户资料
- 查询余额和用量
- 创建、暂停、轮换 API Key
- 配置可用模型
- 创建课程、班级、项目预算池
- 给学生、应用或子 Agent 分配额度
- 查询账单和订单
- 发起充值、采购、开票或报价申请
- 读取服务公告和状态变化

### 2.3 Content First, Console Light

AidaPass 的公共站点以内容发布为主，不追求复杂交互。

控制台只保留必要状态观察和少数确认动作，不做传统云厂商式复杂控制台。

### 2.4 Less Models, Better Compute

AidaPass 不做模型超市。

前台按能力表达模型，而不是按供应商堆 Logo：

- FAST
- SMART
- CODE
- VISION

具体模型名称、供应商、上下文长度、价格等作为第二层信息。

### 2.5 Shortest Path to First AI Call

核心产品指标：

> **Time to First AI Call**

第一版要让用户或 Agent 尽快完成：

```text
了解服务 -> 获得账户 -> 获得余额 -> 创建 Key -> 完成第一次模型调用
```

## 3. 目标用户

### 3.1 高校教师

核心诉求：

- 给课程、实验、比赛或学生项目快速开通模型算力
- 控制每个学生、班级或项目的 token 额度
- 查看使用情况，避免超支
- 获得适合金融科技、数字经济、商科 AI、大数据、数统等课程的模型服务

典型场景：

> “帮我给本学期金融科技实验课创建 120 个学生可用的模型 Key，每个学生 50 万 tokens，默认使用 CODE 和 SMART 两类模型。”

### 3.2 学院 / 实验室负责人

核心诉求：

- 判断服务是否可信、可采购、可管理
- 了解预算消耗和建设成果
- 看组织维度的统计
- 支持专业建设、实验室建设、课程体系升级

典型场景：

> “查看金融科技实验室本月 AI 算力消耗、课程分布和剩余额度。”

### 3.3 教育科技企业

核心诉求：

- 将模型算力集成到自有教学平台或实验平台
- 获取稳定、可计量、可转售或可分账的模型调用能力
- 对接组织、项目、客户和终端用户额度

典型场景：

> “为某高校客户创建一个独立项目预算池，并绑定我们平台的 API Key。”

### 3.4 开发者

核心诉求：

- 快速拿到 API Key
- 看到兼容 OpenAI 的调用方式
- 清楚知道价格、限额、错误码和可用模型
- 能查用量和余额

典型场景：

> “我想用最少步骤把 AidaPass 接入我的应用。”

### 3.5 Agent

核心诉求：

- 通过标准服务接口完成账户和算力管理动作
- 获得清晰权限、预算和错误反馈
- 能安全地替人操作，但不能越权

典型场景：

> “检查我的 AidaPass 余额，如果不足 100 万 tokens，生成一张 5000 元的充值申请。”

## 4. 站点结构

### 4.1 总体结构

AidaPass 分为四层：

```text
Human Portal
Agent Service
Light Console
Compute Backend
```

### 4.2 Human Portal

面向人类浏览，负责品牌、内容、信任和转化。

核心页面：

- Home
- News
- Compute
- Pricing
- Education
- Agent Access
- Docs
- Status

### 4.3 Agent Service

面向 Agent 操作，负责账户、Key、余额、预算、模型和账单。

不把 Agent 能力藏在普通 REST API 文档深处，而是作为 AidaPass 的核心产品能力呈现。

### 4.4 Light Console

面向人类观察，负责显示当前状态。

默认只展示：

- 当前余额
- 今日 / 本月消耗
- 可用模型
- API Key 状态
- Agent 授权状态
- 组织 / 课程 / 项目额度
- 最近订单
- 最近公告
- 服务状态

### 4.5 Compute Backend

面向模型调用，负责真正的算力服务。

能力包括：

- OpenAI-compatible API
- 模型路由
- token 计量
- 余额扣费
- 限额控制
- Key 权限
- 用量审计
- 供应商切换
- 异常调用风控

## 5. 核心页面设计

### 5.1 Home

职责：

- 建立品牌第一印象
- 让用户知道 AidaPass 是 AI 算力入口
- 把用户带入产品环境

设计原则：

- Single Hero
- 不放传统顶部主导航
- 不做长 landing page
- 左上保留品牌标识
- 中心为四位年轻人和算力猫
- 文案为 “AI 算力，即开即用。”
- 只保留一个主 CTA：“开始使用”

### 5.2 News

职责：

- 发布服务公告
- 发布模型更新
- 发布价格调整
- 发布维护通知
- 发布教育行业案例和活动消息

人类可浏览，Agent 也可读取。

### 5.3 Compute

职责：

- 介绍 AidaPass 提供的精选模型能力
- 不堆供应商，不做模型超市
- 用能力档位帮助用户理解算力

建议表达：

- FAST：低延迟、轻任务、高频调用
- SMART：通用推理、教学实验、业务助手
- CODE：代码生成、数据分析、工程任务
- VISION：图像理解、多模态实验

### 5.4 Pricing

职责：

- 让人类理解怎么购买
- 让 Agent 能查询价格和生成采购申请

价格形态：

- 个人 token 包
- 课程 token 包
- 组织预算包
- 项目预算包
- 算力券
- 桌面算力方案

### 5.5 Education

职责：

- 把点宽原有高校优势转化为 AidaPass 的行业场景
- 服务金融科技、数字经济、商科 AI、大数据、数学与统计等专业建设

内容模块：

- 金融科技课程算力
- 数字经济实验教学
- 商科 AI 应用实践
- 大数据与数统建模
- 学生创新项目
- 实验室统一算力账户

### 5.6 Agent Access

职责：

- 解释 AidaPass 为什么是 Agent-native
- 说明 Agent 可以替人做哪些事
- 展示授权、安全、审计和预算控制

核心文案方向：

> 人负责判断，Agent 负责操作。

### 5.7 Docs

职责：

- 支持开发者完成第一次调用
- 支持 Agent 理解可操作服务
- 支持高校客户理解计费和权限

文档结构：

- Quick Start
- API Key
- Models
- Billing
- Usage
- Agent Service
- Organization
- Education Scenario
- Error Codes

### 5.8 Console

职责：

- 给人类看状态，不让人类管理所有细节

首屏卡片：

- 钱包余额
- 本月消耗
- 可用 Key
- 低余额提醒
- Agent 授权
- 最近调用
- 最近订单
- 服务状态

## 6. Agent 能力清单

### 6.1 Public Read

无需登录或低权限可访问：

- 查询公开服务介绍
- 查询模型能力
- 查询公开价格
- 查询公告
- 查询服务状态
- 查询开发文档

### 6.2 Account

- 注册账户
- 登录或发起登录
- 读取当前账户信息
- 完善基础资料
- 查询实名 / 组织认证状态

### 6.3 Organization

- 创建组织
- 读取组织信息
- 邀请成员
- 查询成员状态
- 查询组织余额
- 查询组织用量

### 6.4 Course / Class / Project

- 创建课程预算池
- 创建班级预算池
- 创建项目预算池
- 设置预算上限
- 分配学生或应用额度
- 查询预算消耗
- 暂停或关闭预算池

### 6.5 Key

- 创建 API Key
- 查询 Key 列表
- 查询 Key 权限
- 设置 Key 的模型范围
- 设置 Key 的预算池
- 设置 Key 有效期
- 暂停 Key
- 轮换 Key

### 6.6 Model

- 查询可用模型
- 查询模型价格
- 查询模型状态
- 设置默认模型
- 限制 Key 可用模型

### 6.7 Wallet / Billing

- 查询余额
- 查询 token 消耗
- 查询订单
- 生成充值申请
- 生成采购报价单
- 提交开票信息
- 下载订单凭证

### 6.8 Audit / Safety

- 查询 Agent 操作记录
- 查询异常调用
- 查询低余额提醒
- 查询限额触发原因
- 暂停可疑 Key
- 发起人类确认请求

## 7. 账户与计费模型

### 7.1 核心对象

```text
Human Account
Agent Identity
Organization
Course
Class
Project
Wallet
Compute Credit
API Key
Model Capability
Usage Record
Order
Invoice
Audit Log
```

### 7.2 权限关系

- Human Account 是最终责任主体。
- Organization 承载高校、学院、实验室或企业。
- Agent Identity 必须由 Human 或 Organization 授权。
- API Key 必须绑定到 Human、Organization、Course、Class 或 Project 中的一个预算来源。
- Wallet 承载余额、token 包、算力券和组织预算。
- Usage Record 必须能追踪到 Key、模型、预算池和调用来源。

### 7.3 计费原则

- 余额先于调用。
- 每次调用都必须产生用量记录。
- 每个 Key 必须有可解释的扣费来源。
- 每个预算池必须有上限。
- Agent 不能创建无限额 Key。
- 高风险支付和权限操作必须有人类确认。

## 8. 技术结构

### 8.1 Frontend

包含：

- Public Site
- Light Console
- Docs
- Status Page

前端体验目标：

- 首页像品牌海报
- 内容页清晰、轻、可信
- 控制台像状态板，不像复杂后台

### 8.2 Agent A2A Service

包含：

- Agent authentication
- Scoped credential
- Account actions
- Wallet actions
- Key actions
- Budget actions
- Usage queries
- Human confirmation workflow
- Audit logs

### 8.3 Compute Gateway

包含：

- OpenAI-compatible chat completions
- embeddings / vision 后续可扩展
- provider routing
- model capability mapping
- token metering
- balance deduction
- rate limiting
- fallback routing

### 8.4 Billing

包含：

- Wallet
- token packages
- compute credits
- organization budget
- course / project allocation
- order
- invoice
- recharge request

### 8.5 Admin

内部运营后台，不对普通用户作为主产品暴露。

包含：

- 客户管理
- 价格管理
- 模型管理
- 订单管理
- 公告发布
- 用量审计
- 风控处理

## 9. MVP 范围

### 9.1 MVP 目标

第一版只完成一个清晰闭环：

> 人能看懂 AidaPass，Agent 能替人完成最小算力账户操作，开发者能完成第一次模型调用。

### 9.2 MVP 页面

必须做：

- Home
- Compute
- Pricing
- Education
- Agent Access
- Docs
- Console
- Status

可以简化：

- News 初期可以先做公告列表
- Console 初期可以先做只读状态页
- Education 初期先做 3 个重点场景

暂缓：

- 排行榜
- 复杂营销活动
- 完整硬件商城
- 多层代理商系统
- 复杂组织审批流
- 大规模自助发票系统

### 9.3 MVP Agent 动作

必须支持：

- 查询公开价格
- 查询可用模型
- 查询服务状态
- 发起注册 / 登录
- 查询余额
- 查询用量
- 创建 API Key
- 暂停 API Key
- 创建项目或课程预算池
- 分配额度
- 生成充值 / 采购申请

暂缓：

- 自动完成大额支付
- 自动开具正式发票
- 自动提升组织管理员权限
- 自动删除组织
- 自动创建无限额 Key

### 9.4 MVP 教育场景

优先表达：

- 金融科技实验课
- 数字经济专业建设
- 商科 AI 应用实践

第二阶段扩展：

- 大数据学院
- 数学与统计学院
- 学科竞赛
- 学生创新创业项目
- 校级 AI 实验平台

## 10. 关键体验流程

### 10.1 人类首次访问

```text
打开首页
看到品牌和 Hero
理解 “AI 算力，即开即用”
点击开始使用
进入产品环境
看到价格、模型、文档或控制台入口
```

成功标准：

- 30 秒内理解 AidaPass 是 AI 算力服务
- 不被复杂导航和后台表单打断

### 10.2 开发者首次调用

```text
进入 Docs
查看 Quick Start
获得或请求 API Key
复制 OpenAI-compatible 示例
完成第一次调用
在 Console 看到用量
```

成功标准：

- 10 分钟内完成第一次模型调用

### 10.3 教师创建课程预算

```text
教师授权 Agent
Agent 创建课程预算池
Agent 设置课程额度
Agent 创建或导入学生使用凭证
Agent 分配每人额度
教师在 Console 查看状态
```

成功标准：

- 教师不需要手动逐个配置学生账户
- 所有额度可查询、可暂停、可审计

### 10.4 Agent 管理 Key

```text
Agent 查询余额
Agent 查询可用模型
Agent 创建 Key
Agent 绑定预算池
Agent 设置模型权限
Agent 返回配置摘要给人类
```

成功标准：

- Key 有明确预算来源
- Key 有模型权限范围
- Key 操作有审计记录

### 10.5 余额不足

```text
调用失败或余额低
Agent 查询原因
Agent 生成充值或采购申请
人类确认
系统更新余额
Agent 通知结果
```

成功标准：

- 用户知道失败原因
- Agent 能发起下一步
- 高风险支付需要人类确认

## 11. 验收标准

### 11.1 产品验收

- 首页没有传统重导航，保持品牌海报感。
- 人类公开站点以阅读和观察为主。
- Agent Access 页面明确说明 “人判断，Agent 操作”。
- Pricing 能同时服务人类阅读和 Agent 查询。
- Docs 能支持第一次模型调用。
- Console 不做复杂后台，只做状态观察和必要确认。

### 11.2 Agent 验收

- Agent 能完成最小账户和 Key 操作闭环。
- Agent 的每个动作都有权限、预算和审计约束。
- Agent 不能越权创建无限额、高权限或不可追踪资源。
- 高风险动作会转为人类确认。

### 11.3 教育场景验收

- 教师能理解课程如何使用 AidaPass。
- 学院负责人能理解组织预算和用量统计。
- 开发者能理解 API 调用方式。
- 教育科技企业能理解集成路径。

## 12. 暂不做

第一版明确不做：

- 不做模型 Logo 墙
- 不做复杂云厂商控制台
- 不做传统硬件电商页
- 不做大量营销长页面
- 不做无边界自助权限系统
- 不做 Agent 全自动高风险支付
- 不做模型数量竞赛

## 13. 下一步

### 13.1 设计输出

- 首页高保真设计
- 内容页信息架构
- Console 低保真原型
- Agent Access 页面文案
- Pricing 信息结构

### 13.2 产品输出

- Agent A2A Service 动作清单
- 账户与计费对象定义
- MVP 用户流程图
- Docs 目录与 Quick Start
- 教育场景解决方案文案

### 13.3 技术输出

- 前端路由结构
- 模型网关接口定义
- Agent credential 与权限模型
- 钱包与 token 计费模型
- 审计日志结构

## 14. 当前 Go 结论

AidaPass 第一版应聚焦：

> **一个好看的、人类可读的 AI 算力品牌入口；一个轻量的人类状态观察台；一个真正可被 Agent 操作的算力账户服务。**

这三个部分共同构成 AidaPass 区别于传统 LLM API 站点、云控制台和教育软件平台的产品创新。

