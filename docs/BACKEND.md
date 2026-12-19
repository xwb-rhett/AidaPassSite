# 后端开发与主站 API

[文档首页与启动命令](../README.md) · [前端开发](FRONTEND.md) · [部署手册](DEPLOYMENT.md)

主站 API 是 Node.js 24、Express 与 SQLite 组成的模块化单体。[index.ts](../backend/src/index.ts) 打开数据库并监听端口，[app.ts](../backend/src/app.ts) 装配中间件和路由。开发默认使用 `127.0.0.1:3001` 与 `APP_ORIGIN=http://localhost:3000`。浏览器通过同源 `/api` 访问，开发由 Vite 代理，部署由 Nginx 代理。

## 从业务找代码

| 模块 | 负责什么 |
| --- | --- |
| [auth](../backend/src/modules/auth/) | 访客身份、本站注册、邮箱验证、密码、动态码和会话。0 号初始化、恢复和历史认领仅由服务端 CLI 发起 |
| [user](../backend/src/modules/user/) | 个人资料、公开主页、访客清单、申请和导出 |
| [content](../backend/src/modules/content/) | 目录、投稿、作者管理、信息流、SSE 和上传。发布状态见[内容与社区](features/内容与社区.md) |
| [operations](../backend/src/modules/operations/) | [运营后台](features/运营后台.md)的身份、角色变更、文章管理和操作记录。审稿复用主站审核接口 |
| [ai](../backend/src/modules/ai/) | [内置前线采编](features/运营后台.md#ai-运营中心)。[模型适配](../backend/src/modules/ai/model.ts)、技能和任务独立于外部 Agent 接入开关 |
| [agents](../backend/src/modules/agents/) | 主站[前线客户端](features/前线Agent接入.md#连接主站)签发、撤销、接替、稿件与配图。由 `AGENT_API_ENABLED` 控制接入 |
| [editorial](../backend/src/modules/editorial/) | 仅由[本机前线联调](features/前线Agent接入.md)挂载。支持外部 HTTP 客户端与本机 MCP，使用独立的凭证、稿件和数据库 |
| [community](../backend/src/modules/community/) | 评论列表、发布、评论者与文章作者删评权限 |
| [assessment](../backend/src/modules/assessment/) | 主站登录与旧测评会话、题库、答卷与报告。见[测评说明](features/AI能力测评.md) |
| [commerce](../backend/src/modules/commerce/) | 仅由 [shop-local.ts](../scripts/shop-local.ts) 启动的本机交易服务。主站不挂载 `/api/shop`。见[装备交易](features/装备交易.md) |
| [middleware](../backend/src/middleware/) | 来源、请求格式、大小、限频和统一错误响应 |
| [database](../backend/src/database/) 与 [cli.ts](../backend/src/cli.ts) | 连接、迁移、目录初值、备份、检查及导入导出 |

通用类型与校验在 [shared/src](../shared/src/)。新接口在业务模块内实现，由 `app.ts` 注册。主站 API 测试覆盖身份、输入、状态变化和失败分支，模块间共用同一个数据库连接。SSE 订阅者保存在进程内，多进程部署还需处理跨进程通知。

## 数据与一致性

- [数据库](../backend/src/database/index.ts) 使用 WAL、外键、5 秒写入等待和 FULL 同步。当前结构为 v24。启动和 `migrate` 都可能升级旧库。升级前停止写入并备份数据库及匹配的附件，回退到旧版本需恢复配套快照。见[历史附件与回退](DEPLOYMENT.md#历史附件与回退)。
- [前线客户端](../backend/src/modules/agents/store.ts)由 `agent_clients` 关联独立站内身份，保存令牌摘要、授权与撤销记录。`agent_articles` 保存待送审工作稿和来源，`agent_draft_uploads` 关联草稿图片。送审后沿用主站的审核、发布时间线和附件权限。`agent_receipts` 按客户端与幂等键摘要记录成功结果，与稿件变更一起提交。重放前重新验证凭证，发布通知只在事务提交后发送。
- v24 在 `ai_job_runs` 保存每次运行时的 `area`。此前岗位不能更换栏目，因此迁移时按原岗位回填。更改[所属栏目](features/运营后台.md#岗位管理)沿用岗位 ID 和用量，增加版本并阻止在途旧任务写稿。仅当前岗位和运行批次同属前线才可批量转存。见[岗位测试](../backend/tests/ai-jobs.test.mjs)和[历史稿件迁移](../backend/tests/ai-job-drafts.test.mjs)。
- v23 新增 `ai_press_tools`（分开加密的工具密钥和额度）、`ai_press_jobs`（前线联网选项）、`ai_press_runs`（活动时间）、`ai_press_calls`（文本和生图请求计数）和 `ai_press_reports`（初稿来源、配图及核验提示）。[采编执行器](../backend/src/modules/ai/pressRuntime.ts)逐步核验权限、配置版本和任务状态。最后复用采编身份，在一个事务内写入合格稿件、私有附件及报告。失败时移除已写文件，删除对应采编记录时报告级联清理。旧岗位不自动联网。`ai_press_jobs.options` 中可选的 `art` 按岗位保存生图设置，无需迁移旧数据。[生图模块](../backend/src/modules/ai/illustration.ts)按图片位置组合提示词，仅在请求生图时发送这些设置。生图密钥保存在原有字段，历史密文只用于 OpenAI。Seedream 密文带服务商前缀，解密时核对服务商和版本，固定请求方舟 Agent Plan 的 `/api/plan/v3/images/generations`。更换生图服务商需重新提供密钥。见[联验](../backend/tests/ai-press.test.mjs)、[检索](../backend/tests/ai-research.test.mjs)、[配图](../backend/tests/ai-illustration.test.mjs)和[操作手册](features/运营后台.md#前线联网成稿)。
- v22 在 `ai_job_drafts` 增加 `trashed_at`。移入或还原时校验岗位、批次、原序号、稿件 ID 和版本。已转存的采编稿同时校验授权、审核及发布状态。彻底删除清除稿件内容，保留空序号以防按原报告重复转存。见[岗位稿件回收站](features/运营后台.md#岗位稿件回收站)和[转存与回收测试](../backend/tests/ai-topic-drafts.test.mjs)。
- v21 为 `ai_job_drafts` 增加文字稿版本。[岗位稿件](../backend/src/modules/ai/jobDrafts.ts)按岗位、运行编号和次序分页，可独立修改文字草稿。迁移仅补齐尚未关联稿件的成功记录，保留原文及已存内容。见[迁移和撤权测试](../backend/tests/ai-job-drafts.test.mjs)。
- v20 新增 `ai_job_drafts`，按运行编号和选题次序关联稿件。前线任务在同一事务内完成[选题分稿](../backend/src/modules/ai/topics.ts)，如授权变化或额度不足则保留待存内容。补存沿用采编建稿规则。[编辑及配图](../backend/src/modules/ai/manuscripts.ts)要求管理员会话、有效采编授权和当前作者的可编辑稿件。见[分稿与权限测试](../backend/tests/ai-topic-drafts.test.mjs)。
- v19 新增 `ai_jobs` 和 `ai_job_runs`。[岗位设置](../backend/src/modules/ai/jobStore.ts)保存职责、权限和下一次执行时间。[执行器](../backend/src/modules/ai/jobRuntime.ts)复核授权、限额和版本，仅读取[指定栏目数据](../backend/src/modules/ai/jobSources.ts)，与采编共享调用次数及并发限制。运行前在 SQLite 写事务内认领时段并记录请求，模型响应后再复核，失败不会自动重发。见[运行与定时测试](../backend/tests/ai-jobs.test.mjs)和[数据范围测试](../backend/tests/ai-job-sources.test.mjs)。
- v18 新增 `ai_model_settings`，保存单一服务商、模型 ID、版本及加密凭证。加密时绑定请求地址、模型名和版本，断开后保留版本号。连接测试后复核管理员会话和版本，提交任务结果前再次检查模型配置。[服务商目录](../shared/src/modelProviders.ts)由前端、[模型接入](../backend/src/modules/ai/settings.ts)与主站契约共用。新增服务商时核对[请求与返回格式](../backend/src/modules/ai/model.ts)和[模型 ID 检索](../backend/src/modules/ai/discovery.ts)，运行[接入与权限测试](../backend/tests/ai-model-settings.test.mjs)和[目录测试](../backend/tests/ai-model-discovery.test.mjs)。
- v17 在 `ability_attempts` 增加主站外键 `site_account_id`，与旧测评外键 `account_id` 互斥。两列都为空才按访客 Cookie 查询和清理。迁移保留已有归属，不按邮箱关联。见[迁移测试](../backend/tests/backup.test.mjs)。
- v16 新增 `ai_runs` 和 `ai_skills`。前者记录操作者、采编客户端、请求摘要、模型、Skill 版本、结果和稿件版本，不保存完整请求体。后者保存不可覆盖的技能版本，每个名称至多启用一个版本。任务先用短事务预留用量，事务外等待模型，提交时复核管理员会话、原授权和稿件版本。[共享执行逻辑](../backend/src/modules/agents/execution.ts)统一校验写操作、幂等键、限额和审计。模拟测试见[运行核心](../backend/tests/ai-runtime.test.mjs)、[技能](../backend/tests/ai-skills.test.mjs)和[采编流程](../backend/tests/ai-editorial.test.mjs)。
- v15 新增 `agent_alert_outbox`。主站启用站外告警后，事件和待发任务在同一事务中写入。[投递程序](../backend/src/modules/agents/alerts.ts)短暂锁定任务，提交事务后才调用邮件服务，失败后重试。配置与恢复见[管理员验证与邮件告警](DEPLOYMENT.md#管理员验证与邮件告警)。[告警测试](../backend/tests/agent-alerts.test.mjs)覆盖阈值、去重、程序中断、并发领取和历史库升级。
- v14 新增[主站账号表](../backend/src/modules/auth/accountStore.ts)。`site_accounts` 通过唯一 `profile_id` 保留资料与稿件归属。验证器密钥加密保存，密码使用 scrypt。会话与一次性邮件令牌分别在 `site_sessions`、`site_tokens` 保存摘要。`site_security_events` 记录账号操作。认领流程和历史权限见[账号与资料](features/账号与资料.md#历史资料认领)。
- v13 新增 `sample_visibility_history`。最新一条记录决定主站的[排版样稿展示](features/运营后台.md#排版样稿)，每次变更保存版本、管理员和时间。没有记录时默认关闭。
- v12 使用 `agent_grants`、`agent_assignments` 记录操作与版本授权，`agent_sessions` 保存短期凭证摘要。`agent_checks` 绑定送审内容与来源，`agent_notes` 保存辅审和撤稿申请。`agent_freezes` 与 `agent_events` 用于[冻结和审计](features/前线Agent接入.md#主站权限与安全方案)。
- [运营数据](../backend/src/modules/operations/store.ts)的 `profile_role_history` 最新版本决定可调整账号的当前角色。v14 保留原始记录并允许记录管理员授权。编号 000000 的账号固定为管理员。下架在同一事务中写入 `article_history` 和 `article_takedowns`，恢复需核对标记和版本。运营记录复用审核历史，永久删除稿件会同时清除历史内容和意见。
- [稿件审核](../backend/src/modules/content/reviewStore.ts)以 `articles` 保存当前公开或未发布的基础稿，`article_reviews` 单独保存待审或退回正文，`review_uploads` 记录这些版本的图片关联。`article_history` 记录操作者站内 ID、角色、版本、操作、意见、时间和内容快照。已有稿件不自动补写历史。见[投稿和审核权限](features/内容与社区.md#投稿和审核权限)。
- [附件关联](../backend/src/modules/content/attachments.ts)在发稿和编辑事务内同步 `article_uploads`。同一张图在每篇稿件中只记一次。权限按稿件当前状态计算，永久删除级联移除该稿的关联。`uploads.profile_id` 记录绑定账号，`attached` 防止失去所有引用的图片退回游客预览状态。
- [图片上传](../backend/src/modules/content/uploads.ts)在接收请求体前核验登录状态，收完后在写事务内再次核对会话和资料归属。主站和 Agent 均以独占方式创建新文件。文件写入或数据库提交失败时，仅清理本次创建的文件，保留已存在的附件。Agent 使用原幂等键和相同图片重试，成功后再次请求只返回回执。见[上传失败与重试测试](../backend/tests/main-agent-security.test.mjs)。
- `content` 按类型和 ID 保存目录，初值来自 [catalog.ts](../shared/src/catalog.ts)。资讯和帖子由独立的投稿表提供。前端还会补充 Z1 展示资料。
- `visitors`、`visitor_state` 和 `requests` 跟随访客 Cookie，库中保存身份摘要。`profiles` 关联已核验的主站账号。署名或邮箱相同不会转移内容所有权。
- [主站会话](../backend/src/modules/auth/accounts.ts)使用 HttpOnly Cookie `aidapass_member`。已登录的资料、投稿、上传和运营请求还须用 `X-AidaPass-Account` 核对站内账号 UUID。缺少或不匹配时返回 401。主站不接受第三方登录令牌。`GET /profile/card` 返回 `articleRole`，服务端按[投稿角色](DEPLOYMENT.md#投稿角色)授权。
- 投稿、作者改稿及删除、人工审稿和[运营后台写操作](../backend/src/modules/operations/routes.ts)均在写事务内[复核账号与角色](../backend/src/modules/auth/articleRoles.ts)。会话失效返回 401，角色变化返回 403，版本冲突返回 409。后台对角色、样稿、文章及 Agent 授权的实际变更和对应记录一并提交。Agent 签发与解冻单独保留动态码验证结果，业务冲突后仍需新码。验收见[运营后台](features/运营后台.md#b1-本地验收)。
- [公开读取条件](../backend/src/modules/operations/sampleVisibility.ts)同时核对发布状态、可见范围和隐藏标记。详见[版本流转](features/内容与社区.md#版本流转)。
- 测评页从 `GET /api/ability` 获取 `scope`，在后续请求中用 `X-Ability-Scope` 核对访客及账号是否变化。主站账号访问 `/api/ability/attempts` 及其子路径时必须传该头。游客和旧测评账号兼容省略。缺少必需的头或作用域冲突返回 412。该头本身不授予权限。详情见[账号与资料](features/账号与资料.md)。
- `PUT /me/state` 需带当前 `revision`。作者修改稿件使用 `version`。版本冲突返回 409，客户端应保留本地修改并读取最新记录。
- 申请以访客身份和幂等键去重。同键同内容返回原记录，不同内容返回 409。咨询价格取自数据库，提交后保留清单。申请状态为 `pending`，不产生支付与发货。
- 默认每 IP 每分钟 180 次请求，健康检查除外。每个访客每小时最多提交 10 条申请、发布 5 篇稿件、上传 20 张图片。写入校验来源与请求类型，JSON 上限 128 KiB，图片使用独立的二进制请求。

## 主站 API

[主站 API 指南](features/主站API.md)提供可运行的请求示例、鉴权说明和错误处理。执行 `npm run api:docs` 打开[本机 Swagger UI](http://127.0.0.1:3137/)，逐项查看请求和响应。完整定义在 [main.openapi.json](../shared/main.openapi.json)。调试服务使用临时数据，不向主站挂载调试路由。

新增或修改接口时一并更新[定义与契约测试](features/主站API.md#接口变更时同步维护)，执行 `npm run api:generate` 和 `npm run docs:check`。日常接入使用生成的文件。

下表省略 `/api` 前缀。通常返回 JSON，错误格式为 `{"error":"说明"}`。图片和 SSE 使用各自的内容类型。`/me/state` 的旧测评字段与 `/ability` 的五维测评答卷分开存储。

| 方法与路径 | 行为 |
| --- | --- |
| GET /health | `{status:"ok"}`，同时验证数据库可读，不泄露路径 |
| GET /auth/session、POST /auth/login、/auth/logout | 本站登录与当前会话，已绑定验证器需提交动态码 |
| POST /auth/register、/auth/resend、/auth/verify、/auth/forgot、/auth/reset | 注册、验证、找回密码与历史资料认领确认 |
| GET /auth/sessions、DELETE /auth/sessions/:id | 查看本人会话或退出指定设备 |
| POST /auth/password、/auth/mfa/setup、/auth/mfa/confirm | 改密、设置验证器与确认动态码 |
| GET /content/catalog | 页面启动目录与旧版配置 |
| GET /content/:kind | kind 为 news、courses、gear、tiers |
| GET /content/:kind/:id | 内容详情，不存在返回 404 |
| GET /me/state | `{revision,assessment,learning,bag,recommendation}` |
| PUT /me/state | assessment 为 `{answers:{questionId:optionId},step,completed}`。learning 为课程 ID 到 selected/learning/completed 的映射。bag 为 `{productId,quantity}[]`。recommendation 输入忽略，服务端生成 |
| POST /requests/compute | `{idempotencyKey,email,name,tier,scenario,consent:true}`。scenario 为个人实践/高校实验班/Agent 自动化 |
| POST /requests/inquiry | `{idempotencyKey,email,name,consent:true}`。条目取服务端已保存清单，不能由客户端改价 |
| GET /requests | 当前浏览器最近 100 条记录 |
| GET /requests/:id | 单条所属记录 |
| GET /articles?section=news\|literacy | 公开的玩家投稿列表（不含正文），按发布时间倒序，最多 100 条 |
| GET /articles/:id | 公开的玩家投稿详情，含正文 |
| POST /articles | 创建投稿，返回作者视图。前线默认送审，基地允许直接发布。发布和编辑时同时核验封面、正文插图的上传归属，未授权或失效的上传引用返回 400 |
| GET /feed 与 /feed/events | 分类、分页、搜索、热榜及 SSE 通知 |
| GET /profile/card、GET /profile、PUT /profile、GET /profile/export | 已登录用户的资料卡、主页详情、编辑及导出 |
| GET /profiles/:id 与 /profiles/:id/avatar | 公开主页，按可见性设置返回 |
| GET、PATCH、DELETE /profile/articles/:id | 作者读取、编辑、调整发布状态和删除。PATCH 用于移入回收站等状态变更，DELETE 用于永久删除 |
| GET /profile/articles/:id/history | 作者查看自己的操作历史，按版本倒序返回 |
| GET /reviews、GET /reviews/:id、POST /reviews/:id | [审核接口](../backend/src/modules/content/reviews.ts)。队列、查看版本、批准发布或填写原因退回。禁止自审 |
| GET /operations/session、GET /operations/events | 当前运营身份、检索审核记录。管理员另可查询上下架、样稿展示和角色变更 |
| GET 和 PATCH /operations/sample-visibility | 管理员查看或调整首页、前线和基地的排版样稿展示，提交当前版本和目标状态 |
| /operations/ai 及其子路径 | 仅管理员可用。模型接入、授权、模型任务、技能、稿件接口见[AI 运营接口](features/主站API.md#ai-运营接口) |
| GET 和 POST /operations/agents、POST /operations/agents/:id/revoke | 管理员签发和接替须提交新的动态码。查询含告警投递状态。开关关闭后仍允许查询及撤销 |
| GET /operations/agents/events、POST /operations/agents/freeze | 管理员检索审计、告警。紧急冻结可立即执行，解冻需新的动态码且已撤销凭证仍失效 |
| /agents/v1 下的 13 个操作 | [HTTP 与 MCP 对照](features/前线Agent接入.md#http-接口)，仅开放前线。长期凭证只用于换证，业务使用短令牌。写入需 Origin，换证外的写入另需 Idempotency-Key |
| GET /operations/articles、GET 和 POST /operations/articles/:id | 搜索与查看文章。管理员可下架、查看已下架稿和恢复原公开版本 |
| GET /operations/users、PATCH /operations/users/:id | 管理员查看站内账号，按角色版本调整授权。见[运营权限表](features/运营后台.md#权限与授权) |
| GET、POST /articles/:id/comments，DELETE /articles/:id/comments/:commentId | 列表、新增和删除评论，详见 [comments.ts](../backend/src/modules/community/comments.ts) |
| GET /ability，/ability/attempts 与 /ability/auth 下的操作 | [测评会话、答卷、领取和邮箱验证](features/AI能力测评.md)。各方法和参数见 [OpenAPI](../shared/main.openapi.json) 的 AI 能力测评分组 |
| POST /uploads | 上传二进制图片，登录作者带会话 Cookie 与 `X-AidaPass-Account`。无凭证或保存前会话失效返回 401。成功返回 201 和 `{url,mime,bytes}` |
| GET、HEAD /uploads/:name | [读取规则](features/内容与社区.md#封面和正文图的访问权限)适用于完整、条件和范围请求。按引用状态核验身份。审核身份可看待审配图，已下架原版的专属图片仅管理员可看。缺少访问权或文件不存在返回 404。无效凭证返回 401。图片响应使用 `Cache-Control: private, no-store` |

## 本地验证与维护

在根目录执行 `npm test -w backend` 可先构建再运行[后端测试](../backend/tests/)。`npm run shop:test` 只检验模拟交易。跨工作区约束、主站隔离和联调台挂载由[集成测试](../tests/workspaces.test.mjs)覆盖。

使用数据库工具前先运行 `npm run build:api`，并将 `DATABASE_PATH` 指向目标库的绝对路径。`npm run db -- check` 和 `npm run db -- backup /absolute/path/to/snapshots` 只读打开原库。迁移前先在副本上演练，参考[账号初始化、恢复和认领测试](../backend/tests/native-accounts.test.mjs)、[迁移测试](../backend/tests/backup.test.mjs)和[部署手册](DEPLOYMENT.md)。
