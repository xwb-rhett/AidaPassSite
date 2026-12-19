import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { SCHEMA_VERSION } from "../dist/database.js";
import { site } from "./main-agent-fixture.mjs";

const ai = "/api/operations/ai";

async function desk(t) {
  const generate = t.mock.fn(async (_, input) => {
    const { prompt: title } = JSON.parse(input);
    return JSON.stringify({ topics: [{ title, body: title + "的原始资料" }] });
  });
  const app = await site(t, false, undefined, {
    name: "测试",
    dailyLimit: 10,
    generate,
  });
  const job = await app.call(
    "admin",
    ai + "/jobs",
    {
      area: "news",
      name: "前线选题",
      instruction: "整理选题",
      permissions: [],
      skills: [],
      enabled: true,
      dailyLimit: 10,
      dailyAt: null,
    },
    201,
  );
  const path = ai + "/jobs/" + job.id;
  const drafts = (query = "") => app.get("admin", path + "/drafts" + query);
  const run = (prompt) =>
    app.call("admin", path + "/runs", {
      requestId: randomUUID(),
      version: job.version,
      prompt,
    });
  const local = await run("未转存的选题");
  const { writer } = await app.call("admin", ai + "/grant", {
    days: 3,
    dailyLimit: 4,
  });
  const linked = await run("已转存的选题");
  assert.equal(linked.drafts.length, 1);
  return { app, path, drafts, generate, local, linked, writer };
}

test("v20 升级保留已有稿件，补齐超过最近 20 次运行的旧报告，重启不重复建稿", async (t) => {
  const { app, path, drafts, generate, local, linked } = await desk(t);
  const existing = await drafts();
  assert.equal(existing.total, 2);
  const titles = ["端侧模型", "芯片制造", "智能眼镜", "开源语音", "桌面机器人"];
  const report = [
    "**建议追踪的五个科技选题方向**",
    ...titles.map(
      (title, i) => i + 1 + ". **" + title + "**\n核对" + title + "资料。",
    ),
  ].join("\n\n");
  // v20 stored some successful runs as reports only. Seed more than one
  // migration batch, with the numbered report outside the recent history.
  app.db.exec(
    "ALTER TABLE ai_job_drafts DROP COLUMN version; ALTER TABLE ai_job_runs DROP COLUMN area; PRAGMA user_version=20",
  );
  const insert = app.db.prepare(`INSERT INTO ai_job_runs
    (id,job_id,version,actor_id,trigger,fingerprint,model,skills,created_at,status,output)
    SELECT ?,job_id,version,actor_id,trigger,fingerprint,model,skills,?,?,?
    FROM ai_job_runs WHERE id=?`);
  const oldId = randomUUID();
  const at = (i) =>
    new Date(Date.parse(local.createdAt) - (60 - i) * 60_000).toISOString();
  insert.run(oldId, at(0), "done", report, local.id);
  for (let i = 1; i <= 50; i++)
    insert.run(randomUUID(), at(i), "done", "历史简讯 " + i, local.id);
  insert.run(randomUUID(), at(51), "failed", report, local.id);

  await app.start(false);
  assert.equal(app.db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
  assert.deepEqual(app.db.pragma("foreign_key_check"), []);
  const history = await app.get("admin", path + "/runs");
  assert.equal(history.items.length, 20);
  assert.ok(!history.items.some((row) => row.id === oldId));
  const page = await drafts("?limit=100");
  assert.equal(page.total, existing.total + 50 + titles.length);
  assert.deepEqual(page.items.slice(0, 2), existing.items);
  const old = await drafts("?runId=" + oldId);
  assert.equal(old.total, 5);
  assert.deepEqual(
    old.items,
    titles.map((title, position) => ({
      runId: oldId,
      area: "news",
      id: null,
      createdAt: at(0),
      title,
      position,
      status: "private",
      version: 1,
      summary: "",
      body: "核对" + title + "资料。",
    })),
  );
  assert.deepEqual(await drafts("?q=" + encodeURIComponent(titles[2])), {
    items: [old.items[2]],
    total: 1,
  });
  await app.start(false);
  assert.deepEqual(await drafts("?limit=100"), page);
  assert.deepEqual(
    (await app.get("admin", ai + "/articles")).items,
    linked.drafts,
  );
  assert.equal(generate.mock.callCount(), 2);
});

test("v21 升级默认保留活跃稿件，清空文字稿后重启和原运行重放不会重建", async (t) => {
  const { app, path, drafts, local, generate } = await desk(t);
  const original = await drafts();
  app.db.exec(
    "ALTER TABLE ai_job_drafts DROP COLUMN trashed_at; PRAGMA user_version=21",
  );
  await app.start(false);
  assert.deepEqual(await drafts(), original);
  const batch = path + "/runs/" + local.id + "/drafts";
  const change = (action, version, status = 200) =>
    app.call("admin", batch + "/0", { id: null, action, version }, status, {
      method: "PATCH",
    });
  await change("trash", 1);
  await app.start(false);
  assert.equal((await drafts("?trash=1")).total, 1);
  await change("purge", 2);
  await app.start(false);
  await change("restore", 2, 404);
  const report = await app.call("admin", batch, {});
  assert.deepEqual(report.drafts, []);
  assert.equal(report.output, local.output);
  assert.equal((await drafts()).total, 1);
  assert.equal((await drafts("?trash=1")).total, 0);
  assert.equal(generate.mock.callCount(), 2);
});

test("撤销采编授权后隐藏关联稿件，不回退成可编辑的岗位文字稿", async (t) => {
  const { app, path, drafts, local, linked, writer } = await desk(t);
  const visible = await drafts("?runId=" + local.id);
  assert.equal(visible.items[0].status, "private");
  assert.equal((await drafts()).total, 2);
  await app.revoke(writer);
  assert.deepEqual(await drafts(), visible);
  assert.deepEqual(await drafts("?runId=" + linked.id), {
    items: [],
    total: 0,
  });
  await app.call(
    "admin",
    path + "/runs/" + linked.id + "/drafts/0",
    { version: 1, title: "试改", summary: "", body: "不能改写已转存的稿件。" },
    409,
    { method: "PUT" },
  );
  await app.start(false);
  assert.deepEqual(await drafts(), visible);
});
