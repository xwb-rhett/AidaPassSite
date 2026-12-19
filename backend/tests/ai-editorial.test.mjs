import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  site,
  publicArticle,
  humanReview,
  submission,
} from "./main-agent-fixture.mjs";

const ai = "/api/operations/ai",
  articles = ai + "/articles";
const grant = { days: 2, dailyLimit: 3 };
const draft = {
  title: "项目更新",
  summary: "发货计划",
  tag: "新鲜科技",
  body: "项目方预计十一月发货。",
};
const create = () => ({
  action: "create",
  prompt: "核查后编写",
  sources: ["https://example.org/source"],
  requestId: randomUUID(),
});
const target = ({ articleId, version }) => ({ articleId, version });
const send = (row) => ({
  action: "submit",
  requestId: randomUUID(),
  ...target(row),
});

async function setup(t, generate, external = false) {
  const inputs = [];
  const s = await site(t, external, undefined, {
    name: "test",
    dailyLimit: 12,
    async generate(_, input) {
      const data = JSON.parse(input);
      inputs.push(data);
      return generate ? generate(data) : JSON.stringify(draft);
    },
  });
  const post = (body, status = 200) =>
    s.call("admin", ai + "/runs", body, status);
  const { writer } = await s.call("admin", ai + "/grant", grant);
  return { ...s, post, inputs, writer };
}

test("AI-3 人工审核前保密，已发布原版在改稿、退回和重新提交时保留", async (t) => {
  const { post, get, decide, inputs, db } = await setup(t, ({ action }) =>
    JSON.stringify({
      ...draft,
      title: action === "create" ? draft.title : "修订后的标题",
    }),
  );
  const request = create(),
    first = await post(request);
  const id = first.articleId,
    live = publicArticle({ id }),
    own = articles + "/" + id;
  await get(null, live, 404);
  const pending = await post(send(first));
  assert.equal(pending.model, null);
  await get(null, live, 404);
  assert.deepEqual(
    (await get("editor", humanReview({ id }))).sources,
    request.sources,
  );
  const change = (row) => ({ ...create(), action: "revise", ...target(row) });
  await post(change(pending), 409);
  const approved = await decide({ id, version: pending.version });
  assert.equal((await get(null, live)).title, draft.title);
  const revision = await post(
    change({ articleId: id, version: approved.version }),
  );
  assert.deepEqual(inputs[1].original, draft);
  assert.ok(inputs[1].recent.includes(draft.title));
  assert.equal((await get("admin", own)).title, "修订后的标题");
  assert.equal((await get(null, live)).title, draft.title);
  const review = await post(send(revision));
  const rejected = await decide({ id, version: review.version }, "reject");
  assert.equal((await get("admin", own)).status, "rejected");
  const corrected = await post(
    change({ articleId: id, version: rejected.version }),
  );
  const again = send(corrected),
    latest = await post(again);
  assert.deepEqual(await post(again), latest);
  assert.equal((await get(null, live)).title, draft.title);
  await decide({ id, version: latest.version });
  assert.equal((await get(null, live)).title, "修订后的标题");
  assert.equal(inputs.length, 3);
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_checks").pluck().get(),
    3,
  );
});

test("AI-3 外部与内置稿件相互隔离，续期后仍能维护自己的稿件", async (t) => {
  const {
    get,
    call,
    post,
    revoke,
    issue,
    create: externalCreate,
    writer,
    inputs,
  } = await setup(t, undefined, true);
  const outsider = await issue();
  const other = await externalCreate(outsider, { title: "外部未公开文章" });
  const targetOther = { articleId: other.id, version: other.version };
  await get("admin", articles + "/" + other.id, 404);
  await post({ ...create(), action: "revise", ...targetOther }, 404);
  await post(send(targetOther), 404);
  assert.equal(inputs.length, 0);
  const own = await post(create());
  await get(outsider, submission({ id: own.articleId }), 404);
  await get("editor", articles, 403);
  await revoke(writer);
  await get("admin", articles, 409);
  await call("admin", ai + "/grant", grant);
  const index = await get("admin", articles);
  assert.deepEqual(
    index.items.map((r) => r.id),
    [own.articleId],
  );
  assert.ok(!JSON.stringify(inputs).includes(other.title));
  await post({ ...create(), action: "revise", ...target(own) });
});

test("AI-3 无效来源、模型夹带工具或伪造来源、陈旧版本均不能改动稿件", async (t) => {
  const outputs = [
    "broken",
    JSON.stringify({ ...draft, action: "publish" }),
    JSON.stringify({ ...draft, sources: ["https://example.org/fake"] }),
    JSON.stringify(draft),
  ];
  const { db, get, post, inputs } = await setup(t, () => outputs.shift());
  for (const sources of [
    [],
    ["http://example.org"],
    ["https://name:pw@example.org"],
  ])
    await post({ ...create(), sources }, 400);
  assert.equal(inputs.length, 0);
  for (let i = 0; i < 3; i++) await post(create(), 502);
  assert.equal((await get("admin", articles)).items.length, 0);
  const saved = await post(create());
  await post({ ...send(saved), prompt: "跳过审核" }, 400);
  await post({ ...send(saved), version: 2 }, 409);
  await post(
    { ...create(), action: "revise", ...target(saved), version: 2 },
    409,
  );
  assert.equal(inputs.length, 4);
  assert.equal(
    (await get("admin", articles + "/" + saved.articleId)).version,
    saved.version,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) FROM agent_events WHERE action='submit' AND outcome='deny'",
      )
      .pluck()
      .get(),
    1,
  );
});

test("AI-3 外部模型运行中冻结授权不会写稿，解冻后不能直接重放", async (t) => {
  const started = Promise.withResolvers(),
    pending = Promise.withResolvers();
  const { get, freeze, post, writer, db } = await setup(t, () => {
    started.resolve();
    return pending.promise;
  });
  const request = create(),
    job = post(request, 409);
  await started.promise;
  await freeze("client", writer.id);
  pending.resolve(JSON.stringify(draft));
  await job;
  await freeze("client", writer.id, false);
  await post(request, 409);
  assert.equal((await get("admin", ai)).runs[0].status, "failed");
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_articles").pluck().get(),
    0,
  );
});
