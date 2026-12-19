import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";
import {
  site,
  clients,
  stories,
  assets,
  asset,
  capabilities,
  statusPath,
  tokenPath,
  eventsPath,
  freezePath,
  grant,
  article,
  png,
  submission,
  publicArticle,
  humanReview,
  origin,
} from "./main-agent-fixture.mjs";

test("long-lived credentials are exchange-only and short sessions expire no later than the grant", async (t) => {
  const now = Date.parse("2026-01-14T08:00:00.000Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  const { issue, get, call, exchange, create, revoke } = await site(t);
  const writer = await issue();
  assert.equal(Date.parse(writer.expiresAt), now + 900000);
  await get(writer.token, capabilities, 401);
  await call(writer.token, stories, article, 401);
  await exchange(writer.accessToken, 401);
  await exchange("admin", 401);
  await call(writer.token, tokenPath, { actions: ["publish"] }, 400);
  await call(writer.token, tokenPath, {}, 403, {
    headers: { Origin: "https://elsewhere.test" },
  });
  const key = randomUUID();
  const row = await create(writer, {}, { key });
  t.mock.timers.tick(900000);
  await get(writer, statusPath, 401);
  await call(writer, stories, article, 401, { key });
  const refreshed = await exchange(writer.token);
  assert.notEqual(refreshed.accessToken, writer.accessToken);
  assert.deepEqual(await create(refreshed, {}, { key, replay: true }), row);
  t.mock.timers.tick(86400000 - 900000 - 3000);
  const final = await exchange(writer.token);
  assert.equal(final.expiresAt, writer.client.expiresAt);
  await get(final, statusPath);
  t.mock.timers.tick(3000);
  await get(final, statusPath, 401);
  await exchange(writer.token, 401);
  const other = await issue();
  const another = await exchange(other.token);
  await revoke(other.client);
  await exchange(other.token, 401);
  await get(other, statusPath, 401);
  await get(another, statusPath, 401);
  const audit = await get("admin", eventsPath + "?clientId=" + other.client.id);
  assert.equal(
    audit.items.filter((e) => e.outcome === "deny" && e.reason === "凭证无效")
      .length,
    3,
  );
  assert.doesNotMatch(JSON.stringify(audit), /ap(agt|acc)_/);
});

test("handover requires the latest client to be unfrozen; stale unfreezes cannot report success or revive revoked grants", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-16T12:00:00Z"),
  });
  const { issue, get, freeze, revoke, exchange } = await site(t);
  const first = await issue();
  const profileId = first.client.profileId;
  await freeze("client", first.client.id, false, 409);
  await freeze("all", undefined, false, 409);
  await get(first, statusPath);
  await freeze("client", first.client.id);
  await issue({ profileId }, 409);
  await freeze("client", first.client.id, false);
  await freeze("client", first.client.id, false, 409);
  await exchange(first.token, 401);
  const second = await issue({ profileId });
  await freeze("client", first.client.id);
  await get(second, statusPath);
  await revoke(second.client);
  const third = await issue({ profileId });
  await get(third, statusPath);
  const history = await get("admin", eventsPath);
  const releases = history.items.filter((row) =>
    row.action.startsWith("unfreeze:"),
  );
  assert.equal(releases.length, 1);
  assert.equal(releases[0].clientId, first.client.id);
});

test("credentials default to read-only and replacing a machine identity does not transfer permissions", async (t) => {
  const {
    get,
    call,
    issue,
    exchange,
    create,
    submit,
    revise,
    cancel,
    revoke,
    review,
    assign,
  } = await site(t);
  const issued = await call("admin", clients, grant, 201);
  const read = await exchange(issued.token);
  const admin = await get("admin", "/api/operations/session");
  const { client } = issued;
  assert.equal(client.owner, admin.profileId);
  assert.equal(client.dailyLimit, 3);
  assert.deepEqual(client.actions, []);
  assert.deepEqual(client.articleIds, []);
  assert.deepEqual(client.articleVersions, []);
  assert.deepEqual((await get(read, capabilities)).actions, []);
  await call(read, stories, article, 403);
  await call(read, assets, png, 403);
  await revoke(client);
  const profileId = client.profileId;
  const author = await issue({
    profileId,
    owner: "  编辑负责人  ",
    actions: ["create", "submit"],
  });
  assert.equal(author.client.owner, "编辑负责人");
  const draft = await create(author);
  await revise(author, draft, {}, 403);
  await call(author, assets, png, 403);
  const pending = await submit(author, draft);
  await cancel(author, pending, 403);
  await revoke(author.client);
  const maintainer = await issue({ profileId, actions: ["revise"] });
  await revise(maintainer, pending, {}, 403);
  assert.equal((await get(maintainer, submission(pending))).status, "pending");
  await revoke(maintainer.client);
  const observer = await issue({ profileId, actions: [] });
  assert.equal((await get(observer, statusPath)).counts.pending, 1);
  await cancel(observer, pending, 403);
  await revise(observer, pending, {}, 403);
  const unassigned = await issue({ role: "reviewer" });
  assert.equal((await get(unassigned, stories)).total, 0);
  await get(unassigned, submission(pending), 404);
  const assistant = await assign(pending, { actions: [] });
  assert.equal((await get(assistant, submission(pending))).body, article.body);
  await review(assistant, pending, "approve", 403);
});

test("a daily limit is shared by an identity, race safe, excludes retries, and resets at UTC midnight", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-02-01T23:59:59Z"),
  });
  const { get, issue, create, submit, revoke } = await site(t);
  const writer = await issue({ dailyLimit: 1 });
  const drafts = await Promise.all([
    create(writer),
    create(writer, { title: "第二篇", body: "独立项目" }),
  ]);
  const keys = drafts.map(() => randomUUID());
  const results = await Promise.all(
    drafts.map((row, i) => submit(writer, row, null, { key: keys[i] })),
  );
  assert.deepEqual([...results].sort(), [200, 429]);
  const i = results.indexOf(200),
    j = 1 - i;
  const replay = await submit(writer, drafts[i], 200, {
    key: keys[i],
    replay: true,
  });
  assert.equal(replay.status, "pending");
  const before = await get(writer, statusPath);
  assert.deepEqual(before.counts, {
    draft: 1,
    pending: 1,
    published: 0,
    rejected: 0,
  });
  assert.deepEqual(before.quota, {
    limit: 1,
    used: 1,
    remaining: 0,
    resetAt: "2026-02-02T00:00:00.000Z",
  });
  await revoke(writer.client);
  const replacement = await issue({
    profileId: writer.client.profileId,
    dailyLimit: 1,
  });
  assert.deepEqual((await get(replacement, statusPath)).quota, before.quota);
  await submit(replacement, drafts[j], 429);
  const other = await issue({ name: "另一组", dailyLimit: 1 });
  assert.equal((await get(other, statusPath)).quota.remaining, 1);
  t.mock.timers.tick(1000);
  assert.equal((await get(replacement, statusPath)).quota.used, 0);
  await submit(replacement, drafts[j]);
  assert.equal((await get(replacement, statusPath)).counts.pending, 2);
});

test("duplicate submissions and cumulative upload bytes stay bounded across client handovers", async (t) => {
  const { get, call, issue, create, submit, revoke, db } = await site(t);
  const writer = await issue();
  await submit(writer, await create(writer));
  await submit(
    writer,
    await create(writer, { title: "标题变化", body: "离线 识别 实测" }),
  );
  await call(writer, assets, png, 201);
  // Account for earlier uploads without creating 64 MiB of image files.
  db.prepare("UPDATE uploads SET bytes=? WHERE profile_id=?").run(
    64 * 1024 * 1024,
    writer.client.profileId,
  );
  await revoke(writer.client);
  const next = await issue({ profileId: writer.client.profileId });
  await call(next, assets, png, 429);
  const third = await create(next, { title: "第三个标题" });
  await submit(next, third, 429);
  assert.equal((await get(next, submission(third))).version, third.version);
  assert.equal((await get(next, statusPath)).quota.used, 2);
  assert.equal(db.prepare("SELECT COUNT(*) FROM uploads").pluck().get(), 1);
});

test("freezing one client invalidates sessions in other instances and holds its pending edits while preserving public content", async (t) => {
  const {
    get,
    issue,
    create,
    submit,
    revise,
    decide,
    freeze,
    exchange,
    start,
    db,
  } = await site(t);
  const writer = await issue();
  const other = await issue();
  const published = await decide(await submit(writer, await create(writer)));
  const live = await get(null, publicArticle(published));
  const correction = await revise(writer, published, { title: "下一版" });
  const key = randomUUID();
  const pending = await submit(writer, correction, 200, { key });
  const separate = openDatabase(db.name);
  const app = createApp(separate, {
    origin,
    uploadDir: join(dirname(db.name), "uploads"),
    agentApi: true,
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const check = async () => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + statusPath,
      { headers: { Authorization: "Bearer " + writer.accessToken } },
    );
    await res.arrayBuffer();
    return res.status;
  };
  try {
    assert.equal(await check(), 200);
    assert.deepEqual(await freeze("client", writer.client.id), { ok: true });
    assert.equal(await check(), 401);
  } finally {
    app.emit("shutdown");
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
    separate.close();
  }
  await submit(writer, correction, 401, { key });
  await exchange(writer.token, 401);
  await start(true);
  const directory = await get("admin", clients);
  const blocked = directory.items.find((c) => c.id === writer.client.id);
  assert.ok(blocked.clientFrozen && blocked.revokedAt);
  assert.equal(directory.frozen, false);
  await get(other, statusPath);
  const checkReview = await get("editor", humanReview(pending));
  assert.equal(checkReview.frozen, true);
  await decide(pending, "approve", 409);
  assert.deepEqual(await get(null, publicArticle(published)), live);
  await decide(pending, "reject");
  await freeze("client", writer.client.id, false);
  await exchange(writer.token, 401);
  await get(writer, statusPath, 401);
  const replacement = await issue({ profileId: writer.client.profileId });
  assert.equal(
    (await get(replacement, submission(pending))).status,
    "rejected",
  );
});

test("overlapping freezes on an identity and the whole site are independent and unfreezing cannot revive a credential", async (t) => {
  const { call, issue, get, exchange, freeze, submit, create, decide } =
    await site(t);
  const writer = await issue(),
    other = await issue({ name: "乙" });
  const p = writer.client.profileId;
  await freeze("client", undefined, true, 400);
  await freeze("all", p, true, 400);
  await freeze("profile", randomUUID(), true, 404);
  await call(
    "admin",
    freezePath,
    { scope: "all", frozen: true, reason: " " },
    400,
  );
  await freeze("profile", p);
  await call(
    "admin",
    freezePath,
    { scope: "profile", targetId: p, frozen: false },
    400,
  );
  await issue({ profileId: p }, 409);
  await get(writer, statusPath, 401);
  assert.equal(
    (await get("admin", clients)).items.find((i) => i.profileId === p)
      .profileFrozen,
    true,
  );
  const pending = await submit(other, await create(other));
  await freeze("all");
  await decide(pending, "approve", 409);
  assert.equal((await get("admin", clients)).frozen, true);
  await issue({}, 409);
  await exchange(other.token, 401);
  await freeze("all", undefined, false);
  await issue({ profileId: p }, 409);
  await freeze("profile", p, false);
  await get(writer, statusPath, 401);
  await exchange(writer.token, 401);
  await get(other, statusPath, 401);
  await exchange(other.token, 401);
  await issue({ profileId: p, actions: [] });
});

test("an associated frozen assistant cannot influence a pending decision while unaffected articles can be approved", async (t) => {
  const { issue, submit, create, assign, review, freeze, get, decide } =
    await site(t);
  const writer = await issue();
  const one = await submit(writer, await create(writer));
  const two = await submit(
    writer,
    await create(writer, { title: "无关稿件", body: "另一个项目" }),
  );
  const assistant = await assign(one);
  await review(assistant, one);
  await freeze("profile", assistant.client.profileId);
  assert.equal((await get("editor", humanReview(one))).frozen, true);
  await decide(one, "approve", 409);
  await decide(two);
  await get(null, publicArticle(one), 404);
  await get(null, publicArticle(two));
});

test("repeated denied actions suspend only the offending client and leave redacted, filterable audit evidence", async (t) => {
  const { get, call, issue, create, exchange } = await site(t);
  const writer = await issue({ actions: ["create"] });
  const row = await create(writer);
  const other = await issue();
  await get(writer, submission(row));
  const path = submission(row) + "/submit";
  const attempt = {
    version: row.version,
    body: "秘密测试正文",
    key: writer.token,
  };
  for (let i = 0; i < 4; i++) await call(writer, path, attempt, 403);
  assert.equal((await get("admin", clients)).alertCount, 0);
  await get(writer, statusPath);
  await call(writer, path, attempt, 403);
  await get(writer, statusPath, 401);
  await exchange(writer.token, 401);
  await get(other, statusPath);
  const directory = await get("admin", clients);
  assert.equal(directory.alertCount, 1);
  assert.equal(
    directory.items.find((i) => i.id === writer.client.id).clientFrozen,
    true,
  );
  const byClient = eventsPath + "?clientId=" + writer.client.id;
  const events = await get("admin", byClient + "&limit=100");
  assert.ok(
    events.items.every(
      (e) =>
        e.clientId === writer.client.id &&
        e.profileId === writer.client.profileId &&
        e.id &&
        e.at,
    ),
  );
  assert.equal(new Set(events.items.map((e) => e.id)).size, events.total);
  assert.equal(
    events.items.filter((e) => e.outcome === "deny" && e.action === "submit")
      .length,
    5,
  );
  assert.ok(
    events.items.some(
      (e) =>
        e.articleId === row.id &&
        e.version === row.version &&
        e.outcome === "allow" &&
        e.action === "create",
    ),
  );
  const alertLog = await get("admin", byClient + "&alerts=1");
  assert.equal(alertLog.total, 1);
  assert.equal(alertLog.items[0].outcome, "alert");
  assert.equal(alertLog.items[0].actorId, null);
  const page = await get("admin", byClient + "&limit=1&offset=1");
  assert.equal(page.total, events.total);
  assert.deepEqual(page.items, [events.items[1]]);
  assert.doesNotMatch(
    JSON.stringify(events),
    /秘密测试正文|离线识别实测|ap(agt|acc)_|owner_hash|example\.org/,
  );
  for (const query of ["alerts=true", "limit=101", "offset=-1", "other=1"])
    await get("admin", eventsPath + "?" + query, 400);
});

test("a frozen submitting client immediately loses its assistants' access to the revision, attachments and replay receipts", async (t) => {
  const { issue, create, submit, assign, review, call, get, freeze } =
    await site(t);
  const writer = await issue();
  const cover = await call(writer, assets, png, 201);
  const pending = await submit(
    writer,
    await create(writer, { cover: cover.url }),
  );
  const checker = await assign(pending);
  const key = randomUUID();
  await review(checker, pending, "approve", 200, { key });
  await get(checker, asset(cover));
  await freeze("client", writer.client.id);
  assert.equal((await get(checker, statusPath)).counts.pending, 0);
  assert.equal((await get(checker, stories)).total, 0);
  await get(checker, submission(pending), 404);
  await get(checker, asset(cover), 404);
  await review(checker, pending, "approve", 404, { key });
});

test("request IDs on private reads and denials correlate to the operator audit trail", async (t) => {
  const { get, issue, url, create } = await site(t);
  const writer = await issue(),
    other = await issue();
  const row = await create(writer);
  for (const [actor, status, outcome] of [
    [writer, 200, "allow"],
    [other, 404, "deny"],
  ]) {
    const response = await fetch(url + submission(row), {
      headers: { Authorization: "Bearer " + actor.accessToken },
    });
    await response.arrayBuffer();
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const id = response.headers.get("x-request-id");
    assert.ok(id);
    const log = await get("admin", eventsPath + "?clientId=" + actor.client.id);
    const event = log.items.find((e) => e.id === id);
    assert.equal(event.outcome, outcome);
    assert.equal(event.articleId, row.id);
    assert.equal(event.action, "detail");
    if (status === 200) assert.equal(event.version, row.version);
    else assert.ok(event.reason);
  }
});

test("failed Agent upload registration leaves no file or receipt and permits a retry", async (t) => {
  const { issue, call, db } = await site(t);
  const writer = await issue();
  const key = randomUUID();
  const dir = join(dirname(db.name), "uploads");
  t.mock.method(console, "error", () => {});
  db.exec(`CREATE TEMP TRIGGER unavailable BEFORE INSERT ON uploads
    BEGIN SELECT RAISE(ABORT,'upload unavailable'); END;`);
  await call(writer, assets, png, 500, { key });
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  assert.deepEqual(readdirSync(dir), []);
  db.exec("DROP TRIGGER unavailable");
  const saved = await call(writer, assets, png, 201, { key, replay: false });
  assert.deepEqual(readdirSync(dir), [saved.url.split("/").pop()]);
  assert.deepEqual(
    await call(writer, assets, png, 201, { key, replay: true }),
    saved,
  );
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 1);
});

test("an unavailable audit store rolls back publication, drafts, uploaded files and receipts", async (t) => {
  const { issue, create, submit, call, get, db, decide } = await site(t);
  const writer = await issue();
  const row = await submit(writer, await create(writer));
  const logger = t.mock.method(console, "error", () => {});
  db.exec(`CREATE TEMP TRIGGER unavailable BEFORE INSERT ON agent_events
    BEGIN SELECT RAISE(ABORT,'test unavailable audit store'); END;`);
  const key = randomUUID();
  await call(writer, stories, { ...article, title: "私密标题" }, 500, { key });
  await call(writer, assets, png, 500);
  await decide(row, "approve", 500);
  assert.doesNotMatch(
    JSON.stringify(logger.mock.calls.map((c) => c.arguments)),
    /私密标题|ap(agt|acc)_|离线识别实测/,
  );
  db.exec("DROP TRIGGER unavailable");
  await get(null, publicArticle(row), 404);
  assert.equal((await get("editor", humanReview(row))).version, row.version);
  assert.equal((await get(writer, stories)).total, 1);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  assert.deepEqual(readdirSync(join(dirname(db.name), "uploads")), []);
  await create(writer, { title: "私密标题" }, { key, replay: false });
  await decide(row);
});

test("image uploads remove embedded metadata and enforce decoded dimensions", async (t) => {
  const { get, issue, call, db } = await site(t);
  const writer = await issue();
  const image = await sharp(png)
    .jpeg()
    .withExif({ IFD0: { Artist: "metadata-owner" } })
    .toBuffer();
  assert.ok(image.includes("metadata-owner"));
  const cover = await call(writer, assets, image, 201, {
    headers: { "Content-Type": "image/jpeg" },
  });
  const clean = await get(writer, asset(cover));
  assert.equal(clean.includes("metadata-owner"), false);
  const info = await sharp(clean).metadata();
  assert.equal(info.format, "jpeg");
  assert.equal(info.exif, undefined);
  const wide = await sharp({
    create: { width: 8193, height: 1, channels: 3, background: "#abcdef" },
  })
    .png()
    .toBuffer();
  await call(writer, assets, wide, 400);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 1);
});

test("approval validates sealed article text, source links and image bytes in addition to the version number", async (t) => {
  const { get, call, issue, create, submit, decide, db } = await site(t);
  const writer = await issue();
  const cover = await call(writer, assets, png, 201);
  const row = await submit(writer, await create(writer, { cover: cover.url }));
  const file = join(dirname(db.name), "uploads", cover.url.split("/").at(-1));
  const original = readFileSync(file);
  const snapshot = db
    .prepare(
      "SELECT version,client_id,digest,sources FROM agent_checks WHERE article_id=?",
    )
    .get(row.id);
  assert.equal(snapshot.version, row.version);
  assert.equal(snapshot.client_id, writer.client.id);
  assert.match(snapshot.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(JSON.parse(snapshot.sources), article.sources);
  const edit = db.prepare(
    "UPDATE article_reviews SET body=? WHERE article_id=?",
  );
  edit.run("未经核实", row.id);
  await decide(row, "approve", 409);
  edit.run(article.body, row.id);
  const change = db.prepare(
    "UPDATE agent_articles SET sources=? WHERE article_id=?",
  );
  change.run("[]", row.id);
  await decide(row, "approve", 409);
  change.run(snapshot.sources, row.id);
  writeFileSync(file, Buffer.concat([original, Buffer.from("changed")]));
  await decide(row, "approve", 409);
  await get(null, publicArticle(row), 404);
  assert.equal((await get("editor", humanReview(row))).version, row.version);
  writeFileSync(file, original);
  await decide(row);
  assert.equal((await get(null, publicArticle(row))).body, article.body);
});
