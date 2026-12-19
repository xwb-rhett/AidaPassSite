import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { join } from "node:path";
import test from "node:test";
import { modelProviders } from "@aidapass/shared/modelProviders";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";
import { site } from "./main-agent-fixture.mjs";
import { ownerCode, ownerSite } from "./native-newsroom-fixture.mjs";

const ai = "/api/operations/ai";
const path = ai + "/model";
const first = {
  provider: "deepseek",
  name: "deepseek-flash",
  key: "fake-test-key-a-1234",
};
const second = {
  provider: "openai",
  name: "gpt-4.1-mini",
  key: "fake-test-key-b-5678",
};
const go = {
  provider: "opencode-go",
  name: "opencode-go/kimi-k3",
  key: "oc_sk_example_for_test_only",
};
const grant = { days: 7, dailyLimit: 3 };
const ask = (prompt = "列举三个选题") => ({
  action: "ask",
  requestId: randomUUID(),
  prompt,
});
const reply = (content = "连接正常") =>
  Response.json({ choices: [{ message: { content } }] });

function fresh(t) {
  t.mock.timers.tick(30000);
  return ownerCode();
}

function assertNoKeys(data) {
  const bytes = Buffer.isBuffer(data) ? data : JSON.stringify(data);
  for (const { key } of [first, second, go])
    assert.equal(bytes.includes(key), false);
}

async function studio(t, aiModel) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 17) });
  const calls = [];
  const modelFetch = t.mock.fn(async (url, options) => {
    calls.push({
      url: url.href,
      redirect: options.redirect,
      authorization: new Headers(options.headers).get("authorization"),
      session: new Headers(options.headers).get("x-opencode-session"),
      agent: new Headers(options.headers).get("user-agent"),
      anthropic: new Headers(options.headers).get("anthropic-version"),
      body: JSON.parse(options.body),
    });
    if (url.hostname === "api.anthropic.com")
      return Response.json({
        stop_reason: "end_turn",
        content: [
          { type: "thinking", thinking: "private-model-trace" },
          { type: "text", text: "试写成功" },
        ],
      });
    return reply("试写成功");
  });
  const real = await ownerSite(t, { aiModel, modelFetch });
  const { write, admin } = real;
  return {
    ...real,
    calls,
    modelFetch,
    get: () => write(admin, path, "GET"),
    save: (config, version, status) =>
      write(admin, path, "PUT", { ...config, version, code: fresh(t) }, status),
    remove: (version, status) =>
      write(admin, path, "DELETE", { version, code: fresh(t) }, status),
    authorize: () =>
      write(admin, ai + "/grant", "POST", { ...grant, code: fresh(t) }),
    run: (status, prompt) =>
      write(admin, ai + "/runs", "POST", ask(prompt), status),
  };
}

test("模型接入仅面向真实管理会话，变更需独立动态码，禁止自填地址或无效凭证", async (t) => {
  const { register, login, admin, write, get, save, calls } = await studio(t);
  const user = await login(await register("writer"));
  const request = { ...first, version: 0 };
  for (const [actor, status] of [
    [{}, 401],
    [user, 403],
  ]) {
    await write(actor, path, "GET", undefined, status);
    await write(actor, path, "PUT", request, status);
    await write(actor, path, "DELETE", { version: 0 }, status);
  }
  const initial = await get();
  assert.equal(initial.source, "none");
  assert.equal(initial.version, 0);
  await write(admin, path, "PUT", request, 400);
  await write(admin, path, "PUT", { ...request, code: ownerCode() }, 400);
  for (const invalid of [
    { url: "https://other.example.test/chat" },
    { provider: "unknown" },
    { name: "含有空格 model" },
    { key: "short" },
    { key: "bad credential" },
    { key: "x".repeat(513) },
    { name: first.key },
  ])
    await save({ ...first, ...invalid }, 0, 400);
  assert.equal(calls.length, 0);
  assert.deepEqual(await get(), initial);
});

for (const group of new Set(modelProviders.map((item) => item.group))) {
  test(group + "逐一验证默认模型的连接、加密保存和试写", async (t) => {
    const { get, save, run, authorize, calls, db } = await studio(t);
    const { providers } = await get();
    let version = 0;
    for (const item of modelProviders.filter((p) => p.group === group)) {
      const { id, suggestedModel: name, url } = item;
      assert.equal(providers.find((p) => p.id === id).suggestedModel, name);
      const key = "example-" + randomUUID();
      const next = await save({ provider: id, name, key }, version);
      assert.equal(next.provider, id);
      assert.equal(next.version, ++version);
      if (version === 1) await authorize();
      const result = await run();
      assert.equal(result.model, name);
      assert.equal(result.output, "试写成功");
      assert.ok(!db.serialize().includes(key));
      assert.equal(calls.length, 2);
      for (const [i, call] of calls.splice(0).entries()) {
        assert.equal(call.url, url);
        assert.equal(call.redirect, "error");
        assert.equal(call.authorization, "Bearer " + key);
        const { body } = call;
        assert.equal(body.model, name);
        assert.ok(!JSON.stringify(body).includes(key));
        const limit = [
          "openai",
          "moonshot",
          "groq",
          "xai",
          "cerebras",
          "minimax",
        ].includes(id);
        assert.equal(
          body[limit ? "max_completion_tokens" : "max_tokens"],
          i ? 4096 : 64,
        );
        assert.equal(
          body[limit ? "max_tokens" : "max_completion_tokens"],
          undefined,
        );
        const claude = id === "anthropic";
        assert.equal(call.anthropic, claude ? "2026-10-21" : null);
        assert.equal(!!call.session, id === "opencode-go");
        assert.equal(!!body.system, claude);
        assert.deepEqual(
          body.messages.map((m) => m.role),
          claude ? ["user"] : ["system", "user"],
        );
        if (id === "qwen" || id === "siliconflow")
          assert.equal(body.enable_thinking, false);
        if (id === "moonshot") assert.equal(body.reasoning_effort, "low");
        if (id === "doubao")
          assert.deepEqual(body.thinking, { type: "disabled" });
      }
    }
    assert.ok(!db.serialize().includes("private-model-trace"));
  });
}

test("一次接入供试写、创建和修订共用，送审不调用模型", async (t) => {
  const { admin, write, save, get, authorize, modelFetch } = await studio(t);
  const saved = await save(first, 0);
  await authorize();
  const requests = [];
  modelFetch.mock.mockImplementation(async (url, options) => {
    const { model, messages } = JSON.parse(options.body);
    const { action } = JSON.parse(messages.at(-1).content);
    requests.push(action);
    assert.equal(url.href, "https://api.deepseek.com/chat/completions");
    assert.equal(model, first.name);
    assert.equal(options.headers.Authorization, "Bearer " + first.key);
    if (action === "ask") return reply("建议关注交付进度。");
    return reply(
      JSON.stringify({
        title: "项目交付进度",
        summary: "核实发货计划",
        tag: "新鲜科技",
        body:
          action === "create" ? "计划十一月发货。" : "项目方预计十一月发货。",
      }),
    );
  });
  const task = (action, draft) =>
    write(admin, ai + "/runs", "POST", {
      requestId: randomUUID(),
      action,
      ...(draft && { articleId: draft.articleId, version: draft.version }),
      ...(action !== "submit" && { prompt: "核实项目交付时间" }),
      ...(["create", "revise"].includes(action) && {
        sources: ["https://example.org/news"],
      }),
    });
  const trial = await task("ask");
  const draft = await task("create");
  const revision = await task("revise", draft);
  const submitted = await task("submit", revision);
  assert.deepEqual(requests, ["ask", "create", "revise"]);
  assert.equal(submitted.model, null);
  assert.equal(submitted.status, "done");
  assert.equal((await write(admin, ai, "GET")).used, 3);
  assert.deepEqual(await get(), saved);
  assertNoKeys([trial, draft, revision, submitted]);
});

test("跨平台误贴密钥、密钥误填模型路径都在发送前拒绝", async (t) => {
  const { save, calls } = await studio(t);
  for (const key of [
    "sk-ant-test-only",
    "sk-proj-test-only",
    "sk-or-v1-test-only",
    "gsk_fake_key",
    "xai-fake-key",
    "nvapi-test",
    "AIzaTestOnly",
    "AQ.test-only",
    "bce-v3/test/key",
  ]) {
    await save({ ...first, key }, 0, 400);
    await save({ ...first, name: "vendor/" + key }, 0, 400);
  }
  assert.equal(calls.length, 0);
  await save(
    { provider: "qwen", name: "custom.model", key: "sk-test-only" },
    0,
  );
  assert.equal(calls[0].body.enable_thinking, undefined);
});

test("Claude 不把工具调用、思考块或上游错误当作连接成功", async (t) => {
  const { save, get, modelFetch } = await studio(t);
  const saved = await save(first, 0);
  const model = { ...second, provider: "anthropic", name: "claude-haiku-5-5" };
  for (const data of [
    {
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "hidden" }],
    },
    {
      stop_reason: "tool_use",
      content: [{ type: "text", text: "incomplete" }, { type: "tool_use" }],
    },
    {
      error: { message: second.key },
      choices: [{ message: { content: "OK" } }],
    },
  ]) {
    modelFetch.mock.mockImplementationOnce(async () => Response.json(data));
    assertNoKeys(await save(model, 1, 502));
    assert.deepEqual(await get(), saved);
  }
});

test("OpenCode Go 使用独立端点、模型 ID 与会话标识，防止密钥误发", async (t) => {
  const { db, calls, get, save, authorize, run } = await studio(t);
  const url = "https://opencode.ai/inference/go/openai/v1/chat/completions";
  assert.deepEqual(
    (await get()).providers.find(({ id }) => id === go.provider),
    { id: go.provider, label: "OpenCode Go", url, suggestedModel: "kimi-k3" },
  );
  await save({ ...first, key: go.key }, 0, 400);
  await save({ ...go, name: "opencode-go/oc_sk_wrong_field" }, 0, 400);
  assert.equal(calls.length, 0);
  const config = await save(go, 0);
  assert.equal(config.name, "kimi-k3");
  assert.equal(config.provider, go.provider);
  await authorize();
  assert.equal((await run()).model, "kimi-k3");
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url, url);
    assert.equal(call.redirect, "error");
    assert.equal(call.authorization, "Bearer " + go.key);
    assert.equal(call.body.model, "kimi-k3");
    assert.match(call.agent, /^AidaPass-Editorial\//);
    assert.match(call.session, /^ses_[a-f0-9]{32}$/);
    assertNoKeys(call.body);
  }
  assert.notEqual(calls[0].session, calls[1].session);
  assertNoKeys(config);
  assertNoKeys(db.serialize());
  await save(second, 1);
  assert.equal(calls.at(-1).session, null);
  assert.equal(calls.at(-1).agent, null);
});

test("Go 的短连接测试允许推理耗尽预算，采编任务仍必须返回可见正文", async (t) => {
  const { db, modelFetch, save, authorize, run } = await studio(t);
  const hidden = "private-probe-reasoning";
  modelFetch.mock.mockImplementation(async () =>
    Response.json({
      choices: [
        {
          finish_reason: "length",
          message: { content: null, reasoning_content: hidden },
        },
      ],
    }),
  );
  assert.equal((await save(go, 0)).source, "saved");
  await authorize();
  await run(502);
  assert.ok(!db.serialize().includes(hidden));
});

test("模拟管理员不能提交真实模型配置，服务器注入的模型不可覆盖或断开", async (t) => {
  const demo = await site(t, false);
  assert.equal((await demo.get("admin", path)).source, "demo");
  await demo.call("admin", path, { ...first, version: 0 }, 403, {
    method: "PUT",
  });
  await demo.call("admin", path, { version: 0 }, 403, { method: "DELETE" });
  const { get, save, remove, calls } = await studio(t, {
    name: "managed",
    dailyLimit: 9,
    generate: async () => assert.fail("不应调用环境模型"),
  });
  const original = await get();
  assert.equal(original.source, "environment");
  await save(first, original.version, 409);
  await remove(original.version, 409);
  assert.deepEqual(await get(), original);
  assert.equal(calls.length, 0);
});

test("连接、切换和断开立即生效，历史任务不带明文，密钥不能写入技能和提示词", async (t) => {
  const { db, write, admin, get, save, run, remove, calls, authorize } =
    await studio(t);
  const saved = await save(first, 0);
  assert.equal(saved.source, "saved");
  assert.equal(saved.version, 1);
  assert.equal(saved.provider, first.provider);
  assert.equal(saved.name, first.name);
  assert.deepEqual(await get(), saved);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(calls[0].authorization, "Bearer " + first.key);
  assert.equal(calls[0].redirect, "error");
  assert.equal(calls[0].body.model, first.name);
  assert.ok(calls[0].body.max_tokens <= 64);
  assertNoKeys([saved, calls[0].body]);
  const stored = () =>
    db.prepare("SELECT sealed FROM ai_model_settings").pluck().get();
  assert.ok(stored());
  assertNoKeys(db.serialize());
  await save({ ...second, name: first.key }, 1, 400);
  await write(
    admin,
    ai + "/skills",
    "POST",
    {
      baseVersion: 0,
      markdown: "---\nname: draft\ndescription: 试写\n---\n" + first.key,
    },
    400,
  );
  await run(409);
  await authorize();
  await run(400, first.key);
  assert.equal((await run()).model, first.name);
  const updated = await save(second, 1);
  assert.equal(updated.version, 2);
  await save(first, 1, 409);
  await remove(1, 409);
  await run(400, second.key);
  const result = await run();
  assert.equal(result.model, second.name);
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1).url, "https://api.openai.com/v1/chat/completions");
  assert.equal(calls.at(-1).authorization, "Bearer " + second.key);
  await write(admin, path, "DELETE", { version: 2 }, 400);
  const cleared = await remove(2);
  assert.equal(cleared.source, "none");
  assert.equal(cleared.version, 3);
  assert.equal(stored(), null);
  await run(503);
  const center = await write(admin, ai, "GET");
  assert.equal(center.model, null);
  assert.equal(center.writer.active, true);
  assertNoKeys([updated, result, cleared, center]);
  assertNoKeys(db.serialize());
  assert.deepEqual(
    db
      .prepare(
        "SELECT action,version FROM agent_events WHERE action LIKE 'ai:model-%' AND version IS NOT NULL ORDER BY rowid",
      )
      .all(),
    [
      { action: "ai:model-save", version: 1 },
      { action: "ai:model-save", version: 2 },
      { action: "ai:model-remove", version: 3 },
    ],
  );
});

test("上游失败或回传密钥时保留旧配置，探测期间退出后禁止保存", async (t) => {
  const { get, save, modelFetch, db } = await studio(t);
  const saved = await save(first, 0);
  for (const failure of [
    () => new Response(second.key, { status: 401 }),
    () => reply(second.key),
  ]) {
    modelFetch.mock.mockImplementationOnce(failure);
    assertNoKeys(await save(second, 1, 502));
    assert.deepEqual(await get(), saved);
  }
  modelFetch.mock.mockImplementationOnce(() => {
    db.exec("DELETE FROM site_sessions");
    return reply();
  });
  await save(second, 1, 401);
  assert.equal(
    db.prepare("SELECT version FROM ai_model_settings").pluck().get(),
    1,
  );
  assertNoKeys(db.serialize());
});

test("慢连接不能覆盖已保存的新模型，断开后未完成的调用不能写回结果", async (t) => {
  const { admin, write, modelFetch, save, get, authorize, remove, run } =
    await studio(t);
  // Interleave HTTP requests deterministically at the model I/O boundary.
  modelFetch.mock.mockImplementationOnce(async () => {
    await save(second, 0);
    return reply();
  });
  await save(first, 0, 409);
  assert.equal((await get()).name, second.name);
  await authorize();
  modelFetch.mock.mockImplementationOnce(async () => {
    await remove(1);
    return reply("这是已断开的旧模型结果");
  });
  await run(409);
  const state = await write(admin, ai, "GET");
  assert.equal(state.model, null);
  assert.equal(state.runs[0].status, "failed");
  assert.doesNotMatch(JSON.stringify(state), /已断开的旧模型结果/);
});

test("密文绑定服务商地址、模型 ID 与版本，只改任一字段都不能发出外部调用", async (t) => {
  const { save, authorize, db, run, calls } = await studio(t);
  await save(first, 0);
  await authorize();
  const update = db.prepare(
    "UPDATE ai_model_settings SET provider=?,name=?,version=? WHERE id=1",
  );
  for (const [provider, name, version] of [
    [second.provider, first.name, 1],
    [first.provider, second.name, 1],
    [first.provider, first.name, 2],
  ]) {
    update.run(provider, name, version);
    assertNoKeys(await run(503));
  }
  assert.equal(calls.length, 1);
});

test("从磁盘副本重新启动后仍可用原密钥执行任务", async (t) => {
  const { db, admin, uploadDir, origin, authorize, save, calls, modelFetch } =
    await studio(t);
  await save(first, 0);
  await authorize();
  const filename = join(uploadDir, "restored.sqlite");
  await db.backup(filename);
  const restored = openDatabase(filename);
  try {
    const app = createApp(restored, {
      production: true,
      origin,
      modelFetch,
      uploadDir,
    });
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const url = "http://127.0.0.1:" + server.address().port + ai + "/runs";
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...admin,
        },
        body: JSON.stringify(ask()),
      });
      const task = await response.json();
      assert.equal(response.status, 200, task.error);
      assert.equal(task.output, "试写成功");
      assert.equal(calls.length, 2);
      assert.equal(calls.at(-1).authorization, "Bearer " + first.key);
      assertNoKeys(task);
    } finally {
      app.emit("shutdown");
      const done = once(server, "close");
      server.close();
      server.closeAllConnections();
      await done;
    }
  } finally {
    restored.close();
  }
});
