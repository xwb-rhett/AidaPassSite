# Ubuntu 20.04 x86_64 部署说明

本手册适用于主站及独立 API 发布包。目标环境仍需实机验收。下文第 2 节的构建命令在源码仓库执行，安装和运维命令在目标服务器执行。

## 1. 准备环境

目标为 Ubuntu 20.04 x86_64、内核 ≥4.18、glibc ≥2.28，建议专用 2 核 2GB 实例。Ubuntu 20.04 标准维护已结束。需要 Ubuntu Pro/ESM 等持续维护方式，本项目不升级操作系统。

准备系统级 Node.js 24 LTS（`/usr/bin/node` 或 `/usr/local/bin/node`，配套 npm）、Nginx、curl 与有效 HTTPS 证书。Node 使用官方二进制并核验发行方 SHA256。不要使用 Ubuntu 20.04 仓库中的旧 Node。证书需覆盖实际域名，生产不支持用 HTTP 代替 HTTPS Cookie。

前端和后端在开发机打包，目标服务器仅安装生产依赖。工作区拆分时使用的 npm 版本为 11.20.0。当前锁定的 better-sqlite3 13.2.0 已包含平台二进制，根目录与发布包的 `allowScripts` 禁止 npm 对该包自动启动 node-gyp 重编译。目标机请先在独立解压目录运行 `npm ci --omit=dev`，再用临时数据库验证驱动。若加载失败请暂停升级并检查平台、系统库和驱动版本。不要复制开发机的 node_modules。

## 2. 生成与校验包

在工作区根目录使用 Node.js 24 和 npm，执行以下命令生成完整站点包。

```sh
npm ci
npm run lint
npm test
npm run package
```

| 场景 | 根目录命令 | 部署内容 |
| --- | --- | --- |
| 同机部署主站和 API | `npm run package` | 生成 `releases/aidapass-<版本>-<时间>.tar.gz` 与 SHA256 校验文件。包内保留 `dist/`、`dist-server/`、`deploy/`，适配现有 Nginx 与 systemd 路径 |
| 仅构建静态站点 | `npm run build:web` | 部署 `frontend/dist/`，将同域 `/api/` 请求代理至对应版本的 API，保留单页路由回退 |
| 单独部署 API | `npm run package:backend` | 生成 `releases/aidapass-api-<版本>-<时间>.tar.gz` 与 SHA256 校验文件。解压后按包内 README 安装及启动，自行配置反向代理和进程管理 |

每个压缩包包含独立运行清单和锁文件，后端的共享代码已打进 `dist-server/index.js`、`dist-server/cli.js`。包内安装命令为 `npm ci --omit=dev`。生产服务器无需检出仓库或安装构建依赖。两个包均排除本机订单联调台、模拟支付服务、测试账号、本机数据库、源码映射及开发机的 node_modules。开发用的 `admin/dist/` 仅供本机联调。

单独更新前端或 API 时先验证新旧接口兼容性。若调整了双方共同使用的字段或发布规则，请同步部署对应版本。独立 API 包每次升级也要备份数据库与附件，先验证迁移和回退。

下文使用完整站点包。把命令中的 `aidapass-VERSION` 换成实际文件名前缀，在服务器受控目录校验 SHA256，解压到新空目录。

```sh
sha256sum -c aidapass-VERSION.tar.gz.sha256
mkdir aidapass-unpacked
tar -xzf aidapass-VERSION.tar.gz -C aidapass-unpacked
cd aidapass-unpacked
node scripts/verify-release.mjs
bash deploy/preflight.sh
```

预检失败时先排查架构、版本或原生模块错误，再执行安装。

## 3. 安装版本并启动 API

升级前请安排维护窗口，暂停业务写入，保留旧版代码及配套的数据库和上传附件快照。升级到 v24 前先在副本上演练[历史附件与回退](#历史附件与回退)。迁移前停止旧版 API、暂停定时任务，避免旧服务继续写入新库。安装脚本自带的升级前快照仅覆盖数据库。

**已有部署请先核对加密密钥。** 从 v13 或更旧版本首次升级时，需在 `/etc/aidapass/aidapass.env` 中加入 `AIDAPASS_AUTH_KEY`。使用密码管理器生成 32 个随机字节并编码为 64 位十六进制字符串。已有 v14 或更新版本的数据必须使用原密钥。独立 API 部署也需配置此项，生产进程缺少有效密钥时会拒绝启动。另请同步配置[邮件与登录](#投稿角色)。

选择从未使用过的版本 ID，替换示例中的 `20261215-v1`。

```sh
sudo bash deploy/install.sh 20261215-v1
```

脚本会创建 aidapass 专用用户、版本目录、持久数据目录及环境文件。安装 Linux 生产依赖，备份旧数据，检查迁移，切换 current，并启动服务和每日备份定时器。不会安装或启用 Nginx 站点，不删除旧版本。

```sh
sudoedit /etc/aidapass/aidapass.env
sudo systemctl restart aidapass
curl --fail http://127.0.0.1:3001/api/health
sudo systemctl status aidapass --no-pager
sudo systemctl list-timers aidapass-backup.timer
```

APP_ORIGIN 默认 `https://aidapass.com.cn`。修改域名或端口时同步 Nginx。未配置其他服务前保留默认端口。端口 3001 不对公网开放。

玩家投稿图片保存在 `UPLOAD_DIR`，生产默认 `/var/lib/aidapass/uploads`，目录权限 700、由 aidapass 用户写入。安装脚本会创建该目录。升级已有部署时，需在 `/etc/aidapass/aidapass.env` 中补上 `UPLOAD_DIR=/var/lib/aidapass/uploads` 并创建同名目录，否则会退回程序目录下的 `data/uploads`。

### 投稿角色

主站使用 AidaPass 自有账号。第一个超级管理员由服务器本地命令创建，固定登录名 `admin`、编号 `000000`。网站没有预置密码，不会在启动时创建账号，也不再使用 `ARTICLE_ROLES` 配置。**开放注册前先初始化 0 号**，避免拟用邮箱已被注册。预发布和正式环境分别设置凭证。

1. 核对 `/etc/aidapass/aidapass.env` 的 `DATABASE_PATH`、`APP_ORIGIN` 和 `AIDAPASS_AUTH_KEY`，重启服务使配置生效。首次全新安装时脚本只在目标机生成加密密钥，不在包内保存。将密钥与数据库分开加密备份。它用于解密验证器，丢失后现有动态码无法校验。禁止用新密钥覆盖。
2. 设置 `EMAIL_API_URL`（HTTPS）、`EMAIL_API_KEY`、`EMAIL_FROM`。接口须接收 Bearer 鉴权和 JSON 字段 `from`、`to`（数组）、`subject`、`text`。未配置时注册、重发验证、找回密码和历史认领不可用。短信、邮件凭证和验证链接不要写入日志。用真实测试邮箱确认验证与重置链接回到正确的 HTTPS 域名。
3. 在不记录输入输出的服务器终端执行下列命令。输入已核实的邮箱、两次新密码，将仅显示一次的密钥添加到验证器，输入六位动态码。离线保管返回的账号 UUID。请勿将密码、密钥或验证码作为命令行参数。重复初始化会失败。

```sh
cd /opt/aidapass/current
sudo -u aidapass node --env-file=/etc/aidapass/aidapass.env dist-server/cli.js init-owner
```

4. 等验证器刷新，用新的动态码从 `/login.html?next=operations` 登录，在 `/account` 核对编号。日常运营使用单独注册的账号。按[运营授权步骤](features/运营后台.md#权限与授权)从 `/operations` 分配角色。普通管理员须先绑定验证器，授予或撤销管理员权限须输入 0 号本人新的动态码，目标账号原有会话立即失效。只允许人工终审的场景，请另设独立审核员，验证普通作者不能自审，核对撤权后受保护操作返回 403。

**恢复 0 号。** 核验维护人员身份、备份后，在同一目录将上述命令末尾换成 `recover-owner`，提供原邮箱和账号 UUID，重新设置密码与验证器。账号 ID 和资料不变，原有会话与邮件链接作废。该操作需要原站点加密密钥。

**认领旧资料。** 人工核验归属并复核旧角色后，将命令末尾换成 `invite-profile`，输入接收邮箱、原资料 ID 和新用户名。收件人需在一小时内使用邮件链接设置密码。旧资料、文章、原有数据库授权仍使用原资料 ID。不要按昵称或邮箱自动合并。已绑定资料、已占用邮箱或机器资料不能认领。详见[账号与资料](features/账号与资料.md#历史资料认领)。

在源码工作区按需执行 `npm run build:api` 后使用 `node backend/dist/cli.js`，同样需要明确指定已经迁移的数据库。账号命令也支持受保护的非交互标准输入。此时初始化和恢复须由调用者提供安全生成的独立 32 位 Base32 验证器密钥，交互时的绑定校验由调用者完成。字段见[账号命令](../backend/src/modules/auth/accountCli.ts)。请勿将实际凭证、数据库或原始输入提交到仓库。禁止将本机运营演示、Swagger UI 或独立联调服务代理到公网。

### 内置采编模型

推荐在[AI 运营中心](features/运营后台.md#ai-运营中心)接入。保持 `AI_MODEL_URL`、`AI_MODEL_NAME`、`AI_MODEL_KEY` 三项为空，管理员可用新的验证器动态码测试、保存、更换和断开模型。从[模型服务商](features/运营后台.md#模型服务商)中选择一个固定 HTTPS 端点。连接测试每实例每分钟最多 5 次，每次最多请求 64 个输出 token，可能产生费用。配置成功立即生效。

- [检索模型 ID](features/运营后台.md#检索模型-id)使用选定服务商同域的固定 GET 地址，不跟随重定向。公开目录不携带密钥，其他查询只在明确点击后发送所选服务商的密钥。实际模型调用与目录查询分开限流。目录最多 5 页、每页最多 4 MiB，整次超时 12 秒。
- 服务商固定地址来自[共享目录](../shared/src/modelProviders.ts)。出站网络只需允许所选服务商。Claude 使用 [Messages](https://platform.claude.com/docs/en/api/overview) 和单个工作区的开发者密钥，其余使用 Chat Completions。控制台链接仅供管理员在浏览器中打开。
- 连接测试遇到推理模型耗尽 64 token 的情况，仅当已知服务商明确返回长度截断并附带推理字段时才视为连通。试写必须返回可见正文。上线前用目标账号核对模型权限、输出和用量。
- OpenCode Go 走[官方 Chat Completions 接口](https://opencode.ai/docs/console/harnesses)，地址为 `https://opencode.ai/inference/go/openai/v1/chat/completions`。客户端标识为 `AidaPass-Editorial/1.0`，每个采编任务有独立的 `x-opencode-session`，连接测试单独生成。
- 数据库只保存加密后的 Key。服务启动需要稳定的 `AIDAPASS_AUTH_KEY`，单独备份该密钥，不放入数据库快照。断开只移除当前配置，旧备份仍可能包含密文，彻底撤销请在服务商控制台作废密钥。
- 需要由服务器统一指定模型或使用其他兼容服务时，在[环境配置](../deploy/aidapass.env.example)中同时填写上述三项并重启 API。部署配置优先，后台只读，原数据库连接会保留，清空三项并重启后恢复。缺项启动失败。只使用可信的完整 HTTPS 请求地址，禁止账号密码、查询串、片段和重定向。已收录的完整地址复用对应协议。其他端点需支持 HTTP Bearer 认证、`model`、`messages`、`max_tokens` 和非流式 `choices[0].message.content` 文本响应。
- `AI_DAILY_LIMIT` 默认每日 20 次，允许 1–1000，按 UTC 零点重置。全站同时执行一个任务，连接测试超时 30 秒，正式生成超时 180 秒，每次最多请求 4096 个输出 token。岗位与采编任务保留 210 秒的执行窗口，超时或中断不会自动重发。部署时同步[反向代理模板](../deploy/nginx.conf)，仅两个 AI 运行接口的上游读取超时为 195 秒。页面等待 200 秒，使用其他网关时也需为生成和保存预留时间。[运营岗位](features/运营后台.md#岗位管理)与采编共用总额度，连接测试独立计数。在供应商控制台另设预算。未配置模型时无法试写或生成稿件，送审仍需人工确认。
- 启用每日计划的岗位由 API 进程每 15 秒检查一次，按北京时间运行。保持服务在线并校准时钟。默认手动执行，定时运行可能产生真实费用。用「暂停岗位」停止单个计划。
- 禁用外部 Agent 接口不会关闭内置采编或运营岗位。紧急情况在「Agent 管理」全局冻结并撤销供应商 Key。全局冻结和恢复时的 `freeze-agents` 会暂停全部岗位。恢复快照前隔离出站流量，检查原模型连接、采编授权、岗位计划和技能，确认可发送的内容范围后再逐项启用。

### 外部 Agent 开关

主站 API 启动入口仅在 `AGENT_API_ENABLED=1` 时挂载 `/api/agents/v1` 并允许签发新凭证。[示例环境文件](../deploy/aidapass.env.example)默认关闭。启用须重启 API。主站页面的“Agent 管理”只向管理员开放。两个本机演示实例 3137 和 3177 各自独立启用，禁止将这些端口代理到公网。

1. 在隔离的预发布域名配置 HTTPS、`APP_ORIGIN` 和管理员身份。代理应保留 `Origin`、`Authorization`、`Idempotency-Key`，关闭 API 响应缓存，不记录凭证和请求体。按[主站 Agent 接入](features/前线Agent接入.md#连接主站)仅签发所需操作。辅审只允许对版本提建议。正式放行前完成[远程试点检查](features/前线Agent接入.md#验证范围与后续)，尤其是管理员二次身份验证、恢复后失效与外部告警。
2. 复核匿名、错角色、已撤销、到期及未送审图片的响应。验证短令牌、指定版本辅审、人工终审、修改复审、公开列表与撤稿申请。切换客户端时先撤销再接替，复核旧凭证为 401。不能把已撤销身份的旧审批直接用于新版本。
3. 若怀疑凭证泄露，先在后台全局冻结，确认受影响的待审和公开稿，再将开关设为 `0` 并重启全部 API 实例。客户端接口变为 404，管理员仍能查阅记录和撤销已有凭证。关闭开关保留稿件、待审队列和凭证记录，尚有效的凭证在重新开启后可继续使用。应撤销所有需永久失效的凭证，按需另行下架文章。
4. 恢复旧快照时，保持所有实例停机、外部接入关闭，按[恢复数据](#恢复数据)在恢复副本上清除旧会话并执行 `freeze-agents`。该命令要求显式设置 `DATABASE_PATH`，不接受位置参数。文件不存在或结构版本不符会停止执行。命令在同一事务内全局冻结、撤销所有客户端、删除短令牌并写入站内告警。逐一核对快照后的授权及下架记录，管理员确认后再解除冻结、重新签发。仅恢复数据库可能使已撤销的凭证重新生效。

#### 管理员验证与邮件告警

签发或接替权限、解除冻结时必须使用管理员本人的新动态码。扩大已有权限时先撤销原凭证，再接替同一身份。紧急冻结与撤销不用等验证器刷新。管理端与 API 应配套升级，原有外部客户端的 `/api/agents/v1` 协议保持兼容。详细操作见[授权和接替](features/前线Agent接入.md#授权和接替)。

- **开启通知**。在每个主站 API 实例为 `AGENT_ALERT_EMAIL` 设置同一受控邮箱，沿用[邮件服务配置](#投稿角色)，重启服务。在运营后台的“Agent 管理 → 告警”核对状态。该设置与开放外部接入相互独立。未配置时保留站内告警，不为这段时间的新事件补发邮件。已入队的任务暂停，重新启用时投递到当前配置的邮箱。
- **核查告警**。主站在线期间触发的冻结和[异常告警](features/前线Agent接入.md#异常告警)进入投递队列。邮件只含类型、时间、告警 ID 和核查提示。用此 ID 对照后台“请求详情”的请求 ID。离线 `freeze-agents` 只写入本地告警。通用网关或反向代理提前拒绝的请求另行监测。
- **投递失败**。每个实例每 5 秒最多领取一条，单次请求最多 10 秒。服务商返回成功状态时移出队列，实际收件需单独验证。失败后间隔 1 分钟、5 分钟各重试一次。进程中断后，任务最迟在领取后 60 秒重新具备投递资格。重试沿用同一 `Idempotency-Key`，如服务商不支持去重，按告警 ID 识别重复邮件。
- **恢复投递**。先检查邮箱、凭证和服务商状态。修复后，在目标机用下列命令把已停止重试的通知重新排队。待发送和已经成功提交的通知不受影响。重新启动快照副本前先清空副本环境中的 `AGENT_ALERT_EMAIL`，防止副本重复投递原站通知。

```sh
cd /opt/aidapass/current
sudo -u aidapass node --env-file=/etc/aidapass/aidapass.env dist-server/cli.js retry-agent-alerts
```

预发布验收使用专用收件箱和独立测试身份。完成一次冻结，核查邮件、后台记录、旧凭证失效及解冻后重新签发。再模拟邮件服务不可用，确认待发送、停止重试与手动补发可复核，人工终审和紧急停用仍可操作。

### 历史附件与回退

v24 为历史岗位运行记录补齐当时的栏目。核对迁移前后的岗位、运行记录、稿件和回收站数量，确认已保存的联网成稿及定时计划保持不变。升级不会主动更改岗位所属栏目。

v23 在主站新增[前线联网成稿](features/运营后台.md#前线联网成稿)设置、调用计量和核验记录。升级不会开启联网或改动既有定时任务。检查后台的岗位、历史稿件、回收站和模型设置。启用前确认服务端出站 HTTPS 能访问文本模型、`api.tavily.com`，按所选图片方式再放行 `commons.wikimedia.org`、`upload.wikimedia.org` 或 `api.openai.com`。在管理员站独立配置工具密钥，不要写入发布包。先用一篇手动任务复核来源、图片权限、调用余额和费用，再决定是否开启定时。任务运行于当前 API 进程，发布或重启前应等待运行中的批次结束。重启不会自动重发中断的请求。

v22 为岗位稿件增加回收时间。已有稿件保持原状态，升级后核对各岗位的稿件数量和回收站，确认有公开版本的稿件无法回收。

v21 为岗位文字稿增加版本号，并将尚无稿件的成功运行结果按选题回填到所属岗位。保留已有稿件和原始记录，不请求模型、不自动转入采编或发布。迁移后核对旧选题的篇数及内容，并检查已启用的定时计划。v20 增加前线选题与稿件关联。v19 新增岗位与运行记录两张表。升级时不创建岗位或定时任务。v18 增加内置采编模型的加密设置，升级不会预填服务商密钥。v17 为测评答卷增加主站账号归属。v16 的内置采编表和 v15 的附件关联保持不变。以下升级和回退步骤适用于旧库迁移。

1. 停写后，用新 CLI 的 `backup` 备份数据库，同时复制完整的 `UPLOAD_DIR`。保留旧程序和反向代理配置。用备份创建演练副本，确保 `DATABASE_PATH` 和 `UPLOAD_DIR` 都指向副本，先运行 `node dist-server/cli.js check`，再运行 `node dist-server/cli.js migrate` 与 `check`。确认结构为 18、完整性为 `ok`。v9 新建 `article_reviews`、`review_uploads`、`article_history`。v10 新增 `profile_role_history` 和 `article_takedowns`。v11 新增 `agent_clients`、`agent_articles`、`agent_draft_uploads` 和 `agent_receipts`，不导入独立联调凭证。v12 新增[授权、审核校验和审计表](BACKEND.md)，自动撤销旧版客户端，需逐一重新签发。v13 新增 `sample_visibility_history`。v14 新增主站账号、会话、邮件令牌和安全记录，保留原资料与角色历史，已有资料需单独认领。v15 新增告警投递队列，保留现有主站授权与冻结状态，历史记录不自动补发。主站默认关闭[排版样稿](features/运营后台.md#排版样稿)，上线前在运营后台核对。迁移保留账号、原有审核记录、稿件归属与可见性。旧隐藏稿不会进入可恢复列表。
2. [迁移](../backend/src/modules/content/attachments.ts)按封面和实际正文图片回填关联。只自动关联文件名唯一、上传访客与原稿访客一致且作者无冲突的记录。历史跨浏览器新增的插图可能缺少这条证据。无记录、存在冲突或未关联的旧图保留文件，默认拒绝读取。先核对原图、上传记录及稿件归属，无法确认时由作者重新上传并替换。不要按昵称、文件名或当前访客身份批量认领。
3. 在演练副本核对既有公开稿、私密稿和共用图。检查作者跨浏览器编辑、读者旧链接、撤回及恢复。新版本需要前端和 API 一起升级。清理可控制的代理与 CDN 图片缓存，旧版本曾允许缓存一年，无法保证收回用户设备上的缓存或下载副本。
4. v23 及更早程序无法打开 v24 数据库。如需回退，保持停写，保留升级后现场，核对升级后新增的稿件与文件，按[恢复数据](#恢复数据)还原升级前同批次的数据库与附件，并切回配套代码。回退后需复核下架和授权变更，防止旧快照重新公开内容或恢复已撤销的权限。v8 及更早程序缺少主站送审流程，v7 及更早版本还可能公开专属配图。恢复期间应保持维护状态，直到重新通过权限验收。不要直接调低 `user_version`。

## 4. 配置 Nginx 与 TLS

保留模板中的 `img-src 'self' data: blob:`，以支持作者在浏览器内预览和裁切。上传目录必须位于静态站点目录之外，图片请求经 API 校验。反向代理应透传 `Authorization`、`Cookie` 与 `Cache-Control`，禁止直接映射文件或缓存该路径。

**上线前核对登录资源。** 主站登录页和脚本使用同源资源。保留模板中的同源内容安全策略。反向代理须透传 `X-AidaPass-Account`，在预发布域名验证邮箱链接、登录、动态码、换号及个人主页。若使用实时资讯流，还需验证代理能即时转发 SSE 事件。

编辑包内 `deploy/nginx.conf` 的 server_name、HTTP 跳转域名及证书路径，确保与 APP_ORIGIN 一致。检查现有 Nginx 配置有无相同域名，不覆盖其他站点。模板默认路径为 `/etc/ssl/aidapass/fullchain.pem` 与 `privkey.pem`。模板将 `client_max_body_size` 设为 10m，用于玩家投稿图片。若收紧该值，需与 8MB 图片上限和前端提示同步调整。`/api/` 必须保留 `^~` 前缀，否则 `/api/uploads/*.jpg` 会被下面的静态图片正则抢先匹配，导致上传图片 404。

```sh
sudo install -m 644 deploy/nginx.conf /etc/nginx/sites-available/aidapass
sudo ln -s /etc/nginx/sites-available/aidapass /etc/nginx/sites-enabled/aidapass
sudo nginx -t
sudo systemctl reload nginx
```

自行配置域名解析及阿里云安全组 80/443。不开放数据库文件和后端端口。不在本文操作中自动处理备案、证书签发或服务器防火墙。

浏览器验证首页、四栏目、详情刷新、匿名 Cookie、保存恢复和申请回看。核对 HTTPS 无混合内容、Cookie 有 Secure/HttpOnly、跨站写入被拒绝。发布带插图的玩家投稿，确认图片可上传、可显示、刷新后仍在。

## 5. 内容与申请管理

以下操作从完整部署的 `/opt/aidapass/current` 执行。后端单独部署时改用 API 包解压目录与实际数据库路径。

**`seed-export` 导出程序内置的初始目录。** 它可能与在用目录不同。只在已完成迁移的库上执行，使用全新文件名。导入前只保留确实要更新的条目，`import` 按 `kind` 和 `id` 新增或覆盖，未列出的项目保留。

```sh
sudo -u aidapass env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite node dist-server/cli.js seed-export /var/lib/aidapass/content.json
```

编辑并核对 JSON 后再执行导入。导入前工具会自动备份数据库。

```sh
sudo -u aidapass env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite node dist-server/cli.js import /var/lib/aidapass/content.json
```

按需单独导出申请记录。输出文件必须使用新名字。

```sh
sudo -u aidapass env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite node dist-server/cli.js export-requests /var/lib/aidapass/private-requests.json
```

申请导出含私人邮箱，保存在权限受限的位置。申请接口只登记需求。`seed-export` 与 `import` 用于初始目录，用户投稿、评论与上传文件需通过完整备份保留。上线前另行核对样稿、演示商品和正式商品的展示状态。

## 6. 备份、恢复与回退

```sh
sudo systemctl start aidapass-backup.service
sudo journalctl -u aidapass-backup.service --no-pager -n 30
```

快照保存在 `/var/lib/aidapass/backups`，daily 保留最近 7 份。玩家投稿图片另行打包为 `uploads-*.tar.gz`，同样保留最近 7 份。请另行设置受控异地备份。新版数据库工具的 `backup` 和 `check` 以只读方式打开数据库，执行迁移时请显式使用 `migrate`。

### 恢复数据

以下步骤适用于完整站点包的默认路径。先确认目标程序支持快照版本，选取同一批次的数据库和附件备份，在空目录中预先验证快照并检查压缩包内包含 `uploads/`。将 `SELECTED` 换为相应的实际文件名部分。

1. 停止 `aidapass-backup.timer` 与 `aidapass`，确认没有正在执行的备份或其他写入。
2. 在数据目录下建立一个全新的受限目录，将现有数据库、同名 `-wal` 与 `-shm` 文件（如有）以及整个 `uploads/` 一起移入。保留这些文件，直到恢复验收完成。
3. 在原路径安装选定的数据库快照，解压配套附件。核对所有者为 `aidapass`，附件目录权限为 700。

```sh
sudo install -m 600 -o aidapass -g aidapass /var/lib/aidapass/backups/SELECTED.sqlite /var/lib/aidapass/aidapass.sqlite
sudo -u aidapass tar -xzf /var/lib/aidapass/backups/uploads-SELECTED.tar.gz -C /var/lib/aidapass
cd /opt/aidapass/current
sudo -u aidapass env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite node dist-server/cli.js check
```

确认完整性为 `ok`，使用匹配的加密密钥。以下命令仅适用于已恢复并迁移到 v24 的副本。保持停机，核实 `RESTORED_DB` 指向刚才检查的文件，再清除主站和测评的会话、邮件令牌，并[冻结机器凭证](#外部-agent-开关)。任一命令失败时保持停写。

```sh
RESTORED_DB=/var/lib/aidapass/aidapass.sqlite
sudo -u aidapass env DATABASE_PATH="$RESTORED_DB" node dist-server/cli.js expire-sessions &&
sudo -u aidapass env DATABASE_PATH="$RESTORED_DB" node dist-server/cli.js freeze-agents &&
sudo -u aidapass env DATABASE_PATH="$RESTORED_DB" node dist-server/cli.js check
```

比对备份后的改密、二次验证及权限变更，在隔离环境完成复核和必要重置，防止已撤销的权限或旧密码恢复生效。确认结构版本匹配后再启动 `aidapass`。通过健康检查、已有记录与带图文章验收，恢复 `aidapass-backup.timer` 并确认下次执行时间。

### 仅回退代码

确认数据库结构兼容后，先备份数据库和附件，再停止服务，将 `current` 原子切回旧版本，重启并检查健康状态。若旧程序拒绝较新结构，应先评估前向修复或恢复匹配的快照。

```sh
sudo systemctl stop aidapass
sudo ln -s /opt/aidapass/releases/PREVIOUS_RELEASE /opt/aidapass/rollback.next
sudo mv -Tf /opt/aidapass/rollback.next /opt/aidapass/current
sudo systemctl start aidapass
curl --fail http://127.0.0.1:3001/api/health
```

## 7. 资源与上线验收

```sh
sudo journalctl -u aidapass -n 80 --no-pager
sudo systemctl show aidapass -p MemoryCurrent -p MemoryMax -p MainPID
free -m
sudo stat -c '%a %U:%G %n' /var/lib/aidapass /var/lib/aidapass/aidapass.sqlite
```

使用 Ubuntu 实机验证低并发混合读写、Nginx 转发、服务重启恢复、定时备份和代码回退。Node 堆上限 512MB，服务 MemoryMax=768MB。内存上限不等于实际用量，也不保证任意访问量。关注锁等待、429、5xx、内存和磁盘/WAL增长，异常时先定位原因，不通过扩大无限缓存处理。

## 8. 核对上线范围

- 在预发布域名按[账号与资料的复测清单](features/账号与资料.md#目标域名复测)验证本站登录、邮箱投递、0 号动态码、管理员撤权、个人设置及公开主页。用两个独立会话检查新稿通知、详情刷新、评论权限、撤回和恢复。
- 验证未登录投稿和上传均返回 401，前线改稿送审期间读者仍只见原版。按[附件权限](features/内容与社区.md#封面和正文图的访问权限)核对待审和私密稿件的专属图片。先经目标域名打开公开图片，再将稿件转私密。分别经代理与源站用游客和其他账号重取原地址，普通 GET、HEAD、带 `Range: bytes=0-3` 或 `If-None-Match: *` 的请求都应返回 404，响应带 `Cache-Control: private, no-store`。同时核对作者仍能在编辑器中预览图片。
- 生产环境的探索版和完整版测评分别由 `ABILITY_QUICK_ENABLED=true`、`ABILITY_FULL_ENABLED=true` 开启。默认部署模板未启用两版。新用户注册验证需要 `EMAIL_API_URL`、`EMAIL_API_KEY`、`EMAIL_FROM`。已验证的账号可直接使用已开放的完整版。检查 `GET /api/ability` 的 `enabled`、`fullEnabled` 和邮件配置标志 `mailReady`，再分别以游客和已登录用户核对 `canStartFull`。
- 确认主站 `GET /api/shop/products` 返回 404，能量仓标注演示状态。验证重启、备份恢复和回退后，按本次发布版本记录实际验收结果。旧版验收记录保存在源码仓库的历史资料中。
