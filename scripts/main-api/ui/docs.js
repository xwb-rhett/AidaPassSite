const identity = document.querySelector("#identity");
const agent = document.querySelector("#agent-token");
let access;
function clearAgent() {
  agent.value = "";
  access = undefined;
}
agent.addEventListener("input", () => {
  access = undefined;
});
document.querySelector("#clear-agent").addEventListener("click", () => {
  clearAgent();
  agent.focus();
});
window.addEventListener("pagehide", clearAgent);

const exchangePath = "/api/agents/v1/token";
async function agentToken(path) {
  const key = agent.value.trim();
  if (!key) return;
  if (path !== exchangePath && /^apacc_[a-f0-9]{64}$/.test(key)) return key;
  if (!/^apagt_[a-f0-9]{64}$/.test(key))
    throw new Error("请使用本页管理员签发的测试凭证。换证时只能使用 apagt_。");
  if (path === exchangePath) return key;
  if (!access || Date.parse(access.expiresAt) <= Date.now() + 5000) {
    const response = await fetch(exchangePath, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const data = await response.json();
    if (!response.ok || !/^apacc_[a-f0-9]{64}$/.test(data.accessToken))
      throw new Error("换证失败，请核对本机凭证的有效期和冻结状态。");
    if (agent.value.trim() !== key) throw new Error("凭证已更换，请重新执行。");
    access = data;
  }
  return access.accessToken;
}
const inbox = document.querySelector("#inbox");
const mail = document.querySelector("#mail");
const message = document.querySelector("#message");
const token = document.querySelector("#token");

mail.addEventListener("click", async () => {
  inbox.hidden = !inbox.hidden;
  mail.setAttribute("aria-expanded", String(!inbox.hidden));
  if (inbox.hidden) return;
  token.hidden = true;
  message.textContent = "正在检查本次调试的最近一封邮件…";
  try {
    const response = await fetch("/__docs/mail");
    const { mail } = await response.json();
    if (!mail) {
      message.textContent =
        "暂无邮件。先调用主站或测评的注册、重发验证或忘记密码接口，再重新打开模拟邮箱。";
      return;
    }
    message.textContent =
      (mail.source === "member" ? "主站 · " : "测评 · ") +
      (mail.kind === "verify" ? "邮箱验证" : "密码重置") +
      " · 复制最近一封邮件中的 token 到对应接口。";
    token.hidden = false;
    token.value = mail.token;
    token.select();
  } catch {
    message.textContent = "无法读取邮件，请检查本机服务后重试。";
  }
});

const credentialWrite = (path, method) =>
  (path === "/api/operations/ai/model" ||
    path === "/api/operations/ai/tools" ||
    path === "/api/operations/ai/model/ids") &&
  method.toUpperCase() !== "GET";

// Swagger displays submitted bodies in its request history and cURL snippets.
// Keep the production contract visible without opening a credential editor.
function readOnlyModelSettings() {
  return {
    statePlugins: {
      spec: {
        wrapSelectors: {
          allowTryItOutFor: (original) => (state, path, method) =>
            !credentialWrite(path, method) && original(state, path, method),
        },
      },
    },
  };
}

async function renderDocs() {
  const response = await fetch("/openapi.json");
  if (!response.ok) throw new Error();
  const spec = await response.json();
  spec.components.parameters.Origin.example = location.origin;
  const mockable = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      const key = operation.parameters.find(
        (p) => p.name === "Idempotency-Key",
      );
      if (key) key.example = crypto.randomUUID();
      if (
        path.startsWith("/api/auth/") ||
        !operation.security.some((scheme) => scheme.MemberSession)
      )
        continue;
      // Only the local UI accepts a blank account field for a selected fixture.
      // The downloadable contract and real cookie checks stay unchanged.
      operation.parameters = operation.parameters.map((p) =>
        p.$ref === "#/components/parameters/Account"
          ? {
              ...spec.components.parameters.Account,
              required: false,
              description:
                "主站会话必填，模拟身份代填。" +
                spec.components.parameters.Account.description,
            }
          : p,
      );
      mockable.push({
        method: method.toUpperCase(),
        pattern: new RegExp("^" + path.replace(/{\w+}/g, "[^/]+") + "$"),
      });
    }
  }
  document.querySelector("#count").textContent =
    Object.values(spec.paths).flatMap(Object.keys).length + " 个操作";
  SwaggerUIBundle({
    dom_id: "#api",
    spec,
    plugins: [readOnlyModelSettings],
    deepLinking: true,
    docExpansion: "none",
    defaultModelsExpandDepth: -1,
    displayOperationId: true,
    validatorUrl: null,
    persistAuthorization: false,
    // Keep the local Agent token out of Swagger's authorization store and
    // generated cURL examples.
    showMutatedRequest: false,
    async requestInterceptor(request) {
      const url = new URL(request.url, location.href);
      if (credentialWrite(url.pathname, request.method))
        throw new Error(
          "请在主站「AI 运营中心」管理模型和采编工具。调试台禁止填写真实 API Key。",
        );
      if (url.origin !== location.origin) return request;
      if (url.pathname.startsWith("/api/agents/v1/")) {
        request.redirect = "error";
        const token = await agentToken(url.pathname);
        if (token) request.headers.Authorization = "Bearer " + token;
      } else if (
        identity.value &&
        mockable.some(
          ({ method, pattern }) =>
            request.method === method && pattern.test(url.pathname),
        )
      ) {
        request.redirect = "error";
        request.headers.Authorization = "Bearer " + identity.value;
        request.headers["X-AidaPass-Account"] = identity.value;
      }
      return request;
    },
    syntaxHighlight: false,
    onComplete() {
      identity.disabled = false;
    },
  });
}
renderDocs().catch(() => {
  document.querySelector("#api").textContent =
    "接口文档加载失败，请检查本机服务并刷新。";
});
