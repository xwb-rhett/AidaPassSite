import assert from "node:assert/strict";
import test from "node:test";
import {
  modelDiscovery,
  modelProviders,
} from "@aidapass/shared/modelProviders";
import { ownerCode, ownerSite } from "./native-newsroom-fixture.mjs";

const path = "/api/operations/ai/model";
const key = "fake-private-discovery-key";
const deepseek = { provider: "deepseek", version: 0, key };
const sample = { data: [{ id: "simple-chat" }] };

async function setup(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 18) });
  const modelFetch = t.mock.fn(async (_url, init) =>
    Response.json(
      init.method === "GET"
        ? sample
        : { choices: [{ message: { content: "OK" } }] },
    ),
  );
  const { admin, write, db } = await ownerSite(t, { modelFetch });
  return {
    db,
    modelFetch,
    read: () => write(admin, path, "GET"),
    find: (data, status) => write(admin, path + "/ids", "POST", data, status),
    save: (data, status) => {
      t.mock.timers.tick(30000);
      return write(
        admin,
        path,
        "PUT",
        { name: "simple-chat", ...data, code: ownerCode() },
        status,
      );
    },
  };
}

test("模型列表仅查询固定同域地址，公开目录不发送密钥，各家原始元数据不出站", async (t) => {
  const { find, read, db, modelFetch } = await setup(t);
  const initial = await read();
  for (const { id: provider, url } of modelProviders) {
    const mode = modelDiscovery[provider];
    t.mock.timers.tick(6000);
    if (!mode) {
      await find({ provider, version: 0, key }, 400);
      continue;
    }
    const id = "simple-chat";
    const source =
      {
        qwen: {
          output: {
            total: 1,
            permissions: [
              { model: id, permissions: { inference: true } },
              { model: "other", permissions: { inference: false } },
            ],
          },
        },
        xai: {
          models: [{ id }, { id: "music", output_modalities: ["AUDIO"] }],
        },
        gemini: { data: [{ id: "models/" + id }] },
        together: [
          { type: "chat", id },
          { type: "image", id: "other" },
        ],
        cohere: {
          models: [{ name: id }, { name: "old", is_deprecated: true }],
        },
        fireworks: { models: [{ name: id }] },
        "opencode-go": {
          data: [
            { id, api: { "chat-completions": {} } },
            { id: "other", api: { responses: {} } },
          ],
        },
        openrouter: {
          data: [
            { id, endpoints: ["/api/v1/chat/completions"] },
            { id: "music", endpoints: ["/api/v1/responses"] },
          ],
        },
      }[provider] ?? sample;
    modelFetch.mock.mockImplementationOnce(async () => Response.json(source));
    const result = await find({
      provider,
      version: 0,
      ...(mode === "key" && { key }),
    });
    assert.deepEqual(result, { ids: [id], truncated: false }, provider);
    const [address, options] = modelFetch.mock.calls.at(-1).arguments;
    assert.equal(address.origin, new URL(url).origin);
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.body, undefined);
    assert(!address.href.includes(key));
    const headers = new Headers(options.headers);
    assert.equal(
      headers.get("authorization"),
      mode === "key" ? "Bearer " + key : null,
    );
    assert.equal(headers.has("anthropic-version"), provider === "anthropic");
    if (provider === "deepseek") assert.equal(address.pathname, "/models");
    if (provider === "opencode-go")
      assert.equal(address.pathname, "/inference/go/v1/models");
    if (provider === "siliconflow")
      assert.equal(address.searchParams.get("sub_type"), "chat");
  }
  assert.equal(modelFetch.mock.callCount(), Object.keys(modelDiscovery).length);
  assert.deepEqual(await read(), initial);
  assert.ok(!db.serialize().includes(key));
});

test("复用密钥只限同服务商当前版本，查询不改变配置，另选模型仍需验证后保存", async (t) => {
  const { find, read, save, modelFetch, db } = await setup(t);
  for (const input of [
    { provider: "deepseek", version: 0 },
    { ...deepseek, provider: "openrouter" },
    { ...deepseek, provider: "__proto__" },
    { ...deepseek, url: "https://example.test" },
    { ...deepseek, key: "sk-ant-test-only" },
  ])
    await find(input, 400);
  assert.equal(modelFetch.mock.callCount(), 0);
  const saved = await save(deepseek);
  const reuse = { version: 1, provider: "deepseek" };
  await find({ ...reuse, provider: "openai" }, 400);
  await save({ ...reuse, provider: "openai" }, 400);
  await find(deepseek, 409);
  assert.equal(modelFetch.mock.callCount(), 1);
  await find(reuse);
  assert.deepEqual(await read(), saved);
  const changed = await save({ ...reuse, name: "other-chat" });
  assert.equal(changed.name, "other-chat");
  await find({ ...reuse, version: 2 });
  for (const {
    arguments: [, options],
  } of modelFetch.mock.calls)
    assert.equal(
      new Headers(options.headers).get("authorization"),
      "Bearer " + key,
    );
  assert.ok(!db.serialize().includes(key));
});

test("只返回安全且去重的 ID，拦截重定向、无效响应和上游密钥回显，限制目录体积", async (t) => {
  const { find, modelFetch } = await setup(t);
  const once = (response) =>
    modelFetch.mock.mockImplementationOnce(async () => response);
  once(
    Response.json({
      data: [
        { id: "org/a:v2", secret: key },
        { id: "org/a:v2" },
        { id: key },
        { id: "x/" + key },
        { id: "sk-proj-fake" },
        { id: "invalid id" },
        { id: "a/../../b" },
        { id: "whisper-1" },
        { id: "text-embedding-x" },
        { id: "old", active: false },
        { id: "chat", status: "offline" },
        { id: "long", capabilities: { completion_chat: false } },
        { id: "b" },
      ],
    }),
  );
  assert.deepEqual(await find(deepseek), {
    ids: ["b", "org/a:v2"],
    truncated: false,
  });
  for (const response of [
    Response.redirect("https://example.test/"),
    new Response(key, { status: 401 }),
    Response.json({ error: key }),
    new Response("x".repeat(4194305)),
  ]) {
    once(response);
    assert.ok(!JSON.stringify(await find(deepseek, 502)).includes(key));
  }
  once(
    Response.json({
      data: Array.from({ length: 1001 }, (_, i) => ({ id: "chat-" + i })),
    }),
  );
  const limited = await find(deepseek);
  assert.equal(limited.ids.length, 1000);
  assert.equal(limited.truncated, true);
});

test("读取多页模型时固定主机并限制翻页，结果返回前重新核对版本和管理员会话", async (t) => {
  const { find, modelFetch, db, save } = await setup(t);
  const claude = { ...deepseek, provider: "anthropic" };
  const page = {
    data: [{ id: "claude-a" }],
    last_id: "claude-a",
    has_more: true,
  };
  modelFetch.mock.mockImplementationOnce(async () => Response.json(page));
  const result = await find(claude);
  assert.deepEqual(result, {
    ids: ["claude-a", "simple-chat"],
    truncated: false,
  });
  assert.equal(
    modelFetch.mock.calls[1].arguments[0].searchParams.get("after_id"),
    "claude-a",
  );
  modelFetch.mock.mockImplementationOnce(async () => {
    await save(deepseek);
    return Response.json(sample);
  });
  await find(claude, 409);
  modelFetch.mock.mockImplementationOnce(async () => {
    db.exec("DELETE FROM site_sessions");
    return Response.json(sample);
  });
  await find({ ...claude, version: 1 }, 401);
});
