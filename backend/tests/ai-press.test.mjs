import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { ownerCode, ownerSite } from "./native-newsroom-fixture.mjs";

const ai = "/api/operations/ai";
const query = "桌面智能助手";
const modelKey = "oc_sk_text-only-for-test";
const searchKey = "tvly-search-only-for-test";
const imageKey = "sk-proj-images-only-for-test";
const quote = "新版本支持在离线环境中建立笔记索引";
const text =
  "用户能手动选择本地文件夹，查看搜索结果对应的文件和段落。每次查找同一份资料时，可以对照记录核实版本与日期。";

async function setup(
  t,
  {
    count = 1,
    sourceCount = count,
    planTopics = (topics) => topics,
    length = "brief",
    truncateAt,
    images = "none",
    imageCount = 1,
    art,
    imageLimit = 12,
    missing = 0,
    stepMs = 0,
    broken = false,
    hold,
  } = {},
) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 18) });
  const calls = [];
  const sent = [];
  const paragraphs = { brief: 5, standard: 9, deep: 17 }[length];
  const topics = Array.from({ length: sourceCount }, (_, i) => ({
    title: "离线助手发布第" + (i + 1) + "个模块",
    ids: [i + 1],
  }));
  const { write, admin, db } = await ownerSite(t, {
    modelFetch: async (url, options) => {
      const { hostname, pathname } = new URL(url);
      const request = JSON.parse(options.body);
      sent.push([hostname, options.headers.Authorization, options.body]);
      if (hostname === "api.tavily.com") {
        calls.push(pathname);
        const results = topics.map(({ title }, i) => ({
          title,
          url: "https://github.com/test/release-" + i,
          published_date: new Date(Date.now() - 60000).toISOString(),
          ...(pathname === "/extract" && {
            raw_content: quote + "。" + text.repeat(5),
          }),
        }));
        return Response.json({ results });
      }
      if (
        hostname === "api.openai.com" ||
        hostname === "ark.cn-beijing.volces.com"
      ) {
        calls.push("image");
        if (broken) return new Response("failed", { status: 503 });
        const bytes = await sharp({
          create: {
            width: 1536,
            height: 864,
            channels: 3,
            background: "#38a7cd",
          },
        })
          .png()
          .toBuffer();
        return Response.json({
          data: [{ b64_json: bytes.toString("base64") }],
        });
      }
      const message = request.messages.at(-1).content;
      const input = message.startsWith("{") ? JSON.parse(message) : {};
      const { action, plan } = input;
      if (action) calls.push(action);
      if (action && stepMs) t.mock.timers.tick(stepMs);
      if (action === "plan" && hold) await hold;
      if (action && truncateAt === (action === "plan" ? 0 : plan.ids[0]))
        return Response.json({
          choices: [
            {
              message: {
                content: '{"body":"残稿标记',
                reasoning_content: "隐藏推理标记",
              },
              finish_reason: "length",
            },
          ],
        });
      const content =
        action === "plan"
          ? JSON.stringify({ topics: planTopics(topics) })
          : action === "write"
            ? JSON.stringify({
                title: plan.title,
                summary: "离线整理工作资料的助手有了新进展",
                tag: "深度观察",
                body: [
                  plan.title + "。" + quote + "。",
                  "## 试用场景",
                  text.repeat(paragraphs),
                  "## 局限",
                  text.repeat(paragraphs - 1),
                  "还要核对 9393 份样本。",
                ].join("\n\n"),
                evidence: [
                  {
                    id: plan.ids[0],
                    quote:
                      missing === plan.ids[0]
                        ? "不存在于原文中的虚构句子"
                        : quote,
                  },
                ],
                pictures: [
                  { query: "offline assistant", prompt: "桌面上的笔记" },
                ],
              })
            : "OK";
      return Response.json({
        choices: [{ message: { content }, finish_reason: "stop" }],
      });
    },
  });
  const code = () => {
    t.mock.timers.tick(30000);
    return ownerCode();
  };
  const call = (path, method = "GET", body, status = 200) =>
    write(admin, ai + path, method, body, status);
  await call("/model", "PUT", {
    version: 0,
    provider: "opencode-go",
    name: "deepseek-v4.1-flash",
    key: modelKey,
    code: code(),
  });
  await call("/tools", "PUT", {
    version: 0,
    searchKey,
    imageKey,
    imageLimit,
    code: code(),
  });
  await call("/grant", "POST", { days: 2, dailyLimit: 5, code: code() });
  const job = await call(
    "/jobs",
    "POST",
    {
      area: "news",
      name: "前线编辑",
      instruction: "介绍离线助手的使用场景",
      dailyLimit: 5,
      dailyAt: null,
      enabled: true,
      skills: [],
      permissions: [],
      press: {
        query,
        days: 3,
        sites: ["github.com"],
        count,
        length,
        images,
        imageCount,
        art,
      },
      code: code(),
    },
    201,
  );
  const path = "/jobs/" + job.id;
  const run = (requestId = randomUUID(), status = 200, press) =>
    call(
      path + "/runs",
      "POST",
      { version: 1, prompt: "", requestId, press },
      status,
    );
  async function finish() {
    for (let i = 0; i < 200; i++) {
      const { items } = await call(path + "/runs");
      if (items[0].status !== "running") return items[0];
      await delay(10);
    }
    assert.fail("联网成稿未结束");
  }
  return { db, calls, sent, call, code, path, run, finish };
}

test("临时搜索和分图要求仅对本次生效，替换和清空配图要求不影响岗位默认值", async (t) => {
  const defaults = { prompt: "原有单色风格" };
  const s = await setup(t, { images: "generate", art: defaults });
  const saved = (await s.call("/jobs")).items[0];
  const requestId = randomUUID();
  const override = {
    query: "本地文件检索",
    imageCount: 2,
    art: { cover: "临时蓝色封面", inline: "临时橙色插图" },
  };
  await s.run(requestId, 200, { ...override, query: " " + override.query });
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.deepEqual(await s.run(requestId, 200, override), result);
  for (const change of [
    { query },
    { count: 2 },
    { length: "standard" },
    { images: "none" },
    { imageCount: 1 },
    { art: {} },
  ])
    await s.run(requestId, 409, { ...override, ...change });
  await s.run(requestId, 409);
  assert.deepEqual(s.calls, [
    "/search",
    "/extract",
    "plan",
    "write",
    "image",
    "image",
  ]);

  const images = () =>
    s.sent
      .filter(([host]) => host === "api.openai.com")
      .map(([, , body]) => JSON.parse(body).prompt);
  const [cover, inline] = images();
  assert.match(cover, /临时蓝色封面/);
  assert.doesNotMatch(cover, /临时橙色插图|原有单色风格/);
  assert.match(inline, /临时橙色插图/);
  assert.doesNotMatch(inline, /临时蓝色封面|原有单色风格/);
  for (const [host, , body] of s.sent.slice(1)) {
    if (host === "api.openai.com") continue;
    assert.doesNotMatch(body, /临时蓝色封面|临时橙色插图/);
    const request = JSON.parse(body);
    const input =
      host === "opencode.ai"
        ? JSON.parse(request.messages.at(-1).content)
        : request;
    assert.equal(input.query, override.query);
  }
  await s.run(randomUUID(), 200, { art: {} });
  assert.equal((await s.finish()).status, "done");
  assert.doesNotMatch(images()[2], /原有单色风格|临时蓝色封面|临时橙色插图/);
  await s.run();
  assert.equal((await s.finish()).status, "done");
  assert.match(images()[3], /原有单色风格/);
  const searches = s.sent
    .filter(([host]) => host === "api.tavily.com")
    .map(([, , body]) => JSON.parse(body).query);
  assert.deepEqual(searches, [
    override.query,
    override.query,
    query,
    query,
    query,
    query,
  ]);
  const current = (await s.call("/jobs")).items[0];
  assert.equal(current.version, saved.version);
  assert.deepEqual(current.press, saved.press);
  assert.doesNotMatch(
    s.db.serialize().toString(),
    /临时蓝色封面|临时橙色插图|本地文件检索/,
  );
});

test("配图按本次方式和数量预检额度，临时关闭可仅成稿，下一次仍使用原配置", async (t) => {
  const s = await setup(t, {
    images: "generate",
    imageCount: 2,
    imageLimit: 1,
  });
  await s.run(randomUUID(), 429, { images: "auto" });
  assert.deepEqual(s.calls, []);
  await s.run(randomUUID(), 200, { images: "none" });
  assert.equal((await s.finish()).status, "done");
  assert.deepEqual(s.calls, ["/search", "/extract", "plan", "write"]);
  await s.run(randomUUID(), 429);
  await s.run(randomUUID(), 200, { imageCount: 1 });
  assert.equal((await s.finish()).status, "done");
  assert.equal((await s.call("/tools")).imageUsed, 1);
  assert.equal((await s.call("")).used, 4);
});

test("临时篇数和篇幅用于选题、逐篇要求、模型预算及字数核验，下次运行恢复岗位默认值", async (t) => {
  const s = await setup(t, {
    sourceCount: 3,
    length: "deep",
    planTopics: (topics) =>
      topics.map((topic, i) => ({ ...topic, slot: i + 1 })),
  });
  const press = { count: 2, length: "brief", query: "桌面搜索工具" };
  const requestId = randomUUID();
  const run = (articlePrompts, status) =>
    s.call(
      s.path + "/runs",
      "POST",
      { requestId, version: 1, prompt: "", press, articlePrompts },
      status,
    );
  await run(["只填一项"], 400);
  assert.deepEqual(s.calls, []);
  const prompts = ["聚焦搜索", "突出隐私"];
  await run(prompts);
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.equal(result.drafts.length, 2);
  assert.deepEqual(await run(prompts), result);
  assert.deepEqual(s.calls, ["/search", "/extract", "plan", "write", "write"]);
  for (const [host, , body] of s.sent) {
    if (host === "api.tavily.com")
      assert.equal(JSON.parse(body).query, press.query);
  }
  const [, plan, first, second] = s.sent
    .filter(([host]) => host === "opencode.ai")
    .map(([, , body]) => JSON.parse(body));
  assert.match(plan.messages[0].content, /选出至多 2 个/);
  for (const [index, model] of [first, second].entries()) {
    assert.equal(model.max_tokens, 8192);
    assert.match(model.messages[0].content, /400 至 600 字/);
    assert.equal(
      JSON.parse(model.messages.at(-1).content).articlePrompt,
      prompts[index],
    );
  }
  const draft = await s.call("/articles/" + result.drafts[0].id);
  assert.match(draft.report.checks.join(" "), /400–600 字/);

  await s.run();
  const next = await s.finish();
  assert.equal(next.drafts.length, 1);
  const write = JSON.parse(s.sent.at(-1)[2]);
  assert.equal(write.max_tokens, 16384);
  assert.match(write.messages[0].content, /1500 至 2200 字/);
  assert.equal((await s.call("")).used, 5);
});

test("临时篇数决定整批配图额度，临时深度稿拦截过短正文", async (t) => {
  const s = await setup(t, { images: "generate", imageLimit: 1 });
  await s.run(randomUUID(), 429, { count: 5 });
  assert.deepEqual(s.calls, []);
  await s.run(randomUUID(), 200, { length: "deep" });
  const result = await s.finish();
  assert.equal(result.status, "failed");
  assert.match(result.output, /正文过短/);
  assert.deepEqual(s.calls, ["/search", "/extract", "plan", "write"]);
  assert.equal((await s.call("/tools")).imageUsed, 0);
});

test("仅接受非空的临时成稿设置，检索和计量前拦截无效值与密钥", async (t) => {
  const s = await setup(t);
  const key = randomUUID();
  await s.call("/tools", "PUT", {
    version: 1,
    imageKey: key,
    imageProvider: "seedream",
    imageLimit: 2,
    code: s.code(),
  });
  for (const invalid of [
    null,
    [],
    {},
    { count: 0 },
    { count: 6 },
    { count: 1.5 },
    { count: "2" },
    { days: 3 },
    { sites: [] },
    { length: "long" },
    { length: null },
    { query: " " },
    { query: "token=example" },
    { query: key },
    { query: modelKey },
    { images: "invalid" },
    { imageCount: 4 },
    { art: null },
    { art: { other: true } },
    { art: { cover: key } },
    { art: { inline: "https://example.com" } },
  ])
    await s.run(randomUUID(), 400, invalid);
  assert.deepEqual(s.calls, []);
  assert.deepEqual((await s.call(s.path + "/runs")).items, []);
  assert.equal((await s.call("")).used, 0);
});

test("逐篇要求按原篇号分配，跳过无效选题后不串稿、不写入历史或发送给检索和生图服务", async (t) => {
  const s = await setup(t, {
    count: 3,
    images: "generate",
    planTopics: ([a, b, c]) => [
      { ...c, slot: 3 },
      { ...b, slot: 2, ids: [999] },
      { ...b, slot: 3 },
      { ...b, slot: 4 },
      b,
      { ...a, slot: 1 },
    ],
  });
  const request = {
    requestId: randomUUID(),
    version: 1,
    prompt: "以入门读者为主",
    articlePrompts: ["强调隐私边界", "讨论维护成本", "说明兼容性"],
  };
  const run = (articlePrompts, status) =>
    s.call(s.path + "/runs", "POST", { ...request, articlePrompts }, status);
  await run(request.articlePrompts.map((text) => " " + text + "\n"));
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.equal(result.drafts.length, 2);
  assert.deepEqual(await run(request.articlePrompts), result);
  await run(["改用采访体", ...request.articlePrompts.slice(1)], 409);
  assert.deepEqual(s.calls, [
    "/search",
    "/extract",
    "plan",
    "write",
    "image",
    "write",
    "image",
  ]);
  const [plan, first, third] = s.sent
    .filter(([host]) => host === "opencode.ai")
    .slice(1)
    .map(([, , body]) => JSON.parse(JSON.parse(body).messages.at(-1).content));
  assert.deepEqual(plan.articlePrompts, request.articlePrompts);
  assert.equal(plan.prompt, request.prompt);
  for (const [slot, input] of [
    [1, first],
    [3, third],
  ]) {
    assert.equal(input.prompt, request.prompt);
    assert.equal(input.plan.slot, slot);
    assert.deepEqual(input.plan.ids, [slot]);
    assert.equal(input.articlePrompt, request.articlePrompts[slot - 1]);
    assert.equal(input.articlePrompts, undefined);
  }
  const snapshot = s.db.serialize();
  for (const text of [request.prompt, ...request.articlePrompts]) {
    assert.ok(!snapshot.includes(text));
    for (const [host, , body] of s.sent) {
      if (host !== "opencode.ai") assert.ok(!body.includes(text));
    }
  }
});

test("选题缺失篇号时不猜测要求归属，不继续写稿或配图", async (t) => {
  const s = await setup(t, { count: 2, images: "generate" });
  await s.call(s.path + "/runs", "POST", {
    requestId: randomUUID(),
    version: 1,
    prompt: "",
    articlePrompts: ["", "聚焦离线搜索"],
  });
  const result = await s.finish();
  assert.equal(result.status, "failed");
  assert.match(result.output, /有效篇号/);
  assert.deepEqual(s.calls, ["/search", "/extract", "plan"]);
});

test("逐篇要求在检索和计量前校验数量、内容与已存工具密钥，全空时可用旧请求重放", async (t) => {
  const s = await setup(t);
  const key = randomUUID();
  await s.call("/tools", "PUT", {
    version: 1,
    imageProvider: "seedream",
    imageKey: key,
    imageLimit: 2,
    code: s.code(),
  });
  const requestId = randomUUID();
  const run = (articlePrompts, status) =>
    s.call(
      s.path + "/runs",
      "POST",
      { requestId, version: 1, prompt: "", articlePrompts },
      status,
    );
  for (const invalid of [
    null,
    "",
    [],
    ["", ""],
    Array(6).fill(""),
    [false],
    ["字".repeat(2001)],
    ["Bearer secret"],
    [modelKey],
    [searchKey],
    ["包含" + key],
  ]) {
    await run(invalid, 400);
  }
  assert.deepEqual(s.calls, []);
  assert.equal((await s.call("")).used, 0);
  assert.deepEqual((await s.call(s.path + "/runs")).items, []);
  await run([" \n "]);
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.deepEqual(await s.run(requestId), result);
  assert.deepEqual(s.calls, ["/search", "/extract", "plan", "write"]);
});

for (const [length, limit] of Object.entries({
  brief: 8192,
  standard: 12288,
  deep: 16384,
})) {
  test(
    "OpenCode Go 联网成稿按篇幅分配写稿输出上限，探测和选题不变 · " + length,
    async (t) => {
      const s = await setup(t, { length });
      await s.run();
      const result = await s.finish();
      assert.equal(result.status, "done", result.output);
      assert.equal(result.drafts.length, 1);
      assert.deepEqual(
        s.sent
          .filter(([host]) => host === "opencode.ai")
          .map(([, , body]) => JSON.parse(body).max_tokens),
        [64, 4096, limit],
      );
      assert.equal((await s.call("")).used, 2);
    },
  );
}

for (const [truncateAt, stage] of ["选题", "写稿"].entries()) {
  test(
    "标准稿" + stage + "被截断时指明阶段，不存残稿、不配图、不重发",
    async (t) => {
      const s = await setup(t, {
        length: "standard",
        truncateAt,
        images: "generate",
        imageCount: 2,
      });
      await s.run();
      const result = await s.finish();
      assert.equal(result.status, "failed");
      assert.match(result.output, new RegExp(stage + "时模型输出达到长度上限"));
      assert.doesNotMatch(result.output, /减少篇数|残稿标记|隐藏推理标记/);
      assert.deepEqual(s.calls, [
        "/search",
        "/extract",
        "plan",
        ...(truncateAt ? ["write"] : []),
      ]);
      assert.equal((await s.call("")).used, truncateAt + 1);
      assert.equal((await s.call(s.path + "/drafts")).total, 0);
    },
  );
}

test("同批中一篇被截断仍继续核验并保存其余完整稿件", async (t) => {
  const s = await setup(t, { count: 3, truncateAt: 2 });
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.match(result.output, /2 \/ 3.*写稿时模型输出达到长度上限/);
  assert.deepEqual(
    result.drafts.map((d) => d.title),
    ["离线助手发布第1个模块", "离线助手发布第3个模块"],
  );
  assert.equal((await s.call("")).used, 4);
});

test("一次选五篇，分别核验与存稿，重放不重复计量，实际调用与密钥各自隔离", async (t) => {
  const s = await setup(t, { count: 5 });
  const id = randomUUID();
  assert.equal((await s.run(id)).status, "running");
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.equal(result.drafts.length, 5);
  assert.deepEqual(await s.run(id), result);
  assert.deepEqual(s.calls, [
    "/search",
    "/extract",
    "plan",
    ...Array(5).fill("write"),
  ]);
  assert.equal((await s.call("")).used, 6);
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) FROM articles WHERE status='hidden' AND hidden_state='draft'",
      )
      .pluck()
      .get(),
    5,
  );
  assert.equal(
    s.db
      .prepare("SELECT count(*) FROM articles WHERE status='published'")
      .pluck()
      .get(),
    0,
  );
  const keys = {
    "api.tavily.com": searchKey,
    "opencode.ai": modelKey,
    "api.openai.com": imageKey,
  };
  for (const [host, header, body] of s.sent) {
    assert.equal(header, "Bearer " + keys[host]);
    for (const key of Object.values(keys)) assert.ok(!body.includes(key));
  }
  for (const key of Object.values(keys))
    assert.ok(!s.db.serialize().includes(key));
  for (const [index, draft] of result.drafts.entries()) {
    const saved = await s.call("/articles/" + draft.id);
    assert.equal(saved.status, "draft");
    assert.equal(saved.sources[0], "https://github.com/test/release-" + index);
    assert.equal(saved.report.sources[0].url, saved.sources[0]);
    assert.equal(saved.report.sources[0].quote, quote);
    assert.match(saved.report.checks.join(" "), /9393/);
  }
  for (const [position, draft] of result.drafts.entries()) {
    await s.call(s.path + "/runs/" + id + "/drafts/" + position, "PATCH", {
      action: "trash",
      id: draft.id,
      version: draft.version,
    });
  }
  assert.equal((await s.call(s.path + "/drafts")).total, 0);
  await s.run();
  const next = await s.finish();
  assert.equal(next.status, "done", next.output);
  assert.equal(next.drafts.length, 5);
  assert.equal((await s.call(s.path + "/drafts?trash=1")).total, 5);
  assert.equal((await s.call("")).used, 12);
});

test("接近通用写入频率上限时，在检索和模型计费前检查整批余量", async (t) => {
  const s = await setup(t, { count: 2 });
  s.db
    .prepare(
      `WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<119)
    INSERT INTO agent_receipts (client_id,request_key,fingerprint,action,at,result)
    SELECT id,'test-'||n,'','create',?,'{}' FROM agent_clients,seq WHERE token_hash='internal:'||id`,
    )
    .run(new Date().toISOString());
  await s.run(randomUUID(), 429);
  assert.deepEqual(s.calls, []);
  assert.equal((await s.call("")).used, 0);
});

test("从已有 OpenAI 改为方舟订阅，密钥分开加密，保留检索配置与限额，封面和正文插图写入同一篇草稿", async (t) => {
  const art = {
    style: "isometric",
    prompt: "雾蓝色金属",
    negative: "霓虹灯管",
    cover: "单个放大的立方体",
    inline: "展开内部层次",
  };
  const s = await setup(t, {
    images: "generate",
    imageCount: 2,
    imageLimit: 2,
    art,
  });
  assert.deepEqual((await s.call("/jobs")).items[0].press.art, art);
  const planKey = "ark-plan-test-only-credential";
  const save = (body, status = 200) =>
    s.call(
      "/tools",
      "PUT",
      {
        version: 1,
        imageLimit: 2,
        imageProvider: "seedream",
        ...body,
        code: s.code(),
      },
      status,
    );
  assert.equal((await s.call("/tools")).imageProvider, "openai");
  await save({}, 400);
  await save({ imageKey: imageKey }, 400);
  await save({ imageKey: searchKey }, 400);
  const settings = await save({ imageKey: planKey });
  assert.deepEqual(settings, {
    version: 2,
    search: true,
    images: true,
    imageProvider: "seedream",
    imageModel: "doubao-seedream-5.5",
    imageLimit: 2,
    imageUsed: 0,
  });
  // Existing provider and both secrets survive an unrelated settings write.
  await save({ version: 2, imageProvider: undefined });
  assert.equal((await s.call("/tools")).imageProvider, "seedream");
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  const draft = await s.call("/articles/" + result.drafts[0].id);
  assert.ok(draft.cover);
  assert.match(draft.body, /!\[.+\]\(/);
  assert.equal(draft.report.images.length, 2);
  for (const image of draft.report.images)
    assert.match(image.credit, /AI 生成示意图.*Seedream/);
  assert.equal((await s.call("/tools")).imageUsed, 2);
  await s.run(randomUUID(), 429);
  const pictures = s.sent
    .filter(([host]) => host === "ark.cn-beijing.volces.com")
    .map(([, , body]) => JSON.parse(body).prompt);
  assert.equal(pictures.length, 2);
  for (const prompt of pictures) {
    assert.match(prompt, /等距 3D/);
    assert.match(prompt, /雾蓝色金属/);
    assert.match(prompt, /避免.*霓虹灯管/);
    assert.doesNotMatch(prompt, /扁平图形/);
  }
  assert.ok(
    pictures[0].includes(art.cover) && !pictures[0].includes(art.inline),
  );
  assert.ok(
    pictures[1].includes(art.inline) && !pictures[1].includes(art.cover),
  );
  for (const [host, header, body] of s.sent) {
    const keys = {
      "api.tavily.com": searchKey,
      "opencode.ai": modelKey,
      "ark.cn-beijing.volces.com": planKey,
    };
    assert.ok(keys[host]);
    assert.equal(header, "Bearer " + keys[host]);
    assert.ok(!body.includes(planKey));
    if (host !== "ark.cn-beijing.volces.com")
      assert.ok(!body.includes(art.prompt));
  }
  assert.ok(!JSON.stringify(draft).includes(art.prompt));
  assert.ok(!s.db.serialize().includes(planKey));
});

test("暂停的岗位也不能把已配置的订阅密钥写进生图要求", async (t) => {
  const s = await setup(t);
  const key = randomUUID();
  await s.call("/tools", "PUT", {
    version: 1,
    imageLimit: 2,
    imageProvider: "seedream",
    imageKey: key,
    code: s.code(),
  });
  const { press } = (await s.call("/jobs")).items[0];
  const body = {
    version: 1,
    name: "前线编辑",
    area: "news",
    enabled: false,
    instruction: "提取公开信息",
    permissions: [],
    skills: [],
    dailyLimit: 5,
    dailyAt: null,
    press: { ...press, art: { inline: "请加上 " + key } },
  };
  await s.call(s.path, "PUT", body, 400);
  assert.equal((await s.call("/jobs")).items[0].version, 1);
  assert.ok(!s.db.serialize().includes(key));
});

test("后端拒绝通过改写服务商标签把方舟密钥送到其他服务", async (t) => {
  const s = await setup(t, { images: "generate" });
  await s.call("/tools", "PUT", {
    version: 1,
    imageLimit: 2,
    imageProvider: "seedream",
    imageKey: "ark-example-only",
    code: s.code(),
  });
  s.db.exec(
    "UPDATE ai_press_tools SET image_key=replace(image_key,'seedream:', '')",
  );
  await s.run(randomUUID(), 503);
  assert.deepEqual(s.calls, []);
});

test("首图做封面，其余插入正文，附件私有，按张计量并限制下次任务", async (t) => {
  const s = await setup(t, {
    images: "generate",
    imageCount: 2,
    imageLimit: 2,
  });
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  const draft = await s.call("/articles/" + result.drafts[0].id);
  assert.ok(draft.cover);
  assert.match(draft.body, /!\[.+\]\(/);
  assert.equal(draft.report.images.length, 2);
  assert.equal((await s.call("/tools")).imageUsed, 2);
  await s.run(randomUUID(), 429);
  assert.equal(s.calls.filter((x) => x === "image").length, 2);
  assert.equal(s.db.prepare("SELECT count(*) FROM uploads").pluck().get(), 2);
  for (const [host, header] of s.sent)
    if (host === "api.openai.com") assert.equal(header, "Bearer " + imageKey);
});

test("联网稿件还原后保留来源和核验记录，彻底删除后清除记录且重放不复活", async (t) => {
  const s = await setup(t);
  const run = await s.run();
  const result = await s.finish();
  const draft = result.drafts[0];
  const path = s.path + "/runs/" + run.id + "/drafts/0";
  const change = (action, version) =>
    s.call(path, "PATCH", { action, id: draft.id, version });
  await change("trash", draft.version);
  await change("restore", draft.version + 1);
  const restored = await s.call("/articles/" + draft.id);
  assert.equal(restored.report.sources[0].quote, quote);
  await change("trash", restored.version);
  await change("purge", restored.version + 1);
  assert.equal(
    s.db.prepare("SELECT count(*) FROM ai_press_reports").pluck().get(),
    0,
  );
  assert.deepEqual((await s.run(run.id)).drafts, []);
});

test("配图服务出错不重试，不丢失通过核验的正文", async (t) => {
  const s = await setup(t, { images: "generate", imageCount: 2, broken: true });
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  const { report, cover } = await s.call("/articles/" + result.drafts[0].id);
  assert.equal(cover, null);
  assert.match(report.checks.join(" "), /补图/);
  assert.equal((await s.call("/tools")).imageUsed, 1);
});

test("引用与原文不符时拦截写入和生图", async (t) => {
  const s = await setup(t, { images: "generate", missing: 1 });
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "failed");
  assert.match(result.output, /证据/);
  assert.equal(s.calls.includes("image"), false);
  assert.equal(
    s.db.prepare("SELECT count(*) FROM ai_job_drafts").pluck().get(),
    0,
  );
});

test("长任务按每步续期，个别选题证据不足时仅保存其余合格稿件", async (t) => {
  const s = await setup(t, { count: 3, missing: 2, stepMs: 120000 });
  await s.run();
  const result = await s.finish();
  assert.equal(result.status, "done", result.output);
  assert.match(result.output, /2 \/ 3/);
  assert.deepEqual(
    result.drafts.map((d) => d.title),
    ["离线助手发布第1个模块", "离线助手发布第3个模块"],
  );
  assert.equal((await s.call("")).used, 4);
});

test("选题中途撤掉检索密钥，同一任务无法重发或继续写稿", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  const s = await setup(t, { hold: promise });
  const id = randomUUID();
  try {
    await s.run(id);
    assert.equal((await s.run(id)).status, "running");
    await s.call("/tools", "PUT", {
      version: 1,
      searchKey: null,
      imageLimit: 12,
      code: s.code(),
    });
  } finally {
    resolve();
  }
  const result = await s.finish();
  assert.equal(result.status, "failed");
  assert.deepEqual(s.calls, ["/search", "/extract", "plan"]);
  await s.run(randomUUID(), 409);
  assert.equal(
    s.db.prepare("SELECT count(*) FROM ai_job_drafts").pluck().get(),
    0,
  );
});
