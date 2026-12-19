// Common HTTP behaviour comes from backend/src/middleware/api.ts.
export const ref = (name) => ({ $ref: "#/components/schemas/" + name });
export function param(
  location,
  name,
  schema,
  description,
  required = false,
  example,
) {
  return {
    in: location,
    name,
    required: location === "path" || required,
    schema,
    description,
    ...(example !== undefined && { example }),
  };
}
export const json = (schema, example) => ({
  "application/json": { schema, example },
});

export const parameters = {
  Origin: param(
    "header",
    "Origin",
    { type: "string", format: "uri" },
    "必须与站点来源一致。浏览器在同源写请求中自动发送，命令行需显式提供。",
    true,
    "http://127.0.0.1:3137",
  ),
  Account: param(
    "header",
    "X-AidaPass-Account",
    { type: "string" },
    "当前操作预期的主站账号 ID。取自登录或 GET /api/auth/session 返回的 user.id，按 encodeURIComponent 编码。必须与会话一致。不能使用公开主页 ID。",
    true,
  ),
  OptionalAccount: param(
    "header",
    "X-AidaPass-Account",
    { type: "string" },
    "核对主站登录账号时填写 encodeURIComponent(user.id)。读取公开图片无需提供。",
  ),
  Scope: param(
    "header",
    "X-Ability-Scope",
    { type: "string", pattern: "^[a-f0-9]{64}$" },
    "填写最近 GET /api/ability 返回的 scope。主站登录后访问 /api/ability/attempts 及其子路径时必填，无需 X-AidaPass-Account。其他场景建议填写。身份变化后重新读取并让用户选择记录，不能自动重试领取。",
  ),
};

const failures = {
  400: ["参数、JSON 格式或业务校验未通过。", "提交格式无效。"],
  401: ["缺少有效的登录凭证，或账号校验失败。", "登录状态已失效，请重新登录。"],
  403: ["写请求来源不受信任，或登录服务拒绝访问。", "请从本站页面提交。"],
  412: [
    "缺少必需的 X-Ability-Scope 或测评身份与页面预期不一致。",
    "请重新获取测评身份并选择记录。",
  ],
  413: ["JSON 超过 128 KiB 或图片超过 8 MiB。", "提交内容过大。"],
  415: [
    "请求媒体类型不支持。写操作需发送 JSON，上传需发送原始图片字节。",
    "请使用 JSON 请求。",
  ],
  429: [
    "触发 IP 或业务频率限制。默认每 IP 每分钟 180 次，IP 限流时返回 Retry-After。",
    "请求较多，请一分钟后重试。",
  ],
  500: ["服务端未能处理请求。", "服务暂时无法处理，请稍后重试。"],
  503: ["服务繁忙或依赖暂不可用。", "服务繁忙，请稍后重试。"],
};

function failure(code, description, message, head = false) {
  return {
    description,
    ...(Number(code) === 429 && {
      headers: {
        "Retry-After": {
          description: "触发全局 IP 限流时需等待的秒数。",
          schema: { type: "integer", example: 60 },
        },
      },
    }),
    ...(!head && { content: json(ref("Error"), { error: message }) }),
  };
}
export const responses = Object.fromEntries(
  Object.entries(failures).map(([code, [description, message]]) => [
    "Error" + code,
    failure(code, description, message),
  ]),
);

const security = {
  public: [],
  member: [{ MemberSession: [] }],
  session: [{ MemberSession: [] }, {}],
  agentGrant: [{ AgentClientSecret: [] }],
  agent: [{ AgentBearer: [] }],
  optional: [{ MemberSession: [] }, { Visitor: [] }, {}],
  visitor: [{ Visitor: [] }, {}],
  ability: [{ MemberSession: [] }, { AbilitySession: [] }, { Visitor: [] }, {}],
  abilityOwner: [{ MemberSession: [] }, { AbilitySession: [] }],
  abilityAuth: [{ AbilitySession: [] }, { Visitor: [] }, {}],
  abilityMember: [{ AbilitySession: [] }],
};

export function op({
  id,
  tag,
  summary,
  description,
  params = [],
  body,
  input,
  requestBody,
  output,
  example,
  status = 200,
  errors = {},
  responses: extra = {},
  auth = "public",
  write = false,
  head = false,
}) {
  if (!(auth in security)) throw new Error("Unknown auth for " + id);
  const common = [];
  const codes = [500];
  if (id !== "getHealth") codes.push(429, 503);
  if (write) {
    common.push("Origin");
    codes.push(400, 403, 413, 415);
  }
  if (auth === "member" || auth === "optional") {
    common.push(auth === "member" ? "Account" : "OptionalAccount");
    codes.push(401, 403);
  }
  if (auth === "agent" || auth === "agentGrant") codes.push(401, 403);
  if (auth.startsWith("ability")) {
    common.push("Scope");
    codes.push(412);
  }
  const result = {
    operationId: id,
    tags: [tag],
    summary,
    description,
    security: security[auth],
    parameters: [
      ...params,
      ...common.map((name) => ({ $ref: "#/components/parameters/" + name })),
    ],
    responses: {
      ...(output && {
        [status]: {
          description: Number(status) === 201 ? "创建成功" : "请求成功",
          content: json(output, example),
        },
      }),
      ...extra,
    },
  };
  if (requestBody || body)
    result.requestBody = requestBody ?? {
      required: true,
      content: json(body, input),
    };
  for (const code of new Set([...codes, ...Object.keys(errors)].map(String))) {
    if (result.responses[code]) continue;
    const detail = errors[code];
    if (!detail && !head) {
      result.responses[code] = { $ref: "#/components/responses/Error" + code };
    } else {
      const message = detail ?? failures[code][1];
      const description =
        detail && failures[code] && codes.includes(Number(code))
          ? detail + " " + failures[code][0]
          : (detail ?? failures[code][0]);
      result.responses[code] = failure(code, description, message, head);
    }
  }
  return result;
}
