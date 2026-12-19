import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { request } from "node:http";
import { test } from "node:test";
import { draft as humanDraft } from "./article-fixture.mjs";
import {
  site,
  origin,
  clients,
  stories,
  assets,
  capabilities,
  statusPath,
  tokenPath,
  eventsPath,
  freezePath,
  writerActions,
  grant,
  article,
  png,
  asset,
  submission,
  publicArticle,
  humanReview,
} from "./main-agent-fixture.mjs";

test("Agent API defaults off and an emergency shutdown preserves drafts and permits key revocation", async (t) => {
  const app = await site(t, "default");
  const { get, issue, call, create, start, revoke } = app;
  assert.deepEqual(await get("admin", clients), {
    enabled: false,
    items: [],
    frozen: false,
    alertCount: 0,
    notifications: { enabled: false, pending: 0, failed: 0 },
  });
  await issue({}, 403);
  await get(null, capabilities, 404);
  await start(true);
  const writer = await issue();
  const row = await create(writer);
  // A grant from before the change must retain its original audit text.
  app.db
    .prepare("UPDATE agent_clients SET reason=? WHERE id=?")
    .run("历史授权", writer.client.id);
  await start(false);
  const directory = await get("admin", clients);
  assert.equal(directory.enabled, false);
  assert.equal(directory.items.length, 1);
  assert.equal(directory.items[0].reason, "历史授权");
  for (const path of [
    capabilities,
    stories,
    submission(row),
    assets + "/a.png",
  ])
    await get(writer, path, 404);
  await call(writer, stories, article, 404);
  await call(writer, assets, png, 404);
  await call(writer.token, tokenPath, {}, 404);
  await get(writer, statusPath, 404);
  await issue({}, 403);
  assert.equal((await revoke(writer.client)).reason, "历史授权");
  await start(true);
  await get(writer, capabilities, 401);
  const replacement = await issue({ profileId: writer.client.profileId });
  assert.equal(replacement.client.reason, "");
  assert.equal((await get(replacement, submission(row))).body, article.body);
});

test("only administrators issue credentials, external profiles stay locked and tokens never enter member authentication or storage", async (t) => {
  const { get, call, issue, revoke, db } = await site(t);
  const admin = await get("admin", "/api/operations/session");
  const legacyReason = "legacy-reason-" + randomUUID();
  const writer = await issue({ reason: legacyReason });
  const { client, token, accessToken } = writer;
  assert.ok(/^apagt_[a-f0-9]{64}$/.test(token));
  assert.ok(/^apacc_[a-f0-9]{64}$/.test(accessToken));
  assert.equal(client.createdBy, admin.profileId);
  assert.equal(client.reason, "");
  assert.equal(
    Date.parse(client.expiresAt) - Date.parse(client.createdAt),
    86400000,
  );
  assert.equal(client.lastUsedAt, null);
  const revokePath = clients + "/" + client.id + "/revoke";
  for (const who of [
    null,
    "author",
    "editor",
    "robot",
    "audit",
    writer,
    token,
  ]) {
    const denied = who && who !== writer && who !== token ? 403 : 401;
    await get(who, clients, denied);
    await get(who, eventsPath, denied);
    await call(
      who,
      freezePath,
      { scope: "all", frozen: true, reason: "越权" },
      denied,
    );
    await call(who, clients, grant, denied);
    await call(who, revokePath, {}, denied);
  }
  for (const path of [
    "/api/profile/card",
    "/api/reviews",
    "/api/operations/session",
  ])
    for (const credential of [token, accessToken])
      await get(credential, path, 401);
  for (const who of [null, "admin", "robot", "audit"])
    await get(who, capabilities, 401);
  const identity = await get(writer, capabilities);
  assert.equal(identity.id, client.id);
  assert.equal(identity.profileId, client.profileId);
  assert.equal(identity.section, "news");
  assert.deepEqual(identity.actions.sort(), [...writerActions].sort());
  const directory = await get("admin", clients);
  const account = (
    await get("admin", "/api/operations/users?q=" + client.profileId)
  ).items[0];
  assert.equal(account.role, "agent-writer");
  assert.equal(account.editable, false);
  await call(
    "admin",
    "/api/operations/users/" + client.profileId,
    { role: "reviewer", version: account.version },
    403,
    { method: "PATCH" },
  );
  assert.ok(directory.items[0].lastUsedAt);
  assert.deepEqual(directory.items, [
    { ...client, lastUsedAt: directory.items[0].lastUsedAt },
  ]);
  await issue({ profileId: admin.profileId }, 404);
  await issue({ profileId: client.profileId }, 409);
  await call("admin", revokePath, { revokedBy: admin.profileId }, 400);
  const revoked = await call("admin", revokePath, { reason: legacyReason });
  assert.ok(revoked.revokedAt);
  assert.equal(revoked.revokedBy, admin.profileId);
  assert.equal(revoked.revokeReason, "");
  assert.equal((await get("admin", clients)).items[0].revokeReason, "");
  const audit = await get("admin", eventsPath + "?clientId=" + client.id);
  assert.deepEqual(
    audit.items
      .filter((e) => e.actorId)
      .map((e) => [e.action, e.actorId, e.reason]),
    [
      ["revoke", admin.profileId, ""],
      ["grant", admin.profileId, writerActions.join(",")],
    ],
  );
  await revoke(client, 409);
  await issue({ role: "reviewer", profileId: client.profileId }, 409);
  assert.ok(!db.serialize().includes(Buffer.from(token)));
  assert.ok(!db.serialize().includes(Buffer.from(accessToken)));
  assert.ok(!db.serialize().includes(Buffer.from(legacyReason)));
  const accountData = JSON.stringify([
    identity,
    revoked,
    await get("admin", clients),
    await get("admin", eventsPath),
    await get("admin", "/api/operations/events"),
  ]);
  assert.doesNotMatch(accountData, /ap(agt|acc)_|token_?hash|owner_?hash/i);
});

test("expired keys fail before receipt replay and an inactive author can be reassigned only once", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { get, issue, create, call } = await site(t);
  const first = await issue();
  const key = randomUUID();
  const story = await create(first, {}, { key });
  t.mock.timers.tick(86400001);
  await get(first, capabilities, 401);
  await call(first, stories, article, 401, { key });
  const next = { profileId: first.client.profileId };
  const attempts = await Promise.all([issue(next, null), issue(next, null)]);
  assert.deepEqual(attempts.sort(), [201, 409]);
  const list = await get("admin", clients);
  assert.equal(list.items.length, 2);
  assert.equal(list.items[0].profileId, story.profileId);
  assert.notEqual(list.items[0].id, first.client.id);
});

test("grant and request bounds, safe source URLs, pagination and idempotency are enforced independently per client", async (t) => {
  const { get, call, issue, create, start, revoke } = await site(t);
  for (const fields of [
    { name: " " },
    { name: "字".repeat(17) },
    { role: "publisher" },
    { days: 0 },
    { days: 366 },
    { days: 1.5 },
    { token: "provided-by-client" },
    { owner: " " },
    { owner: "长".repeat(41) },
    { dailyLimit: 0 },
    { dailyLimit: 101 },
    { dailyLimit: 3.1 },
    { actions: ["publish"] },
    { actions: ["withdraw"] },
    { actions: ["review"] },
    { actions: ["create", "create"] },
    { actions: "submit" },
    { role: "reviewer", actions: ["create"] },
    { role: "reviewer", actions: ["review"], articleIds: [] },
    { role: "reviewer", actions: ["review"], articleIds: [randomUUID()] },
    { articleIds: [randomUUID()], articleVersions: [1] },
  ])
    await issue(fields, 400);
  const writer = await issue();
  for (const key of [null, "", "invalid key", "a".repeat(97)])
    await call(writer, stories, article, 400, { key });
  for (const headers of [
    { Origin: "" },
    { Origin: "https://outside.test" },
    { "Sec-Fetch-Site": "cross-site" },
  ])
    await call(writer, stories, article, 403, { headers });
  await call(writer, stories, article, 415, {
    headers: { "Content-Type": "text/plain" },
  });
  for (const [path, body] of [
    [stories, article],
    [assets, png],
  ])
    await call(writer, path, body, 415, {
      headers: { "Content-Encoding": "gzip" },
    });
  await call(writer, stories, { ...article, body: "a".repeat(131072) }, 413);
  await call(writer, assets, png, 400, {
    headers: { "Content-Type": "image/jpeg" },
  });
  for (const fields of [
    { title: " " },
    { body: "" },
    { tag: "作品展示" },
    { section: "literacy" },
    { author: "编辑部" },
    { profileId: writer.client.profileId },
    { status: "published" },
    { sources: ["file:///tmp/sample"] },
    { sources: ["https://id:secret@example.test"] },
    { sources: ["http://example.test"] },
    { sources: Array(11).fill("https://example.test") },
    { cover: "https://outside.test/cover.png" },
  ])
    await call(writer, stories, { ...article, ...fields }, 400);
  for (const invalid of [
    "limit=101",
    "limit=0",
    "offset=-1",
    "status=approved",
  ])
    await get(writer, stories + "?" + invalid, 400);
  assert.equal((await get(writer, stories)).total, 0);
  const key = randomUUID();
  const created = await create(writer, {}, { key, replay: false });
  await start(true);
  assert.deepEqual(await create(writer, {}, { key, replay: true }), created);
  await call(writer, stories, { ...article, title: "改标题" }, 409, { key });
  await call(
    writer,
    submission(created) + "/submit",
    { version: created.version },
    409,
    { key },
  );
  const another = await issue({ name: "采编乙" });
  const independent = await create(another, {}, { key });
  assert.notEqual(independent.id, created.id);
  await create(writer, { title: "下一篇" });
  const page = await get(writer, stories + "?status=draft&limit=1&offset=1");
  assert.equal(page.total, 2);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].profileId, writer.client.profileId);
  await revoke(writer.client);
  await call(writer, stories, article, 401, { key });
  await get(writer, submission(created), 401);
});

test("writers and assistants read only their own or assigned submissions, counts, history and current attachments", async (t) => {
  const {
    call,
    get,
    issue,
    create,
    revise,
    review,
    submit,
    requestWithdrawal,
    assign,
    decide,
  } = await site(t);
  const writer = await issue(),
    other = await issue({ name: "采编乙" });
  const humanImage = await call("author", "/api/uploads", png, 201);
  const personal = await call(
    "author",
    "/api/articles",
    humanDraft("人工待审", { cover: humanImage.url }),
    201,
  );
  await revise(writer, personal, {}, 404);
  const draft = await create(writer);
  await requestWithdrawal(writer, draft, 409);
  await call(writer, submission(draft) + "/publish", { version: 1 }, 404);
  const row = await submit(writer, draft);
  assert.equal(row.status, "pending");
  await get(other, submission(row), 404);
  await submit(other, row, 404);
  await revise(other, row, {}, 404);
  await requestWithdrawal(other, row, 404);
  assert.equal((await get(other, stories)).total, 0);
  const empty = await get(other, statusPath);
  assert.deepEqual(empty.counts, {
    draft: 0,
    pending: 0,
    rejected: 0,
    published: 0,
  });
  assert.equal(empty.latestAt, null);
  await review(writer, row, "approve", 403);
  const outside = await submit(
    other,
    await create(other, { title: "未获指派" }),
  );
  const insider = await get("editor", "/api/reviews");
  assert.equal(insider.items.length, 3);
  assert.deepEqual(
    insider.items
      .filter((i) => i.agentOnly)
      .map((i) => i.id)
      .sort(),
    [row.id, outside.id].sort(),
  );
  await assign(draft, {}, 409);
  await assign(row, { articleVersions: [] }, 400);
  await assign(
    row,
    {
      articleIds: [row.id, row.id],
      articleVersions: [row.version, row.version],
    },
    400,
  );
  const reviewer = await assign(row);
  assert.deepEqual(reviewer.client.articleVersions, [row.version]);
  assert.deepEqual((await get(reviewer, capabilities)).actions, ["review"]);
  await get(reviewer, asset(humanImage), 404);
  for (const forbidden of [personal, outside]) {
    await get(reviewer, submission(forbidden), 404);
    await review(reviewer, forbidden, "approve", 404);
  }
  await call(reviewer, stories, article, 403);
  await call(reviewer, assets, png, 403);
  await revise(reviewer, draft, {}, 403);
  await submit(reviewer, draft, 403);
  const queue = await get(reviewer, stories + "?status=pending");
  assert.deepEqual(queue.items, [row]);
  assert.equal(queue.total, 1);
  const state = await get(reviewer, statusPath);
  assert.deepEqual(state.counts, {
    draft: 0,
    pending: 1,
    rejected: 0,
    published: 0,
  });
  assert.equal(state.latestAt, row.updatedAt);
  assert.doesNotMatch(
    JSON.stringify(state),
    /未获指派|人工待审|ap(agt|acc)_|owner_hash/,
  );
  const detail = await get(reviewer, submission(row));
  assert.equal(detail.body, article.body);
  assert.ok(detail.history.every((e) => e.version === row.version));
  for (const decision of ["approve", "reject"])
    await call(
      reviewer,
      submission(row) + "/review",
      { version: row.version, decision, note: " " },
      400,
    );
  const suggestion = await review(reviewer, row, "reject");
  assert.deepEqual(suggestion, row);
  assert.equal((await get(writer, submission(row))).note, null);
  const check = await get("editor", humanReview(row));
  assert.deepEqual(check.sources, article.sources);
  assert.equal(check.frozen, false);
  assert.equal(check.agentNotes.length, 1);
  const [note] = check.agentNotes;
  assert.deepEqual(note, {
    type: "review",
    decision: "reject",
    note: "补充来源",
    at: note.at,
    clientId: reviewer.client.id,
    version: row.version,
  });
  await decide(row, "reject");
  await get(reviewer, submission(row), 404);
  assert.equal((await get(reviewer, stories)).total, 0);
  assert.equal((await get(reviewer, statusPath)).counts.pending, 0);
  assert.equal((await get(writer, submission(row))).note, "请补充出处");
  await get(null, publicArticle(row), 404);
  assert.equal((await get("editor", humanReview(personal))).title, "人工待审");
});

test("human decisions, advisory review, client replacement and withdrawal requests keep the same public URL and history", async (t) => {
  const {
    call,
    get,
    issue,
    create,
    submit,
    review,
    revise,
    revoke,
    requestWithdrawal,
    assign,
    decide,
  } = await site(t);
  const previous = await issue();
  const draft = await create(previous);
  const path = submission(draft),
    live = publicArticle(draft),
    queue = humanReview(draft);
  assert.equal(draft.version, 1);
  assert.equal(draft.status, "draft");
  await get("editor", queue, 404);
  const initial = await submit(previous, draft);
  assert.equal(initial.version, 2);
  assert.deepEqual((await get("editor", queue)).sources, article.sources);
  await get(null, live, 404);
  const reason = "补充社区链接";
  const rejected = await call("editor", queue, {
    version: initial.version,
    decision: "reject",
    note: reason,
  });
  const returned = await get(previous, path);
  assert.equal(returned.status, "rejected");
  assert.equal(returned.note, reason);
  assert.equal(returned.version, rejected.version);
  const sources = ["https://example.org/project/docs"];
  const replacement = await revise(previous, returned, {
    title: "已补充出处",
    sources,
  });
  assert.equal(replacement.status, "draft");
  const pending = await submit(previous, replacement);
  const reviewer = await assign(pending);
  await review(reviewer, initial, "approve", 409);
  assert.deepEqual((await get(reviewer, path)).sources, sources);
  assert.deepEqual(await review(reviewer, pending), pending);
  await get(null, live, 404);
  assert.equal((await get("editor", queue)).agentNotes[0].decision, "approve");
  const approved = await decide(pending);
  assert.equal(approved.state, "published");
  const original = await get(null, live);
  assert.equal(original.title, replacement.title);
  assert.equal(original.profileId, previous.client.profileId);
  const feed = "/api/feed?section=news";
  const profile = "/api/profiles/" + original.profileId;
  assert.equal((await get(null, feed)).items[0].id, original.id);
  assert.equal((await get(null, profile)).articles[0].id, original.id);
  assert.doesNotMatch(
    JSON.stringify(original),
    /example\.org|补充社区链接|apagt_|history/,
  );
  const before = await get(previous, path);
  await revoke(previous.client);
  await revise(previous, approved, {}, 401);
  const next = await issue({
    name: "采编乙",
    profileId: previous.client.profileId,
  });
  assert.equal(next.client.profileId, previous.client.profileId);
  assert.notEqual(next.client.id, previous.client.id);
  assert.deepEqual(await get(next, path), before);
  assert.deepEqual(await get(null, live), original);
  const revision = await revise(next, approved, {
    title: "再次修订",
    body: "第二版正文",
  });
  assert.equal(revision.hasPublishedVersion, true);
  assert.deepEqual(await get(null, live), original);
  const resubmitted = await submit(next, revision);
  assert.deepEqual(await get(null, live), original);
  await get(reviewer, path, 404);
  for (const path of [feed, profile])
    assert.doesNotMatch(
      JSON.stringify(await get(null, path)),
      /再次修订|第二版正文/,
    );
  await revoke(reviewer.client);
  await review(reviewer, resubmitted, "approve", 401);
  const published = await call("editor", queue, {
    version: resubmitted.version,
    decision: "approve",
  });
  const changed = await get(null, live);
  assert.equal(changed.id, original.id);
  assert.equal(changed.createdAt, original.createdAt);
  assert.equal(changed.body, "第二版正文");
  const events = (
    await get("admin", "/api/operations/events?articleId=" + draft.id)
  ).items;
  assert.deepEqual(
    events.map((e) => [e.action, e.actorRole]),
    [
      ["approve", "reviewer"],
      ["approve", "reviewer"],
      ["reject", "reviewer"],
    ],
  );
  await call(
    next,
    path + "/withdraw",
    { version: published.version, note: "旧撤稿接口" },
    404,
  );
  await call(
    next,
    path + "/withdraw-request",
    { version: published.version, note: " " },
    400,
  );
  const requested = await requestWithdrawal(next, published);
  assert.equal(requested.status, "published");
  assert.equal(requested.hasPublishedVersion, true);
  assert.equal(requested.version, published.version);
  assert.deepEqual(await get(null, live), changed);
  assert.equal((await get(null, feed)).items[0].id, original.id);
  assert.equal((await get(null, profile)).articles[0].id, original.id);
  const adminDetail = await get(
    "admin",
    "/api/operations/articles/" + published.id,
  );
  const note = adminDetail.agentNotes.find(
    (n) => n.type === "withdraw-request",
  );
  assert.deepEqual(note, {
    type: "withdraw-request",
    decision: null,
    note: "撤下修订",
    at: note.at,
    version: published.version,
    clientId: next.client.id,
  });
  const history = (await get(next, path)).history;
  assert.deepEqual(
    history.map((e) => e.version).sort((a, b) => a - b),
    Array.from({ length: published.version }, (_, index) => index + 1),
  );
  assert.equal(
    history.find((e) => e.version === rejected.version).note,
    reason,
  );
});

test("corrections and cancellation invalidate review grants and stale approvals without withdrawing the live article", async (t) => {
  const {
    issue,
    create,
    submit,
    revise,
    call,
    get,
    review,
    cancel,
    assign,
    decide,
  } = await site(t);
  const writer = await issue({ dailyLimit: 5 });
  const old = await submit(writer, await create(writer));
  const reviewer = await assign(old);
  const key = randomUUID();
  await review(reviewer, old, "approve", 200, { key });
  const revision = await revise(writer, old, { title: "校正版" });
  await get("editor", humanReview(old), 404);
  await review(reviewer, old, "approve", 404);
  await review(reviewer, old, "approve", 404, { key });
  const fresh = await submit(writer, revision);
  await get(reviewer, submission(fresh), 404);
  await review(reviewer, fresh, "approve", 404);
  await decide(old, "approve", 409);
  await get(null, publicArticle(old), 404);
  const results = await Promise.all(
    ["admin", "editor"].map((who) =>
      call(
        who,
        humanReview(fresh),
        { version: fresh.version, decision: "approve" },
        null,
      ),
    ),
  );
  assert.deepEqual(results.sort(), [200, 409]);
  const current = await get(writer, submission(old));
  assert.equal(current.version, fresh.version + 1);
  assert.equal(current.history.filter((h) => h.action === "approve").length, 1);
  const original = await get(null, publicArticle(old));
  assert.equal(original.title, "校正版");
  await cancel(writer, current, 409);
  const pending = await submit(
    writer,
    await revise(writer, current, { title: "未审新稿" }),
  );
  const check = await assign(pending);
  const cancelled = await cancel(writer, pending);
  assert.equal(cancelled.version, pending.version + 1);
  assert.equal(cancelled.status, "draft");
  assert.equal(cancelled.hasPublishedVersion, true);
  assert.equal(cancelled.title, "未审新稿");
  assert.deepEqual(await get(null, publicArticle(old)), original);
  await get("editor", humanReview(old), 404);
  await get(check, submission(old), 404);
  await decide(pending, "approve", 409);
  const updated = await submit(writer, cancelled);
  await review(check, updated, "approve", 404);
  await decide(pending, "approve", 409);
  await decide(updated);
  assert.equal((await get(null, publicArticle(old))).title, "未审新稿");
});

test("the hourly article limit follows the author across clients without blocking retries or revisions", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { issue, create, call, revise, revoke, exchange } = await site(t);
  const writer = await issue();
  const key = randomUUID();
  const original = await create(writer, {}, { key });
  for (let i = 1; i < 5; i++) await create(writer, { title: "开源项目 " + i });
  await call(writer, stories, article, 429);
  assert.deepEqual(await create(writer, {}, { key, replay: true }), original);
  await revoke(writer.client);
  const next = await issue({ profileId: writer.client.profileId });
  await call(next, stories, article, 429);
  await revise(next, original, { title: "修正" });
  t.mock.timers.tick(3600001);
  await create(await exchange(next.token));
});

test("a grant revoked mid-upload cannot commit the asset and replacing the client does not reset the author's image quota", async (t) => {
  const { issue, revoke, call, db, url, incomingRequest } = await site(t);
  const first = await issue();
  const started = incomingRequest();
  const upload = request(url + assets, {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: "Bearer " + first.accessToken,
      "Content-Type": "image/png",
      "Content-Length": png.length,
      "Idempotency-Key": randomUUID(),
    },
  });
  const response = once(upload, "response");
  upload.write(png.subarray(0, 4));
  await started;
  // The initial check ran, but the upload is still missing the final bytes.
  assert.ok(
    db
      .prepare("SELECT last_used_at FROM agent_clients WHERE id=?")
      .pluck()
      .get(first.client.id),
  );
  await revoke(first.client);
  upload.end(png.subarray(4));
  const [result] = await response;
  result.resume();
  assert.equal(result.statusCode, 401);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_receipts").pluck().get(),
    0,
  );
  const next = await issue({ profileId: first.client.profileId });
  for (let i = 0; i < 20; i++) await call(next, assets, png, 201);
  await revoke(next.client);
  const replacement = await issue({ profileId: first.client.profileId });
  await call(replacement, assets, png, 429);
});

test("private uploads follow ownership and version-specific assignments and only public feed changes notify subscribers", async (t) => {
  const {
    issue,
    call,
    get,
    create,
    submit,
    review,
    revise,
    requestWithdrawal,
    url,
    endStreams,
    revoke,
    assign,
    decide,
    cancel,
  } = await site(t);
  const writer = await issue(),
    other = await issue({ name: "采编乙" });
  const events = await fetch(url + "/api/feed/events?section=news", {
    signal: AbortSignal.timeout(10000),
  });
  const uploadKey = randomUUID();
  const cover = await call(writer, assets, png, 201, { key: uploadKey });
  assert.deepEqual(
    await call(writer, assets, png, 201, { key: uploadKey, replay: true }),
    cover,
  );
  await call(writer, assets, Buffer.from("abc"), 400);
  await call(writer, assets, png.subarray(0, 16), 400);
  const clean = await get(writer, asset(cover));
  assert.ok(Buffer.isBuffer(clean) && clean.length > 16);
  await get(other, asset(cover), 404);
  await call(other, stories, { ...article, cover: cover.url }, 400);
  await call(
    other,
    stories,
    { ...article, body: "![不属于当前作者](" + cover.url + ")" },
    400,
  );
  const draft = await create(writer, { cover: cover.url });
  await get(null, cover.url, 404);
  await get("editor", cover.url, 404);
  const sent = await submit(writer, draft);
  const reviewer = await assign(sent);
  const hiddenImage = await call(other, assets, png, 201);
  await submit(
    other,
    await create(other, { title: "另一篇待审", cover: hiddenImage.url }),
  );
  await get(reviewer, asset(hiddenImage), 404);
  assert.deepEqual(await get("editor", cover.url), clean);
  assert.deepEqual(await get(reviewer, asset(cover)), clean);
  await review(reviewer, sent, "reject");
  assert.deepEqual(await get(reviewer, asset(cover)), clean);
  const returned = await decide(sent, "reject");
  await get(reviewer, asset(cover), 404);
  await get("editor", cover.url, 404);
  await revoke(writer.client);
  await get(writer, asset(cover), 401);
  const next = await issue({
    name: "采编丙",
    profileId: writer.client.profileId,
    dailyLimit: 5,
  });
  assert.deepEqual(await get(next, asset(cover)), clean);
  const pending = await submit(
    next,
    await revise(next, returned, { cover: cover.url }),
  );
  await get(reviewer, asset(cover), 404);
  const fresh = await assign(pending);
  const key = randomUUID();
  const advice = await review(fresh, pending, "approve", 200, { key });
  assert.deepEqual(
    await review(fresh, pending, "approve", 200, { key, replay: true }),
    advice,
  );
  assert.equal(
    (await get("editor", humanReview(pending))).agentNotes.length,
    1,
  );
  await get(null, cover.url, 404);
  const live = await decide(pending);
  assert.deepEqual(await get(null, cover.url), clean);
  const image = await call(next, assets, png, 201);
  const correction = await revise(next, live, {
    body: "新版\n\n![配图](" + image.url + ")",
  });
  const second = await submit(next, correction);
  const assistant = await assign(second);
  await get(null, image.url, 404);
  assert.deepEqual(await get(assistant, asset(image)), clean);
  await get(assistant, asset(cover), 404);
  const cancelled = await cancel(next, second);
  await get(assistant, asset(image), 404);
  await get("editor", image.url, 404);
  await get(null, image.url, 404);
  assert.deepEqual(await get(next, asset(image)), clean);
  assert.deepEqual(await get(null, cover.url), clean);
  const published = await decide(await submit(next, cancelled));
  await revoke(fresh.client);
  await review(fresh, pending, "approve", 401, { key });
  await get(null, cover.url, 404);
  assert.deepEqual(await get(null, image.url), clean);
  const withdrawKey = randomUUID();
  const requested = await requestWithdrawal(next, published, 200, {
    key: withdrawKey,
  });
  assert.deepEqual(
    await requestWithdrawal(next, published, 200, {
      key: withdrawKey,
      replay: true,
    }),
    requested,
  );
  assert.deepEqual(await get(null, image.url), clean);
  endStreams();
  assert.deepEqual(
    (await events.text()).split("\n").filter((s) => s.startsWith("data:")),
    Array(2).fill("data: changed"),
  );
});

test("admins can find withdrawal requests for the live copy across revisions and handovers without reopening historical requests", async (t) => {
  const {
    get,
    call,
    issue,
    create,
    revise,
    submit,
    decide,
    requestWithdrawal,
    revoke,
  } = await site(t);
  const writer = await issue({ dailyLimit: 6 });
  const live = await decide(await submit(writer, await create(writer)));
  const other = await decide(
    await submit(
      writer,
      await create(writer, {
        title: "另一篇正常文章",
        body: "与撤稿申请无关的新闻",
      }),
    ),
  );
  const articles = "/api/operations/articles";
  const path = articles + "/" + live.id;
  const filter = articles + "?status=withdraw_requested";
  const requests = (query = "") => get("admin", filter + query);
  assert.equal((await requests()).total, 0);
  const key = randomUUID();
  await requestWithdrawal(writer, live, 200, { key });
  await requestWithdrawal(writer, live, 200, { key, replay: true });
  await requestWithdrawal(writer, live, 409);
  const found = await requests("&section=news&q=" + live.id + "&limit=1");
  assert.equal(found.total, 1);
  assert.equal(found.items[0].status, "published");
  assert.equal(found.items[0].withdrawalRequested, true);
  assert.equal(found.items[0].id, live.id);
  assert.equal((await requests("&q=" + other.id)).total, 0);
  assert.equal((await requests("&section=literacy")).total, 0);
  assert.deepEqual(await requests("&offset=1"), { items: [], total: 1 });
  await get("editor", filter, 403);
  const safe = await get("editor", path);
  assert.equal(safe.withdrawalRequested, false);
  assert.deepEqual(safe.agentNotes, []);
  assert.equal(
    (await get("editor", articles + "?q=" + live.id)).items[0]
      .withdrawalRequested,
    false,
  );
  assert.ok(!("withdrawalRequested" in (await get(null, publicArticle(live)))));

  await revoke(writer.client);
  const next = await issue({
    profileId: writer.client.profileId,
    dailyLimit: 6,
  });
  const proposal = await submit(
    next,
    await revise(next, live, { title: "改稿", body: "补充了数据" }),
  );
  assert.equal((await requests()).items[0].hasProposal, true);
  const rejected = await decide(proposal, "reject");
  assert.equal((await requests()).total, 1);
  const fresh = await decide(
    await submit(next, await revise(next, rejected, { body: "核实后的数据" })),
  );
  assert.equal((await requests()).total, 0);
  assert.equal((await get("admin", path)).agentNotes[0].historical, true);

  await requestWithdrawal(next, fresh);
  const down = await call("admin", path, {
    version: fresh.version,
    action: "take_down",
    reason: "授权已到期",
  });
  assert.equal(down.withdrawalRequested, false);
  assert.equal((await requests()).total, 0);
  const restored = await call("admin", path, {
    version: down.version,
    action: "restore",
    reason: "取得新授权",
  });
  assert.equal((await requests()).total, 0);
  await requestWithdrawal(next, restored);
  assert.equal((await requests()).total, 1);
  const notes = (await get("admin", path)).agentNotes;
  assert.deepEqual(
    notes.map((note) => [note.version, !!note.historical]),
    [
      [restored.version, false],
      [fresh.version, true],
      [live.version, true],
    ],
  );
});

test("an administrative takedown cannot be bypassed by an Agent writer or reviewer", async (t) => {
  const {
    call,
    get,
    issue,
    create,
    submit,
    review,
    revise,
    requestWithdrawal,
    decide,
    assign,
  } = await site(t);
  const writer = await issue();
  const live = await decide(await submit(writer, await create(writer)));
  const pending = await submit(
    writer,
    await revise(writer, live, { title: "保留待审" }),
  );
  const path = "/api/operations/articles/" + pending.id;
  const reviewer = await assign(pending);
  const held = await call("admin", path, {
    version: pending.version,
    action: "take_down",
    reason: "核对授权",
  });
  for (const actor of [writer, reviewer]) {
    await get(actor, submission(held), 404);
    assert.equal((await get(actor, stories)).total, 0);
  }
  await revise(writer, held, {}, 404);
  await requestWithdrawal(writer, held, 404);
  await review(reviewer, held, "approve", 404);
  await get(null, publicArticle(held), 404);
  const restored = await call("admin", path, {
    version: held.version,
    action: "restore",
    reason: "已核对",
  });
  assert.equal((await get(null, publicArticle(held))).title, live.title);
  await review(reviewer, pending, "approve", 404);
  await get(reviewer, submission(held), 404);
  const replacement = await assign(restored);
  const stillPending = await get(replacement, submission(held));
  assert.equal(stillPending.version, restored.version);
  assert.equal(stillPending.title, pending.title);
  await review(replacement, stillPending);
  // Moderation bumped the version. No pre-takedown approval seal can be reused.
  await decide(stillPending, "approve", 409);
  const returned = await decide(stillPending, "reject");
  const resubmitted = await submit(
    writer,
    await revise(writer, returned, { title: pending.title }),
  );
  await decide(resubmitted);
  assert.equal((await get(null, publicArticle(live))).title, pending.title);
});
