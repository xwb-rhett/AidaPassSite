import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { register, tsImport } from "tsx/esm/api";

const {
  operationRequest,
  pageUrl,
  reviewMatches,
  reviewSources,
  issueAgent,
  revokeAgent,
  freezeAgent,
  sampleVisibilityPath,
  setSampleVisibility,
} = await tsImport("../src/shared/api/operations.ts", import.meta.url);
const { grantSettings, initialSettings, permissionText, validSettings } =
  await tsImport("../src/pages/operations/AgentGrant.tsx", import.meta.url);

test("review search matches the title, author and exact identifier fragments without searching private text", () => {
  const proposal = {
    section: "news",
    id: "doc-123",
    profileId: "member-45",
    title: "离线笔记",
    author: "编辑 Lin",
    summary: "秘密",
  };
  for (const q of ["  笔记 ", "lin", "DOC-1", "member-45", ""])
    assert.equal(reviewMatches(proposal, q, ""), true);
  assert.equal(reviewMatches(proposal, "秘密", ""), false);
  assert.equal(reviewMatches(proposal, "lin", "literacy"), false);
  const url = new URL(
    pageUrl("events", 30, { q: "  A&B  ", kind: "review", articleId: "" }),
    "http://localhost",
  );
  assert.equal(url.pathname, "/operations/events");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    offset: "30",
    limit: "30",
    q: "A&B",
    kind: "review",
  });
});

function mockOperator(t) {
  const previous = globalThis.window;
  globalThis.window = Object.assign(new EventTarget(), {
    __AIDAPASS_DEMO__: {
      session: () => ({ user: { id: "ops A" } }),
      headers: () => ({}),
    },
  });
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { headers, method, body, cache } = options;
    assert.equal(headers.Authorization, undefined);
    assert.equal(options.credentials, "same-origin");
    assert.equal(headers["X-AidaPass-Account"], "ops%20A");
    assert.equal(cache, "no-store");
    calls.push([url, method, body && JSON.parse(body)]);
    return Response.json({ error: "版本已变化" }, { status: 409 });
  });
  return calls;
}

test("operations bind each decision to its displayed version and never replay a conflict", async (t) => {
  const calls = mockOperator(t);
  const target = {
    id: "item/7",
    version: 3,
    title: "手记",
    author: "作者",
    body: "不传正文",
  };
  for (const [action, reason, role] of [
    ["approve", "  "],
    ["reject", " 请核对 "],
    ["take_down", "来源不明"],
    ["restore", "已获授权"],
    ["set_role", "审核排班", "reviewer"],
  ]) {
    await assert.rejects(
      operationRequest("ops A", { action, target }, reason, role),
      { status: 409 },
    );
  }
  assert.deepEqual(calls, [
    ["/api/reviews/item%2F7", "POST", { version: 3, decision: "approve" }],
    [
      "/api/reviews/item%2F7",
      "POST",
      { version: 3, decision: "reject", note: "请核对" },
    ],
    [
      "/api/operations/articles/item%2F7",
      "POST",
      { version: 3, action: "take_down", reason: "来源不明" },
    ],
    [
      "/api/operations/articles/item%2F7",
      "POST",
      { version: 3, action: "restore", reason: "已获授权" },
    ],
    [
      "/api/operations/users/item%2F7",
      "PATCH",
      { version: 3, role: "reviewer" },
    ],
  ]);
  await assert.rejects(operationRequest("other", "/operations/users"), {
    status: 401,
  });
  assert.equal(calls.length, 5);
});

test("review conflicts preserve the operator's next step without reusing the decision", async () => {
  const { decisionConflict } = await tsImport(
    "../src/pages/operations/DecisionDialog.tsx",
    import.meta.url,
  );
  const fallback = "内容或权限已变更，本次操作未生效。请重新核对。";
  const reason = "待审内容缺少有效校验或发生变化，请退回重新送审。";
  for (const action of ["approve", "reject"]) {
    assert.equal(decisionConflict(action, 409, reason), fallback + reason);
    assert.match(
      decisionConflict(action, 409, "关联凭证已冻结，请先人工排查。"),
      /人工排查/,
    );
    assert.equal(decisionConflict(action, 404, reason), fallback);
    assert.equal(decisionConflict(action, 409, "  "), fallback);
  }
  assert.equal(decisionConflict("set_role", 409, reason), fallback);
});

test("the owner verification code accompanies administrator grants and removals only", async (t) => {
  const calls = mockOperator(t);
  for (const [from, role] of [
    ["author", "admin"],
    ["admin", "creator"],
    ["author", "reviewer"],
  ]) {
    const target = { id: "member", role: from, version: 4 };
    await assert.rejects(
      operationRequest(
        "ops A",
        { action: "set_role", target },
        "排班",
        role,
        "012345",
      ),
      { status: 409 },
    );
  }
  assert.deepEqual(
    calls.map(([, , payload]) => payload),
    [
      { version: 4, role: "admin", code: "012345" },
      { version: 4, role: "creator", code: "012345" },
      { version: 4, role: "reviewer" },
    ],
  );
});

test("only administrators see the site-wide sample control in article management", async (t) => {
  const ops = register({ namespace: "sample-control-test" });
  t.after(() => ops.unregister());
  const { DeskContext } = await ops.import(
    "../src/pages/operations/desk.tsx",
    import.meta.url,
  );
  const { Manuscripts } = await ops.import(
    "../src/pages/operations/Manuscripts.tsx",
    import.meta.url,
  );
  const { Register } = await ops.import(
    "../src/pages/operations/Register.tsx",
    import.meta.url,
  );
  const render = (role, page, props) =>
    renderToStaticMarkup(
      createElement(
        DeskContext.Provider,
        { value: { operator: { role }, revision: 0 } },
        createElement(page, props),
      ),
    );
  assert.match(
    render("admin", Manuscripts, { review: false }),
    /type="checkbox"[^>]*disabled[^>]*\/>含排版样稿/,
  );
  assert.doesNotMatch(
    render("admin", Manuscripts, { review: true }),
    /含排版样稿/,
  );
  assert.doesNotMatch(
    render("reviewer", Manuscripts, { review: false }),
    /含排版样稿/,
  );
  assert.match(
    render("admin", Register, { users: false }),
    /value="samples">排版样稿/,
  );
  assert.doesNotMatch(
    render("admin", Register, { users: false, target: { id: "one" } }),
    /value="samples"/,
  );
  assert.doesNotMatch(
    render("reviewer", Register, { users: false }),
    /value="samples"/,
  );
});

test("sample changes use the operator and displayed version without replaying conflicts", async (t) => {
  const calls = mockOperator(t);
  const change = { enabled: false, version: 3, token: "ignored" };
  await assert.rejects(operationRequest("ops A", sampleVisibilityPath), {
    status: 409,
  });
  await assert.rejects(setSampleVisibility("ops A", change), { status: 409 });
  await assert.rejects(setSampleVisibility("different", change), {
    status: 401,
  });
  assert.deepEqual(calls, [
    ["/api/operations/sample-visibility", undefined, undefined],
    [
      "/api/operations/sample-visibility",
      "PATCH",
      { enabled: false, version: 3 },
    ],
  ]);
});

test("external Agent grants send only the selected profile and never retry a conflict", async (t) => {
  const calls = mockOperator(t);
  const grant = {
    name: "  前线周刊  ",
    role: "writer",
    days: 30,
    reason: " 试用 ",
    id: "ignored",
    token: "ignored",
  };
  await assert.rejects(issueAgent("ops A", grant), { status: 409 });
  await assert.rejects(
    issueAgent("ops A", { ...grant, profileId: "profile-3" }),
    { status: 409 },
  );
  await assert.rejects(revokeAgent("ops A", "client/4"), {
    status: 409,
  });
  const payload = {
    name: "前线周刊",
    role: "writer",
    days: 30,
  };
  assert.deepEqual(calls, [
    ["/api/operations/agents", "POST", payload],
    ["/api/operations/agents", "POST", { ...payload, profileId: "profile-3" }],
    ["/api/operations/agents/client%2F4/revoke", "POST", {}],
  ]);
  await assert.rejects(issueAgent("different", grant), { status: 401 });
  assert.equal(calls.length, 3);
});

test("Agent codes are sent only on confirmed grants, handovers and unfreezes, never from grant data or the demo", async (t) => {
  const calls = mockOperator(t);
  const client = {
    ...initialSettings("writer"),
    name: "周刊",
    code: "123456",
  };
  const settings = grantSettings(client, "profile-1");
  assert.ok(!("code" in settings));
  assert.ok(!("reason" in settings));
  const target = { scope: "all" };
  const send = (promise) => assert.rejects(promise, { status: 409 });
  await send(issueAgent("ops A", settings, "012345"));
  await send(freezeAgent("ops A", target, false, "核查", "012345"));
  delete globalThis.window.__AIDAPASS_DEMO__;
  await send(issueAgent("ops A", { ...settings, code: "123456" }));
  await send(issueAgent("ops A", grantSettings(client), "012345"));
  await send(issueAgent("ops A", settings, "023456"));
  await send(freezeAgent("ops A", target, true, "核查", "234567"));
  for (const scope of ["all", "profile", "client"]) {
    await send(
      freezeAgent("ops A", { scope, targetId: "one" }, false, "核查", "034567"),
    );
  }
  await send(revokeAgent("ops A", "one"));
  assert.deepEqual(
    calls.map(([, , body]) => body.code),
    [
      undefined,
      undefined,
      undefined,
      "012345",
      "023456",
      undefined,
      "034567",
      "034567",
      "034567",
      undefined,
    ],
  );
  assert.equal(calls[4][2].profileId, "profile-1");
  assert.ok(
    calls.every(([url, method]) => method === "POST" && !url.includes("?")),
  );
});

test("emergency stops never prompt for a code and the primary site masks the unfreeze code", async (t) => {
  mockOperator(t);
  const ops = register({ namespace: "agent-dialog-test" });
  t.after(() => ops.unregister());
  const { DeskContext } = await ops.import(
    "../src/pages/operations/desk.tsx",
    import.meta.url,
  );
  const { AgentDialog } = await ops.import(
    "../src/pages/operations/AgentDialog.tsx",
    import.meta.url,
  );
  const client = { id: "one", profileId: "profile-1", role: "writer" };
  const render = (action) =>
    renderToStaticMarkup(
      createElement(
        DeskContext.Provider,
        { value: { operator: { role: "admin" }, userId: "ops A" } },
        createElement(AgentDialog, { action }),
      ),
    );
  const unfreeze = { kind: "freeze", scope: "all", frozen: false };
  assert.doesNotMatch(render(unfreeze), /管理员动态码/);
  delete globalThis.window.__AIDAPASS_DEMO__;
  for (const action of [
    { kind: "issue" },
    { kind: "issue", client },
    { kind: "revoke", client },
  ])
    assert.doesNotMatch(
      render(action),
      /管理员动态码|textarea|授权原因|撤销原因/,
    );
  assert.match(
    render({ kind: "revoke", client }),
    /<button[^>]*class="op-button op-danger">确认撤销/,
  );
  for (const scope of ["all", "profile", "client"]) {
    const action = {
      ...unfreeze,
      scope,
      client: scope === "all" ? undefined : client,
    };
    const freeze = render({ ...action, frozen: true });
    assert.doesNotMatch(freeze, /管理员动态码/);
    assert.match(freeze, /冻结原因.*textarea[^>]*required/);
    const markup = render(action);
    assert.match(markup, /解冻原因.*textarea[^>]*required.*管理员动态码/);
    assert.match(
      markup,
      /type="password"[^>]*inputMode="numeric"[^>]*autoComplete="one-time-code"[^>]*maxLength="6"/i,
    );
  }
});

test("Agent notifications distinguish pending deliveries and exhausted retries from the local alert count", async () => {
  const { NotificationStatus } = await tsImport(
    "../src/pages/operations/Agents.tsx",
    import.meta.url,
  );
  const render = (alerts, enabled, pending, failed) =>
    renderToStaticMarkup(
      createElement(NotificationStatus, {
        alerts,
        notifications: { enabled, pending, failed },
      }),
    );
  assert.equal(render(false, true, 1, 0), "");
  assert.match(render(true, false, 0, 0), /站外告警未启用/);
  assert.match(
    render(true, true, 2, 1),
    /站外告警已启用.*2 条待发送.*1 条发送失败，已停止重试/,
  );
  assert.match(render(false, true, 0, 1), /1 条发送失败/);
});

test("review links require an absolute HTTPS source without credentials", () => {
  assert.deepEqual(reviewSources(undefined), []);
  assert.deepEqual(
    reviewSources([
      "HTTPS://Example.com/review",
      "https://example.com/review",
      "/internal",
      "https://user@example.com/",
      "http://example.com/",
      "javascript:void(0)",
      "https://",
      "https://another.example.com/post?ref=origin",
    ]),
    [
      "https://example.com/review",
      "https://another.example.com/post?ref=origin",
    ],
  );
});

test("Agent grants start read-only, bind assigned versions and never copy credentials or article text", async (t) => {
  const calls = mockOperator(t);
  const writer = { ...initialSettings("writer"), name: " 周刊 " };
  assert.equal(validSettings(writer), true);
  assert.equal(permissionText(writer.actions), "只读");
  await assert.rejects(issueAgent("ops A", grantSettings(writer, "a")), {
    status: 409,
  });
  assert.deepEqual(calls[0][2], {
    name: "周刊",
    role: "writer",
    actions: [],
    profileId: "a",
    days: 7,
  });
  writer.actions = ["create", "submit", "withdraw-request"];
  writer.owner = " 负责人 ";
  assert.equal(permissionText(writer.actions), "创建草稿、提交审核、申请撤稿");
  for (const dailyLimit of ["0", "3.2", "101", ""]) {
    assert.equal(validSettings({ ...writer, dailyLimit }), false);
  }
  await assert.rejects(issueAgent("ops A", grantSettings(writer)), {
    status: 409,
  });
  assert.deepEqual(calls[1][2], {
    name: "周刊",
    role: "writer",
    actions: writer.actions,
    days: 7,
    owner: "负责人",
    dailyLimit: 3,
  });
  const reviewer = {
    ...initialSettings("reviewer"),
    name: "辅审",
    actions: ["review"],
  };
  assert.equal(validSettings(reviewer), false);
  reviewer.selected = [
    { id: "b", version: 7, title: "改稿" },
    { id: "a", version: 2, title: "原稿", body: "内容" },
  ];
  assert.equal(validSettings(reviewer), true);
  await assert.rejects(issueAgent("ops A", grantSettings(reviewer)), {
    status: 409,
  });
  assert.deepEqual(calls[2][2], {
    name: "辅审",
    role: "reviewer",
    actions: ["review"],
    days: 7,
    articleIds: ["b", "a"],
    articleVersions: [7, 2],
  });
  assert.equal(calls.length, 3);
});

test("Agent freezes use the selected scope, and audit filters encode client IDs", async (t) => {
  const calls = mockOperator(t);
  for (const scope of ["client", "profile", "all"]) {
    await assert.rejects(
      freezeAgent(
        "ops A",
        { scope, targetId: "a/b", token: "ignored" },
        scope !== "profile",
        " 核查 ",
      ),
      { status: 409 },
    );
  }
  assert.deepEqual(calls, [
    [
      "/api/operations/agents/freeze",
      "POST",
      { scope: "client", targetId: "a/b", frozen: true, reason: "核查" },
    ],
    [
      "/api/operations/agents/freeze",
      "POST",
      { scope: "profile", targetId: "a/b", frozen: false, reason: "核查" },
    ],
    [
      "/api/operations/agents/freeze",
      "POST",
      { scope: "all", frozen: true, reason: "核查" },
    ],
  ]);
  const path = pageUrl("agents/events", 30, { clientId: "a&b", alerts: "1" });
  assert.equal(
    path,
    "/operations/agents/events?limit=30&offset=30&clientId=a%26b&alerts=1",
  );
  await assert.rejects(
    freezeAgent("different", { scope: "all" }, true, "核查"),
    { status: 401 },
  );
  assert.equal(calls.length, 3);
});

test("human review labels external opinions as suggestions and escapes untrusted text", async () => {
  const { AgentNotes } = await tsImport(
    "../src/pages/operations/Manuscripts.tsx",
    import.meta.url,
  );
  const data = {
    at: "2026-01-01T12:00:00Z",
    clientId: "client-1",
    note: "<img src=x> [文章](https://example.org/)",
  };
  assert.equal(
    renderToStaticMarkup(createElement(AgentNotes, { notes: [] })),
    "",
  );
  const html = renderToStaticMarkup(
    createElement(AgentNotes, {
      notes: [
        { ...data, type: "review", decision: "approve", version: 2 },
        { ...data, type: "review", decision: "reject", version: 3 },
        { ...data, type: "withdraw-request", decision: null, version: 4 },
        {
          ...data,
          type: "withdraw-request",
          decision: null,
          version: 1,
          historical: true,
        },
      ],
    }),
  );
  assert.match(html, /AI 建议通过.*v2.*AI 建议退回.*v3.*Agent 申请撤稿.*v4/);
  assert.match(html, /历史撤稿申请.*v1/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img|<a |已通过|已退回|已撤稿/);
});
