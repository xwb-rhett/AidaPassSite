import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bootstrapOwner, createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";
import {
  api,
  assets,
  clients,
  eventsPath,
  freezePath,
  humanReview,
  png,
  publicArticle,
  statusPath,
  stories,
  submission,
  tokenPath,
} from "./main-agent-fixture.mjs";

// The fixture's Base32 "AAAA…" secret decodes to 20 zero bytes.
function code() {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", Buffer.alloc(20)).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}

async function newsroom(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16, 12) });
  const previousKey = process.env.AIDAPASS_AUTH_KEY;
  process.env.AIDAPASS_AUTH_KEY = randomBytes(32).toString("hex");
  t.after(() => {
    if (previousKey === undefined) delete process.env.AIDAPASS_AUTH_KEY;
    else process.env.AIDAPASS_AUTH_KEY = previousKey;
  });
  const uploadDir = mkdtempSync(join(tmpdir(), "aidapass-newsroom-"));
  const db = openDatabase(":memory:");
  const origin = "https://newsroom.example.test";
  const inbox = new Map();
  const app = createApp(db, {
    origin,
    uploadDir,
    production: true,
    agentApi: true,
    sendMail: async (to, url) => {
      inbox.set(to, url);
    },
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    app.emit("shutdown");
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
    db.close();
    rmSync(uploadDir, { recursive: true, force: true });
  });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const as =
    (headers = {}) =>
    async (
      path,
      body,
      status = 200,
      { key = randomUUID(), method = body === undefined ? "GET" : "POST" } = {},
    ) => {
      const image = Buffer.isBuffer(body);
      const res = await fetch(base + path, {
        method,
        redirect: "error",
        headers: {
          ...headers,
          ...(body !== undefined && {
            Origin: origin,
            "Content-Type": image ? "image/png" : "application/json",
          }),
          ...(body !== undefined &&
            path.startsWith(api + "/") &&
            path !== tokenPath && { "Idempotency-Key": key }),
        },
        body: image ? body : JSON.stringify(body),
      });
      const value = res.headers
        .get("content-type")
        ?.includes("application/json")
        ? await res.json()
        : Buffer.from(await res.arrayBuffer());
      assert.equal(
        res.status,
        status,
        method + " " + path + " " + (value.error ?? ""),
      );
      if (path === "/api/auth/login")
        return as({
          Cookie: res.headers.get("set-cookie").split(";")[0],
          "X-AidaPass-Account": value.user.id,
        });
      return value;
    };
  const guest = as();
  const owner = {
    email: "owner@example.test",
    password: randomBytes(24).toString("hex"),
    secret: "A".repeat(32),
  };
  await bootstrapOwner(db, owner);
  const admin = await guest("/api/auth/login", {
    login: "admin",
    password: owner.password,
    code: code(),
  });
  const reviewer = {
    username: "reviewer",
    email: "reviewer@example.test",
    password: randomBytes(24).toString("hex"),
  };
  await guest("/api/auth/register", reviewer);
  await guest("/api/auth/verify", {
    token: inbox.get(reviewer.email).split("#verify=")[1],
  });
  const editor = await guest("/api/auth/login", {
    login: reviewer.username,
    password: reviewer.password,
  });
  const { profile } = await editor("/api/profile/card");
  await admin(
    "/api/operations/users/" + profile.id,
    { version: 0, role: "reviewer" },
    200,
    { method: "PATCH" },
  );
  await editor(clients, undefined, 403);
  const freshCode = () => {
    t.mock.timers.tick(30000);
    return code();
  };
  const bearer = (token) => as({ Authorization: "Bearer " + token });
  const issue = async (grant) => {
    const { client, token } = await admin(
      clients,
      { ...grant, code: freshCode() },
      201,
    );
    const exchange = bearer(token);
    const { accessToken } = await exchange(tokenPath, {});
    return { client, exchange, agent: bearer(accessToken) };
  };
  return { guest, admin, editor, issue, freshCode };
}

// Fixed search results keep third-party networks, credentials and AI services out of CI.
async function pickStory(guest, status) {
  const hits = [
    { topic: "桌面灯", url: "https://kickstarter.example.test/desk" },
    { topic: "离线字幕", url: "https://github.example.test/captions" },
    { topic: "离线字幕", url: "https://reddit.example.test/captions" },
  ];
  const grouped = Object.groupBy(hits, (hit) => hit.topic);
  const topic = Object.keys(grouped).find(
    (topic) =>
      new Set(grouped[topic].map((hit) => new URL(hit.url).hostname)).size >= 2,
  );
  assert.equal(topic, "离线字幕");
  const tag = "新鲜科技";
  assert.ok(status.tags.includes(tag));
  const query =
    "/api/feed?" + new URLSearchParams({ section: status.section, q: topic });
  assert.deepEqual((await guest(query)).items, []);
  const draft = {
    title: topic + "工具实测",
    tag,
    body: "现场录音在断网时也能生成初稿。\n\n出处 " + grouped[topic][0].url,
    sources: grouped[topic].map((hit) => hit.url),
  };
  return { draft, query };
}

test("native newsroom: sourced story, human publication, controlled handover, correction and emergency stop", async (t) => {
  const { guest, admin, editor, issue, freshCode } = await newsroom(t);
  const grant = {
    name: "选题助手",
    role: "writer",
    owner: "编辑部",
    days: 1,
    actions: ["create", "upload", "submit"],
    dailyLimit: 2,
  };
  await admin(clients, grant, 400);
  await admin(clients, { ...grant, code: code() }, 400);
  const writer = await issue(grant);
  const status = await writer.agent(statusPath);
  assert.equal(status.section, "news");
  assert.deepEqual(status.actions, grant.actions);
  assert.equal(status.quota.remaining, 2);
  assert.equal(status.counts.pending, 0);

  const { draft, query } = await pickStory(guest, status);
  const cover = await writer.agent(assets, png, 201);
  const story = await writer.agent(
    stories,
    { ...draft, cover: cover.url },
    201,
  );
  const path = submission(story);
  const review = humanReview(story);
  const live = publicArticle(story);
  const key = randomUUID();
  const submit = () =>
    writer.agent(path + "/submit", { version: story.version }, 200, { key });
  const pending = await submit();
  assert.equal(pending.status, "pending");
  assert.deepEqual(await submit(), pending);
  assert.equal((await writer.agent(statusPath)).quota.used, 1);
  const advice = {
    version: pending.version,
    decision: "approve",
    note: "出处可核对",
  };
  await writer.agent(path + "/review", advice, 403);
  await writer.agent(review, advice, 401);
  const assistant = await issue({
    name: "资料校对",
    role: "reviewer",
    days: 1,
    actions: ["review"],
    articleIds: [story.id],
    articleVersions: [pending.version],
  });
  assert.deepEqual((await assistant.agent(path)).sources, draft.sources);
  assert.equal(
    (await assistant.agent(path + "/review", advice)).status,
    "pending",
  );
  await assistant.agent(review, advice, 401);
  await guest(live, undefined, 404);
  await guest(cover.url, undefined, 404);
  assert.deepEqual((await guest(query)).items, []);

  const item = await editor(review);
  assert.deepEqual(item.sources, draft.sources);
  assert.equal(item.agentNotes[0].clientId, assistant.client.id);
  assert.equal(item.agentNotes[0].note, advice.note);
  assert.ok(Buffer.isBuffer(await editor(cover.url)));
  const publish = (version) => ({ version, decision: "approve" });
  const published = await editor(review, publish(item.version));
  const original = await guest(live);
  assert.equal(original.title, draft.title);
  assert.equal(original.cover, cover.url);
  assert.equal(original.commentsEnabled, false);
  assert.ok(!("agentNotes" in original) && !("sources" in original));
  assert.deepEqual(
    (await guest(query)).items.map((row) => row.id),
    [story.id],
  );
  await assistant.agent(path, undefined, 404);
  await writer.agent(path, { ...draft, version: published.version }, 403, {
    method: "PUT",
  });

  await admin(clients + "/" + writer.client.id + "/revoke", {});
  await writer.exchange(tokenPath, {}, 401);
  await writer.agent(statusPath, undefined, 401);
  await writer.agent(path + "/submit", { version: story.version }, 401, {
    key,
  });
  const replacement = await issue({
    ...grant,
    name: "维护助手",
    profileId: writer.client.profileId,
    actions: ["revise", "upload", "submit"],
  });
  const maintain = replacement.agent;
  const current = await maintain(path);
  assert.equal(current.profileId, writer.client.profileId);
  assert.equal(current.version, published.version);
  assert.equal((await maintain(statusPath)).quota.remaining, 1);
  const image = await maintain(assets, png, 201);
  const update = {
    ...draft,
    title: "离线字幕工具复测",
    body: "增加多人录音复测。\n\n![复测](" + image.url + ")",
  };
  const revision = await maintain(
    path,
    { ...update, version: current.version },
    200,
    { method: "PUT" },
  );
  const second = await maintain(path + "/submit", {
    version: revision.version,
  });
  assert.equal(second.hasPublishedVersion, true);
  assert.equal((await maintain(statusPath)).quota.remaining, 0);
  await assistant.agent(path, undefined, 404);
  await editor(review, publish(item.version), 409);
  assert.deepEqual(await guest(live), original);
  await guest(image.url, undefined, 404);
  assert.ok(Buffer.isBuffer(await guest(cover.url)));

  const stop = { scope: "all", reason: "紧急隔离" };
  await admin(freezePath, { ...stop, frozen: true });
  const isolated = await admin(clients);
  assert.equal(isolated.frozen, true);
  assert.equal(isolated.notifications.enabled, false);
  const { items: alerts } = await admin(eventsPath + "?alerts=1");
  assert.ok(alerts.some((event) => event.action === "freeze:all"));
  await maintain(statusPath, undefined, 401);
  await editor(review, publish(second.version), 409);
  assert.deepEqual(await guest(live), original);
  await admin(freezePath, { ...stop, frozen: false }, 400);
  assert.equal((await editor(review)).frozen, true);
  const warnings = await admin(eventsPath + "?alerts=1");
  assert.ok(
    warnings.items.some((event) => event.action === "alert:verification"),
  );
  await admin(freezePath, { ...stop, frozen: false, code: freshCode() });
  await replacement.exchange(tokenPath, {}, 401);
  await maintain(path, undefined, 401);
  const checked = await editor(review);
  assert.equal(checked.frozen, false);
  assert.equal(checked.body, update.body);
  assert.ok(Buffer.isBuffer(await editor(image.url)));
  await editor(review, publish(checked.version));
  const revised = await guest(live);
  assert.equal(revised.id, original.id);
  assert.equal(revised.author, original.author);
  assert.equal(revised.title, update.title);
  assert.equal(revised.body, update.body);
  assert.ok(Buffer.isBuffer(await guest(image.url)));
  await guest(cover.url, undefined, 404);
  assert.deepEqual(
    (await guest(query)).items.map((row) => row.id),
    [story.id],
  );

  // Recovery requires a fresh grant. Changing credentials cannot reset the day's budget.
  const resumed = await issue({ ...grant, profileId: writer.client.profileId });
  assert.equal((await resumed.agent(statusPath)).quota.remaining, 0);
  const extra = await resumed.agent(
    stories,
    { ...draft, title: "候选新稿" },
    201,
  );
  await resumed.agent(
    submission(extra) + "/submit",
    { version: extra.version },
    429,
  );
  await guest(publicArticle(extra), undefined, 404);
  assert.deepEqual(await guest(live), revised);
});
