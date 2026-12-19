import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { register } from "tsx/esm/api";

const ops = register({ namespace: "ai-center" });
const { modelProviders, providerOptions, modelDiscovery } = await ops.import(
  "@aidapass/shared/modelProviders",
  import.meta.url,
);
const load = (file) =>
  ops.import("../src/pages/operations/" + file, import.meta.url);
const { DeskContext } = await load("desk.tsx");
const { Access } = await load("ai/AiCenter.tsx");
const { Jobs, JobTask } = await load("ai/Jobs.tsx");
const { RunBriefDialog } = await load("ai/RunBriefDialog.tsx");
const { JobForm } = await load("ai/JobForm.tsx");
const { PressFields } = await load("ai/PressSettings.tsx");
const { PressTools } = await load("ai/PressTools.tsx");
const { PressReport } = await load("ai/PressReport.tsx");
const {
  saveJob,
  pauseJob,
  runJob,
  storeTopics,
  jobDraftsPath,
  changeJobDraft,
  savePrivateDraft,
} = await load("../../shared/api/aiJobs.ts");
const { JobDraftRows } = await load("ai/JobDrafts.tsx");
const { DraftList, DraftFilters } = await load("ai/Drafts.tsx");
const { ModelConnection } = await load("ai/ModelConnection.tsx");
const { ModelResults } = await load("ai/ModelIds.tsx");
const { History, DraftActions } = await load("ai/Workbench.tsx");
const { Composer, SkillPicker, parseSources } = await load("ai/Composer.tsx");
const { readMarkdown, Editor } = await load("ai/Skills.tsx");
const {
  updateModel,
  updateTools,
  getModelIds,
  grantWriter,
  executeTask,
  saveDraft,
  uploadDraftImage,
  saveSkill,
  switchSkill,
} = await load("../../shared/api/ai.ts");
function render(page, props) {
  return renderToStaticMarkup(
    createElement(
      DeskContext.Provider,
      { value: { userId: "ops A", operator: { role: "admin" } } },
      createElement(page, props),
    ),
  );
}

function operator(t) {
  const demo = {
    session: () => ({ user: { id: "ops A" } }),
    headers: () => ({}),
  };
  globalThis.window = Object.assign(new EventTarget(), {
    __AIDAPASS_DEMO__: demo,
  });
  t.after(() => delete globalThis.window);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.headers["X-AidaPass-Account"], "ops%20A");
    if (url.includes("/ai/model") || url.includes("/ai/tools"))
      assert.equal(options.redirect, "error");
    calls.push([url, options.method, JSON.parse(options.body)]);
    return Response.json({ error: "冲突" }, { status: 409 });
  });
  return calls;
}

const model = {
  source: "none",
  version: 4,
  provider: null,
  name: null,
  dailyLimit: 20,
  providers: [
    {
      id: "test",
      label: "样例",
      url: "https://example.test/v1/chat/completions",
      suggestedModel: "demo.model-1",
    },
  ],
};

const modelCatalog = { ...model, providers: providerOptions };

function modelPattern(html) {
  return new RegExp(
    "^" +
      html.match(/<input(?=[^>]*name="model")[^>]*pattern="([^"]+)"/)[1] +
      "$",
    "v",
  );
}

test("隔离演示由服务端提供演示模型，密钥输入始终禁用", (t) => {
  operator(t);
  const demo = render(ModelConnection, {
    config: {
      ...model,
      source: "demo",
      provider: "mock",
      providers: [
        { id: "mock", label: "本机模拟", url: "", suggestedModel: "mock" },
        ...providerOptions,
      ],
    },
  });
  assert.match(demo, /本机模拟.*value="opencode-go">OpenCode Go/);
  assert.match(demo, /type="password"[^>]*disabled/);
  assert.match(demo, /查看演示模型.*不访问服务商/);
  assert.doesNotMatch(demo, /href="https:/);
});

test("模拟演示不接收真实密钥，主站只在安全上下文显示一次性输入", (t) => {
  const calls = operator(t);
  for (const config of [model, { ...model, source: "demo" }]) {
    const html = render(ModelConnection, { config });
    assert.match(html, /type="password"[^>]*disabled/);
    assert.match(html, /模拟接入/);
    assert.doesNotMatch(html, /测试并保存|管理员动态码/);
    assert.throws(() => updateModel("ops A", config, "123456", null));
    delete window.__AIDAPASS_DEMO__;
  }
  window.isSecureContext = false;
  assert.doesNotMatch(render(ModelConnection, { config: model }), /<input/);
  assert.throws(() => updateModel("ops A", model, "123456", null));
  assert.equal(calls.length, 0);
  window.isSecureContext = true;
  const html = render(ModelConnection, { config: model });
  assert.match(
    html,
    /接入模型 API Key.*模型服务商.*API Key.*type="password".*模型 ID.*name="model"[^>]*value="".*管理员动态码.*测试并保存/,
  );
  assert.doesNotMatch(
    html,
    /type="password"[^>]*value=|demo\.model-1|模拟|示例|演示/,
  );
  const [key, name] = Array.from(
    html.matchAll(/pattern="([^"]+)"/g),
    (m) => new RegExp("^" + m[1] + "$", "v"),
  );
  assert.ok(name.test("org/model-3.2:v1") && !name.test("../model"));
  assert.equal(name.test("sk-not-a-model"), false);
  assert.ok(name.test("opencode-go/kimi-k3"));
  assert.equal(name.test("oc_sk_test-only"), false);
  assert.equal(name.test("opencode-go/OC_SK_test-only"), false);
  assert.ok(key.test("a_valid-key") && !key.test("invalid key"));
});

const jobStatus = {
  model: "shared-model",
  dailyLimit: 20,
  used: 3,
  writer: null,
};
const job = {
  name: "基地日报",
  area: "community",
  instruction: "整理话题",
  skills: ["editor"],
  permissions: ["metrics"],
  dailyAt: "09:08",
  dailyLimit: 2,
  enabled: true,
  id: "job-a",
  version: 4,
  used: 1,
};

const press = {
  query: "开源智能体",
  days: 3,
  sites: ["github.com"],
  count: 5,
  length: "standard",
  images: "auto",
  imageCount: 2,
};
const tools = {
  version: 8,
  search: true,
  images: true,
  imageProvider: "openai",
  imageModel: "test-image",
  imageLimit: 12,
  imageUsed: 2,
};
const newsroom = { ...job, area: "news", name: "前线编辑", skills: [], press };
const authorized = { ...jobStatus, writer: { active: true } };

test("开始生成前可填本次要求，单篇、常规岗位和工作台不展示逐篇输入", (t) => {
  operator(t);
  delete window.__AIDAPASS_DEMO__;
  const single = render(RunBriefDialog, {
    status: authorized,
    tools,
    job: { ...newsroom, press: { ...press, count: 1, images: "commons" } },
  });
  assert.match(single, /本次写稿要求.*开源智能体.*补充要求.*取消.*生成草稿/);
  assert.equal(single.match(/<textarea/g).length, 1);
  assert.doesNotMatch(single, /逐篇补充|生图提示词/);
  assert.match(single, /搜索关键词.*开源智能体.*配图方式.*每篇图片数/);
  const task = render(RunBriefDialog, { job });
  assert.match(task, /本次任务要求.*开始运行/);
  assert.doesNotMatch(
    task,
    /逐篇补充|生成草稿|搜索关键词|每次篇数|文章篇幅|配图方式/,
  );
  const desk = render(Composer, {
    status: authorized,
    active: [],
    busy: false,
  });
  assert.match(desk, /aria-haspopup="dialog">创建草稿/);
  const long = render(RunBriefDialog, {
    previous: { prompt: "较长的要求" },
    limit: 1,
  });
  assert.match(long, /超过 6000 字.*disabled="">生成草稿/);
  assert.doesNotMatch(long, /搜索关键词|每次篇数|文章篇幅|配图方式/);
});

test("一次多篇可回填通用要求和逐篇要求，提交时保留中间的空篇号", async (t) => {
  const calls = operator(t);
  const articlePrompts = ["硬件成本", "", "读者<入门>", "", ""];
  const previous = { prompt: "少用术语", articlePrompts };
  delete window.__AIDAPASS_DEMO__;
  const page = render(RunBriefDialog, {
    job: newsroom,
    previous,
    tools,
    status: authorized,
  });
  assert.match(
    page,
    /全部稿件的共同要求.*少用术语.*<details open="".*逐篇补充要求/,
  );
  assert.match(page, /第 1 篇.*硬件成本.*第 3 篇.*读者&lt;入门&gt;/);
  assert.equal(page.match(/name="article"/g).length, 5);
  assert.equal(calls.length, 0);
  await assert.rejects(runJob("ops A", newsroom, previous, "run-1"), {
    status: 409,
  });
  assert.deepEqual(calls[0][2], {
    version: newsroom.version,
    requestId: "run-1",
    ...previous,
  });
});

test("本次检索和配图回填后仅随运行请求发送，根据实际生图需求控制提交", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const press = {
    query: "便携式工作站",
    images: "generate",
    imageCount: 2,
    art: {
      style: "sketch",
      prompt: "线稿",
      cover: "突出主机",
      inline: "展示接口",
    },
  };
  const show = (patch, config = tools) =>
    render(RunBriefDialog, {
      job: newsroom,
      previous: { prompt: "通俗易懂", press: { ...press, ...patch } },
      status: authorized,
      tools: config,
    });
  const html = show({});
  assert.match(
    html,
    /恢复岗位默认.*搜索关键词.*便携式工作站.*每次篇数.*文章篇幅.*通俗易懂.*配图方式/,
  );
  assert.match(
    html,
    /图片风格.*sketch" selected.*线稿.*突出主机.*展示接口.*最多生图 10 张/,
  );
  assert.doesNotMatch(html, /开源智能体|检索范围|disabled="">生成草稿/);
  assert.match(
    show({ query: "https://example.test" }),
    /公开搜索词.*disabled="">生成草稿/,
  );
  assert.match(show({ imageCount: 3 }), /生图额度不足.*disabled="">生成草稿/);
  assert.doesNotMatch(
    show({ imageCount: 1 }),
    /正文插图要求<textarea|展示接口/,
  );
  const noKey = { ...tools, images: false };
  assert.match(show({}, noKey), /配置生图服务.*disabled="">生成草稿/);
  assert.doesNotMatch(
    show({ images: "none" }, noKey),
    /每篇图片数|图片风格|生图提示词|disabled="">生成草稿/,
  );
  assert.equal(calls.length, 0);
  await assert.rejects(
    runJob("ops A", newsroom, { prompt: " 只谈硬件 ", press }, "run-2"),
    { status: 409 },
  );
  assert.deepEqual(calls[0], [
    "/api/operations/ai/jobs/job-a/runs",
    "POST",
    {
      version: newsroom.version,
      prompt: "只谈硬件",
      press,
      requestId: "run-2",
    },
  ]);
  assert.equal(newsroom.press.query, "开源智能体");
});

test("本次篇数和篇幅联动逐篇要求、文本与生图预算，仅提交手动运行", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const show = (previous) =>
    render(RunBriefDialog, {
      job: newsroom,
      tools,
      previous,
      status: { ...authorized, used: 16 },
    });
  const previous = {
    prompt: "少用术语",
    press: { count: 3, length: "brief" },
    articlePrompts: ["", "写给用户", ""],
  };
  assert.match(show(), /计划生成 5 篇.*文本模型额度不足.*disabled="">生成草稿/);
  const html = show(previous);
  assert.match(
    html,
    /每次篇数.*value="3" selected.*文章篇幅.*value="brief" selected.*400–600 字/,
  );
  assert.match(
    html,
    /逐篇补充要求（3 篇）.*写给用户.*最多调用 4 次.*最多生图 6 张/,
  );
  assert.equal(html.match(/name="article"/g).length, 3);
  assert.doesNotMatch(html, /disabled="">生成草稿/);
  const single = show({ prompt: "", press: { count: 1, length: "deep" } });
  assert.match(
    single,
    /计划生成 1 篇.*value="deep" selected.*1500–2200 字.*最多调用 2 次/,
  );
  assert.doesNotMatch(single, /逐篇补充要求/);
  await assert.rejects(runJob("ops A", newsroom, previous, "run-size"), {
    status: 409,
  });
  assert.deepEqual(calls[0][2], {
    ...previous,
    requestId: "run-size",
    version: newsroom.version,
  });
  assert.equal(newsroom.press.count, 5);
  assert.equal(newsroom.press.length, "standard");
});

test("采编工具仅限真实安全环境，更新密钥、留空保留和显式移除分开处理", async (t) => {
  const calls = operator(t);
  const page = () =>
    render(PressTools, {
      config: {
        ...tools,
        searchKey: "secret-never-shown",
        imageKey: "secret-never-shown",
      },
    });
  const save = (patch) =>
    updateTools("ops A", tools, { imageLimit: 10, ...patch }, "123456");
  for (const demo of [true, false]) {
    if (!demo) {
      delete window.__AIDAPASS_DEMO__;
      window.isSecureContext = false;
    }
    assert.doesNotMatch(page(), /<input|secret-never-shown/);
    assert.throws(
      () => save({ searchKey: "example-key" }),
      /不支持配置采编工具/,
    );
  }
  window.isSecureContext = true;
  const html = page();
  assert.match(
    html,
    /Tavily API Key.*移除 Tavily Key.*Wikimedia Commons.*OpenAI API Key.*每日生图上限.*管理员动态码.*保存采编工具/,
  );
  for (const tool of ["Tavily", "OpenAI"]) {
    assert.match(
      html,
      new RegExp('id="' + tool + '-secret"[^>]*type="password"'),
    );
  }
  assert.doesNotMatch(html, /secret-never-shown/);
  assert.match(html, /value="openai" selected=""[^>]*>OpenAI.*移除 OpenAI Key/);
  await assert.rejects(
    save({ searchKey: "tvly-test-local", unused: "secret-never-shown" }),
    { status: 409 },
  );
  await assert.rejects(save({ imageKey: null }), { status: 409 });
  assert.deepEqual(
    calls,
    [{ searchKey: "tvly-test-local" }, { imageKey: null }].map((change) => [
      "/api/operations/ai/tools",
      "PUT",
      { version: 8, imageLimit: 10, code: "123456", ...change },
    ]),
  );
});

test("未配置生图时首选 Seedream，切换服务商必须提供独立的新 Key", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const config = { ...tools, images: false, imageLimit: 0, imageUsed: 0 };
  const html = render(PressTools, { config });
  assert.match(
    html,
    /value="seedream" selected=""[^>]*>火山方舟 Agent Plan · Seedream 5.5/,
  );
  assert.match(
    html,
    /Agent Plan 专属 API Key.*id="Agent-Plan-专属-secret"[^>]*type="password"/,
  );
  assert.match(
    html,
    /ark\.volcengine\.com\/region:cn-beijing\/openManagement.*advancedActiveKey=agentPlan.*advancedActiveKey=agentEnterprise.*关闭「超额后付费」.*16:9 横图.*1–50 张可启用/,
  );
  assert.doesNotMatch(html, /移除 Agent Plan 专属 Key|OpenAI API Key|\/apikey/);
  const patch = { imageProvider: "seedream", imageLimit: 4 };
  const save = (imageKey) =>
    updateTools("ops A", tools, { ...patch, imageKey }, "123456");
  for (const value of [undefined, null, ""])
    assert.throws(() => save(value), /切换生图服务商/);
  for (const value of ["tvly-example", "sk-proj-other-platform"])
    assert.throws(() => save(value), /火山方舟/);
  assert.equal(calls.length, 0);
  const imageKey = "ark-test-image-key";
  await assert.rejects(save(imageKey), { status: 409 });
  assert.deepEqual(calls[0][2], {
    version: 8,
    ...patch,
    imageKey,
    code: "123456",
  });
  const saved = { ...tools, ...patch };
  assert.match(
    render(PressTools, { config: saved }),
    /移除 Agent Plan 专属 Key/,
  );
  assert.throws(
    () =>
      updateTools(
        "ops A",
        saved,
        { imageProvider: "openai", imageLimit: 4 },
        "123456",
      ),
    /切换生图服务商/,
  );
});

test("仅前线岗位可选联网成稿，未授权时可保存暂停，改回站内选题会显式清空配置", async (t) => {
  const calls = operator(t);
  const form = (item, status = authorized) =>
    render(JobForm, {
      edit: { area: item.area, job: item },
      items: [item],
      shown: true,
      status,
      tools,
      active: [],
    });
  assert.match(
    form(newsroom),
    /value="press" disabled|disabled="" value="press"/,
  );
  delete window.__AIDAPASS_DEMO__;
  assert.doesNotMatch(form(job), /生产方式|搜索关键词/);
  assert.match(form({ ...newsroom, press: undefined }), /站内选题.*联网成稿/);
  assert.doesNotMatch(form({ ...newsroom, press: undefined }), /搜索关键词/);
  assert.match(
    form(newsroom),
    /搜索关键词.*开源智能体.*检索范围.*每次篇数.*GitHub.*文章篇幅.*配图方式.*每篇图片数.*保存并启用/,
  );
  assert.match(form(newsroom, jobStatus), /开通采编授权.*保存为暂停/);
  for (const [item, value] of [
    [newsroom, press],
    [{ ...newsroom, press: null }, null],
    [{ ...job, press }, undefined],
  ]) {
    await assert.rejects(saveJob("ops A", item, item, "123456"), {
      status: 409,
    });
    assert.deepEqual(calls.at(-1)[2].press, value);
  }
});

test("前线生图要求随岗位保存，仅在 AI 生图或补图时显示，单张只配置封面", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const art = {
    style: "sketch",
    prompt: "黑白速写",
    negative: "不画机器人",
    cover: "突出芯片",
    inline: "绘制使用场景",
  };
  const fields = (patch) =>
    render(PressFields, { options: { ...press, ...patch } });
  assert.match(
    fields(),
    /图片风格.*value="flat" selected=""[^>]*>扁平概念插画/,
  );
  const html = fields({ art, images: "generate" });
  assert.match(html, /value="sketch" selected=""[^>]*>手绘线稿/);
  assert.match(html, /生图提示词.*黑白速写.*反向提示词.*不画机器人/);
  assert.match(html, /封面图要求.*突出芯片.*正文插图要求.*绘制使用场景/);
  assert.equal(html.match(/<textarea[^>]*maxLength="400"/gi)?.length, 4);
  const single = fields({ art, imageCount: 1 });
  assert.match(single, /封面图要求.*突出芯片.*每篇选 2 或 3 张/);
  assert.doesNotMatch(single, /绘制使用场景/);
  for (const images of ["none", "commons"])
    assert.doesNotMatch(
      fields({ art, images }),
      /图片风格|生图提示词|突出芯片/,
    );
  const item = { ...newsroom, press: { ...press, art } };
  await assert.rejects(saveJob("ops A", item, item, "123456"), { status: 409 });
  assert.deepEqual(calls[0][2].press, item.press);
});

test("联网运行按篇数和最多生图数校验，刷新后展示执行阶段，结束后可重新发起", (t) => {
  operator(t);
  const view = (change = {}) =>
    render(JobTask, {
      job: newsroom,
      status: authorized,
      tools,
      active: [],
      runs: [],
      ...change,
    });
  assert.doesNotMatch(view(), /运行一次/);
  delete window.__AIDAPASS_DEMO__;
  assert.match(view(), /aria-haspopup="dialog".*运行一次/);
  assert.match(
    view(),
    /联网成稿.*github.com.*800–1200 字.*调用文本模型 6 次.*AI 生图 10 张.*运行一次/,
  );
  for (const [change, message] of [
    [{ status: jobStatus }, /开通采编授权/],
    [{ tools: undefined }, /Tavily 检索密钥.*生图服务商密钥.*配置采编工具/],
    [{ status: { ...authorized, used: 19 } }, /调用不足 6 次/],
  ]) {
    assert.match(view(change), message);
    assert.doesNotMatch(view(change), /运行一次/);
  }
  assert.match(
    view({ tools: { ...tools, imageUsed: 3 } }),
    /生图额度不足 10 张.*运行一次/,
  );
  assert.match(
    view({ tools: { ...tools, images: false } }),
    /生图服务商密钥.*运行一次/,
  );
  assert.match(
    view({ status: { ...authorized, used: 18 } }),
    /调用不足 6 次.*运行一次/,
  );
  const seedream = { ...tools, imageProvider: "seedream" };
  assert.match(
    view({ tools: seedream }),
    /AI 生图 10 张.*Seedream 5.5.*图库故障时保留正文/,
  );
  const direct = view({
    job: {
      ...newsroom,
      press: { ...press, images: "generate", art: { style: "pixel" } },
    },
    tools: seedream,
  });
  assert.match(direct, /像素艺术.*AI 生图 10 张.*Seedream 5.5.*运行一次/);
  assert.doesNotMatch(direct, /图库故障/);
  const commons = view({
    job: { ...newsroom, press: { ...press, images: "commons" } },
    tools: { ...tools, images: false, imageLimit: 0 },
  });
  assert.match(commons, /Wikimedia Commons.*运行一次/);
  assert.doesNotMatch(commons, /AI 生图|生图服务商密钥|Seedream/);
  const run = {
    id: "run-a",
    jobId: newsroom.id,
    version: 4,
    trigger: "manual",
    createdAt: new Date().toISOString(),
    skills: [],
  };
  const running = view({
    runs: [{ ...run, status: "running", output: "正在检索公开来源" }],
  });
  assert.match(running, /role="status">正在检索公开来源/);
  assert.doesNotMatch(running, /运行一次/);
  assert.match(
    view({ runs: [{ ...run, status: "failed", output: "任务已中止" }] }),
    /运行一次.*上次运行失败.*任务已中止/,
  );
});

test("采编核验记录展示原始来源和署名，拒绝不安全链接，保存时只提交稿件字段", async (t) => {
  const calls = operator(t);
  const report = {
    checks: ["请补充配图 <img>"],
    sources: [
      {
        title: "公告",
        url: "https://example.org/news",
        publishedAt: "2026-12-18",
        quote: "本地处理 <script> 仅作为文本",
      },
      { title: "不安全", url: "javascript:alert(1)" },
    ],
    images: [
      {
        credit: "实物图",
        source: "https://example.org/photo",
        creator: "原作者",
        license: "CC BY 4.0",
      },
    ],
  };
  const page = render(PressReport, { report });
  assert.match(
    page,
    /生成时的记录.*质检提醒.*&lt;img&gt;.*example.org\/news.*公告.*2026-12-18.*配图与署名.*example.org\/photo.*原作者.*CC BY 4.0/,
  );
  assert.doesNotMatch(page, /javascript:|<img>/);
  assert.match(page, /本地处理 &lt;script&gt; 仅作为文本/);
  assert.equal(render(PressReport, {}), "");
  await assert.rejects(
    saveDraft(
      "ops A",
      { id: "one", version: 1, report, sources: ["https://example.org/news"] },
      "id",
    ),
    { status: 409 },
  );
  assert.deepEqual(calls[0][2], {
    version: 1,
    requestId: "id",
    sources: ["https://example.org/news"],
  });
});

test("岗位复用全站模型，无需先授权前线采编", (t) => {
  operator(t);
  const page = render(Jobs, { items: [], status: jobStatus, active: [] });
  assert.match(page, /前线选题.*社区运营.*装备导购.*套餐说明/);
  assert.doesNotMatch(page, /API Key|服务商|授权内置采编/);
  const props = {
    edit: { area: "energy" },
    shown: true,
    items: [job],
    status: jobStatus,
    active: [],
  };
  const demo = render(JobForm, props);
  assert.match(demo, /公开演示档位.*仅手动.*每天定时.*shared-model/);
  assert.doesNotMatch(demo, /管理员动态码|type="time"|API Key/);
  delete window.__AIDAPASS_DEMO__;
  assert.match(
    render(JobForm, { ...props, items: [{ ...job, name: "套餐说明" }] }),
    /已有同名岗位/,
  );
  const real = render(JobForm, {
    ...props,
    edit: { area: job.area, job },
    active: [{ name: "editor", version: 3 }],
  });
  assert.match(
    real,
    /所属栏目<select>.*基地日报.*editor v3.*type="time".*09:08.*管理员动态码.*保存并启用/,
  );
  assert.doesNotMatch(real, /API Key|授权原因/);
  const offline = render(JobForm, {
    ...props,
    status: { ...jobStatus, model: null },
  });
  assert.match(offline, /保存为暂停/);
  assert.doesNotMatch(offline, /动态码/);
});

test("岗位的版本、权限和调用请求独立发送，暂停和模拟环境均不传动态码", async (t) => {
  const calls = operator(t);
  const { id, version, used, ...input } = job;
  await assert.rejects(
    saveJob(
      "ops A",
      { ...job, key: "ignore", name: " 基地日报 " },
      undefined,
      "123456",
    ),
    { status: 409 },
  );
  delete window.__AIDAPASS_DEMO__;
  await assert.rejects(saveJob("ops A", job, job, "123456"), { status: 409 });
  await assert.rejects(pauseJob("ops A", job), { status: 409 });
  await assert.rejects(
    runJob("ops A", job, { prompt: " 生成周报 " }, "request-id"),
    {
      status: 409,
    },
  );
  const jobs = "/api/operations/ai/jobs";
  const path = jobs + "/" + id;
  assert.deepEqual(calls, [
    [jobs, "POST", input],
    [path, "PUT", { ...input, version, code: "123456" }],
    [path, "PATCH", { version, enabled: false }],
    [
      path + "/runs",
      "POST",
      { version, prompt: "生成周报", requestId: "request-id" },
    ],
  ]);
});

test("前端为岗位和采编生成预留响应时间，送审仍使用原有时限", async (t) => {
  operator(t);
  const deadlines = [];
  const timer = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) => {
    if (ms >= 15000) deadlines.push(ms);
    return timer(fn, ms, ...args);
  });
  await assert.rejects(runJob("ops A", job, { prompt: "五个选题" }, "a"), {
    status: 409,
  });
  await assert.rejects(
    executeTask("ops A", { action: "ask", prompt: "选题建议" }, "b"),
    { status: 409 },
  );
  await assert.rejects(
    executeTask(
      "ops A",
      { action: "submit", articleId: "article", version: 1 },
      "c",
    ),
    { status: 409 },
  );
  assert.deepEqual(deadlines, [200_000, 200_000, 40_000]);
});

test("暂停、技能失效和额度用尽禁止运行，保留手动及定时记录，返回内容以纯文本显示", (t) => {
  operator(t);
  const props = {
    job,
    status: jobStatus,
    active: [{ name: "editor" }],
    runs: [
      {
        id: "run-a",
        jobId: job.id,
        version: 3,
        trigger: "daily",
        createdAt: new Date().toISOString(),
        status: "failed",
        skills: [],
        output: "<img src=x>",
      },
    ],
  };
  const task = (changes = {}) => render(JobTask, { ...props, ...changes });
  assert.match(task(), /运行一次.*定时运行.*失败.*岗位 v3.*&lt;img/);
  for (const change of [
    { job: { ...job, enabled: false } },
    { active: [] },
    { job: { ...job, used: job.dailyLimit } },
    { status: { ...jobStatus, used: jobStatus.dailyLimit } },
    { status: { ...jobStatus, model: null } },
  ]) {
    const html = task(change);
    assert.doesNotMatch(html, /运行一次|<img/);
    assert.match(html, /定时运行/);
  }
});

test("演示无真实密钥跳转，主站只链接到对应服务商的密钥管理页", (t) => {
  operator(t);
  window.location = { origin: "http://127.0.0.1:3147" };
  const links = {
    deepseek: "https://platform.deepseek.com/api_keys",
    openai: "https://platform.openai.com/api-keys",
    "opencode-go": "https://opencode.ai/console",
  };
  const providers = Object.keys(links).map((id) => ({
    ...model.providers[0],
    id,
  }));
  const html = (provider) =>
    render(ModelConnection, { config: { ...model, provider, providers } });
  assert.doesNotMatch(html("deepseek"), /platform\.deepseek|3167|href=/);
  delete window.__AIDAPASS_DEMO__;
  for (const [provider, url] of Object.entries(links)) {
    const page = html(provider);
    assert.ok(
      page.includes(
        'href="' + url + '" target="_blank" rel="noopener noreferrer"',
      ),
    );
    assert.doesNotMatch(page, /3167|href="https:\/\/example\.test/);
  }
});

test("主站按地区和聚合服务分组，切换服务商同步模型、密钥入口和指引", (t) => {
  operator(t);
  delete window.__AIDAPASS_DEMO__;
  const providers = [
    { id: "mock", label: "本机模拟" },
    ...providerOptions.map((p) => ({
      ...p,
      keyPage: "https://example.test/forged",
      hint: "未验证的指引",
      group: "未验证的分组",
    })),
  ];
  const page = (provider) =>
    render(ModelConnection, { config: { ...model, provider, providers } });
  const html = page(null);
  assert.doesNotMatch(html, /本机模拟|未验证的|example\.test\/forged/);
  const groups = [
    ...html.matchAll(/<optgroup label="([^"]+)">(.*?)<\/optgroup>/g),
  ];
  assert.deepEqual(
    groups.map((m) => m[1]),
    ["国内服务商", "海外服务商", "聚合服务"],
  );
  for (const [, group, options] of groups) {
    assert.deepEqual(
      [...options.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]),
      modelProviders.filter((p) => p.group === group).map((p) => p.id),
    );
  }
  const pattern = modelPattern(html);
  for (const p of modelProviders) {
    const selected = page(p.id);
    const mode = modelDiscovery[p.id];
    if (mode) {
      assert.match(
        selected,
        /模型服务商.*type="password".*获取模型列表.*name="model"/,
      );
      assert.equal(
        selected.includes("公开目录，不发送 API Key"),
        mode === "public",
      );
    } else {
      assert.doesNotMatch(selected, /获取模型列表/);
      assert.match(selected, /手动填写模型 ID/);
    }
    assert.ok(selected.includes('value="' + p.id + '" selected=""'), p.id);
    assert.match(selected, /name="model"[^>]*value=""/, p.id);
    assert.doesNotMatch(selected, /推荐模型 ID|示例|模拟/);
    assert.ok(pattern.test(p.suggestedModel), p.id);
    assert.ok(selected.includes('href="' + p.keyPage + '"'), p.id);
    assert.ok(selected.includes(p.url), p.id);
    if (p.hint)
      assert.ok(
        selected.includes(
          renderToStaticMarkup(createElement("p", null, p.hint)),
        ),
        p.id,
      );
  }
});

test("主站只显示服务器启用的选项，未收录的服务商不展示外部链接", (t) => {
  operator(t);
  delete window.__AIDAPASS_DEMO__;
  const config = {
    ...model,
    providers: [
      { ...model.providers[0], keyPage: "https://example.test/forged" },
    ],
  };
  const html = render(ModelConnection, { config });
  assert.match(html, /其他服务商.*样例/);
  assert.doesNotMatch(html, /href=|OpenCode Go|国内服务商/);
  assert.match(
    render(ModelConnection, {
      config: { ...model, providers: [{ id: "mock" }] },
    }),
    /暂无可用服务商/,
  );
});

test("可识别的密钥贴进模型 ID 或其他服务商时，就地拦截且不回显", (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const config = { ...model, providers: providerOptions };
  const html = render(ModelConnection, { config });
  const pattern = modelPattern(html);
  for (const [prefix, id] of [
    ["sk-ant-", "anthropic"],
    ["sk-proj-", "openai"],
    ["sk-svcacct-", "openai"],
    ["sk-or-v1-", "openrouter"],
    ["gsk_", "groq"],
    ["xai-", "xai"],
    ["nvapi-", "nvidia"],
    ["AIza", "gemini"],
  ]) {
    const key = prefix + "test-only";
    const target = providerOptions.find((p) => p.id === id);
    const input = { provider: "deepseek", name: "test", key };
    assert.equal(pattern.test(key), false, id);
    assert.equal(pattern.test("org/" + key), false, id);
    assert.throws(
      () => updateModel("ops A", config, "123456", input),
      (error) =>
        error.message.includes(target.label) && !error.message.includes(key),
    );
  }
  assert.equal(calls.length, 0);
});

test("按需检索只发送必需字段，公开目录省略密钥，同服务商可复用已保存的密钥", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const saved = { ...modelCatalog, source: "saved", provider: "deepseek" };
  const key = "example-key";
  const path = "/api/operations/ai/model/ids";
  for (const [config, provider, value] of [
    [modelCatalog, "openrouter", key],
    [modelCatalog, "opencode-go", "sk-proj-not-shared"],
    [modelCatalog, "openai", key],
    [saved, "deepseek", ""],
    [saved, "deepseek", key],
  ]) {
    await assert.rejects(getModelIds("ops A", config, provider, value), {
      status: 409,
    });
  }
  await assert.rejects(
    updateModel("ops A", saved, "123456", {
      provider: "deepseek",
      name: "another-model",
      key: "",
    }),
    { status: 409 },
  );
  assert.deepEqual(calls, [
    [path, "POST", { version: 4, provider: "openrouter" }],
    [path, "POST", { version: 4, provider: "opencode-go" }],
    [path, "POST", { version: 4, provider: "openai", key }],
    [path, "POST", { version: 4, provider: "deepseek" }],
    [path, "POST", { version: 4, provider: "deepseek", key }],
    [
      "/api/operations/ai/model",
      "PUT",
      {
        version: 4,
        code: "123456",
        provider: "deepseek",
        name: "another-model",
      },
    ],
  ]);
});

test("演示、不安全上下文、未启用或不匹配的服务商均不发起检索", async (t) => {
  const calls = operator(t);
  const lookup = (provider, key, config = modelCatalog) =>
    getModelIds("ops A", config, provider, key);
  await assert.rejects(lookup("openrouter"));
  delete window.__AIDAPASS_DEMO__;
  window.isSecureContext = false;
  await assert.rejects(lookup("openrouter"));
  window.isSecureContext = true;
  for (const source of ["demo", "environment"])
    await assert.rejects(
      lookup("openrouter", undefined, { ...modelCatalog, source }),
    );
  const saved = { ...modelCatalog, source: "saved", provider: "deepseek" };
  await assert.rejects(lookup("spark", "example-key"));
  await assert.rejects(lookup("openai", "example-key", model));
  await assert.rejects(lookup("openai", "oc_sk_example"), /OpenCode Go/);
  await assert.rejects(lookup("openai", "too short"));
  await assert.rejects(lookup("openai", "", saved));
  assert.throws(() =>
    updateModel("ops A", saved, "123456", { provider: "openai", name: "test" }),
  );
  assert.equal(calls.length, 0);
});

test("检索区呈现截断和空结果，过滤不合规 ID，已取消的响应不影响新会话", async (t) => {
  operator(t);
  delete window.__AIDAPASS_DEMO__;
  const lookup = (signal) =>
    getModelIds("ops A", modelCatalog, "openai", "example-key", signal);
  const reply = (ids) =>
    fetch.mock.mockImplementationOnce(async () =>
      Response.json({ ids, truncated: !!ids?.length }),
    );
  reply(["model-a", "model-b"]);
  const result = await lookup();
  assert.deepEqual(result, { ids: ["model-a", "model-b"], truncated: true });
  assert.match(
    render(ModelResults, { result }),
    /仅显示前 2 个模型.*搜索模型 ID.*role="listbox".*model-a.*model-b/,
  );
  reply([]);
  assert.match(
    render(ModelResults, { result: await lookup() }),
    /没有查到模型/,
  );
  for (const ids of [
    null,
    ["<bad>"],
    ["example-key"],
    ["prefix/example-key"],
    ["sk-fake"],
  ]) {
    reply(ids);
    await assert.rejects(lookup(), /格式异常/);
  }
  const request = new AbortController();
  let revoked = false;
  window.addEventListener("aidapass:session-rejected", () => {
    revoked = true;
  });
  fetch.mock.mockImplementationOnce(async (_url, options) => {
    request.abort();
    assert.equal(options.signal.aborted, true);
    return Response.json({ error: "旧会话" }, { status: 401 });
  });
  await assert.rejects(lookup(request.signal), { name: "AbortError" });
  assert.equal(revoked, false);
});

test("OpenCode Go 展示控制台指引并拦截误发给其他服务商的密钥", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const provider = {
    id: "opencode-go",
    label: "OpenCode Go",
    url: "https://opencode.ai/inference/go/openai/v1/chat/completions",
    suggestedModel: "kimi-k3",
  };
  const config = { ...model, providers: [provider, ...model.providers] };
  const html = render(ModelConnection, { config });
  assert.match(
    html,
    /OpenCode Go.*name="model"[^>]*value="".*Account → Personal API keys.*已订阅 Go/,
  );
  assert.ok(html.includes(provider.url));
  assert.match(html, /采编请求可能受限/);
  const input = {
    provider: provider.id,
    name: "opencode-go/kimi-k3",
    key: "oc_sk_test-only",
  };
  assert.throws(
    () =>
      updateModel("ops A", config, "123456", { ...input, provider: "test" }),
    /切换为 OpenCode Go/,
  );
  assert.equal(calls.length, 0);
  await assert.rejects(updateModel("ops A", config, "123456", input), {
    status: 409,
  });
  assert.deepEqual(calls, [
    [
      "/api/operations/ai/model",
      "PUT",
      { version: 4, code: "123456", ...input },
    ],
  ]);
});

test("已保存的密钥不回显，环境配置只读，保存与断开仅发送必需字段", async (t) => {
  const calls = operator(t);
  delete window.__AIDAPASS_DEMO__;
  const saved = {
    ...model,
    source: "saved",
    provider: "test",
    name: "test-v2",
  };
  const managed = { ...saved, source: "environment" };
  const readOnly = render(ModelConnection, { config: managed });
  assert.match(readOnly, /由服务器管理/);
  assert.doesNotMatch(readOnly, /<input|断开连接|更换模型或 API Key/);
  assert.throws(() => updateModel("ops A", managed, "123456", null));
  const summary = render(ModelConnection, { config: saved });
  assert.match(
    summary,
    /更换模型或 API Key.*value="test" selected="".*type="password"[^>]*留空使用已保存的 API Key.*name="model"[^>]*value="test-v2".*管理员动态码.*测试并保存/,
  );
  assert.match(summary, /已加密保存.*无需重新填写密钥.*进入岗位管理.*断开连接/);
  assert.doesNotMatch(summary, /type="password"[^>]*value=|模拟|示例|演示/);
  assert.equal(calls.length, 0);
  const input = { provider: "test", name: "test-v2", key: "test-only-key" };
  await assert.rejects(
    updateModel("ops A", model, "123456", { ...input, url: "invalid" }),
    { status: 409 },
  );
  await assert.rejects(updateModel("ops A", saved, "789012", null), {
    status: 409,
  });
  globalThis.fetch.mock.mockImplementationOnce(async () => {
    throw new TypeError("temporary network error");
  });
  await assert.rejects(
    updateModel("ops A", saved, "654321", input),
    /请先刷新并核对模型接入状态/,
  );
  assert.deepEqual(calls, [
    [
      "/api/operations/ai/model",
      "PUT",
      { version: 4, code: "123456", ...input },
    ],
    ["/api/operations/ai/model", "DELETE", { version: 4, code: "789012" }],
  ]);
});

test("AI-1 · writer grants require one-time codes only on the main site", async (t) => {
  const calls = operator(t);
  const form = new FormData();
  form.set("days", "7");
  form.set("dailyLimit", "3");
  form.set("reason", " 测试 ");
  form.set("token", "ignored");
  assert.doesNotMatch(
    render(Access, { writer: null }),
    /管理员动态码|授权原因|textarea/,
  );
  await assert.rejects(grantWriter("ops A", form, "012345"), { status: 409 });
  delete window.__AIDAPASS_DEMO__;
  const access = render(Access, { writer: null });
  assert.match(access, /管理员动态码.*type="password"/);
  assert.doesNotMatch(access, /授权原因|textarea/);
  await assert.rejects(grantWriter("ops A", form, "123456"), { status: 409 });
  const body = { days: 7, dailyLimit: 3 };
  assert.deepEqual(calls, [
    ["/api/operations/ai/grant", "POST", body],
    ["/api/operations/ai/grant", "POST", { ...body, code: "123456" }],
  ]);
});

test("AI-1 · ask binds the current operator and request ID; untrusted output stays plain text", async (t) => {
  const calls = operator(t);
  const task = { action: "ask", prompt: "核实日期", skills: [] };
  await assert.rejects(executeTask("other", task, "invalid"), { status: 401 });
  await assert.rejects(executeTask("ops A", task, "same-id"), { status: 409 });
  assert.deepEqual(calls, [
    ["/api/operations/ai/runs", "POST", { ...task, requestId: "same-id" }],
  ]);
  const html = render(History, {
    runs: [
      {
        ...task,
        id: "a",
        createdAt: new Date().toISOString(),
        status: "done",
        output: "<script>alert()</script>",
      },
    ],
  });
  assert.match(html, /试写.*完成.*&lt;script&gt;/);
  assert.doesNotMatch(html, /<script/);
});

test("AI-2 · imports normalize line endings, enforce limits and render inert markdown", async () => {
  const markdown = "---\nname: check\ndescription: 审核\n---\n<img src=x>";
  assert.equal(
    await readMarkdown(
      new File(["\uFEFF" + markdown.replaceAll("\n", "\r\n")], "SKILL.md"),
    ),
    markdown,
  );
  for (const value of ["x".repeat(12001), "\0body"]) {
    await assert.rejects(
      readMarkdown(new File([value], "SKILL.md")),
      /Markdown/,
    );
  }
  const skill = {
    name: "check",
    version: 1,
    active: true,
    description: "<img src=x>",
    createdAt: new Date().toISOString(),
  };
  const html = render(Editor, { items: [skill] });
  assert.match(html, /<textarea[^>]*><\/textarea>/);
  assert.doesNotMatch(html, /crowdfunding-check/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img/);
  const selected = ["one", "two", "three"];
  const picker = render(SkillPicker, {
    items: [...selected, "four"].map((name) => ({ ...skill, name })),
    selected,
  });
  assert.equal(picker.match(/disabled/g)?.length, 1);
});

test("AI-3 · draft review controls bind the shown version and keep model output inert", async (t) => {
  const calls = operator(t);
  const target = { articleId: "draft-key", version: 3 };
  const draft = {
    id: target.articleId,
    version: target.version,
    title: "稿件",
    body: "<img src=x>",
    sources: ["https://example.org/"],
  };
  const controls = { status: { model: null }, active: [] };
  for (const status of ["draft", "rejected", "published", "pending"]) {
    const html = render(DraftActions, {
      draft: { ...draft, status },
      controls,
    });
    assert.equal(html.includes("提交审核"), status === "draft");
    assert.equal(html.includes("保存修订"), status !== "pending");
    assert.doesNotMatch(html, /确认送审|<img|<a /);
  }
  const submit = { action: "submit", ...target };
  await assert.rejects(executeTask("ops A", submit, "one"), { status: 409 });
  assert.deepEqual(calls, [
    ["/api/operations/ai/runs", "POST", { ...submit, requestId: "one" }],
  ]);
});

test("每个岗位默认显示稿件预览，前线可按运行记录整批转为采编草稿且不重复列稿", (t) => {
  operator(t);
  const run = {
    id: "run",
    area: "news",
    jobId: job.id,
    trigger: "daily",
    version: job.version,
    createdAt: new Date().toISOString(),
    skills: [],
    status: "done",
    output: "<script>选题</script>",
  };
  const article = {
    id: "draft",
    version: 3,
    status: "draft",
    title: "<img> 显示器评测",
  };
  const props = {
    job: { ...job, area: "news" },
    status: { ...jobStatus, writer: { active: true } },
    active: [],
    runs: [run],
  };
  const show = (changes = {}) => render(JobTask, { ...props, ...changes });
  assert.match(
    show(),
    /aria-pressed="true">稿件预览.*运行记录.*回收站.*搜索稿件标题.*文字草稿.*本次全部转为采编草稿.*查看本次稿件/,
  );
  assert.match(show({ status: jobStatus }), /去采编授权/);
  const earlier = show({ runs: [{ ...run, area: "gear" }] });
  assert.match(earlier, /装备 岗位.*查看本次稿件/);
  assert.doesNotMatch(earlier, /转为采编草稿/);
  for (const area of ["community", "gear", "energy"]) {
    const page = show({ job: { ...job, area } });
    assert.match(page, /稿件预览.*运行记录.*查看本次稿件/);
    assert.doesNotMatch(page, /转为采编草稿|去采编授权|稿件状态/);
  }
  assert.doesNotMatch(
    show({ runs: [{ ...run, status: "failed" }] }),
    /转为采编草稿|查看本次稿件/,
  );
  const stored = show({
    runs: [{ ...run, drafts: [article], draftMessage: "已保存" }],
  });
  assert.match(stored, /已保存.*查看本次稿件.*查看选题原文/);
  assert.doesNotMatch(stored, /<img|<script|转为采编草稿|显示器评测/);
  const inaccessible = show({
    runs: [{ ...run, drafts: [], draftMessage: "原稿件已不可访问。" }],
  });
  assert.match(inaccessible, /原稿件已不可访问/);
  assert.doesNotMatch(inaccessible, /转为采编草稿|查看本次稿件/);
  const empty = show({ runs: [{ ...run, drafts: [] }], status: jobStatus });
  assert.match(empty, /本次运行已无可用稿件.*&lt;script&gt;选题/);
  assert.doesNotMatch(
    empty,
    /转为采编草稿|查看本次稿件|去采编授权|恢复采编授权/,
  );
  const list = render(DraftList, {
    items: [article, { ...article, id: "two", status: "pending" }],
  });
  assert.match(
    list,
    /搜索稿件标题.*稿件状态.*已退回.*稿件预览.*&lt;img&gt;.*草稿.*待审/,
  );
  assert.doesNotMatch(list, /<img/);
  const actions = render(DraftActions, {
    draft: { ...article, body: "待核实", sources: [] },
    controls: { status: jobStatus, active: [] },
  });
  assert.match(actions, /稿件预览.*补充 HTTPS 来源.*disabled=""[^>]*>提交审核/);
});

test("五个选题分别打开稿件预览，列表不暴露正文，按批显示采编转换入口", (t) => {
  operator(t);
  const items = Array.from({ length: 5 }, (_, position) => ({
    id: null,
    runId: "run",
    area: "news",
    position,
    createdAt: "2026-12-18T10:00:00Z",
    status: "private",
    version: 1,
    title: "选题" + (position + 1),
    summary: "摘要",
    body: "<script>正文" + position + "</script>",
  }));
  const list = render(JobDraftRows, { items, job });
  assert.equal((list.match(/aria-haspopup="dialog"/g) ?? []).length, 10);
  for (const item of items) {
    assert.ok(list.includes("稿件预览 · " + item.title));
    assert.ok(list.includes("移入回收站 · " + item.title));
  }
  assert.doesNotMatch(list, /正文|本次全部转为采编草稿/);
  const withGrant = render(JobDraftRows, {
    job,
    topics: { authorized: true },
    items: [
      ...items.slice(2),
      { ...items[0], area: "gear", runId: "old-gear" },
      { ...items[0], runId: "older" },
      { ...items[0], runId: "linked", id: "article", status: "draft" },
    ],
  });
  assert.equal((withGrant.match(/本次全部转为采编草稿/g) ?? []).length, 2);
  assert.doesNotMatch(withGrant, /<script>|提交审核|上传/);
});

test("已转存的同批稿件与还原文字稿可并存，待审、公开版本不显示删除入口", () => {
  const origin = {
    runId: "run",
    area: "news",
    createdAt: "2026-12-18T10:00:00Z",
    version: 3,
  };
  const items = ["draft", "private", "pending", "rejected", "published"].map(
    (status, position) => ({
      ...origin,
      position,
      status,
      id: status === "private" ? null : "id-" + position,
      title: status,
    }),
  );
  const page = render(JobDraftRows, {
    job,
    topics: { authorized: true },
    items: [
      ...items,
      {
        ...items[0],
        runId: "older",
        title: "有公开版本",
        hasPublishedVersion: true,
      },
    ],
  });
  assert.equal((page.match(/本次全部转为采编草稿/g) ?? []).length, 1);
  assert.match(page, /本次全部转为采编草稿.*稿件预览 · draft/);
  assert.equal((page.match(/aria-label="稿件预览 · /g) ?? []).length, 6);
  assert.deepEqual(
    [...page.matchAll(/aria-label="移入回收站 · ([^"]+)"/g)].map((m) => m[1]),
    ["draft", "private", "rejected"],
  );
  assert.doesNotMatch(page, /彻底删除|还原 · /);
});

test("岗位回收站只显示标题、还原和彻底删除，不暴露正文或编辑与批量转存入口", () => {
  const filter = render(DraftFilters, {
    includePrivate: true,
    trash: true,
    status: "",
    filter: () => {},
  });
  assert.match(filter, /文字草稿.*草稿.*已退回/);
  assert.doesNotMatch(filter, /待审|已发布/);
  const items = ["private", "draft", "rejected"].map((status, position) => ({
    runId: "run",
    position,
    id: position ? "id-" + position : null,
    status,
    trashedAt: "2026-12-18T12:00:00Z",
    version: 3,
    title: "<img>" + position,
    body: "内部选题",
  }));
  const page = render(JobDraftRows, {
    items,
    job,
    topics: { authorized: true },
  });
  for (const item of items) {
    assert.ok(page.includes("还原 · &lt;img&gt;" + item.position));
    assert.ok(page.includes("彻底删除 · &lt;img&gt;" + item.position));
  }
  assert.equal(
    (page.match(/aria-haspopup="dialog"/g) ?? []).length,
    items.length,
  );
  assert.doesNotMatch(page, /稿件预览|移入回收站|转为采编草稿|内部选题|<img>/);
});

test("岗位回收站按标题分页，移入、还原、彻底删除绑定账号、原始序号、版本和稿件身份", async (t) => {
  const calls = operator(t);
  const query = {
    q: "AI",
    offset: 30,
    status: "private",
    runId: "",
    trash: true,
  };
  const url = new URL(jobDraftsPath("job/a", query), "https://example.test");
  assert.equal(url.pathname, "/operations/ai/jobs/job%2Fa/drafts");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    q: "AI",
    offset: "30",
    limit: "30",
    status: "private",
    trash: "1",
  });
  const draft = {
    runId: "run A",
    position: 2,
    version: 7,
    id: null,
    title: "未公开",
    body: "草稿正文",
    status: "private",
  };
  await assert.rejects(changeJobDraft("other", "job/a", draft, "trash"), {
    status: 401,
  });
  const path = "/api/operations/ai/jobs/job%2Fa/runs/run%20A/drafts/2";
  for (const action of ["trash", "restore", "purge"]) {
    const id = action === "trash" ? null : "article";
    await assert.rejects(
      changeJobDraft("ops A", "job/a", { ...draft, id }, action),
      { status: 409 },
    );
    assert.deepEqual(calls.pop(), [path, "PATCH", { action, version: 7, id }]);
  }
  assert.equal(calls.length, 0);
});

test("岗位稿件按岗位和批次分页搜索，文字稿编辑仅提交指定位置、版本与文字字段", async (t) => {
  const calls = operator(t);
  const query = { q: "", offset: 0, status: "", runId: "" };
  assert.equal(
    jobDraftsPath("job/a", query),
    "/operations/ai/jobs/job%2Fa/drafts?limit=30&offset=0",
  );
  const url = new URL(
    jobDraftsPath("job-b", {
      q: "  AI & MCU  ",
      status: "private",
      offset: 30,
      runId: "run-b",
    }),
    "https://example.test",
  );
  assert.equal(url.pathname, "/operations/ai/jobs/job-b/drafts");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    limit: "30",
    offset: "30",
    q: "AI & MCU",
    status: "private",
    runId: "run-b",
  });
  const content = { title: "标题", summary: "摘要", body: "正文", version: 2 };
  const draft = {
    ...content,
    runId: "run X",
    position: 4,
    title: " 标题 ",
    id: "wrong",
    status: "published",
    publish: true,
    cover: "image",
    sources: ["link"],
  };
  await assert.rejects(savePrivateDraft("other", "job/a", draft), {
    status: 401,
  });
  await assert.rejects(savePrivateDraft("ops A", "job/a", draft), {
    status: 409,
  });
  assert.deepEqual(calls, [
    ["/api/operations/ai/jobs/job%2Fa/runs/run%20X/drafts/4", "PUT", content],
  ]);
});

test("旧选题转存不上传结果，手工编辑仅保存可写字段和指定版本，不触发模型或发布", async (t) => {
  const calls = operator(t);
  const fields = {
    version: 3,
    title: "标题",
    tag: "新鲜科技",
    summary: "摘要",
    body: "正文",
    cover: null,
    sources: [],
  };
  const draft = {
    id: "draft 1",
    ...fields,
    status: "published",
    author: "admin",
    publish: true,
  };
  await assert.rejects(
    storeTopics("ops A", { jobId: "job", id: "run 1", output: "不可伪造" }),
    { status: 409 },
  );
  await assert.rejects(saveDraft("other", draft, "key"), { status: 401 });
  await assert.rejects(saveDraft("ops A", draft, "key"), { status: 409 });
  assert.deepEqual(calls, [
    ["/api/operations/ai/jobs/job/runs/run%201/drafts", "POST", {}],
    [
      "/api/operations/ai/articles/draft%201",
      "PUT",
      { requestId: "key", ...fields },
    ],
  ]);
});

test("采编配图绑定当前管理员和稿件，拒绝错误账号及非图片，使用同源二进制上传", async (t) => {
  globalThis.window = Object.assign(new EventTarget(), {
    __AIDAPASS_DEMO__: {
      session: () => ({ user: { id: "ops A" } }),
      headers: () => ({}),
    },
  });
  t.after(() => delete globalThis.window);
  const file = new File(["fake"], "sample.png", { type: "image/png" });
  const fetch = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "/api/operations/ai/articles/a%20b/images");
    assert.equal(opts.headers["X-AidaPass-Account"], "ops%20A");
    assert.equal(opts.headers["Content-Type"], "image/png");
    assert.equal(opts.credentials, "same-origin");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.body, file);
    return Response.json(
      { url: "/api/uploads/image.png", mime: file.type, bytes: file.size },
      { status: 201 },
    );
  });
  await assert.rejects(uploadDraftImage("other", "a b", file), { status: 401 });
  await assert.rejects(
    uploadDraftImage("ops A", "a b", new File(["doc"], "doc.txt")),
    /只支持/,
  );
  assert.equal(
    (await uploadDraftImage("ops A", "a b", file)).url,
    "/api/uploads/image.png",
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test("AI-3 · source URLs require 1–10 distinct credential-free HTTPS links", () => {
  const a = "https://example.org/page";
  assert.deepEqual(parseSources("  " + a + "\n\n"), [a]);
  for (const urls of [
    "",
    "http://example.org/",
    "javascript:void(0)",
    "https://me@example.org/",
    a + "\n" + a,
    Array.from({ length: 11 }, (_, i) => a + i).join("\n"),
  ]) {
    assert.equal(parseSources(urls), null);
  }
});

test("AI-2 · save, rollback and disable send distinct expected versions", async (t) => {
  const calls = operator(t);
  const path = "/api/operations/ai/skills";
  const skill = { name: "check", version: 1, active: false, markdown: "规则" };
  await assert.rejects(saveSkill("ops A", skill.markdown, 3), { status: 409 });
  await assert.rejects(switchSkill("ops A", skill, 2), { status: 409 });
  await assert.rejects(switchSkill("ops A", { ...skill, active: true }, 1), {
    status: 409,
  });
  assert.deepEqual(calls, [
    [path, "POST", { markdown: "规则", baseVersion: 3 }],
    [
      path,
      "PATCH",
      { name: "check", version: 1, active: true, currentVersion: 2 },
    ],
    [
      path,
      "PATCH",
      { name: "check", version: 1, active: false, currentVersion: 1 },
    ],
  ]);
});
