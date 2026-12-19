import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";

async function fixture(t, articleRoles = {}) {
  const db = openDatabase(":memory:");
  const origin = "http://localhost:3000";
  const server = createApp(db, {
    origin,
    articleRoles,
    async profileFetch(_, init) {
      return Response.json({ sub: init.headers.Authorization.slice(7) });
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((done) => server.close(done));
    db.close();
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  async function call(
    method,
    path,
    user,
    body,
    status = method === "POST" ? 201 : 200,
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(user && { Authorization: "Bearer " + user }),
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      status,
      method + " " + path + ": " + JSON.stringify(data),
    );
    return data;
  }
  async function publish(user = "owner", fields = {}) {
    const article = await call("POST", "/articles", user, {
      idempotencyKey: randomUUID(),
      section: "literacy",
      title: "我的作品",
      body: "创作过程",
      tag: "作品展示",
      author: "游客",
      consent: true,
      ...fields,
    });
    const path = "/articles/" + article.id;
    return {
      ...article,
      thread: path + "/comments",
      manage: "/profile" + path,
    };
  }
  // Posts created before sign-in became mandatory have no profile or thread.
  function legacyGuest(source) {
    const id = randomUUID();
    db.prepare(
      `INSERT INTO articles(id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at)
       SELECT ?,?,'legacy',section,title,summary,body,tag,'游客',created_at FROM articles WHERE id=?`,
    ).run(id, randomUUID(), source.id);
    return { id, thread: "/articles/" + id + "/comments" };
  }
  return { db, call, publish, base, legacyGuest };
}

test("the optional news ranking counts the last week of public discussion independently of pagination", async (t) => {
  const { db, call, publish, legacyGuest } = await fixture(t, {
    owner: "admin",
  });
  const fields = { section: "news", tag: "深度观察" };
  const first = await publish("owner", fields);
  const feed = "/feed?section=news&hot=1&samples=1&limit=1";
  assert.deepEqual((await call("GET", feed)).hot, []);
  const add = db.prepare(
    "INSERT INTO article_comments(id,article_id,profile_id,body,created_at) VALUES(?,?,?,?,?)",
  );
  const now = Date.now();
  function comment(id, hoursAgo) {
    add.run(
      randomUUID(),
      id,
      first.profileId,
      "讨论",
      new Date(now - hoursAgo * 3_600_000).toISOString(),
    );
  }
  const copy = db.prepare(`
    INSERT INTO articles (id,idempotency_key,payload_hash,section,title,summary,body,tag,author,profile_id,created_at)
      SELECT ?,?,?,section,?,summary,body,tag,author,profile_id,created_at FROM articles WHERE id=?
  `);
  for (const id of ["a", "b", "c", "d", "e", "f", "g", "sample-news", "old"]) {
    copy.run(id, id, id, id, first.id);
    comment(id, id === "old" ? 169 : 3);
  }
  comment("a", 167);
  comment("b", 1);
  comment("c", 169);
  comment("d", -1);
  comment("sample-news", 1);
  const sampleThread = "/articles/sample-news/comments";
  await call("GET", sampleThread, null, undefined, 404);
  await call("PATCH", "/operations/sample-visibility", "owner", {
    enabled: true,
    version: 0,
  });
  assert.equal((await call("GET", sampleThread)).total, 2);
  const community = await publish();
  const guest = legacyGuest(first);
  for (const id of [community.id, guest.id, first.id]) comment(id, 0);
  await call("PATCH", first.manage, "owner", { action: "private", version: 1 });
  const page = await call("GET", feed);
  assert.equal(page.items.length, 1);
  assert.deepEqual(
    page.hot,
    ["b", "a", "g", "f", "e", "d"].map((id, i) => ({
      id,
      title: id,
      comments: i < 2 ? 2 : 1,
    })),
  );
  for (const path of [
    "/feed?section=news",
    "/feed?section=literacy&hot=1",
    feed + "&tag=深度观察",
    feed + "&q=作品",
    feed + "&before=" + page.next,
  ])
    assert.equal((await call("GET", path)).hot, undefined);
});

test("publishing and removing news comments invalidate the ranking via the news stream", async (t) => {
  const { base, call, publish } = await fixture(t, { owner: "admin" });
  const article = await publish("owner", { section: "news", tag: "行业快讯" });
  const feed = "/feed?section=news&hot=1";
  const events = await fetch(base + "/feed/events?section=news", {
    signal: AbortSignal.timeout(5000),
  });
  const reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
  async function changed() {
    let data = "";
    while (!data.includes("data: changed\n\n")) {
      const chunk = await reader.read();
      assert.equal(chunk.done, false);
      data += chunk.value;
    }
  }
  try {
    const { id } = await call("POST", article.thread, "reader", {
      body: "讨论",
    });
    await changed();
    assert.deepEqual((await call("GET", feed)).hot, [
      { id: article.id, title: article.title, comments: 1 },
    ]);
    await call("DELETE", article.thread + "/" + id, "reader", {});
    await changed();
    assert.deepEqual((await call("GET", feed)).hot, []);
  } finally {
    await reader.cancel();
  }
});

test("comments use the signed-in profile and only the commenter or article owner can remove them", async (t) => {
  const { call, publish, legacyGuest } = await fixture(t);
  const post = await publish();
  const other = await publish("reader");
  const guest = legacyGuest(post);
  assert.equal((await call("GET", "/articles/" + guest.id)).profileId, null);
  await call("GET", guest.thread, null, undefined, 404);
  await call("POST", guest.thread, "reader", { body: "留言" }, 404);
  await call("POST", post.thread, null, { body: "游客留言" }, 401);
  const { profile } = await call("PUT", "/profile", "reader", {
    nickname: "小林",
    plate: "IDTE",
    plateVisible: false,
  });
  const { id } = await call("POST", post.thread, "reader", {
    body: "  看完了！\n期待后续。  ",
    author: "冒名",
    profileId: post.profileId,
  });
  const { items } = await call("GET", post.thread);
  assert.equal(items.length, 1);
  assert.equal(items[0].profileId, profile.id);
  assert.equal(items[0].author, "小林");
  assert.equal(items[0].authorPlate, null);
  assert.equal(items[0].body, "看完了！\n期待后续。");
  await call("PUT", "/profile", "reader", { plateVisible: true });
  assert.equal((await call("GET", post.thread)).items[0].authorPlate, "IDTE");
  const path = post.thread + "/" + id;
  await call("DELETE", path, null, {}, 401);
  await call("DELETE", path, "stranger", {}, 404);
  await call("DELETE", other.thread + "/" + id, "reader", {}, 404);
  assert.deepEqual(await call("DELETE", path, "reader", {}), { ok: true });
  await call("DELETE", path, "owner", {}, 404);
  const second = await call("POST", post.thread, "reader", { body: "第二条" });
  await call("DELETE", post.thread + "/" + second.id, "owner", {});
  assert.equal((await call("GET", post.thread)).total, 0);
});

test("the author can pause and reopen replies while existing comments stay readable", async (t) => {
  const { call, publish } = await fixture(t);
  const { thread, manage } = await publish("owner", { commentsEnabled: false });
  assert.deepEqual(await call("GET", thread), {
    enabled: false,
    items: [],
    total: 0,
    next: null,
  });
  await call("POST", thread, "owner", { body: "尝试回复" }, 403);
  const enable = { version: 1, action: "comments", commentsEnabled: true };
  await call("PATCH", manage, "reader", enable, 404);
  await call("PATCH", manage, "owner", enable);
  for (const body of [null, 42, " \n ", "控制\u0000字符", "字".repeat(1001)]) {
    await call("POST", thread, "reader", { body }, 400);
  }
  const { id } = await call("POST", thread, "reader", {
    body: "字".repeat(1000),
  });
  await call("PATCH", manage, "owner", {
    ...enable,
    version: 2,
    commentsEnabled: false,
  });
  await call("POST", thread, "reader", { body: "再写一条" }, 403);
  const closed = await call("GET", thread);
  assert.equal(closed.enabled, false);
  assert.equal(closed.total, 1);
  assert.equal(closed.items[0].id, id);
  await call("PATCH", manage, "owner", { ...enable, version: 3 });
  await call("POST", thread, "reader", { body: "再次开放" });
  assert.equal((await call("GET", thread)).total, 2);
});

test("comment cursors are scoped to one article and handle identical timestamps without duplicates", async (t) => {
  const { db, call, publish } = await fixture(t);
  const article = await publish();
  const other = await publish();
  const insert = db.prepare(
    "INSERT INTO article_comments(id,article_id,profile_id,body,created_at) VALUES(?,?,?,?,?)",
  );
  const ids = Array.from({ length: 41 }, (_, i) => String(i + 100));
  for (const id of ids)
    insert.run(
      id,
      article.id,
      article.profileId,
      id,
      "2000-01-01T00:00:00.000Z",
    );
  const { thread } = article;
  const first = await call("GET", thread);
  assert.equal(first.total, ids.length);
  assert.equal(first.items.length, 20);
  assert.equal(first.next, first.items.at(-1).id);
  const { id } = await call("POST", thread, "reader", { body: "翻页期间新增" });
  const second = await call("GET", thread + "?before=" + first.next);
  assert.equal(second.total, 42);
  assert.equal(second.items.length, 20);
  const third = await call("GET", thread + "?before=" + second.next);
  assert.equal(third.next, null);
  assert.deepEqual(
    [...first.items, ...second.items, ...third.items].map((x) => x.id),
    ids.reverse(),
  );
  assert.equal((await call("GET", thread)).items[0].id, id);
  const foreign = await call("POST", other.thread, "reader", {
    body: "另一篇",
  });
  assert.deepEqual(
    (await call("GET", thread + "?before=" + foreign.id)).items,
    [],
  );
  for (const before of ["", "x".repeat(81), "100&before=101"])
    await call("GET", thread + "?before=" + before, null, undefined, 400);
});

test("the ten-comment rolling minute is shared across articles but isolated by account", async (t) => {
  const { db, call, publish } = await fixture(t);
  const a = await publish();
  const b = await publish();
  for (let i = 0; i < 10; i++) {
    await call("POST", i % 2 ? a.thread : b.thread, "reader", {
      body: "留言" + i,
    });
  }
  await call("POST", a.thread, "reader", { body: "第十一条" }, 429);
  await call("POST", a.thread, "other", { body: "另一位读者" });
  const old = (await call("GET", b.thread)).items.at(-1);
  await call("DELETE", b.thread + "/" + old.id, "reader", {});
  await call("POST", b.thread, "reader", { body: "删除后仍然超限" }, 429);
  db.prepare(
    "UPDATE comment_submissions SET submitted_at=? WHERE rowid=(SELECT min(rowid) FROM comment_submissions WHERE profile_id=?)",
  ).run(Date.now() - 61_000, old.profileId);
  await call("POST", a.thread, "reader", { body: "空出一个名额" });
  await call("POST", b.thread, "reader", { body: "再次超限" }, 429);
  assert.equal((await call("GET", a.thread)).total, 7);
});

test("hidden articles retain comments until the author permanently deletes the article", async (t) => {
  const { db, call, publish } = await fixture(t);
  const post = await publish();
  const other = await publish();
  const { id } = await call("POST", post.thread, "reader", {
    body: "原有评论",
  });
  await call("POST", other.thread, "reader", { body: "另一篇的评论" });
  let version = 1;
  async function change(action) {
    const updated = await call("PATCH", post.manage, "owner", {
      action,
      version,
    });
    version = updated.version;
  }
  async function hidden() {
    await call("GET", post.thread, null, undefined, 404);
    await call("POST", post.thread, "reader", { body: "不可见时留言" }, 404);
    await call("DELETE", post.thread + "/" + id, "owner", {}, 404);
  }
  for (const [hide, show] of [
    ["private", "public"],
    ["withdraw", "republish"],
    ["trash", "restore"],
  ]) {
    await change(hide);
    await hidden();
    await change(show);
    assert.deepEqual(
      (await call("GET", post.thread)).items.map((x) => x.id),
      [id],
    );
  }
  await change("trash");
  await call("DELETE", post.manage, "owner", { version });
  await hidden();
  assert.equal(
    db
      .prepare("SELECT count(*) FROM article_comments WHERE article_id=?")
      .pluck()
      .get(post.id),
    0,
  );
  assert.equal((await call("GET", other.thread)).total, 1);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});
