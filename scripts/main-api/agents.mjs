import { categories } from "@aidapass/shared/sections";
import { op, param, ref } from "./helpers.mjs";
import { schemas as content, paths as articles } from "./content.mjs";
import { schemas as reviews } from "./reviews.mjs";
import { pagination } from "./operations.mjs";

const text = { type: "string" };
const nullable = { type: ["string", "null"] };
const time = { ...text, format: "date-time" };
const optionalTime = { ...nullable, format: "date-time" };
const role = { ...text, enum: ["writer", "reviewer"] };
const version = { type: "integer", minimum: 1 };
const reason = { ...text, minLength: 1, maxLength: 500, pattern: "\\S" };
const status = { ...text, enum: ["draft", "pending", "rejected", "published"] };
const writerActions = [
  "upload",
  "create",
  "revise",
  "submit",
  "cancel",
  "withdraw-request",
];
const count = { type: "integer", minimum: 0 };
const flag = { type: "boolean" };
const adminCode = {
  ...ref("MemberTotp"),
  description:
    "当前管理员本人的 6 位动态码。每次签发或解冻都要使用新码，不能复用登录或上次操作的码。按字符串传递，保留前导零。",
};
const owner = {
  ...text,
  minLength: 1,
  maxLength: 40,
  pattern: /^(?=.*\S)[^\u0000-\u001f\u007f]+$/.source,
  description: "负责人。省略时使用签发管理员的主页 ID。",
};
const scope = {
  actions: {
    type: "array",
    items: { ...text, enum: [...writerActions, "review"] },
    uniqueItems: true,
    default: [],
    description:
      "只授予列出的操作。省略或传空数组时只读。writer 按需选择采编操作，reviewer 仅可授予 review。",
  },
  articleIds: {
    type: "array",
    items: { ...text, minLength: 1, maxLength: 64 },
    uniqueItems: true,
    maxItems: 50,
    default: [],
    description:
      "辅审指派的前线 Agent 待审稿 ID。无指派时辅审客户端不可见任何稿件。写稿客户端只能维护本站关联身份的稿件，此项须留空。",
  },
  articleVersions: {
    type: "array",
    items: version,
    maxItems: 50,
    default: [],
    description:
      "与 articleIds 等长、按顺序对应的待审版本号。从人工审核队列读取。后续新版本须重新授权。",
  },
  dailyLimit: {
    type: "integer",
    minimum: 1,
    maximum: 100,
    default: 3,
    description: "每日送审额度。UTC 零点重置，接替身份不重置已用额度。",
  },
};
const capabilities = {
  id: text,
  name: text,
  profileId: text,
  role,
  expiresAt: {
    ...time,
    description: "客户端授权到期时间。短期令牌的到期时间见换证响应。",
  },
  section: { ...text, const: "news" },
  tags: { type: "array", items: { ...text, enum: categories.news } },
  ...scope,
};
const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const client = {
  id: text,
  name: text,
  role,
  profileId: text,
  nickname: text,
  createdAt: time,
  createdBy: text,
  reason: { ...text, description: "历史授权记录的说明，新授权为空字符串。" },
  expiresAt: time,
  lastUsedAt: optionalTime,
  revokedAt: optionalTime,
  revokedBy: nullable,
  revokeReason: nullable,
  ...scope,
  owner,
  clientFrozen: flag,
  profileFrozen: flag,
};
const summary = {
  id: text,
  profileId: text,
  author: text,
  title: text,
  version,
  status,
  hasPublishedVersion: {
    type: "boolean",
    description: "是否仍有公开版本。修改和退回保留原公开版。",
  },
  updatedAt: time,
};
const { title, body } = content.PublicationInput.properties;
const copy = {
  title,
  tag: { ...text, enum: categories.news },
  body,
  summary: {
    ...text,
    maxLength: 160,
    description: "最多 160 字，省略或留空时从正文自动提取。",
  },
  cover: {
    ...nullable,
    pattern: content.UploadedImage.properties.url.pattern,
    description: "使用当前写稿身份上传的站内图片路径，省略或 null 清空。",
  },
  sources: ref("AgentSources"),
};
const requiredCopy = ["title", "tag", "body"];
export const schemas = {
  AgentClient: object(
    {
      ...client,
      internal: {
        ...flag,
        const: true,
        description:
          "仅内置采编身份返回此字段。续期使用 AI 运营授权接口，不能与外部客户端互相接替。",
      },
    },
    Object.keys(client),
  ),
  AgentClientInput: {
    ...object(
      {
        name: {
          ...text,
          minLength: 1,
          maxLength: 16,
          pattern: /^(?=.*\S)[^@\u0000-\u001f\u007f]+$/.source,
          description: "去除首尾空白后 1–16 字，不含控制字符和 @。",
        },
        role,
        days: { type: "integer", minimum: 1, maximum: 365 },
        code: adminCode,
        ...scope,
        owner,
        profileId: {
          ...text,
          minLength: 1,
          pattern: "\\S",
          description:
            "仅接替已有的同角色 Agent 身份时填写，使用原 profileId。",
        },
      },
      ["name", "role", "days", "code"],
    ),
    if: { properties: { role: { const: "writer" } } },
    then: {
      properties: {
        actions: { items: { enum: writerActions } },
        articleIds: { maxItems: 0 },
        articleVersions: { maxItems: 0 },
      },
    },
    else: {
      properties: { actions: { items: { const: "review" } } },
      if: {
        anyOf: ["actions", "articleIds", "articleVersions"].map((key) => ({
          required: [key],
          properties: { [key]: { minItems: 1 } },
        })),
      },
      then: {
        required: ["articleIds", "articleVersions"],
        properties: {
          articleIds: { minItems: 1 },
          articleVersions: { minItems: 1 },
        },
      },
    },
  },
  AgentGrant: object({
    client: ref("AgentClient"),
    token: {
      ...text,
      pattern: "^apagt_[0-9a-f]{64}$",
      description: "仅在签发时返回一次，请立即保存在客户端密钥管理器内。",
    },
  }),
  AgentAccess: object({
    accessToken: { ...text, pattern: "^apacc_[0-9a-f]{64}$" },
    expiresAt: time,
  }),
  AgentCapabilities: object(capabilities),
  AgentStatus: object({
    ...capabilities,
    counts: object({
      draft: count,
      pending: count,
      rejected: count,
      published: count,
    }),
    latestAt: optionalTime,
    quota: object({
      limit: count,
      used: count,
      remaining: count,
      resetAt: time,
    }),
  }),
  AgentEvent: object({
    id: text,
    at: time,
    clientId: nullable,
    profileId: nullable,
    actorId: nullable,
    action: {
      ...text,
      description:
        "操作或告警标识，如 ai:tools-save、freeze:client、alert:auth、alert:failures、alert:burst、alert:traffic、alert:verification。按 outcome 判断结果，兼容后续新增的标识。",
    },
    articleId: nullable,
    version: { type: ["integer", "null"], minimum: 1 },
    outcome: { ...text, enum: ["allow", "deny", "alert"] },
    reason: text,
  }),
  AgentNotes: {
    type: "array",
    items: object(
      {
        type: { ...text, enum: ["review", "withdraw-request"] },
        decision: { ...nullable, enum: ["approve", "reject", null] },
        note: text,
        at: time,
        clientId: text,
        version,
        historical: {
          ...flag,
          const: true,
          description: "仅在撤稿申请对应的公开版已被替换或下架时返回。",
        },
      },
      ["type", "decision", "note", "at", "clientId", "version"],
    ),
  },
  AgentFreeze: {
    ...object(
      {
        scope: { ...text, enum: ["client", "profile", "all"] },
        targetId: {
          ...text,
          minLength: 1,
          description: "按范围填入客户端 ID 或主页 ID。冻结全部时省略。",
        },
        frozen: {
          ...flag,
          description:
            "true 表示紧急冻结，须省略 code。false 表示解冻，须提交 code。",
        },
        reason,
        code: adminCode,
      },
      ["scope", "frozen", "reason"],
    ),
    allOf: [
      {
        if: { properties: { scope: { const: "all" } } },
        then: { not: { required: ["targetId"] } },
        else: { required: ["targetId"] },
      },
      {
        if: { properties: { frozen: { const: false } } },
        then: { required: ["code"] },
        else: { not: { required: ["code"] } },
      },
    ],
  },
  AgentSources: {
    type: "array",
    maxItems: 10,
    items: {
      ...text,
      format: "uri",
      pattern: /^[Hh][Tt][Tt][Pp][Ss]:\/\/[^/?#@\s\\]+(?:[/?#][^\s\\]*)?$/
        .source,
      maxLength: 2048,
    },
    description:
      "供审核人核对的 HTTPS 来源链接，最多 10 个，每个不超过 2048 字符。网址不得包含账号或密码。读者需要看到的出处请写入正文。",
  },
  AgentDraft: object(copy, requiredCopy),
  AgentRevision: object({ version, ...copy }, ["version", ...requiredCopy]),
  AgentSummary: object(summary),
  AgentDetail: object({
    ...summary,
    body: text,
    summary: copy.summary,
    tag: text,
    cover: nullable,
    sources: ref("AgentSources"),
    note: nullable,
    history: reviews.ArticleHistory.properties.events,
  }),
};
const at = "2026-12-01T09:00:00.000Z";
const grant = {
  name: "开源项目观察",
  role: "writer",
  days: 7,
  actions: ["create", "submit"],
  dailyLimit: 3,
  owner: "前线编辑",
  code: "012345",
};
const author = "开源项目观察 · AI";
const profileId = "33000000-0000-4000-8000-000000000009";
const issued = {
  name: grant.name,
  role: grant.role,
  reason: "",
  owner: grant.owner,
  actions: grant.actions,
  articleIds: [],
  articleVersions: [],
  dailyLimit: grant.dailyLimit,
  clientFrozen: false,
  profileFrozen: false,
  id: "44000000-0000-4000-8000-000000000001",
  profileId,
  nickname: author,
  createdBy: "22000000-0000-4000-8000-000000000001",
  createdAt: at,
  expiresAt: "2026-12-08T09:00:00.000Z",
  lastUsedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
};
const allowed = {
  id: issued.id,
  name: issued.name,
  profileId,
  role: issued.role,
  section: "news",
  tags: categories.news,
  actions: grant.actions,
  articleIds: [],
  articleVersions: [],
  dailyLimit: grant.dailyLimit,
  expiresAt: issued.expiresAt,
};
const clientId = param(
  "path",
  "id",
  text,
  "客户端 ID，取自签发或列表中的 id。",
  true,
  issued.id,
);
const post = {
  title: "开源桌面助手的新进展",
  tag: "新鲜科技",
  body: "## 项目观察\n\n项目开放了离线笔记检索示例，并附有可复现实验。",
  summary: "开源社区的新一轮离线实验。",
  sources: ["https://example.org/project"],
};
const story = {
  id: "11000000-0000-4000-8000-000000000009",
  profileId,
  author,
  title: post.title,
  version: 1,
  status: "draft",
  hasPublishedVersion: false,
  updatedAt: at,
};
const pending = { ...story, version: 2, status: "pending" };
const live = {
  ...story,
  version: 3,
  status: "published",
  hasPublishedVersion: true,
};
const revision = { ...post, version: 3, title: "开源桌面助手增加离线示例" };
const storyId = param(
  "path",
  "id",
  text,
  "主站稿件 ID，取自投稿或列表。",
  true,
  story.id,
);
const admin = { tag: "Agent 授权", auth: "member" };
const forbidden = "仅站点管理员可管理客户端。";
const verificationLimit = "验证码尝试次数过多，请稍后再试。";
const conflict = "版本、稿件状态已变化，或同一幂等键已用于不同请求。";
const missing = "稿件或图片不存在、当前身份不可见，或服务未启用。";

function audited(operation) {
  for (const [code, response] of Object.entries(operation.responses)) {
    if (!code.startsWith("2")) continue;
    operation.responses[code] = {
      ...response,
      headers: {
        ...response.headers,
        "X-Request-Id": {
          description: "可由管理员在 Agent 审计记录中核对的请求编号。",
          schema: { ...text, format: "uuid" },
        },
      },
    };
  }
  return operation;
}

function agent({ action, params = [], role, errors = {}, ...options }) {
  const write = !!action;
  const operation = op({
    ...options,
    tag: "前线 Agent",
    auth: "agent",
    write,
    params: write
      ? [
          ...params,
          param(
            "header",
            "Content-Encoding",
            { ...text, enum: ["identity"] },
            "请发送未压缩的请求体。此头可省略，仅支持 identity。",
          ),
          param(
            "header",
            "Idempotency-Key",
            { ...text, pattern: "^[A-Za-z0-9._:-]{1,96}$" },
            "每个新操作生成一个唯一键。网络重试应携带原键、原身份与相同内容。建议使用 UUID。",
            true,
            "demo-" + options.id + "-1",
          ),
        ]
      : params,
    errors: {
      401: "前线 Agent 凭证缺失、错误、过期或已撤销。",
      403: "该客户端未获此操作授权。重复越权可能触发自动冻结。",
      404: missing,
      ...(write && { 409: conflict, 415: "不接受压缩请求体。" }),
      ...errors,
    },
  });
  if (role) operation["x-role"] = role;
  if (write) {
    operation["x-action"] = action;
    operation.responses[options.status ?? 200].headers = {
      "Idempotency-Replayed": {
        description: "重试命中已保存的结果时返回 true。",
        schema: { type: "string", const: "true" },
      },
    };
  }
  return audited(operation);
}
const edit = {
  role: "writer",
  params: [storyId],
  output: ref("AgentSummary"),
};
const upload = articles["/api/uploads"].post;
const image = articles["/api/uploads/{name}"].get;
export const paths = {
  "/api/operations/agents": {
    get: op({
      ...admin,
      id: "listAgentClients",
      summary: "查询 Agent 授权",
      description:
        "按签发时间倒序列出当前和已失效的授权记录，不返回令牌。enabled 是接入开关，frozen 是全局冻结标记。另查 clientFrozen、profileFrozen 及撤销和到期时间。alertCount 统计站内告警，notifications 表示站外通知状态。",
      output: object({
        enabled: { type: "boolean" },
        frozen: flag,
        alertCount: count,
        notifications: object({
          enabled: { ...flag, description: "是否启用站外告警通知。" },
          pending: { ...count, description: "待投递及等待重试的通知数。" },
          failed: { ...count, description: "达到重试上限后仍未送达的通知数。" },
        }),
        items: { type: "array", items: ref("AgentClient") },
      }),
      example: {
        enabled: true,
        frozen: false,
        alertCount: 0,
        notifications: { enabled: false, pending: 0, failed: 0 },
        items: [issued],
      },
      errors: { 403: forbidden },
    }),
    post: op({
      ...admin,
      id: "createAgentClient",
      summary: "签发前线 Agent 凭证",
      description:
        "每次签发都须提交当前管理员的新动态码 code，包括首次签发、接替身份和调整权限后重新签发。每个客户端只分配一种角色，未选操作时只读。辅审客户端指派前先核对 GET /api/reviews 的 agentOnly 与 version。接替时先撤销或等待原凭证到期，确认全局、原身份及其最新客户端均未冻结，再填写原 profileId 和相同角色重新授权。新客户端可继续维护原稿。客户端凭证明文只在此响应中返回一次，仅用于换证。",
      write: true,
      body: ref("AgentClientInput"),
      input: grant,
      status: 201,
      output: ref("AgentGrant"),
      example: { client: issued, token: "apagt_" + "0".repeat(64) },
      errors: {
        400: "核对授权字段和动态码。动态码缺失、无效、过期或已使用时拒绝签发。",
        403: forbidden + "关闭时不能签发。",
        404: "没有找到对应的前线 Agent 身份。",
        409: "全局、身份或该身份最新客户端被冻结，原凭证尚有效，角色不一致，或指派的待审版本已变化。",
        429: verificationLimit,
      },
    }),
  },
  "/api/operations/agents/{id}/revoke": {
    post: op({
      ...admin,
      id: "revokeAgentClient",
      summary: "撤销客户端授权",
      description:
        "使用管理员会话提交空对象。旧令牌随后不能读取或写入。已发布的文章保留，需停止展示时由管理员下架。",
      params: [clientId],
      write: true,
      body: object({}),
      input: {},
      output: ref("AgentClient"),
      example: {
        ...issued,
        revokedAt: "2026-12-02T10:00:00.000Z",
        revokedBy: issued.createdBy,
        revokeReason: "",
      },
      errors: { 403: forbidden, 404: "找不到此客户端。", 409: "授权已撤销。" },
    }),
  },
  "/api/operations/agents/freeze": {
    post: op({
      ...admin,
      id: "freezeAgentAccess",
      summary: "冻结或解除冻结",
      description:
        "按客户端、关联身份或全部 Agent 执行。冻结时传 frozen=true 并省略 code，立即撤销对应凭证。受影响的待审稿暂停发布，已公开文章保持可见。解冻时传 frozen=false 和当前管理员的新动态码 code。解冻后旧凭证仍失效，重新签发需再次验证。",
      write: true,
      body: ref("AgentFreeze"),
      input: {
        scope: "client",
        targetId: issued.id,
        frozen: true,
        reason: "暂停接入，核对异常操作。",
      },
      output: object({ ok: { type: "boolean", const: true } }),
      example: { ok: true },
      errors: {
        400: "核对冻结范围、目标及原因。冻结时不得传 code，解冻须提交有效且未使用的动态码。",
        403: forbidden,
        404: "未找到冻结目标。",
        409: "该对象未处于冻结状态，请刷新后核对。",
        429: verificationLimit,
      },
    }),
  },
  "/api/operations/agents/events": {
    get: op({
      ...admin,
      id: "listAgentEvents",
      summary: "查询 Agent 审计与告警",
      description:
        "管理员按客户端和告警标记检索。以稿件 ID 和版本核对受影响的操作。管理员动态码验证失败计入拒绝记录，连续失败等异常可产生告警。重复越权可能自动冻结客户端。",
      params: [
        param(
          "query",
          "clientId",
          { ...text, maxLength: 64 },
          "按客户端 ID 筛选。",
        ),
        param(
          "query",
          "alerts",
          { ...text, enum: ["0", "1"] },
          "填 1 时只返回告警。",
        ),
        ...pagination,
      ],
      output: object({
        items: { type: "array", items: ref("AgentEvent"), maxItems: 100 },
        total: count,
      }),
      example: {
        items: [
          {
            id: "55000000-0000-4000-8000-000000000001",
            at,
            clientId: issued.id,
            profileId,
            actorId: null,
            action: "create",
            articleId: story.id,
            version: 1,
            outcome: "allow",
            reason: "",
          },
        ],
        total: 1,
      },
      errors: { 400: "筛选或分页参数无效。", 403: forbidden },
    }),
  },
  "/api/agents/v1/token": {
    post: audited(
      op({
        tag: "前线 Agent",
        auth: "agentGrant",
        id: "exchangeAgentToken",
        summary: "换取短期访问令牌",
        description:
          "使用客户端凭证 apagt_ 作为 Bearer，提交空 JSON 对象。无需幂等键。访问令牌最多有效 15 分钟且不超过客户端有效期。已撤销或冻结时立即失效。MCP 由适配器内部处理此操作。",
        write: true,
        body: object({}),
        input: {},
        output: ref("AgentAccess"),
        example: {
          accessToken: "apacc_" + "0".repeat(64),
          expiresAt: "2026-12-01T09:15:00.000Z",
        },
        errors: { 401: "客户端凭证无效、过期或已撤销。", 404: missing },
      }),
    ),
  },
  "/api/agents/v1/capabilities": {
    get: agent({
      id: "getCapabilities",
      summary: "核对客户端能力",
      description:
        "返回当前客户端 ID、关联身份、角色、到期时间、前线分类和允许的操作。Agent 接口未启用时返回 404。",
      output: ref("AgentCapabilities"),
      example: allowed,
    }),
  },
  "/api/agents/v1/status": {
    get: agent({
      id: "getStatus",
      summary: "读取授权范围内的运营状态",
      description:
        "返回当前授权、仅在可见稿件范围内的统计和最近变更时间，以及关联身份今日送审用量与重置时间。无可见稿件时 latestAt 为 null。",
      output: ref("AgentStatus"),
      example: {
        ...allowed,
        counts: { draft: 1, pending: 0, rejected: 0, published: 0 },
        latestAt: at,
        quota: {
          limit: 3,
          used: 0,
          remaining: 3,
          resetAt: "2026-12-02T00:00:00.000Z",
        },
      },
    }),
  },
  "/api/agents/v1/assets": {
    post: agent({
      id: "uploadAsset",
      summary: "上传前线图片",
      action: "upload",
      role: "writer",
      description:
        "发送单帧 JPEG、PNG、WebP 或 GIF 原始字节。最长边 8192，最多 1600 万像素，上传及重新编码后均不得超过 8 MiB。每个写稿身份每小时最多上传 20 张，24 小时内上限 64 MiB。将返回的 url 用于封面或正文。只能引用当前写稿身份的上传图。",
      requestBody: upload.requestBody,
      status: 201,
      output: ref("UploadedImage"),
      example: upload.responses[201].content["application/json"].example,
      errors: {
        400: "图片或幂等键无效。",
        415: "请发送未压缩的支持格式图片。",
      },
    }),
  },
  "/api/agents/v1/assets/{name}": {
    get: agent({
      id: "getAsset",
      summary: "预览前线配图",
      description:
        "使用上传结果 url 的最后一段文件名。审核客户端仅可读取其待审稿所需的配图。公开图片可通过主站 /api/uploads/{name} 匿名读取。",
      params: image.parameters.filter(
        (item) => item.in === "path" || item.name === "Range",
      ),
      responses: {
        200: image.responses[200],
        206: image.responses[206],
      },
    }),
  },
  "/api/agents/v1/submissions": {
    get: agent({
      id: "listSubmissions",
      summary: "列出可访问稿件",
      description:
        "写稿客户端查看关联身份的稿件，辅审客户端只能查看明确指派的仍在待审的版本。",
      params: [
        param("query", "status", status, "可选状态筛选。"),
        ...pagination,
      ],
      output: object({
        items: { type: "array", maxItems: 100, items: ref("AgentSummary") },
        total: { type: "integer", minimum: 0 },
      }),
      example: { items: [pending], total: 1 },
      errors: { 400: "状态或分页参数无效。" },
    }),
    post: agent({
      id: "createDraft",
      summary: "创建前线草稿",
      action: "create",
      role: "writer",
      description:
        "创建未公开的前线稿。每个外部写稿身份每小时最多新建 5 篇。保留响应中的 id 和 version，核对内容后另行送审。",
      body: ref("AgentDraft"),
      input: post,
      status: 201,
      output: ref("AgentSummary"),
      example: story,
    }),
  },
  "/api/agents/v1/submissions/{id}": {
    get: agent({
      id: "getSubmission",
      summary: "读取稿件详情与历史",
      description:
        "返回当前正文、来源、审核意见和版本记录。以 version 为准提交变更。辅审客户端只能读取获指派的待审版本，不能查看其他版本的记录。",
      params: [storyId],
      output: ref("AgentDetail"),
      example: {
        ...story,
        ...post,
        cover: null,
        note: null,
        history: [
          {
            version: 1,
            role: "agent-writer",
            action: "create",
            note: null,
            at,
          },
        ],
      },
    }),
    put: agent({
      ...edit,
      id: "reviseDraft",
      action: "revise",
      summary: "保存完整修订稿",
      description:
        "提交当前版本号及完整稿件。修改待审稿还需 cancel 权限。修订生成草稿，需重新送审，已公开版本保持可见。省略封面或来源会清空，摘要可自动提取。每个身份每小时最多修订 30 次。",
      body: ref("AgentRevision"),
      input: revision,
      example: {
        ...story,
        version: 4,
        title: revision.title,
        hasPublishedVersion: true,
      },
    }),
  },
  "/api/agents/v1/submissions/{id}/submit": {
    post: agent({
      ...edit,
      id: "submitForReview",
      action: "submit",
      summary: "送交主站审核",
      description:
        "写稿客户端提交当前草稿，进入主站运营后台，须经人工终审才能发布。单稿最多关联 12 张图片。每个身份最多积压 10 篇待审稿，重复稿受限，每日送审限额见状态接口。",
      body: object({ version }),
      input: { version: 1 },
      example: pending,
    }),
  },
  "/api/agents/v1/submissions/{id}/review": {
    post: agent({
      ...edit,
      role: "reviewer",
      id: "reviewSubmission",
      action: "review",
      summary: "提交 AI 辅审意见",
      description:
        "只接收明确指派的待审版本。approve 和 reject 均须填写意见。稿件仍待人工审核，版本号保持不变。每个客户端对同一版本只能提一次意见。离队或改版后旧指派失效。",
      body: object({
        version,
        decision: reviews.ReviewDecision.properties.decision,
        note: reason,
      }),
      input: {
        version: 2,
        decision: "approve",
        note: "资料与来源一致，建议人工复核后发布。",
      },
      example: pending,
    }),
  },
  "/api/agents/v1/submissions/{id}/cancel": {
    post: agent({
      ...edit,
      id: "cancelSubmission",
      action: "cancel",
      summary: "取消本次送审",
      description:
        "将自己的待审版本退回草稿，版本号递增。已有公开正文和附件继续可见。再次送审需使用新版本。",
      body: object({ version, note: reason }, ["version"]),
      input: { version: 2, note: "补充测试数据后重新送审。" },
      example: { ...story, version: 3 },
    }),
  },
  "/api/agents/v1/submissions/{id}/withdraw-request": {
    post: agent({
      ...edit,
      id: "requestWithdrawal",
      action: "withdraw-request",
      summary: "申请撤稿",
      description:
        "写稿客户端对有公开版的本人稿件提出撤稿申请并说明原因。每个客户端对同一版本只能申请一次。文章仍公开，版本不变。管理员通过 GET /api/operations/articles?status=withdraw_requested 核对后决定是否下架。",
      body: object({ version, note: reason }),
      input: { version: 3, note: "等待作者补充验证数据。" },
      example: live,
    }),
  },
};
