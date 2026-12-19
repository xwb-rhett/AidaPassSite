# 前端开发

[文档首页与启动命令](../README.md) · [设计规范](DESIGN.md) · [后端接口](BACKEND.md)

网站是 React、TypeScript、Vite 和 Tailwind CSS 应用。日常改页面用 `npm run dev`，先看带样稿的效果可运行 `npm run build` 和 `npm run columns`。栏目预览读取构建产物，改完前端需重新执行 `npm run build:web`。

只有 `npm run columns` 默认展示完整动效。[预览服务](../scripts/column-motion.mjs)在返回 CSS 和 JavaScript 时模拟系统允许动画，构建文件保持原样。验收系统的“减少动态效果”时，设置 `PREVIEW_MOTION=system` 后重启栏目预览，或直接使用主站。用 Playwright 核对本机真实偏好时，在浏览器上下文指定 `reducedMotion: null`，分别检查卡片滑动、主导航指示线和栏目入场。

## 从地址找实现

[main.tsx](../frontend/src/main.tsx) 挂载登录上下文和全局样式。[App.tsx](../frontend/src/App.tsx) 负责顶栏、导航、启动数据与 `/requests`，并在 `/operations` 单独加载运营页面。其余页面由 [BrandViews.tsx](../frontend/src/pages/site/BrandViews.tsx) 按路径分派。新增页面时同时检查页面标题、直接刷新、浏览器返回和锚点定位。

| 地址或任务 | 首先查看 | 相关实现 |
| --- | --- | --- |
| `/` 首页 | [home](../frontend/src/pages/home/) | [精选内容选择](../frontend/src/pages/home/homeSections.ts) · [宽屏索引](../frontend/src/pages/home/PillarDeck.tsx) · [窄屏索引](../frontend/src/pages/home/HomeDirectory.tsx) |
| `/news` 前线 | [frontline](../frontend/src/pages/frontline/) | [主稿与列表](../frontend/src/pages/frontline/newsLayout.ts) · [分类下拉菜单](../frontend/src/pages/frontline/NewsCategory.tsx) · [标题换行](../frontend/src/pages/site/NewsHeadline.tsx) |
| `/literacy` 基地 | [base](../frontend/src/pages/base/) | [前线与基地共用列表](../frontend/src/pages/site/Edition.tsx) · [筛选栏](../frontend/src/pages/site/EditionBar.tsx) |
| 文章、帖子与评论 | [site](../frontend/src/pages/site/) | [阅读页](../frontend/src/pages/site/Reader.tsx) · [评论](../frontend/src/pages/site/ArticleComments.tsx) · [作者操作](../frontend/src/pages/site/ArticleMenu.tsx) |
| `/write/news`、`/write/literacy` | [write](../frontend/src/pages/write/) | [编辑器 DOM](../frontend/src/pages/write/editorDom.ts) · [预览](../frontend/src/pages/write/ArticlePreview.tsx) · [草稿](../frontend/src/pages/write/useDrafts.ts) |
| `/ability` | [测评引擎](../frontend/src/pages/base/assessment/AbilityEngine.tsx) | [测评规则与开放条件](features/AI能力测评.md) |
| `/operations` | [运营后台](../frontend/src/pages/operations/) | [受保护的操作请求](../frontend/src/shared/api/operations.ts) · [模拟账号与演练](features/运营后台.md) |
| `/operations` → AI 运营中心 | [岗位管理、稿件预览、采编工作台与技能库](../frontend/src/pages/operations/ai/) | [任务与技能请求](../frontend/src/shared/api/ai.ts) · [操作及数据范围](features/运营后台.md#ai-运营中心) |
| `/gear`、`/gear/:id` | [gear](../frontend/src/pages/gear/) | [共享目录](../shared/src/gearInventory.ts) · [主推](../frontend/src/pages/gear/gearInventory.ts) · [Z1 详情](../frontend/src/pages/gear/Z1Product.tsx) |
| `/compute` 与子页 | [energy](../frontend/src/pages/energy/) | [页面分派](../frontend/src/pages/energy/EnergyPage.tsx) · [演示数据](../frontend/src/pages/energy/energyData.ts) |
| `/login.html` | [独立登录页](../frontend/public/login.html) · [表单切换](../frontend/public/login.js) | [登录请求、邮件链接与回跳白名单](../frontend/public/auth.js) |
| `/account/security` | [登录设备与验证器](../frontend/src/pages/account/SecurityPanel.tsx) | [修改密码](../frontend/src/pages/account/PasswordPanel.tsx) |
| `/profile`、`/u/:id`、`/account`、`/requests` | [个人与公开主页](../frontend/src/pages/profile/) | [账号设置](../frontend/src/pages/account/) · [申请记录](../frontend/src/pages/records/) |

## 共享与页面代码

- 页面特有样式和组件跟随所属页面。全站导航、通用控件和样式放在 [frontend/src/shared](../frontend/src/shared/)。静态登录页、脚本与产品素材在 [frontend/public](../frontend/public/)。
- 改全站样式先看 [main.tsx](../frontend/src/main.tsx) 的导入和[共享样式](../frontend/src/shared/styles/)，再看页面 CSS 的实际覆盖。前线和基地共用 [edition.css](../frontend/src/pages/site/edition.css)，前线专属布局见 [frontline.css](../frontend/src/pages/frontline/frontline.css)。改共用样式时回看两个栏目。
- 跨端类型、分类、正文解析和校验来自仓库根目录 [shared/src](../shared/src/)，通过 `@aidapass/shared/*` 引用。编辑、预览、阅读和服务端校验应兼容同一种内容格式。
- [admin/src](../admin/src/) 是独立的本机交易界面。改交易流程时查看[装备交易](features/装备交易.md)和 [OpenAPI](../shared/openapi.json)。
- [Agent 管理](../frontend/src/pages/operations/Agents.tsx)仅对管理员显示。[权限选择](../frontend/src/pages/operations/AgentGrant.tsx)默认只读，辅审按稿件和版本指派。[审计与告警](../frontend/src/pages/operations/AgentEvents.tsx)支持按客户端筛选。站外投递状态随授权列表刷新。[授权弹窗](../frontend/src/pages/operations/AgentDialog.tsx)在签发、接替或解冻确认时单独采集动态码，提交后立即清空。凭证仅在签发成功时显示一次。异常处理见[Agent 授权与告警](features/运营后台.md#agent-授权与告警)。人工审核页可核对[前线稿件来源](features/前线Agent接入.md#连接主站)。

## 接口与排查

在[主站 API 指南](features/主站API.md)查阅请求参数、响应示例及身份切换步骤。运行 `npm run api:docs` 可用独立内存数据库调试。需要导入客户端时使用 [main.openapi.json](../shared/main.openapi.json)。

[api.ts](../frontend/src/shared/api/api.ts) 在路径前补 `/api`，通过同源请求传递 Cookie。站点启动读取目录、访客状态和申请记录。测评页优先使用主站登录，兼容旧测评会话，用 `X-Ability-Scope` 核对当前身份。游客可做 10 题，登录后可直接选 46 题。

[AI 运营中心](../frontend/src/pages/operations/ai/AiCenter.tsx)默认显示模型接入。管理员直接填写新 Key 或进入岗位管理，已存密钥不回显。[岗位管理](../frontend/src/pages/operations/ai/Jobs.tsx)按栏目筛选、切换和运行，[岗位请求](../frontend/src/shared/api/aiJobs.ts)不提交服务商或密钥。[岗位稿件预览](../frontend/src/pages/operations/ai/JobDrafts.tsx)支持按批查看、单篇编辑和前线转存。未发布稿件可从列表移入[该岗位的回收站](features/运营后台.md#岗位稿件回收站)，再还原或彻底删除。[稿件预览](../frontend/src/pages/operations/ai/DraftEditor.tsx)为文字草稿和采编草稿共用全屏[发帖编辑器](../frontend/src/pages/write/WritePage.tsx)。文字草稿按岗位、运行批次和篇序保存标题、正文与摘要。采编草稿另有配图、来源和送审权限。两者都不写入个人草稿箱。[接入表单](../frontend/src/pages/operations/ai/ModelConnection.tsx)只从密码输入框读取新密钥，提交、切换服务商、离开页面时清空。模拟模式不接收真实凭据。[演示与独立站操作](features/运营后台.md#本机接入与演示)。

前线「联网成稿」沿用 `/operations`。在「模型接入 → [采编工具](../frontend/src/pages/operations/ai/PressTools.tsx)」独立配置 Tavily 检索、火山方舟 Agent Plan 或 OpenAI 生图密钥和每日生图上限。Wikimedia Commons 图库无需密钥。开通采编授权后，在「岗位管理 → 前线 → [生产方式](../frontend/src/pages/operations/ai/PressSettings.tsx)」选联网成稿，填写关键词、时段、站点、篇数、篇幅和配图方式。原岗位保留站内选题模式。

运行提交后，页面每 3 秒读取一次进行中的岗位运行记录。重新进入岗位会继续查询，完成后刷新稿件和用量。打开「稿件预览 → 稿件设置」查看[生成时的核验记录](../frontend/src/pages/operations/ai/PressReport.tsx)，人工复核后送审。用 `npm test -w frontend` 运行[配置、权限、额度和核验展示测试](../frontend/tests/ai.test.mjs)。浏览器复测时切换岗位再回来，确认查询进度只发 GET，同一任务没有重复提交。

[运营身份复核](../frontend/src/pages/operations/observeOperator.ts)独立请求 `/api/operations/session`，不替换用户正在核阅的稿件。账号、角色或 0 号身份变化会卸载原工作区。已失效的[后台读请求](../frontend/src/shared/api/operations.ts)不会将迟到的数据写入当前页面，也不会因旧请求的 401 退出新会话。复测见[运营后台](features/运营后台.md#b1-本地验收)。

- [登录页](../frontend/public/login.js)独立于 React，使用同源脚本。邮件链接中的 `#verify=` 或 `#reset=` 片段读取后立即从地址栏移除，用户确认后通过 JSON 提交。登录通过后按 `next` 白名单回跳。`reauth=1` 要求重新输入凭证。
- [useCloudUser.ts](../frontend/src/shared/auth/useCloudUser.ts) 先通过 [session.ts](../frontend/src/shared/auth/session.ts) 读取 `/api/auth/session`，再用 [profile.ts](../frontend/src/shared/api/profile.ts) 请求 `/api/profile/card` 获取资料和投稿角色。主站受保护请求用 `withMemberSession` 携带登录账号 ID 作为 `X-AidaPass-Account`。资料 ID 用于公开主页和运营授权。
- 登录、退出或重置密码后用 `aidapass:account-change` 通知其他标签页，只写时间戳。切换账号、恢复缓存页面和收到 401 时复核会话，避免显示前一账号的资料。本机私人头像、草稿和收藏按登录账号分开。按[账号与资料](features/账号与资料.md)复测双标签页、草稿、收藏与导出。

投稿按钮按[栏目规则](../shared/src/articlePolicy.ts)显示操作，提交后按服务端状态跳转。待审和退回稿进入作者主页的“投稿进度”。在[公开详情](../frontend/src/pages/site/ContentViews.tsx)中以公开版本为准，避免将管理视图中的新标题、评论设置或正文带给读者。详见[投稿和审核权限](features/内容与社区.md#投稿和审核权限)。

[主页刷新](../frontend/src/pages/profile/observeProfile.ts)合并聚焦和可见性事件，隐藏时暂停定时检查。[稿件菜单](../frontend/src/pages/site/ArticleMenu.tsx)发现稿件版本或发布方式变化时要求重新核对。[审核确认窗口](../frontend/src/pages/operations/DecisionDialog.tsx)在 409 时附上服务端处理说明。复测步骤见[更新与验证](features/内容与社区.md#更新与验证)。

前线与基地共用 [useLiveFeed.ts](../frontend/src/pages/site/useLiveFeed.ts)。遇到新稿未出现，依次核对当前实例、筛选条件、[运营后台的样稿设置](features/运营后台.md#排版样稿)与事件连接。遇到图片预览差异，按[内容与社区](features/内容与社区.md)逐个比较编辑、预览与阅读。

登录后的编辑器、私密阅读页和审核页通过 [AuthorImages](../frontend/src/shared/components/UploadImage.tsx) 为主站上传图附加账号核对头。页面使用临时 `blob:` 地址显示和裁切，正文、草稿和封面字段始终保存原路径。切换账号或组件卸载时取消未完成的读图请求，释放临时地址。旧请求迟到的 401 不会使新会话退出。公开阅读页直接请求图片。排查私密图时检查账号、请求状态和部署的 `img-src` 策略。见[会话与图片测试](../frontend/tests/session-refresh.test.mjs)。

运行 `npm run lint -w frontend`、`npm test -w frontend` 和 `npm run build:web`。测试目录见 [frontend/tests](../frontend/tests/)。涉及视觉和手势的改动再按[设计规范](DESIGN.md)实测。
