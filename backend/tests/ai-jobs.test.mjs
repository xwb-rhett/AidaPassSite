import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import { site } from "./main-agent-fixture.mjs";
import { ownerCode, ownerSite } from "./native-newsroom-fixture.mjs";

const { jobRuntime } = await tsImport(
  "../src/modules/ai/jobRuntime.ts",
  import.meta.url,
);
const ai = "/api/operations/ai";
const jobs = ai + "/jobs";
const setup = {
  name: "前线选题",
  area: "news",
  instruction: "找出内容缺口",
  permissions: ["metrics"],
  skills: [],
  enabled: true,
  dailyLimit: 2,
  dailyAt: null,
};
const second = {
  ...setup,
  name: "装备导购",
  area: "gear",
  permissions: ["catalog"],
};
const runs = (job) => jobs + "/" + job.id + "/runs";
const task = (job) => ({
  version: job.version,
  requestId: randomUUID(),
  prompt: "",
});
const pause = { version: 1, enabled: false };
const patch = { method: "PATCH" };

test("原生管理员只接入一次，启用须动态码，换模同时影响两个岗位，暂停与断开独立", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 18) });
  const calls = [];
  const { write, admin, db } = await ownerSite(t, {
    modelFetch: async (_, options) => {
      const { model, messages } = JSON.parse(options.body);
      if (messages.at(-1).content.includes('"action":"job"')) calls.push(model);
      return Response.json({ choices: [{ message: { content: "测试输出" } }] });
    },
  });
  const code = () => {
    t.mock.timers.tick(30000);
    return ownerCode();
  };
  const key = "test-only-key-9876";
  const connect = (version, name) =>
    write(admin, ai + "/model", "PUT", {
      version,
      provider: "deepseek",
      name,
      key,
      code: code(),
    });
  await connect(0, "model-one");
  await write(admin, jobs, "POST", setup, 400);
  const a = await write(admin, jobs, "POST", { ...setup, code: code() }, 201);
  const b = await write(admin, jobs, "POST", { ...second, code: code() }, 201);
  await write(admin, jobs + "/" + a.id, "PUT", { ...setup, version: 1 }, 400);
  await write(admin, runs(a), "POST", { ...task(a), prompt: key }, 400);
  await write(
    admin,
    runs(a),
    "POST",
    { ...task(a), press: { query: "临时检索" } },
    400,
  );
  await write(
    admin,
    runs(a),
    "POST",
    { ...task(a), articlePrompts: ["写给入门读者"] },
    400,
  );
  for (const row of [a, b]) await write(admin, runs(row), "POST", task(row));
  await connect(1, "model-two");
  for (const row of [b, a]) await write(admin, runs(row), "POST", task(row));
  assert.deepEqual(calls, ["model-one", "model-one", "model-two", "model-two"]);
  assert.ok(!db.serialize().includes(key));
  await write(admin, jobs + "/" + a.id, "PATCH", pause);
  await write(admin, ai + "/model", "DELETE", { version: 2, code: code() });
  await write(admin, runs(b), "POST", task(b), 503);
  const { items } = await write(admin, jobs, "GET");
  assert.equal(items.find((row) => row.id === a.id).enabled, false);
  assert.equal(items.find((row) => row.id === b.id).enabled, true);
  assert.equal((await write(admin, ai, "GET")).used, 4);
});

test("保留岗位和版本记录，定额与采编共享，跨岗重放、越权和重复执行均不消耗额度", async (t) => {
  const calls = [];
  const model = {
    name: "test",
    dailyLimit: 3,
    async generate(_, input) {
      const request = JSON.parse(input);
      calls.push(request);
      return request.name || "试写";
    },
  };
  const { get, call, start } = await site(t, false, undefined, model);
  const a = await call("admin", jobs, { ...setup, dailyLimit: 1 }, 201);
  const b = await call("admin", jobs, second, 201);
  const first = task(a);
  const result = await call("admin", runs(a), first);
  assert.deepEqual(await call("admin", runs(a), first), result);
  await call("admin", runs(b), first, 409);
  await call("admin", runs(a), task(a), 429);
  await call("admin", runs(b), { ...task(b), permissions: ["metrics"] }, 400);
  await call("admin", runs(b), task(b));
  assert.deepEqual(Object.keys(calls[0].context), ["metrics"]);
  assert.deepEqual(Object.keys(calls[1].context), ["catalog"]);
  assert.equal(calls[1].area, "gear");
  await call("admin", ai + "/grant", { days: 2, dailyLimit: 1 });
  const ask = () => ({
    requestId: randomUUID(),
    action: "ask",
    prompt: "选题",
  });
  await call("admin", ai + "/runs", ask());
  await call("admin", runs(b), task(b), 429);
  await call("admin", ai + "/runs", ask(), 429);
  await start(false);
  assert.deepEqual((await get("admin", runs(a))).items, [result]);
  assert.equal((await get("admin", runs(b))).items[0].output, second.name);
  assert.equal(calls.length, 3);
});

test("更换栏目时旧任务停止存稿，再次运行只读取新栏目授权的内容", async (t) => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const inputs = [];
  const { call, get } = await site(t, false, undefined, {
    name: "test",
    dailyLimit: 5,
    async generate(_, input) {
      inputs.push(JSON.parse(input));
      entered.resolve();
      await release.promise;
      return "模拟稿件";
    },
  });
  const original = await call("admin", jobs, setup, 201);
  const path = jobs + "/" + original.id;
  const pending = call("admin", runs(original), task(original), 409);
  await entered.promise;
  const updated = await call(
    "admin",
    path,
    { ...setup, area: "gear", permissions: ["catalog"], version: 1 },
    200,
    { method: "PUT" },
  );
  release.resolve();
  await pending;
  assert.equal((await get("admin", path + "/drafts")).total, 0);
  const old = (await get("admin", runs(original))).items[0];
  assert.equal(old.status, "failed");
  assert.equal(old.area, "news");
  assert.equal(updated.used, 1);
  assert.equal(
    (await call("admin", runs(updated), task(updated))).area,
    "gear",
  );
  assert.deepEqual(
    inputs.map(({ area, context }) => [area, Object.keys(context)]),
    [
      ["news", ["metrics"]],
      ["gear", ["catalog"]],
    ],
  );
  assert.equal((await get("admin", path + "/drafts")).items[0].area, "gear");
});

test("五篇选题接近三分钟才返回时保留任务和互斥锁，查询和重放不重复调用", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 18) });
  const entered = Promise.withResolvers(),
    result = Promise.withResolvers();
  const model = {
    name: "slow",
    dailyLimit: 5,
    generate: t.mock.fn(async () => {
      entered.resolve();
      return result.promise;
    }),
  };
  const { call, get } = await site(t, false, undefined, model);
  const job = await call("admin", jobs, setup, 201);
  const other = await call("admin", jobs, second, 201);
  const request = { ...task(job), prompt: "五个选题" };
  const pending = call("admin", runs(job), request);
  await entered.promise;
  t.mock.timers.tick(179_000);
  assert.equal((await get("admin", runs(job))).items[0].status, "running");
  assert.equal((await call("admin", runs(job), request)).status, "running");
  await call("admin", runs(other), task(other), 409);
  const topics = Array.from({ length: 5 }, (_, i) => ({
    title: "选题" + i,
    body: "资料" + i,
  }));
  result.resolve(JSON.stringify({ topics }));
  const completed = await pending;
  assert.equal(completed.status, "done");
  assert.deepEqual(await call("admin", runs(job), request), completed);
  assert.equal(model.generate.mock.callCount(), 1);
  const page = await get("admin", jobs + "/" + job.id + "/drafts");
  assert.deepEqual(
    page.items.map((item) => item.title),
    topics.map((item) => item.title),
  );
  assert.equal((await get("admin", ai)).used, 1);
});

test("执行中暂停岗位或全站冻结会丢弃在途输出，失败可重试，其他岗位不受暂停影响", async (t) => {
  const entered = Promise.withResolvers();
  const response = Promise.withResolvers();
  const model = {
    name: "test",
    dailyLimit: 10,
    async generate() {
      entered.resolve();
      return response.promise;
    },
  };
  const { call, get, freeze } = await site(t, false, undefined, model);
  const a = await call("admin", jobs, setup, 201);
  const b = await call("admin", jobs, second, 201);
  const inflight = call("admin", runs(a), task(a), 409);
  await entered.promise;
  await call("admin", runs(b), task(b), 409);
  await call("admin", jobs + "/" + a.id, pause, 200, patch);
  response.resolve("不应保留的结果");
  await inflight;
  const failed = (await get("admin", runs(a))).items[0];
  assert.equal(failed.status, "failed");
  assert.doesNotMatch(failed.output, /不应保留/);
  await freeze("all");
  await call("admin", runs(b), task(b), 409);
  await freeze("all", undefined, false);
  const suspended = (await get("admin", jobs)).items.find(
    (row) => row.id === b.id,
  );
  assert.equal(suspended.enabled, false);
  const resumed = await call(
    "admin",
    jobs + "/" + b.id,
    { ...second, version: suspended.version },
    200,
    { method: "PUT" },
  );
  model.generate = async () => {
    throw new Error("不能披露的上游响应");
  };
  const failing = task(resumed);
  await call("admin", runs(b), failing, 500);
  const retry = await call("admin", runs(b), failing);
  assert.equal(retry.status, "failed");
  assert.doesNotMatch(retry.output, /上游响应/);
  model.generate = async () => "恢复运行";
  assert.equal(
    (await call("admin", runs(b), task(resumed))).output,
    "恢复运行",
  );
});

test("北京时间跨日调度，双实例竞争只发一次，过期、撤权和技能停用不计费", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 18, 15, 59) });
  const calls = [];
  const model = {
    name: "test",
    dailyLimit: 10,
    async generate(_, input) {
      calls.push(JSON.parse(input));
      return "今日建议";
    },
  };
  const { db, call, get } = await site(t, false, undefined, model);
  const skills = ai + "/skills";
  await call(
    "admin",
    skills,
    {
      markdown: "---\nname: check\ndescription: 查重\n---\n先查重",
      baseVersion: 0,
    },
    201,
  );
  const enable = { name: "check", currentVersion: 0, version: 1, active: true };
  await call("admin", skills, enable, 200, patch);
  const a = await call(
    "admin",
    jobs,
    { ...setup, dailyAt: "00:00", skills: ["check"] },
    201,
  );
  const b = await call("admin", jobs, second, 201);
  let role = "admin";
  const scheduler = () =>
    jobRuntime(
      db,
      (demo) => {
        assert.equal(demo, true);
        return model;
      },
      () => role,
    ).tick();
  const latest = async () => (await get("admin", runs(a))).items[0];
  await scheduler();
  assert.equal(calls.length, 0);
  t.mock.timers.tick(60_000);
  await Promise.all([scheduler(), scheduler()]);
  await scheduler();
  assert.equal(calls.length, 1);
  assert.match(calls[0].skills[0], /先查重/);
  assert.equal((await latest()).trigger, "daily");
  assert.deepEqual((await latest()).skills, [{ name: "check", version: 1 }]);
  const day = 86400_000;
  t.mock.timers.tick(3 * day + 5 * 60_000);
  await scheduler();
  await scheduler();
  assert.equal(calls.length, 2);
  t.mock.timers.tick(day);
  role = "author";
  await scheduler();
  assert.match((await latest()).output, /权限已变更/);
  role = "admin";
  await call(
    "admin",
    skills,
    { ...enable, active: false, currentVersion: 1 },
    200,
    patch,
  );
  t.mock.timers.tick(day);
  await scheduler();
  assert.match((await latest()).output, /技能未启用/);
  t.mock.timers.tick(day + 15 * 60_000);
  await scheduler();
  assert.match((await latest()).output, /错过/);
  assert.equal((await latest()).model, null);
  assert.equal((await get("admin", runs(b))).items.length, 0);
  assert.equal((await get("admin", ai)).used, 0);
  assert.equal(calls.length, 2);
});

test("服务器在线时自动执行，不需要浏览器轮询，关闭后不再调度", async (t) => {
  t.mock.timers.enable({
    apis: ["Date", "setInterval"],
    now: Date.UTC(2026, 11, 18, 0, 59, 50),
  });
  const generate = t.mock.fn(async () => "首次定时结果");
  const { call, get, endStreams } = await site(t, false, undefined, {
    name: "fake",
    dailyLimit: 3,
    generate,
  });
  const job = await call("admin", jobs, { ...setup, dailyAt: "09:00" }, 201);
  t.mock.timers.tick(15000);
  assert.equal((await get("admin", runs(job))).items[0].output, "首次定时结果");
  endStreams();
  t.mock.timers.tick(86_400_000);
  assert.equal(generate.mock.callCount(), 1);
});

test("未配置模型时暂存岗位也不能夹带其他服务商的密钥", async (t) => {
  const { call, db } = await site(t, false);
  for (const prefix of ["oc_sk_", "sk-", "gsk_", "AIza", "nvapi-", "xai-"]) {
    const token = prefix + "simulatedCredential56789";
    await call(
      "admin",
      jobs,
      { ...setup, enabled: false, instruction: "帮我查重，Key=" + token },
      400,
    );
    assert.ok(!db.serialize().includes(token));
  }
});
