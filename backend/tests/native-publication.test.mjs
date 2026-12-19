import test from "node:test";
import assert from "node:assert/strict";
import { base, draft } from "./article-fixture.mjs";
import {
  beforeWrite,
  newsroom,
  revokeBeforeWrite,
} from "./native-newsroom-fixture.mjs";
import { attachmentSite } from "./native-attachment-fixture.mjs";

const posts = "/api/articles";
const own = (row) => "/api/profile/articles/" + row.id;
const review = (row) => "/api/reviews/" + row.id;
const approve = (row) => ({ version: row.version, decision: "approve" });

test("a native reviewer cannot self-approve and a cross-section resubmission only replaces the approved version once", async (t) => {
  const {
    author,
    reviewer,
    reader,
    admin,
    assign,
    write,
    request,
    upload,
    verifyImage,
  } = await newsroom(t);
  const get = (user, path, status = 200) =>
    write(user, path, "GET", undefined, status);
  const patch = (row, action, fields = {}, status = 200) =>
    write(
      author,
      own(row),
      "PATCH",
      { version: row.version, action, ...fields },
      status,
    );
  await assign("reviewer", 0);
  const self = await write(reviewer, posts, "POST", draft("审核员首稿"), 201);
  assert.equal(self.state, "pending");
  await write(reviewer, review(self), "POST", approve(self), 403);
  await get(reviewer, review(self), 403);
  assert.equal((await get(reviewer, "/api/reviews")).items.length, 0);
  await write(admin, review(self), "POST", approve(self));

  const cover = await upload(author);
  const copy = draft("基地原版", { ...base, cover });
  const original = await write(author, posts, "POST", copy, 201);
  assert.equal(original.state, "published");
  const path = posts + "/" + original.id;
  const comments = path + "/comments";
  const live = await get(reader, path);
  await write(reader, comments, "POST", { body: "原版的讨论" }, 201);
  await write(author, "/api/profile", "PUT", { pinnedId: original.id });
  const nextImage = await upload(author);
  const revised = draft("转栏修订", {
    cover: nextImage,
    commentsEnabled: false,
  });
  const pending = await patch(original, "edit", revised);
  assert.equal(pending.state, "pending");
  assert.equal(pending.hasPublishedVersion, true);
  await write(author, posts, "POST", copy, 409);
  await patch(original, "withdraw", {}, 409);
  await patch(pending, "comments", { commentsEnabled: false }, 409);
  const returned = await write(reviewer, review(pending), "POST", {
    version: pending.version,
    decision: "reject",
    note: "请提供原始出处",
  });
  assert.equal((await get(author, own(original))).reviewNote, "请提供原始出处");
  const update = await patch(returned, "edit", {
    ...revised,
    body: "已补充出处",
  });
  assert.equal(update.reviewNote, null);
  await write(reviewer, review(pending), "POST", approve(pending), 409);
  assert.deepEqual(await get(reader, path), live);
  assert.equal((await get(reader, comments)).enabled, true);
  await verifyImage(reader, cover, 200);
  await verifyImage(reader, nextImage, 404);
  for (const surface of [
    await get(reader, "/api/profiles/" + original.profileId),
    await get(reader, "/api/feed?section=literacy"),
    await get(author, "/api/profile/export"),
  ]) {
    assert.match(JSON.stringify(surface), /基地原版/);
    assert.doesNotMatch(
      JSON.stringify(surface),
      /转栏修订|已补充出处|原始出处/,
    );
  }
  const decisions = await Promise.all(
    [reviewer, admin].map(async (person) => {
      const res = await request(
        person,
        review(update),
        "POST",
        approve(update),
      );
      await res.arrayBuffer();
      return res.status;
    }),
  );
  assert.deepEqual(decisions.sort(), [200, 409]);
  const after = await get(reader, path);
  assert.equal(after.section, "news");
  assert.equal(after.createdAt, live.createdAt);
  assert.equal(after.body, "已补充出处");
  assert.equal(
    (await get(reader, "/api/feed?section=literacy")).items.length,
    0,
  );
  assert.equal(
    (await get(reader, "/api/feed?section=news")).items.filter(
      (i) => i.id === original.id,
    ).length,
    1,
  );
  const discussion = await get(reader, comments);
  assert.equal(discussion.enabled, false);
  assert.equal(discussion.total, 1);
  await write(reader, comments, "POST", { body: "关闭后" }, 403);
  await verifyImage(reader, cover, 404);
  await verifyImage(reader, nextImage, 200);
  const fresh = await get(author, own(original));
  const trashed = await patch(fresh, "trash");
  const restored = await patch(trashed, "restore");
  assert.equal(restored.state, "pending");
  assert.equal(restored.hasPublishedVersion, false);
  await get(reader, path, 404);
  await get(reader, comments, 404);
  await verifyImage(reader, nextImage, 404);
  const draftCopy = await patch(restored, "withdraw");
  assert.equal(draftCopy.state, "draft");
  await write(reviewer, review(restored), "POST", approve(restored), 409);
  assert.equal(
    (await get(author, own(original) + "/history")).events.filter(
      (e) => e.action === "approve",
    ).length,
    1,
  );
});

test("a repeated submission across native sessions creates one queue item, including after a lost response", async (t) => {
  const { register, login, write, request, db } = await attachmentSite(t);
  const user = await register("correspondent");
  const first = await login(user);
  const second = await login(user);
  const body = draft("同一份初稿");
  const responses = await Promise.all(
    [first, second].map((headers) => request(headers, posts, "POST", body)),
  );
  assert.deepEqual(responses.map((res) => res.status).sort(), [200, 201]);
  const [one, two] = await Promise.all(responses.map((res) => res.json()));
  assert.deepEqual(one, two);
  assert.equal(one.state, "pending");
  assert.equal(
    db.prepare("SELECT count(*) FROM article_reviews").pluck().get(),
    1,
  );
  const article = await write(second, own(one), "PATCH", {
    action: "withdraw",
    version: one.version,
  });
  await write(first, posts, "POST", body, 409);
  await write(
    first,
    own(one),
    "PATCH",
    { action: "trash", version: one.version },
    409,
  );
  assert.equal((await write(first, own(one), "GET")).version, article.version);
  assert.deepEqual(
    (await write(first, own(one) + "/history", "GET")).events.map(
      (item) => item.action,
    ),
    ["withdraw", "submit"],
  );
});

test("a reviewer losing the role before commit cannot record a decision on the same active session", async (t) => {
  const { db, author, reviewer, admin, assign, write } = await newsroom(t);
  const editor = await assign("reviewer", 0);
  const row = await write(author, posts, "POST", draft("复核授权"), 201);
  beforeWrite(t, db, () => {
    const { changes } = db
      .prepare(
        `
      INSERT INTO profile_role_history(profile_id,version,actor_profile_id,from_role,to_role,reason,at)
      SELECT profile_id,version+1,actor_profile_id,to_role,'author','停止审核',?
      FROM profile_role_history WHERE profile_id=? AND version=1
    `,
      )
      .run(new Date().toISOString(), editor.id);
    assert.equal(changes, 1);
  });
  await write(reviewer, review(row), "POST", approve(row), 403);
  assert.equal(
    (await write(reviewer, "/api/profile/card", "GET")).articleRole,
    "author",
  );
  assert.equal((await write(admin, review(row), "GET")).version, row.version);
  assert.equal(
    (await write(author, own(row) + "/history", "GET")).events.length,
    1,
  );
});

test("revoking the author's session before the write lock prevents edits, purge and publication", async (t) => {
  const { db, register, login, write } = await attachmentSite(t);
  const user = await register("publisher");
  const first = await login(user);
  const row = await write(first, posts, "POST", draft("原稿", base), 201);
  revokeBeforeWrite(t, db, first);
  await write(
    first,
    own(row),
    "PATCH",
    { action: "edit", version: row.version, ...draft("未授权", base) },
    401,
  );
  const second = await login(user);
  assert.equal((await write(second, own(row), "GET")).title, row.title);
  const trash = await write(second, own(row), "PATCH", {
    action: "trash",
    version: row.version,
  });
  revokeBeforeWrite(t, db, second);
  await write(second, own(row), "DELETE", { version: trash.version }, 401);
  const third = await login(user);
  assert.equal((await write(third, own(row), "GET")).state, "trashed");
  revokeBeforeWrite(t, db, third);
  await write(third, posts, "POST", draft("新文章", base), 401);
  assert.equal(db.prepare("SELECT count(*) FROM articles").pluck().get(), 1);
});

test("an already revoked human session cannot approve even with an unchanged role and version", async (t) => {
  const { db, author, reviewer, admin, assign, write } = await newsroom(t);
  await assign("reviewer", 0);
  const row = await write(author, posts, "POST", draft("待核对"), 201);
  revokeBeforeWrite(t, db, reviewer);
  await write(reviewer, review(row), "POST", approve(row), 401);
  await write({}, posts + "/" + row.id, "GET", undefined, 404);
  assert.equal((await write(admin, review(row), "GET")).version, row.version);
  const published = await write(admin, review(row), "POST", approve(row));
  assert.equal(published.state, "published");
  revokeBeforeWrite(t, db, admin);
  await write(
    admin,
    "/api/operations/articles/" + row.id,
    "POST",
    {
      version: published.version,
      action: "take_down",
      reason: "旧会话不应下架",
    },
    401,
  );
  assert.equal((await write({}, posts + "/" + row.id, "GET")).title, row.title);
});

test("inconsistent legacy visibility cannot expose a private or withdrawn article via a public projection", async (t) => {
  const { db, register, login, write } = await attachmentSite(t);
  const author = await login(await register("archive"));
  const reader = await login(await register("visitor"));
  const current = await write(
    author,
    posts,
    "POST",
    draft("保留可读", base),
    201,
  );
  const row = await write(author, posts, "POST", draft("历史稿件", base), 201);
  const path = posts + "/" + row.id;
  await write(reader, path + "/comments", "POST", { body: "已有讨论" }, 201);
  await write(author, "/api/profile", "PUT", { pinnedId: row.id });
  // An old import can have a stale status flag. Do not rewrite it or infer ownership.
  for (const [visibility, hidden] of [
    ["private", null],
    ["public", "draft"],
    ["public", "trashed"],
  ]) {
    db.prepare(
      "UPDATE articles SET visibility=?,hidden_state=?,section='news' WHERE id=?",
    ).run(visibility, hidden, row.id);
    await write(reader, path, "GET", undefined, 404);
    await write(reader, path + "/comments", "GET", undefined, 404);
    await write(reader, path + "/comments", "POST", { body: "新评论" }, 404);
    for (const [user, url] of [
      [{}, posts],
      [reader, "/api/feed?section=news&hot=1"],
      [reader, "/api/profiles/" + row.profileId],
      [author, "/api/profile/export"],
    ]) {
      const data = await write(user, url, "GET");
      assert.ok(!JSON.stringify(data).includes(row.id), url);
    }
    await write(author, "/api/profile", "PUT", { pinnedId: row.id }, 400);
    assert.equal(
      (await write(reader, posts + "/" + current.id, "GET")).title,
      current.title,
    );
  }
});
