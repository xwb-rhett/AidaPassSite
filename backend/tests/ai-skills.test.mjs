import assert from "node:assert/strict";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import { eventsPath, site } from "./main-agent-fixture.mjs";

const { loadSkills } = await tsImport(
  "../src/modules/ai/skills.ts",
  import.meta.url,
);
const path = "/api/operations/ai/skills";
const name = "news-check";
const markdown =
  "---\nname: news-check\ndescription: 核对来源\n---\n保留发货日期。";
const draft = { markdown, baseVersion: 0 };
const enable = { name, version: 1, currentVersion: 0, active: true };
const patch = { method: "PATCH" };

test("AI 技能仅限管理员读写，不能夹带授权、凭证或可执行配置", async (t) => {
  const { call, get } = await site(t, false);
  for (const who of [null, "author", "editor", "robot"]) {
    const status = who ? 403 : 401;
    await get(who, path, status);
    await call(who, path, draft, status);
    await call(who, path, enable, status, patch);
  }
  for (const invalid of [
    markdown.replace(name, "../test"),
    markdown.replace(name, "news--check"),
    markdown.replace(name, "a".repeat(65)),
    markdown.replace("核对来源", "a".repeat(301)),
    markdown.replace("核对来源", "核对来源\ntools: [publish]"),
    markdown.replace("保留发货日期。", " \n"),
    markdown + "\0",
    markdown + "apacc_" + "f".repeat(64),
    markdown.padEnd(12001),
  ])
    await call("admin", path, { ...draft, markdown: invalid }, 400);
  await call("admin", path, { ...draft, active: true }, 400);
  await call("admin", path, { ...draft, baseVersion: "0" }, 400);
  await call("admin", path, { ...enable, active: "true" }, 400, patch);
  await call("admin", path, enable, 404, patch);
  assert.deepEqual(await get("admin", path), { items: [] });
});

test("AI 技能导入生成草案，启用、切换及回退保护在途任务并保留审计", async (t) => {
  const fixture = await site(t, false);
  const { call, get } = fixture;
  const change = (input, status = 200) =>
    call("admin", path, { ...enable, ...input }, status, patch);
  const load = () => loadSkills(fixture.db, [name]);
  const v1 = await call("admin", path, draft, 201);
  assert.equal(v1.active, false);
  assert.throws(load, { status: 409 });
  await call("admin", path, draft, 409);
  assert.deepEqual(await change({}), { ...v1, active: true });
  const snapshot = load();
  assert.deepEqual(snapshot, [{ name, version: 1, markdown }]);
  const revised =
    "\uFEFF" + markdown.replaceAll("\n", "\r\n") + "\r\n核对发货和上市的区别。";
  const v2 = await call(
    "admin",
    path,
    { baseVersion: 1, markdown: revised },
    201,
  );
  assert.deepEqual(load(), snapshot);
  await change({ version: 2 }, 409);
  await change({ version: 2, currentVersion: 1, active: false }, 409);
  await change({ version: 2, currentVersion: 1 });
  assert.deepEqual(load(), [{ name, version: 2, markdown: revised }]);
  await fixture.start(false);
  assert.deepEqual((await get("admin", path)).items, [
    { ...v2, active: true },
    v1,
  ]);
  await change({ currentVersion: 2 });
  assert.deepEqual(load(), snapshot);
  await change({ currentVersion: 1, active: false });
  assert.throws(load, { status: 409 });
  assert.deepEqual((await get("admin", path)).items, [v2, v1]);
  const { items } = await get("admin", eventsPath);
  const { profileId } = await get("admin", "/api/operations/session");
  assert.ok(items.every((e) => e.actorId === profileId && e.reason === name));
  assert.deepEqual(
    items.map((e) => [e.action, e.version]),
    [
      ["skill:disable", 1],
      ["skill:enable", 1],
      ["skill:enable", 2],
      ["skill:save", 2],
      ["skill:enable", 1],
      ["skill:save", 1],
    ],
  );
});

test("任务只加载所选启用版本，顺序固定且不能重复或超限", async (t) => {
  const { db, call } = await site(t, false);
  const selected = ["topic", "verify", "edit"];
  for (const key of selected) {
    await call(
      "admin",
      path,
      { ...draft, markdown: markdown.replace(name, key) },
      201,
    );
    await call("admin", path, { ...enable, name: key }, 200, patch);
  }
  const order = ["edit", "topic", "verify"];
  assert.deepEqual(
    loadSkills(db, order).map((s) => s.name),
    order,
  );
  assert.deepEqual(loadSkills(db), []);
  assert.throws(() => loadSkills(db, ["topic", "missing"]), { status: 409 });
  for (const invalid of [
    null,
    "topic",
    ["topic", "topic"],
    ["bad name"],
    [...selected, "more"],
  ])
    assert.throws(() => loadSkills(db, invalid), { status: 400 });
});
