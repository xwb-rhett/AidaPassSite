import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import { test } from "node:test";
import { openDatabase } from "../backend/dist/database.js";
import { managementEntry, privateApp } from "../scripts/operations/private.mjs";

test("旧管理入口只跳到固定的真实后台登录页，不再提供演示账号或转发 API 请求", async (t) => {
  const server = managementEntry().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  async function open(path, method = "GET", host = "127.0.0.1:3147") {
    const req = request({
      host: "127.0.0.1",
      port: server.address().port,
      method,
      path,
      headers: { host },
    });
    const pending = once(req, "response");
    req.end();
    const [res] = await pending;
    res.resume();
    return res;
  }
  for (const path of [
    "/",
    "/__demo",
    "/login.html?next=account",
    "/operations/",
    "/operations?next=other",
  ]) {
    const res = await open(path);
    assert.equal(res.statusCode, 303);
    assert.equal(
      res.headers.location,
      "http://127.0.0.1:3167/login.html?next=operations",
    );
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.headers["set-cookie"], undefined);
  }
  assert.equal((await open("/__demo.js")).statusCode, 404);
  assert.equal((await open("/api/operations/ai/model")).statusCode, 404);
  assert.equal((await open("/operations", "POST")).statusCode, 404);
  assert.equal((await open("/", "GET", "wrong.test")).statusCode, 403);
});

test("独立本机管理员站隔离演示账号、Cookie、跨站请求和注册", async (t) => {
  const db = openDatabase(":memory:");
  const server = privateApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
  });
  async function visit(path, headers = {}, method = "GET") {
    const req = request({
      host: "127.0.0.1",
      port: server.address().port,
      method,
      path,
      headers: { host: "127.0.0.1:3167", ...headers },
    });
    const pending = once(req, "response");
    req.end();
    const [res] = await pending;
    let text = "";
    for await (const chunk of res.setEncoding("utf8")) text += chunk;
    return { status: res.statusCode, text, headers: res.headers };
  }
  const id = "dfd11a21-68b3-44ab-9254-5b75ef90abde";
  db.prepare(
    `INSERT INTO articles
      (id,idempotency_key,section,title,summary,body,tag,author,created_at,payload_hash)
     VALUES (?,?,'news','同站发布','摘要','正文','AI 动态','编辑',?,'test')`,
  ).run(id, id, new Date().toISOString());
  const home = await visit("/");
  assert.equal(home.status, 200);
  assert.match(home.headers["content-type"], /text\/html/);
  for (const path of ["/news", "/news/" + id, "/literacy", "/operations"]) {
    const page = await visit(path);
    assert.equal(page.status, 200);
    assert.equal(page.text, home.text);
  }
  assert.equal((await visit("/__demo")).status, 302);
  const news = async () =>
    JSON.parse((await visit("/api/feed?section=news")).text).items;
  assert.equal((await news())[0].id, id);
  assert.equal((await visit("/api/articles/" + id)).status, 200);
  db.prepare("UPDATE articles SET status='hidden' WHERE id=?").run(id);
  assert.deepEqual(await news(), []);
  assert.equal((await visit("/api/articles/" + id)).status, 404);

  const model = "/api/operations/ai/model";
  const login = await visit("/login.html?next=operations", {
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "same-site",
  });
  assert.equal(login.status, 200);
  assert.match(login.text, /ops:private:init/);
  assert.doesNotMatch(login.text, /__demo\.js/);
  assert.equal(login.headers["cache-control"], "no-store");
  assert.equal(
    (await visit(model, { authorization: "Bearer ops-admin" })).status,
    401,
  );
  assert.equal((await visit(model, { host: "localhost:3147" })).status, 403);
  assert.equal(
    (await visit(model, { "sec-fetch-site": "same-site" })).status,
    403,
  );
  assert.equal(
    (await visit(model, { origin: "http://127.0.0.1:3147" })).status,
    403,
  );
  assert.equal((await visit("/api/auth/register", {}, "POST")).status, 403);
  const guest = await visit("/api/ability");
  assert.ok(
    guest.headers["set-cookie"].every((c) => c.startsWith("private_3167_")),
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM site_accounts").pluck().get(),
    0,
  );
});
