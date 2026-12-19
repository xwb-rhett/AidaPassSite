import { categories } from "@aidapass/shared/sections";
import { op, param, ref } from "./helpers.mjs";
import { articleExample, managedSummaryExample } from "./content.mjs";

const operator = { tag: "运营管理", auth: "member" };
const text = { type: "string" };
const nullableText = { type: ["string", "null"] };
const time = { type: "string", format: "date-time" };
const version = { type: "integer", minimum: 1 };
const roleVersion = {
  type: "integer",
  minimum: 0,
  description: "该账号的角色版本号，从 0 开始。变更后加一。",
};
const section = { ...text, enum: Object.keys(categories) };
const status = { ...text, enum: ["published", "taken_down"] };
const kind = { ...text, enum: ["review", "moderation", "role", "samples"] };
const assignable = {
  ...text,
  enum: ["author", "creator", "reviewer", "admin"],
};
const reason = {
  ...text,
  minLength: 1,
  maxLength: 500,
  pattern: "\\S",
  description: "填写操作原因。去除首尾空白后 1 至 500 字。",
};
const object = (properties) => ({
  type: "object",
  required: Object.keys(properties),
  properties,
  additionalProperties: false,
});
const page = (name) =>
  object({
    items: { type: "array", maxItems: 100, items: ref(name) },
    total: { type: "integer", minimum: 0, description: "符合筛选条件的总数。" },
  });

const article = {
  id: text,
  title: text,
  section,
  author: text,
  profileId: {
    ...nullableText,
    description: "作者主页 ID，历史游客稿为 null。",
  },
  version,
  updatedAt: time,
  status,
  reason: { ...nullableText, description: "下架原因。公开时为 null。" },
  hasProposal: {
    type: "boolean",
    description: "是否另有待审修订稿。此处只展示公开版或下架前的公开版。",
  },
  withdrawalRequested: {
    type: "boolean",
    description:
      "当前公开版是否有 Agent 撤稿申请。仅管理员可见，审核员固定返回 false。",
  },
};
export const schemas = {
  OpsSession: {
    ...object({
      profileId: text,
      nickname: text,
      role: { ...text, enum: ["admin", "reviewer"] },
      owner: {
        type: "boolean",
        const: true,
        description: "仅 0 号超级管理员返回此字段。",
      },
    }),
    required: ["profileId", "nickname", "role"],
  },
  OpsSampleVisibility: object({
    enabled: {
      type: "boolean",
      description: "是否允许首页、前线和基地公开展示排版样稿。主站默认关闭。",
    },
    version: {
      type: "integer",
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
      description: "设置版本从 0 开始。提交变更时填写最近读取的版本。",
    },
  }),
  OpsArticle: object(article),
  OpsArticlePage: page("OpsArticle"),
  OpsArticleDetail: object({
    ...article,
    body: text,
    tag: text,
    summary: text,
    cover: nullableText,
    commentsEnabled: { type: "boolean" },
    agentNotes: ref("AgentNotes"),
    frozen: { type: "boolean" },
  }),
  OpsModeration: object({
    version,
    action: { ...text, enum: ["take_down", "restore"] },
    reason,
  }),
  OpsUser: object({
    id: { ...text, description: "站内主页 ID。" },
    nickname: text,
    role: ref("ArticleRole"),
    version: roleVersion,
    editable: {
      type: "boolean",
      description: "当前管理员能否调整该账号的角色。",
    },
  }),
  OpsUserPage: page("OpsUser"),
  OpsRoleChange: {
    ...object({
      version: roleVersion,
      role: assignable,
      code: ref("MemberTotp"),
    }),
    required: ["version", "role"],
    if: { properties: { role: { const: "admin" } } },
    then: { required: ["code"] },
  },
  OpsEvent: object({
    id: { type: "integer" },
    kind,
    action: {
      ...text,
      enum: [
        "approve",
        "reject",
        "take_down",
        "restore",
        "set_role",
        "show_samples",
        "hide_samples",
      ],
    },
    actorId: {
      ...text,
      description: "操作者的主页 ID，账号注销后可为空字符串。",
    },
    actor: text,
    actorRole: ref("ArticleRole"),
    targetId: {
      ...text,
      description: "稿件 ID、账号主页 ID 或样稿设置标识 sample-visibility。",
    },
    target: {
      ...text,
      description:
        "稿件标题、目标账号昵称或「排版样稿」。稿件永久删除后仅保留稿件 ID。",
    },
    version: {
      ...version,
      description: "操作完成后的稿件、角色或样稿设置版本号。",
    },
    at: time,
    reason: nullableText,
    fromRole: { anyOf: [assignable, { type: "null" }] },
    toRole: { anyOf: [assignable, { type: "null" }] },
  }),
  OpsEventPage: page("OpsEvent"),
};

const session = {
  profileId: "22000000-0000-4000-8000-000000000002",
  nickname: "许言",
  role: "admin",
};
const {
  id,
  title,
  author,
  profileId,
  updatedAt,
  body,
  tag,
  summary,
  cover,
  commentsEnabled,
} = articleExample;
const published = {
  id,
  title,
  section: articleExample.section,
  author,
  profileId,
  version: managedSummaryExample.version,
  updatedAt,
  status: "published",
  reason: null,
  hasProposal: false,
  withdrawalRequested: false,
};
const detail = {
  ...published,
  body,
  tag,
  summary,
  cover,
  commentsEnabled,
  agentNotes: [],
  frozen: false,
};
const takeDown = {
  version: published.version,
  action: "take_down",
  reason: "等待补充测试数据来源。",
};
const at = "2026-12-02T09:00:00.000Z";
const user = {
  id: profileId,
  nickname: author,
  role: "author",
  version: 0,
  editable: true,
};
const promote = {
  version: user.version,
  role: "reviewer",
};

const articleId = param(
  "path",
  "id",
  text,
  "运营文章列表中的稿件 ID。",
  true,
  id,
);
const userId = param(
  "path",
  "id",
  text,
  "账号列表中的站内主页 ID。",
  true,
  user.id,
);
const search = (description) =>
  param("query", "q", { ...text, maxLength: 80 }, description);
export const pagination = [
  param(
    "query",
    "limit",
    { type: "integer", minimum: 1, maximum: 100, default: 30 },
    "本页最多返回的条数。",
  ),
  param(
    "query",
    "offset",
    {
      type: "integer",
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
      default: 0,
    },
    "从筛选结果开头跳过的条数。",
  ),
];
const invalid = "筛选或分页参数无效。";
const forbidden = "仅限审核员和管理员。";
const admin = "仅限管理员。";
const missing = "稿件不存在或当前身份不可查看。";

export const paths = {
  "/api/operations/session": {
    get: op({
      ...operator,
      id: "getOperationsSession",
      summary: "核对当前运营身份",
      description:
        "使用主站会话核对当前角色。0 号账号返回 role=admin 和 owner=true。普通作者、创作者及两种 Agent 均无运营后台权限。运营写入在事务中再次核对会话和角色。会话失效返回 401，角色变化或权限不足返回 403，需重新核对身份。",
      output: ref("OpsSession"),
      example: session,
      errors: { 403: forbidden },
    }),
  },
  "/api/operations/sample-visibility": {
    get: op({
      ...operator,
      id: "getSampleVisibility",
      summary: "查看全站排版样稿开关",
      description:
        "仅管理员。读取当前实例的排版样稿公开展示设置及其版本。该设置不影响演示装备。",
      output: ref("OpsSampleVisibility"),
      example: { enabled: false, version: 0 },
      errors: { 403: admin },
    }),
    patch: op({
      ...operator,
      id: "setSampleVisibility",
      write: true,
      summary: "设置全站排版样稿开关",
      description:
        "仅管理员。提交期望的 enabled 和当前 version。实际变更后版本加一，通知前线和基地刷新，并写入 samples 操作日志。版本一致且开关未变时原样返回。关闭后公开列表和详情隐藏样稿，保留原稿。",
      body: ref("OpsSampleVisibility"),
      input: { enabled: true, version: 0 },
      output: ref("OpsSampleVisibility"),
      example: { enabled: true, version: 1 },
      errors: {
        400: "请求体仅允许 enabled 布尔值和 version 非负安全整数，二者都必填。",
        403: admin,
        409: "样稿设置已变化，请重新读取后核对。",
      },
    }),
  },
  "/api/operations/articles": {
    get: op({
      ...operator,
      id: "listOperationsArticles",
      summary: "按稿件或作者检索运营文章",
      description:
        "默认查询公开文章。管理员可筛选有撤稿申请的公开版或已下架文章。修订稿未获批准时保留申请标记，新版获批或原版下架后标记清除。仅有待审版本的稿件请在 GET /api/reviews 中查询。",
      params: [
        search("按标题、署名、稿件 ID 或作者主页 ID 检索。"),
        param(
          "query",
          "section",
          section,
          "按前线 news 或基地 literacy 筛选。",
        ),
        param(
          "query",
          "status",
          {
            ...status,
            enum: [...status.enum, "withdraw_requested"],
            default: "published",
          },
          "published 为公开，taken_down 为运营下架，withdraw_requested 仅筛出有撤稿申请的公开文章，返回的 status 仍为 published。",
        ),
        ...pagination,
      ],
      output: ref("OpsArticlePage"),
      example: { items: [published], total: 1 },
      errors: {
        400: invalid,
        403: forbidden + "已下架和撤稿申请列表仅管理员可查。",
      },
    }),
  },
  "/api/operations/articles/{id}": {
    get: op({
      ...operator,
      id: "getOperationsArticle",
      summary: "查看运营文章正文与版本",
      description:
        "审核员仅可查看公开文章。管理员还能查看运营下架时的原公开版，并凭主站身份读取该版本专属图片。私密稿、撤回稿和回收站稿件均不可查看。Agent 撤稿申请只供人工核对，实际下架需管理员另行执行。",
      params: [articleId],
      output: ref("OpsArticleDetail"),
      example: detail,
      errors: { 403: forbidden, 404: missing },
    }),
    post: op({
      ...operator,
      id: "moderateArticle",
      write: true,
      summary: "下架文章或恢复公开",
      description:
        "仅管理员。提交刚核对的 version、操作和原因。take_down 暂停展示和修订稿审核，清除代表作置顶。restore 仅恢复此前下架的公开版本，不恢复置顶。成功后版本加一，修订稿仍需单独处理。",
      params: [articleId],
      body: ref("OpsModeration"),
      input: takeDown,
      output: ref("OpsArticleDetail"),
      example: {
        ...detail,
        status: "taken_down",
        version: detail.version + 1,
        updatedAt: at,
        reason: takeDown.reason,
      },
      errors: {
        400: "版本、操作或原因无效。",
        403: admin,
        404: missing,
        409: "版本或上下架状态已变化，请重新核对文章。",
      },
    }),
  },
  "/api/operations/users": {
    get: op({
      ...operator,
      id: "listOperationsUsers",
      summary: "查询站内账号和当前角色",
      description:
        "仅管理员。仅列出已有站内资料的账号，不提供登录标识、邮箱或私密资料。可按 Agent 角色筛选，账号列表不提供凭证管理。",
      params: [
        search("按昵称或站内主页 ID 检索。"),
        param("query", "role", ref("ArticleRole"), "按单个角色筛选。"),
        ...pagination,
      ],
      output: ref("OpsUserPage"),
      example: { items: [user], total: 1 },
      errors: { 400: invalid, 403: admin },
    }),
  },
  "/api/operations/users/{id}": {
    patch: op({
      ...operator,
      id: "setOperationsUserRole",
      write: true,
      summary: "调整账号的投稿、审核或管理角色",
      description:
        "仅管理员。选择 editable 为 true 的账号，核对资料 ID 和角色版本。授予或撤销管理员角色仅限 0 号账号，须提交本人未使用的动态码 code。提权目标必须已开启双重验证。变更管理员权限后目标账号原有会话和邮件链接一并失效。本人、0 号账号及 Agent 不可在此调整。",
      params: [userId],
      body: ref("OpsRoleChange"),
      input: promote,
      output: ref("OpsUser"),
      example: { ...user, version: user.version + 1, role: promote.role },
      errors: {
        400: "核对角色、版本、动态码及目标账号的验证器绑定状态。",
        403: "无权调整该账号或授予该角色。",
        404: "站内账号不存在。",
        409: "版本冲突或角色没有变化，请重新核对账号。",
      },
    }),
  },
  "/api/operations/events": {
    get: op({
      ...operator,
      id: "listOperationsEvents",
      summary: "查询审核、上下架、角色和样稿设置变更记录",
      description:
        "审核员只能查看审核记录。管理员可查询全部记录。操作记录包含操作者、对象、操作后版本、时间与原因，不返回稿件正文或历史快照。样稿设置的 reason、fromRole、toRole 均为空。",
      params: [
        search("按操作者、操作对象、文章作者或相应 ID 检索。"),
        param(
          "query",
          "kind",
          kind,
          "review 为审核，moderation 为上下架，role 为角色变更，samples 为排版样稿设置变更。",
        ),
        param(
          "query",
          "articleId",
          { ...text, minLength: 1, maxLength: 100, pattern: "\\S" },
          "仅查看此稿件的操作历史。",
        ),
        ...pagination,
      ],
      output: ref("OpsEventPage"),
      example: {
        items: [
          {
            id: 2,
            kind: "moderation",
            action: "take_down",
            actorId: session.profileId,
            actor: session.nickname,
            actorRole: session.role,
            targetId: id,
            target: title,
            version: detail.version + 1,
            at,
            reason: takeDown.reason,
            fromRole: null,
            toRole: null,
          },
        ],
        total: 1,
      },
      errors: {
        400: invalid,
        403: forbidden + "上下架、角色和样稿设置变更记录仅管理员可查。",
      },
    }),
  },
};
