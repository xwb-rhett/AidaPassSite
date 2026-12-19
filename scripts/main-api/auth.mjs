import { json, op, param, ref } from "./helpers.mjs";

const text = { type: "string" };
const time = { ...text, format: "date-time" };
const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  required,
  properties,
  additionalProperties: false,
});
const email = { ...text, format: "email", maxLength: 254 };
const username = {
  ...text,
  pattern: "^[a-zA-Z][a-zA-Z0-9_-]{2,31}$",
  description:
    "3–32 位，首字符为英文字母，其后可含数字、下划线和短横线。登录时忽略大小写。",
};
const password = { ...text, format: "password", writeOnly: true };
const newPassword = { ...password, minLength: 12, maxLength: 128 };
const code = ref("MemberTotp");
const token = {
  ...text,
  pattern: "^[a-f0-9]{64}$",
  writeOnly: true,
  description: "使用最新邮件链接中 #verify= 或 #reset= 后的值。",
};

export const schemas = {
  MemberTotp: {
    ...text,
    pattern: "^[0-9]{6}$",
    description: "验证器当前显示的 6 位动态码。按字符串传递并保留前导零。",
    writeOnly: true,
  },
  MemberIdentity: object({
    id: { ...text, description: "登录账号 ID，非公开主页 ID。" },
    username,
    email,
    name: text,
    number: { enum: ["000000", null], description: "仅 0 号账号有管理编号。" },
    role: {
      ...text,
      enum: ["member", "super_admin"],
      description: "账号身份。内容及运营角色由 /api/profile/card 单独返回。",
    },
    mfa: { type: "boolean", description: "是否已绑定验证器。" },
  }),
  MemberSessionState: object({
    user: { anyOf: [ref("MemberIdentity"), { type: "null" }] },
  }),
  MemberLoginResult: {
    oneOf: [
      object({ user: ref("MemberIdentity") }),
      object({ mfaRequired: { type: "boolean", const: true } }),
    ],
  },
  MemberDevice: object({
    id: { ...text, description: "会话编号，不能用来登录。" },
    current: { type: "boolean" },
    createdAt: time,
    expiresAt: time,
    device: text,
  }),
  MemberSuccess: object({ ok: { type: "boolean", const: true } }),
};

const user = {
  id: "f9e12c98-22f7-4aa4-9890-7c86f43672d6",
  username: "demo_reader",
  email: "reader@example.com",
  name: "demo_reader",
  role: "member",
  number: null,
  mfa: false,
};
const credentials = { email: user.email, password: "LocalDocs-only!2026" };
const exampleToken = "a".repeat(64);
const nextPassword = "NewLocal-only!2026";
const device = {
  id: "16556bbe-d5b5-492f-a899-04141321a3b0",
  device: "Chrome",
  current: true,
  createdAt: "2026-12-16T08:00:00.000Z",
  expiresAt: "2026-12-30T08:00:00.000Z",
};
const group = { tag: "主站登录" };
const success = {
  ...group,
  write: true,
  output: ref("MemberSuccess"),
  example: { ok: true },
};
const protectedWrite = { ...success, auth: "member" };
const byMail = {
  ...success,
  body: object({ email }),
  input: { email: user.email },
};
const invalidLink = { 400: "邮件链接无效、过期或已用过。" };

export const paths = {
  "/api/auth/session": {
    get: op({
      ...group,
      auth: "session",
      id: "getMemberSession",
      summary: "读取当前主站登录状态",
      description:
        "未登录或会话已失效时 user 为 null。登录后的 user.id 用于后续账号核对。",
      output: ref("MemberSessionState"),
      example: { user: null },
    }),
  },
  "/api/auth/register": {
    post: op({
      ...success,
      id: "registerMember",
      summary: "注册主站账号",
      description:
        "提交用户名、邮箱和密码。admin 等保留用户名不可注册。请求受理后不披露邮箱是否已使用。新用户收到验证邮件后调用 verify，验证完成后再登录。",
      body: object({ username, email, password: newPassword }),
      input: { username: user.username, ...credentials },
      errors: { 409: "用户名不可用。" },
    }),
  },
  "/api/auth/resend": {
    post: op({
      ...byMail,
      id: "resendMemberVerification",
      summary: "重发主站验证邮件",
      description: "向待验证的邮箱重新发送验证链接。请使用最近收到的链接。",
    }),
  },
  "/api/auth/verify": {
    post: op({
      ...success,
      id: "verifyMemberEmail",
      summary: "验证主站邮箱",
      description:
        "提交验证链接片段内的单次令牌（有效期 60 分钟）。完成后用用户名或邮箱登录。",
      body: object({ token }),
      input: { token: exampleToken },
      errors: invalidLink,
    }),
  },
  "/api/auth/login": {
    post: op({
      ...group,
      write: true,
      id: "loginMember",
      summary: "登录主站",
      description:
        "login 接受用户名或邮箱。若响应 mfaRequired=true，需连同原登录信息再次提交当前动态码。只有返回 user 才表示登录成功，浏览器自动保管 HttpOnly 会话 Cookie。管理员会话有效期 12 小时，普通用户 14 天。",
      body: object(
        { login: { ...text, minLength: 1, maxLength: 254 }, password, code },
        ["login", "password"],
      ),
      input: { login: user.username, password: credentials.password },
      responses: {
        200: {
          description: "登录成功，或需要继续提交动态码。",
          headers: {
            "Set-Cookie": {
              description:
                "仅在返回 user 时设置 aidapass_member。浏览器自动保管，前端脚本无需读取。",
              schema: text,
            },
          },
          content: json(ref("MemberLoginResult"), { user }),
        },
      },
      errors: {
        400: "动态码无效或已使用。",
        401: "账号或密码不正确。",
        403: "请先完成邮箱验证或管理员双重验证设置。",
      },
    }),
  },
  "/api/auth/logout": {
    post: op({
      ...success,
      auth: "session",
      id: "logoutMember",
      summary: "退出当前主站会话",
      description:
        "撤销当前浏览器的主站会话，独立测评会话不受影响。请求体使用空对象。",
      params: [{ $ref: "#/components/parameters/OptionalAccount" }],
      body: object({}),
      input: {},
      errors: { 401: "账号已变化。" },
    }),
  },
  "/api/auth/forgot": {
    post: op({
      ...byMail,
      id: "requestMemberPasswordReset",
      summary: "申请主站密码重置",
      description: "用已注册邮箱申请重置链接。请在本机调试时使用虚构邮箱。",
    }),
  },
  "/api/auth/reset": {
    post: op({
      ...success,
      id: "resetMemberPassword",
      summary: "用邮件链接重置主站密码",
      description:
        "提交重置邮件中的单次令牌（有效期 30 分钟）和新密码。密码重置后撤销全部主站会话，已绑定的验证器继续有效。历史资料认领邮件也使用此接口。",
      body: object({ token, newPassword }),
      input: { token: exampleToken, newPassword: nextPassword },
      errors: invalidLink,
    }),
  },
  "/api/auth/password": {
    post: op({
      ...protectedWrite,
      id: "changeMemberPassword",
      summary: "修改主站密码",
      description:
        "核验当前密码，新密码必须与当前密码不同。已绑定验证器的账号还须提供动态码。成功后撤销全部主站会话。",
      body: object({ currentPassword: password, newPassword, code }, [
        "currentPassword",
        "newPassword",
      ]),
      input: {
        currentPassword: nextPassword,
        newPassword: "FreshLocal-only!2026",
      },
    }),
  },
  "/api/auth/sessions": {
    get: op({
      ...group,
      auth: "member",
      id: "listMemberSessions",
      summary: "查看登录设备与会话",
      description: "只返回本账号的会话。current 标识发起本次请求的会话。",
      output: object({ items: { type: "array", items: ref("MemberDevice") } }),
      example: { items: [device] },
    }),
  },
  "/api/auth/sessions/{id}": {
    delete: op({
      ...protectedWrite,
      id: "revokeMemberSession",
      summary: "撤销一个主站会话",
      description: "使用会话列表返回的 id。请求体使用空对象。",
      params: [
        param("path", "id", text, "待撤销的会话编号。", true, device.id),
      ],
      body: object({}),
      input: {},
      errors: { 404: "会话不存在或已失效。" },
    }),
  },
  "/api/auth/mfa/setup": {
    post: op({
      ...protectedWrite,
      id: "setupMemberMfa",
      summary: "申请绑定主站验证器",
      description:
        "核对密码后获得待确认的密钥及导入地址。仅在本人验证器中导入，随后在当前会话 10 分钟内调用 confirm。不要分享响应、截图或写入日志。",
      body: object({ password }),
      input: { password: "FreshLocal-only!2026" },
      output: object({ secret: text, uri: text }),
      example: {
        secret: "EXAMPLE",
        uri: "otpauth://totp/AidaPass:demo_reader?secret=EXAMPLE&issuer=AidaPass",
      },
      errors: { 400: "当前账号已绑定验证器或密码不正确。" },
    }),
  },
  "/api/auth/mfa/confirm": {
    post: op({
      ...protectedWrite,
      id: "confirmMemberMfa",
      summary: "确认绑定主站验证器",
      description:
        "输入验证器生成的动态码确认绑定。成功后撤销其他主站会话。之后登录时须提交新的动态码，已使用的动态码不能重复使用。",
      body: object({ code }),
      input: { code: "012345" },
      errors: { 400: "缺少有效的待确认绑定或动态码错误。" },
    }),
  },
};
