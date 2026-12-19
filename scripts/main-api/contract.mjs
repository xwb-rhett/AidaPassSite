import { writeFileSync } from "node:fs";
import { op, parameters, responses } from "./helpers.mjs";
import * as visitor from "./visitor.mjs";
import * as auth from "./auth.mjs";
import * as content from "./content.mjs";
import * as profile from "./profile.mjs";
import * as reviews from "./reviews.mjs";
import * as operations from "./operations.mjs";
import * as agents from "./agents.mjs";
import * as ai from "./ai.mjs";
import * as ability from "./ability.mjs";

export const file = new URL("../../shared/main.openapi.json", import.meta.url);

const tags = {
  服务状态: "免登录检查主站与数据库。",
  内容目录: "启动目录、课程、装备、配置和旧版资讯。",
  访客与申请: "访客 Cookie 维持清单及申请记录。更换主站账号不会切换该 Cookie。",
  主站登录:
    "AidaPass 自有账号。注册后验证邮箱再登录。受保护的接口使用主站 Cookie 与账号核对头。",
  账号与资料: "个人资料使用主站会话。公开主页只返回允许公开的信息。",
  稿件与评论:
    "登录后投稿。前线公开稿需送审，基地可直接发布，管理员两栏均可直发。",
  稿件审核: "人工审核员和管理员可审核他人的待审稿。审核通过即发布。",
  运营管理:
    "仅限人工审核员和管理员。待审正文和决定见「稿件审核」。管理员还可管理文章上下架、排版样稿展示、账号角色和操作日志。",
  "Agent 授权":
    "管理员签发、查询和撤销凭证，管理冻结，查看审计与告警投递状态。签发和解冻须使用管理员本人的新动态码。每个客户端只有一种角色，默认只读。",
  "AI 运营":
    "仅管理员可用。各运营岗位和内置采编共用本站模型。每个选题在所属岗位单独存稿。前线可在采编授权后转存、配图和送审，人工终审后才公开。调试台不能接入真实 API Key。外部 Agent 单独管理。",
  "前线 Agent":
    "用管理员签发的客户端凭证换取短期访问令牌，查询状态后按授权操作。AI 辅审只提供意见，发布须经人工审核。每个身份每分钟最多 120 次请求。10 分钟内 5 次越权或 5 次超额会自动冻结客户端。",
  内容流: "栏目列表和实时更新。事件流请用支持 SSE 的客户端或 curl -N。",
  图片: "原始图片字节上传及按可见性读取。",
  "AI 能力测评":
    "访客可做 10 题探索版。主站登录后可选 46 题完整版，也兼容已验证的独立测评账号。主站会话优先，两类账号的答卷分开保存。先请求 GET /api/ability 获取当前身份、权限和 scope。",
};
const paths = {
  "/api/health": {
    get: op({
      id: "getHealth",
      tag: "服务状态",
      summary: "检查主站服务",
      description: "执行数据库只读查询。此接口免全局 IP 限流。",
      output: {
        type: "object",
        properties: { status: { type: "string", const: "ok" } },
        required: ["status"],
        additionalProperties: false,
      },
      example: { status: "ok" },
    }),
  },
};
const schemas = {
  Error: {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "string",
        description:
          "可展示给用户的错误说明。按 HTTP 状态码处理，避免匹配文案。",
      },
    },
  },
};
for (const group of [
  visitor,
  auth,
  profile,
  content,
  reviews,
  operations,
  agents,
  ai,
  ability,
]) {
  for (const [from, to] of [
    [group.paths, paths],
    [group.schemas, schemas],
  ]) {
    for (const [name, value] of Object.entries(from)) {
      if (Object.hasOwn(to, name))
        throw new Error("Duplicate OpenAPI key: " + name);
      to[name] = value;
    }
  }
}
export const spec = {
  openapi: "3.1.0",
  info: {
    title: "AidaPass 主站 API",
    version: "4.17.0",
    description:
      "以站点根地址为基准。所有写请求都要携带与站点一致的 Origin。除上传图片外，写请求发送 application/json，空参数发送 {}。请携带服务端返回的 Cookie，授权凭证只发送给受信任的站点。\n\n默认限流为每 IP 每分钟 180 次，另有业务限额。遇到 409 先读取最新状态，412 需重新核对测评身份。业务失败返回 error 字段，HEAD 无响应体。\n\n主站前线 Agent 接口默认关闭。启用后，仅向 POST /api/agents/v1/token 发送客户端凭证。其余前线 Agent 操作使用短期访问令牌，写稿和辅审须传幂等键。独立联调服务 /api/editorial/v1 和模拟交易另有契约与凭证。",
  },
  servers: [{ url: "/", description: "主站同源 API" }],
  tags: Object.entries(tags).map(([name, description]) => ({
    name,
    description,
  })),
  paths,
  components: {
    securitySchemes: {
      MemberSession: {
        type: "apiKey",
        in: "cookie",
        name: "aidapass_member",
        description:
          "主站登录成功后设置的 HttpOnly 会话 Cookie。浏览器自动保存并回传。其他客户端应使用独立 Cookie 容器，并按接口要求提供 X-AidaPass-Account。",
      },
      AgentClientSecret: {
        type: "http",
        scheme: "bearer",
        description:
          "管理员签发的 apagt_ 客户端凭证。仅由受控客户端保管，仅用于本站 POST /api/agents/v1/token。请勿提供给模型或外部资料采集工具。",
      },
      AgentBearer: {
        type: "http",
        scheme: "bearer",
        description:
          "以本站客户端凭证换取的 apacc_ 短期访问令牌，有效期最长 15 分钟。仅用于本站 /api/agents/v1 的业务接口。",
      },
      Visitor: {
        type: "apiKey",
        in: "cookie",
        name: "aidapass_visitor",
        description:
          "由服务端创建的 HttpOnly 访客 Cookie。浏览器自动管理，首次可省略。",
      },
      AbilitySession: {
        type: "apiKey",
        in: "cookie",
        name: "aidapass_session",
        description: "独立测评登录颁发的 HttpOnly Cookie。浏览器自动管理。",
      },
    },
    parameters,
    responses,
    schemas,
  },
};
if (import.meta.main) {
  writeFileSync(file, JSON.stringify(spec, null, 2) + "\n");
  console.log(
    "shared/main.openapi.json · " +
      Object.values(paths).flatMap((item) => Object.keys(item)).length +
      " 个操作",
  );
}
