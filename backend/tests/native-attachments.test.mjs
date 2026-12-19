import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { readdirSync } from "node:fs";
import { attachmentSite } from "./native-attachment-fixture.mjs";

const path = "/api/profile/articles/";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
function post(fields) {
  return {
    section: "literacy",
    tag: "作品展示",
    title: "自有账号附件核对",
    consent: true,
    body: "正文",
    idempotencyKey: randomUUID(),
    ...fields,
  };
}

test("two author devices and a separate reader follow the same cover and inline URL across every visibility transition", async (t) => {
  const { register, login, upload, verifyImage, request, write, db } =
    await attachmentSite(t);
  const author = await register("author"),
    other = await register("reader");
  const desktop = await login(author),
    phone = await login(author),
    reader = await login(other);
  const cover = await upload(desktop),
    image = await upload(desktop);
  const copy = post({
    cover,
    body: "账号隔离\n\n![正文](" + image + "){4:3 right 42}",
  });
  const direct = { Cookie: desktop.Cookie };
  const verify = async (publicStatus, authorStatus = 200) => {
    for (const url of [cover, image]) {
      await verifyImage({}, url, publicStatus);
      await verifyImage(reader, url, publicStatus);
      await verifyImage(direct, url, publicStatus);
      await verifyImage(desktop, url, authorStatus);
      await verifyImage(phone, url, authorStatus);
    }
  };
  await verify(404);
  await write(reader, "/api/articles", "POST", post({ cover }), 400);
  let row = await write(desktop, "/api/articles", "POST", copy, 201);
  assert.equal(row.state, "published");
  await verify(200);
  await write(reader, "/api/articles", "POST", post({ body: copy.body }), 400);
  const change = async (action, state, extras = {}) => {
    row = await write(phone, path + row.id, "PATCH", {
      action,
      version: row.version,
      ...extras,
    });
    assert.equal(row.state, state);
  };
  await change("private", "private");
  await verify(404);
  await write(reader, path + row.id, "GET", undefined, 404);
  const privateCopy = await write(phone, path + row.id, "GET");
  assert.equal(privateCopy.body, copy.body);
  await change("edit", "private", { ...copy, title: "第二台设备编辑" });
  await verify(404);
  for (const url of [cover, image]) {
    const range = await request(phone, url, "GET", undefined, {
      Range: "bytes=0-3",
    });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(
      Buffer.from(await range.arrayBuffer()),
      Buffer.from([137, 80, 78, 71]),
    );
    const outside = await request(phone, url, "GET", undefined, {
      Range: "bytes=999999-",
    });
    assert.equal(outside.status, 404);
    assert.equal(outside.headers.get("content-range"), null);
    assert.match(outside.headers.get("content-type"), /^application\/json/);
    assert.deepEqual(await outside.json(), { error: "图片不存在。" });
    for (const headers of [{}, reader]) {
      for (const method of ["GET", "HEAD"]) {
        for (const conditions of [
          { Range: "bytes=0-3" },
          { "If-None-Match": "*" },
          { "If-Modified-Since": "Sat, 01 Jan 2050 00:00:00 GMT" },
        ]) {
          const response = await request(
            headers,
            url,
            method,
            undefined,
            conditions,
          );
          assert.equal(response.status, 404);
          assert.equal(
            response.headers.get("cache-control"),
            "private, no-store",
          );
          assert.equal(response.headers.get("content-range"), null);
          assert.doesNotMatch(
            response.headers.get("content-type") ?? "",
            /^image/,
          );
          if (method === "HEAD")
            assert.equal((await response.arrayBuffer()).byteLength, 0);
          else
            assert.deepEqual(await response.json(), { error: "图片不存在。" });
        }
      }
    }
  }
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
    await change(action, state);
    await verify(status);
  }
  await write(phone, path + row.id, "DELETE", {
    action: "purge",
    version: row.version,
  });
  await verify(404, 404);
  assert.equal(
    db.prepare("SELECT count(*) FROM article_uploads").pluck().get(),
    0,
  );
  await write(desktop, "/api/articles", "POST", post({ cover }), 400);
});

test("failed ownership persistence leaves no orphan file and preserves older attachments", async (t) => {
  const { db, register, login, upload, verifyImage, write, uploadDir } =
    await attachmentSite(t);
  const member = await login(await register("filesafe"));
  const keep = await upload(member);
  const before = readdirSync(uploadDir);
  db.exec(
    "CREATE TEMP TRIGGER bad_insert BEFORE INSERT ON uploads BEGIN SELECT RAISE(ABORT, 'fixture'); END",
  );
  const logs = t.mock.method(console, "error", () => {});
  const result = await write(member, "/api/uploads", "POST", png, 500);
  assert.equal(logs.mock.callCount(), 1);
  assert.doesNotMatch(result.error, /SQLITE|fixture|\.png/);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 1);
  assert.deepEqual(readdirSync(uploadDir), before);
  await verifyImage(member, keep, 200);
});

test("a shared browser keeps the same visitor but cannot carry an account's private previews across a login or revocation", async (t) => {
  const { register, login, upload, verifyImage, write } =
    await attachmentSite(t);
  const author = await register("first_writer");
  const first = await login(author);
  const second = await login(author);
  const cover = await upload(first);
  const body = await upload(first);
  await write(
    first,
    "/api/articles",
    "POST",
    post({ cover, visibility: "private" }),
    201,
  );
  const other = await login(await register("next_writer"), first);
  assert.equal(other.Cookie.split(";")[0], first.Cookie.split(";")[0]);
  assert.notEqual(other["X-AidaPass-Account"], first["X-AidaPass-Account"]);
  for (const url of [cover, body]) {
    await verifyImage(first, url, 401);
    await verifyImage(other, url, 404);
    await verifyImage({ ...first, Cookie: other.Cookie }, url, 401);
    await verifyImage(
      { "X-AidaPass-Account": first["X-AidaPass-Account"] },
      url,
      401,
    );
    await verifyImage({ Cookie: other.Cookie }, url, 404);
    await verifyImage(second, url, 200);
    await write(other, "/api/articles", "POST", post({ cover: url }), 400);
  }
  const returned = await login(author, other);
  const { items } = await write(returned, "/api/auth/sessions", "GET");
  const oldDevice = items.find((item) => !item.current);
  await write(returned, "/api/auth/sessions/" + oldDevice.id, "DELETE", {});
  await verifyImage(second, cover, 401);
  await verifyImage(returned, cover, 200);
  await write(returned, "/api/auth/logout", "POST", {});
  await verifyImage(returned, cover, 401);
  await verifyImage({ Cookie: returned.Cookie }, cover, 404);
  await verifyImage({}, body, 404);
});

test("public use, unlinked historical records and shared account-owned images are independent", async (t) => {
  const { register, login, upload, verifyImage, write, db } =
    await attachmentSite(t);
  const author = await login(await register("portfolio"));
  const reader = await login(await register("subscriber"));
  const image = await upload(author),
    orphan = await upload(author);
  const first = await write(
    author,
    "/api/articles",
    "POST",
    post({ cover: image }),
    201,
  );
  const second = await write(
    author,
    "/api/articles",
    "POST",
    post({ body: "插图\n\n![](" + image + ")" }),
    201,
  );
  const hidden = await write(author, path + first.id, "PATCH", {
    action: "private",
    version: first.version,
  });
  await verifyImage(reader, image, 200);
  const trash = await write(author, path + second.id, "PATCH", {
    action: "trash",
    version: second.version,
  });
  await verifyImage(reader, image, 404);
  await verifyImage(author, image, 200);
  await write(author, path + second.id, "DELETE", {
    action: "purge",
    version: trash.version,
  });
  await verifyImage(reader, image, 404);
  await verifyImage(author, image, 200);
  await write(author, path + hidden.id, "PATCH", {
    action: "public",
    version: hidden.version,
  });
  await verifyImage(reader, image, 200);
  // Simulate incomplete historical links. The filename in the public row alone is not evidence.
  const id = db
    .prepare("SELECT id FROM uploads WHERE filename=?")
    .pluck()
    .get(orphan.split("/").pop());
  db.prepare("UPDATE uploads SET attached=1 WHERE id=?").run(id);
  db.prepare("UPDATE articles SET body=? WHERE id=?").run(
    "![](" + orphan + ")",
    first.id,
  );
  await verifyImage(reader, orphan, 404);
  await verifyImage(author, orphan, 404);
  await verifyImage(reader, image, 200);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});

test("logout while an upload is still arriving prevents the file and ownership record from being committed", async (t) => {
  const { register, login, write, base, server, origin, db, uploadDir } =
    await attachmentSite(t);
  const author = await login(await register("uploading"));
  const receiving = new Promise((resolve) =>
    server.once("request", (req) => req.once("data", resolve)),
  );
  const pending = httpRequest(base + "/api/uploads", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      ...author,
      Origin: origin,
      "Content-Type": "image/png",
      "Content-Length": png.length,
    },
  });
  const response = new Promise((resolve, reject) => {
    pending.once("error", reject);
    pending.once("response", (res) => {
      res.resume();
      resolve(res);
    });
  });
  pending.write(png.subarray(0, 8));
  await Promise.race([receiving, response]);
  await write(author, "/api/auth/logout", "POST", {});
  pending.end(png.subarray(8));
  assert.equal((await response).statusCode, 401);
  assert.equal(db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  assert.deepEqual(readdirSync(uploadDir), []);
});
