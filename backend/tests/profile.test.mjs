import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { openDatabase } from "../dist/database.js";
import { createApp } from "../dist/app.js";

const origin = "http://localhost:3000";
const first = "Bearer test-account-a";
const second = "Bearer test-account-b";
const sample = () => ({
  idempotencyKey: randomUUID(),
  section: "literacy",
  title: "我的作品",
  body: "正文",
  tag: "作品展示",
  author: "手动署名",
  consent: true,
});

// Existing guest bylines stay public and unowned after guest submissions close.
function legacyGuestPost(db) {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO articles(id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at)
     VALUES (?,?,'legacy','literacy','旧稿','摘要','游客正文','作品展示','同名','2026-01-01T00:00:00.000Z')`,
  ).run(id, randomUUID());
  return id;
}

const directNews = { articleRoles: { "private-user-id": "admin" } };

async function fixture(t, { rateLimit, articleRoles = {} } = {}) {
  const db = openDatabase(":memory:");
  const expired = new Set();
  const server = createApp(db, {
    origin,
    rateLimit,
    articleRoles,
    async profileFetch(url, init) {
      assert.equal(url, "https://identity.invalid/fixture");
      assert.equal(init.method, "GET");
      assert.equal(init.headers.Origin, origin);
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      if (expired.has(init.headers.Authorization))
        return new Response(null, { status: 401 });
      switch (init.headers.Authorization) {
        case first:
        case "Bearer renewed-a":
          return Response.json({
            sub: "private-user-id",
            email: "private@example.com",
            name: "private@example.com",
          });
        case second:
          return Response.json({
            sub: "",
            uid: "another-private-id",
            email: "private@example.com",
            is_anonymous: "false",
          });
        case "Bearer forbidden":
          return new Response(null, { status: 403 });
        case "Bearer anonymous-flag":
          return Response.json({ sub: "guest", is_anonymous: "true" });
        case "Bearer anon":
          return Response.json({ sub: "anonymous", is_anonymous: true });
        case "Bearer guest":
          return Response.json({ sub: "guest", scope: "anonymous" });
        case "Bearer blank":
          return Response.json({ email: "x@example.com" });
        case "Bearer offline":
          throw new Error("disconnected");
        case "Bearer unavailable":
          return new Response(null, { status: 503 });
        default:
          return new Response(null, { status: 401 });
      }
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((done) => server.close(done));
    db.close();
  });
  function browser() {
    let cookie;
    return async function call(
      path,
      authorization,
      body,
      method = body ? "PUT" : "GET",
    ) {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api" + path,
        {
          method,
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            ...(authorization ? { Authorization: authorization } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
          },
          body: body && JSON.stringify(body),
        },
      );
      if (response.headers.has("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      const data =
        response.headers.get("content-type") === "image/jpeg"
          ? Buffer.from(await response.arrayBuffer())
          : await response.json().catch(() => null);
      return { status: response.status, data };
    };
  }
  return {
    db,
    browser,
    call: browser(),
    expire: (token) => expired.add(token),
    base: "http://127.0.0.1:" + server.address().port,
  };
}

test("a stale client identity can veto a request but cannot establish ownership", async (t) => {
  const { base, db, call } = await fixture(t);
  const write = (token, id) =>
    fetch(base + "/api/profile", {
      method: "PUT",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-AidaPass-Account": encodeURIComponent(id),
        ...(token && { Authorization: token }),
      },
      body: JSON.stringify({ nickname: "保留原账号" }),
    });
  assert.equal((await write(null, "private-user-id")).status, 401);
  // A missing Authorization header must not turn an account post into
  // a public visitor submission if the client still expects a member.
  const missingToken = await fetch(base + "/api/articles", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "X-AidaPass-Account": "private-user-id",
    },
    body: JSON.stringify(sample()),
  });
  assert.equal(missingToken.status, 401);
  assert.equal(db.prepare("SELECT count(*) FROM articles").pluck().get(), 0);
  assert.equal((await write(second, "private-user-id")).status, 401);
  assert.equal(db.prepare("SELECT count(*) FROM profiles").pluck().get(), 0);
  assert.equal((await write(second, "another-private-id")).status, 200);
  assert.equal((await call("/profile", second)).data.profile.nickname, "保留原账号");
  assert.equal((await call("/profile/card", first)).data.profile, null);
});

test("migration keeps earlier posts and does not assign an owner from a legacy byline", (t) => {
  const path = join(tmpdir(), "aidapass-profile-" + randomUUID() + ".sqlite");
  const legacy = new Database(path);
  t.after(() => unlinkSync(path));
  try {
    legacy.exec(`
      CREATE TABLE articles (
        id TEXT PRIMARY KEY, visitor_id TEXT, idempotency_key TEXT, section TEXT,
        title TEXT, author TEXT, status TEXT, created_at TEXT
      );
      INSERT INTO articles VALUES ('old','shared-browser','key','news','旧稿','林野','published','2026-11-01');
      PRAGMA user_version = 4;
    `);
  } finally {
    legacy.close();
  }
  for (let i = 0; i < 2; i++) {
    const db = openDatabase(path);
    try {
      assert.deepEqual(
        db
          .prepare(
            "SELECT title, author, profile_id FROM articles WHERE id='old'",
          )
          .get(),
        { title: "旧稿", author: "林野", profile_id: null },
      );
      assert.deepEqual(db.pragma("foreign_key_check"), []);
    } finally {
      db.close();
    }
  }
});

test("v5 profiles stay visible after migration and retain privacy choices across restarts", (t) => {
  const path = join(tmpdir(), "aidapass-profile-" + randomUUID() + ".sqlite");
  const legacy = new Database(path);
  t.after(() => unlinkSync(path));
  try {
    legacy.exec(`
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY, owner_hash TEXT NOT NULL UNIQUE,
        nickname TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '',
        avatar BLOB, avatar_version TEXT, avatar_color TEXT, plate TEXT,
        plate_visible INTEGER NOT NULL DEFAULT 0, pinned_id TEXT
      );
      INSERT INTO profiles(id,owner_hash,nickname,bio) VALUES ('old','hash','林野','我的介绍');
      PRAGMA user_version = 5;
    `);
  } finally {
    legacy.close();
  }
  for (const visible of [1, 0]) {
    const db = openDatabase(path);
    try {
      assert.deepEqual(
        db
          .prepare(
            "SELECT bio, bio_visible, list_visible FROM profiles WHERE id='old'",
          )
          .get(),
        { bio: "我的介绍", bio_visible: visible, list_visible: visible },
      );
      if (visible)
        db.exec(
          "UPDATE profiles SET bio_visible=0,list_visible=0 WHERE id='old'",
        );
    } finally {
      db.close();
    }
  }
});

test("v6 migration keeps account ownership and does not reinterpret moderated rows as drafts", (t) => {
  const path = join(tmpdir(), "aidapass-v6-" + randomUUID() + ".sqlite");
  t.after(() => unlinkSync(path));
  const legacy = new Database(path);
  try {
    legacy.exec(`
      CREATE TABLE profiles (id TEXT PRIMARY KEY, owner_hash TEXT, nickname TEXT, pinned_id TEXT);
      INSERT INTO profiles VALUES ('p','hash','作者','post');
      CREATE TABLE articles (
        id TEXT PRIMARY KEY, visitor_id TEXT, idempotency_key TEXT, payload_hash TEXT, section TEXT,
        title TEXT, summary TEXT, body TEXT, tag TEXT, cover TEXT, author TEXT, status TEXT,
        created_at TEXT, profile_id TEXT REFERENCES profiles(id)
      );
      INSERT INTO articles VALUES
        ('post',NULL,'one','hash','news','标题','摘要','正文','AI 动态',NULL,'作者','published','2026-01-01','p'),
        ('hidden',NULL,'two','hash','news','隐藏','摘要','正文','AI 动态',NULL,'作者','hidden','2026-01-02','p');
      PRAGMA user_version=6;
    `);
  } finally {
    legacy.close();
  }
  for (let i = 0; i < 2; i++) {
    const db = openDatabase(path);
    try {
      assert.deepEqual(
        db
          .prepare(
            `
        SELECT profile_id, status, hidden_state, version, comments_enabled FROM articles ORDER BY id
      `,
          )
          .raw()
          .all(),
        [
          ["p", "hidden", null, 1, 1],
          ["p", "published", null, 1, 1],
        ],
      );
      assert.equal(
        db.prepare("SELECT pinned_id FROM profiles").pluck().get(),
        "post",
      );
      assert.deepEqual(db.pragma("foreign_key_check"), []);
    } finally {
      db.close();
    }
  }
});

test("profile verification rejects anonymous, expired and unavailable sessions without falling back to guest", async (t) => {
  const { db, call } = await fixture(t);
  assert.equal((await call("/profile")).status, 401);
  assert.equal((await call("/profile/export")).status, 401);
  for (const [header, status] of [
    ["Basic ignored", 401],
    ["Bearer anon", 401],
    ["Bearer guest", 401],
    ["Bearer anonymous-flag", 401],
    ["Bearer forbidden", 403],
    ["Bearer expired", 401],
    ["Bearer blank", 401],
    ["Bearer offline", 503],
    ["Bearer unavailable", 503],
  ]) {
    assert.equal((await call("/profile", header)).status, status);
    assert.equal((await call("/profile/export", header)).status, status);
    assert.equal(
      (await call("/articles", header, sample(), "POST")).status,
      status,
    );
  }
  assert.deepEqual((await call("/profile/card", first)).data, {
    profile: null,
    articleRole: "author",
  });
  assert.equal(db.prepare("SELECT count(*) FROM profiles").pluck().get(), 0);
  assert.deepEqual((await call("/articles")).data, []);
});

test("profile creation, partial updates and public visibility are isolated by cloud account", async (t) => {
  const { call, browser } = await fixture(t);
  const { profile: a, articles } = (await call("/profile", first)).data;
  assert.match(a.id, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(a), /private|@|owner|hash/i);
  assert.deepEqual(articles, []);
  assert.equal((await browser()("/profile", first)).data.profile.id, a.id);
  const b = (await call("/profile", second)).data.profile;
  assert.notEqual(a.id, b.id);
  const save = await call("/profile", first, {
    id: b.id,
    ownerId: b.id,
    articleRole: "admin",
    nickname: "  林野 ",
    bio: "尝试做点小作品",
    plate: "IDTE",
    avatarColor: "#1D4ED8",
  });
  assert.equal(save.data.profile.id, a.id);
  assert.equal(save.data.profile.nickname, "林野");
  assert.equal(save.data.profile.plate, "IDTE");
  assert.deepEqual((await call("/profile/card", first)).data, {
    profile: save.data.profile,
    articleRole: "author",
  });
  const path = "/profiles/" + a.id;
  const publicData = (await call(path)).data;
  assert.equal(publicData.profile.plate, null);
  assert.equal(publicData.profile.plateVisible, undefined);
  assert.equal(publicData.profile.articleRole, undefined);
  assert.doesNotMatch(JSON.stringify(publicData), /IDTE|private|@|owner|hash/i);
  await call("/profile", first, { plateVisible: true });
  assert.equal((await call(path)).data.profile.plate, "IDTE");
  assert.deepEqual((await call("/profile", second)).data.profile, b);
  assert.equal((await call("/profiles/missing")).status, 404);
  for (const invalid of [
    { nickname: " " },
    { nickname: "private@example.com" },
    { nickname: "a".repeat(21) },
    { bio: "a".repeat(101) },
    { bioVisible: "false" },
    { listVisible: null },
    { avatarColor: "black" },
    { plate: "TEST" },
    { plateVisible: "1" },
    { avatar: "https://example.com/avatar" },
    { avatar: "data:image/jpeg;base64,abcd" },
    { avatar: "data:image/jpeg;base64," + "A".repeat(90000) },
  ])
    assert.equal((await call("/profile", first, invalid)).status, 400);
  assert.equal((await call(path)).data.profile.nickname, "林野");
});

test("profile privacy hides the bio and list independently without unpublishing articles or losing the pin", async (t) => {
  const { call } = await fixture(t);
  const { profile } = (await call("/profile", first, { bio: "我的介绍" })).data;
  assert.equal(profile.bioVisible, true);
  assert.equal(profile.listVisible, true);
  const { id } = (await call("/articles", first, sample(), "POST")).data;
  const path = "/profiles/" + profile.id;
  await call("/profile", first, { pinnedId: id, bioVisible: false });
  const noBio = (await call(path)).data;
  assert.equal(noBio.profile.bio, "");
  assert.equal(noBio.profile.bioVisible, undefined);
  assert.equal(noBio.profile.listVisible, true);
  assert.equal(noBio.profile.pinnedId, id);
  assert.equal(noBio.articles[0].id, id);

  const owner = (await call("/profile", first, { listVisible: false })).data;
  assert.equal(owner.profile.bio, "我的介绍");
  assert.equal(owner.profile.bioVisible, false);
  assert.equal(owner.profile.listVisible, false);
  assert.equal(owner.profile.pinnedId, id);
  assert.equal(owner.articles[0].id, id);
  assert.deepEqual((await call("/profile", first)).data, owner);
  assert.deepEqual(
    (await call("/profile/card", first)).data.profile,
    owner.profile,
  );
  const hidden = (await call(path, second)).data;
  assert.equal(hidden.profile.bio, "");
  assert.equal(hidden.profile.listVisible, false);
  assert.equal(hidden.profile.pinnedId, null);
  assert.deepEqual(hidden.articles, []);
  const { items } = (await call("/feed?section=literacy")).data;
  assert.equal(items.find((item) => item.id === id).profileId, profile.id);
  assert.equal((await call("/articles/" + id)).data.profileId, profile.id);
  await call("/profile", first, { bioVisible: true });
  const noList = (await call(path)).data;
  assert.equal(noList.profile.bio, "我的介绍");
  assert.deepEqual(noList.articles, []);
  await call("/profile", first, { listVisible: true });
  assert.equal((await call(path)).data.profile.pinnedId, id);
});

test("profile export includes only the authenticated owner's profile and full published articles", async (t) => {
  const { call, db } = await fixture(t, directNews);
  const { profile } = (
    await call("/profile", first, {
      nickname: "同名",
      bio: "个人简介",
      bioVisible: false,
      listVisible: false,
      plate: "IDTE",
    })
  ).data;
  const other = (await call("/profile", second, { nickname: "同名" })).data
    .profile;
  const input = {
    ...sample(),
    summary: "摘要",
    body: "正文第一段\n\n正文第二段",
  };
  const own = (await call("/articles", first, input, "POST")).data;
  const newsInput = {
    ...sample(),
    section: "news",
    tag: "AI 动态",
    body: "资讯原文",
  };
  const news = (await call("/articles", first, newsInput, "POST")).data;
  const hidden = (await call("/articles", first, sample(), "POST")).data;
  db.prepare("UPDATE articles SET status='hidden' WHERE id=?").run(hidden.id);
  assert.equal(
    (await call("/articles", second, { ...sample(), author: "同名" }, "POST"))
      .status,
    201,
  );
  const legacy = legacyGuestPost(db);
  assert.equal((await call("/articles/" + legacy)).data.profileId, null);
  const owner = (await call("/profile", first)).data;
  const bodies = new Map([
    [own.id, input.body],
    [news.id, newsInput.body],
  ]);
  assert.equal(owner.articles.length, 2);
  for (const article of owner.articles) {
    assert.equal(article.body, undefined);
    assert.ok(bodies.has(article.id));
  }
  const result = await call("/profile/export?profileId=" + other.id, first);
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, {
    profile,
    articles: owner.articles.map((article) => ({
      ...article,
      body: bodies.get(article.id),
    })),
  });
  assert.doesNotMatch(
    JSON.stringify(result.data),
    /private|owner|hash|visitor|idempotency|token|test-account|email/i,
  );
});

test("switching accounts with identical email and nickname separates hidden profile fields, managed posts and exports", async (t) => {
  const { call, browser } = await fixture(t);
  const otherDevice = browser();
  const { profile: a } = (
    await call("/profile", first, {
      nickname: "同名",
      bio: "甲的简介",
      plate: "CAVW",
      plateVisible: true,
    })
  ).data;
  const create = async (token, title, visibility = "public") => {
    const result = await call(
      "/articles",
      token,
      { ...sample(), title, body: title + "原文", visibility },
      "POST",
    );
    assert.equal(result.status, 201);
    return result.data;
  };
  const post = await create(first, "甲公开稿");
  const hidden = await create(first, "甲私密稿", "private");
  const draft = await create(first, "甲草稿");
  const trash = await create(first, "甲回收稿");
  for (const [row, action] of [
    [draft, "withdraw"],
    [trash, "trash"],
  ]) {
    const result = await call(
      "/profile/articles/" + row.id,
      first,
      { action, version: row.version },
      "PATCH",
    );
    assert.equal(result.status, 200);
  }
  const owner = (
    await call("/profile", first, {
      pinnedId: post.id,
      bioVisible: false,
      plateVisible: false,
      listVisible: false,
    })
  ).data;
  assert.equal(owner.managed.length, 4);

  const { profile: b } = (
    await call("/profile", second, { nickname: "同名", bio: "乙的简介" })
  ).data;
  assert.notEqual(b.id, a.id);
  const bPost = await create(second, "乙公开稿");
  const bManaged = (await call("/profile", second)).data.managed;
  assert.deepEqual(
    bManaged.map((row) => row.id),
    [bPost.id],
  );
  for (const token of [undefined, second]) {
    const publicPage = (await call("/profiles/" + a.id, token)).data;
    assert.equal(publicPage.profile.bio, "");
    assert.equal(publicPage.profile.plate, null);
    assert.equal(publicPage.profile.pinnedId, null);
    assert.deepEqual(publicPage.articles, []);
    assert.equal(publicPage.managed, undefined);
    assert.equal(
      (await call("/articles/" + post.id, token)).data.authorPlate,
      null,
    );
    for (const row of [hidden, draft, trash]) {
      assert.equal((await call("/articles/" + row.id, token)).status, 404);
      assert.equal(
        (await call("/profile/articles/" + row.id, token)).status,
        token ? 404 : 401,
      );
    }
  }
  const bExport = (await call("/profile/export?profileId=" + a.id, second))
    .data;
  assert.deepEqual(bExport.profile, b);
  assert.deepEqual(
    bExport.articles.map((row) => row.id),
    [bPost.id],
  );
  assert.doesNotMatch(JSON.stringify(bExport), /甲|CAVW/);
  assert.deepEqual((await call("/profile", first)).data, owner);
  assert.deepEqual((await otherDevice("/profile", first)).data, owner);
  assert.equal(
    (await otherDevice("/profile/articles/" + draft.id, first)).data.body,
    draft.body,
  );
  const aExport = (await otherDevice("/profile/export", first)).data;
  assert.deepEqual(aExport.profile, owner.profile);
  assert.deepEqual(
    aExport.articles.map((row) => row.body),
    [post.body],
  );
  assert.equal(aExport.managed, undefined);
});

test("expiry of a previously accepted token blocks reads and writes even with the original visitor cookie", async (t) => {
  const { call, expire } = await fixture(t);
  const item = (await call("/articles", first, sample(), "POST")).data;
  const path = "/profile/articles/" + item.id;
  const trashed = (
    await call(path, first, { action: "trash", version: item.version }, "PATCH")
  ).data;
  assert.equal(trashed.state, "trashed");
  const { version } = trashed;
  const before = (await call("/profile", first)).data;
  expire(first);
  for (const [route, method, body] of [
    ["/profile", "GET"],
    ["/profile/card", "GET"],
    ["/profile/export", "GET"],
    ["/profile", "PUT", { nickname: "不应写入" }],
    ["/articles", "POST", sample()],
    [path, "GET"],
    [path, "PATCH", { action: "restore", version }],
    [path, "DELETE", { version }],
  ]) {
    assert.equal(
      (await call(route, first, body, method)).status,
      401,
      method + " " + route,
    );
  }
  assert.deepEqual((await call("/articles")).data, []);
  assert.deepEqual((await call("/profile", "Bearer renewed-a")).data, before);
  assert.deepEqual((await call(path, "Bearer renewed-a")).data, trashed);
});

test("visitor state and enquiries follow the browser cookie across account changes, not the WorkBuddy profile", async (t) => {
  const { call, browser } = await fixture(t);
  const otherDevice = browser();
  const { profile } = (await call("/profile", first)).data;
  const initial = (await call("/me/state")).data;
  const { gear } = (await call("/content/catalog")).data;
  const bag = [{ productId: gear[0].id, quantity: 1 }];
  assert.equal(
    (await call("/me/state", first, { ...initial, bag })).status,
    200,
  );
  const request = await call(
    "/requests/inquiry",
    first,
    {
      idempotencyKey: randomUUID(),
      name: "本浏览器申请",
      email: "contact@example.test",
      consent: true,
    },
    "POST",
  );
  assert.equal(request.status, 201);
  const detail = "/requests/" + request.data.id;
  for (const token of [second, undefined, first]) {
    assert.deepEqual((await call("/me/state", token)).data.bag, bag);
    assert.deepEqual((await call("/requests", token)).data, [request.data]);
    assert.deepEqual((await call(detail, token)).data, request.data);
  }
  assert.deepEqual(
    (await otherDevice("/profile", first)).data.profile,
    profile,
  );
  assert.deepEqual((await otherDevice("/me/state", first)).data, initial);
  assert.deepEqual((await otherDevice("/requests", first)).data, []);
  assert.equal((await otherDevice(detail, first)).status, 404);
  assert.doesNotMatch(
    JSON.stringify((await call("/profile/export", first)).data),
    /contact@example|本浏览器申请|productId/,
  );
});

test("profile export shares the standard API rate limit", async (t) => {
  const { call } = await fixture(t, { rateLimit: 1 });
  assert.equal((await call("/profile", first)).status, 200);
  assert.equal((await call("/profile/export", first)).status, 429);
});

test("verified publications use a stable public profile, live nickname, plate and avatar; guests stay unlinked", async (t) => {
  const { call, browser, db } = await fixture(t);
  const jpeg = Buffer.from(
    "ffd8ffc0000b080001000101011100ffda0008010100003f002bffd9",
    "hex",
  );
  const { profile: a } = (
    await call("/profile", first, {
      nickname: "同名",
      plate: "CAVW",
      plateVisible: true,
      avatar: "data:image/jpeg;base64," + jpeg.toString("base64"),
    })
  ).data;
  const { profile: b } = (await call("/profile", second, { nickname: "同名" }))
    .data;
  const path = "/profiles/" + a.id;
  const forged = await call(
    "/articles",
    undefined,
    { ...sample(), author: "同名", profileId: a.id },
    "POST",
  );
  assert.equal(forged.status, 401);
  const legacy = legacyGuestPost(db);
  assert.equal((await call("/articles/" + legacy)).data.profileId, null);
  const input = { ...sample(), profileId: b.id };
  const created = await call("/articles", first, input, "POST");
  assert.equal(created.status, 201);
  assert.equal(created.data.profileId, a.id);
  assert.equal(created.data.author, "同名");
  assert.equal(created.data.authorPlate, "CAVW");
  assert.equal(created.data.authorAvatar, true);
  assert.deepEqual((await call(path + "/avatar")).data, jpeg);
  const id = created.data.id;
  assert.equal((await call("/articles", second, input, "POST")).status, 409);
  assert.equal((await call("/articles", undefined, input, "POST")).status, 401);
  assert.equal((await call("/profile", second, { pinnedId: id })).status, 400);
  assert.equal(
    (await call("/profile", first, { pinnedId: legacy })).status,
    400,
  );
  assert.equal((await call("/profile", first, { pinnedId: id })).status, 200);
  await call("/profile", first, {
    nickname: "新昵称",
    plateVisible: false,
    avatar: null,
  });
  const again = await browser()("/articles", first, input, "POST");
  assert.equal(again.status, 200);
  assert.equal(again.data.id, id);
  assert.equal((await call(path + "/avatar")).status, 204);
  assert.deepEqual((await call("/profiles/" + b.id)).data.articles, []);
  const timeline = (await call(path)).data;
  assert.equal(timeline.profile.pinnedId, id);
  assert.equal(timeline.articles.length, 1);
  assert.equal(timeline.articles[0].body, undefined);
  const feed = (
    await call("/feed?section=literacy&q=" + encodeURIComponent("新昵称"))
  ).data;
  assert.equal(feed.items.length, 1);
  for (const item of [
    timeline.articles[0],
    feed.items[0],
    (await call("/articles")).data.find((row) => row.id === id),
    (await call("/articles/" + id)).data,
  ]) {
    assert.equal(item.author, "新昵称");
    assert.equal(item.authorPlate, null);
    assert.equal(item.authorAvatar, false);
    assert.equal(item.profileId, a.id);
    assert.doesNotMatch(
      JSON.stringify(item),
      /private|owner|hash|CAVW|base64/i,
    );
  }
  db.prepare("UPDATE articles SET status='hidden' WHERE id=?").run(id);
  const hidden = (await call(path)).data;
  assert.deepEqual(hidden.articles, []);
  assert.equal(hidden.profile.pinnedId, null);
  assert.equal((await call("/profile", first, { pinnedId: id })).status, 400);
  assert.equal((await call("/articles/" + id)).status, 404);
});

test("article management requires the account owner and respects legacy moderation", async (t) => {
  const { call, browser, db } = await fixture(t);
  await call("/profile", first, { nickname: "同名" });
  await call("/profile", second, { nickname: "同名" });
  const guest = (await call("/articles/" + legacyGuestPost(db))).data;
  assert.equal(guest.commentsEnabled, false);
  assert.equal(
    (await call("/profile/articles/" + guest.id, first)).status,
    404,
  );
  const item = (await call("/articles", first, sample(), "POST")).data;
  const path = "/profile/articles/" + item.id;
  assert.equal(item.version, 1);
  assert.equal(item.commentsEnabled, true);
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path, second)).status, 404);
  assert.deepEqual((await call("/profile", second)).data.managed, []);
  assert.deepEqual((await browser()(path, first)).data, item);
  const mutation = {
    action: "trash",
    version: item.version,
    profileId: item.profileId,
  };
  for (const method of ["PATCH", "DELETE"]) {
    assert.equal((await call(path, undefined, mutation, method)).status, 401);
    assert.equal((await call(path, second, mutation, method)).status, 404);
  }
  assert.equal((await call(path, first, mutation, "DELETE")).status, 409);
  db.prepare("UPDATE articles SET status='hidden' WHERE id=?").run(item.id);
  assert.deepEqual((await call("/profile", first)).data.managed, []);
  assert.equal((await call(path, first)).status, 404);
  assert.equal((await call(path, first, mutation, "PATCH")).status, 404);
});

test("editing preserves identity, rejects stale changes and keeps hidden content off every public surface", async (t) => {
  const { call, browser } = await fixture(t, directNews);
  const input = sample();
  const item = (await call("/articles", first, input, "POST")).data;
  const path = "/profile/articles/" + item.id;
  const patch = (version, action, fields = {}) =>
    call(path, first, { version, action, ...fields }, "PATCH");
  const edit = {
    ...input,
    title: "更新后的作品",
    body: "修改后的正文",
    section: "news",
    tag: "AI 动态",
    author: "伪造署名",
    profileId: "冒名",
  };
  assert.equal((await patch(1, "edit", { ...edit, title: "" })).status, 400);
  assert.equal(
    (await patch(1, "edit", { ...edit, consent: false })).status,
    400,
  );
  assert.equal(
    (await patch(1, "edit", { ...edit, tag: "作品展示" })).status,
    400,
  );
  assert.equal(
    (await patch(1, "edit", { ...edit, publish: false })).status,
    409,
  );
  assert.equal(
    (await patch(1, "comments", { commentsEnabled: 1 })).status,
    400,
  );
  const changed = await patch(1, "edit", edit);
  assert.equal(changed.status, 200);
  assert.equal(changed.data.version, 2);
  assert.equal(changed.data.author, item.author);
  assert.equal(changed.data.profileId, item.profileId);
  assert.equal(changed.data.createdAt, item.createdAt);
  assert.ok(changed.data.updatedAt >= item.createdAt);
  assert.equal((await patch(1, "trash")).status, 409);
  assert.equal((await call("/articles", first, input, "POST")).status, 409);
  const detail = "/articles/" + item.id;
  assert.equal((await call(detail)).data.body, edit.body);
  assert.deepEqual((await call("/feed?section=literacy")).data.tags, []);
  assert.deepEqual((await call("/feed?section=news")).data.tags, [edit.tag]);
  assert.equal(
    (await patch(2, "comments", { commentsEnabled: false })).status,
    200,
  );
  assert.equal((await call(detail)).data.commentsEnabled, false);
  assert.equal(
    (await call("/profile", first, { pinnedId: item.id })).status,
    200,
  );
  assert.equal((await patch(3, "private")).data.state, "private");
  const owner = (await call("/profile", first)).data;
  assert.deepEqual(owner.articles, []);
  assert.equal(owner.managed[0].body, undefined);
  assert.equal(owner.managed[0].title, edit.title);
  assert.equal(owner.profile.pinnedId, null);
  assert.equal(
    (await call("/profile", first, { pinnedId: item.id })).status,
    400,
  );
  assert.equal((await call(detail)).status, 404);
  assert.deepEqual((await call("/articles")).data, []);
  assert.deepEqual((await call("/feed?section=news")).data.tags, []);
  assert.deepEqual((await call("/feed?section=news")).data.items, []);
  const visitor = (await call("/profiles/" + item.profileId)).data;
  assert.deepEqual(visitor.articles, []);
  assert.equal(visitor.managed, undefined);
  assert.deepEqual((await call("/profile/export", first)).data.articles, []);
  assert.equal((await patch(4, "public")).data.state, "published");
  assert.equal((await call("/profile", first)).data.profile.pinnedId, null);
  assert.equal((await patch(5, "trash")).data.previousState, "published");
  assert.equal((await call(detail)).status, 404);
  assert.equal((await patch(6, "edit", edit)).status, 409);
  assert.equal((await patch(6, "restore")).data.state, "published");
  assert.equal((await call(detail)).data.title, edit.title);
  assert.equal((await patch(7, "trash")).status, 200);
  assert.equal((await call(path, first, { version: 7 }, "DELETE")).status, 409);
  assert.equal(
    (await call(path, second, { version: 8 }, "DELETE")).status,
    404,
  );
  assert.deepEqual((await call(path, first, { version: 8 }, "DELETE")).data, {
    ok: true,
  });
  assert.equal((await call(path, first)).status, 404);
  assert.equal(
    (await browser()("/articles", first, input, "POST")).status,
    409,
  );
  assert.deepEqual((await call("/profile", first)).data.managed, []);
});

test("private publication, draft edits and trash/restore preserve the intended audience", async (t) => {
  const { call } = await fixture(t);
  const input = { ...sample(), visibility: "private", commentsEnabled: false };
  assert.equal((await call("/articles", undefined, input, "POST")).status, 401);
  const post = await call("/articles", first, input, "POST");
  assert.equal(post.status, 201);
  assert.equal(post.data.state, "private");
  assert.equal(post.data.commentsEnabled, false);
  assert.equal((await call("/articles", first, input, "POST")).status, 200);
  const path = "/profile/articles/" + post.data.id;
  const detail = "/articles/" + post.data.id;
  const patch = async (version, action, fields = {}) =>
    (await call(path, first, { version, action, ...fields }, "PATCH")).data;
  assert.equal((await patch(1, "trash")).previousState, "private");
  assert.equal((await patch(2, "restore")).state, "private");
  assert.equal((await patch(3, "withdraw")).state, "draft");
  const draft = await patch(4, "edit", { ...sample(), publish: false });
  assert.equal(draft.state, "draft");
  assert.equal(draft.visibility, "private");
  assert.equal((await patch(5, "trash")).previousState, "draft");
  assert.equal((await patch(6, "restore")).state, "draft");
  assert.equal((await patch(7, "republish")).state, "private");
  assert.equal((await call(detail)).status, 404);
  assert.equal((await patch(8, "withdraw")).state, "draft");
  assert.equal(
    (
      await patch(9, "edit", {
        ...input,
        visibility: "public",
        commentsEnabled: true,
      })
    ).state,
    "published",
  );
  assert.equal((await call(detail)).data.commentsEnabled, true);
  assert.equal((await patch(10, "withdraw")).state, "draft");
  assert.equal((await call(detail)).status, 404);
  assert.equal((await patch(11, "republish")).state, "published");
});

test("editing allows existing images across browsers and requires ownership of new uploads", async (t) => {
  const { db, call, browser } = await fixture(t);
  await call("/me/state");
  const addUpload = (name) => {
    const filename = name.repeat(32) + ".jpg";
    db.prepare(
      `
      INSERT INTO uploads (id,visitor_id,filename,mime,bytes,created_at)
        SELECT ?,id,?,'image/jpeg',100,created_at
        FROM visitors ORDER BY created_at DESC LIMIT 1
    `,
    ).run(randomUUID(), filename);
    return "/api/uploads/" + filename;
  };
  const cover = addUpload("a");
  const photo = addUpload("b");
  const unrelated = addUpload("c");
  const input = { ...sample(), cover, body: "插图\n![图](" + photo + ")" };
  const { id } = (await call("/articles", first, input, "POST")).data;
  const path = "/profile/articles/" + id;
  const other = browser();
  const edit = (version, cover) =>
    other(path, first, { ...input, action: "edit", version, cover }, "PATCH");
  assert.equal((await edit(1, cover)).status, 200);
  assert.equal((await edit(2, photo)).status, 200);
  assert.equal((await edit(3, unrelated)).status, 400);
  assert.equal((await edit(3, addUpload("d"))).status, 200);
});

test("feed events invalidate both sides of a move and never disclose private activity", async (t) => {
  const { base, call } = await fixture(t, directNews);
  const controller = new AbortController();
  const streams = [];
  try {
    for (const section of ["news", "literacy"]) {
      const response = await fetch(
        base + "/api/feed/events?section=" + section,
        {
          signal: controller.signal,
        },
      );
      const stream = { data: "" };
      stream.done = (async () => {
        for await (const chunk of response.body)
          stream.data += new TextDecoder().decode(chunk);
      })().catch((error) => {
        if (error.name !== "AbortError") throw error;
      });
      streams.push(stream);
    }
    const input = { ...sample(), visibility: "private" };
    const { id } = (await call("/articles", first, input, "POST")).data;
    const path = "/profile/articles/" + id;
    const update = async (version, action, fields = {}) => {
      const result = await call(
        path,
        first,
        { action, version, ...fields },
        "PATCH",
      );
      assert.equal(result.status, 200);
    };
    await update(1, "comments", { commentsEnabled: false });
    await update(2, "public");
    await update(3, "edit", { ...sample(), section: "news", tag: "AI 动态" });
    await update(4, "withdraw");
    await update(5, "trash");
    await new Promise((done) => setTimeout(done, 100));
  } finally {
    controller.abort();
    await Promise.all(streams.map((stream) => stream.done));
  }
  for (const stream of streams)
    assert.deepEqual(stream.data.match(/^data: .+$/gm), [
      "data: changed",
      "data: changed",
    ]);
});

test("concurrent owner writes use compare-and-swap and purging does not bypass the publication limit", async (t) => {
  const { call, browser } = await fixture(t);
  const { id } = (await call("/articles", first, sample(), "POST")).data;
  const path = "/profile/articles/" + id;
  const writes = await Promise.all(
    ["A", "B"].map((title) =>
      browser()(
        path,
        first,
        {
          ...sample(),
          title,
          action: "edit",
          version: 1,
        },
        "PATCH",
      ),
    ),
  );
  assert.deepEqual(writes.map((row) => row.status).sort(), [200, 409]);
  const winner = writes.find((row) => row.status === 200).data;
  assert.deepEqual((await call(path, first)).data, winner);
  assert.equal(
    (await call(path, first, { version: 2, action: "trash" }, "PATCH")).status,
    200,
  );
  assert.equal((await call(path, first, { version: 3 }, "DELETE")).status, 200);
  for (let i = 0; i < 4; i++)
    assert.equal(
      (await call("/articles", first, sample(), "POST")).status,
      201,
    );
  assert.equal((await call("/articles", first, sample(), "POST")).status, 429);
});
