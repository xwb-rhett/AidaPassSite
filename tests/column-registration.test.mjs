import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { beforeEach, test } from "node:test";
import { openDatabase } from "../backend/dist/database.js";
import { createColumnApp } from "../scripts/column-app.mjs";

const signup = {
  username: "preview",
  email: "preview@example.test",
  password: randomBytes(24).toString("hex"),
};

beforeEach((t) => {
  for (const name of [
    "NODE_ENV",
    "EMAIL_API_URL",
    "EMAIL_API_KEY",
    "EMAIL_FROM",
  ]) {
    const value = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  }
});

async function preview(t, localSignup) {
  const db = openDatabase(":memory:");
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const origin = "http://127.0.0.1:" + port;
  const app = createColumnApp(db, {
    port,
    webRoot: resolve(import.meta.dirname, "../frontend/dist"),
    uploadDir: resolve(tmpdir(), "columns-" + port),
    localSignup,
  });
  server.on("request", app);
  t.after(() => {
    app.emit("shutdown");
    server.close();
    server.closeAllConnections();
    db.close();
  });
  const get = (path, headers) => fetch(origin + path, { headers });
  async function post(action, data, status = 200) {
    const response = await fetch(origin + "/api/auth/" + action, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.equal(response.status, status, action);
    const result = await response.json();
    if (action === "register" && status === 200) {
      assert.deepEqual(result, { ok: true });
      assert.equal(response.headers.get("set-cookie"), null);
    }
    return {
      result,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }
  return { db, port, get, post };
}

test("开启本机注册只完成新账号验证，登录仍需原密码且无运营权限", async (t) => {
  const { db, port, get, post } = await preview(t, true);
  assert.match(await (await get("/login.html")).text(), /data-local-signup/);
  await post("register", signup);
  const other = {
    ...signup,
    username: "other",
    password: randomBytes(24).toString("hex"),
  };
  await post("register", other);
  await post("login", { login: signup.email, password: other.password }, 401);
  const { result, cookie } = await post("login", {
    login: signup.email,
    password: signup.password,
  });
  assert.equal(result.user.username, signup.username);
  assert.equal(result.user.role, "member");
  assert.ok(cookie.startsWith("columns_" + port + "_aidapass_member="));
  const headers = { Cookie: cookie, "X-AidaPass-Account": result.user.id };
  assert.equal(
    (await (await get("/api/auth/session", headers)).json()).user.id,
    result.user.id,
  );
  assert.equal((await get("/api/operations/session", headers)).status, 403);
  assert.equal(
    db.prepare("SELECT count(*) FROM site_accounts").pluck().get(),
    1,
  );
  assert.equal(db.prepare("SELECT count(*) FROM site_tokens").pluck().get(), 0);
});

test("不能通过本机注册激活既有账号，也不接管重置、重发或测评邮件", async (t) => {
  const { db, get, post } = await preview(t, true);
  await post("register", signup);
  const email = "pending@example.test";
  db.prepare(
    `INSERT INTO site_accounts(id,username,email,password,created_at)
    SELECT 'pending','pending',?,password,created_at FROM site_accounts`,
  ).run(email);
  await post("register", { ...signup, username: "other", email });
  await post("resend", { email }, 503);
  await post("forgot", { email: signup.email }, 503);
  await post("login", { login: email, password: signup.password }, 403);
  assert.equal(db.prepare("SELECT count(*) FROM site_tokens").pluck().get(), 0);
  assert.equal((await (await get("/api/ability")).json()).mailReady, false);
});

test("未开启本机注册时仍要求邮件服务，客户端无法自行启用", async (t) => {
  const { db, get, post } = await preview(t, false);
  assert.doesNotMatch(
    await (await get("/login.html?localSignup=1")).text(),
    /data-local-signup/,
  );
  await post("register", { ...signup, localSignup: true }, 503);
  assert.equal(
    db.prepare("SELECT count(*) FROM site_accounts").pluck().get(),
    0,
  );
});

test("生产环境或存在任一发信配置时拒绝启动本机注册", (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  for (const [name, value] of Object.entries({
    NODE_ENV: "production",
    EMAIL_API_URL: "https://mail.example.test",
    EMAIL_API_KEY: "test-only",
    EMAIL_FROM: "test@example.test",
  })) {
    process.env[name] = value;
    assert.throws(
      () => createColumnApp(db, { port: 3207, localSignup: true }),
      /本机注册/,
    );
    delete process.env[name];
  }
});
