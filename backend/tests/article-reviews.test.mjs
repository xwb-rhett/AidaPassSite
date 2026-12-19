import assert from "node:assert/strict";
import { test } from "node:test";
import { base, draft, setup } from "./article-fixture.mjs";

test("only server-assigned roles can review or bypass the news queue, never the author", async (t) => {
  const { call, get, publish, review, change } = await setup(t);
  const post = draft("来源", {
    role: "admin",
    author: "admin",
    state: "published",
  });
  await publish(null, post, 401);
  const first = await publish("writer", post);
  assert.equal(first.state, "pending");
  assert.equal(first.hasPublishedVersion, false);
  assert.deepEqual(await publish("writer", post, 200), first);
  await publish("writer", { ...post, title: "另一份稿件" }, 409);
  await get("/reviews", "writer", 403);
  await get("/reviews/" + first.id, "reader", 403);
  await review("writer", first, "approve", undefined, 403);
  await change("writer", first, "approve", {}, 400);
  await review("editor", first, "reject", "   ", 400);
  await review("editor", first, "reject", "a".repeat(501), 400);
  await review("editor", first, "publish", undefined, 400);
  const mine = await publish("editor", draft("审稿人的稿件"));
  assert.deepEqual(
    (await get("/reviews", "editor")).items.map((i) => i.id),
    [first.id],
  );
  await get("/reviews/" + mine.id, "editor", 403);
  await review("editor", mine, "approve", undefined, 403);
  await review("second", mine);
  assert.equal((await publish("admin", draft())).state, "published");
  assert.equal((await publish("creator", draft())).state, "pending");
  assert.equal(
    (await publish("creator", draft("基地", base))).state,
    "published",
  );
  await publish("robot", draft("禁止向基地投稿", base), 403);
  for (const identity of ["robot", "audit"]) {
    assert.equal(
      (await get("/profile/card", identity)).articleRole,
      identity === "robot" ? "agent-writer" : "agent-reviewer",
    );
    await get("/profile", identity, 403);
    await publish(identity, draft("旧机器身份"), 403);
    await get("/reviews", identity, 403);
    await get("/reviews/" + first.id, identity, 403);
    await get("/profile/export", identity, 403);
    await call(identity, "/profile", { nickname: "旧身份" }, "PUT", 403);
    await change(identity, first, "edit", draft("越权修改"), 403);
    await review(identity, first, "approve", undefined, 403);
    await call(
      identity,
      "/uploads",
      Buffer.from("89504e470d0a1a0a000000", "hex"),
      "POST",
      403,
    );
  }
  assert.equal((await review("editor", first)).state, "published");
  const thread = "/articles/" + first.id + "/comments";
  const comment = await call(
    "reader",
    thread,
    { body: "读者评论" },
    "POST",
    201,
  );
  await call("robot", thread + "/" + comment.id, {}, "DELETE", 403);
  assert.equal((await get(thread)).total, 1);
  await call("audit", thread, { body: "测试" }, "POST", 403);
});

test("proposed changes keep the previous title, cover, body, pins, export and comment permissions public until approval", async (t) => {
  const { call, get, publish, upload, review, change } = await setup(t);
  const old = await upload("author"),
    cover = await upload("author"),
    inline = await upload("author");
  const row = await publish("author", draft("首发", { cover: old }));
  const path = "/articles/" + row.id;
  await get(path, null, 404);
  await get(old, null, 404);
  await get(old, "editor");
  await get(path + "/comments", null, 404);
  const live = await review("editor", row);
  await call("author", "/profile", { pinnedId: live.id }, "PUT");
  const before = await get(path);
  const data = draft("尚未通过的改稿", {
    cover,
    body: "测试新图\n\n![新图](" + inline + ")",
    commentsEnabled: false,
  });
  const proposal = await change("author", live, "edit", data);
  assert.equal(proposal.hasPublishedVersion, true);
  assert.equal(proposal.state, "pending");
  assert.deepEqual(await get(path), before);
  for (const file of [cover, inline]) {
    await get(file, "editor");
    await get(file, "author");
    await get(file, "reader", 404);
    await get(file, null, 404);
  }
  await get(old);
  await call("reader", path + "/comments", { body: "旧版评论" }, "POST", 201);
  for (const response of [
    await get("/articles"),
    await get("/feed?section=news&hot=1"),
    await get("/profile/export", "author"),
    await get("/profiles/" + row.profileId),
  ]) {
    const text = JSON.stringify(response);
    assert.match(text, /首发/);
    assert.doesNotMatch(text, /尚未通过|测试新图/);
    assert.ok(!text.includes(cover));
  }
  assert.equal(
    (await get("/feed?section=news&q=" + encodeURIComponent("尚未通过"))).items
      .length,
    0,
  );
  const rejected = await review("editor", proposal, "reject", "请补充原始链接");
  assert.equal(rejected.reviewNote, "请补充原始链接");
  assert.equal(rejected.hasPublishedVersion, true);
  const own = await get("/profile", "author");
  assert.equal(own.articles[0].title, "首发");
  assert.equal(own.managed[0].title, data.title);
  assert.equal(own.managed[0].reviewNote, rejected.reviewNote);
  assert.equal(own.profile.pinnedId, row.id);
  await get(cover, "editor", 404);
  await get(cover, "author");
  await get(old);
  assert.deepEqual(await get(path), before);
  const resubmitted = await change("author", rejected, "republish");
  assert.equal(resubmitted.reviewNote, null);
  await review("editor", proposal, "approve", undefined, 409);
  const accepted = await review("second", resubmitted);
  assert.equal(accepted.id, row.id);
  assert.equal(accepted.title, data.title);
  assert.equal((await get(path)).body, data.body);
  await get(old, null, 404);
  await get(cover);
  await get(inline);
  assert.equal((await get(path + "/comments")).enabled, false);
  await call("reader", path + "/comments", { body: "新版评论" }, "POST", 403);
  const history = "/profile/articles/" + row.id + "/history";
  const { events } = await get(history, "author");
  assert.deepEqual(
    events.map((e) => e.version),
    [6, 5, 4, 3, 2, 1],
  );
  assert.deepEqual(
    events.map((e) => e.action),
    ["approve", "submit", "reject", "submit", "approve", "submit"],
  );
  assert.equal(events[2].note, "请补充原始链接");
  assert.equal(events[0].role, "reviewer");
  await get(history, "reader", 404);
  await get(history, "editor", 404);
});

test("private, withdrawn, restored and cross-section posts all pass through the publication policy", async (t) => {
  const { get, publish, review, change, upload, db, call } = await setup(t);
  const cover = await upload("writer");
  let row = await publish(
    "writer",
    draft("仅本人", { visibility: "private", cover }),
  );
  const path = "/articles/" + row.id;
  assert.equal(row.state, "private");
  await get(cover, "editor", 404);
  row = await change("writer", row, "public");
  assert.equal(row.state, "pending");
  await get(cover, null, 404);
  row = await review("editor", row);
  row = await change("writer", row, "trash");
  await get(cover, null, 404);
  row = await change("writer", row, "restore");
  assert.equal(row.state, "pending");
  await get(path, null, 404);
  row = await change("writer", row, "withdraw");
  assert.equal(row.state, "draft");
  row = await change("writer", row, "republish");
  assert.equal(row.state, "pending");
  row = await review("editor", row);
  row = await change(
    "writer",
    row,
    "edit",
    draft("基地直发", { ...base, cover }),
  );
  assert.equal(row.state, "published");
  const nextImage = await upload("writer");
  row = await change(
    "writer",
    row,
    "edit",
    draft("跨栏目", { cover: nextImage }),
  );
  assert.equal(row.state, "pending");
  assert.equal(row.hasPublishedVersion, true);
  assert.equal((await get(path)).section, "literacy");
  assert.equal((await get("/feed?section=news")).items.length, 0);
  const oldDecision = row;
  row = await change("writer", row, "withdraw");
  await review("editor", oldDecision, "approve", undefined, 409);
  assert.equal(row.state, "draft");
  assert.equal(row.section, "news");
  await get(path, null, 404);
  await get(cover, null, 404);
  await get(nextImage, null, 404);
  await get(nextImage, "writer");
  row = await change("writer", row, "republish");
  row = await change("writer", row, "trash");
  assert.equal(row.previousState, "draft");
  row = await change("writer", row, "restore");
  assert.equal(row.state, "draft");
  row = await change("writer", row, "trash");
  await call(
    "writer",
    "/profile/articles/" + row.id,
    { version: row.version },
    "DELETE",
  );
  await get(nextImage, "writer", 404);
  for (const table of ["article_reviews", "article_uploads", "review_uploads"])
    assert.equal(
      db
        .prepare("SELECT COUNT(*) FROM " + table)
        .pluck()
        .get(),
      0,
    );
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) FROM article_history WHERE snapshot IS NOT NULL OR note IS NOT NULL",
      )
      .pluck()
      .get(),
    0,
  );
});

test("parallel decisions commit only once, stale versions and invalid uploads leave the queue unchanged", async (t) => {
  const { get, publish, review, change, upload } = await setup(t);
  const row = await publish("writer", draft());
  const ownedByReader = await upload("reader");
  await change(
    "writer",
    row,
    "edit",
    draft("错误的图片", { cover: ownedByReader }),
    400,
  );
  assert.deepEqual(await get("/reviews/" + row.id, "editor"), {
    ...row,
    agentNotes: [],
    sources: [],
    frozen: false,
  });
  const revision = await change("writer", row, "edit", draft("第二版"));
  await review("editor", row, "approve", undefined, 409);
  const results = await Promise.all(
    ["editor", "second"].map((name) =>
      review(name, revision, "approve", undefined, null),
    ),
  );
  assert.deepEqual(results.sort(), [200, 409]);
  const events = await get(
    "/profile/articles/" + row.id + "/history",
    "writer",
  );
  assert.equal(events.events.filter((e) => e.action === "approve").length, 1);
  assert.equal((await get("/articles/" + row.id)).title, "第二版");
});

test("a cross-section approval invalidates both feeds once without exposing pending or rejected changes", async (t) => {
  const { url, get, change, review, publish, upload } = await setup(t);
  const old = await upload("writer"),
    next = await upload("writer");
  const live = await publish(
    "writer",
    draft("旧基地稿", { ...base, cover: old }),
  );
  const streams = await Promise.all(
    ["literacy", "news"].map(async (section) => {
      const response = await fetch(
        url + "/api/feed/events?section=" + section,
        { signal: AbortSignal.timeout(8000) },
      );
      const reader = response.body.getReader();
      assert.match(
        Buffer.from((await reader.read()).value).toString(),
        /connected/,
      );
      return reader;
    }),
  );
  try {
    const received = [];
    const events = streams.map(async (reader) => {
      const value = Buffer.from((await reader.read()).value).toString();
      received.push(value);
      return value;
    });
    let proposal = await change(
      "writer",
      live,
      "edit",
      draft("新前线稿", { cover: next }),
    );
    proposal = await review("editor", proposal, "reject", "需要来源");
    proposal = await change("writer", proposal, "republish");
    assert.equal(
      (await get("/feed?section=literacy")).items[0].title,
      live.title,
    );
    assert.equal((await get("/feed?section=news")).items.length, 0);
    assert.deepEqual(received, []);
    await review("editor", proposal);
    assert.deepEqual(await Promise.all(events), [
      "data: changed\n\n",
      "data: changed\n\n",
    ]);
    assert.equal((await get("/feed?section=literacy")).items.length, 0);
    assert.deepEqual(
      (await get("/feed?section=news")).items.map((i) => i.id),
      [live.id],
    );
    await get(old, null, 404);
    await get(next);
  } finally {
    await Promise.all(streams.map((reader) => reader.cancel()));
  }
});
