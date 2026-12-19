import assert from "node:assert/strict";
import test from "node:test";
import { draft } from "./article-fixture.mjs";
import { newsroom } from "./native-newsroom-fixture.mjs";

const ops = "/api/operations";
const session = ops + "/session";
const users = ops + "/users";
const events = ops + "/events";
const articles = ops + "/articles";
const reviews = "/api/reviews";

test("real member sessions enforce the operations matrix even for identical nicknames, revoked grants and expired cookies", async (t) => {
  const { admin, author, reader, reviewer, write, assign } = await newsroom(t);
  const get = (who, path, status = 200) =>
    write(who, path, "GET", undefined, status);
  const owner = await get(admin, session);
  assert.equal(owner.owner, true);
  const { profile: namesake } = await write(reader, "/api/profile", "PUT", {
    nickname: owner.nickname,
    bio: "私人介绍",
    bioVisible: false,
    plate: "IATE",
    plateVisible: false,
  });
  const { items, total } = await get(
    admin,
    users + "?q=" + encodeURIComponent(owner.nickname),
  );
  assert.equal(total, 2);
  const lookup = (id) => items.find((row) => row.id === id);
  assert.deepEqual(lookup(owner.profileId), {
    id: owner.profileId,
    nickname: owner.nickname,
    role: "admin",
    version: 0,
    editable: false,
  });
  assert.deepEqual(lookup(namesake.id), {
    id: namesake.id,
    nickname: owner.nickname,
    role: "author",
    version: 0,
    editable: true,
  });
  for (const query of [
    "reader@example.test",
    "私人介绍",
    reader["X-AidaPass-Account"],
  ]) {
    assert.equal(
      (await get(admin, users + "?q=" + encodeURIComponent(query))).total,
      0,
    );
  }
  const row = await write(
    author,
    "/api/articles",
    "POST",
    draft("独立审核"),
    201,
  );
  const decision = { decision: "approve", version: row.version };
  const route = reviews + "/" + row.id;
  const rolePath = users + "/" + namesake.id;
  const grant = { role: "reviewer", version: 0, reason: "需要审核权限" };
  const restrict = async (who, status) => {
    for (const path of [
      session,
      users,
      articles,
      events,
      reviews,
      route,
      ops + "/agents",
      ops + "/agents/events",
      ops + "/sample-visibility",
    ])
      await get(who, path, status);
    await write(who, route, "POST", decision, status);
    await write(who, rolePath, "PATCH", grant, status);
    await write(
      who,
      ops + "/sample-visibility",
      "PATCH",
      { enabled: true, version: 0 },
      status,
    );
    await write(
      who,
      ops + "/agents/freeze",
      "POST",
      { scope: "all", frozen: true, reason: "停止采编" },
      status,
    );
  };
  await restrict({}, 401);
  await restrict({ Cookie: admin.Cookie }, 401);
  await restrict({ ...reader, Cookie: admin.Cookie }, 401);
  await restrict(reader, 403);
  await restrict(author, 403);
  assert.equal((await get(admin, events)).total, 0);
  const editor = await assign("reviewer", 0);
  assert.deepEqual(await get(reviewer, session), {
    profileId: editor.id,
    nickname: editor.nickname,
    role: "reviewer",
  });
  assert.equal((await get(reviewer, route)).id, row.id);
  for (const path of [
    users,
    ops + "/agents",
    ops + "/agents/events",
    ops + "/sample-visibility",
    events + "?kind=role",
    events + "?kind=samples",
    events + "?kind=moderation",
  ])
    await get(reviewer, path, 403);
  await write(reviewer, rolePath, "PATCH", grant, 403);
  await assign("creator", 1);
  await restrict(reviewer, 403);
  assert.equal(
    (await get(reviewer, "/api/profile/card")).articleRole,
    "creator",
  );
  assert.equal((await get(admin, route)).version, row.version);
  const log = await get(admin, events + "?kind=role&q=" + editor.id);
  assert.equal(log.total, 2);
  assert.ok(log.items.every((event) => event.reason === ""));
  assert.deepEqual(
    log.items.map((e) => [
      e.actorId,
      e.targetId,
      e.version,
      e.fromRole,
      e.toRole,
    ]),
    [
      [owner.profileId, editor.id, 2, "reviewer", "creator"],
      [owner.profileId, editor.id, 1, "author", "reviewer"],
    ],
  );
  assert.equal((await get(admin, ops + "/sample-visibility")).enabled, false);
  assert.equal((await get(admin, ops + "/agents")).frozen, false);
  // Owner sessions expire after 12 hours. A regular session remains valid.
  const later = Date.now() + 13 * 3600000;
  t.mock.method(Date, "now", () => later);
  await restrict(admin, 401);
  assert.equal((await get(author, "/api/profile/card")).articleRole, "author");
});

test("concurrent reviews produce one event that survives role changes, moderation and manuscript erasure", async (t) => {
  const { admin, author, reader, reviewer, write, request, assign } =
    await newsroom(t);
  const get = (who, path, status = 200) =>
    write(who, path, "GET", undefined, status);
  const owner = await get(admin, session);
  const editor = await assign("reviewer", 0);
  const { profile: peer } = await get(reader, "/api/profile/card");
  await write(admin, users + "/" + peer.id, "PATCH", {
    version: 0,
    role: "reviewer",
    reason: "双人审核",
  });
  const story = await write(
    author,
    "/api/articles",
    "POST",
    draft("限定稿件标题"),
    201,
  );
  const review = reviews + "/" + story.id;
  const log = events + "?articleId=" + story.id;
  const article = articles + "/" + story.id;
  const op = (item, action, reason, status = 200) =>
    write(
      admin,
      article,
      "POST",
      { version: item.version, action, reason },
      status,
    );
  const candidates = [
    [reviewer, editor, "一审核实"],
    [reader, peer, "二审核实"],
  ];
  const decisions = await Promise.all(
    candidates.map(async ([who, person, note]) => {
      const current = await get(who, review);
      return { who, person, note, version: current.version };
    }),
  );
  const results = await Promise.all(
    decisions.map(async ({ who, note, version }) => {
      const res = await request(who, review, "POST", {
        decision: "approve",
        version,
        note,
      });
      return { status: res.status, body: await res.json() };
    }),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results.findIndex((r) => r.status === 200);
  const { person, note } = decisions[winner];
  const live = results[winner].body;
  const before = await get(admin, log);
  assert.equal(before.total, 1);
  const [approved] = before.items;
  assert.deepEqual(approved, {
    id: approved.id,
    at: approved.at,
    kind: "review",
    action: "approve",
    actor: person.nickname,
    actorId: person.id,
    actorRole: "reviewer",
    target: story.title,
    targetId: story.id,
    version: live.version,
    reason: note,
    fromRole: null,
    toRole: null,
  });
  for (const q of [story.title, story.author, story.profileId, story.id]) {
    const query = "?q=" + encodeURIComponent(q);
    assert.deepEqual(
      (await get(reader, articles + query)).items.map((i) => i.id),
      [story.id],
    );
    assert.deepEqual(await get(reader, events + query), before);
  }
  assert.deepEqual(await get(reader, events + "?q=" + person.id), before);
  const removal = {
    version: live.version,
    action: "take_down",
    reason: "核实来源",
  };
  await write(reader, article, "POST", removal, 403);
  await op(live, "take_down", "   ", 400);
  const held = await op(live, "take_down", "  需要复核  ");
  await get(reader, article, 404);
  await get(reader, articles + "?status=taken_down", 403);
  assert.equal((await get(admin, article)).reason, "需要复核");
  await op(live, "restore", "过期版本", 409);
  const restored = await op(held, "restore", "复核完成");
  assert.equal((await get(reader, article)).status, "published");
  // A role change affects access now, not the role recorded for a past action.
  await write(admin, users + "/" + person.id, "PATCH", {
    version: 1,
    role: "author",
    reason: "轮班结束",
  });
  const observer = decisions[1 - winner].who;
  await get(decisions[winner].who, log, 403);
  assert.deepEqual(await get(observer, log), before);
  const full = await get(admin, log);
  assert.equal(full.total, 3);
  assert.deepEqual(
    full.items.map((e) => [e.action, e.version, e.reason]),
    [
      ["restore", restored.version, "复核完成"],
      ["take_down", held.version, "需要复核"],
      ["approve", live.version, note],
    ],
  );
  for (const e of full.items) {
    assert.equal(e.targetId, story.id);
    assert.equal(e.target, story.title);
    assert.equal(new Date(e.at).toISOString(), e.at);
    if (e.kind === "moderation") {
      assert.equal(e.actorId, owner.profileId);
      assert.equal(e.actorRole, "admin");
    }
  }
  const filtered = await get(admin, log + "&kind=moderation&limit=1&offset=1");
  assert.deepEqual(filtered, { total: 2, items: [full.items[1]] });
  const own = "/api/profile/articles/" + story.id;
  const trash = await write(author, own, "PATCH", {
    action: "trash",
    version: restored.version,
  });
  await write(author, own, "DELETE", { version: trash.version });
  const remaining = await get(admin, log);
  assert.deepEqual(
    remaining.items,
    full.items.map((e) => ({ ...e, target: story.id, reason: null })),
  );
  assert.equal(
    (await get(admin, events + "?q=" + encodeURIComponent(story.title))).total,
    0,
  );
  assert.deepEqual(await get(observer, log), {
    total: 1,
    items: [remaining.items[2]],
  });
});

test("unavailable audit storage rolls back native review and moderation writes and permits a manual retry", async (t) => {
  const { db, admin, reviewer, author, assign, write } = await newsroom(t);
  await assign("reviewer", 0);
  const row = await write(
    author,
    "/api/articles",
    "POST",
    draft("事务完整性"),
    201,
  );
  const publicUrl = "/api/articles/" + row.id;
  const op = articles + "/" + row.id;
  const log = events + "?articleId=" + row.id;
  const get = (who, path, status = 200) =>
    write(who, path, "GET", undefined, status);
  t.mock.method(console, "error", () => {});
  async function failOnce(who, path, body, count) {
    db.exec(`CREATE TEMP TRIGGER stop_audit BEFORE INSERT ON article_history
      BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`);
    const result = await write(who, path, "POST", body, 500);
    db.exec("DROP TRIGGER stop_audit");
    assert.doesNotMatch(
      JSON.stringify(result),
      /audit unavailable|SQLITE|article_history/,
    );
    assert.equal((await get(admin, log)).total, count);
  }
  const route = reviews + "/" + row.id;
  const approve = { decision: "approve", version: row.version };
  await failOnce(
    reviewer,
    route,
    {
      decision: "reject",
      version: row.version,
      note: "核实出处",
    },
    0,
  );
  assert.equal((await get(reviewer, route)).reviewNote, null);
  await failOnce(reviewer, route, approve, 0);
  await get({}, publicUrl, 404);
  assert.equal((await get(reviewer, route)).version, row.version);
  const live = await write(reviewer, route, "POST", approve);
  const down = {
    version: live.version,
    action: "take_down",
    reason: "暂时移除",
  };
  await failOnce(admin, op, down, 1);
  assert.equal((await get({}, publicUrl)).title, row.title);
  const held = await write(admin, op, "POST", down);
  const restore = {
    version: held.version,
    action: "restore",
    reason: "审核确认",
  };
  await failOnce(admin, op, restore, 2);
  await get({}, publicUrl, 404);
  assert.equal((await get(admin, op)).status, "taken_down");
  await write(admin, op, "POST", restore);
  assert.equal((await get({}, publicUrl)).title, row.title);
  assert.equal((await get(admin, log)).total, 3);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});
