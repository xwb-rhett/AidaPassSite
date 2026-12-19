import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { createApp } from "../dist/app.js";
import { openDatabase, SCHEMA_VERSION } from "../dist/database.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const origin = "http://localhost:3000";
const sample = (fields = {}) => ({
  idempotencyKey: randomUUID(),
  section: "literacy",
  tag: "作品展示",
  title: "隔离测试",
  author: "访客",
  body: "正文",
  consent: true,
  ...fields,
});

async function fixture(t, prepare) {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-attachments-"));
  const uploadDir = join(dir, "uploads");
  const path = join(dir, "site.sqlite");
  mkdirSync(uploadDir);
  let db, server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await prepare?.({ dir, path, uploadDir });
  db = openDatabase(path);
  server = createApp(db, {
    origin,
    uploadDir,
    articleRoles: {},
    rateLimit: 1000,
    async profileFetch(_, { headers }) {
      const sub = headers.Authorization.slice(7);
      return ["A", "B"].includes(sub)
        ? Response.json({ sub })
        : new Response(null, { status: 401 });
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  function browser() {
    let cookie;
    async function request(path, user, method = "GET", body, headers = {}) {
      const binary = Buffer.isBuffer(body);
      const res = await fetch(base + path, {
        method,
        headers: {
          Origin: origin,
          "Content-Type": binary ? "image/png" : "application/json",
          ...(cookie && { Cookie: cookie }),
          ...(user && { Authorization: "Bearer " + user }),
          ...headers,
        },
        body: binary ? body : JSON.stringify(body),
      });
      if (res.headers.has("set-cookie"))
        cookie = res.headers.get("set-cookie").split(";")[0];
      return res;
    }
    async function write(path, user, method, body, expected) {
      const res = await request(path, user, method, body);
      const data = await res.json();
      assert.equal(res.status, expected, JSON.stringify(data));
      return data;
    }
    return {
      request,
      upload: async (user) =>
        (await write("/api/uploads", user, "POST", png, 201)).url,
      post: (user, body, status = 201) =>
        write("/api/articles", user, "POST", body, status),
      change: (row, action, fields = {}, status = 200) =>
        write(
          "/api/profile/articles/" + row.id,
          "A",
          action === "purge" ? "DELETE" : "PATCH",
          { action, version: row.version, ...fields },
          status,
        ),
      async check(url, user, expected) {
        const res = await request(url, user);
        assert.equal(res.status, expected, "image " + (user || "guest"));
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        assert.equal(res.headers.get("set-cookie"), null);
        if (expected === 200) {
          assert.equal(res.headers.get("etag"), null);
          assert.equal(res.headers.get("last-modified"), null);
          assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
        } else if (expected === 404) {
          assert.match(res.headers.get("content-type"), /^application\/json/);
          assert.deepEqual(await res.json(), { error: "图片不存在。" });
        }
      },
    };
  }
  return { db, browser, uploadDir, dir };
}

test("cover and inline files follow the article through private, draft, trash, restore and purge", async (t) => {
  const { browser, db } = await fixture(t);
  const writer = browser(),
    reader = browser(),
    otherDevice = browser();
  const cover = await writer.upload("A");
  const image = await writer.upload("A");
  const input = sample({ cover, body: "![正文](" + image + "){4:3 right 42}" });
  async function verify(publicRead, owner = 200) {
    for (const url of [cover, image]) {
      await reader.check(url, null, publicRead);
      await writer.check(url, "B", publicRead);
      await writer.check(url, null, publicRead);
      await otherDevice.check(url, "A", owner);
    }
  }
  await verify(404);
  let row = await writer.post("A", input);
  await verify(200);
  assert.equal((await otherDevice.post("A", input, 200)).id, row.id);
  row = await writer.change(row, "private");
  assert.equal((await reader.request("/api/articles/" + row.id)).status, 404);
  await verify(404);
  await writer.check(cover, "expired", 401);
  for (const method of ["GET", "HEAD"]) {
    const res = await reader.request(image, null, method, undefined, {
      Range: "bytes=0-4",
      "If-None-Match": "*",
    });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("content-range"), null);
  }
  const detail = await otherDevice.request(
    "/api/profile/articles/" + row.id,
    "A",
  );
  assert.equal((await detail.json()).body, input.body);
  row = await otherDevice.change(row, "edit", { ...input, title: "异地修改" });
  assert.equal(row.state, "private");
  await verify(404);
  for (const [action, state, status] of [
    ["trash", "trashed", 404],
    ["restore", "private", 404],
    ["withdraw", "draft", 404],
    ["trash", "trashed", 404],
    ["restore", "draft", 404],
    ["republish", "private", 404],
    ["public", "published", 200],
    ["withdraw", "draft", 404],
    ["republish", "published", 200],
    ["trash", "trashed", 404],
    ["restore", "published", 200],
    ["trash", "trashed", 404],
  ]) {
    row = await otherDevice.change(row, action);
    assert.equal(row.state, state);
    await verify(status);
  }
  await otherDevice.change(row, "purge");
  await verify(404, 404);
  await writer.post("A", sample({ cover }), 400);
  assert.equal(
    db.prepare("SELECT count(*) FROM article_uploads").pluck().get(),
    0,
  );
});

test("new guest uploads are blocked, but legacy previews still become account-owned on first attachment", async (t) => {
  const { browser, db, uploadDir } = await fixture(t);
  const writer = browser(),
    reader = browser();
  const visitor = await writer.request("/api/me/state");
  await visitor.arrayBuffer();
  const visitorToken = visitor.headers
    .get("set-cookie")
    .split(";")[0]
    .split("=")[1];
  const rejected = await writer.request("/api/uploads", null, "POST", png);
  assert.equal(rejected.status, 401);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  // Simulate an unattached visitor file created before account-only uploads.
  const filename = "a".repeat(32) + ".png";
  const url = "/api/uploads/" + filename;
  db.prepare(
    `INSERT INTO uploads(id,visitor_id,filename,mime,bytes,created_at)
     VALUES (?,?,?,'image/png',?,'2026-01-01T00:00:00.000Z')`,
  ).run(
    randomUUID(),
    createHash("sha256").update(visitorToken).digest("hex"),
    filename,
    png.length,
  );
  writeFileSync(join(uploadDir, filename), png);
  await writer.check(url, null, 200);
  await reader.check(url, null, 404);
  const inline = "![](" + url + ")";
  await reader.post("B", sample({ body: inline }), 400);
  let row = await writer.post(
    "A",
    sample({ body: inline, visibility: "private" }),
  );
  await writer.check(url, null, 404);
  await writer.check(url, "B", 404);
  await reader.check(url, "A", 200);
  const otherImage = await writer.upload("B");
  await writer.check(otherImage, "A", 404);
  await writer.post("B", sample({ cover: url }), 400);
  await writer.post(null, sample({ body: inline }), 401);
  await reader.post(
    "B",
    sample({ body: "![伪造](/api/uploads/abc.png)" }),
    400,
  );
  await reader.post(
    "B",
    sample({ body: "示例 `" + inline + "`\n\n~~~\n" + inline + "\n~~~" }),
  );
  await reader.check(url, "B", 404);
  await writer.change(
    row,
    "edit",
    sample({ body: "![](" + otherImage + ")", visibility: "public" }),
    400,
  );
  assert.deepEqual(
    db.prepare("SELECT version,status FROM articles WHERE id=?").get(row.id),
    { version: 1, status: "hidden" },
  );
  await reader.check(url, "A", 200);
  row = await reader.change(row, "public");
  await reader.post("B", sample({ body: inline }), 400);
  await reader.change(row, "private");
  await reader.check(url, "B", 404);
});

test("shared files keep every live reference, including after replacement and deletion", async (t) => {
  const { browser, db, uploadDir } = await fixture(t);
  const author = browser(),
    secondDevice = browser(),
    stranger = browser();
  const url = await author.upload("A"),
    replacement = await secondDevice.upload("A");
  const marker = "![](" + url + ")";
  let a = await author.post(
    "A",
    sample({ cover: url, body: marker + " " + marker }),
  );
  let b = await secondDevice.post(
    "A",
    sample({ body: "> " + marker + "\n\n- " + marker }),
  );
  const refs = () =>
    db
      .prepare(
        "SELECT count(*) FROM article_uploads WHERE upload_id=(SELECT id FROM uploads WHERE filename=?)",
      )
      .pluck()
      .get(url.split("/").pop());
  assert.equal(refs(), 2);
  a = await author.change(a, "private");
  await stranger.check(url, null, 200);
  b = await author.change(b, "edit", sample({ cover: replacement }));
  await stranger.check(url, null, 404);
  await stranger.check(replacement, null, 200);
  await secondDevice.check(url, "A", 200);
  assert.equal(refs(), 1);
  b = await secondDevice.change(b, "edit", sample({ cover: url }));
  await stranger.check(replacement, null, 404);
  await author.check(replacement, "A", 404);
  await author.change(await author.change(a, "trash"), "purge");
  assert.equal(refs(), 1);
  await stranger.check(url, null, 200);
  assert.ok(existsSync(join(uploadDir, url.split("/").pop())));
  await secondDevice.change(await secondDevice.change(b, "trash"), "purge");
  await stranger.check(url, null, 404);
  await author.check(url, "A", 404);
});

test("v7 upgrade restores only provable links, is repeatable, and leaves a usable paired rollback copy", async (t) => {
  const name = (key) => key.repeat(32) + ".png";
  const url = (key) => "/api/uploads/" + name(key);
  const { browser, db, dir } = await fixture(
    t,
    async ({ path, dir, uploadDir }) => {
      const v7 = new Database(path);
      try {
        v7.exec(`
        PRAGMA user_version=7;
        CREATE TABLE visitors (id TEXT PRIMARY KEY, created_at TEXT, last_seen TEXT);
        INSERT INTO visitors VALUES ('browser','old','old'),('different','old','old');
        CREATE TABLE uploads (id TEXT PRIMARY KEY, visitor_id TEXT, filename TEXT, mime TEXT, bytes INTEGER, created_at TEXT);
        CREATE TABLE profiles (id TEXT PRIMARY KEY, owner_hash TEXT, nickname TEXT, bio TEXT, avatar BLOB,
          avatar_version TEXT, avatar_color TEXT, plate TEXT, plate_visible INTEGER, pinned_id TEXT);
        CREATE TABLE articles (id TEXT PRIMARY KEY, visitor_id TEXT, idempotency_key TEXT, payload_hash TEXT,
          section TEXT, title TEXT, summary TEXT, body TEXT, tag TEXT, cover TEXT, author TEXT, status TEXT,
          created_at TEXT, profile_id TEXT, hidden_state TEXT, visibility TEXT);
      `);
        for (const id of ["A", "B"]) {
          v7.prepare(
            "INSERT INTO profiles (id,owner_hash,nickname) VALUES (?,?,?)",
          ).run(id, createHash("sha256").update(id).digest("hex"), id);
        }
        for (const key of "abcdef01") {
          if (key !== "1") writeFileSync(join(uploadDir, name(key)), png);
          if (key !== "e")
            v7.prepare(
              "INSERT INTO uploads VALUES (?, ?, ?, 'image/png', ?, 'old')",
            ).run(
              key,
              key === "c" ? "different" : "browser",
              name(key),
              png.length,
            );
        }
        v7.prepare(
          "INSERT INTO uploads VALUES ('duplicate','browser',?,'image/png',1,'old')",
        ).run(name("0"));
        const post =
          v7.prepare(`INSERT INTO articles(id,visitor_id,idempotency_key,section,body,cover,status,profile_id,hidden_state,visibility)
        VALUES (?,'browser',?,'literacy',?,?,?,?,?,?)`);
        post.run(
          "public",
          "1",
          "![](" + url("a") + ")",
          url("a"),
          "published",
          "A",
          null,
          "public",
        );
        post.run(
          "private",
          "2",
          "![](" + url("a") + ")",
          url("b"),
          "hidden",
          "A",
          "private",
          "private",
        );
        const bad = [..."ce01"]
          .map((key) => "![](" + url(key) + ")")
          .join("\n");
        post.run("mixed", "3", bad, url("f"), "published", "B", null, "public");
        post.run(
          "conflict",
          "4",
          "正文",
          url("f"),
          "hidden",
          "A",
          "draft",
          "private",
        );
        await v7.backup(join(dir, "snapshot.sqlite"));
        cpSync(uploadDir, join(dir, "snapshot-files"), { recursive: true });
      } finally {
        v7.close();
      }
      const first = openDatabase(path);
      try {
        assert.equal(
          first.pragma("user_version", { simple: true }),
          SCHEMA_VERSION,
        );
        assert.equal(
          first.prepare("SELECT count(*) FROM article_uploads").pluck().get(),
          4,
        );
      } finally {
        first.close();
      }
    },
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM article_uploads").pluck().get(),
    4,
  );
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  const other = browser();
  await other.check(url("a"), null, 200);
  await other.check(url("b"), null, 404);
  await other.check(url("b"), "B", 404);
  await other.check(url("b"), "A", 200);
  for (const key of "cdef01") {
    await other.check(url(key), null, 404);
    await other.check(url(key), "A", 404);
    await other.check(url(key), "B", 404);
  }
  const restored = join(dir, "restored.sqlite");
  cpSync(join(dir, "snapshot.sqlite"), restored);
  cpSync(join(dir, "snapshot-files"), join(dir, "restored-files"), {
    recursive: true,
  });
  const check = new Database(restored, { readonly: true });
  try {
    assert.equal(check.pragma("user_version", { simple: true }), 7);
    assert.equal(check.pragma("integrity_check", { simple: true }), "ok");
    assert.equal(
      check.prepare("SELECT count(*) FROM articles").pluck().get(),
      4,
    );
    assert.equal(
      check
        .prepare(
          "SELECT count(*) FROM sqlite_master WHERE name='article_uploads'",
        )
        .pluck()
        .get(),
      0,
    );
    assert.deepEqual(readFileSync(join(dir, "restored-files", name("b"))), png);
  } finally {
    check.close();
  }
});
