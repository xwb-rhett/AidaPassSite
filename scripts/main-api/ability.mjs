import { op, param, ref } from "./helpers.mjs";
import {
  dimensions,
  form,
  publicQuestion,
  score,
  versions as bankVersions,
} from "../../backend/src/modules/assessment/ability-bank.ts";

const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  ...(required.length && { required }),
  additionalProperties: false,
});
const list = (items) => ({ type: "array", items });
const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
const text = { type: "string" };
const flag = { type: "boolean" };
const count = { type: "integer", minimum: 0 };
const dateTime = { type: "string", format: "date-time" };
const percent = { type: "number", minimum: 0, maximum: 100 };
const attemptId = { type: "string", format: "uuid" };
const mode = {
  type: "string",
  enum: ["quick", "full"],
  description:
    "quick 为 10 题探索版，full 为 46 题完整版。新建完整版需要 canStartFull 为 true。",
};
const token = {
  type: "string",
  pattern: "^[a-f0-9]{64}$",
  writeOnly: true,
  description: "从测评邮件链接取出同名用途的令牌，示例值不可用。",
};
const email = {
  type: "string",
  format: "email",
  maxLength: 254,
  description: "登录邮箱，按小写保存。",
};
const password = {
  type: "string",
  format: "password",
  minLength: 12,
  maxLength: 128,
  writeOnly: true,
};
const snapshot = {
  id: attemptId,
  mode,
  status: { type: "string", enum: ["draft", "submitted"] },
  updatedAt: dateTime,
};
const dimension = {
  ...count,
  maximum: 4,
  description: "五个维度的下标，从 0 开始。",
};
const dimensionInfo = { id: text, name: text };
const summaryScore = { ...dimensionInfo, score: percent, count };
const reflection = { id: text, text, answer: text };
const revision = {
  ...count,
  description: "新答卷从 0 开始，保存和首次提交各递增 1。",
};
const prediction = {
  ...nullable({ ...count, maximum: 15 }),
  description:
    "预计答对的客观题数。探索版可省略，也接受 0 至 5 的整数。完整版草稿允许为空，提交前须保存 0 至 15 的整数。",
};

export const schemas = {
  AbilityVersions: object({
    framework: text,
    bank: text,
    form: text,
    scoring: text,
    report: text,
  }),
  AbilityIndex: object({
    status: { type: "string", enum: ["internal"] },
    enabled: { ...flag, description: "探索版可新建答卷。" },
    fullEnabled: {
      ...flag,
      description: "全站是否允许新建完整版答卷。",
    },
    canStartFull: {
      ...flag,
      description:
        "当前用户可创建完整版答卷。仅当 fullEnabled 为 true 且账号已登录并通过邮箱验证时为 true。",
    },
    mailReady: {
      ...flag,
      description: "已配置邮件服务或测试替身，实际投递可能失败。",
    },
    scope: {
      type: "string",
      pattern: "^[a-f0-9]{64}$",
      description:
        "当前访客与登录身份的核对值。后续请求原样传入 X-Ability-Scope，登录、退出或重置密码后重新获取。",
    },
    sessionExpiresInMs: {
      ...nullable(count),
      description: "当前测评会话剩余毫秒数，未登录时为 null。",
    },
    account: nullable(
      object({
        email,
        verified: flag,
        source: {
          type: "string",
          enum: ["site", "ability"],
          description:
            "site 为主站账号，ability 为独立测评账号。两者同时登录时以主站为准。",
        },
      }),
    ),
    dimensions: list(object({ ...dimensionInfo, practice: text })),
    versions: ref("AbilityVersions"),
    attempts: { ...list(object(snapshot)), maxItems: 100 },
  }),
  AbilityQuestion: object({
    id: text,
    dimension,
    type: { type: "string", enum: ["objective", "sjt", "behavior", "growth"] },
    text,
    options: {
      ...list(text),
      description: "依次从 0 编号，以本答卷的选项顺序作答。",
    },
  }),
  AbilityAnswers: {
    type: "object",
    description:
      "键必须是当前答卷的题目 ID。单选题填选项下标，情境题 sjt 填两个不同的有效下标 best 和 worst。每题均可选 -1 表示不确定或不愿回答。提交前必须逐题填写。",
    additionalProperties: {
      oneOf: [
        { type: "integer", minimum: -1, maximum: 3 },
        object({
          best: { ...count, maximum: 3 },
          worst: { ...count, maximum: 3 },
        }),
      ],
    },
  },
  AbilityLimitedReport: object({
    dimensions: list(object(summaryScore)),
    versions: ref("AbilityVersions"),
  }),
  AbilityDetailedReport: object({
    mode: { type: "string", const: "full" },
    versions: ref("AbilityVersions"),
    completedAt: dateTime,
    dimensions: list(
      object({
        ...summaryScore,
        practice: text,
        objective: percent,
        sjt: percent,
      }),
    ),
    total: { ...percent, description: "五维平均分，满分 100。" },
    archetype: text,
    calibration: object({
      predicted: count,
      correct: count,
      count,
      gap: {
        type: "number",
        minimum: -100,
        maximum: 100,
        description: "预计正确率减实际正确率，单位为百分点。",
      },
    }),
    practices: list(text),
    evidence: list(
      object({
        id: text,
        text,
        dimension,
        score: { type: "number", enum: [0, 0.5, 1] },
        explanation: text,
      }),
    ),
    self: list(object(reflection)),
    growth: list(object({ ...reflection, theme: text })),
  }),
  AbilityAttempt: object({
    ...snapshot,
    revision,
    prediction,
    questions: list(ref("AbilityQuestion")),
    answers: ref("AbilityAnswers"),
    versions: ref("AbilityVersions"),
    bound: {
      ...flag,
      description:
        "答卷已归属账号时为 true。未绑定的访客答卷需要本人显式认领。",
    },
    reportLimited: {
      ...flag,
      description:
        "探索版始终为 true，提交后仅显示五维简要画像，登录或认领后仍保留简版。",
    },
    locked: {
      ...flag,
      description: "历史完整版尚未绑定已验证账号时为 true，认领前不返回报告。",
    },
    report: {
      oneOf: [
        { type: "null" },
        ref("AbilityLimitedReport"),
        ref("AbilityDetailedReport"),
      ],
      description:
        "草稿与锁定的完整版返回 null，已提交的探索版提供简要画像，已解锁的完整版提供完整定位、解析及自述反馈。",
    },
  }),
  AbilityDraftInput: object(
    {
      revision,
      answers: ref("AbilityAnswers"),
      prediction,
    },
    ["revision", "answers"],
  ),
  AbilityCredentials: object({ email, password }),
  AbilitySuccess: object({ ok: { type: "boolean", const: true } }),
};

// Keep the current form IDs for executable requests. Supply fictional question
// content and marking keys so the generated contract contains no answer key.
const { status, ...versions } = bankVersions;
const questions = form("quick").map(
  ({ id, dimension, type, options }, index) => ({
    id,
    dimension,
    type,
    text: `示例题 ${index + 1} · ${dimensions[dimension].name}`,
    options: options.map((_, i) => `示例选项 ${i + 1}`),
    explanation: "示例解析，实际内容取自答卷快照。",
    ...(type === "sjt" ? { best: 1, worst: 3 } : { correct: 1 }),
  }),
);
const attempt = {
  id: "ee06e86c-59a6-4ff0-9757-000000000001",
  updatedAt: "2026-01-01T12:00:00.000Z",
  mode: "quick",
  status: "draft",
};
const draft = {
  ...attempt,
  revision: 0,
  versions,
  questions: questions.map(publicQuestion),
  answers: {},
  prediction: null,
  bound: false,
  reportLimited: true,
  locked: false,
  report: null,
};
const answers = Object.fromEntries(
  questions.map(({ id, type }, i) => [
    id,
    i > 3 ? -1 : type === "sjt" ? { best: 1, worst: 0 } : 1,
  ]),
);
const saved = {
  ...draft,
  answers,
  revision: 1,
  updatedAt: "2026-01-01T12:01:00.000Z",
};
const completedAt = "2026-01-01T12:02:00.000Z";
// Only the dimension scores are used. They are independent of calibration.
const report = score("quick", answers, 0, questions);
const submitted = {
  ...saved,
  status: "submitted",
  revision: 2,
  updatedAt: completedAt,
  report: {
    versions,
    dimensions: report.dimensions.map(({ id, name, score, count }) => ({
      id,
      name,
      score,
      count,
    })),
  },
};
const credentials = {
  email: "learner@example.test",
  password: "demo-password-123",
};
const emailInput = { email: credentials.email };
const attemptPath = [
  param("path", "id", attemptId, "当前身份可访问的答卷 ID。", true, attempt.id),
];
const missing = "记录不存在或不属于当前身份。";
const conflict = "版本过旧或记录已变更。先保留本次输入，再读取最新答卷。";
const fullAccess = {
  401: "请先登录再访问完整版答卷。",
  403: "访问完整版答卷需要先完成邮箱验证。",
};
const claimFirst = "历史访客完整版需先认领才能继续作答。";
const unavailable = "邮件服务尚未配置、投递失败或服务繁忙。";
const siteActive = "当前已登录主站，请先退出主站再操作独立测评账号。";
const sessionHint =
  "服务端写入有效期 30 天的 aidapass_session Cookie。随后重新获取测评首页的 scope。";
const success = { output: ref("AbilitySuccess"), example: { ok: true } };
const operation = (config) =>
  op({ tag: "AI 能力测评", auth: "ability", ...config });
const record = (config) =>
  operation({
    params: attemptPath,
    output: ref("AbilityAttempt"),
    ...config,
    errors: {
      ...(config.auth !== "abilityOwner" && fullAccess),
      404: missing,
      ...config.errors,
    },
  });
const account = (config) =>
  operation({
    auth: "abilityAuth",
    write: true,
    ...success,
    ...config,
    errors: {
      429: "同一 IP 在 15 分钟内最多发起 20 次测评认证操作，同时受主站限流约束。",
      ...config.errors,
    },
  });

export const paths = {
  "/api/ability": {
    get: operation({
      id: "getAbilityIndex",
      summary: "读取测评状态与历史答卷",
      description:
        "首次访问或切换身份后，先不带 X-Ability-Scope 获取新值。按更新时间倒序返回当前账号和本浏览器尚未关联的可见答卷，最多 100 条。访客答卷自最后更新起保留 30 天。历史访客完整版仅在原浏览器登录已验证账号后可见，需显式认领后查看报告。",
      output: ref("AbilityIndex"),
      example: {
        status,
        enabled: true,
        fullEnabled: true,
        canStartFull: false,
        mailReady: true,
        scope: "a".repeat(64),
        sessionExpiresInMs: null,
        account: null,
        dimensions,
        versions,
        attempts: [attempt],
      },
    }),
  },
  "/api/ability/attempts": {
    post: operation({
      id: "createAbilityAttempt",
      summary: "创建测评答卷",
      write: true,
      description:
        "访客可选 quick 做 10 题，提交后直接查看五维简要画像。canStartFull 为 true 时还可选 full 做 46 题，其中 30 道能力题和 16 道自述题。已登录时绑定当前账号，主站用户须携带 X-Ability-Scope。示例题干和选项均为模拟数据，请使用实际响应中的题目与答卷 ID。",
      body: object({ mode }),
      input: { mode: "quick" },
      output: ref("AbilityAttempt"),
      example: draft,
      errors: {
        400: "测评版本无效。",
        ...fullAccess,
        503: "测评版本未开放。",
      },
    }),
  },
  "/api/ability/attempts/{id}": {
    get: record({
      id: "getAbilityAttempt",
      summary: "查看答卷与可见报告",
      description:
        "绑定账号的答卷仅限本人查看。未绑定时需要原访客 Cookie，历史完整版还需登录已验证账号。仅已提交且绑定已验证账号的完整版可查看完整定位与画像。",
      example: saved,
    }),
    put: record({
      id: "saveAbilityDraft",
      summary: "保存测评草稿",
      write: true,
      description:
        "提交当前 revision 与整份 answers。已保存答案将被替换，省略 prediction 会清空预估。探索版无需预估，完整版须在提交前保存预估。以返回的新版本号继续保存或提交。",
      body: ref("AbilityDraftInput"),
      input: { revision: 0, answers },
      example: saved,
      errors: {
        400: "题目、答案格式或预计答对数量无效。",
        409: "答卷已提交，或" + conflict + claimFirst,
      },
    }),
    delete: record({
      id: "deleteAbilityAttempt",
      summary: "永久删除指定答卷",
      write: true,
      description:
        "当前答卷归属者可删除草稿或已提交记录，删除后原答卷及报告不可恢复。请求体发送空对象。",
      body: object({}),
      input: {},
      ...success,
    }),
  },
  "/api/ability/attempts/{id}/submit": {
    post: record({
      id: "submitAbilityAttempt",
      summary: "提交已保存的答卷",
      write: true,
      description:
        "探索版答完 10 题即可提交，无需预估。完整版须保存全部 46 题的选择和预计答对的客观题数，自述题可用 -1 跳过。提交最新 revision，首次提交会锁定答案并计分，重复提交返回当前可见结果。",
      body: object({ revision }),
      input: { revision: saved.revision },
      example: submitted,
      errors: {
        400: "尚有未作答的题目，或完整版缺少预计答对数量。",
        409: conflict + claimFirst,
      },
    }),
  },
  "/api/ability/attempts/{id}/claim": {
    post: record({
      id: "claimAbilityAttempt",
      summary: "将访客答卷关联到当前账号",
      write: true,
      auth: "abilityOwner",
      description:
        "需要已验证邮箱的主站或独立测评账号和原访客 Cookie。主站用户须携带当前 X-Ability-Scope。可关联草稿或已提交答卷。已绑定本人账号时原样返回，不允许转给其他账号。",
      body: object({}),
      input: {},
      example: { ...submitted, bound: true },
      errors: { 403: "请先登录并验证邮箱，或检查请求来源。" },
    }),
  },
  "/api/ability/auth/register": {
    post: account({
      id: "registerAbilityAccount",
      summary: "注册独立测评账号",
      description:
        "创建账号并登录，发送有效期 24 小时的邮箱验证链接。" +
        sessionHint +
        "若发信失败，账号和会话仍可能已创建，请检查登录状态并申请重发。",
      body: ref("AbilityCredentials"),
      input: credentials,
      errors: {
        400: "邮箱或密码格式无效。",
        409: "该邮箱已注册，或当前已登录主站。",
        503: unavailable,
      },
    }),
  },
  "/api/ability/auth/login": {
    post: account({
      id: "loginAbilityAccount",
      summary: "登录测评账号",
      description:
        "允许未验证邮箱的账号登录，领取答卷及查看详细报告仍需完成验证。" +
        sessionHint,
      body: ref("AbilityCredentials"),
      input: credentials,
      errors: {
        400: "邮箱格式无效。",
        401: "邮箱或密码不正确。",
        409: siteActive,
      },
    }),
  },
  "/api/ability/auth/logout": {
    post: account({
      id: "logoutAbilityAccount",
      summary: "退出当前测评会话",
      description:
        "撤销当前独立测评会话并清除 aidapass_session Cookie，不影响其他设备。未登录也会返回成功。请求体发送空对象。",
      body: object({}),
      input: {},
      errors: { 409: siteActive },
    }),
  },
  "/api/ability/auth/resend": {
    post: account({
      id: "resendAbilityVerification",
      summary: "重发测评邮箱验证链接",
      description:
        "仅向已注册且未验证的邮箱发送有效期 24 小时的链接。邮箱未注册或已经验证时也返回成功。",
      body: object({ email }),
      input: emailInput,
      errors: { 400: "邮箱格式无效。", 503: unavailable },
    }),
  },
  "/api/ability/auth/verify": {
    post: account({
      id: "verifyAbilityEmail",
      summary: "验证测评邮箱",
      description:
        "传入邮件链接中 verify 的值。成功后该账号所有验证链接失效。此操作不会自动登录或领取游客答卷。",
      body: object({ token }),
      input: { token: "b".repeat(64) },
      errors: { 400: "验证链接无效、已过期或已使用。" },
    }),
  },
  "/api/ability/auth/forgot": {
    post: account({
      id: "requestAbilityPasswordReset",
      summary: "申请测评密码重置链接",
      description:
        "已注册邮箱会收到有效期 1 小时的重置链接。未注册的邮箱也返回成功。",
      body: object({ email }),
      input: emailInput,
      errors: { 400: "邮箱格式无效。", 503: unavailable },
    }),
  },
  "/api/ability/auth/reset": {
    post: account({
      id: "resetAbilityPassword",
      summary: "重置测评密码",
      description:
        "传入邮件链接中 reset 的值和新密码。成功后撤销该账号所有测评会话，并使全部重置链接失效。请用新密码重新登录。",
      body: object({ token, password }),
      input: { token: "c".repeat(64), password: "changed-demo-123" },
      errors: { 400: "密码格式无效，或重置链接无效、已过期、已使用。" },
    }),
  },
  "/api/ability/auth/account": {
    delete: account({
      id: "deleteAbilityAccount",
      summary: "永久删除当前测评账号",
      auth: "abilityMember",
      description:
        "须使用当前测评账号密码确认。删除账号、绑定的全部答卷和会话，清除测评 Cookie。此操作不可恢复，不影响主站账号及未关联的游客答卷。",
      body: object({ password }),
      input: { password: credentials.password },
      errors: {
        401: "请先登录测评。",
        403: "密码不正确或请求来源无效。",
        409: siteActive,
      },
    }),
  },
};
