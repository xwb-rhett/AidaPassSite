import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";

export async function attachmentSite(
  t,
  { agentApi = false, aiModel, modelFetch } = {},
) {
  const db = openDatabase(":memory:");
  const uploadDir = mkdtempSync(join(tmpdir(), "aidapass-member-images-"));
  const origin = "https://attachments.example.test";
  const links = new Map();
  const images = new Map();
  const app = createApp(db, {
    origin,
    uploadDir,
    production: true,
    agentApi,
    aiModel,
    modelFetch,
    rateLimit: 1200,
    sendMail: async (to, url) => {
      links.set(to, url);
    },
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    app.emit("shutdown");
    const done = once(server, "close");
    server.close();
    server.closeAllConnections();
    await done;
    db.close();
    rmSync(uploadDir, { recursive: true, force: true });
  });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  function request(headers, path, method = "GET", body, extraHeaders = {}) {
    const image = Buffer.isBuffer(body);
    return fetch(base + path, {
      method,
      redirect: "error",
      headers: {
        Origin: origin,
        ...(body !== undefined && {
          "Content-Type": image ? "image/png" : "application/json",
        }),
        ...headers,
        ...extraHeaders,
      },
      body: image ? body : JSON.stringify(body),
    });
  }
  async function write(headers, path, method, body, expected = 200) {
    const response = await request(headers, path, method, body);
    const data = await response.json();
    assert.equal(
      response.status,
      expected,
      method + " " + path + " " + (data.error || ""),
    );
    return data;
  }
  async function register(username) {
    const email = username + "@example.test",
      password = randomBytes(20).toString("hex");
    await write({}, "/api/auth/register", "POST", {
      username,
      email,
      password,
    });
    const token = links.get(email).split("#verify=")[1];
    await write({}, "/api/auth/verify", "POST", { token });
    return { login: username, password };
  }
  async function login(credentials, previous = {}) {
    const visitor =
      previous.Cookie?.split("; ").find((value) =>
        value.startsWith("aidapass_visitor="),
      ) ??
      (await request({}, "/api/me/state").then(async (res) => {
        await res.arrayBuffer();
        return res.headers.get("set-cookie").split(";")[0];
      }));
    const response = await request(
      previous,
      "/api/auth/login",
      "POST",
      credentials,
    );
    const data = await response.json();
    assert.equal(response.status, 200, data.error);
    const session = response.headers.get("set-cookie");
    assert.match(
      session,
      /^aidapass_member=.+; HttpOnly; Secure; SameSite=Lax/,
    );
    return {
      Cookie: visitor + "; " + session.split(";")[0],
      "X-AidaPass-Account": data.user.id,
    };
  }
  async function upload(headers) {
    // A different pixel for every upload detects accidentally serving another version.
    const png = await sharp(Buffer.from([10, 20, images.size]), {
      raw: { width: 1, height: 1, channels: 3 },
    })
      .png()
      .toBuffer();
    const { url } = await write(headers, "/api/uploads", "POST", png, 201);
    images.set(url, png);
    return url;
  }
  async function verifyImage(headers, url, expected) {
    const response = await request(headers, url);
    assert.equal(response.status, expected, url);
    const h = response.headers;
    assert.equal(h.get("cache-control"), "private, no-store");
    assert.equal(h.get("set-cookie"), null);
    for (const name of ["cookie", "authorization", "x-aidapass-account"])
      assert.ok(h.get("vary").toLowerCase().split(/,\s*/).includes(name));
    if (expected === 200) {
      assert.equal(h.get("etag"), null);
      assert.equal(h.get("last-modified"), null);
      assert.equal(h.get("content-type"), "image/png");
      assert.deepEqual(
        Buffer.from(await response.arrayBuffer()),
        images.get(url),
      );
    } else {
      assert.equal(h.get("content-range"), null);
      assert.match(h.get("content-type"), /^application\/json/);
      const data = await response.json();
      if (expected === 404) assert.deepEqual(data, { error: "图片不存在。" });
    }
  }
  return {
    db,
    origin,
    base,
    server,
    uploadDir,
    register,
    login,
    request,
    write,
    upload,
    verifyImage,
  };
}
