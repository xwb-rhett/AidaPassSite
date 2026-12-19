import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { base, draft, setup } from "./article-fixture.mjs";

const session = "/operations/session";
const users = "/operations/users";
const articles = "/operations/articles";
const events = "/operations/events";
const visibility = "/operations/sample-visibility";

async function operations(t) {
  const fixture = await setup(t);
  const { call } = fixture;
  const profile = async (who, nickname, fields = {}) =>
    (await call(who, "/profile", { nickname, ...fields }, "PUT")).profile;
  const assign = (user, role, status = 200) =>
    call(
      "admin",
      users + "/" + user.id,
      { version: user.version, role },
      "PATCH",
      status,
    );
  const moderate = (row, action, reason, status = 200) =>
    call(
      "admin",
      articles + "/" + row.id,
      { version: row.version, action, reason },
      "POST",
      status,
    );
  return { ...fixture, profile, assign, moderate };
}

test("all operations routes require a verified human operator and enforce privileges per action", async (t) => {
  const { publish, get, call, url, profile } = await operations(t);
  const row = await publish("writer", draft("作品", base));
  const path = articles + "/" + row.id;
  const target = users + "/" + row.profileId;
  const removal = { action: "take_down", reason: "核实", version: row.version };
  const grant = { role: "reviewer", version: 0 };
  for (const who of [null, "writer", "creator", "robot", "audit", "editor"]) {
    const denied = who ? 403 : 401;
    if (who !== "editor") {
      for (const read of [session, articles, path, events])
        await get(read, who, denied);
    }
    await get(users, who, denied);
    await get(visibility, who, denied);
    await call(who, visibility, { enabled: true, version: 0 }, "PATCH", denied);
    await call(who, target, grant, "PATCH", denied);
    await call(who, path, removal, "POST", denied);
  }
  const editor = await profile("editor", "审核员");
  assert.deepEqual(await get(session, "editor"), {
    profileId: editor.id,
    nickname: editor.nickname,
    role: "reviewer",
  });
  assert.equal((await get(path, "editor")).status, "published");
  for (const read of [
    articles + "?status=taken_down",
    events + "?kind=moderation",
    events + "?kind=role",
    events + "?kind=samples",
  ])
    await get(read, "editor", 403);
  const staleAccount = await fetch(url + "/api" + session, {
    headers: { Authorization: "Bearer admin", "X-AidaPass-Account": "writer" },
  });
  assert.equal(staleAccount.status, 401);
  const crossSite = await fetch(url + "/api" + target, {
    method: "PATCH",
    headers: {
      Origin: "https://elsewhere.test",
      Authorization: "Bearer admin",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(grant),
  });
  assert.equal(crossSite.status, 403);
  assert.equal((await get(events, "admin")).total, 0);
});

test("only versioned changes to sample visibility produce administrator audit entries", async (t) => {
  const { get, call, profile, db } = await operations(t);
  const admin = await profile("admin", "站点管理员");
  const read = () => get(visibility, "admin");
  const patch = (body, status) =>
    call("admin", visibility, body, "PATCH", status);
  const initial = { enabled: false, version: 0 };
  assert.deepEqual(await read(), initial);
  for (const invalid of [
    {},
    { enabled: true },
    { version: 0 },
    { enabled: 1, version: 0 },
    { enabled: "false", version: 0 },
    { enabled: true, version: "0" },
    { enabled: true, version: -1 },
    { enabled: true, version: 0.5 },
    { enabled: true, version: Number.MAX_SAFE_INTEGER + 1 },
    { enabled: true, version: 0, section: "news" },
  ])
    await patch(invalid, 400);
  assert.deepEqual(await patch(initial), initial);
  const show = { enabled: true, version: 0 };
  const results = await Promise.all([patch(show, null), patch(show, null)]);
  assert.deepEqual(results.sort(), [200, 409]);
  const on = { enabled: true, version: 1 };
  await patch(initial, 409);
  assert.deepEqual(await read(), on);
  assert.deepEqual(await patch(on), on);
  assert.deepEqual(await patch({ ...on, enabled: false }), {
    enabled: false,
    version: 2,
  });

  // Simultaneous timestamps must not reverse the history of a setting.
  db.exec(`UPDATE sample_visibility_history
    SET at=(SELECT at FROM sample_visibility_history WHERE version=1)
    WHERE version=2`);
  const log = await get(events + "?kind=samples", "admin");
  assert.equal(log.total, 2);
  assert.deepEqual(
    log.items.map((event) => event.version),
    [2, 1],
  );
  assert.deepEqual(await get(events, "admin"), log);
  assert.equal((await get(events, "editor")).total, 0);
  assert.equal(
    (await get(events + "?articleId=sample-visibility", "admin")).total,
    0,
  );
  for (const [index, event] of log.items.entries()) {
    assert.deepEqual(event, {
      id: event.id,
      kind: "samples",
      action: index === 0 ? "hide_samples" : "show_samples",
      actorId: admin.id,
      actor: admin.nickname,
      actorRole: "admin",
      targetId: "sample-visibility",
      target: "排版样稿",
      version: 2 - index,
      at: event.at,
      reason: null,
      fromRole: null,
      toRole: null,
    });
    assert.equal(new Date(event.at).toISOString(), event.at);
  }
});

test("sample visibility changes invalidate both public feeds", async (t) => {
  const { url, call } = await operations(t);
  const streams = [];
  for (const section of ["news", "literacy"]) {
    const response = await fetch(url + "/api/feed/events?section=" + section, {
      signal: AbortSignal.timeout(8000),
    });
    const reader = response.body.getReader();
    assert.match(
      new TextDecoder().decode((await reader.read()).value),
      /connected/,
    );
    streams.push(reader);
  }
  for (const [version, enabled] of [true, false].entries()) {
    await call("admin", visibility, { enabled, version }, "PATCH");
    for (const reader of streams)
      assert.equal(
        new TextDecoder().decode((await reader.read()).value),
        "data: changed\n\n",
      );
  }
  for (const reader of streams) await reader.cancel();
});

test("the directory discloses only operational fields and protects configured identities, self and privileged roles", async (t) => {
  const { get, profile, assign, db } = await operations(t);
  const subject = await profile("member", "同名", {
    bio: "未公开资料",
    bioVisible: false,
    plate: "IATE",
  });
  assert.equal((await get("/profile/card", "unregistered")).profile, null);
  for (const who of ["admin", "editor", "creator", "locked"])
    await profile(who, who === "locked" ? "同名" : "账号" + who);
  // Pre-existing WorkBuddy machines remain listed but cannot update a profile.
  for (const who of ["robot", "audit"])
    db.prepare(
      "INSERT INTO profiles(id,owner_hash,nickname) VALUES(?,?,?)",
    ).run(who, createHash("sha256").update(who).digest("hex"), "账号" + who);
  const list = await get(users, "admin");
  assert.equal(list.total, 7);
  const editable = {
    id: subject.id,
    nickname: "同名",
    role: "author",
    version: 0,
    editable: true,
  };
  assert.deepEqual(
    list.items.filter((i) => i.editable),
    [editable],
  );
  for (const user of list.items) {
    assert.deepEqual(Object.keys(user).sort(), Object.keys(editable).sort());
    if (!user.editable)
      await assign(user, user.role === "author" ? "reviewer" : "author", 403);
  }
  const query = users + "?q=" + encodeURIComponent("同名") + "&limit=1";
  const first = await get(query, "admin");
  const next = await get(query + "&offset=1", "admin");
  assert.equal(first.total, 2);
  assert.equal(first.items.length, 1);
  assert.notEqual(first.items[0].id, next.items[0].id);
  assert.deepEqual((await get(users + "?q=" + subject.id, "admin")).items, [
    editable,
  ]);
  assert.deepEqual(
    (await get(users + "?role=agent-reviewer", "admin")).items.map(
      (i) => i.role,
    ),
    ["agent-reviewer"],
  );
  for (const role of ["admin", "agent-writer", "agent-reviewer"])
    await assign(editable, role, 403);
  for (const version of [undefined, -1, 0.5, "0"])
    await assign({ ...editable, version }, "creator", 400);
  await assign(editable, "author", 409);
  await assign({ ...editable, id: "missing" }, "creator", 404);
  assert.equal((await get(events, "admin")).total, 0);
});

test("role changes take effect on the next request with the same token, including review and attachment access", async (t) => {
  const { profile, publish, upload, assign, review, get } = await operations(t);
  const admin = await profile("admin", "管理员甲");
  const author = await profile("member", "轮班审核");
  const own = await publish("member", draft("自己的文章"));
  const cover = await upload("writer");
  const row = await publish("writer", draft("需审核", { cover }));
  const path = "/reviews/" + row.id;
  await get(path, "member", 403);
  await get(cover, "member", 404);
  const edit = await assign({ ...author, version: 0 }, "reviewer");
  assert.equal(edit.version, 1);
  assert.equal((await get(session, "member")).role, "reviewer");
  assert.equal((await get("/profile/card", "member")).articleRole, "reviewer");
  assert.deepEqual(await get(path, "member"), {
    ...row,
    agentNotes: [],
    sources: [],
    frozen: false,
  });
  await get(cover, "member");
  await review("member", own, "approve", undefined, 403);
  await assign({ ...author, version: 0 }, "creator", 409);
  const changes = await Promise.all(
    ["author", "creator"].map((role) => assign(edit, role, null)),
  );
  assert.deepEqual(changes.sort(), [200, 409]);
  for (const read of [session, events, articles, "/reviews", path])
    await get(read, "member", 403);
  await get(cover, "member", 404);
  await review("member", row, "approve", undefined, 403);
  const log = await get(events + "?kind=role&q=" + author.id, "admin");
  assert.equal(log.total, 2);
  const [revoke, grant] = log.items;
  assert.equal(revoke.version, 2);
  assert.equal(revoke.reason, "");
  assert.equal(revoke.fromRole, "reviewer");
  assert.equal(
    revoke.toRole,
    (await get("/profile/card", "member")).articleRole,
  );
  assert.deepEqual(grant, {
    id: grant.id,
    kind: "role",
    action: "set_role",
    actorId: admin.id,
    actor: admin.nickname,
    actorRole: "admin",
    targetId: author.id,
    target: author.nickname,
    version: 1,
    at: grant.at,
    reason: "",
    fromRole: "author",
    toRole: "reviewer",
  });
  assert.equal(new Date(grant.at).toISOString(), grant.at);
  assert.equal((await get(events, "editor")).total, 0);
});

test("competing human decisions produce only one audit entry and deleted submissions leave no manuscript or reason in the log", async (t) => {
  const { profile, publish, review, get, change, call } = await operations(t);
  const editor = await profile("editor", "编辑甲");
  const second = await profile("second", "编辑乙");
  const row = await publish("writer", draft("普通投稿"));
  const log = events + "?articleId=" + row.id;
  const decisions = await Promise.all([
    review("editor", row, "approve", "核实通过", null),
    review("second", row, "reject", "缺少来源", null),
  ]);
  const accepted = decisions[0] === 200;
  assert.deepEqual(decisions.sort(), [200, 409]);
  const winner = accepted ? editor : second;
  const result = await get(log, "admin");
  assert.equal(result.total, 1);
  assert.deepEqual(await get(log, "editor"), result);
  const [entry] = result.items;
  assert.equal(entry.kind, "review");
  assert.equal(entry.actorId, winner.id);
  assert.equal(entry.actor, winner.nickname);
  assert.equal(entry.actorRole, "reviewer");
  assert.equal(entry.targetId, row.id);
  assert.equal(entry.action, accepted ? "approve" : "reject");
  assert.equal(entry.reason, accepted ? "核实通过" : "缺少来源");
  assert.equal(entry.version, row.version + 1);
  assert.doesNotMatch(JSON.stringify(entry), /正文|snapshot|owner_hash/);
  await get("/articles/" + row.id, null, accepted ? 200 : 404);
  const trash = await change(
    "writer",
    { ...row, version: entry.version },
    "trash",
  );
  await call(
    "writer",
    "/profile/articles/" + row.id,
    { version: trash.version },
    "DELETE",
  );
  const deleted = await get(log, "admin");
  assert.equal(deleted.total, 1);
  assert.equal(deleted.items[0].reason, null);
  assert.doesNotMatch(JSON.stringify(deleted), /普通投稿|核实通过|缺少来源/);
});

test("operator search filters public articles by title, byline, section or ID and validates pagination", async (t) => {
  const { get, publish, review, profile } = await operations(t);
  const writer = await profile("writer", "科普作者");
  const row = await review(
    "editor",
    await publish("writer", draft("Open Project")),
  );
  await publish("reader", draft("作品", base));
  for (const q of ["open", writer.id, writer.nickname, row.id]) {
    const found = await get(articles + "?q=" + encodeURIComponent(q), "editor");
    assert.equal(found.total, 1);
    assert.equal(found.items[0].id, row.id);
    assert.equal(found.items[0].hasProposal, false);
    assert.ok(!("body" in found.items[0]));
    assert.equal(
      (await get(events + "?q=" + encodeURIComponent(q), "editor")).total,
      1,
    );
  }
  assert.equal((await get(events, "editor")).items[0].actorRole, "reviewer");
  assert.equal((await get(articles + "?section=news", "admin")).total, 1);
  assert.equal((await get(articles + "?q=%25", "admin")).total, 0);
  assert.deepEqual(await get(articles + "?offset=2", "admin"), {
    total: 2,
    items: [],
  });
  for (const route of [
    users + "?role=unknown",
    articles + "?section=other",
    articles + "?status=private",
    events + "?kind=unknown",
    articles + "?q=" + "x".repeat(81),
    users + "?limit=0",
    events + "?limit=101",
    users + "?offset=-1",
    articles + "?limit=2.5",
    events + "?q=a&q=b",
  ])
    await get(route, "admin", 400);
});

test("taking down an article hides public content, freezes its pending revision and restores only its approved version", async (t) => {
  const { get, url, call, publish, upload, review, change, moderate } =
    await operations(t);
  const cover = await upload("writer"),
    shared = await upload("writer"),
    newer = await upload("writer");
  await publish("writer", draft("共享插图", { ...base, cover: shared }));
  const live = await review(
    "editor",
    await publish(
      "writer",
      draft("首发", { cover, body: "旧文\n\n![图](" + shared + ")" }),
    ),
  );
  const path = articles + "/" + live.id;
  const publicPath = "/articles/" + live.id;
  const log = events + "?articleId=" + live.id;
  await call("writer", "/profile", { pinnedId: live.id }, "PUT");
  await call(
    "reader",
    publicPath + "/comments",
    { body: "保留的留言" },
    "POST",
    201,
  );
  const pending = await change(
    "writer",
    live,
    "edit",
    draft("待审的新稿", { cover: newer }),
  );
  const previous = await get(path, "editor");
  assert.equal(previous.title, live.title);
  assert.equal(previous.version, pending.version);
  assert.equal(previous.hasProposal, true);
  assert.equal(
    (await get(articles + "?q=" + encodeURIComponent(pending.title), "admin"))
      .total,
    0,
  );

  const feed = await fetch(url + "/api/feed/events?section=news", {
    signal: AbortSignal.timeout(8000),
  });
  const reader = feed.body.getReader();
  const read = async () => Buffer.from((await reader.read()).value).toString();
  assert.match(await read(), /connected/);
  await moderate(live, "take_down", "版本过期", 409);
  await moderate(previous, "restore", "未下架", 409);
  await moderate(previous, "delete", "不支持的操作", 400);
  for (const reason of [undefined, "  ", "x".repeat(501), null])
    await moderate(previous, "take_down", reason, 400);
  const held = await moderate(previous, "take_down", "  复核  ");
  assert.equal(await read(), "data: changed\n\n");
  assert.equal(held.version, previous.version + 1);
  assert.equal(held.status, "taken_down");
  assert.equal(held.reason, "复核");
  assert.equal(held.body, live.body);
  assert.deepEqual(await get(path, "admin"), held);
  await get(path, "editor", 404);
  assert.equal((await get(articles + "?status=taken_down", "admin")).total, 1);
  assert.equal((await get(articles + "?section=news", "admin")).total, 0);
  await get(publicPath, null, 404);
  await get(publicPath + "/comments", "admin", 404);
  const ownerHistory = "/profile/articles/" + live.id + "/history";
  await get(ownerHistory, "writer", 404);
  await get("/reviews/" + live.id, "editor", 404);
  assert.deepEqual((await get("/reviews", "editor")).items, []);
  await review("editor", pending, "approve", undefined, 404);
  await change("writer", held, "restore", {}, 404);
  await change("writer", held, "edit", draft("不能绕过下架", base), 404);
  for (const route of [
    "/feed?section=news&hot=1",
    "/articles",
    "/profiles/" + live.profileId,
    "/profile/export",
  ]) {
    const data = await get(route, "writer");
    assert.doesNotMatch(JSON.stringify(data), /首发|待审的新稿|复核/);
  }
  await get(shared);
  await get(cover, "admin");
  for (const who of [null, "writer", "editor"]) await get(cover, who, 404);
  await get(cover, "audit", 403);
  for (const who of [null, "editor", "admin"]) await get(newer, who, 404);
  await publish(
    "writer",
    draft("不能复用已下架独占图片", { ...base, cover }),
    400,
  );

  await moderate(held, "take_down", "重复操作", 409);
  await moderate(previous, "restore", "旧页面", 409);
  const restored = await moderate(held, "restore", "复核通过");
  assert.equal(await read(), "data: changed\n\n");
  await reader.cancel();
  assert.equal(restored.status, "published");
  assert.equal(restored.reason, null);
  assert.equal(restored.version, held.version + 1);
  assert.equal((await get(publicPath)).title, live.title);
  assert.equal((await get(publicPath + "/comments")).total, 1);
  assert.equal((await get("/profile", "writer")).profile.pinnedId, null);
  assert.deepEqual(
    (await get(ownerHistory, "writer")).events.slice(0, 2).map((e) => e.action),
    ["restore_publication", "take_down"],
  );
  await get(cover);
  await get(newer, null, 404);
  await review("editor", pending, "approve", undefined, 409);
  const current = await get("/reviews/" + live.id, "editor");
  assert.equal(current.title, pending.title);
  assert.equal(current.version, restored.version);
  const history = await get(log, "admin");
  assert.deepEqual(
    history.items.map((e) => [e.kind, e.action, e.version, e.reason]),
    [
      ["moderation", "restore", restored.version, "复核通过"],
      ["moderation", "take_down", held.version, "复核"],
      ["review", "approve", live.version, null],
    ],
  );
  assert.equal((await get(log, "editor")).total, 1);
  await review("editor", current);
  assert.equal((await get(publicPath)).title, pending.title);
  await get(newer);
  await get(cover, null, 404);
});

test("private, draft, trashed, rejected and legacy hidden articles never become restorable moderation targets", async (t) => {
  const { get, db, publish, change, review, moderate, upload } =
    await operations(t);
  const cover = await upload("writer");
  const hidden = await publish(
    "writer",
    draft("私密", { visibility: "private", cover }),
  );
  const pending = await publish("writer", draft("待审"));
  const rejected = await review(
    "editor",
    await publish("writer", draft("被退回")),
    "reject",
    "请补充来源",
  );
  const withdrawn = await change(
    "writer",
    await publish("writer", draft("草稿")),
    "withdraw",
  );
  const trash = await change(
    "admin",
    await publish("admin", draft("回收站")),
    "trash",
  );
  const legacy = await publish("admin", draft("旧隐藏稿"));
  db.prepare("UPDATE articles SET status='hidden' WHERE id=?").run(legacy.id);
  for (const article of [hidden, pending, rejected, withdrawn, trash, legacy]) {
    await get(articles + "/" + article.id, "admin", 404);
    await moderate(article, "restore", "错误恢复", 404);
    await moderate(article, "take_down", "错误下架", 404);
  }
  assert.equal((await get(articles + "?status=taken_down", "admin")).total, 0);
  assert.equal((await get(articles, "admin")).total, 0);
  await get(cover, "admin", 404);
  await change("admin", trash, "restore");
  assert.equal((await get(events + "?kind=moderation", "admin")).total, 0);
});
