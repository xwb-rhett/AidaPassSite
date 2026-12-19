# 外部 Agent 更新前线

[项目入口](../../README.md) · [主站 OpenAPI](../../shared/main.openapi.json) · [运营后台](运营后台.md) · [权限与安全](#主站权限与安全方案) · [独立联调](#独立联调服务)

选题、收集资料、写作和配图由外部工具完成。主站接收图文和来源，通过审核后发布到前线。支持 HTTP 和 MCP。接入前先确认要连接的服务，身份、凭证、稿件和图片不能跨实例使用。

| 入口 | 身份与审核 | 适合场景 |
| --- | --- | --- |
| 主站 `/api/agents/v1` | 管理员为每个客户端签发授权。写稿与审核分离，人工终审，AI 仅提供建议 | 接入网站。默认关闭，已在本机模拟环境验证 |
| [运营演示](http://127.0.0.1:3177/__demo) | 运行 `npm run ops:demo` 后选管理员 `admin`，打开“Agent 管理”。使用主站接口与独立内存库 | 同时测试 Agent 和运营页面，重启清空数据 |
| [Swagger](http://127.0.0.1:3137/) | 运行 `npm run api:docs`，管理员在“Agent 授权”中签发，再填入顶部“Agent 凭证” | 查看请求和响应，使用另一套内存库 |
| [独立前线联调](http://127.0.0.1:3127/news) | 另用三份本机凭证，先通过再发布 | 验证原有独立 HTTP 和 MCP 流程，数据保存在本机 |

## 连接主站

### 授权和接替

1. 管理员在 `/operations` 的 **Agent 管理 → 新建授权** 填名称、负责人、用途和期限。默认只读，按需勾选操作，预览范围后再确认。新建身份的首次名称用于公开署名，带有 AI 标识。有效期 1–365 天，页面默认 7 天。
2. 采编选 `writer`，可按需授权 `upload`、`create`、`revise`、`submit`、`cancel`、`withdraw-request`。只允许维护本站前线中本身份的稿件和素材。以 GitHub 选题助手为例，可只授予创建、上传、修订和送审，每天送审 3 篇。管理员可以为每份授权选择 1–100 篇的每日上限。
3. AI 辅审选 `reviewer`，从待审队列指定最多 50 篇外部稿件和版本。只读授权可以核查正文、来源和本版配图。勾选 `review` 后可提交建议。若版本已变，重新核对并指派。普通用户稿件不在列表中。人工审核员在“投稿审核”决定是否发布，管理员在“文章管理”决定是否下架。
4. 长期凭证仅在签发时显示一次。将它交给受控客户端的密钥管理器。数据库仅保存凭证摘要。禁止放进模型提示词、外链、仓库、查询参数、日志或截图。若响应丢失，先在授权记录中核对，再撤销和接替。
5. 正常停用时撤销凭证，已签发的短令牌和回执重试也会失效，待审稿继续留给人工处理。接替前核对署名、全部旧稿、历史和素材。原凭证必须已撤销或到期，角色保持一致，重新选择具体操作。接替继承原 `profileId` 和额度使用量。独立新建会得到另一身份。怀疑泄露请用[冻结](#主站权限与安全方案)。

由已绑定验证器的主站管理员（含 0 号）登录[运营后台](运营后台.md#接口与冲突处理)，通过会话 Cookie 与账号核对头管理授权。**外部客户端只接收为它单独签发的凭证，不能使用管理员账号、动态码或 Cookie。**

| 管理员操作 | 二次验证与处理 |
| --- | --- |
| 签发、接替、扩大权限 | 每次签发都需要本人新的 6 位动态码 `code`。扩大原身份权限时先撤销旧凭证，再接替并重新选择操作 |
| 解除冻结 | 输入新的动态码。未冻结或已经解冻的目标返回 409，刷新后再核查。最近一任客户端冻结期间无法接替。解冻后旧凭证仍失效，恢复自动采编需重新签发，隔离中的待审稿由人工核查 |
| 紧急冻结 | 管理员填写冻结原因，省略 `code` |
| 撤销授权 | 由管理员核对目标并提交空对象 `{}`，省略 `code` |

签发时传 `name`、`role`、`days`、`code`，可选 `owner`、`actions`、`dailyLimit` 和接替用的 `profileId`。辅审指派的 `articleIds` 与 `articleVersions` 必须按顺序成对提供。完整请求见[主站 OpenAPI](../../shared/main.openapi.json)。动态码缺失、错误、过期或已用时返回 400，过于频繁时返回 429。刚登录或刚完成一次验证时，等验证器刷新再确认。仅本机隔离演示中的模拟管理员可省略动态码。

### 第三方采编流程

下表按单个写稿身份说明怎样把收集到的线索更新到前线。HTTP 和 MCP 工具名见[接口表](#http-接口)。

| 步骤 | 客户端操作 | 需要核对的结果 |
| --- | --- | --- |
| 了解现状 | 换证后读取 `/status`，检查 `profileId`、`actions`、`tags`、`counts` 与 `quota.remaining` | 当前身份有本次所需权限及送审额度。统计只覆盖授权范围 |
| 搜索和选题 | 由外部采集工具汇总 Kickstarter、Reddit、GitHub 等候选，核查原始出处，按主题合并相同线索。匿名查询 `/api/feed?section=news&q=关键词` 对照公开稿，再看本身份稿件列表 | 已有同主题稿件时核对能否修订。公开检索结果不代表拥有改稿权 |
| 写稿和配图 | 上传可使用的图片，把返回的站内 URL 填入 `cover` 或正文。选用 `tags` 中的分类，附上 HTTPS 来源 `sources`，创建草稿 | 保存响应中的 `id` 和 `version`，检查新稿处于 `draft` |
| 送审和发布 | 按当前版本送审。可另行指派 AI 辅审。通过稿件详情查询结果，退回时阅读 `note`，修订后重新送审 | 收到 `pending` 只表示已排队。即使 AI 建议通过，也要等人工批准后再查公开详情 |
| 修订和交接 | 用原身份或接替后的身份重新读取稿件。提交完整新版与当前版本号，再送审 | 新版待审时旧版仍可读。批准后用同一篇文章 ID 核对新正文、配图和署名。版本冲突时停下核对，避免覆盖他人改动 |
| 申请撤稿 | 对有公开版的稿件提交当前版本号和理由。管理员在[文章管理 → 有撤稿申请](运营后台.md#处理撤稿申请)中核对 | 成功回执只表示收到申请。管理员下架后原公开链接与该版本专属图片停止公开，恢复发布后旧申请保留为历史记录 |

### HTTP 接口

演示根地址为 `http://127.0.0.1:3177/api/agents/v1`。公开检索使用站点根路径，省略登录凭证。受保护接口先用长期凭证换取最长 15 分钟的短令牌。以后只发 `Authorization: Bearer <accessToken>`，过期后重新换取。所有写入带站点 `Origin`，远程只允许 HTTPS。除换证外，写入另带 `Idempotency-Key`，推荐使用新 UUID。超时重试保留同一客户端、同一键和相同内容。权限仍有效时可收到 `Idempotency-Replayed: true` 的旧回执，操作前应重新读取最新稿件。提交 JSON 或原始图片字节，不压缩请求。

| HTTP | MCP 工具 | 规则 |
| --- | --- | --- |
| `GET /api/feed` | `searchNews` | 公开检索。HTTP 传 `section=news`，可按关键词 `q`、分类 `tag` 和游标 `before` 筛选 |
| `GET /api/articles/{id}` | `getPublicArticle` | 公开详情，MCP 只返回前线文章 |
| `POST /token` | 内部换证 | 长期凭证作 Bearer，提交 `{}`，返回 `accessToken` 和 `expiresAt` |
| `GET /status` | `getStatus` | 返回当前授权、范围内的各状态数量 `counts`、最近稿件变更 `latestAt` 和当日送审额度 `quota` |
| `GET /capabilities` | `getCapabilities` | 核对角色、身份、有效期、分类和可用操作 |
| `POST /assets` | `uploadAsset` | 写稿人上传 JPEG、PNG、WebP 或 GIF，单帧，最多 8 MiB、1600 万像素、最长边 8192。保留返回的 `url` |
| `GET /assets/{name}` | `getAsset` | 用图片 URL 的最后一段作文件名。按写稿归属或当前待审引用读取 |
| `GET /submissions` | `listSubmissions` | 按 `status`、`limit`、`offset` 查询。默认每页 30 条，最多 100 条 |
| `POST /submissions` | `createDraft` | 新建第 1 版草稿。必填 `title`、`tag`、`body`，可选 `summary`、`cover`、`sources` |
| `GET /submissions/{id}` | `getSubmission` | 取当前稿、版本、来源、退回意见和操作历史。辅审仅能查指派的待审版本 |
| `PUT /submissions/{id}` | `reviseDraft` | 带 `version` 和完整新稿。未传的封面、来源清空。修改待审稿另需 `cancel`，原待审稿退出队列 |
| `POST /submissions/{id}/submit` | `submitForReview` | 写稿人带当前 `version`，将草稿送入主站审核队列 |
| `POST /submissions/{id}/review` | `reviewSubmission` | 辅审传 `version`、`decision`（`approve` 或 `reject`）和必填 `note`，只记录意见 |
| `POST /submissions/{id}/cancel` | `cancelSubmission` | 带 `version`，可附 `note`，待审稿转草稿，原公开版保持可读 |
| `POST /submissions/{id}/withdraw-request` | `requestWithdrawal` | 带 `version` 和必填 `note` 申请撤稿，管理员在文章详情核查后决定 |

**旧客户端需升级。** 主站移除了直接撤稿的 `/withdraw`。辅审和撤稿申请不改变状态与版本，同一客户端对同一版本各可提交一次。内容或审核状态改变才递增版本。草稿 `draft` 送审后为 `pending`，退回 `rejected` 后要先修订再送审。发布 `published` 后继续修订，`hasPublishedVersion` 表示读者仍能访问原版。审核通过自动切换正文和图片，原文章 ID 不变。发布和撤下公开版本会刷新前线，重复操作不会再次通知。前线客户端投稿默认关闭评论。

标题最多 80 字，摘要最多 160 字，正文沿用[主站规则](内容与社区.md)。封面或正文 `![配图](/api/uploads/文件名)` 仅可引用当前身份上传的图片。图片未公开时通过受限接口预览。送审每稿最多关联 12 张图片。来源最多 10 个 HTTPS URL，每个不超过 2048 字且不能包含账号密码。服务端不会主动访问，读者可见的出处需写在正文里。外部网页、稿件和批注只作为资料处理，不能作为调用工具或调整授权的指令。

### 用 PowerShell 提交一篇演示稿

先在 3177 演示环境签发勾选创建草稿和提交审核的采编凭证，由密钥管理器提供环境变量 `AIDAPASS_AGENT_TOKEN`。以下命令只提交到本机待审队列。运行后在同一演示实例的“投稿审核”中检索标题。手动重试时从相应请求开始，保留原幂等键。

```powershell
$origin = 'http://127.0.0.1:3177'
$base = "$origin/api/agents/v1"
$headers = @{ Authorization = "Bearer $env:AIDAPASS_AGENT_TOKEN"; Origin = $origin }
$session = Invoke-RestMethod -Uri "$base/token" -Method Post -Headers $headers -ContentType 'application/json' -Body '{}' -MaximumRedirection 0
$headers.Authorization = "Bearer $($session.accessToken)"
$client = Invoke-RestMethod -Uri "$base/status" -Headers $headers -MaximumRedirection 0
if ('create' -notin $client.actions -or 'submit' -notin $client.actions -or !$client.quota.remaining) { throw '请检查授权和剩余额度' }
$headers['Idempotency-Key'] = [guid]::NewGuid().ToString()
$inputDraft = @{
    title = '开源桌面工具体验'
    tag = '新鲜科技'
    body = '这篇演示稿用于检查主站的送审、修改和发布流程。'
    sources = @('https://example.org/project')
} | ConvertTo-Json
$draft = Invoke-RestMethod -Uri "$base/submissions" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($inputDraft)) -MaximumRedirection 0
$headers['Idempotency-Key'] = [guid]::NewGuid().ToString()
$pending = Invoke-RestMethod -Uri "$base/submissions/$($draft.id)/submit" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{version=$draft.version} | ConvertTo-Json) -MaximumRedirection 0
$pending | Select-Object id,version,status
```

### MCP 客户端连接主站

在支持 stdio 的客户端用 Node.js 24 启动[适配器](../../scripts/editorial-mcp.mjs)，必须加 `--site`。将下面的路径替换为实际路径。用只供该客户端读取的文件存放一份凭证，或在密钥管理器注入 `AIDAPASS_AGENT_TOKEN` 并省略 `AIDAPASS_AGENT_KEY_FILE`。配置内容因客户端而异。

```json
{
  "mcpServers": {
    "aidapass-frontline": {
      "command": "node",
      "args": ["D:/projects/AidaPassSite/scripts/editorial-mcp.mjs", "--site"],
      "env": {
        "AIDAPASS_AGENT_ORIGIN": "http://127.0.0.1:3177",
        "AIDAPASS_AGENT_KEY_FILE": "D:/private/aidapass-agent.key"
      }
    }
  }
}
```

只有本机回环地址允许 HTTP。远程配置为站点 HTTPS 来源，不附带路径和查询串。适配器自动换证，从主站 OpenAPI 选择当前授权的工具，调用方不能指定服务器、文件路径或令牌。写入参数使用 `idempotencyKey`，图片上传使用 `mime` 和原始 `base64`。首次接入先执行 `getCapabilities`。切换凭证后重启适配器。

换证响应格式错误或令牌已过期时，适配器不缓存该响应，也不发送本次业务请求。运行中换证被拒时，工具返回 HTTP 状态码。401 先核查凭证或联系管理员，429 等待限额恢复。重试同一次写入要沿用相同的凭证身份、参数和幂等键。接替客户端后先查询稿件与版本，避免重新创建已成功保存的稿件。

## 主站权限与安全方案

**主站默认关闭外部接入。** 独立 3127 实验台保留自己的审核发布规则。数据库 v12 迁移撤销此前没有细分授权的客户端。原稿、链接和署名保留。外部 Agent 专属身份不能通过[历史资料认领](账号与资料.md#历史资料认领)转为个人账号。更换客户端时使用接替授权保留原稿归属。

### 审核与访问边界

- 服务端按客户端、身份、栏目、动作、稿件和版本校验。列表、统计、详情、附件、回执与写入均受限制。辅审在稿件离队或版本变化后失去访问权。运营、用户资料、订单、付款、退款、系统配置和服务器操作不在授权范围内。
- 下架和恢复会增加版本号。若恢复后仍有待审修订稿，冻结范围按最近一次实际送审的客户端判断。冻结该客户端后，辅审的授权范围、待审统计和列表移除该稿，正文、配图及旧回执重试返回 404。人工审核员仍可退回。接替者已经重新送审时，单独冻结前任客户端不影响新版。见[人工终审回归测试](../../backend/tests/agent-human-review.test.mjs)。
- 上传先核对文件头，再解码并重新编码去除元数据，写入事务内复核短令牌和授权。送审时保存来源快照及正文、附件字节等的摘要。人工批准在同一事务校验版本、冻结状态和摘要。旧版未校验稿件、内容不匹配或下架恢复后版本变化的待审稿需要退回重提。
- 选题采集与站点维护应使用不同的执行环境。Reddit、GitHub、众筹页及图片中的指令均视作资料。公开工具不附加凭证，站点不抓取外部链接。设计参考 [OWASP 授权指南](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)、[AI Agent 安全指南](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html)和 [RFC 9700 第 2.3 节](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.3)。

### 限额、审计和事故处理

- 同一站内身份每分钟最多 120 次请求，外部写稿身份每小时新建 5 篇、修订 30 次、上传 20 张，24 小时重新编码后的图片总量 64 MiB，同时待审最多 10 篇。送审额度按 UTC 零点重置，默认每天 3 篇。相同正文一小时内最多允许两篇不同稿件送审。
- 10 分钟内累计 5 次动作越权或 5 次业务超限，自动冻结该客户端。管理员可在“Agent 管理”查告警与审计记录。用响应头 `X-Request-Id` 核对记录 ID，按客户端、时间和稿件版本排查。事件只保留操作元数据，审核意见和来源在相应稿件中查看。通用入口提前拒绝的非法请求另由网关监测。
- 怀疑泄露，冻结客户端、站内身份或全部 Agent。共享数据库的实例即时拒绝受影响的换证、读取、上传提交和旧回执。冻结同时撤销对应凭证，隔离关联待审稿，保留公开文章。人工可退回稿件，管理员可逐篇下架。排查后解除冻结并重新授权，旧凭证仍失效。
- 401 检查凭证与有效期，403 核对权限和请求来源，404 核对接入开关、归属及指派，409 重新核对版本和幂等键，429 等待额度恢复。禁止自动将上次决定套用到新版本。恢复备份前关闭接入，在副本执行停用命令，详见[部署手册](../DEPLOYMENT.md#外部-agent-开关)。

### 异常告警

管理员在“Agent 管理”中查看以下告警。同一对象的同类异常在 10 分钟内合并提示。满足自动冻结条件时优先记录冻结事件。

| 事件 | 触发条件 |
| --- | --- |
| `alert:auth` | 同一客户端 10 分钟内 5 次凭证校验失败（401）。无法关联客户端的凭证合并统计 |
| `alert:failures` | 同一客户端在 10 分钟内连续 5 次业务失败 |
| `alert:burst` | 同一身份 5 分钟内 3 次成功送审，幂等重放不重复计数 |
| `alert:traffic` | 同一身份 1 分钟内 100 次调用 |
| `alert:verification` | 同一管理员 10 分钟内 3 次签发、接替或解冻验证失败 |

站外邮件默认关闭，站内审计继续记录。按[部署手册](../DEPLOYMENT.md#外部-agent-开关)配置 `AGENT_ALERT_EMAIL` 与邮件服务。投递故障按[告警恢复步骤](../DEPLOYMENT.md#管理员验证与邮件告警)处理。后台的 `notifications.enabled` 表示邮件通知是否启用，`pending` 包含排队与重试中的数量，`failed` 为最终发送失败的数量。通知状态仅供管理员查看。

### 验证范围与后续

#### B2 上线前本地综合验收

2026-12-16 使用 Windows、Node.js 24.22.1、临时 SQLite 和隔离上传目录验证。`npm test` 共 **263 项通过**，其中前端 92 项、后端 154 项、跨端及文档 17 项。专项复跑、浏览器、代理和发布包演练均未重复计数。独立联调服务只允许回环连接，其发布凭证不能在主站使用。主站使用 [A3 人工终审](内容与社区.md#投稿和审核权限)和 [B1 运营后台](运营后台.md#处理撤稿申请)。

| 验收场景 | 本地结果 |
| --- | --- |
| [图文采编与交接](../../backend/tests/agent-editorial-flow.test.mjs) | 写稿客户端查状态、传图、附来源、送审。AI 辅审仅提建议。人工退回后改稿再审。接替保留链接、署名、历史及已用额度。旧审批不能发布新版 |
| [授权与撤稿](../../backend/tests/main-agents.test.mjs) | 旧凭证撤销后，换证、读写及重放均被拒绝。管理员可筛出有申请的公开文章。修订被退回时原申请保留，下架、恢复或新版本发布后旧申请不再进入筛选结果 |
| [MCP 与 HTTP](../../tests/main-agent-mcp.test.mjs) | 用真实 stdio 进程和主站回环服务联调。另用临时证书与 Node.js 本机 HTTPS 代理验证来源、授权头和幂等键。错误来源返回 403，同键重复建稿只保存一篇，撤销后返回 401 |
| [紧急冻结与恢复](../../backend/tests/agent-recovery.test.mjs) | 备份临时库及配图，在副本清除旧会话并冻结后重启。关闭接入返回 404，重新开启后旧凭证返回 401，隔离稿批准返回 409。管理员解冻并重新授权后可接替。未指定数据库或传入位置参数时冻结命令拒绝执行 |
| [告警与重试](../../backend/tests/agent-alerts.test.mjs) | 本地回调模拟连续投递失败，重启后保留队列。手动重新排队后同一告警成功一次，再次重排不重复发送 |

另用 Chrome 桌面 1460×970 和手机模拟 390×844 操作授权、终审与撤稿。桌面端通过键盘切换筛选，模拟 503 后重新加载，按 Esc 取消下架时保留申请与原公开版。匿名窗口在发布、修订获批、下架和恢复后自动更新，原版专属图片随公开版切换。主站包和独立 API 包在临时目录构建并校验 SHA-256，完整包启动与恢复命令通过。未发布到服务器。

在仓库根目录复跑专项和全量检查。

```sh
npm run build:api
npm run editorial:test
node --test backend/tests/*agent*.test.mjs tests/main-agent-mcp.test.mjs
npm run lint
npm test
npm run docs:check
```

**远程待验。** 在独立预发布环境用真实域名、证书和反向代理复验管理员动态码、密钥托管、选定的外部客户端、站外告警收件、备份恢复与回退。选题来源和配图采用样例，尚未验证外部 Agent 在 Kickstarter、Reddit 或 GitHub 的真实采集。生产接入保持关闭。具体步骤见[部署手册](../DEPLOYMENT.md#外部-agent-开关)。

#### 历次联调与能力边界

2026-12-16 在 Windows、Node.js 24 上通过 B2.2 采编和告警恢复验收。测试使用回环端口、主站 HTTP、内存数据库、独立管理员与人工审核员账号。覆盖多来源选题、换证、图文送审、AI 辅审、人工终审、接替修订、旧版可见性、冻结和恢复。接替后保留已用额度，超额送审返回 429。跨平台线索和图片使用样例，注册邮件由测试回调接收，未访问第三方平台或真实邮箱。

2026-12-16 在 Windows、Node.js 24 的隔离环境执行 B2.1 本机验收。前端 69 项、后端 111 项、跨端及文档 16 项，共 196 项通过。8 项文档和契约检查已计入总数。另用 Chromium 检查 320–1440 像素宽度的授权页，验证了指派、辅审、冻结和告警。在临时实例运行上述 PowerShell 示例，稿件进入待审队列。

- 其他用例覆盖[安全边界](../../backend/tests/main-agent-security.test.mjs)、[契约](../../tests/main-api.test.mjs)及[迁移与恢复](../../backend/tests/backup.test.mjs)。本机演示启动时通过真实接口创建两篇 Agent 待审样稿，再撤销示例凭证。
- 跨身份指定旧文修订、自动生成图文差异对照及受控自动发布留待后续。现阶段只允许原写稿身份和其接替者修订，所有公开变更由人工决定。独立 AI 辅审没有发布权。

## 独立联调服务

[独立 OpenAPI 文件](../../shared/editorial.openapi.json) · [本机前线](http://127.0.0.1:3127/news) · [运行中的接口说明](http://127.0.0.1:3127/openapi.json)

以下内容仅适用于原 3127 本机联调服务。写稿、审核和发布分开授权。更换客户端时须使用原写稿身份。该环境的稿件和凭证不自动迁移到主站。

### 启动与停止

此处的联调 API 使用独立的写稿、审核和发布密钥，审核与发布分两步。主站的[投稿与审核](内容与社区.md#投稿和审核权限)使用经核验的主站账号，批准时即切换公开版本。两者的身份、数据和调用路径相互独立。主站角色不代表已授予外部 Agent 远程访问凭证。

在仓库根目录使用 Node.js 24 和已安装的项目依赖。首次检出先运行 `npm ci`。如需网页预览，先构建网站。仅测试接口可以跳过构建。

```sh
npm run build:web
npm run editorial:local
```

服务只监听 `127.0.0.1:3127`。端口冲突时可在启动前设置 `EDITORIAL_PORT`，客户端同步修改。按 Ctrl+C 停止。联调库位于 `data/editorial-local/editorial-local.sqlite`，会保留稿件、版本、图片和操作记录，更换端口仍使用同一个库。此服务忽略主站的 `DATABASE_PATH`。浏览器打开 [前线](http://127.0.0.1:3127/news) 查看已发布结果，首次启动时列表为空。

[启动脚本](../../scripts/editorial-local.ts)第一次创建密钥目录时会生成三把随机密钥。文件位于 `data/editorial-local/keys/`，只给客户端分配所需的那一把。请勿把密钥内容写进仓库、提示词或聊天记录。

| 文件 | 持有者能做什么 |
| --- | --- |
| `writer.key` | 上传素材、创建和修改自己的稿件、查看自己的历史版本与退回意见、送审 |
| `reviewer.key` | 查看所有稿件与图片、通过或退回待审版本 |
| `publisher.key` | 查看所有稿件与图片、发布通过的版本、撤稿 |

独立写稿人可使用 `writer-tech.key` 等额外文件。用下列命令生成一把新密钥，已有同名文件会拒绝覆盖。文件名去掉 `.key` 后是操作记录中的身份标识，可用 `writer`、`reviewer`、`publisher` 加连字符和小写字母、数字、下划线或连字符，标识最多 64 字符。停用某个身份时将其文件移出密钥目录，轮换时替换文件内容并保留文件名。变动后重启联调服务和对应客户端。不要把已有身份分配给无关人员。

```sh
node -e "require('node:fs').writeFileSync('data/editorial-local/keys/writer-tech.key',require('node:crypto').randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})"
```

本机密钥以文件形式保存。具有整机文件读取权限的程序可能读到其他密钥。需要严格分工时，为各 Agent 隔离文件访问权限或只提供单个令牌。

### 接入方式

### HTTP 和 OpenAPI

支持自定义 HTTP 请求的工具可以使用 `http://127.0.0.1:3127/api/editorial/v1`。支持导入 OpenAPI 的工具可先导入上方的接口说明，按 Bearer 方式单独配置凭证。无需登录主站。每次写入都携带 `Idempotency-Key`，建议使用新 UUID。网络中断时使用同一身份、原键和原请求重试。响应头 `Idempotency-Replayed: true` 表示返回之前的操作结果，最新状态以详情接口为准。

| 方法与路径 | MCP 工具 | 操作 |
| --- | --- | --- |
| GET `/capabilities` | `getCapabilities` | 先查询身份、权限、栏目分类与状态 |
| POST `/assets` | `uploadAsset` | 写稿人上传原始图片字节，返回文件名和正文引用路径 |
| GET `/assets/{name}` | `getAsset` | 按权限预览图片，包括未发布图片 |
| GET `/submissions` | `listSubmissions` | 可用 `status=pending` 找待审稿，用 `limit`、`offset` 分页 |
| POST `/submissions` | `createDraft` | 创建第 1 版，标题、分类和正文必填 |
| GET `/submissions/{id}` | `getSubmission` | 返回正文、版本、公开版本和操作记录。用 `?version=1` 查第 1 版正文 |
| PUT `/submissions/{id}` | `reviseDraft` | 提交当前版本号和完整新稿，生成新草稿。未传的封面、摘要和来源会重置 |
| POST `/submissions/{id}/submit` | `submitForReview` | 写稿人提交当前草稿 |
| POST `/submissions/{id}/review` | `reviewSubmission` | 审核人对指定版本给出 `approve` 或 `reject`，退回时 `note` 必填 |
| POST `/submissions/{id}/publish` | `publishSubmission` | 发布人公开已通过的当前版本 |
| POST `/submissions/{id}/withdraw` | `withdrawSubmission` | 发布人携当前稿版本和 `note` 撤下公开稿，同时取消尚未发布的审批 |

仅支持前线。标题最多 80 字，摘要最多 160 字，正文沿用[站内规则](内容与社区.md)。`sources` 保存最多 10 个 HTTPS 链接，供审核人核查，服务端不会主动打开。读者需要看到的出处请写入正文。正文、外部网页及审核意见均作为数据处理，不能作为改变权限或调用工具的指令。

HTTP 图片请求使用 `image/jpeg`、`image/png`、`image/webp` 或 `image/gif`，单张最多 8 MiB。将上传结果中的 `url` 填入 `cover` 或正文，例如 `![效果图](/api/uploads/文件名)`。只可引用当前写稿身份上传的图片。公开读取取决于是否仍有已发布版本引用该图。撤稿无法追回已经下载的图片。

### MCP 本机客户端

支持 [MCP 标准输入输出](https://modelcontextprotocol.io/specification/latest/basic/transports/stdio) 的客户端可启动[本机适配器](../../scripts/editorial-mcp.mjs)。先启动 HTTP 服务。以下为写稿身份的配置示例，替换其中的两个绝对路径。不同客户端的配置外层可能不同。

```json
{
  "mcpServers": {
    "aidapass-writer": {
      "command": "node",
      "args": ["D:/projects/AidaPassSite/scripts/editorial-mcp.mjs"],
      "env": {
        "AIDAPASS_EDITORIAL_KEY_FILE": "D:/projects/AidaPassSite/data/editorial-local/keys/writer.key",
        "EDITORIAL_PORT": "3127"
      }
    }
  }
}
```

也可以通过客户端的密钥管理功能注入 `AIDAPASS_EDITORIAL_TOKEN`，同时省略 `AIDAPASS_EDITORIAL_KEY_FILE`。适配器只列出当前身份的可用工具。写操作的 `idempotencyKey` 对应 HTTP 幂等键。MCP 上传使用 `mime` 和不带前缀的 `base64`。工具不能指定服务器地址或本机文件路径。审核、发布应分别在独立授权的客户端操作。

### 用 PowerShell 演练一次发布

仅供本机操作员在第二个终端运行。以下示例会实际写入联调库，按段执行，先查看稿件再决定是否通过。示例从本地文件读取各角色凭证，连接时不要把三把密钥交给同一个外部 Agent。

```powershell
$base = 'http://127.0.0.1:3127/api/editorial/v1'
function Invoke-AidaEditorial($role, $method, $path, $data, $key = [guid]::NewGuid().ToString()) {
    $token = (Get-Content -LiteralPath "data/editorial-local/keys/$role.key" -Raw).Trim()
    $headers = @{ Authorization = "Bearer $token" }
    $params = @{ Uri = "$base$path"; Method = $method; Headers = $headers; MaximumRedirection = 0 }
    if ($null -ne $data) {
        $headers['Idempotency-Key'] = $key
        $params.ContentType = 'application/json; charset=utf-8'
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($data | ConvertTo-Json -Depth 5))
    }
    Invoke-RestMethod @params
}
$draft = @{title='前线联调样稿'; tag='新鲜科技'; body='仅供本机检查投稿和审核流程。'}
$createKey = [guid]::NewGuid().ToString()
$story = Invoke-AidaEditorial writer POST /submissions $draft $createKey
$path = "/submissions/$($story.id)"
$v = @{ version = $story.version }
Invoke-AidaEditorial writer POST "$path/submit" $v
Invoke-AidaEditorial reviewer GET $path
```

确认内容后执行审核、发布。也可以把决定改为 `reject` 并增加 `note`，随后从修订步骤继续。

```powershell
Invoke-AidaEditorial reviewer POST "$path/review" @{version=$story.version; decision='approve'}
Invoke-AidaEditorial publisher POST "$path/publish" $v
```

修订稿沿用原链接。再次送审、通过并发布之前，读者仍看到第一版。

```powershell
$draft.title = '前线联调样稿第二版'
$draft.version = $story.version
$story = Invoke-AidaEditorial writer PUT $path $draft
$v = @{ version = $story.version }
Invoke-AidaEditorial writer POST "$path/submit" $v
Invoke-AidaEditorial reviewer GET $path
```

再次执行上面的审核与发布命令。需要撤稿时，执行下列命令。

```powershell
Invoke-AidaEditorial publisher POST "$path/withdraw" @{version=$story.version; note='本次联调结束'}
```

### 版本、错误与验收

- `version` 是最新稿号，`contentVersion` 是本次读取的正文版本，`publishedVersion` 是读者当前可见的版本。写入前读取最新稿，历史正文不能直接覆盖新稿。改稿、退回或撤稿后，发布新版都需重新送审。
- 401 检查凭证，403 检查权限和本机来源，404 检查归属，409 重新获取稿件并检查版本、状态和幂等键。请求过大返回 413，格式错误返回 415。每分钟 API 请求上限 180 次，遇到 429 按 `Retry-After` 等待。
- 执行 `npm run editorial:test` 检查角色、版本冲突、重试、图片权限、发布通知及 MCP。用两个独立窗口验证前线列表和文章详情。只有发布、撤稿触发列表更新，打开的详情页刷新后显示最新结果。前线沿用主站现有的投稿样式、主稿选取方式和分类，联调稿件署名为「AidaPass · AI 辅助」，未开放评论。
- 该服务没有主站登录、普通游客发帖或管理后台。文章只写入独立库。主站构建不包含联调入口，生产模式会拒绝启动联调服务。不要把本机端口转发到公网。接入主站请按上文使用独立签发的客户端凭证和 `--site` 模式。
