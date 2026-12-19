import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Parser from "@apidevtools/swagger-parser";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { spec, file } from "../scripts/main-api/contract.mjs";
import { startDocs } from "../scripts/main-api/server.mjs";

const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, op]) => ({
    method: method.toUpperCase(),
    path,
    ...op,
  })),
);
const byId = new Map(operations.map((op) => [op.operationId, op]));
const ajv = new Ajv({ strict: false, validateFormats: true });
addFormats(ajv);
const validators = new Map();
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function resolve(item) {
  return item?.$ref
    ? item.$ref
        .split("/")
        .slice(1)
        .reduce((node, key) => node[key], spec)
    : item;
}

function validate(schema, value, label) {
  assert.ok(schema, label + " 缺少 schema");
  const key = JSON.stringify(schema);
  if (!validators.has(key))
    validators.set(
      key,
      ajv.compile({
        components: { schemas: spec.components.schemas },
        ...schema,
      }),
    );
  const check = validators.get(key);
  assert.ok(
    check(value),
    label + " " + ajv.errorsText(check.errors, { dataVar: "body" }),
  );
}

test("主站 OpenAPI 3.1 文件与生成源、参数、身份及 JSON 示例一致", async () => {
  assert.deepEqual(
    JSON.parse(readFileSync(file, "utf8")),
    JSON.parse(JSON.stringify(spec)),
    "请运行 npm run api:generate 并检查变更",
  );
  await Parser.validate(structuredClone(spec), {
    resolve: { external: false },
  });
  assert.equal(byId.size, operations.length, "operationId 必须唯一");
  const { MemberSession } = spec.components.securitySchemes;
  assert.equal(MemberSession.type, "apiKey");
  assert.equal(MemberSession.in, "cookie");
  assert.equal(MemberSession.name, "aidapass_member");
  for (const op of operations) {
    const label = op.method + " " + op.path;
    assert.ok(op.summary && op.description && op.operationId, label);
    assert.ok(
      spec.tags.some((t) => t.name === op.tags[0]),
      label,
    );
    for (const entry of op.security)
      for (const name in entry)
        assert.ok(spec.components.securitySchemes[name], label + " " + name);
    const params = op.parameters.map(resolve);
    if (op.security.length === 1 && op.security[0].MemberSession)
      assert.ok(
        params.some(
          (p) =>
            p.in === "header" && p.name === "X-AidaPass-Account" && p.required,
        ),
        label + " 必须核对会话中的账号",
      );
    if (
      op.path === "/api/ability" ||
      op.path.startsWith("/api/ability/attempts")
    ) {
      const accounts = [{ MemberSession: [] }, { AbilitySession: [] }];
      assert.deepEqual(
        op.security,
        op.operationId === "claimAbilityAttempt"
          ? accounts
          : [...accounts, { Visitor: [] }, {}],
        label,
      );
      assert.ok(
        params.some((p) => p.name === "X-Ability-Scope"),
        label,
      );
      assert.ok(!params.some((p) => p.name === "X-AidaPass-Account"), label);
    }
    if (op.path.startsWith("/api/agents/v1/")) {
      const exchange = op.path === "/api/agents/v1/token";
      assert.deepEqual(
        op.security,
        exchange ? [{ AgentClientSecret: [] }] : [{ AgentBearer: [] }],
        label,
      );
      assert.ok(!params.some((p) => p.name === "X-AidaPass-Account"), label);
      if (exchange) {
        assert.equal(op.method, "POST");
        assert.ok(!params.some((p) => p.name === "Idempotency-Key"), label);
      } else if (op.method !== "GET") {
        assert.ok(["writer", "reviewer"].includes(op["x-role"]), label);
        const actions =
          spec.components.schemas.AgentCapabilities.properties.actions.items
            .enum;
        assert.ok(actions.includes(op["x-action"]), label);
        assert.equal(
          op["x-role"] === "reviewer",
          op["x-action"] === "review",
          label,
        );
        assert.ok(
          params.some(
            (p) =>
              p.in === "header" && p.name === "Idempotency-Key" && p.required,
          ),
          label,
        );
      }
    }
    assert.deepEqual(
      params
        .filter((p) => p.in === "path" && p.required)
        .map((p) => p.name)
        .sort(),
      [...op.path.matchAll(/{(\w+)}/g)].map((m) => m[1]).sort(),
      label,
    );
    for (const p of params)
      if (p.example !== undefined)
        validate(p.schema, p.example, label + " " + p.name);
    if (!["GET", "HEAD"].includes(op.method)) {
      assert.ok(
        params.some(
          (p) => p.in === "header" && p.name === "Origin" && p.required,
        ),
        label,
      );
      assert.ok(op.requestBody?.required, label);
      assert.ok(op.responses[415] && op.responses[403], label);
    }
    assert.ok(op.responses[500], label);
    for (const [code, value] of Object.entries({
      request: op.requestBody,
      ...op.responses,
    })) {
      const entry = resolve(value);
      if (code !== "request") assert.ok(entry.description, label + " " + code);
      if (op.method === "HEAD" || code === "204" || code === "304")
        assert.ok(!entry?.content, label + " " + code);
      const json = entry?.content?.["application/json"];
      if (json) {
        assert.ok(
          Object.hasOwn(json, "example"),
          label + " " + code + " 缺示例",
        );
        validate(json.schema, json.example, label + " " + code);
      }
    }
  }
});

// Inspect Express 4's actual registered layers, including dynamic route loops.
// Fail closed for new subrouters until their mount path is explicitly mapped.
function registered(stack, prefix = "") {
  const result = [];
  for (const layer of stack) {
    if (layer.handle.stack) {
      assert.ok(
        layer.match("/api/ability") && layer.path === "/api/ability",
        "请登记新子路由的挂载路径 " + layer.regexp,
      );
      result.push(...registered(layer.handle.stack, layer.path));
    }
    if (!layer.route) continue;
    const path =
      prefix + layer.route.path.replace(/:(\w+)/g, "{$1}").replace(/\/$/, "");
    for (const method of Object.keys(layer.route.methods)) {
      const key = method.toUpperCase() + " " + path;
      // One Express handler accepts exactly these two request shapes.
      if (key === "POST /api/requests/{kind}")
        result.push("POST /api/requests/compute", "POST /api/requests/inquiry");
      else result.push(key);
      // Express implicitly serves HEAD for GET. Document it for image probes.
      if (key === "GET /api/uploads/{name}")
        result.push("HEAD /api/uploads/{name}");
    }
  }
  return result;
}

test("主站 OpenAPI 与真实 Express 挂载路由双向匹配，Swagger UI 仅在隔离服务提供", async (t) => {
  const { origin, api, close } = await startDocs(0);
  t.after(close);
  assert.deepEqual(
    registered(api._router.stack).sort(),
    operations.map((o) => o.method + " " + o.path).sort(),
  );
  const html = await (await fetch(origin + "/")).text();
  assert.match(html, /swagger-ui-bundle\.js/);
  assert.match(html, /id="agent-token"/);
  for (const path of [
    "/docs.js",
    "/docs.css",
    "/swagger-ui.css",
    "/swagger-ui-bundle.js",
  ]) {
    const response = await fetch(origin + path);
    assert.ok(response.ok, path);
    await response.body.cancel();
  }
  assert.deepEqual(
    await (await fetch(origin + "/openapi.json")).json(),
    JSON.parse(readFileSync(file, "utf8")),
  );
  assert.equal(
    (
      await fetch(origin + "/__docs/mail", {
        headers: { Origin: "https://example.invalid" },
      })
    ).status,
    403,
  );
  const state = await fetch(origin + "/api/me/state", {
    headers: { Cookie: "aidapass_visitor=" + "a".repeat(64) },
  });
  assert.match(state.headers.get("set-cookie"), /^docs_\d+_aidapass_visitor=/);
  for (const path of ["/api/shop/products", "/api/editorial/v1/submissions"])
    assert.equal((await fetch(origin + path)).status, 404);
});

const input = (id) =>
  byId.get(id).requestBody?.content["application/json"]?.example;

test("主站 OpenAPI 允许联网成稿逐篇补充要求，保留原有手动运行参数", () => {
  const id = "runAiJob";
  const { schema, example } =
    byId.get(id).requestBody.content["application/json"];
  const check = (articlePrompts) =>
    validate(schema, { ...example, prompt: "", articlePrompts }, id);
  validate(schema, example, id);
  check([""]);
  check(["第一篇写部署步骤", "", "第三篇讲成本", "", "字".repeat(2000)]);
  for (const invalid of [[], [null], ["字".repeat(2001)], Array(6).fill("")]) {
    assert.throws(() => check(invalid), assert.AssertionError);
  }
  assert.throws(
    () => validate(schema, { ...example, prompt: undefined }, id),
    assert.AssertionError,
  );
});

const press = {
  query: "开源语音识别",
  sites: ["github.com"],
  days: 3,
  count: 2,
  length: "standard",
  images: "commons",
  imageCount: 1,
};

test("主站 OpenAPI 允许本次调整篇数、篇幅、检索词和配图，逐篇要求须与本次篇数一致", () => {
  const id = "runAiJob";
  const { schema, example } =
    byId.get(id).requestBody.content["application/json"];
  const check = (settings, articlePrompts) =>
    validate(schema, { ...example, press: settings, articlePrompts }, id);
  const query = "开源离线语音识别";
  check({ query });
  check({ count: 1 });
  check({ length: "deep" });
  check({ count: 5, length: "standard" }, Array(5).fill(""));
  check({ count: 3, length: "brief" }, ["讲部署", "", "讲成本"]);
  check({ length: "brief" }, ["", "讲成本"]);
  assert.throws(() => check({ count: 3 }, ["", ""]), assert.AssertionError);
  assert.throws(
    () => check({ count: 3 }, Array(4).fill("")),
    assert.AssertionError,
  );
  check({ images: "none" });
  check({ imageCount: 3 });
  check({ art: {} });
  check({ query, images: "generate", imageCount: 1, art: { style: "custom" } });
  for (const invalid of [
    null,
    {},
    { query: "短" },
    { images: "other" },
    { imageCount: 4 },
    { art: { cover: "图".repeat(401) } },
    { art: { extra: true } },
    { query, count: 0 },
    { query, count: 2.5 },
    { query, count: 6 },
    { query, length: "long" },
    { query, days: 1 },
    { query, sites: [] },
  ]) {
    assert.throws(() => check(invalid), assert.AssertionError);
  }
});

async function exerciseReviews(call, member, profileVars, binary, image) {
  const reviewer = "demo-b";
  const draft = {
    ...input("publishArticle"),
    cover: "/api/uploads/" + image.vars.name,
  };
  const post = await call("publishArticle", { member, body: draft });
  assert.equal(post.state, "pending");
  assert.equal(post.hasPublishedVersion, false);
  assert.deepEqual(
    await call("publishArticle", { member, body: draft, status: 200 }),
    post,
  );
  const vars = { id: post.id };
  const review = { vars, member: reviewer };
  const author = { vars, member };
  const publicPost = () => call("getArticle", { vars });
  await call("getArticle", { vars, status: 404 });
  await call("getUpload", { vars: image.vars, status: 404 });
  for (const id of [
    "listPendingReviews",
    "getPendingReview",
    "reviewArticle",
    "getArticleHistory",
  ])
    await call(id, { vars, status: 401 });
  await call("listPendingReviews", { member, status: 403 });
  assert.deepEqual(
    (await call("listPendingReviews", { member: reviewer })).items.map(
      (row) => row.id,
    ),
    [post.id],
  );
  assert.deepEqual(await call("getPendingReview", review), {
    ...post,
    sources: [],
    agentNotes: [],
    frozen: false,
  });
  assert.deepEqual(
    await call("getUpload", { ...image, member: reviewer }),
    binary,
  );
  const approve = (version) => ({ version, decision: "approve" });
  const published = await call("reviewArticle", {
    ...review,
    body: approve(post.version),
  });
  assert.equal(published.state, "published");
  await call("publishArticle", { member, body: draft, status: 409 });
  await call("changeManagedArticle", {
    ...author,
    body: { action: "withdraw", version: post.version },
    status: 409,
  });
  assert.equal((await publicPost()).title, draft.title);
  assert.deepEqual(await call("getUpload", { vars: image.vars }), binary);

  // An edit under review must not alter the public text or the public images.
  const replacement = await call("uploadImage", { member, binary });
  const newImage = { vars: { name: replacement.url.split("/").pop() } };
  const changed = await call("changeManagedArticle", {
    ...author,
    body: {
      action: "edit",
      version: published.version,
      section: draft.section,
      tag: draft.tag,
      title: "补充散热测试",
      body: "新散热方案",
      consent: true,
      cover: replacement.url,
    },
  });
  assert.equal(changed.state, "pending");
  assert.equal(changed.hasPublishedVersion, true);
  const ownerPage = await call("getMyProfile", { member });
  assert.equal(ownerPage.articles[0].title, draft.title);
  assert.equal(ownerPage.managed[0].title, changed.title);
  assert.equal(
    (await call("exportMyProfile", { member })).articles[0].body,
    draft.body,
  );
  assert.equal(
    (await call("getPublicProfile", { vars: profileVars })).articles[0].title,
    draft.title,
  );
  assert.equal((await publicPost()).cover, draft.cover);
  await call("getUpload", { ...newImage, status: 404 });
  assert.deepEqual(
    await call("getUpload", { ...newImage, member: reviewer }),
    binary,
  );
  await call("reviewArticle", {
    ...review,
    body: approve(post.version),
    status: 409,
  });
  const rejected = await call("reviewArticle", {
    ...review,
    body: { ...input("reviewArticle"), version: changed.version },
  });
  assert.equal(rejected.state, "rejected");
  assert.equal(rejected.reviewNote, input("reviewArticle").note);
  assert.equal((await publicPost()).body, draft.body);
  await call("getUpload", { ...newImage, member: reviewer, status: 404 });
  assert.deepEqual(await call("getManagedArticle", author), rejected);
  const again = await call("changeManagedArticle", {
    ...author,
    body: { action: "republish", version: rejected.version },
  });
  assert.equal(again.state, "pending");
  assert.equal(again.reviewNote, null);
  await call("reviewArticle", {
    ...review,
    body: approve(changed.version),
    status: 409,
  });
  await call("reviewArticle", {
    vars,
    member: "demo-reviewer",
    body: approve(again.version),
    status: 403,
  });
  const accepted = await call("reviewArticle", {
    ...review,
    body: approve(again.version),
  });
  assert.equal(accepted.state, "published");
  assert.equal((await publicPost()).body, changed.body);
  assert.deepEqual(await call("getUpload", newImage), binary);
  await call("getUpload", { vars: image.vars, status: 404 });
  const { events } = await call("getArticleHistory", author);
  assert.deepEqual(
    events.map((e) => e.version),
    [accepted, again, rejected, changed, published, post].map((e) => e.version),
  );
  assert.equal(events[0].role, "reviewer");
  assert.equal(events[2].note, rejected.reviewNote);
  await call("getArticleHistory", { ...review, status: 404 });
  return { accepted, newImage };
}

async function exerciseOperations(call, member, article, image, binary) {
  const admin = "demo-admin";
  const reviewer = "demo-b";
  const vars = { id: article.id };
  const user = { id: article.profileId };
  await call("getOperationsSession", { member: "demo-reviewer", status: 403 });
  const session = await call("getOperationsSession", { member: admin });
  assert.equal(session.role, "admin");
  assert.ok(!Object.hasOwn(session, "owner"));

  const list = await call("listOperationsArticles", {
    member: reviewer,
    query:
      "?limit=1&offset=0&section=news&q=" + encodeURIComponent(article.author),
  });
  assert.equal(list.total, 1);
  assert.equal(list.items[0].id, article.id);
  const detail = await call("getOperationsArticle", { member: reviewer, vars });
  assert.equal(detail.body, article.body);
  assert.equal(detail.status, "published");
  const body = { ...input("moderateArticle"), version: detail.version };
  await call("moderateArticle", { member: reviewer, vars, body, status: 403 });
  const down = await call("moderateArticle", { member: admin, vars, body });
  assert.equal(down.version, detail.version + 1);
  assert.equal(down.status, "taken_down");
  assert.equal(down.reason, body.reason);
  await call("moderateArticle", { member: admin, vars, body, status: 409 });
  await call("getArticle", { vars, status: 404 });
  await call("getUpload", { ...image, status: 404 });
  assert.deepEqual(
    await call("getUpload", { ...image, member: admin }),
    binary,
  );
  await call("getOperationsArticle", { member: reviewer, vars, status: 404 });
  const held = "?status=taken_down";
  await call("listOperationsArticles", {
    member: reviewer,
    query: held,
    status: 403,
  });
  assert.equal(
    (await call("listOperationsArticles", { member: admin, query: held }))
      .total,
    1,
  );
  const restored = await call("moderateArticle", {
    member: admin,
    vars,
    body: {
      action: "restore",
      version: down.version,
      reason: "数据来源已核实。",
    },
  });
  assert.equal(restored.status, "published");
  assert.equal(restored.reason, null);
  assert.deepEqual(await call("getUpload", image), binary);
  const history = await call("getArticleHistory", { member, vars });
  assert.deepEqual(
    history.events.slice(0, 2).map((event) => event.action),
    ["restore_publication", "take_down"],
  );

  await call("listOperationsUsers", { member: reviewer, status: 403 });
  const accounts = await call("listOperationsUsers", {
    member: admin,
    query: "?role=author&q=" + user.id,
  });
  assert.deepEqual(accounts.items, [
    {
      id: user.id,
      nickname: article.author,
      role: "author",
      version: 0,
      editable: true,
    },
  ]);
  const grant = { member: admin, vars: user };
  await call("setOperationsUserRole", {
    ...grant,
    headers: { "X-AidaPass-Account": member },
    status: 401,
  });
  await call("getOperationsSession", { member, status: 403 });
  await call("setOperationsUserRole", {
    ...grant,
    vars: { id: session.profileId },
    status: 403,
  });
  const granted = await call("setOperationsUserRole", grant);
  assert.equal(granted.role, "reviewer");
  assert.equal(
    (await call("getOperationsSession", { member })).role,
    "reviewer",
  );
  await call("setOperationsUserRole", { ...grant, status: 409 });
  const revoked = await call("setOperationsUserRole", {
    ...grant,
    body: {
      role: "author",
      version: granted.version,
    },
  });
  assert.equal(revoked.version, 2);
  await call("getOperationsSession", { member, status: 403 });
  await call("listPendingReviews", { member, status: 403 });
  await call("listOperationsEvents", { member, status: 403 });

  const roles = await call("listOperationsEvents", {
    member: admin,
    query: "?kind=role",
  });
  assert.deepEqual(
    roles.items.map((event) => event.toRole),
    ["author", "reviewer"],
  );
  await call("listOperationsEvents", {
    member: reviewer,
    query: "?kind=role",
    status: 403,
  });
  const reviews = await call("listOperationsEvents", { member: reviewer });
  assert.equal(reviews.total, 3);
  assert.ok(reviews.items.every((event) => event.kind === "review"));
  const decisions = await call("listOperationsEvents", {
    member: admin,
    query: "?kind=moderation&articleId=" + article.id,
  });
  assert.deepEqual(
    decisions.items.map((event) => [
      event.action,
      event.version,
      event.actorId,
    ]),
    [
      ["restore", restored.version, session.profileId],
      ["take_down", down.version, session.profileId],
    ],
  );
  await call("listOperationsEvents", {
    member: admin,
    query: "?limit=101",
    status: 400,
  });
  return restored;
}

async function exerciseAbility(call, origin) {
  const full = { body: { mode: "full" } };
  const index = await call("getAbilityIndex");
  assert.equal(index.account, null);
  assert.equal(index.fullEnabled, true);
  assert.equal(index.canStartFull, false);
  await call("createAbilityAttempt", { ...full, status: 401 });
  const attempt = await call("createAbilityAttempt");
  assert.equal(attempt.questions.length, 10);
  const record = { vars: { id: attempt.id } };
  await call("saveAbilityDraft", record);
  const quick = await call("submitAbilityAttempt", record);
  assert.equal(quick.prediction, null);
  assert.equal(quick.bound, false);
  assert.equal(quick.reportLimited, true);
  assert.equal(quick.report.dimensions.length, 5);
  assert.deepEqual(Object.keys(quick.report).sort(), [
    "dimensions",
    "versions",
  ]);
  assert.deepEqual(await call("getAbilityAttempt", record), quick);
  const previous = await call("createAbilityAttempt");
  const vars = { id: previous.id };
  const body = { ...input("saveAbilityDraft"), prediction: 5 };
  await call("saveAbilityDraft", {
    vars,
    body: { ...body, prediction: 6 },
    status: 400,
  });
  await call("saveAbilityDraft", { vars, body });
  const withPrediction = await call("submitAbilityAttempt", { vars });
  assert.equal(withPrediction.prediction, 5);
  assert.deepEqual(withPrediction.report, quick.report);
  await call("deleteAbilityAttempt", { vars });
  const mail = async () =>
    (await (await fetch(origin + "/__docs/mail")).json()).mail;
  await call("registerAbilityAccount");
  assert.equal((await call("getAbilityIndex")).canStartFull, false);
  await call("createAbilityAttempt", { ...full, status: 403 });
  await call("resendAbilityVerification");
  await call("verifyAbilityEmail", { body: { token: (await mail()).token } });
  const legacy = await call("getAbilityIndex");
  assert.equal(legacy.account.source, "ability");
  assert.equal(legacy.canStartFull, true);
  assert.equal((await call("createAbilityAttempt", full)).questions.length, 46);
  await call("claimAbilityAttempt", {
    ...record,
    headers: { "X-Ability-Scope": index.scope },
    status: 412,
  });
  const claimed = await call("claimAbilityAttempt", record);
  assert.deepEqual(claimed, { ...quick, bound: true });
  await exerciseSiteAbility(call, mail, legacy, record);
  assert.deepEqual(await call("getAbilityAttempt", record), claimed);
  await call("logoutAbilityAccount");
  await call("getAbilityAttempt", { ...record, status: 404 });
  await call("loginAbilityAccount");
  await call("deleteAbilityAttempt", record);
  await call("requestAbilityPasswordReset");
  const { password } = input("resetAbilityPassword");
  await call("resetAbilityPassword", {
    body: { password, token: (await mail()).token },
  });
  await call("loginAbilityAccount", {
    body: { ...input("loginAbilityAccount"), password },
  });
  await call("deleteAbilityAccount", { body: { password } });
}

async function exerciseSiteAbility(call, mail, legacy, record) {
  // The same email in both systems must not merge answer histories.
  await call("registerMember", {
    body: { ...input("registerMember"), email: legacy.account.email },
  });
  await call("verifyMemberEmail", { body: { token: (await mail()).token } });
  await call("loginMember");
  const site = await call("getAbilityIndex");
  assert.deepEqual(site.account, { ...legacy.account, source: "site" });
  assert.equal(site.canStartFull, true);
  assert.deepEqual(site.attempts, []);
  const headers = { "X-Ability-Scope": site.scope };
  await call("getAbilityAttempt", { ...record, headers, status: 404 });
  for (const id of [
    "registerAbilityAccount",
    "loginAbilityAccount",
    "logoutAbilityAccount",
    "deleteAbilityAccount",
  ])
    await call(id, { status: 409 });
  const full = { body: { mode: "full" } };
  await call("createAbilityAttempt", { ...full, status: 412 });
  await call("createAbilityAttempt", {
    ...full,
    headers: { "X-Ability-Scope": legacy.scope },
    status: 412,
  });
  const draft = await call("createAbilityAttempt", { ...full, headers });
  assert.equal(draft.questions.length, 46);
  assert.equal(draft.bound, true);
  const vars = { id: draft.id };
  await call("getAbilityAttempt", { vars, status: 412 });
  const answers = Object.fromEntries(
    draft.questions.map(({ id, type }) => [
      id,
      type === "sjt" ? { best: 0, worst: 1 } : 0,
    ]),
  );
  const last = draft.questions.at(-1).id;
  delete answers[last];
  const incomplete = await call("saveAbilityDraft", {
    vars,
    headers,
    body: { answers, prediction: 5, revision: draft.revision },
  });
  await call("submitAbilityAttempt", {
    vars,
    headers,
    body: { revision: incomplete.revision },
    status: 400,
  });
  answers[last] = -1;
  const unpredicted = await call("saveAbilityDraft", {
    vars,
    headers,
    body: { answers, revision: incomplete.revision },
  });
  await call("submitAbilityAttempt", {
    vars,
    headers,
    body: { revision: unpredicted.revision },
    status: 400,
  });
  const { revision } = await call("saveAbilityDraft", {
    vars,
    headers,
    body: { answers, prediction: 5, revision: unpredicted.revision },
  });
  const { report } = await call("submitAbilityAttempt", {
    vars,
    headers,
    body: { revision },
  });
  assert.equal(report.mode, "full");
  assert.ok(report.archetype);
  assert.equal(report.dimensions.length, 5);
  assert.equal(report.evidence.length, 30);
  assert.equal(report.self.length, 10);
  assert.equal(report.growth.length, 6);
  await call("logoutMember");
  await call("getAbilityAttempt", { vars, headers, status: 412 });
  await call("getAbilityAttempt", { vars, status: 404 });
}

async function exerciseSamples(call) {
  const admin = { member: "demo-admin" };
  const reviewer = { member: "demo-b", status: 403 };
  const vars = { id: "sample-news-docs" };
  const query = "?section=news&samples=1";
  const initial = { enabled: false, version: 0 };
  const enabled = { enabled: true, version: 1 };
  const hidden = async () => {
    const feed = await call("getFeed", { query });
    assert.equal(feed.hasSamples, false);
    assert.deepEqual(feed.items, []);
    assert.deepEqual(feed.tags, []);
    assert.deepEqual(await call("listArticles"), []);
    await call("getArticle", { vars, status: 404 });
  };
  await call("getSampleVisibility", reviewer);
  await call("setSampleVisibility", reviewer);
  await call("listOperationsEvents", { ...reviewer, query: "?kind=samples" });
  assert.deepEqual(await call("getSampleVisibility", admin), initial);
  await hidden();
  assert.deepEqual(await call("setSampleVisibility", admin), enabled);
  await call("setSampleVisibility", { ...admin, body: initial, status: 409 });
  assert.deepEqual(
    await call("setSampleVisibility", { ...admin, body: enabled }),
    enabled,
  );
  const feed = await call("getFeed", { query });
  assert.equal(feed.hasSamples, true);
  assert.deepEqual(
    feed.items.map((row) => row.id),
    [vars.id],
  );
  assert.deepEqual(feed.items, await call("listArticles"));
  assert.equal((await call("getArticle", { vars })).id, vars.id);
  for (const query of ["?section=news", "?section=news&samples=0"]) {
    const filtered = await call("getFeed", { query });
    assert.equal(filtered.hasSamples, true);
    assert.deepEqual(filtered.items, []);
    assert.deepEqual(filtered.tags, []);
  }
  assert.deepEqual(
    await call("setSampleVisibility", {
      ...admin,
      body: { ...enabled, enabled: false },
    }),
    { enabled: false, version: 2 },
  );
  await hidden();
  const events = await call("listOperationsEvents", {
    ...admin,
    query: "?kind=samples",
  });
  assert.deepEqual(
    events.items.map(({ action, version }) => [action, version]),
    [
      ["hide_samples", 2],
      ["show_samples", 1],
    ],
  );
  for (const event of events.items) {
    assert.equal(event.kind, "samples");
    assert.equal(event.targetId, "sample-visibility");
    assert.equal(event.target, "排版样稿");
    assert.equal(event.actorRole, "admin");
    assert.equal(event.reason, null);
    assert.equal(event.fromRole, null);
    assert.equal(event.toRole, null);
  }
}

test("所有运营接口在读取对象前拒绝未登录用户和普通作者", async (t) => {
  // Keep the growing permission matrix independent of the newsroom IP budget.
  const { origin, close } = await startDocs(0);
  t.after(close);
  const call = contractCaller(origin, new Set());
  const vars = { id: randomUUID(), runId: randomUUID(), position: 0 };
  for (const op of operations.filter((op) =>
    op.path.startsWith("/api/operations/"),
  )) {
    const binary = op.requestBody?.content["image/png"] ? png : undefined;
    await call(op.operationId, { vars, binary, status: 401 });
    await call(op.operationId, { vars, binary, member: "demo-a", status: 403 });
  }
});

async function exerciseAiJobs(call, admin, skill, before) {
  await call("listAiJobs", { status: 401 });
  await call("createAiJob", { member: "demo-b", status: 403 });
  const config = input("createAiJob");
  await call("createAiJob", {
    ...admin,
    body: { ...config, permissions: ["publish"] },
    invalidBody: true,
    status: 400,
  });
  const job = await call("createAiJob", admin);
  assert.deepEqual((await call("listAiJobs", admin)).items, [job]);
  const target = { ...admin, vars: { id: job.id } };
  await call("updateAiJob", {
    ...target,
    body: { ...input("updateAiJob"), area: "unknown" },
    invalidBody: true,
    status: 400,
  });
  for (const extra of [
    { articlePrompts: ["仅联网成稿可用"] },
    { press: { images: "none" } },
  ]) {
    await call("runAiJob", {
      ...target,
      body: { ...input("runAiJob"), ...extra },
      status: 400,
    });
  }
  const task = await call("runAiJob", target);
  assert.equal(task.status, "done");
  assert.equal(task.jobId, job.id);
  assert.equal(task.area, "news");
  assert.equal(task.trigger, "manual");
  assert.equal(task.drafts.length, 1);
  assert.deepEqual(await call("runAiJob", target), task);
  assert.deepEqual((await call("listAiJobRuns", target)).items, [task]);
  const paused = await call("pauseAiJob", target);
  assert.equal(paused.enabled, false);
  assert.equal(paused.used, 1);
  await call("pauseAiJob", { ...target, status: 409 });
  await call("runAiJob", {
    ...target,
    body: { requestId: randomUUID(), version: paused.version, prompt: "" },
    status: 409,
  });
  const updated = await call("updateAiJob", {
    ...target,
    body: {
      ...input("updateAiJob"),
      version: paused.version,
      skills: [skill.name],
    },
  });
  const result = await call("runAiJob", {
    ...target,
    body: { requestId: randomUUID(), version: updated.version, prompt: "" },
  });
  assert.deepEqual(result.skills, [
    { name: skill.name, version: skill.version },
  ]);
  const history = await call("listAiJobDrafts", target);
  assert.deepEqual(
    history.items.map((draft) => draft.runId),
    [result.id, task.id],
  );
  assert.deepEqual(
    history.items.map((draft) => draft.id),
    [result.drafts[0].id, task.drafts[0].id],
  );
  const moved = await call("updateAiJob", {
    ...target,
    body: { ...input("updateAiJob"), version: updated.version, area: "gear" },
  });
  assert.equal(moved.area, "gear");
  assert.equal(moved.id, job.id);
  assert.equal(moved.used, 2);
  assert.ok(history.items.every((row) => row.area === "news"));
  assert.deepEqual(await call("listAiJobDrafts", target), history);
  await call("saveAiJobDrafts", {
    ...admin,
    vars: { id: job.id, runId: task.id },
    status: 409,
  });
  const state = await call("getAiOverview", admin);
  assert.equal(state.used, before.used + 2);
  assert.deepEqual(state.runs, before.runs);
  assert.equal(result.model, state.model);
}

const fiveTopics = "找五个选题";

function changeDraft(call, target, row, action, status) {
  const { runId, position, version, id } = row;
  return call("changeAiJobDraft", {
    ...target,
    vars: { ...target.vars, runId, position },
    body: { action, version, id },
    status,
  });
}

async function exercisePrivateDrafts(call, target, runId) {
  const list = (query) => call("listAiJobDrafts", { ...target, query });
  const { items, total } = await list("?runId=" + runId);
  assert.equal(total, 5);
  assert.deepEqual(
    items.map((row) => row.position),
    [0, 1, 2, 3, 4],
  );
  assert.equal(new Set(items.map((row) => row.title)).size, 5);
  for (const row of items) {
    assert.equal(row.runId, runId);
    assert.equal(row.status, "private");
    assert.equal(row.id, null);
  }
  assert.deepEqual(await list("?status=private&limit=2&offset=1"), {
    items: items.slice(1, 3),
    total,
  });
  for (const query of [
    "?limit=101",
    "?offset=-1",
    "?status=bad",
    "?runId=bad",
    "?trash=0",
    "?trash=1&trash=1",
    "?q=" + "x".repeat(81),
  ])
    await call("listAiJobDrafts", { ...target, query, status: 400 });
  await call("listAiJobDrafts", {
    ...target,
    vars: { id: randomUUID() },
    status: 404,
  });

  const position = 1;
  const vars = { ...target.vars, runId, position };
  const change = { ...target, vars };
  const body = input("editAiJobDraft");
  for (const title of ["", "标题\n换行"]) {
    await call("editAiJobDraft", {
      ...change,
      body: { ...body, title },
      invalidBody: true,
      status: 400,
    });
  }
  const edited = await call("editAiJobDraft", change);
  assert.deepEqual(edited, {
    ...items[position],
    ...body,
    version: body.version + 1,
  });
  await call("editAiJobDraft", { ...change, status: 409 });
  items[position] = edited;
  assert.deepEqual(await list(), { items, total });
  assert.deepEqual(await list("?q=" + encodeURIComponent(edited.title)), {
    items: [edited],
    total: 1,
  });
  for (const invalid of [{}, { id: "bad" }])
    await call("changeAiJobDraft", {
      ...change,
      body: { action: "trash", version: edited.version, ...invalid },
      invalidBody: true,
      status: 400,
    });
  await changeDraft(call, target, edited, "purge", 409);
  assert.deepEqual(await changeDraft(call, target, edited, "trash"), {
    ok: true,
  });
  assert.deepEqual(await list(), {
    items: items.filter((row) => row.position !== position),
    total: total - 1,
  });
  const bin = await list("?trash=1&status=private&runId=" + runId);
  assert.equal(bin.total, 1);
  const [removed] = bin.items;
  assert.ok(removed.trashedAt);
  assert.deepEqual(removed, {
    ...edited,
    version: edited.version + 1,
    trashedAt: removed.trashedAt,
  });
  await call("editAiJobDraft", {
    ...change,
    body: { ...body, version: removed.version },
    status: 409,
  });
  await changeDraft(call, target, edited, "restore", 409);
  await changeDraft(call, target, removed, "restore");
  items[position] = { ...edited, version: removed.version + 1 };
  assert.deepEqual(await list(), { items, total });
  assert.deepEqual(await list("?trash=1"), { items: [], total: 0 });
  return items;
}

async function exerciseAiDrafts(t, visited, aiModel) {
  const service = await startDocs(0, { aiModel });
  t.after(service.close);
  const call = contractCaller(service.origin, visited);
  const admin = { member: "demo-admin" };
  const job = await call("createAiJob", admin);
  const target = { ...admin, vars: { id: job.id } };
  const batch = {
    ...target,
    body: { ...input("runAiJob"), prompt: fiveTopics },
  };
  const run = await call("runAiJob", batch);
  assert.equal(run.status, "done");
  assert.ok(run.draftMessage);
  assert.deepEqual(await call("runAiJob", batch), run);
  const previews = await exercisePrivateDrafts(call, target, run.id);
  const save = { ...admin, vars: { ...target.vars, runId: run.id } };
  await call("saveAiJobDrafts", { ...save, status: 409 });
  await call("grantAiWriter", admin);
  const imported = await call("saveAiJobDrafts", save);
  assert.deepEqual(await call("saveAiJobDrafts", save), imported);
  assert.deepEqual((await call("listAiJobRuns", target)).items, [imported]);
  const { items } = await call("listAiArticles", admin);
  assert.equal(items.length, 5);
  assert.deepEqual(new Set(imported.drafts), new Set(items));
  assert.deepEqual(
    imported.drafts.map((row) => row.title),
    previews.map((row) => row.title),
  );
  const converted = await call("listAiJobDrafts", target);
  assert.equal(converted.total, 5);
  assert.deepEqual(
    converted.items.map((row) => row.id),
    imported.drafts.map((row) => row.id),
  );
  await call("editAiJobDraft", {
    ...save,
    vars: { ...save.vars, position: 1 },
    body: { ...input("editAiJobDraft"), version: previews[1].version },
    status: 409,
  });
  const article = { ...admin, vars: { id: imported.drafts[1].id } };
  const draft = await call("getAiArticle", article);
  assert.equal(draft.body, previews[1].body);
  assert.ok(draft.author);
  assert.equal(draft.cover, null);
  assert.equal(draft.status, "draft");
  assert.deepEqual(draft.sources, []);
  await call("getArticle", { vars: article.vars, status: 404 });
  const submit = {
    action: "submit",
    articleId: draft.id,
    version: draft.version,
    requestId: randomUUID(),
  };
  await call("runAiTask", { ...admin, body: submit, status: 400 });

  const image = await call("uploadAiImage", { ...article, binary: png });
  const vars = { name: image.url.split("/").at(-1) };
  await call("getUpload", { vars, status: 404 });
  await call("getUpload", { member: "demo-a", vars, status: 404 });
  assert.equal(
    (await call("getUpload", { ...admin, vars })).length,
    image.bytes,
  );
  const body = {
    ...input("editAiArticle"),
    cover: image.url,
    version: draft.version,
  };
  const edited = await call("editAiArticle", { ...article, body });
  assert.equal(edited.version, draft.version + 1);
  assert.equal(edited.cover, image.url);
  assert.equal(edited.body, body.body);
  assert.deepEqual(edited.sources, body.sources);
  assert.deepEqual(await call("editAiArticle", { ...article, body }), edited);
  await call("editAiArticle", {
    ...article,
    body: { ...body, requestId: randomUUID() },
    status: 409,
  });
  const replay = await call("saveAiJobDrafts", save);
  assert.equal(replay.drafts[1].id, draft.id);
  assert.deepEqual(await call("getAiArticle", article), edited);
  assert.equal((await call("getAiOverview", admin)).used, 1);
  await call("runAiTask", {
    ...admin,
    body: { ...submit, version: edited.version, requestId: randomUUID() },
  });
  const pending = await call("getAiArticle", article);
  assert.equal(pending.status, "pending");
  const queue = await call("listAiJobDrafts", {
    ...target,
    query: "?status=pending",
  });
  assert.equal(queue.total, 1);
  assert.equal(queue.items[0].id, pending.id);
  assert.equal(queue.items[0].version, pending.version);
  await changeDraft(call, target, queue.items[0], "trash", 409);
  await call("editAiArticle", {
    ...article,
    body: { ...body, version: pending.version, requestId: randomUUID() },
    status: 409,
  });
  await call("uploadAiImage", { ...article, binary: png, status: 409 });
  await call("getArticle", { vars: article.vars, status: 404 });

  // Five per batch, independent from the external writer's hourly limit.
  const nextBatch = await call("runAiJob", {
    ...target,
    body: { ...batch.body, requestId: randomUUID() },
  });
  assert.equal(nextBatch.drafts.length, 5);
  const retained = await call("listAiJobDrafts", {
    ...target,
    query: "?status=draft&runId=" + nextBatch.id,
  });
  assert.equal(retained.total, 5);
  const storedAgain = await call("saveAiJobDrafts", {
    ...target,
    vars: { ...target.vars, runId: nextBatch.id },
  });
  assert.deepEqual(storedAgain.drafts, nextBatch.drafts);

  const detached = converted.items[0];
  // The private draft and its converted article may both be at version 1.
  await changeDraft(call, target, previews[0], "trash", 409);
  await changeDraft(call, target, detached, "trash");
  const bin = await call("listAiJobDrafts", { ...target, query: "?trash=1" });
  assert.equal(bin.total, 1);
  assert.equal(bin.items[0].id, detached.id);
  assert.equal(bin.items[0].version, detached.version + 1);
  assert.ok(bin.items[0].trashedAt);
  await changeDraft(call, target, bin.items[0], "purge");
  assert.equal(
    (await call("listAiJobDrafts", { ...target, query: "?trash=1" })).total,
    0,
  );
  await call("getAiArticle", {
    ...admin,
    vars: { id: detached.id },
    status: 404,
  });
  const remaining = await call("saveAiJobDrafts", save);
  assert.deepEqual(
    remaining.drafts.map((row) => row.id),
    imported.drafts.slice(1).map((row) => row.id),
  );

  const community = await call("createAiJob", {
    ...admin,
    body: { ...input("createAiJob"), name: "基地选题助手", area: "community" },
  });
  const other = await call("runAiJob", {
    ...admin,
    vars: { id: community.id },
    body: { ...input("runAiJob"), requestId: randomUUID() },
  });
  assert.ok(!other.drafts?.length);
  const otherJob = { ...admin, vars: { id: community.id } };
  const own = await call("listAiJobDrafts", otherJob);
  assert.equal(own.total, 1);
  assert.equal(own.items[0].status, "private");
  assert.equal(own.items[0].area, "community");
  assert.deepEqual(
    await call("listAiJobDrafts", { ...target, query: "?runId=" + other.id }),
    {
      items: [],
      total: 0,
    },
  );
  await call("editAiJobDraft", {
    ...admin,
    vars: { id: job.id, runId: other.id, position: 0 },
    status: 404,
  });
  await changeDraft(call, target, own.items[0], "trash", 404);
  await changeDraft(call, otherJob, own.items[0], "trash");
  const [empty] = (await call("listAiJobRuns", otherJob)).items;
  assert.deepEqual(empty.drafts, []);
  assert.equal(empty.output, other.output);
  await call("saveAiJobDrafts", {
    ...admin,
    vars: { id: community.id, runId: other.id },
    status: 409,
  });
  // Changing the job to news cannot make old community text convertible.
  const moved = await call("updateAiJob", {
    ...otherJob,
    body: {
      ...input("updateAiJob"),
      name: community.name,
      version: community.version,
      area: "news",
    },
  });
  assert.equal(moved.area, "news");
  const trashed = await call("listAiJobDrafts", {
    ...otherJob,
    query: "?trash=1",
  });
  assert.equal(trashed.items[0].area, "community");
  await changeDraft(call, otherJob, trashed.items[0], "restore");
  const original = (await call("listAiJobDrafts", otherJob)).items[0];
  const editedCopy = await call("editAiJobDraft", {
    ...admin,
    vars: { id: community.id, runId: other.id, position: original.position },
    body: { ...input("editAiJobDraft"), version: original.version },
  });
  assert.equal(editedCopy.area, "community");
  assert.equal(
    (await call("listAiJobRuns", otherJob)).items[0].area,
    "community",
  );
  await call("saveAiJobDrafts", {
    ...admin,
    vars: { id: community.id, runId: other.id },
    status: 409,
  });
}

async function exerciseAi(t, visited) {
  const admin = { member: "demo-admin" };
  const ask = { requestId: randomUUID(), action: "ask", prompt: "核对来源" };
  const offline = await startDocs(0);
  t.after(offline.close);
  const disabled = contractCaller(offline.origin, visited);
  const demo = await disabled("getAiModel", admin);
  assert.equal(demo.source, "demo");
  assert.equal(demo.provider, null);
  for (const id of ["listAiModelIds", "saveAiModel", "disconnectAiModel"])
    await disabled(id, { ...admin, status: 403 });
  await disabled("getAiModel", { member: "demo-b", status: 403 });
  await disabled("createAiJob", { ...admin, status: 503 });
  const { code, ...config } = input("createAiJob");
  assert.deepEqual(
    await disabled("getAiTools", admin),
    byId.get("getAiTools").responses[200].content["application/json"].example,
  );
  await disabled("saveAiTools", { ...admin, status: 403 });
  await disabled("createAiJob", {
    ...admin,
    body: { ...config, enabled: false, press },
    status: 403,
  });
  const offlineJob = await disabled("createAiJob", {
    ...admin,
    body: { ...config, enabled: false },
  });
  assert.equal(offlineJob.enabled, false);
  await disabled("grantAiWriter", admin);
  await disabled("runAiTask", { ...admin, body: ask, status: 503 });

  const aiModel = {
    name: "demo",
    dailyLimit: 20,
    async generate(_system, input) {
      const { prompt, action } = JSON.parse(input);
      if (prompt === ask.prompt) return "需要原始来源。";
      const topic = {
        title: "开源语音项目进展",
        body: "项目方发布了语音识别工具。",
        summary: "语音识别工具开源。",
        tag: "新鲜科技",
      };
      if (action === "job" && prompt === fiveTopics) {
        const topics = ["识别", "合成", "翻译", "降噪", "转录"].map(
          (label) => ({
            ...topic,
            title: "开源语音" + label + "项目进展",
            body: label + "工具的项目进展。",
          }),
        );
        return JSON.stringify({ topics });
      }
      return JSON.stringify(action === "job" ? { topics: [topic] } : topic);
    },
  };
  const service = await startDocs(0, { aiModel });
  t.after(service.close);
  const call = contractCaller(service.origin, visited);
  await call("grantAiWriter", { member: "demo-b", status: 403 });
  assert.equal((await call("getAiOverview", admin)).writer, null);
  await call("listAiArticles", { ...admin, status: 409 });
  assert.ok((await call("grantAiWriter", admin)).writer.active);
  assert.equal((await call("listAgentClients", admin)).items[0].internal, true);
  await call("grantAiWriter", { ...admin, status: 409 });
  const draft = await call("saveAiSkill", admin);
  assert.equal(draft.active, false);
  await call("saveAiSkill", { ...admin, status: 409 });
  await call("runAiTask", { ...admin, status: 409 });
  const skill = await call("activateAiSkill", admin);
  assert.ok(skill.active);
  assert.deepEqual((await call("listAiSkills", admin)).items, [skill]);

  const run = (body, options) =>
    call("runAiTask", { ...admin, body, ...options });
  assert.equal((await run(ask)).output, "需要原始来源。");
  const create = input("runAiTask");
  const invalid = { status: 400, invalidBody: true };
  await run({ ...create, sources: ["http://example.org/"] }, invalid);
  const saved = await run(create);
  assert.deepEqual(saved.skills, [
    { name: skill.name, version: skill.version },
  ]);
  assert.deepEqual(await run(create), saved);
  const vars = { id: saved.articleId };
  const article = await call("getAiArticle", { ...admin, vars });
  assert.deepEqual(article.sources, create.sources);
  assert.equal(article.status, "draft");
  const edit = {
    ...create,
    requestId: randomUUID(),
    action: "revise",
    articleId: article.id,
    version: article.version,
  };
  const revised = await run(edit);
  assert.equal(revised.version, saved.version + 1);
  const submit = {
    requestId: randomUUID(),
    action: "submit",
    articleId: article.id,
    version: revised.version,
  };
  await run({ ...submit, prompt: "直接发布" }, invalid);
  assert.equal((await run(submit)).model, null);
  const { items } = await call("listAiArticles", admin);
  assert.equal(items[0].status, "pending");
  await call("getArticle", { vars, status: 404 });
  const state = await call("getAiOverview", admin);
  assert.equal(state.used, 3);
  assert.equal(state.runs.length, 4);
  await exerciseAiJobs(call, admin, skill, state);
  await exerciseAiDrafts(t, visited, aiModel);
}

async function exerciseAgents(call, binary) {
  const admin = { member: "demo-admin" };
  const human = { member: "demo-b" };
  const grant = {
    ...input("createAgentClient"),
    actions: [
      "upload",
      "create",
      "revise",
      "submit",
      "cancel",
      "withdraw-request",
    ],
  };
  const exchange = async ({ token, client }) => {
    const session = await call("exchangeAgentToken", { agent: token });
    assert.ok(Date.parse(session.expiresAt) <= Date.now() + 15 * 60000);
    assert.ok(session.expiresAt <= client.expiresAt);
    return { agent: session.accessToken };
  };
  await call("createAgentClient", { ...human, status: 403 });
  const writer = await call("createAgentClient", { ...admin, body: grant });
  const observer = await call("createAgentClient", {
    ...admin,
    body: {
      name: "前线观察",
      role: "writer",
      days: 1,
      code: grant.code,
    },
  });
  const clients = await call("listAgentClients", admin);
  assert.equal(clients.enabled, true);
  assert.equal(clients.frozen, false);
  assert.equal(clients.alertCount, 0);
  assert.deepEqual(clients.notifications, {
    enabled: false,
    pending: 0,
    failed: 0,
  });
  assert.equal(clients.items.length, 2);
  assert.ok(clients.items.every((client) => !("internal" in client)));
  assert.ok(clients.items.every((c) => !("token" in c)));

  const write = await exchange(writer);
  const read = await exchange(observer);
  await call("exchangeAgentToken", { status: 401 });
  await call("exchangeAgentToken", { ...write, status: 401 });
  await call("getStatus", { agent: writer.token, status: 401 });
  const initial = await call("getStatus", read);
  assert.deepEqual(initial.actions, []);
  assert.equal(initial.quota.limit, 3);
  assert.equal(initial.latestAt, null);
  await call("createDraft", { ...read, status: 403 });
  await call("getCapabilities", { status: 401 });
  await call("getCapabilities", { ...admin, status: 401 });
  await call("listAgentClients", { ...write, status: 401 });
  assert.equal(
    (await call("getCapabilities", write)).profileId,
    writer.client.profileId,
  );
  const image = await call("uploadAsset", { ...write, binary });
  const file = { vars: { name: image.url.split("/").at(-1) } };
  const saved = await call("getAsset", { ...write, ...file });
  assert.ok(saved.length > 8);
  assert.deepEqual(saved.subarray(0, 8), binary.subarray(0, 8));
  assert.deepEqual(
    await call("getAsset", {
      ...write,
      ...file,
      headers: { Range: "bytes=0-4" },
      status: 206,
    }),
    saved.subarray(0, 5),
  );
  await call("getAsset", { ...read, ...file, status: 404 });
  await call("getUpload", { ...file, status: 404 });

  const headers = { "Idempotency-Key": randomUUID() };
  const create = {
    ...write,
    headers,
    body: { ...input("createDraft"), cover: image.url },
  };
  await call("createDraft", {
    ...create,
    headers: { ...headers, "Content-Encoding": "gzip" },
    status: 415,
  });
  const draft = await call("createDraft", create);
  assert.equal(draft.status, "draft");
  assert.deepEqual(
    await call("createDraft", { ...create, replayed: true }),
    draft,
  );
  await call("createDraft", {
    ...create,
    body: input("createDraft"),
    status: 409,
  });
  const vars = { id: draft.id };
  const own = { ...write, vars };
  await call("getSubmission", { ...read, vars, status: 404 });
  const pending = await call("submitForReview", {
    ...own,
    body: { version: draft.version },
  });
  assert.equal(pending.status, "pending");
  const [assigned] = (await call("listPendingReviews", human)).items;
  assert.ok(assigned.agentOnly);
  assert.equal(assigned.id, draft.id);
  const assignment = {
    ...grant,
    name: "前线辅审",
    role: "reviewer",
    actions: ["review"],
    articleIds: [assigned.id],
    articleVersions: [assigned.version],
  };
  await call("createAgentClient", {
    ...admin,
    body: { ...assignment, articleVersions: [draft.version] },
    status: 409,
  });
  const reviewer = await call("createAgentClient", {
    ...admin,
    body: assignment,
  });
  const review = await exchange(reviewer);
  assert.deepEqual((await call("getCapabilities", review)).actions, ["review"]);
  await call("uploadAsset", { ...review, binary, status: 403 });
  assert.deepEqual((await call("getStatus", read)).counts, initial.counts);
  assert.equal((await call("getStatus", write)).quota.used, 1);
  assert.equal((await call("getStatus", review)).counts.pending, 1);
  const queue = await call("listSubmissions", {
    ...review,
    query: "?status=pending&limit=1&offset=0",
  });
  assert.deepEqual(queue, { items: [pending], total: 1 });
  const story = await call("getSubmission", { ...review, vars });
  assert.deepEqual(story.sources, create.body.sources);
  assert.ok(story.history.every((item) => item.version === assigned.version));
  const current = await call("getPendingReview", { ...human, vars });
  assert.deepEqual(current.sources, story.sources);
  assert.deepEqual(await call("getAsset", { ...review, ...file }), saved);
  const decision = { ...input("reviewSubmission"), version: story.version };
  await call("reviewSubmission", { ...own, body: decision, status: 403 });
  const advised = await call("reviewSubmission", {
    ...review,
    vars,
    body: decision,
  });
  assert.equal(advised.status, "pending");
  assert.equal(advised.version, story.version);
  await call("getArticle", { vars, status: 404 });
  const advisedPost = await call("getPendingReview", { ...human, vars });
  assert.equal(advisedPost.agentNotes[0].note, decision.note);
  assert.equal(advisedPost.agentNotes[0].clientId, reviewer.client.id);
  const published = await call("reviewArticle", {
    ...human,
    vars,
    body: { version: advisedPost.version, decision: "approve" },
  });
  assert.equal(published.state, "published");
  assert.deepEqual(await call("getUpload", file), saved);
  await call("getSubmission", { ...review, vars, status: 404 });
  await call("getAsset", { ...review, ...file, status: 404 });
  const publicPost = await call("getArticle", { vars });
  assert.ok(!("sources" in publicPost));
  assert.ok(!("agentNotes" in publicPost));
  const request = { ...input("requestWithdrawal"), version: published.version };
  const requested = await call("requestWithdrawal", { ...own, body: request });
  assert.equal(requested.status, "published");
  assert.equal(requested.version, published.version);
  const managed = await call("getOperationsArticle", { ...admin, vars });
  const query = "?status=withdraw_requested&section=news";
  await call("listOperationsArticles", { ...human, query, status: 403 });
  const withdrawals = await call("listOperationsArticles", { ...admin, query });
  assert.equal(withdrawals.total, 1);
  assert.equal(withdrawals.items[0].id, managed.id);
  assert.equal(withdrawals.items[0].status, "published");
  assert.equal(withdrawals.items[0].withdrawalRequested, true);
  assert.equal(managed.withdrawalRequested, true);
  assert.ok(
    managed.agentNotes.some(
      (n) => n.type === "withdraw-request" && n.note === request.note,
    ),
  );
  assert.deepEqual(await call("getArticle", { vars }), publicPost);

  const handover = {
    ...admin,
    body: { ...grant, name: "接班客户端", profileId: writer.client.profileId },
  };
  await call("createAgentClient", { ...handover, status: 409 });
  const revoked = await call("revokeAgentClient", {
    ...admin,
    vars: { id: writer.client.id },
  });
  assert.ok(revoked.revokedAt);
  assert.equal(revoked.revokeReason, "");
  await call("getSubmission", { ...own, status: 401 });
  await call("createDraft", { ...create, status: 401 });
  await call("exchangeAgentToken", { agent: writer.token, status: 401 });
  const next = await call("createAgentClient", handover);
  const replacement = { ...(await exchange(next)), vars };
  assert.equal((await call("getStatus", replacement)).quota.used, 1);
  const prior = await call("getSubmission", replacement);
  assert.equal(prior.profileId, draft.profileId);
  assert.ok(prior.history.some((e) => e.action === "approve"));
  const revised = await call("reviseDraft", {
    ...replacement,
    body: { ...input("reviseDraft"), version: published.version },
  });
  assert.equal(revised.hasPublishedVersion, true);
  assert.equal((await call("getArticle", { vars })).title, draft.title);
  const resubmitted = await call("submitForReview", {
    ...replacement,
    body: { version: revised.version },
  });
  await call("getSubmission", { ...review, vars, status: 404 });
  await call("reviewSubmission", {
    ...review,
    vars,
    body: decision,
    status: 404,
  });
  const cancelled = await call("cancelSubmission", {
    ...replacement,
    body: { ...input("cancelSubmission"), version: resubmitted.version },
  });
  assert.equal(cancelled.status, "draft");
  assert.equal(cancelled.version, resubmitted.version + 1);
  assert.equal(cancelled.hasPublishedVersion, true);
  assert.deepEqual(await call("getArticle", { vars }), publicPost);
  assert.deepEqual(await call("getUpload", file), saved);
  const last = await call("submitForReview", {
    ...replacement,
    body: { version: cancelled.version },
  });
  assert.equal((await call("getStatus", replacement)).quota.remaining, 0);
  await call("reviewArticle", {
    ...human,
    vars,
    body: {
      version: last.version,
      decision: "reject",
      note: "请补充实测信息。",
    },
  });
  const returned = await call("getSubmission", replacement);
  assert.equal(returned.status, "rejected");
  assert.equal(returned.note, "请补充实测信息。");
  const corrected = await call("reviseDraft", {
    ...replacement,
    body: { ...input("reviseDraft"), version: returned.version },
  });
  await call("submitForReview", {
    ...replacement,
    body: { version: corrected.version },
    status: 429,
  });
  const freeze = { ...input("freezeAgentAccess"), targetId: next.client.id };
  await call("freezeAgentAccess", { ...admin, body: freeze });
  await call("getStatus", { ...replacement, status: 401 });
  const frozen = await call("listAgentClients", admin);
  const allAlerts = await call("listAgentEvents", {
    ...admin,
    query: "?alerts=1",
  });
  assert.equal(frozen.alertCount, allAlerts.total);
  assert.ok(allAlerts.items.some((item) => item.action === "alert:auth"));
  assert.ok(
    frozen.items.find((item) => item.id === next.client.id).clientFrozen,
  );
  await call("createAgentClient", { ...handover, status: 409 });
  const alerts = await call("listAgentEvents", {
    ...admin,
    query: "?clientId=" + next.client.id + "&alerts=1&limit=2&offset=0",
  });
  assert.equal(alerts.total, 2);
  assert.deepEqual(
    alerts.items.map((item) => item.action),
    ["freeze:client", "alert:burst"],
  );
  assert.ok(
    alerts.items.every(
      (item) => item.outcome === "alert" && item.clientId === next.client.id,
    ),
  );
  const events = await call("listAgentEvents", admin);
  assert.ok(events.items.some((item) => item.articleId === draft.id));
  assert.ok(
    events.items.some(
      (item) => item.outcome === "deny" && item.clientId === next.client.id,
    ),
  );
  assert.doesNotMatch(JSON.stringify(events), /(?:apagt_|apacc_)[a-f0-9]{64}/);
  await call("listAgentEvents", { ...admin, query: "?alerts=2", status: 400 });
  const release = {
    ...admin,
    body: { ...freeze, frozen: false, code: grant.code },
  };
  await call("freezeAgentAccess", release);
  await call("freezeAgentAccess", { ...release, status: 409 });
  await call("exchangeAgentToken", { agent: next.token, status: 401 });
  assert.deepEqual(await call("getArticle", { vars }), publicPost);
  assert.deepEqual(await call("getUpload", file), saved);
  const takenDown = await call("moderateArticle", {
    ...admin,
    vars,
    body: { ...input("moderateArticle"), version: corrected.version },
  });
  assert.equal(takenDown.withdrawalRequested, false);
  assert.equal(takenDown.agentNotes[0].historical, true);
  assert.equal(
    (await call("listOperationsArticles", { ...admin, query })).total,
    0,
  );
  await call("getArticle", { vars, status: 404 });
  await call("getUpload", { ...file, status: 404 });
}

function contractCaller(origin, visited) {
  const cookies = new Map();
  return async function call(
    id,
    {
      vars = {},
      query = "",
      body = input(id),
      member,
      agent,
      replayed = false,
      headers = {},
      status,
      binary,
      invalidBody = false,
    } = {},
  ) {
    const op = byId.get(id);
    assert.ok(op, id);
    const agentApi = op.path.startsWith("/api/agents/v1/");
    const exchange = id === "exchangeAgentToken";
    if (
      !member &&
      !agent &&
      status === 401 &&
      id !== "createAbilityAttempt" &&
      id !== "loginMember" &&
      id !== "logoutMember"
    )
      assert.deepEqual(
        op.security,
        exchange
          ? [{ AgentClientSecret: [] }]
          : agentApi
            ? [{ AgentBearer: [] }]
            : [{ MemberSession: [] }],
        id + " 必须声明对应凭证",
      );
    const path = op.path.replace(/{(\w+)}/g, (_, key) =>
      encodeURIComponent(vars[key]),
    );
    const content = op.requestBody?.content;
    if (content?.["application/json"]) {
      const check = () =>
        validate(content["application/json"].schema, body, id + " 请求");
      if (invalidBody) {
        assert.equal(status, 400);
        assert.throws(check, assert.AssertionError, id + " 请求体应违反契约");
      } else check();
    }
    const response = await fetch(origin + path + query, {
      method: op.method,
      headers: {
        Cookie: [...cookies.values()].join("; "),
        ...(member && {
          Authorization: "Bearer " + member,
          "X-AidaPass-Account": member,
        }),
        ...(agent && { Authorization: "Bearer " + agent }),
        ...(agentApi &&
          !exchange &&
          content && { "Idempotency-Key": randomUUID() }),
        ...(content && {
          Origin: origin,
          "Content-Type": binary ? "image/png" : "application/json",
        }),
        ...headers,
      },
      body: binary ?? JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      cookies.set(pair.split("=")[0], pair);
    }
    const code = response.status;
    const label = id + " " + code;
    const expected = resolve(op.responses[code]);
    assert.ok(expected, label + " 未登记状态码");
    assert.equal(code, status ?? (op.responses[201] ? 201 : 200), label);
    if (agentApi && response.ok)
      validate(
        expected.headers?.["X-Request-Id"]?.schema,
        response.headers.get("X-Request-Id"),
        label,
      );
    if (replayed)
      assert.equal(response.headers.get("Idempotency-Replayed"), "true", label);
    if (response.ok) visited.add(id);
    if (!expected.content) {
      assert.equal((await response.arrayBuffer()).byteLength, 0, label);
      return;
    }
    const type = response.headers.get("content-type")?.split(";")[0];
    const media = expected.content[type];
    assert.ok(media, label + " " + type);
    if (type === "text/event-stream") {
      const reader = response.body.getReader();
      try {
        assert.match(
          new TextDecoder().decode((await reader.read()).value),
          /retry: 4000/,
        );
      } finally {
        await reader.cancel();
      }
      return;
    }
    if (type !== "application/json")
      return Buffer.from(await response.arrayBuffer());
    const json = await response.json();
    validate(media.schema, json, label);
    if (id === "loginMember") {
      const session = response.headers
        .getSetCookie()
        .find((v) => /^docs_\d+_aidapass_member=/.test(v));
      if (json.user) {
        assert.match(session, /; HttpOnly/i);
        assert.match(session, /; SameSite=Lax/i);
      } else {
        assert.equal(session, undefined);
      }
    }
    return json;
  };
}

const base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function currentTotp(secret, step = Math.floor(Date.now() / 30000)) {
  const key = Buffer.alloc(20);
  let bits = 0,
    pending = 0,
    index = 0;
  for (const character of secret) {
    pending = (pending << 5) | base32.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      key[index++] = pending >> bits;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", key).update(counter).digest();
  const value = mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff;
  return String(value % 1000000).padStart(6, "0");
}

async function exercisePressSettings(call, headers, nextCode) {
  const initial = await call("getAiTools", { headers });
  const save = (body, options) =>
    call("saveAiTools", {
      headers,
      body: { ...body, code: nextCode() },
      ...options,
    });
  const example = input("saveAiTools");
  const invalid = { status: 400, invalidBody: true };
  await save({ ...example, imageLimit: 51 }, invalid);
  await save({ ...example, imageKey: "short" }, invalid);
  await save({ ...example, imageProvider: "other" }, invalid);
  const saved = await save(example);
  assert.deepEqual(saved, { ...initial, search: true, version: 1 });
  assert.deepEqual(await call("getAiTools", { headers }), saved);
  await save(example, { status: 409 });
  assert.deepEqual(
    await save({ version: 1, imageLimit: 2, imageKey: "example-only-image" }),
    { ...saved, images: true, imageLimit: 2, version: 2 },
  );
  const plan = { version: 2, imageLimit: 2, imageProvider: "seedream" };
  await save(plan, { status: 400 });
  await save({ ...plan, imageKey: "sk-proj-example-only" }, { status: 400 });
  const active = await save({ ...plan, imageKey: "agent-plan-example-only" });
  assert.deepEqual(active, {
    ...saved,
    ...plan,
    images: true,
    imageModel: "doubao-seedream-5.5",
    version: 3,
  });
  assert.deepEqual(await call("getAiTools", { headers }), active);
  await save(
    { version: 3, imageLimit: 2, imageProvider: "openai" },
    { status: 400 },
  );
  await save(
    { version: 3, imageLimit: 2, imageKey: "unlabelled-key" },
    { status: 400 },
  );
  assert.deepEqual(
    await save({ version: 3, imageLimit: 0, imageKey: null, searchKey: null }),
    { ...initial, version: 4 },
  );

  const { code, ...config } = input("createAiJob");
  const body = { ...config, enabled: false };
  await call("createAiJob", {
    headers,
    body: { ...body, area: "gear", press },
    ...invalid,
  });
  const illustrated =
    byId.get("listAiJobs").responses[200].content["application/json"].example
      .items[0].press;
  for (const art of [
    null,
    { style: "other" },
    { cover: "图".repeat(401) },
    { extra: true },
  ])
    await call("createAiJob", {
      headers,
      body: { ...body, press: { ...illustrated, art } },
      ...invalid,
    });
  await call("createAiJob", {
    headers,
    body: {
      ...body,
      press: { ...illustrated, art: { prompt: "https://example.org/" } },
    },
    status: 400,
  });
  const created = await call("createAiJob", {
    headers,
    body: { ...body, press: illustrated },
  });
  assert.deepEqual(created.press, illustrated);
  const { items } = await call("listAiJobs", { headers });
  assert.deepEqual(
    items.find((job) => job.id === created.id).press,
    illustrated,
  );
  const target = { headers, vars: { id: created.id } };
  const kept = await call("updateAiJob", {
    ...target,
    body: { ...body, version: created.version },
  });
  assert.deepEqual(kept.press, illustrated);
  const reset = await call("updateAiJob", {
    ...target,
    body: {
      ...body,
      version: kept.version,
      press: { ...illustrated, art: {} },
    },
  });
  assert.deepEqual(reset.press.art, {});
  const cleared = await call("updateAiJob", {
    ...target,
    body: { ...body, version: reset.version, press: null },
  });
  assert.equal(cleared.press, undefined);
  const restored = await call("updateAiJob", {
    ...target,
    body: { ...body, version: cleared.version, press },
  });
  assert.deepEqual(restored.press, press);
  const gear = { ...body, version: restored.version, area: "gear" };
  await call("updateAiJob", {
    ...target,
    body: { ...gear, press },
    ...invalid,
  });
  const moved = await call("updateAiJob", { ...target, body: gear });
  assert.equal(moved.area, "gear");
  assert.equal(moved.press, undefined);
  const news = await call("updateAiJob", {
    ...target,
    body: { ...body, version: moved.version },
  });
  assert.equal(news.press, undefined);
}

async function exerciseModelConnection(call, headers, nextCode) {
  const read = () => call("getAiModel", { headers });
  const initial = await read();
  assert.equal(initial.source, "none");
  assert.equal(initial.version, 0);
  const example = input("saveAiModel");
  const ids = await call("listAiModelIds", { headers });
  assert.deepEqual(ids, { ids: [example.name], truncated: false });
  assert.deepEqual(await read(), initial);
  const schema =
    byId.get("saveAiModel").requestBody.content["application/json"].schema;
  assert.deepEqual(
    schema.properties.provider.enum,
    initial.providers.map((p) => p.id),
  );
  for (const provider of initial.providers)
    assert.match(
      provider.suggestedModel,
      new RegExp(schema.properties.name.pattern, "u"),
    );
  assert.deepEqual(
    initial.providers,
    byId.get("getAiModel").responses[200].content["application/json"].example
      .providers,
    "请让模型接入示例和可选服务商保持一致",
  );
  const save = (body, options) =>
    call("saveAiModel", {
      headers,
      body: { ...body, code: nextCode() },
      ...options,
    });
  await save(
    { ...example, url: "https://example.test/chat" },
    { status: 400, invalidBody: true },
  );
  const saved = await save(example);
  assert.deepEqual(saved, {
    ...initial,
    source: "saved",
    version: 1,
    provider: example.provider,
    name: example.name,
  });
  assert.equal((await call("getAiOverview", { headers })).model, saved.name);
  assert.deepEqual(
    await call("listAiModelIds", {
      headers,
      body: { version: saved.version, provider: example.provider },
    }),
    ids,
  );
  await save(example, { status: 409 });
  const rejected = {
    ...example,
    version: saved.version,
    key: "rejected-example",
  };
  const failure = await save(rejected, { status: 502 });
  assert.ok(!JSON.stringify(failure).includes(rejected.key));
  assert.deepEqual(await read(), saved);
  const go = await save({
    ...example,
    version: saved.version,
    provider: "opencode-go",
    name: "opencode-go/kimi-k3",
  });
  assert.deepEqual(go, {
    ...saved,
    version: 2,
    provider: "opencode-go",
    name: "kimi-k3",
  });
  const qwen = initial.providers.find(({ id }) => id === "qwen");
  const changed = await save({
    ...example,
    version: go.version,
    provider: qwen.id,
    name: qwen.suggestedModel,
  });
  assert.equal(changed.provider, qwen.id);
  assert.equal(changed.name, qwen.suggestedModel);
  const removed = await call("disconnectAiModel", {
    headers,
    body: { version: changed.version, code: nextCode() },
  });
  assert.deepEqual(removed, { ...initial, version: 4 });
  assert.equal((await call("getAiOverview", { headers })).model, null);
}

async function exerciseMembers(t, origin, visited, owner) {
  const call = contractCaller(origin, visited);
  const peer = contractCaller(origin, visited);
  async function token(kind) {
    const { mail } = await (await fetch(origin + "/__docs/mail")).json();
    assert.equal(mail.source, "member");
    assert.equal(mail.kind, kind);
    assert.match(mail.token, /^[a-f0-9]{64}$/);
    return mail.token;
  }
  const guest = { user: null };
  assert.deepEqual(await call("getMemberSession"), guest);
  await call("listMemberSessions", { status: 401 });
  await call("registerMember");
  await call("loginMember", { status: 403 });
  const first = await token("verify");
  await call("resendMemberVerification");
  await call("verifyMemberEmail", { body: { token: first }, status: 400 });
  const verify = { body: { token: await token("verify") } };
  await call("verifyMemberEmail", verify);
  await call("verifyMemberEmail", { ...verify, status: 400 });

  const { user } = await call("loginMember");
  const headers = { "X-AidaPass-Account": encodeURIComponent(user.id) };
  assert.equal(user.role, "member");
  assert.equal(user.number, null);
  assert.deepEqual(await call("getMemberSession"), { user });
  await call("getMyProfileCard", { status: 401 });
  const { profile, articleRole } = await call("getMyProfileCard", { headers });
  assert.equal(articleRole, "author");
  assert.notEqual(profile.id, user.id);
  await call("getMyProfileCard", {
    headers: { "X-AidaPass-Account": profile.id },
    status: 401,
  });
  await peer("loginMember");
  const { items } = await call("listMemberSessions", { headers });
  assert.equal(items.length, 2);
  assert.equal(items.filter((session) => session.current).length, 1);
  const vars = { id: items.find((session) => !session.current).id };
  await call("revokeMemberSession", { vars, headers });
  await call("revokeMemberSession", { vars, headers, status: 404 });
  assert.deepEqual(await peer("getMemberSession"), guest);
  await call("logoutMember", { headers });
  assert.deepEqual(await call("getMemberSession"), guest);

  await peer("loginMember");
  await call("requestMemberPasswordReset");
  await call("resetMemberPassword", {
    body: { ...input("resetMemberPassword"), token: await token("reset") },
  });
  assert.deepEqual(await peer("getMemberSession"), guest);
  await call("loginMember", { status: 401 });
  const { currentPassword, newPassword } = input("changeMemberPassword");
  await call("loginMember", {
    body: { login: user.email, password: currentPassword },
  });
  await call("changeMemberPassword", { headers });
  assert.deepEqual(await call("getMemberSession"), guest);
  const body = { login: user.username, password: newPassword };
  await call("loginMember", { body });
  await peer("loginMember", { body });
  const { secret, uri } = await call("setupMemberMfa", { headers });
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal(new URL(uri).searchParams.get("secret"), secret);
  const code = currentTotp(secret);
  await call("confirmMemberMfa", { headers, body: { code } });
  assert.deepEqual(await peer("getMemberSession"), guest);
  assert.equal((await call("getMemberSession")).user.mfa, true);
  assert.deepEqual(await peer("loginMember", { body }), { mfaRequired: true });
  await peer("loginMember", { body: { ...body, code }, status: 400 });
  assert.deepEqual(await peer("getMemberSession"), guest);

  const step = Math.floor(Date.now() / 30000);
  const { user: admin } = await peer("loginMember", {
    body: {
      login: "admin",
      password: owner.password,
      code: currentTotp(owner.secret, step),
    },
  });
  assert.equal(admin.role, "super_admin");
  assert.equal(admin.number, "000000");
  const ownerHeaders = { "X-AidaPass-Account": encodeURIComponent(admin.id) };
  const session = await peer("getOperationsSession", { headers: ownerHeaders });
  assert.equal(session.owner, true);
  assert.equal(session.role, "admin");
  const assignment = {
    vars: { id: profile.id },
    body: {
      role: "admin",
      version: 0,
      code: currentTotp(owner.secret, step + 1),
    },
  };
  await call("setOperationsUserRole", {
    ...assignment,
    member: "demo-admin",
    status: 403,
  });
  const updated = await peer("setOperationsUserRole", {
    ...assignment,
    headers: ownerHeaders,
  });
  assert.equal(updated.role, "admin");
  assert.deepEqual(await call("getMemberSession"), guest);

  // Test real member cookies even though this server also supports fixture identities.
  // Advance event timestamps and the verification window on the same clock.
  t.mock.timers.enable({ apis: ["Date"], now: (step + 2) * 30000 });
  const loginCode = currentTotp(secret);
  await call("loginMember", { body: { ...body, code: loginCode } });
  const { code: placeholder, ...grant } = input("createAgentClient");
  assert.equal(placeholder, "012345");
  const rejected = { headers, status: 400, invalidBody: true };
  await call("createAgentClient", { ...rejected, body: grant });
  await call("createAgentClient", {
    ...rejected,
    body: { ...grant, code: 123456 },
  });
  await call("createAgentClient", {
    headers,
    body: { ...grant, code: loginCode },
    status: 400,
  });
  assert.deepEqual((await call("listAgentClients", { headers })).items, []);

  const nextCode = () => {
    t.mock.timers.tick(30000);
    return currentTotp(secret);
  };
  await exerciseModelConnection(call, headers, nextCode);
  await exercisePressSettings(call, headers, nextCode);

  t.mock.timers.tick(30000);
  const issuance = { headers, body: { ...grant, code: currentTotp(secret) } };
  const issued = await call("createAgentClient", issuance);
  await call("createAgentClient", { ...issuance, status: 400 });
  const frozen = { scope: "all", frozen: true, reason: "紧急停止所有接入" };
  await call("freezeAgentAccess", {
    ...rejected,
    body: { ...frozen, code: placeholder },
  });
  await call("freezeAgentAccess", { headers, body: frozen });
  const release = { ...frozen, frozen: false, reason: "已核对授权记录" };
  await call("freezeAgentAccess", { ...rejected, body: release });
  await call("freezeAgentAccess", {
    headers,
    body: { ...release, code: issuance.body.code },
    status: 400,
  });
  assert.equal((await call("listAgentClients", { headers })).frozen, true);
  const ownerCode = currentTotp(owner.secret);
  await peer("freezeAgentAccess", {
    headers: ownerHeaders,
    body: { ...release, code: ownerCode },
  });
  await call("exchangeAgentToken", { agent: issued.token, status: 401 });
  t.mock.timers.tick(30000);
  const conflictedCode = currentTotp(owner.secret);
  await peer("freezeAgentAccess", {
    headers: ownerHeaders,
    body: { ...release, code: conflictedCode },
    status: 409,
  });
  await peer("createAgentClient", {
    headers: ownerHeaders,
    body: { ...grant, code: conflictedCode },
    status: 400,
  });
  const handover = {
    ...grant,
    profileId: issued.client.profileId,
    actions: ["create", "submit", "revise"],
  };
  await peer("createAgentClient", {
    headers: ownerHeaders,
    body: { ...handover, code: ownerCode },
    status: 400,
  });
  t.mock.timers.tick(30000);
  const next = await peer("createAgentClient", {
    headers: ownerHeaders,
    body: { ...handover, code: currentTotp(owner.secret) },
  });
  assert.equal(next.client.profileId, issued.client.profileId);
  assert.deepEqual(next.client.actions, handover.actions);

  // The limiter must not prevent an emergency revocation.
  const stepNow = Math.floor(Date.now() / 30000);
  const activeCodes = [-1, 0, 1].map((offset) =>
    currentTotp(owner.secret, stepNow + offset),
  );
  const invalid = ["000000", "111111", "222222", "333333"].find(
    (code) => !activeCodes.includes(code),
  );
  const bad = { headers: ownerHeaders, body: { ...grant, code: invalid } };
  for (let i = 0; i < 8; i++)
    await peer("createAgentClient", { ...bad, status: 400 });
  await peer("createAgentClient", { ...bad, status: 429 });
  const audit = await peer("listAgentEvents", { headers: ownerHeaders });
  assert.ok(audit.items.some((event) => event.outcome === "deny"));
  assert.ok(
    audit.items.some(
      (event) =>
        event.action === "alert:verification" && event.outcome === "alert",
    ),
  );
  assert.ok(audit.items.every((event) => !event.reason.includes(invalid)));
  await peer("revokeAgentClient", {
    headers: ownerHeaders,
    vars: { id: next.client.id },
  });
  await peer("exchangeAgentToken", { agent: next.token, status: 401 });
}

test("逐个运行主站示例，校验成功状态、媒体类型、返回字段、身份与失败分支", async (t) => {
  const enabled = process.env.ABILITY_QUICK_ENABLED;
  process.env.ABILITY_QUICK_ENABLED = "true";
  t.after(() => {
    if (enabled === undefined) delete process.env.ABILITY_QUICK_ENABLED;
    else process.env.ABILITY_QUICK_ENABLED = enabled;
  });
  const { origin, close } = await startDocs(0);
  t.after(close);
  const visited = new Set();
  const call = contractCaller(origin, visited);
  await call("getHealth");
  const catalog = await call("getCatalog");
  for (const kind of ["news", "gear", "courses", "tiers"]) {
    const rows = await call("listCatalogItems", { vars: { kind } });
    assert.ok(rows.length > 0 && catalog[kind].length > 0);
    await call("getCatalogItem", {
      vars: { kind, id: kind === "tiers" ? rows[0].code : rows[0].id },
    });
  }
  await call("getVisitorState");
  await call("replaceVisitorState");
  await call("replaceVisitorState", { status: 409 });
  for (const id of ["createComputeRequest", "createInquiryRequest"]) {
    const record = await call(id);
    await call(id, { status: 200 });
    await call("getVisitorRequest", { vars: { id: record.id } });
  }
  await call("listVisitorRequests");
  const member = "demo-a";
  await call("getMyProfile", { status: 401 });
  await call("getMyProfileCard", {
    member,
    headers: { "X-AidaPass-Account": "demo-b" },
    status: 401,
  });
  for (const [token, expectedRole] of Object.entries({
    "demo-a": "author",
    "demo-b": "reviewer",
    "demo-admin": "admin",
    "demo-creator": "creator",
    "demo-writer": "agent-writer",
    "demo-reviewer": "agent-reviewer",
  })) {
    assert.deepEqual(await call("getMyProfileCard", { member: token }), {
      profile: null,
      articleRole: expectedRole,
    });
  }
  const { profile } = await call("updateMyProfile", { member });
  const profileVars = { id: profile.id };
  await call("getPublicAvatar", { vars: profileVars, status: 204 });
  const jpeg = Buffer.from(
    "ffd8ffc0000b080001000101011100ffda0008010100003f002bffd9",
    "hex",
  );
  await call("updateMyProfile", {
    member,
    body: { avatar: "data:image/jpeg;base64," + jpeg.toString("base64") },
  });
  assert.deepEqual(await call("getPublicAvatar", { vars: profileVars }), jpeg);
  await call("publishArticle", { status: 401 });
  const binary = png;
  await call("uploadImage", { binary, status: 401 });
  await call("uploadImage", { binary, member: "demo-reviewer", status: 403 });
  const { url } = await call("uploadImage", { member, binary });
  const image = { vars: { name: url.split("/").pop() }, member };
  assert.deepEqual(await call("getUpload", image), binary);
  await call("headUpload", image);
  const range = { ...image, headers: { Range: "bytes=0-4" }, status: 206 };
  assert.deepEqual(await call("getUpload", range), binary.subarray(0, 5));
  await call("headUpload", range);
  const outside = {
    ...image,
    headers: { Range: "bytes=" + binary.length + "-" },
    status: 404,
  };
  await call("getUpload", outside);
  await call("headUpload", outside);
  const { accepted, newImage } = await exerciseReviews(
    call,
    member,
    profileVars,
    binary,
    image,
  );
  const vars = { id: accepted.id };
  await call("getMyProfile", { member });
  await call("exportMyProfile", { member });
  assert.equal(
    (await call("getPublicProfile", { vars: profileVars })).profile.bio,
    "",
  );
  await call("getArticle", { vars });
  await call("listArticles", { query: "?section=news" });
  await call("createComment", { vars, member: "demo-writer", status: 403 });
  const comment = await call("createComment", { vars, member });
  await call("listComments", { vars });
  await call("getFeed", { query: "?section=news&hot=1" });
  await call("watchFeed", { query: "?section=news" });
  await call("deleteComment", {
    member,
    vars: { ...vars, commentId: comment.id },
  });
  await call("getManagedArticle", { vars, member });
  const restored = await exerciseOperations(
    call,
    member,
    accepted,
    newImage,
    binary,
  );
  const hidden = await call("changeManagedArticle", {
    vars,
    member,
    body: { ...input("changeManagedArticle"), version: restored.version },
  });
  await call("getOperationsArticle", {
    member: "demo-admin",
    vars,
    status: 404,
  });
  await call("getUpload", { ...newImage, status: 404 });
  await call("getManagedArticle", { vars, member: "demo-b", status: 404 });
  const trash = await call("changeManagedArticle", {
    vars,
    member,
    body: { action: "trash", version: hidden.version },
  });
  await call("deleteManagedArticle", {
    vars,
    member,
    body: { version: trash.version },
  });
  const article = (fields = {}) => ({
    ...input("publishArticle"),
    ...fields,
    idempotencyKey: randomUUID(),
  });
  const base = article({ section: "literacy", tag: "作品展示" });
  await call("publishArticle", {
    member: "demo-writer",
    body: base,
    status: 403,
  });
  assert.equal(
    (await call("publishArticle", { member: "demo-creator", body: base }))
      .state,
    "published",
  );
  assert.equal(
    (await call("publishArticle", { member: "demo-admin", body: article() }))
      .state,
    "published",
  );
  const own = await call("publishArticle", {
    member: "demo-b",
    body: article(),
  });
  assert.equal(own.state, "pending");
  await call("reviewArticle", {
    member: "demo-b",
    vars: { id: own.id },
    body: { version: own.version, decision: "approve" },
    status: 403,
  });
  await call("publishArticle", {
    member: "demo-writer",
    body: article(),
    status: 403,
  });
  await call("getMyProfile", { member: "demo-writer", status: 403 });
  await call("listPendingReviews", { member: "demo-reviewer", status: 403 });
  assert.deepEqual(
    (await call("listPendingReviews", { member: "demo-b" })).items.map(
      (row) => row.id,
    ),
    [],
  );
  // Each workflow uses an independent cookie jar and the normal API rate limit.
  const ability = await startDocs(0);
  t.after(ability.close);
  await exerciseAbility(
    contractCaller(ability.origin, visited),
    ability.origin,
  );
  const samples = await startDocs(0);
  t.after(samples.close);
  await exerciseSamples(contractCaller(samples.origin, visited));
  const agents = await startDocs(0);
  t.after(agents.close);
  await exerciseAgents(contractCaller(agents.origin, visited), binary);
  await exerciseAi(t, visited);
  const owner = {
    email: "owner@example.com",
    password: randomUUID(),
    secret: Array.from(randomBytes(32), (n) => base32[n & 31]).join(""),
  };
  const members = await startDocs(0, {
    owner,
    async modelFetch(_url, init) {
      const token = new Headers(init.headers).get("authorization");
      if (token !== "Bearer " + input("saveAiModel").key)
        return new Response(token, { status: 401 });
      if (init.method === "GET")
        return Response.json({ data: [{ id: input("saveAiModel").name }] });
      return Response.json({ choices: [{ message: { content: "OK" } }] });
    },
  });
  t.after(members.close);
  await exerciseMembers(t, members.origin, visited, owner);
  assert.deepEqual(
    [...visited].sort(),
    [...byId.keys()].sort(),
    "每个文档操作至少需要一次成功调用",
  );
});
