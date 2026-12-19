# 主站 API 调试与接入

[文档首页](../../README.md) · [OpenAPI 3.1 文件](../../shared/main.openapi.json) · [后端模块](../BACKEND.md) · [账号权限表](账号与资料.md)

## 打开 Swagger UI

在仓库根目录使用 Node.js 24。首次检出或开发依赖变更后先运行 `npm ci`，然后执行下列命令。

```sh
npm run api:docs
```

打开 [Swagger UI](http://127.0.0.1:3137/) 查看各接口的参数、必填项、请求样例、响应结构与错误说明。可下载 [OpenAPI JSON](http://127.0.0.1:3137/openapi.json)，也可直接把仓库内的 JSON 文件导入支持 OpenAPI 3.1 的工具。导入后将服务器地址设为 `http://127.0.0.1:3137`，路径已包含 `/api`。若端口被占用，在 PowerShell 中用 `$env:API_DOCS_PORT = '3138'` 换端口，再启动服务并相应调整地址。

[调试服务](../../scripts/main-api/server.mjs)只监听本机，使用主站路由、内存 SQLite、临时上传目录和模拟身份。使用虚构资料，每次启动都是独立环境。同一实例中的使用者共享测试数据和最近一封模拟邮件。按 Ctrl+C 正常停止时清理临时上传文件。重启后需重新创建测试记录。主站部署不提供此服务及模拟账号。

| 对接目标 | 使用的接口定义 | 身份 |
| --- | --- | --- |
| 主站页面、内容、资料、测评与运营 | [main.openapi.json](../../shared/main.openapi.json) | 访客 Cookie、主站会话 Cookie 与账号核对头、测评作用域与旧测评会话 |
| 主站前线 Agent 客户端 | [main.openapi.json](../../shared/main.openapi.json) · [接入方式](前线Agent接入.md#连接主站) | 管理员在同一实例签发的独立令牌 |
| 独立本机前线联调 | [editorial.openapi.json](../../shared/editorial.openapi.json) · [接入指南](前线Agent接入.md) | 独立的写稿、审核、发布凭证 |
| 本机装备交易 | [openapi.json](../../shared/openapi.json) · [联调说明](装备交易.md) | 交易联调台身份 |

## 第一次调用

主站契约 **4.17.0** 共 115 个操作。手动运行前线联网成稿时，可临时调整篇数、篇幅、检索词和配图，也可按篇补充写作要求。采编工具可选择火山方舟 Agent Plan 的 Seedream 5.5 配图。内置采编可连续建稿，保留外部 Agent 的每小时 5 篇限制。[AI 运营接口](#ai-运营接口)支持修改岗位所属栏目，运行记录和岗位稿件均返回执行时的栏目。4.11.0 新增采编工具配置、[前线联网成稿](#前线联网成稿)和稿件核查记录。运营端请重新导入 [main.openapi.json](../../shared/main.openapi.json)。

4.6.0 新增[模型 ID 检索](运营后台.md#检索模型-id)，支持同一服务商复用密钥，账号角色、采编和外部 Agent 授权及撤销无需填写原因。4.5.0 扩展了[模型服务商](运营后台.md#模型服务商)选项。4.4.0 新增 3 个[模型接入接口](#ai-运营接口)。4.3.0 更新了[测评权限与报告](AI能力测评.md)，4.2.0 新增 8 个内置采编操作。从 3.0.0 升级还需更新[签发与解冻](#agent-签发与解冻)请求及告警投递状态，同步[撤稿申请筛选](运营后台.md#处理撤稿申请)。5 个[授权管理接口](运营后台.md#接口与冲突处理)由管理员使用。外部 Agent 使用的 13 个[前线客户端接口](前线Agent接入.md#http-接口)仍沿用 `/api/agents/v1`，无需传管理员动态码。

展开一个分组和接口，点 **Try it out**，确认参数后点 **Execute**。先试 `GET /api/health`，应返回 `{"status":"ok"}`。主站可按下述流程注册测试账号，也可选择页面顶部的模拟身份。身份切换只影响后续请求，历史响应仍保留在调试页。

### 主站注册、登录和安全设置

1. 顶部保留“主站会话或游客”。向 `POST /api/auth/register` 提交用户名、邮箱、12–128 位密码。打开“模拟邮箱”，将最新一封主站验证邮件的 `token` 提交到 `POST /api/auth/verify`。需要重发时使用 `POST /api/auth/resend`。正式邮件链接用 `/login.html#verify=…`，令牌有效期 60 分钟，用后失效。
2. `POST /api/auth/login` 提交 `login`（用户名或邮箱）与 `password`。若返回 `{"mfaRequired":true}`，再提交原登录信息和六位字符串 `code`。返回 `user` 才算登录成功。浏览器保存 HttpOnly Cookie `aidapass_member`，脚本需保留同一个 Cookie 容器。
3. 读取 `GET /api/auth/session` 核实是否已登录，游客得到 `{"user":null}`。受保护的主站操作还要将当前预期账号的 `encodeURIComponent(user.id)` 写入 `X-AidaPass-Account`。登录账号 ID 与公开主页 ID 分开。账号不匹配时停止操作，重新确认归属，避免自动切换账号重试。读取公开图片不要求该请求头。
4. `GET /api/auth/sessions` 显示登录设备和会话 ID。撤销指定设备用 `DELETE /api/auth/sessions/{id}`，退出当前会话用 `POST /api/auth/logout`，两者均发送 `{}`。退出时建议保留账号核对头，避免退出其他标签页刚切换到的账号。
5. 用 `POST /api/auth/mfa/setup` 核对密码后把返回的密钥导入验证器。10 分钟内在同一会话用 `POST /api/auth/mfa/confirm` 提交动态码。绑定成功后其他会话失效，已使用的动态码不能重复使用。调试页仅使用临时验证器条目，不要截图或记录密钥。
6. 已登录时用 `POST /api/auth/password` 传入当前密码和新密码。已绑定验证器的账号还须传入当前动态码。忘记密码时先调用 `POST /api/auth/forgot`，再把重置链接 `/login.html#reset=…` 中的令牌和新密码提交到 `POST /api/auth/reset`。重置令牌有效期 30 分钟。修改或重置密码会退出所有主站会话。

0 号管理员只能由服务器维护人员初始化，常规调试服务不预设该账号。其主站身份为 `role=super_admin`、`number="000000"`，运营会话返回 `role=admin` 和 `owner=true`。授予或撤销管理员角色时，仅 0 号账号可调用 `PATCH /api/operations/users/{id}` 完成操作，需同时提交版本、目标角色和新的动态码 `code`。提权前目标账号须已绑定验证器。变更生效后目标账号原有会话和邮件链接失效，需重新登录。遇到 401 或 403 时应停止操作，重新核对[运营身份与权限](运营后台.md#权限与授权)。

### 试用内容、资料和运营接口

资料卡中的 `articleRole` 表示投稿与运营角色。投稿和上传要求登录，投稿是否已公开以响应的 `state` 为准。以下用模拟身份体验不同角色，登录接口保持独立。

| 场景 | 操作顺序和检查点 |
| --- | --- |
| 创建资料 | 选择账号甲，执行 `PUT /api/profile` 的示例。复制响应里的 `profile.id`，填入 `GET /api/profiles/{id}`。示例隐藏了个人介绍，访客视图的 `bio` 应为空。切到乙读取 `GET /api/profile/card`，首次返回 `profile: null` |
| 前线投稿 | 选择作者甲，执行 `POST /api/articles` 的前线示例。保存响应的 `id` 和 `version`，确认 `state` 为 `pending`。此时公开详情返回 404 |
| 查看与批准 | 切换到审核员乙，打开 `GET /api/reviews` 队列并读取 `GET /api/reviews/{id}`。在 `POST /api/reviews/{id}` 使用刚读取的版本号，例如 `{"version":1,"decision":"approve"}`。批准后游客可见 |
| 下架与恢复 | 切换到管理员，读取 `GET /api/operations/articles/{id}`。向同一路径 POST `{"version":2,"action":"take_down","reason":"核对图片授权"}`，使用实际版本号。再以返回的新版本和 `restore` 恢复。检查 `GET /api/operations/events?articleId=稿件ID` |
| 排版样稿 | 调试库预置了 `sample-news-docs`。管理员读取 `GET /api/operations/sample-visibility`，初始为 `{"enabled":false,"version":0}`。向同一路径 PATCH `{"enabled":true,"version":0}` 后，访客可在 `GET /api/feed?section=news&samples=1` 和 `GET /api/articles/sample-news-docs` 查看样稿。用返回的版本号将 `enabled` 改为 `false`，再查详情应返回 404。管理员可在 `GET /api/operations/events?kind=samples` 查看变更 |
| 账号权限 | 管理员在 `GET /api/operations/users` 查找已创建资料的甲。用 `PATCH /api/operations/users/{id}` 调整为 `reviewer`，提交当前版本。切换到甲，核对 `GET /api/operations/session`。用管理员将甲改回 `author` 后再查，应返回 403 |
| 退回与重提 | 用 `{"version":1,"decision":"reject","note":"请补充项目来源"}` 退回待审版本。切回甲，以新版本号向 `PATCH /api/profile/articles/{id}` 提交 `{"version":2,"action":"republish"}`。用 `GET /api/profile/articles/{id}/history` 查看记录。每次都以实际版本为准 |
| 已公开稿改稿 | 在作者管理接口提交完整 `edit`。前线改稿复审期间游客仍读原文。提交 `withdraw` 会撤下原版并把最新内容转为草稿。详见[版本流转](内容与社区.md#版本流转) |
| 配图 | 用 `POST /api/uploads` 选择媒体类型和文件，发送原始字节。上传期间退出登录或会话被撤销，保存前会返回 401。收到 201 后将 `url` 放入稿件的 `cover` 或正文，继续使用同一上传身份。读图接口的 `name` 只填文件名。访问权限见[内容与社区](内容与社区.md#封面和正文图的访问权限) |
| 清单与咨询 | 先读取 `GET /api/me/state`，按当前 `revision` 执行 `PUT /api/me/state` 保存包含装备的完整清单，再执行 `POST /api/requests/inquiry`。保持同一浏览器可从 `GET /api/requests` 查看记录 |
| 测评与邮件 | 游客以 `quick` 创建 10 题答卷。测试 `full` 请先用主站注册、模拟邮箱验证、登录流程，调试台的模拟身份无法代替会话。登录后重新读取 `GET /api/ability`，确认 `canStartFull=true`，将 `scope` 填入 `X-Ability-Scope` 后创建 46 题答卷。保存、提交和读取时沿用此头。答卷 ID 与 `revision` 取自实际响应 |

下列 PowerShell 示例在新启动的本机调试实例中注册一个虚构账号、验证模拟邮件、登录并更新公开资料。模拟邮箱仅供此服务使用，真实站点从用户邮件链接取令牌。

```powershell
$base = "http://127.0.0.1:3137"
$headers = @{ Origin = $base }
$client = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$post = @{ Method = "Post"; Headers = $headers; WebSession = $client; ContentType = "application/json" }
$account = @{ username = "example_user"; email = "example_user@example.com"; password = [guid]::NewGuid().ToString() }
Invoke-RestMethod @post -Uri "$base/api/auth/register" -Body ($account | ConvertTo-Json)
$mail = (Invoke-RestMethod -Uri "$base/__docs/mail").mail
if ($mail.source -ne "member" -or $mail.kind -ne "verify") { throw "Expected test verification email" }
Invoke-RestMethod @post -Uri "$base/api/auth/verify" -Body (@{ token = $mail.token } | ConvertTo-Json)
$login = @{ login = $account.username; password = $account.password }
$result = Invoke-RestMethod @post -Uri "$base/api/auth/login" -Body ($login | ConvertTo-Json)
$headers["X-AidaPass-Account"] = [uri]::EscapeDataString($result.user.id)
$profile = Invoke-RestMethod -Method Put -Uri "$base/api/profile" -Headers $headers -WebSession $client -ContentType "application/json" -Body '{"nickname":"Demo A","bio":"hardware","bioVisible":false}'
(Invoke-RestMethod -Uri "$base/api/profiles/$($profile.profile.id)").profile | Format-List id,nickname,bio
Invoke-RestMethod @post -Uri "$base/api/auth/logout" -Body '{}'
```

主站首页、前线和基地请求内容流时使用 `samples=1`，实际是否展示由运营后台控制。省略该参数或传 `0` 会排除样稿。仅在开关开启、栏目有公开样稿且请求第一页时，`hasSamples` 为 `true`，并不表示当前结果一定包含样稿。使用当前版本重复提交相同开关值不会增加版本或日志。提交过期版本返回 409。

实时流保持长连接。在 PowerShell 中用 `curl.exe -N "http://127.0.0.1:3137/api/feed/events?section=news"` 查看分段响应。收到 `data: changed` 后重新请求栏目列表，用 Ctrl+C 退出。

### AI 运营接口

管理员在[AI 运营中心](运营后台.md#ai-运营中心)接入一次模型后，各岗位按授权读取本栏目的公开数据。每个岗位单独保存自己的稿件，管理员无需采编授权即可查看和修改岗位文字稿。仅前线岗位能转存为内置采编草稿，需另行授权采编。请勿在 Swagger、演示站、任务材料或 Skill 中输入真实 API Key。3137 调试台拦截模型目录查询、保存、断开和采编工具写入请求。演示身份只能查看模拟配置，不能保存工具密钥或配置联网成稿。

以下路径均相对 `/api/operations/ai`。管理员通过主站会话操作，需附带账号核对头，写请求还需同源 Origin。接入、更换、断开模型和签发采编授权都需要本人新的六位动态码。内置身份在「Agent 管理」标记为 `internal: true`，不能换取外部令牌。主站是否允许外部 Agent 接入不影响这里的操作。

| 方法与相对路径 | 主要输入和返回 |
| --- | --- |
| GET 根路径 | 模型名称、全站当日调用次数和上限、当前采编授权、最近 20 次采编运行 |
| GET `/model` | 读取配置来源 `source`、版本 `version`、服务商 `provider`、模型 ID `name`、每日上限及可选服务商 `providers`。配置响应不返回 API Key |
| POST `/model/ids` | 提交 `version`、`provider`。公开目录不提交 `key`，其他目录可提交新密钥或沿用同服务商已保存的密钥。返回 `ids` 和 `truncated`，不修改配置，无需动态码 |
| PUT `/model` | 提交 `version`、服务商 ID `provider`、模型 ID `name` 和动态码 `code`。首次接入或切换服务商须提交 `key`，同服务商可省略以复用现有密钥。后端按服务商固定地址测试连接，可能产生费用，成功才保存并返回新配置 |
| DELETE `/model` | JSON 请求体传入 `version` 和 `code`，断开已保存的模型并返回新版本。要停用密钥，还需在服务商处撤销 |
| GET `/tools` | 返回工具配置版本 `version`、是否已保存搜索和生图密钥 `search`、`images`、生图服务商 `imageProvider`（未配置时返回兼容值 `openai`）、模型 `imageModel`、每日生图请求上限 `imageLimit` 和当日已用次数 `imageUsed`。不返回密钥 |
| PUT `/tools` | 提交工具 `version`、新动态码 `code`、`imageLimit`（0–50，默认 0 禁用生图）。`searchKey` 使用 Tavily 密钥，`imageProvider` 选 `seedream` 时，`imageKey` 需使用方舟 Agent Plan 专属密钥。选 `openai` 时使用 OpenAI 密钥。切换服务商时同时提交新密钥。提交方舟密钥时必须显式指定 `seedream`，首次提交密钥未选服务商时沿用旧版 OpenAI 语义。密钥省略则保留，传 `null` 移除，替换时提交 8–512 个可见 ASCII 字符。成功返回更新后的配置 |
| GET、POST `/jobs` | 列出岗位及各自当日用量。创建最多 64 个岗位，提交 `name`、`area`、`instruction`、`permissions`、`skills`、`dailyLimit`、`dailyAt`、`enabled`。前线可选填 `press` 配置联网成稿。启用时另传本人新的动态码 `code`，201 返回岗位和初始版本 |
| PUT、PATCH `/jobs/{id}` | PUT 提交最新 `version` 和完整配置，可更改 `area`。保存后为启用状态时另传新动态码。PATCH 只传 `version` 和 `enabled: false` 暂停，无需动态码 |
| GET、POST `/jobs/{id}/runs` | GET 读取该岗位最近 20 次手动和定时任务。POST 传新 UUID `requestId`、岗位 `version` 和 `prompt` 手动执行一次。没有补充要求时 `prompt` 传空字符串，[联网成稿](#前线联网成稿)可另传逐篇要求 `articlePrompts` 和本次成稿设置 `press` |
| GET `/jobs/{id}/drafts` | 返回本岗位稿件 `items` 和筛选后的总数 `total`。默认排除回收站，传 `trash=1` 只查回收站。可传 `limit`（1–100，默认 20）、`offset`（非负整数，默认 0）、`q`（标题关键词，最多 80 字）、`runId`（UUID）和 `status`（`private`、`draft`、`pending`、`rejected`、`published`）。空筛选项省略 |
| PUT `/jobs/{id}/runs/{runId}/drafts/{position}` | 修改一篇 `private` 文字稿。提交文字稿最新 `version`、`title`（单行 1–80 字）、`summary`（可留空，最多 160 字）、`body`（纯文字 1–24000 字）。不支持插图，返回更新后的完整文字稿 |
| PATCH `/jobs/{id}/runs/{runId}/drafts/{position}` | 提交 `action`（`trash`、`restore` 或 `purge`）、最新 `version` 和稿件 `id`（文字稿传 `null`）。成功返回 `{"ok":true}` |
| POST `/jobs/{id}/runs/{runId}/drafts` | 当前岗位和目标批次的 `area` 均须为 `news`，否则返回 409。对已完成的选题传 `{}`，将本次剩余文字稿按最新内容转存。跳过回收站和已彻底删除的稿件，保留原序号。重复转存不会新建重复稿件或覆盖人工修改 |
| POST `/grant` | `days`、`dailyLimit`、`code`。创建或接替内置采编，返回最新状态 |
| GET、POST、PATCH `/skills` | 查看版本列表。新增时提交完整 `markdown` 和最新 `baseVersion`，新建为 0，201 返回未启用版本。启停提交 `name`、`version`、`active` 和 `currentVersion`，无启用版时填 0 |
| GET `/articles`、`/articles/{id}` | 读取自有稿件列表及近期公开标题，按稿件 ID 读取署名 `author`、封面 `cover`、正文和来源。联网稿件可带只读核查记录 `report`。其他身份的稿件返回 404 |
| POST `/articles/{id}/images` | 发送 JPEG、PNG、WebP 或 GIF 图片原始字节，单张不超过 8 MiB。201 返回 `url`、`mime` 和 `bytes`。在采编授权有效时，管理员携带会话和账号核对头访问该 `url` 预览 |
| PUT `/articles/{id}` | 人工保存草稿或退回稿。提交新 UUID `requestId`、稿件最新 `version`、`title`、`tag`、`summary`、`body`、`cover` 和 `sources`。清空封面传 `null`，暂存时来源可传 `[]`。返回更新后的稿件详情 |
| POST `/runs` | 以新 UUID 作为 `requestId`。试写 `ask`、写稿 `create`、修订 `revise` 提交 `prompt` 和可选的 `skills` 名称数组，后两项需 `sources`。修订和送审 `submit` 还要传 `articleId` 和 `version`。送审不传模型材料 |

**修改所属栏目**时，`area` 可选前线 `news`、基地 `community`、装备 `gear` 或能量仓 `energy`。前线岗位省略 `press` 保留原联网配置，传 `null` 切回站内选题。改到其他栏目时，省略 `press` 或传 `null` 均清除原配置，传非空配置返回 400。岗位 ID、当日用量和历史稿件保留。每条运行记录、岗位稿件列表条目（含回收站）及编辑文字稿的返回值都含 `area`，表示该批次执行时的栏目。

**查看本次选题**。岗位手动或定时运行成功后，每个选题自动保存为一篇稿件，每次最多 5 篇。用运行记录的 `id` 作为 `runId` 查询 `GET /jobs/{id}/drafts?runId={runId}`。例如一次返回 5 个选题，列表中就有 5 篇，`position` 依次为 0–4。省略 `runId` 时按最近运行在前、同次运行按原顺序排列。运行记录中的 `drafts` 和 `draftMessage` 仅反映采编转存情况。

**修改文字稿**。`status=private` 的稿件包含标题、摘要、正文，`id` 为 `null`。保存时使用原始 `runId` 和 `position`，不能用当前分页内的行号。若版本过期或已转为采编稿件，返回 409，请重新查询。用其他岗位的运行 ID 查询会得到空列表，修改会返回 404。

**回收站**。从岗位列表取原始序号和当前稿件版本。例如对第一版文字稿提交 `{"action":"trash","version":1,"id":null}`。采编稿需要有效采编授权，仅限没有公开版本的 `draft` 和 `rejected`，含 `hasPublishedVersion:true` 的稿件不能移入。移入后用 `GET /jobs/{id}/drafts?trash=1` 查询移入时间 `trashedAt` 和新版本。使用该版本和稿件 ID 提交 `restore` 还原，或在用户确认后提交 `purge` 彻底删除。彻底删除后无法还原，原始运行报告和操作日志仍保留。

**前线转存与送审**。采编授权有效且额度足够时，普通前线选题自动转存为采编草稿。内置采编每批最多 5 篇，可连续多批建稿，通用写入频率上限为每个采编身份每小时新建 120 篇。未授权或写入过于频繁时，普通选题保留岗位文字稿，之后可按运行 ID 整批转存。转存后按稿件 `id` 读取详情，将上传图片的站内路径写入封面或正文，补充 1–10 个经人工核对的 HTTPS 来源并保存，再用最新稿件版本单独送审。转存、人工保存和送审都不会再次调用模型，审核通过后才公开。

岗位的 `area` 取 `news`、`community`、`gear`、`energy`，依次对应前线、基地、装备、能量仓。`permissions` 可选择本栏目的公开条目 `catalog` 和汇总数量 `metrics`，传空数组时不读取栏目数据。能量仓不提供真实用量或账单。`skills` 填 0–3 个已启用的技能名。岗位请求不携带服务商、模型 ID 或密钥。

尚未接入模型时可用 `enabled: false` 暂存。`dailyAt` 传 `null` 仅手动运行，传北京时间 `HH:mm` 则允许服务器在该时刻起的 15 分钟内执行一次。岗位 `dailyLimit` 为 1–100 次，手动与定时调用合计，同时计入全站额度。两种额度都在 UTC 零点（北京时间 08:00）重置。

当 `source` 为 `none` 时可首次接入，`saved` 时可更换或断开。使用 `providers[].id` 选择服务商，`suggestedModel` 提供模型 ID 参考。以本次 GET 返回的选项为准，不提交请求地址。服务端会拒绝能识别出归属冲突的密钥。对于聚合平台，使用聚合平台签发的密钥，并保留模型 ID 中的组织和路径。服务器配置 `environment` 和模拟身份 `demo` 只读。遇到 409 先重新读取配置并核对版本。每个 API 进程每分钟最多检索 12 次、测试 5 次。检索每次最多 5 页、1000 个 ID，超时 12 秒。测试失败会保留原配置，重试时请使用新的动态码。

接入 [OpenCode Go](https://opencode.ai/docs/console/go/) 时，`provider` 填 `opencode-go`，`name` 可填 `kimi-k3`。如果从 OpenCode 复制了 `opencode-go/kimi-k3`，服务端会移除前缀，保存并返回 `kimi-k3`。请使用已订阅 Go 的工作区密钥。以 `oc_sk_` 开头的密钥不能用于其他服务商。

相同身份使用同一任务编号重试相同参数返回已有任务，检查 `status`、`output` 和版本字段。改变参数、技能未启用、版本过期或任务冲突返回 409。达到限额返回 429。模型返回异常（包括服务商明确报告输出被截断）、未配置、超时分别返回 502、503、504。连接测试最多等待 30 秒。普通岗位和采编工作台生成最多等待 180 秒，客户端建议预留 200 秒。完整输入输出样例见[主站契约](../../shared/main.openapi.json)的「AI 运营」。本地 3137 可检查管理接口和未配置行为，模拟写稿请用 [3177 演示](运营后台.md#ai-运营中心)。

#### 前线联网成稿

1. 使用主站管理员会话，接入共用文本模型并签发内置采编授权。先 `GET /tools` 读取配置版本，首次为 0。通过 `PUT /tools` 保存检索密钥和配图设置。服务端加密保存并记录 `ai:tools-save`，不会在保存时调用工具验证密钥。运行时调用外部服务可能产生费用。
2. 在前线岗位（`area: "news"`）的创建或更新请求中添加下列 `press` 字段。检索词 `query` 为 2–160 字的单行公开文本，不填链接或邮箱。岗位职责和补充要求用于指导选题与写作。请求中不填密钥。

```json
{
  "press": {
    "query": "开源语音识别",
    "days": 3,
    "sites": ["github.com"],
    "count": 2,
    "length": "standard",
    "images": "generate",
    "imageCount": 2,
    "art": {
      "style": "editorial",
      "prompt": "蓝白主色，光线柔和，构图简洁",
      "negative": "避免霓虹和密集装饰",
      "cover": "桌面麦克风特写，背景留白",
      "inline": "用连贯的波形示意声音从录入到识别的过程"
    }
  }
}
```

| 参数 | 取值和含义 |
| --- | --- |
| `days`、`sites` | 查最近 1、3 或 7 天的资料。站点可选 `github.com`、`reddit.com`、`x.com`、`youtube.com`、`kickstarter.com`，不可重复。空数组允许全网检索并补查早期公告作为背景。指定站点后只查选定站点，检索不到时不会自行扩大范围 |
| `count`、`length` | 每次目标 1–5 篇。`brief` 为 400–600 字，`standard` 为 800–1200 字，`deep` 为 1500–2200 字 |
| `images`、`imageCount` | `none` 不配图，`commons` 使用 Wikimedia Commons，`generate` 生成配图，`auto` 优先图库、缺图时生成。每篇配图上限 1–3 张，首张作封面。选 `none` 也需填数量，运行时忽略 |
| `art.style` | 默认 `flat` 扁平概念插画。也可选 `editorial` 科技杂志插画、`isometric` 等距 3D、`sketch` 手绘线稿、`pixel` 像素艺术或 `custom` 自定义 |
| `art.prompt`、`art.negative` | 所有生成图片共用的提示词和希望避免的元素 |
| `art.cover`、`art.inline` | 封面图要求和正文插图要求。只有第 2、3 张使用 `inline` |

`press.art` 和其中各字段均可省略。四项文本各限 400 字，保存时去除首尾空白。额外字段、链接、邮箱或密钥会触发 400。选择 `generate` 或在 `auto` 模式下图库未命中时，生图服务会收到这些要求，其他配图方式下只保存设置。可通过 `GET /jobs` 核对岗位返回的 `press.art`。编辑时省略整个 `press` 可保留原配置，提交新 `press` 时需同时传入想保留的 `art`，传 `"art": {}` 则恢复默认画风并清空提示词。

**本次写作、检索与配图要求**只作用于这次手动运行，不改动岗位和定时任务。上面的岗位默认写两篇标准稿。以下请求改为三篇面向新手的短稿，第一篇讲本地部署步骤，第二篇按通用要求写，第三篇关注使用成本。检索聚焦离线语音识别，每篇生成一张水彩风格的封面。调用 `POST /jobs/{id}/runs` 时使用新 UUID 和岗位的当前版本。

```json
{
  "requestId": "44000000-0000-4000-8000-000000000006",
  "version": 1,
  "prompt": "面向初次接触语音识别的读者，解释必要的术语。",
  "articlePrompts": ["重点介绍本地部署步骤。", "", "说明离线使用的成本。"],
  "press": {
    "query": "开源离线语音识别",
    "count": 3,
    "length": "brief",
    "images": "generate",
    "imageCount": 1,
    "art": { "style": "custom", "cover": "水彩风格的桌面麦克风特写" }
  }
}
```

`prompt` 必传，最多 2000 字，无通用要求时传 `""`。`articlePrompts` 仅联网成稿可用，按第一篇到最后一篇的顺序填写，长度须等于本次篇数（1–5）。如果提交了 `press.count`，以该值为准，省略时按岗位篇数。每项最多 2000 字，空字符串保留篇序，全空等同省略。格式或数量不符返回 400。

手动运行时，只有已配置联网成稿的岗位可以提交 `press`。省略 `press` 沿用岗位设置。传入时须至少包含 `query`、`count`、`length`、`images`、`imageCount`、`art` 中的一项，取值要求与岗位相同，省略的项继续沿用。传 `null`、空对象或其他字段（如 `days`、`sites`）均返回 400。

只改检索词可传 `"press": { "query": "开源离线语音识别" }`。提供 `art` 时会整体替换本次生图要求，例如上面的示例不会沿用岗位的通用提示词。传 `"press": { "art": {} }` 可在本次恢复默认画风并清空提示词。重试须沿用原编号和参数，修改要求、篇序或本次成稿设置后须换新编号，否则返回 409。

**执行与用量**。对已启用的岗位调用 `POST /jobs/{id}/runs`。每次执行占用 1 次岗位额度。服务端将本次设置与岗位设置合并，按生效的篇数 n 和配图设置预检额度。检索前按整批检查通用写入频率，并检查全站是否还有 1 次选题和 n 次写稿的模型调用额度。`generate` 和 `auto` 需要已保存的生图密钥，按最多 n × `imageCount` 张检查当日余额。上例预检 4 次文本模型调用和 3 张生图，改成 `none` 或 `commons` 则无需生图额度。模型和生图按实际发起的调用计数。工具未配置或权限异常请先核对授权和设置，额度不足返回 429。

**进度和验收**。手动联网任务启动后立即返回 `status: "running"`。用 `GET /jobs/{id}/runs` 按运行 `id` 查看 `output` 进度，直到 `done` 或 `failed`。不要反复提交新任务。资料来自 [Tavily 检索](https://docs.tavily.com/documentation/api-reference/endpoint/search)和[网页提取](https://docs.tavily.com/documentation/api-reference/endpoint/extract)，检索覆盖和日期需人工核实。来源不足、配图受限或个别文章未通过检查时，实际数量可能少于目标。通过 `GET /jobs/{id}/drafts?runId={runId}` 查询已保存的草稿。

**核查与送审**。按稿件 ID 查看详情，`report.checks` 列出待核事项，`report.sources` 仅列本篇采用的至多 5 条来源，含 `url`、`title` 和可选的发布时间 `publishedAt`、原文匹配引句节选 `quote`。`report.images` 包含署名 `credit`，以及可用的原图链接 `source`、授权说明 `license` 和作者 `creator`。人工保存时不回传 `report`。核实原文、配图许可及署名后再单独送审，任务不会自行发布。

### Agent 签发与解冻

0 号和普通管理员均使用自己的登录会话、账号核对头和同源 `Origin`。首次签发、接替旧身份、变更权限后重新签发和解除冻结，都要在 JSON 中传入本人验证器的六位字符串 `code`。保留前导零，登录或其他操作用过的码不能重复使用。动态码校验通过后，即使本次业务操作因冲突返回 409，重试时也须使用新码。不要把管理员的验证码、会话或验证器密钥交给 Agent。

| 管理员操作 | 请求与结果 |
| --- | --- |
| 签发 | `POST /api/operations/agents` 提交授权范围和 `code`，201 仅返回一次客户端凭证明文。接替时使用原 `profileId` 和相同角色，原凭证须已撤销或到期。全局、身份或该身份的最新客户端被冻结时，接替返回 409 |
| 紧急冻结 | `POST /api/operations/agents/freeze` 提交 `{"scope":"all","frozen":true,"reason":"暂停接入核查"}`。冻结时省略 `code`。针对单个客户端或身份时，`scope` 分别用 `client` 或 `profile`，同时传相应的 `targetId` |
| 解除冻结 | 向同一路径提交 `{"scope":"all","frozen":false,"reason":"已核对授权","code":"012345"}`。目标范围未冻结或已被其他管理员解冻时返回 409，先刷新核对。全局、身份和客户端的冻结状态独立，解冻后原凭证仍无效。需要恢复接入时，等待新动态码再签发 |
| 撤销 | `POST /api/operations/agents/{id}/revoke` 提交空对象 `{}`，无需动态码。撤销后客户端及其短期令牌均失效 |
| 查看撤稿申请 | `GET /api/operations/articles?status=withdraw_requested` 仅管理员可查。结果中的 `status` 仍为 `published`，`withdrawalRequested` 为 `true`。详情中已下架或已被替换的公开版申请带 `historical: true` |
| 查看告警 | `GET /api/operations/agents` 的 `alertCount` 统计站内告警。`notifications.enabled` 表示站外通知是否启用，`pending` 为待投递及等待重试数，`failed` 为重试后最终失败数。可用 `GET /api/operations/agents/events?alerts=1` 查看告警详情 |

示例码 `012345` 只供本机 Swagger UI 的模拟管理员演练。真实请求缺少有效动态码或重复用码会返回 400。出现 429 时暂停验证尝试，紧急冻结和撤销仍可不带验证码操作。签发请求若中断，先查询授权记录，确认没有意外签发。已签发却丢失凭证时应撤销再重新签发。

## 身份与错误处理

- 本机 Swagger UI 提供六个模拟账号，账号甲 `demo-a`（默认作者，可调整）、审核员乙 `demo-b`、管理员 `demo-admin`、认证创作者 `demo-creator`、写稿 Agent `demo-writer`、审核 Agent `demo-reviewer`。甲以外的五个角色由服务端固定。两种旧机器角色仅可查看身份卡，用于验证停用。模拟角色不会触发模型调用。切换到模拟身份后，页面仅向支持模拟的本机接口代填测试凭证和账号核对头。正式主站不接受这些测试凭证。
- 测试外部客户端时，用本页管理员在“Agent 授权”执行 `POST /api/operations/agents`，只把本机测试凭证填入“Agent 凭证”。页面用长期凭证换取短令牌，也可直接填短令牌。该输入只用于 `/api/agents/v1/`，换证以外的写操作另用 `Idempotency-Key` 请求头。同键重试原样返回首次成功回执。不要输入真实凭证。调试响应在页面上保留，完成后清除输入并刷新页面。运营演示与 Swagger 的凭证无法通用。
- 主站、访客及测评分别使用服务端下发的 HttpOnly Cookie。浏览器自动维护，脚本客户端要保存并回传。调试服务在名称前加 `docs_<端口>_`，避免覆盖其他本机实例的 Cookie。主站 Cookie 名和鉴权方式见 OpenAPI 的 `securitySchemes`。
- 写入请求须带站点 `Origin`，浏览器同源调用自动附带。除图片上传外使用 `application/json`，无参数写操作也要发 `{}`。JSON 上限 128 KiB，图片上限 8 MiB。示例中的 ID、版本、令牌需用对应请求的实际返回值替换。
- 投稿与申请首次创建返回 201。网络中断用原身份、原 `idempotencyKey` 和原内容重试。投稿仍在初始版本时返回 200，已经修改、审核或彻底删除的稿件返回 409。先查作者主页和操作历史，避免把重试当作新稿。新建另一条记录要换 UUID。换账号后也要换新键。
- 常规错误格式为 `{"error":"说明"}`。读图时先检查状态码，文件缺失、无权读取或请求范围越界均返回 404，GET 返回 JSON 错误，HEAD 没有响应体。

| 状态 | 建议处理 |
| --- | --- |
| 400、413、415 | 核对字段、请求体大小和媒体类型 |
| 401、403 | 核对所用身份、凭证有效期、操作权限、邮箱验证或站点来源。避免以游客身份重放登录写请求 |
| 404 | 资源不存在或当前身份不可见。先核对地址和归属 |
| 409 | 检查版本号、幂等键和业务状态，保留本地修改后读取最新记录 |
| 412 | 测评作用域不匹配或主站用户访问答卷时遗漏 `X-Ability-Scope`。重新读取测评首页并确认归属 |
| 429 | 暂停请求，优先遵循返回的 `Retry-After`，并检查对应业务限额 |
| 500、503 | 先检查服务和依赖状态。测评注册可能已经创建账号，邮件失败时先确认当前会话再重发 |

## 接口变更时同步维护

1. 对照[主站路由](../../backend/src/app.ts)，在[定义目录](../../scripts/main-api/)按业务修改 `auth.mjs`、`visitor.mjs`、`profile.mjs`、`content.mjs`、`reviews.mjs`、`operations.mjs`、`agents.mjs`、`ai.mjs` 或 `ability.mjs`。通用请求头与错误响应在 [helpers.mjs](../../scripts/main-api/helpers.mjs)，汇总入口在 [contract.mjs](../../scripts/main-api/contract.mjs)。
2. 在[主站契约测试](../../tests/main-api.test.mjs)加入可执行的成功调用及重要失败分支。新子路由挂载点、同一路径下不同业务类型和需公开的隐式 HEAD 方法要明确登记。
3. 运行 `npm run api:generate` 生成共享 JSON 并查看操作数量。运行 `npm run docs:check` 检查文档链接、生成文件、OpenAPI 结构、示例、实际注册路由和 HTTP 返回数据。更新后重启调试服务。
4. 提交变更时一并保留定义、生成文件和测试。发布前按[后端开发说明](../BACKEND.md)跑全仓检查。本机模拟覆盖不了真实邮件投递、生产 Cookie 配置和反向代理，目标环境另按[复测清单](账号与资料.md#目标域名复测)验收。
