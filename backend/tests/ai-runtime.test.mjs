import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { configuredModel } from "../dist/app.js";
import { site } from "./main-agent-fixture.mjs";
import { ownerSite, ownerCode } from "./native-newsroom-fixture.mjs";

const ai = "/api/operations/ai";
const grant = { days: 30, dailyLimit: 5 };
const ask = () => ({
  action: "ask",
  requestId: randomUUID(),
  prompt: "判断这个选题的价值",
});
const env = {
  AI_MODEL_NAME: "test-chat",
  AI_MODEL_URL: "https://model.example.test/chat/completions",
  AI_MODEL_KEY: "test-only-secret",
  AI_DAILY_LIMIT: "2",
};
const response = (content) =>
  Response.json({ choices: [{ message: { content } }] });

test("AI-1 服务端独占密钥，拒绝无效配置、重定向、超大响应和敏感回显", async () => {
  assert.equal(configuredModel({}), undefined);
  for (const AI_MODEL_URL of [
    "http://example.org",
    "https://a:b@example.org",
    "https://example.org/?token=1",
    "bad",
  ])
    assert.throws(() => configuredModel({ ...env, AI_MODEL_URL }));
  assert.throws(() => configuredModel({ ...env, AI_DAILY_LIMIT: "0" }));
  for (const reply of [
    () => response(env.AI_MODEL_KEY),
    () => response("a".repeat(270000)),
    () => new Response(env.AI_MODEL_KEY, { status: 502 }),
    () => {
      throw new Error(env.AI_MODEL_KEY);
    },
  ]) {
    await assert.rejects(
      configuredModel(env, reply).generate("test", "probe"),
      (e) => e.status === 502 && !e.message.includes(env.AI_MODEL_KEY),
    );
  }
  await assert.rejects(
    configuredModel(env, () => {
      throw Error();
    }).generate("test", env.AI_MODEL_KEY),
    { status: 400 },
  );
});

test("AI-1 管理范围、未配置模型、独立授权与冻结恢复", async (t) => {
  const { get, call, freeze } = await site(t, false);
  for (const who of [null, "author", "editor", "robot"]) {
    const status = who ? 403 : 401;
    await get(who, ai, status);
    await call(who, ai + "/grant", grant, status);
    await call(who, ai + "/runs", ask(), status);
  }
  await call("admin", ai + "/runs", ask(), 409);
  await call("admin", ai + "/grant", { ...grant, actions: ["review"] }, 400);
  const state = await call("admin", ai + "/grant", grant);
  assert.equal(state.writer.active, true);
  assert.equal(state.model, null);
  assert.ok(!JSON.stringify(state).includes("token"));
  await call("admin", ai + "/grant", grant, 409);
  await call("admin", ai + "/runs", ask(), 503);
  await freeze("client", state.writer.id);
  assert.equal((await get("admin", ai)).writer.active, false);
  await call("admin", ai + "/runs", ask(), 409);
  await freeze("client", state.writer.id, false);
  assert.equal((await get("admin", ai)).writer.revoked, true);
  const renewed = await call("admin", ai + "/grant", grant);
  assert.notEqual(renewed.writer.id, state.writer.id);
  await get(null, "/api/agents/v1/status", 404);
});

test("AI-1 调用格式、幂等、每日预算、失败脱敏和重启后记录", async (t) => {
  let calls = 0;
  const model = configuredModel(env, async (url, opts) => {
    assert.equal(url.href, env.AI_MODEL_URL);
    assert.equal(opts.headers.Authorization, "Bearer " + env.AI_MODEL_KEY);
    assert.equal(opts.redirect, "error");
    assert.equal(JSON.parse(opts.body).model, env.AI_MODEL_NAME);
    assert.ok(!opts.body.includes(env.AI_MODEL_KEY));
    if (++calls === 1) return response("请核对来源");
    throw Error(env.AI_MODEL_KEY);
  });
  const { call, get, start } = await site(t, false, undefined, model);
  await call("admin", ai + "/grant", grant);
  const request = ask(),
    post = (body, status) => call("admin", ai + "/runs", body, status);
  await post({ ...request, action: "publish" }, 400);
  const run = await post(request);
  assert.equal(run.output, "请核对来源");
  assert.deepEqual(await post(request), run);
  await post({ ...request, prompt: "重复编号" }, 409);
  await post(ask(), 502);
  await start(false);
  await post(ask(), 429);
  const state = await get("admin", ai);
  assert.equal(calls, 2);
  assert.equal(state.used, 2);
  assert.equal(state.runs[0].status, "failed");
  assert.ok(!JSON.stringify(state).includes(env.AI_MODEL_KEY));
  assert.ok(!JSON.stringify(state).includes(request.prompt));
});

test("AI-1 模型等待时允许撤销授权，运行中任务不能再次调用或保存结果", async (t) => {
  const ready = Promise.withResolvers(),
    pending = Promise.withResolvers();
  const model = configuredModel(env, () => {
    ready.resolve();
    return pending.promise;
  });
  const { call, get, revoke } = await site(t, false, undefined, model);
  const { writer } = await call("admin", ai + "/grant", grant);
  const request = ask(),
    running = call("admin", ai + "/runs", request, 409);
  await ready.promise;
  assert.equal((await call("admin", ai + "/runs", request)).status, "running");
  await call("admin", ai + "/runs", ask(), 409);
  await revoke(writer);
  pending.resolve(response("不能保存"));
  await running;
  const state = await get("admin", ai);
  assert.equal(state.runs[0].status, "failed");
  assert.ok(!JSON.stringify(state).includes("不能保存"));
});

test("AI-1 真实会话要求新动态码，模型调用期间登出即失效", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 17) });
  const aiModel = configuredModel(env, () => {
    db.exec("DELETE FROM site_sessions");
    return response("不应记录的内容");
  });
  const { db, admin, write } = await ownerSite(t, { aiModel });
  await write(admin, ai + "/grant", "POST", grant, 400);
  t.mock.timers.tick(30000);
  const verified = { ...grant, code: ownerCode() };
  await write(admin, ai + "/grant", "POST", verified);
  await write(admin, ai + "/grant", "POST", verified, 400);
  await write(admin, ai + "/runs", "POST", ask(), 401);
  assert.equal(
    db.prepare("SELECT status FROM ai_runs").pluck().get(),
    "failed",
  );
});

test("AI-1 连接探测 30 秒，生成 180 秒，到期不自动重试或泄露上游内容", async (t) => {
  const deadlines = [];
  t.mock.method(AbortSignal, "timeout", (ms) => {
    deadlines.push(ms);
    return AbortSignal.abort();
  });
  const send = t.mock.fn((_, opts) => opts.signal.throwIfAborted());
  for (const probe of [true, false]) {
    const model = configuredModel(env, send, probe);
    await assert.rejects(model.generate("test", "prompt"), {
      status: 504,
      message: probe ? /连接测试超时/ : /3 分钟.*计入额度/,
    });
  }
  assert.deepEqual(deadlines, [30000, 180000]);
  assert.equal(send.mock.callCount(), 2);
});

test("模型达到输出上限时拒绝半截稿件，不把不完整的多稿 JSON 存成一篇", async () => {
  const reply = () =>
    Response.json({
      choices: [
        {
          finish_reason: "length",
          message: { content: '{"topics":[{"title":"选题一"' },
        },
      ],
    });
  await assert.rejects(
    configuredModel(env, reply).generate("test", "五个选题"),
    {
      status: 502,
      message: /长度上限/,
    },
  );
});

test("AI-2 执行途中切换与回退不改变已选版本，重试不会重新调用模型", async (t) => {
  const ready = Promise.withResolvers(),
    pending = Promise.withResolvers();
  const inputs = [];
  const model = configuredModel(env, (_, options) => {
    inputs.push(JSON.parse(options.body).messages[1].content);
    ready.resolve();
    return pending.promise.then(() => response("核验结果"));
  });
  const { call } = await site(t, false, undefined, model);
  await call("admin", ai + "/grant", grant);
  const name = "news-check",
    request = { ...ask(), skills: [name] };
  const toggle = (version, currentVersion) =>
    call(
      "admin",
      ai + "/skills",
      { name, version, currentVersion, active: true },
      200,
      { method: "PATCH" },
    );
  for (const baseVersion of [0, 1])
    await call(
      "admin",
      ai + "/skills",
      {
        baseVersion,
        markdown:
          "---\nname: news-check\ndescription: 核验\n---\n规则" +
          (baseVersion + 1),
      },
      201,
    );
  await call("admin", ai + "/runs", request, 409);
  await toggle(1, 0);
  const first = call("admin", ai + "/runs", request);
  await ready.promise;
  await toggle(2, 1);
  pending.resolve();
  const run = await first;
  assert.deepEqual(run.skills, [{ name, version: 1 }]);
  assert.deepEqual(await call("admin", ai + "/runs", request), run);
  const second = await call("admin", ai + "/runs", {
    ...request,
    requestId: randomUUID(),
  });
  assert.deepEqual(second.skills, [{ name, version: 2 }]);
  assert.equal(inputs.length, 2);
  assert.match(inputs[0], /规则1/);
  assert.doesNotMatch(inputs[0], /规则2/);
  assert.match(inputs[1], /规则2/);
  await toggle(1, 2);
});

test("AI-2 误粘的模型密钥不能进入技能、授权或任务记录", async (t) => {
  const model = configuredModel(env, () => assert.fail("不应向模型发送凭证"));
  const { call, get, db } = await site(t, false, undefined, model);
  await call("admin", ai + "/grant", { ...grant, reason: env.AI_MODEL_KEY });
  assert.equal(
    db.prepare("SELECT reason FROM agent_clients").pluck().get(),
    "",
  );
  assert.ok(!db.serialize().includes(Buffer.from(env.AI_MODEL_KEY)));
  await call(
    "admin",
    ai + "/skills",
    {
      baseVersion: 0,
      markdown: "---\nname: news\ndescription: 内容\n---\n" + env.AI_MODEL_KEY,
    },
    400,
  );
  await call(
    "admin",
    ai + "/runs",
    { ...ask(), prompt: env.AI_MODEL_KEY },
    400,
  );
  assert.deepEqual((await get("admin", ai + "/skills")).items, []);
  assert.equal((await get("admin", ai)).used, 0);
});
