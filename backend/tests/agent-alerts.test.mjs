import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setImmediate as settle } from "node:timers/promises";
import { configuredAlertSender, createApp } from "../dist/app.js";
import { openDatabase, SCHEMA_VERSION } from "../dist/database.js";
import {
  site,
  clients,
  eventsPath,
  statusPath,
  stories,
  freezePath,
  origin,
} from "./main-agent-fixture.mjs";

const start = Date.parse("2026-12-16T12:31:00Z");
const alerts = async (app) =>
  (await app.get("admin", eventsPath + "?alerts=1")).items;
const status = async (app) => (await app.get("admin", clients)).notifications;

test("invalid credentials are grouped without allowing unauthenticated attempts to freeze an identity", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const app = await site(t);
  const writer = await app.issue();
  const invalid = "apacc_" + "6".repeat(64);
  for (let i = 0; i < 4; i++) await app.get(invalid, statusPath, 401);
  assert.deepEqual(await alerts(app), []);
  for (let i = 0; i < 5; i++) await app.get(invalid, statusPath, 401);
  const items = await alerts(app);
  assert.equal(items.length, 1);
  assert.equal(items[0].action, "alert:auth");
  assert.equal(items[0].clientId, null);
  assert.doesNotMatch(JSON.stringify(items), /apacc_|apagt_/);
  assert.deepEqual(await status(app), {
    enabled: false,
    pending: 0,
    failed: 0,
  });
  await app.get(writer, statusPath);
  t.mock.timers.tick(600001);
  for (let i = 0; i < 5; i++) await app.get(invalid, statusPath, 401);
  assert.equal((await alerts(app)).length, 2);
  await app.get(writer, statusPath);
});

test("a paused outbox retains pending work and never backfills alerts generated while disabled", async (t) => {
  const tick = fakeClock(t);
  const sent = [];
  const app = await site(t, true, async (notice) => {
    sent.push(notice);
  });
  const writer = await app.issue();
  await app.freeze("client", writer.client.id);
  const [before] = await alerts(app);
  await app.start(false, false);
  await app.freeze("all");
  await tick(65000);
  assert.deepEqual(sent, []);
  assert.deepEqual(await status(app), {
    enabled: false,
    pending: 1,
    failed: 0,
  });
  await app.start(false, true);
  await tick(5000);
  assert.deepEqual(
    sent.map((e) => e.id),
    [before.id],
  );
  assert.equal((await alerts(app)).length, 2);
  assert.deepEqual(await status(app), { enabled: true, pending: 0, failed: 0 });
});

test("a stopped sender releases work after the lease without waiting on an external response", async (t) => {
  const tick = fakeClock(t);
  const ids = [];
  let interrupted = false;
  const app = await site(t, true, async ({ id }, signal) => {
    ids.push(id);
    if (ids.length === 1)
      await new Promise((_, reject) => {
        signal.addEventListener(
          "abort",
          () => {
            interrupted = true;
            reject(signal.reason);
          },
          { once: true },
        );
      });
  });
  await app.freeze("all");
  await tick(5000);
  assert.equal(ids.length, 1);
  await app.start(true);
  assert.equal(interrupted, true);
  await tick(55000);
  assert.equal(ids.length, 1);
  await tick(5000);
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.deepEqual(await status(app), { enabled: true, pending: 0, failed: 0 });
});

test("an upgraded v14 database preserves active, frozen and revoked identities without delivering historical alerts", async (t) => {
  const tick = fakeClock(t);
  const sent = [];
  const app = await site(t, true, async (notice) => {
    sent.push(notice);
  });
  const active = await app.issue(),
    retired = await app.issue(),
    held = await app.issue();
  await app.revoke(retired.client);
  await app.freeze("client", held.client.id);
  const prior = await alerts(app);
  assert.equal(prior.length, 1);
  // Reconstruct a v14 installation, which has audit history but no outbox.
  app.db.exec(`DROP TABLE agent_alert_outbox;
    DROP TABLE ai_runs;
    DROP TABLE ai_skills;
    DROP INDEX agent_session_client;
    DROP INDEX agent_event_alerts;
    DROP INDEX agent_event_actor_denials;
    PRAGMA user_version=14;`);
  await app.start(true);
  assert.equal(app.db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
  assert.deepEqual(app.db.pragma("foreign_key_check"), []);
  assert.deepEqual(await alerts(app), prior);
  await tick(5000);
  assert.deepEqual(sent, []);
  const accounts = (await app.get("admin", clients)).items;
  assert.equal(
    accounts.find((a) => a.id === held.client.id).clientFrozen,
    true,
  );
  await app.get(active, statusPath);
  await app.get(retired, statusPath, 401);
  await app.get(held, statusPath, 401);
  await app.freeze("profile", active.client.profileId);
  await tick(5000);
  assert.deepEqual(
    sent.map((n) => n.action),
    ["freeze:profile"],
  );
});

test("a successful operation breaks the failure streak and subsequent warnings are scoped and coalesced", async (t) => {
  const app = await site(t);
  const first = await app.issue(),
    second = await app.issue();
  const failed = async (who) => app.get(who, stories + "/" + randomUUID(), 404);
  for (let i = 0; i < 4; i++) await failed(first);
  await app.get(first, statusPath);
  for (let i = 0; i < 4; i++) await failed(first);
  await failed(second);
  assert.deepEqual(await alerts(app), []);
  await failed(first);
  await failed(first);
  assert.deepEqual(
    (await alerts(app)).map((e) => [e.action, e.clientId]),
    [["alert:failures", first.client.id]],
  );
  await app.get(first, statusPath);
});

test("three real submissions across a handover warn without double-counting retries or stopping human review", async (t) => {
  const app = await site(t);
  const a = await app.issue({ dailyLimit: 6 });
  const draft = await app.create(a, { body: "甲组第一篇科技稿件" });
  const key = randomUUID();
  await app.submit(a, draft, 200, { key });
  await app.submit(a, draft, 200, { key, replay: true });
  await app.submit(a, await app.create(a, { body: "甲组第二篇项目更新" }));
  assert.deepEqual(await alerts(app), []);
  await app.revoke(a.client);
  const b = await app.issue({ profileId: a.client.profileId, dailyLimit: 6 });
  const pending = await app.submit(
    b,
    await app.create(b, { body: "新采编对第三个项目的解读" }),
  );
  const items = await alerts(app);
  assert.equal(items.length, 1);
  assert.equal(items[0].action, "alert:burst");
  assert.equal(items[0].clientId, b.client.id);
  assert.equal((await app.get(b, statusPath)).quota.used, 3);
  assert.equal((await app.decide(pending)).state, "published");
});

test("traffic warning leaves the documented 120 calls per minute available", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const app = await site(t);
  const writer = await app.issue();
  // Successful exchange is the first call.
  for (let i = 1; i < 99; i++) await app.get(writer, statusPath);
  assert.deepEqual(await alerts(app), []);
  await app.get(writer, stories + "/" + randomUUID(), 404);
  assert.deepEqual(
    (await alerts(app)).map((e) => e.action),
    ["alert:traffic"],
  );
  for (let i = 100; i < 120; i++) await app.get(writer, statusPath);
  await app.get(writer, statusPath, 429);
  assert.equal((await alerts(app)).length, 1);
  t.mock.timers.tick(60001);
  await app.get(writer, statusPath);
});

function fakeClock(t) {
  // The retry CLI runs as a separate process using the host clock.
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.now() });
  return async (ms) => {
    t.mock.timers.tick(ms);
    await settle();
  };
}

test("a failing notification provider cannot block emergency isolation; the durable queue retries after restart and supports manual recovery", async (t) => {
  const tick = fakeClock(t);
  const sent = [];
  let fail = true;
  const app = await site(t, true, async (notice) => {
    sent.push(notice);
    if (fail) throw new Error("transport unavailable");
  });
  const writer = await app.issue();
  await app.call("admin", freezePath, {
    scope: "all",
    frozen: true,
    reason: "私有原因 " + writer.token,
  });
  await app.get(writer, statusPath, 401);
  await app.exchange(writer.token, 401);
  const expiry = app.db
    .prepare("SELECT max(expires_at) FROM agent_sessions")
    .pluck()
    .get();
  assert.ok(Date.parse(expiry) <= Date.now());
  const first = (await alerts(app))[0];
  assert.doesNotMatch(
    JSON.stringify(await app.get("admin", clients)),
    /apagt_/,
  );
  assert.doesNotMatch(first.reason, /apagt_/);
  const expected = { id: first.id, at: first.at, action: "freeze:all" };
  assert.deepEqual(sent, []);
  assert.deepEqual(await status(app), { enabled: true, pending: 1, failed: 0 });
  await tick(5000);
  assert.deepEqual(sent, [expected]);
  await app.start(true);
  await tick(55000);
  assert.equal(sent.length, 1);
  await tick(5000);
  assert.equal(sent.length, 2);
  await tick(300000);
  assert.deepEqual(sent, [expected, expected, expected]);
  assert.deepEqual(await status(app), { enabled: true, pending: 0, failed: 1 });
  await tick(600000);
  assert.equal(sent.length, 3);
  fail = false;
  execFileSync(
    process.execPath,
    [join(import.meta.dirname, "../dist/cli.js"), "retry-agent-alerts"],
    { env: { ...process.env, DATABASE_PATH: app.db.name } },
  );
  assert.deepEqual(await status(app), { enabled: true, pending: 1, failed: 0 });
  await tick(5000);
  assert.deepEqual(sent[3], expected);
  assert.deepEqual(await status(app), { enabled: true, pending: 0, failed: 0 });
  assert.equal((await alerts(app)).length, 1);
  await app.freeze("all", undefined, false);
  await app.get(writer, statusPath, 401);
  await app.exchange(writer.token, 401);
});

test("two processes sharing the queue do not take the same pending notification", async (t) => {
  const tick = fakeClock(t);
  const sent = [];
  const sendAgentAlert = async (notice) => {
    sent.push(notice);
    await settle();
  };
  const app = await site(t, true, sendAgentAlert);
  const db = openDatabase(app.db.name);
  const peer = createApp(db, { origin, sendAgentAlert });
  try {
    await app.freeze("all");
    await tick(5000);
    await settle();
    assert.equal(sent.length, 1);
    assert.equal((await status(app)).pending, 0);
  } finally {
    peer.emit("shutdown");
    db.close();
  }
});

test("mail transport is opt-in, requires a single mailbox over HTTPS and only sends server-owned fields", async (t) => {
  for (const key of [
    "EMAIL_API_URL",
    "EMAIL_API_KEY",
    "EMAIL_FROM",
    "AGENT_ALERT_EMAIL",
  ]) {
    const saved = process.env[key];
    t.after(() => {
      if (saved === undefined) delete process.env[key];
      else process.env[key] = saved;
    });
    delete process.env[key];
  }
  assert.equal(configuredAlertSender(), undefined);
  process.env.AGENT_ALERT_EMAIL = "operations@example.test";
  assert.throws(() => configuredAlertSender());
  process.env.EMAIL_API_URL = "http://mail.example.test/";
  process.env.EMAIL_API_KEY = "test-only";
  process.env.EMAIL_FROM = "sender@example.test";
  assert.throws(() => configuredAlertSender());
  process.env.EMAIL_API_URL = "https://mail.example.test/send";
  process.env.AGENT_ALERT_EMAIL = "x@example.test,y@example.test";
  assert.throws(() => configuredAlertSender());
  process.env.AGENT_ALERT_EMAIL = "operations@example.test";
  const send = configuredAlertSender();
  const notice = {
    id: randomUUID(),
    at: new Date().toISOString(),
    action: "alert:auth",
    reason: "不得外送",
    actorId: "not-shared",
  };
  let count = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, "https://mail.example.test/send");
    assert.equal(options.redirect, "error");
    assert.equal(
      options.headers["Idempotency-Key"],
      "agent-alert-" + notice.id,
    );
    assert.equal(options.headers.Authorization, "Bearer test-only");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.to, ["operations@example.test"]);
    assert.match(body.subject, /凭证异常/);
    assert.ok(body.text.includes(notice.id));
    assert.doesNotMatch(options.body, /不得外送|not-shared|test-only/);
    return new Response("discard", { status: count++ === 0 ? 503 : 202 });
  });
  const controller = new AbortController();
  await assert.rejects(send(notice, controller.signal), /投递失败/);
  await send(notice, controller.signal);
  assert.equal(count, 2);
});
