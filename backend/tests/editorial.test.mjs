import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import {
  article,
  lab,
  credentials,
  createEditorialLab,
  png,
} from "./editorial-fixture.mjs";

test("writers submit, reviewers can return with a reason, only a publisher exposes the approved version", async (t) => {
  const { call, read, create, revise, submit, review, publish } = await lab(t);
  const { id, status } = await create();
  const path = "/submissions/" + id;
  const live = "/api/articles/" + id;
  assert.equal(status, "draft");
  await read(live, 404);
  await call("publisher", path + "/publish", { version: 1 }, 409);
  await call(
    "reviewer",
    path + "/review",
    { version: 1, decision: "approve" },
    409,
  );
  assert.equal((await submit(id, 1)).status, "pending");
  assert.equal(
    (await call("reviewer", "/submissions?status=pending")).items[0].title,
    article.title,
  );
  await call(
    "reviewer",
    path + "/review",
    { version: 1, decision: "reject" },
    400,
  );
  await call("reviewer", path + "/review", {
    version: 1,
    decision: "reject",
    note: "请补充来源",
  });
  await call("writer", path + "/submit", { version: 1 }, 409);
  await call("publisher", path + "/publish", { version: 1 }, 409);
  assert.equal((await call("writer", path)).history.at(-1).note, "请补充来源");
  const fixed = { ...article, title: "修订稿", summary: "修订摘要" };
  assert.equal((await revise(id, 1, fixed)).version, 2);
  await submit(id, 2);
  await call(
    "reviewer",
    path + "/review",
    { version: 1, decision: "approve" },
    409,
  );
  assert.equal((await review(id, 2)).status, "approved");
  await read(live, 404);
  assert.equal((await read("/api/feed?section=news")).items.length, 0);
  const published = await publish(id, 2);
  assert.equal(published.publishedVersion, 2);
  const first = await read(live);
  assert.equal(first.title, fixed.title);
  assert.equal(first.section, "news");
  assert.equal(first.body, fixed.body);
  assert.equal(first.profileId, null);
  assert.equal(first.commentsEnabled, false);
  assert.equal((await read("/api/feed?section=news")).items.length, 1);
  assert.equal((await read("/api/feed?section=literacy")).items.length, 0);
  assert.doesNotMatch(
    JSON.stringify(first),
    /请补充来源|example.org|reviewer|publisher/,
  );
  const history = await call("reviewer", path + "?version=1");
  assert.equal(history.contentVersion, 1);
  assert.equal(history.version, 2);
  assert.equal(history.content.title, article.title);
  assert.deepEqual(
    history.history.map((e) => e.action),
    ["create", "submit", "reject", "revise", "submit", "approve", "publish"],
  );
  await call("writer", path + "?version=9", undefined, 404);
});

test("updates preserve the visible snapshot and URL. Concurrent edits invalidate stale approvals. Withdrawal requires fresh review", async (t) => {
  const {
    call,
    read,
    create,
    revise,
    submit,
    review,
    publish,
    release,
    base,
    auth,
  } = await lab(t);
  const { id } = await create();
  const path = "/submissions/" + id;
  const live = "/api/articles/" + id;
  await release(id, 1);
  const before = await read(live);
  const updates = await Promise.all(
    ["甲", "乙"].map((title) =>
      fetch(base + path, {
        method: "PUT",
        headers: {
          Authorization: auth("writer"),
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify({ ...article, version: 1, title }),
      }),
    ),
  );
  assert.deepEqual(updates.map((r) => r.status).sort(), [200, 409]);
  await Promise.all(updates.map((r) => r.json()));
  assert.deepEqual(await read(live), before);
  await submit(id, 2);
  await review(id, 2);
  assert.deepEqual(await read(live), before);
  await revise(id, 2, { ...article, title: "最终版" });
  await call("publisher", path + "/publish", { version: 2 }, 409);
  await call("publisher", path + "/publish", { version: 3 }, 409);
  await release(id, 3);
  const latest = await read(live);
  assert.equal(latest.id, id);
  assert.equal(latest.createdAt, before.createdAt);
  assert.equal(latest.title, "最终版");
  assert.equal((await read("/api/articles?section=news")).length, 1);
  await revise(id, 3);
  await submit(id, 4);
  await review(id, 4);
  await call("publisher", path + "/withdraw", { version: 4 }, 400);
  await call("publisher", path + "/withdraw", { version: 4, note: "更正资料" });
  await read(live, 404);
  await call("publisher", path + "/publish", { version: 4 }, 409);
  assert.equal((await read("/api/feed?section=news")).items.length, 0);
  await revise(id, 4);
  await release(id, 5);
  assert.equal((await read(live)).createdAt, before.createdAt);
});

test("enforces role, ownership, strict inputs and local origin without falling through to regular posting", async (t) => {
  const { call, create, read, base, origin, db } = await lab(t);
  await call(null, "/submissions", article, 401);
  await call(null, "/capabilities", undefined, 401, {
    headers: { Authorization: "Bearer invalid" },
  });
  assert.deepEqual((await call("writer", "/capabilities")).actions, [
    "upload",
    "create",
    "revise",
    "submit",
  ]);
  for (const headers of [
    { Origin: "https://other.example" },
    { "X-Forwarded-For": "127.0.0.1" },
    { Forwarded: "for=localhost" },
    { "Sec-Fetch-Site": "cross-site" },
  ])
    await call("writer", "/submissions", article, 403, { headers });
  await call(
    "writer",
    "/api/articles",
    { ...article, section: "news", consent: true },
    404,
    { raw: true },
  );
  await call("writer", "/submissions", article, 415, {
    headers: { "Content-Type": "text/plain" },
  });
  await call("writer", "/submissions", article, 400, { key: "" });
  await call(
    "writer",
    "/submissions",
    { ...article, body: "a".repeat(131072) },
    413,
  );
  for (const extra of [
    { section: "literacy" },
    { status: "published" },
    { owner: "publisher" },
    { author: "伪造署名" },
    { tag: "极客玩法" },
    { title: " " },
    { body: "" },
    { sources: ["file:///no"] },
    { sources: ["https://user:password@example.org"] },
    { cover: "http://example.org/a.jpg" },
  ])
    await call("writer", "/submissions", { ...article, ...extra }, 400);
  await call("reviewer", "/submissions", article, 403);
  const { id } = await create();
  const path = "/submissions/" + id;
  await call("writer-two", path, undefined, 404);
  await call("writer-two", path, { ...article, version: 1 }, 404, {
    method: "PUT",
  });
  await call("writer-two", path + "/submit", { version: 1 }, 404);
  assert.deepEqual((await call("writer-two", "/submissions")).items, []);
  await call(
    "writer",
    path + "/review",
    { version: 1, decision: "approve" },
    403,
  );
  await call("writer", path + "/publish", { version: 1 }, 403);
  await call("reviewer", path + "/publish", { version: 1 }, 403);
  await call(
    "publisher",
    path + "/review",
    { version: 1, decision: "approve" },
    403,
  );
  await call(
    "publisher",
    path + "/withdraw",
    { version: 1, note: "test" },
    409,
  );
  await call("reviewer", "/submissions?limit=101", undefined, 400);
  await call("writer", path + "/submit", { version: 1, title: "bad" }, 400);
  assert.equal(db.prepare("SELECT COUNT(*) FROM visitors").pluck().get(), 0);
  const spec = await read("/openapi.json");
  assert.equal(spec.servers[0].url, base);
  assert.equal(spec.openapi, "3.1.0");
  assert.equal((await read("/api/health")).mode, "editorial-local");
  assert.equal((await fetch(origin + "/api/requests")).status, 200);
});

test("idempotency survives restart and content, action, actor conflicts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-editorial-"));
  // node:test runs after-hooks in registration order. Close the reopened
  // connection before removing WAL files on Windows.
  let second;
  t.after(async () => {
    await second?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const filename = join(dir, "editorial-local.sqlite");
  const first = await lab(t, filename);
  const key = randomUUID();
  const result = await first.create(article, { key });
  await first.close();
  second = await lab(t, filename, first.clients);
  const { call, create, submit, review, read, db } = second;
  const { id } = result;
  assert.deepEqual(
    await create(
      {
        sources: article.sources,
        tag: article.tag,
        title: article.title,
        body: article.body,
      },
      { key },
    ),
    result,
  );
  await call("writer", "/submissions", { ...article, title: "other" }, 409, {
    key,
  });
  await call("writer", "/submissions/" + id + "/submit", { version: 1 }, 409, {
    key,
  });
  await call("writer-two", "/submissions", article, 201, { key });
  await submit(id, 1);
  await review(id, 1);
  const publish = () =>
    call("publisher", "/submissions/" + id + "/publish", { version: 1 }, 200, {
      key,
    });
  const receipts = await Promise.all([publish(), publish()]);
  assert.deepEqual(receipts[0], receipts[1]);
  assert.equal(
    db
      .prepare("SELECT count(*) FROM editorial_actions WHERE action='publish'")
      .pluck()
      .get(),
    1,
  );
  assert.equal((await read("/api/feed?section=news")).items.length, 1);
  for (const { token } of first.clients)
    assert.ok(!db.serialize().includes(Buffer.from(token)));
});

test("asset previews require permission. Public images follow the live revision, including inline images and withdrawal", async (t) => {
  const { call, read, create, revise, release, submit } = await lab(t);
  const key = randomUUID();
  const file = await call("writer", "/assets", png, 201, { key });
  assert.deepEqual(await call("writer", "/assets", png, 201, { key }), file);
  assert.deepEqual(await call("reviewer", "/assets/" + file.name), png);
  await call("writer-two", "/assets/" + file.name, undefined, 404);
  await call("writer", "/assets", Buffer.from("fake"), 400);
  await call("writer", "/assets", png, 400, {
    headers: { "Content-Type": "image/jpeg" },
  });
  await call(
    "writer-two",
    "/submissions",
    { ...article, cover: file.url },
    400,
  );
  const body = "介绍\n\n![效果图](" + file.url + ")";
  await call("writer-two", "/submissions", { ...article, body }, 400);
  const { id } = await create({ ...article, cover: file.url });
  await read(file.url, 404);
  await release(id, 1);
  assert.deepEqual(await read(file.url), png);
  const another = await call("writer", "/assets", png, 201);
  await revise(id, 1, {
    ...article,
    body: body.replace(file.url, another.url),
  });
  await submit(id, 2);
  await read(another.url, 404);
  assert.deepEqual(await read(file.url), png);
  await call("reviewer", "/submissions/" + id + "/review", {
    version: 2,
    decision: "approve",
  });
  await call("publisher", "/submissions/" + id + "/publish", { version: 2 });
  await read(file.url, 404);
  assert.deepEqual(await read(another.url), png);
  await call("publisher", "/submissions/" + id + "/withdraw", {
    version: 2,
    note: "撤图",
  });
  await read(another.url, 404);
});

test(
  "frontline notifications are emitted only for committed public changes, never for retries",
  { timeout: 6000 },
  async (t) => {
    const { origin, call, create, submit, review, read } = await lab(t);
    const res = await fetch(origin + "/api/feed/events?section=news", {
      signal: AbortSignal.timeout(5000),
    });
    const stream = res.body.getReader();
    try {
      const chunk = async () =>
        new TextDecoder().decode((await stream.read()).value);
      assert.match(await chunk(), /connected/);
      const { id } = await create();
      const path = "/submissions/" + id;
      await submit(id, 1);
      await review(id, 1);
      const key = randomUUID();
      const release = () =>
        call("publisher", path + "/publish", { version: 1 }, 200, { key });
      await release();
      assert.equal(await chunk(), "data: changed\n\n");
      assert.equal((await read("/api/articles/" + id)).title, article.title);
      await release();
      await call("publisher", path + "/withdraw", { version: 1, note: "撤下" });
      assert.equal(await chunk(), "data: changed\n\n");
      await read("/api/articles/" + id, 404);
    } finally {
      await stream.cancel();
    }
  },
);

test("production environments and duplicate credentials are rejected", () => {
  const db = new Database(":memory:");
  const previous = process.env.NODE_ENV;
  try {
    const clients = credentials();
    assert.throws(
      () =>
        createEditorialLab(db, [
          clients[0],
          { ...clients[1], token: clients[0].token },
        ]),
      /密钥/,
    );
    process.env.NODE_ENV = "production";
    assert.throws(() => createEditorialLab(db, clients), /生产环境/);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
    db.close();
  }
});
