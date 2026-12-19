import { articleRoles } from "@aidapass/shared/articlePolicy";
import { op, param, ref } from "./helpers.mjs";
import {
  pendingExample,
  pendingSummaryExample,
  schemas as content,
} from "./content.mjs";

const tag = "稿件审核";
const version = { type: "integer", minimum: 1 };
const note = {
  type: "string",
  maxLength: 500,
  description: "审核意见，退回时必须填写非空理由，最多 500 字。",
};
const id = param(
  "path",
  "id",
  { type: "string" },
  "稿件 ID。审核时取待审队列的 id，查历史时取本人管理列表的 id。",
  true,
  pendingExample.id,
);
const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const pending = (base, extra) => ({
  ...base,
  properties: {
    ...base.properties,
    state: { type: "string", const: "pending" },
    ...extra,
  },
  required: [...base.required, ...Object.keys(extra)],
});
export const schemas = {
  ArticleRole: {
    type: "string",
    enum: articleRoles,
    description:
      "主站账号的投稿角色，依次为普通作者（默认）、认证创作者、审核员、管理员、旧写稿 Agent 和旧审核 Agent。两种旧机器角色仅允许读取本人资料卡，外部 Agent 另行授权。",
  },
  ReviewQueue: object({
    items: {
      type: "array",
      items: pending(content.ManagedSummary, {
        agentOnly: {
          type: "boolean",
          description:
            "是否为前线 Agent 稿件。仅此类稿件可按当前版本指派 AI 辅审。",
        },
      }),
    },
  }),
  PendingReviewDetail: pending(content.ManagedDetail, {
    sources: ref("AgentSources"),
    agentNotes: ref("AgentNotes"),
    frozen: {
      type: "boolean",
      description: "冻结期间仅允许人工退回，不能发布。",
    },
  }),
  ReviewDecision: {
    type: "object",
    properties: {
      version: { ...version, description: "本次已核阅的待审稿版本。" },
      decision: { type: "string", enum: ["approve", "reject"] },
      note,
    },
    required: ["version", "decision"],
    if: { properties: { decision: { const: "reject" } } },
    then: {
      required: ["note"],
      properties: { note: { minLength: 1, pattern: "\\S" } },
    },
  },
  ArticleHistory: object({
    events: {
      type: "array",
      items: object({
        version,
        action: {
          type: "string",
          description:
            "该版本对应的操作。运营下架记为 take_down，恢复公开记为 restore_publication。",
        },
        role: ref("ArticleRole"),
        at: { type: "string", format: "date-time" },
        note: {
          type: ["string", "null"],
          description: "审核意见或运营操作原因。没有说明时返回 null。",
        },
      }),
    },
  }),
};

const reviewer = { tag, auth: "member", params: [id] };
const missing = "稿件不存在或已不在待审队列。";
const forbidden = "需要审核角色，不能审核自己的稿件。";
const example = {
  version: 1,
  decision: "reject",
  note: "请补充改装前后的散热测试数据。",
};
const at = "2026-12-01T09:15:00.000Z";
export const paths = {
  "/api/reviews": {
    get: op({
      tag,
      id: "listPendingReviews",
      auth: "member",
      summary: "列出可审核的待审稿件",
      description:
        "仅供人工审核员和管理员调用。按送审时间从早到晚排列，不含本人的稿件。可从 agentOnly 为 true 的记录中获取待指派的稿件 ID 和版本。",
      output: ref("ReviewQueue"),
      example: { items: [{ ...pendingSummaryExample, agentOnly: false }] },
      errors: { 403: "当前账号无审核权限。" },
    }),
  },
  "/api/reviews/{id}": {
    get: op({
      ...reviewer,
      id: "getPendingReview",
      summary: "读取待审版本及正文",
      description:
        "从队列取稿件 ID，核对正文、分类、封面及插图。前线 Agent 投稿可附带 sources 与 agentNotes。待审专属图片经审核身份读取。本人稿件通过作者管理接口查看。",
      output: ref("PendingReviewDetail"),
      example: {
        ...pendingExample,
        sources: [],
        agentNotes: [],
        frozen: false,
      },
      errors: { 403: forbidden, 404: missing },
    }),
    post: op({
      ...reviewer,
      id: "reviewArticle",
      write: true,
      summary: "通过并发布，或退回给作者",
      description:
        "仅限人工审核员和管理员审核他人的稿件。使用刚核阅的 version，写入时复核会话和角色。approve 立即发布该版本，冻结期间不能通过。reject 必填 note。两种决定都递增版本号。退回时保留已有公开版。若版本冲突，应重新核阅最新正文。外部 Agent 的待审稿在下架恢复后需退回重新送审。",
      body: ref("ReviewDecision"),
      input: example,
      output: {
        allOf: [
          ref("ManagedDetail"),
          { properties: { state: { enum: ["published", "rejected"] } } },
        ],
      },
      example: {
        ...pendingExample,
        version: 2,
        state: "rejected",
        reviewNote: example.note,
        updatedAt: at,
      },
      errors: {
        400: "审核决定、版本或意见无效。",
        403: forbidden,
        404: missing,
        409: "版本或状态已变化，或外部稿件已冻结、送审校验失效。请按返回说明重新核对或退回重提。",
      },
    }),
  },
  "/api/profile/articles/{id}/history": {
    get: op({
      tag: "稿件与评论",
      id: "getArticleHistory",
      auth: "member",
      params: [id],
      summary: "查看本人稿件的操作历史",
      description:
        "仅限作者。按版本倒序返回记录，包含操作角色、时间和审核意见。",
      output: ref("ArticleHistory"),
      example: {
        events: [
          {
            version: 2,
            action: "reject",
            role: "reviewer",
            at,
            note: example.note,
          },
          {
            version: 1,
            action: "submit",
            role: "author",
            at: pendingExample.createdAt,
            note: null,
          },
        ],
      },
      errors: { 404: "稿件不存在或不属于当前账号。" },
    }),
  },
};
