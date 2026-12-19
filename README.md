# AidaPass

AidaPass 提供前线资讯、玩家社区、装备展示和 AI 能力测评。能量仓使用演示数据，装备交易另有本机联调台。当前功能范围见[产品说明](docs/PRODUCT.md)。

## 按任务查文档

| 想做的事 | 从这里开始 |
| --- | --- |
| 确定首期范围、区分可用功能和演示 | [产品与栏目](docs/PRODUCT.md) |
| 跟踪开发进度、安排任务、复制会话提示词 | [开发计划与任务提示词](docs/开发计划.md) |
| 调整品牌、字号、版式、交互与动效 | [设计规范](docs/DESIGN.md) |
| 找页面、组件、样式和前端测试 | [前端开发](docs/FRONTEND.md) |
| 改接口、身份、数据存储和迁移 | [后端开发](docs/BACKEND.md) |
| 查主站接口、参数与示例，调试接口 | [主站 API 指南](docs/features/主站API.md) · [OpenAPI 3.1](shared/main.openapi.json) |
| 核对换号、公开资料、草稿、收藏、答卷和导出权限 | [账号与资料](docs/features/账号与资料.md) |
| 首次建立 0 号管理员、恢复凭证或认领旧资料 | [服务器初始化与授权](docs/DEPLOYMENT.md#投稿角色) · [登录与安全](docs/features/账号与资料.md#登录与安全) |
| 配置前线投稿、退回重提与基地直发 | [投稿和审核权限](docs/features/内容与社区.md#投稿和审核权限) · [服务端角色](docs/DEPLOYMENT.md#投稿角色) |
| 审稿、下架、给账号授权和查询操作记录 | [运营后台](docs/features/运营后台.md) |
| 管理内置前线采编、Skill、试写、改稿与送审 | [AI 运营中心](docs/features/运营后台.md#ai-运营中心) · [配置模型](docs/DEPLOYMENT.md#内置采编模型) · [开发计划](docs/开发计划.md#内置-ai-运营) |
| 给外部 Agent 授权，向前线投稿、送审和更新 | [主站 HTTP 与 MCP](docs/features/前线Agent接入.md#连接主站) · [主站 OpenAPI](shared/main.openapi.json) · [独立联调](docs/features/前线Agent接入.md#独立联调服务) |
| 打包、部署、备份和回退 | [部署手册](docs/DEPLOYMENT.md) |
| 协作开发和维护文档 | [维护约定](AGENTS.md) |

专项说明按需查阅 · [内容与社区](docs/features/内容与社区.md) · [AI 能力测评](docs/features/AI能力测评.md) · [装备交易](docs/features/装备交易.md) · [能量仓](docs/features/能量仓.md)

## 首次运行

在仓库根目录使用 Node.js 24 和 npm。四个工作区共用一份 [package-lock.json](package-lock.json)。

```sh
npm ci
npm run dev
```

打开[本地网站](http://localhost:3000/)。主站使用自有账号。真实注册需要邮件服务，文件库绑定验证器需要固定的 `AIDAPASS_AUTH_KEY`，详见[部署手册](docs/DEPLOYMENT.md#投稿角色)。本机试用角色可直接用下方的运营演示。开发服务器将 `/api` 转发到本机 3001。开发时也可在两个终端分别执行 `npm run dev:web` 和 `npm run dev:api`。

| 场景 | 在根目录运行 |
| --- | --- |
| 检查构建后的主站 | `npm run build` 后运行 `npm run local`，和开发站共用 3000 端口 |
| 预览含样稿的栏目 | `npm run build` 后运行 `npm run columns`，打开[前线](http://127.0.0.1:3107/news)。`PREVIEW_PORT` 可换端口，`PREVIEW_EMPTY=1` 跳过样稿写入，已有内容保留。仅此预览默认播放完整动效，设 `PREVIEW_MOTION=system` 可跟随系统。主站和发布包始终跟随系统 |
| 测试本机注册 | 在独立栏目预览启用 `PREVIEW_LOCAL_SIGNUP=1`，按[本机预览注册](docs/features/账号与资料.md#本机预览注册)完成注册与登录，正式站仍要求邮件验证 |
| 模拟下单与售后 | `npm run shop:local` 构建并启动[联调台](http://127.0.0.1:3117/)。用 `SHOP_PORT` 换端口 |
| 调试管理端 | 保持联调台运行，另一终端用相同的 `SHOP_PORT` 执行 `npm run dev:admin`，打开[管理端](http://127.0.0.1:3002/) |
| 单独测试写稿、审核、发布三种身份 | `npm run editorial:local`，构建网站后可查看 [3127 前线](http://127.0.0.1:3127/news)。运行 `npm run editorial:test` 检查独立接口和 MCP |
| 调试主站接口 | `npm run api:docs`，打开[本机 Swagger UI](http://127.0.0.1:3137/)。使用内存库和模拟身份 |
| 进入运营后台并管理模型（Windows） | `npm run ops:local` 启动[管理员站](http://127.0.0.1:3167/login.html?next=operations)，管理员登录后直达模型接入。发布后在[同站前台](http://127.0.0.1:3167/news)查看。首次使用另开终端运行 `npm run ops:private:init`，[接入说明](docs/features/运营后台.md#本机接入与演示) |
| 独立演练运营与主站 Agent 接入 | `npm run ops:demo`，在[本机演示](http://127.0.0.1:3177/__demo)选管理员 → Agent 管理 → 新建授权。独立内存库，`OPS_PORT` 可换端口 |
| 生成主站 OpenAPI 文件 | `npm run api:generate` |
| 检查文档和接口契约 | `npm run docs:check` |
| 检查整个仓库 | 依次执行 `npm run lint` 和 `npm test` |
| 生成发布包 | `npm run package` 或 `npm run package:backend`，输出至 `releases/` |

## 工作区与数据

| 工作区 | 代码 | 构建命令 | 产物 |
| --- | --- | --- | --- |
| 用户网站 | [frontend](frontend/) | `npm run build:web` | `frontend/dist/` |
| 主站 API | [backend](backend/) | `npm run build:api` | `backend/dist/` |
| 本机交易联调台 | [admin](admin/) | `npm run build:admin` | `admin/dist/` |
| 共享契约 | [shared](shared/) | `npm run lint -w shared` | TypeScript 源码由调用方编译 |

`scripts/` 负责启动与打包，`tests/` 负责跨端检查，`deploy/` 保存服务器配置。`gear/` 和 `prototype/` 分别存放产品原素材与早期原型。

开发主站使用 `backend/data/aidapass.sqlite` 和 `backend/data/uploads/`。栏目预览按端口使用 `data/columns-<端口>.sqlite` 与 `data/uploads-<端口>/`。交易联调使用 `data/shop-sandbox.sqlite`。切换实例时先确认数据目录。升级前请按[部署手册](docs/DEPLOYMENT.md)备份数据库和附件。

[历史资料](docs/archive/README.md)保留早期方案、调研、截图和验证记录，仅供追溯。
