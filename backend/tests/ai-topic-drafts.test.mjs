import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { site, png, publicArticle } from "./main-agent-fixture.mjs";

const ai = "/api/operations/ai",
  articles = ai + "/articles";
const grant = { days: 3, dailyLimit: 4 };
const draft = (i) => ({
  title: "选题 " + i,
  body: "先核对项目方发布的原始资料。",
  summary: "待核实",
  tag: "行业快讯",
  cover: "/api/uploads/" + "a".repeat(32) + ".png",
  sources: ["https://untrusted.example/"],
  action: "submit",
});
const response = (count) =>
  JSON.stringify({
    topics: Array.from({ length: count }, (_, i) => draft(i + 1)),
  });
const edit = ({ title, body, tag, summary, sources, version, cover }) => ({
  requestId: randomUUID(),
  title,
  body,
  tag,
  summary,
  sources,
  version,
  cover,
});
const method = { method: "PUT" };

async function desk(t, generate, authorized = true, dailyAt = null) {
  const model = { name: "测试", dailyLimit: 10, generate: t.mock.fn(generate) };
  const fixture = await site(t, false, undefined, model);
  const { call, get } = fixture;
  const client =
    authorized && (await call("admin", ai + "/grant", grant)).writer;
  const job = await call(
    "admin",
    ai + "/jobs",
    {
      area: "news",
      name: "前线选题",
      instruction: "梳理前线",
      permissions: [],
      skills: [],
      enabled: true,
      dailyAt,
      dailyLimit: 8,
    },
    201,
  );
  const path = ai + "/jobs/" + job.id + "/runs";
  const run = (requestId = randomUUID()) =>
    call("admin", path, { version: 1, prompt: "", requestId });
  const store = (r, status = 200) =>
    call("admin", path + "/" + r.id + "/drafts", {}, status);
  const history = async () => (await get("admin", path)).items;
  return { ...fixture, client, history, run, store, model };
}

function manuscripts({ get, call }, run) {
  const job = ai + "/jobs/" + run.jobId;
  return {
    list: async (trash = false) =>
      (
        await get(
          "admin",
          job + "/drafts?runId=" + run.id + (trash ? "&trash=1" : ""),
        )
      ).items,
    change: ({ position, id, version }, action, status = 200, who = "admin") =>
      call(
        who,
        job + "/runs/" + run.id + "/drafts/" + position,
        { action, id, version },
        status,
        { method: "PATCH" },
      ),
  };
}

test("同批文字稿移入、删除和还原保留原序号，转存仅补齐剩余位置，重放不复活", async (t) => {
  const app = await desk(t, async () => response(5), false);
  const run = await app.run();
  const { list, change } = manuscripts(app, run);
  const original = await list();
  await change(original[1], "trash", 403, "editor");
  await change(original[1], "trash");
  await change(original[3], "trash");
  const bin = await list(true);
  await change(
    bin.find((d) => d.position === 3),
    "purge",
  );
  await app.start(false);
  assert.deepEqual(
    (await list()).map((d) => d.position),
    [0, 2, 4],
  );
  await app.call("admin", ai + "/grant", grant);
  const converted = await app.store(run);
  assert.deepEqual(
    converted.drafts.map((d) => d.title),
    ["选题 1", "选题 3", "选题 5"],
  );
  await change((await list(true))[0], "restore");
  const remaining = await list();
  assert.equal(remaining[1].body, original[1].body);
  assert.equal(remaining[1].version, 3);
  await app.store(run);
  await app.start(false);
  const replay = await app.run(run.id);
  assert.deepEqual(
    replay.drafts.map((d) => d.title),
    ["选题 1", "选题 2", "选题 3", "选题 5"],
  );
  assert.deepEqual(
    replay.drafts.filter((_, i) => i !== 1),
    converted.drafts,
  );
  assert.deepEqual(await list(true), []);
  assert.equal(app.model.generate.mock.callCount(), 1);
});

test("已发布和其后续修改稿不可回收，待审受保护，退回稿还原时保留原文与意见", async (t) => {
  const app = await desk(t, async (_, input) =>
    JSON.parse(input).action === "revise"
      ? JSON.stringify({
          title: "新修订",
          body: "本次修订内容",
          summary: "修订摘要",
          tag: "行业快讯",
        })
      : response(2),
  );
  const run = await app.run();
  const { list, change } = manuscripts(app, run);
  for (const row of await list()) {
    const url = articles + "/" + row.id;
    const content = await app.get("admin", url);
    const saved = await app.call(
      "admin",
      url,
      {
        ...edit(content),
        body: "独立核验材料 " + row.position,
        sources: ["https://example.org/report/" + row.position],
      },
      200,
      method,
    );
    const submitted = await app.call("admin", ai + "/runs", {
      action: "submit",
      requestId: randomUUID(),
      articleId: row.id,
      version: saved.version,
    });
    const pending = { ...row, version: submitted.version };
    await change(pending, "trash", 409);
    await app.decide(pending, row.position ? "reject" : "approve");
  }
  const [published, rejected] = await list();
  assert.equal(published.hasPublishedVersion, true);
  await change(published, "trash", 409);
  await app.call("admin", ai + "/runs", {
    action: "revise",
    requestId: randomUUID(),
    articleId: published.id,
    version: published.version,
    prompt: "核对后修订",
    sources: ["https://example.org/updated"],
  });
  const next = (await list())[0];
  assert.equal(next.status, "draft");
  assert.equal(next.hasPublishedVersion, true);
  await change(next, "trash", 409);
  assert.equal(
    (await app.get(null, publicArticle(published))).title,
    published.title,
  );
  assert.equal(rejected.status, "rejected");
  await change(rejected, "trash");
  const [saved] = await list(true);
  assert.equal(saved.status, "rejected");
  await change(saved, "restore");
  const restored = await app.get("admin", articles + "/" + rejected.id);
  assert.equal(restored.status, "rejected");
  assert.equal(
    app.db
      .prepare("SELECT note FROM article_reviews WHERE article_id=?")
      .pluck()
      .get(rejected.id),
    "请补充出处",
  );
  assert.equal(restored.body, "独立核验材料 1");
  assert.equal(restored.version, rejected.version + 2);
});

test("回收后采编工作台不能继续编辑，撤权隐藏回收站，彻底删除清空快照且可以继续建稿", async (t) => {
  let count = 5;
  const app = await desk(t, async () => response(count));
  const run = await app.run();
  const { list, change } = manuscripts(app, run);
  const [first] = await list();
  const url = articles + "/" + first.id;
  const image = await app.call("admin", url + "/images", png, 201);
  const saved = await app.call(
    "admin",
    url,
    { ...edit(await app.get("admin", url)), cover: image.url },
    200,
    method,
  );
  await change({ ...first, version: saved.version }, "trash");
  const [removed] = await list(true);
  await app.get("admin", url, 404);
  await app.call(
    "admin",
    url,
    { ...edit(saved), version: removed.version },
    404,
    method,
  );
  await app.revoke(app.client);
  assert.deepEqual(await list(true), []);
  await change(removed, "purge", 404);
  await app.call("admin", ai + "/grant", grant);
  await change(removed, "restore");
  const restored = await app.get("admin", url);
  assert.equal(restored.cover, image.url);
  await change((await list())[0], "trash");
  await change(removed, "purge", 409);
  await change((await list(true))[0], "purge");
  await app.get("admin", image.url, 404);
  assert.equal(
    app.db
      .prepare(
        "SELECT count(*) FROM article_history WHERE article_id=? AND (snapshot IS NOT NULL OR note IS NOT NULL)",
      )
      .pluck()
      .get(first.id),
    0,
  );
  assert.equal(
    app.db
      .prepare(
        "SELECT count(*) FROM agent_events WHERE article_id=? AND action='ai:job-draft-purge'",
      )
      .pluck()
      .get(first.id),
    1,
  );
  assert.deepEqual(app.db.pragma("foreign_key_check"), []);
  assert.equal((await app.store(run)).drafts.length, 4);
  count = 1;
  assert.equal((await app.run()).drafts.length, 1);
});

test("一次选题建立五篇独立私密草稿，忽略模型越权字段，修改和审核状态回显原任务", async (t) => {
  const { run, store, get, call, model, history, decide, start } = await desk(
    t,
    async () => response(5),
  );
  const first = await run();
  assert.equal(first.drafts.length, 5);
  assert.deepEqual(
    first.drafts.map((d) => d.title),
    [1, 2, 3, 4, 5].map((i) => "选题 " + i),
  );
  assert.ok(first.drafts.every((d) => d.version === 1 && d.status === "draft"));
  assert.deepEqual(await run(first.id), first);
  assert.deepEqual(await store(first), first);
  assert.equal(model.generate.mock.callCount(), 1);
  assert.match(model.generate.mock.calls[0].arguments[0], /topics/);
  const row = first.drafts[0],
    url = articles + "/" + row.id;
  const initial = await get("admin", url);
  assert.equal(initial.cover, null);
  assert.deepEqual(initial.sources, []);
  await get(null, publicArticle(row), 404);
  const save = {
    ...edit(initial),
    title: "核实后的标题",
    sources: ["https://example.org/report"],
  };
  const saved = await call("admin", url, save, 200, method);
  assert.deepEqual(await call("admin", url, save, 200, method), saved);
  await call("admin", url, { ...save, requestId: randomUUID() }, 409, method);
  const submit = await call("admin", ai + "/runs", {
    action: "submit",
    requestId: randomUUID(),
    articleId: row.id,
    version: saved.version,
  });
  await get(null, publicArticle(row), 404);
  await call("admin", url, edit(saved), 409, method);
  assert.equal((await history())[0].drafts[0].status, "pending");
  await decide({ id: row.id, version: submit.version });
  await start(false);
  const updated = (await store(first)).drafts;
  assert.equal(updated[0].status, "published");
  assert.equal(updated[0].title, save.title);
  assert.equal(updated[1].status, "draft");
  assert.equal(model.generate.mock.callCount(), 1);
});

test("旧版编号报告可在授权后转为多稿，重复点击不会重写或扣费", async (t) => {
  const report =
    "**局限说明**：请核查\n\n1. **AI 时代的桌面**\n核对发布日期。\n\n2. **推理与端侧部署**\n测量功耗。";
  const { db, run, call, get, store, model, start } = await desk(
    t,
    async () => report,
    false,
  );
  const result = await run();
  assert.equal(result.output, report);
  assert.match(result.draftMessage, /选题已保留/);
  await store(result, 409);
  // A v19 run has just its original report.
  db.exec("DROP TABLE ai_job_drafts; PRAGMA user_version = 19");
  await start(false);
  assert.match((await get("admin", articles, 409)).error, /授权/);
  await call("admin", ai + "/grant", grant);
  const [a, b] = await Promise.all([store(result), store(result)]);
  assert.deepEqual(a, b);
  assert.deepEqual(
    a.drafts.map((x) => x.title),
    ["AI 时代的桌面", "推理与端侧部署"],
  );
  assert.equal(
    (await get("admin", articles + "/" + a.drafts[1].id)).body,
    "测量功耗。",
  );
  assert.equal(model.generate.mock.callCount(), 1);
});

test("定时和手动建稿可累计超过五篇，通用频率超限仍整批回滚并保留可补存结果", async (t) => {
  t.mock.timers.enable({
    apis: ["Date", "setInterval"],
    now: Date.UTC(2026, 11, 18, 0, 59, 50),
  });
  let count = 4;
  const { db, get, history, run, store, model, endStreams } = await desk(
    t,
    async () => response(count),
    true,
    "09:00",
  );
  t.mock.timers.tick(15000);
  assert.equal((await history())[0].drafts.length, 4);
  endStreams();
  count = 2;
  const next = await run();
  assert.equal(next.drafts.length, 2);
  assert.equal((await get("admin", articles)).items.length, 6);
  // Keep one write available to exercise the rollback of a two-draft batch.
  db.exec(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<113)
    INSERT INTO agent_receipts (client_id,request_key,fingerprint,action,at,result)
    SELECT client_id,'extra-'||n,'','create',at,'{}'
    FROM (SELECT client_id,at FROM agent_receipts WHERE action='create' LIMIT 1),seq`);
  const blocked = await run();
  assert.equal(blocked.status, "done");
  assert.match(blocked.draftMessage, /频繁/);
  assert.equal((await get("admin", articles)).items.length, 6);
  await store(blocked, 429);
  t.mock.timers.tick(3600_001);
  assert.equal((await store(blocked)).drafts.length, 2);
  assert.equal((await get("admin", articles)).items.length, 8);
  assert.equal(model.generate.mock.callCount(), 3);
});

test("写稿授权在模型返回前被替换时保留原选题，显式补存后配图只对有效采编和管理员授权开放", async (t) => {
  const entered = Promise.withResolvers(),
    done = Promise.withResolvers();
  const { client, get, call, revoke, run, store } = await desk(t, async () => {
    entered.resolve();
    return done.promise;
  });
  const pending = run();
  await entered.promise;
  await revoke(client);
  const next = (await call("admin", ai + "/grant", grant)).writer;
  done.resolve(response(1));
  const result = await pending;
  assert.match(result.draftMessage, /授权已变化/);
  assert.equal((await get("admin", articles)).items.length, 0);
  const created = (await store(result)).drafts[0];
  const path = articles + "/" + created.id;
  const details = await get("admin", path);
  const file = await call("admin", path + "/images", png, 201);
  await call("admin", path, { ...edit(details), cover: file.url }, 200, method);
  assert.deepEqual(await get("admin", file.url), png);
  for (const user of ["author", "editor", null]) await get(user, file.url, 404);
  await revoke(next);
  await get("admin", file.url, 404);
  await call("admin", path + "/images", png, 409);
  await store(result, 409);
});
