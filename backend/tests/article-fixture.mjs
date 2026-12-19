import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";

const origin = "http://localhost:3000";
export const draft = (title = "第一版", fields = {}) => ({
  section: "news",
  tag: "新鲜科技",
  title,
  body: title + "正文",
  consent: true,
  idempotencyKey: randomUUID(),
  ...fields,
});
export const base = { section: "literacy", tag: "作品展示" };
export async function setup(t) {
  const db = openDatabase(":memory:");
  const uploadDir = mkdtempSync(join(tmpdir(), "aidapass-reviews-"));
  const app = createApp(db, {
    origin,
    uploadDir,
    rateLimit: 1000,
    articleRoles: {
      editor: "reviewer",
      second: "reviewer",
      admin: "admin",
      robot: "agent-writer",
      audit: "agent-reviewer",
      creator: "creator",
      locked: "author",
    },
    profileFetch: async (_, { headers }) =>
      Response.json({
        sub: headers.Authorization.slice(7),
        email: "same@example.test",
        role: "admin",
      }),
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  t.after(async () => {
    app.emit("shutdown");
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
    db.close();
    rmSync(uploadDir, { recursive: true, force: true });
  });
  const cookies = new Map();
  async function call(
    who,
    path,
    body,
    method = body === undefined ? "GET" : "POST",
    status = 200,
  ) {
    const response = await fetch(
      url + (path.startsWith("/api/") ? path : "/api" + path),
      {
        method,
        headers: {
          Origin: origin,
          Cookie: cookies.get(who) || "",
          ...(who && { Authorization: "Bearer " + who }),
          "Content-Type": Buffer.isBuffer(body)
            ? "image/png"
            : "application/json",
        },
        body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
      },
    );
    const cookie = response.headers.get("set-cookie");
    if (cookie) cookies.set(who, cookie.split(";")[0]);
    const data = (response.headers.get("content-type") || "").includes(
      "application/json",
    )
      ? await response.json()
      : await response.arrayBuffer();
    if (status !== null)
      assert.equal(
        response.status,
        status,
        method + " " + path + " " + JSON.stringify(data).slice(0, 130),
      );
    return status === null ? response.status : data;
  }
  const upload = async (who) =>
    (
      await call(
        who,
        "/uploads",
        Buffer.from("89504e470d0a1a0a000000", "hex"),
        "POST",
        201,
      )
    ).url;
  const publish = (who, input, status = 201) =>
    call(who, "/articles", input, "POST", status);
  const change = (who, row, action, body = {}, status = 200) =>
    call(
      who,
      "/profile/articles/" + row.id,
      { version: row.version, action, ...body },
      "PATCH",
      status,
    );
  const review = (who, row, decision = "approve", note, status = 200) =>
    call(
      who,
      "/reviews/" + row.id,
      { version: row.version, decision, note },
      "POST",
      status,
    );
  const get = (path, who, status = 200) =>
    call(who, path, undefined, "GET", status);
  return { db, url, get, call, upload, publish, change, review };
}
