import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { tsImport } from "tsx/esm/api";

const { illustrate } = await tsImport(
  "../src/modules/ai/illustration.ts",
  import.meta.url,
);
const key = "fixture-private-key";
const png = await sharp({
  create: { width: 640, height: 400, channels: 3, background: "#abc" },
})
  .withMetadata()
  .png()
  .toBuffer();
const upload = "https://upload.wikimedia.org/wikipedia/commons/";
const source = "https://commons.wikimedia.org/wiki/File:Robot.png";
const license = "https://creativecommons.org/licenses/by/4.0/";
const url = upload + "b/b3/Robot.png";
const thumburl = upload + "thumb/b/b3/Robot.png/1280px-Robot.png";

function info(meta = {}, overrides = {}) {
  const values = {
    LicenseShortName: "CC BY 4.0",
    LicenseUrl: license,
    Artist: '<a href="https://example.org">Ada &amp; Co.</a>',
    Restrictions: [],
    NonFree: "False",
    ...meta,
  };
  return {
    url,
    thumburl,
    mime: "image/png",
    extmetadata: Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, { value }]),
    ),
    ...overrides,
  };
}

const results = (...items) =>
  Response.json({
    query: {
      pages: items.map((item, index) => ({ index, imageinfo: [item] })),
    },
  });
const image = (data = png, type = "image/png") =>
  new Response(data, { headers: { "content-type": type } });
const generated = () =>
  Response.json({ data: [{ b64_json: png.toString("base64") }] });

function fixture(...responses) {
  const calls = [];
  const events = [];
  const options = {
    mode: "commons",
    query: "AI robot",
    prompt: "机械臂和齿轮",
    key,
    signal: new AbortController().signal,
    exclude: new Set(),
    check: () => events.push("check"),
    charge: () => events.push("charge"),
    send: async (url, init) => {
      calls.push({ url, init });
      events.push("send");
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return response;
    },
  };
  return { calls, events, options };
}

test("Commons 按原图来源去重，下载受许可缩略图并清除元数据", async () => {
  const { calls, options, events } = fixture(
    results(info()),
    image(),
    results(info({}, { thumburl: undefined })),
  );
  const found = await illustrate(options);
  assert.equal(found.source, source);
  assert.equal(found.creator, "Ada & Co.");
  assert.equal(found.license, "CC BY 4.0 " + license);
  assert.match(found.credit, /Ada & Co.*Wikimedia Commons.*CC BY 4\.0/);
  assert.equal(found.mime, "image/webp");
  const meta = await sharp(found.bytes).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);
  assert.equal(await illustrate(options), null);
  const search = new URL(calls[0].url);
  assert.equal(
    search.origin + search.pathname,
    "https://commons.wikimedia.org/w/api.php",
  );
  assert.equal(search.searchParams.get("gsrnamespace"), "6");
  assert.equal(search.searchParams.get("gsrsearch"), options.query);
  assert.equal(calls[1].url, thumburl);
  assert.ok(
    calls.every(
      ({ init }) =>
        init.redirect === "error" &&
        init.method === "GET" &&
        !init.headers.Authorization,
    ),
  );
  assert.ok(!JSON.stringify(calls).includes(key));
  assert.deepEqual(events, ["check", "send", "check", "send", "check", "send"]);
});

test("拒绝授权不明、限制复用、无署名、非官方及伪装的文件路径", async () => {
  const invalid = [
    info({ LicenseShortName: "CC BY-NC 4.0" }),
    info({ LicenseUrl: "https://creativecommons.org/licenses/by-nd/4.0/" }),
    info({ LicenseShortName: "" }),
    info({ NonFree: "True" }),
    info({ Restrictions: ["personality"] }),
    info({ Artist: "" }),
    info({ Artist: { toString: "malformed" } }),
    info({ Attribution: key }),
    info({ Artist: "<script>" + key + "</script>" }),
    info({}, { url: url.replace("Robot", "Unrelated") }),
    ...[
      url.replace("org", "org.evil.org"),
      url.replace("https:", "http:"),
      url.replace("Robot", "%2e%2e%2fRobot"),
      url.replace("Robot", "%252e%252e%252fRobot"),
      url + "?secret=key",
      url.replace("Robot", key),
      thumburl.replace("1280px-Robot", "1280px-Other"),
      thumburl.replace("1280px-Robot", "1280px-Other-Robot"),
    ].map((thumburl) => info({}, { thumburl })),
  ];
  const { options, calls } = fixture(results(...invalid));
  assert.equal(await illustrate(options), null);
  assert.equal(calls.length, 1);
});

test("自动模式优先使用 CC0 或公有领域图片并保留自定义署名", async () => {
  for (const LicenseShortName of ["CC0", "Public domain"]) {
    const { options, calls, events } = fixture(
      results(
        info(
          {
            LicenseShortName,
            LicenseUrl: "",
            Attribution: "<span>作者乙</span>",
          },
          { thumburl: undefined },
        ),
      ),
      image(),
    );
    const found = await illustrate({
      ...options,
      mode: "auto",
      art: { prompt: "PrivateImageBrief" },
    });
    assert.ok(!JSON.stringify(calls).includes("PrivateImageBrief"));
    assert.equal(found.creator, "作者乙");
    assert.ok(
      found.license.startsWith(
        LicenseShortName + " https://creativecommons.org/",
      ),
    );
    assert.equal(calls[1].url, url);
    assert.ok(!events.includes("charge"));
  }
});

test("自动模式无合适图片时才预占一次生图额度，只发送给正式图片 API", async () => {
  const { options, calls, events } = fixture(
    Response.json({ batchcomplete: true }),
    generated(),
  );
  const found = await illustrate({ ...options, mode: "auto" });
  assert.deepEqual(events, ["check", "send", "check", "charge", "send"]);
  assert.match(found.credit, /AI 生成示意图/);
  assert.equal(found.source, undefined);
  assert.equal(found.mime, "image/webp");
  const { url, init } = calls[1];
  assert.equal(url, "https://api.openai.com/v1/images/generations");
  assert.equal(init.method, "POST");
  assert.equal(init.headers.Authorization, "Bearer " + key);
  assert.equal(init.redirect, "error");
  const body = JSON.parse(init.body);
  assert.equal(body.n, 1);
  assert.equal(body.model, "gpt-image-2.6-flare");
  assert.equal(body.quality, "low");
  assert.match(body.prompt, /扁平图形/);
  assert.ok(body.prompt.includes(options.prompt));
  assert.ok(!init.body.includes(key));
  assert.ok(!JSON.stringify(calls[0]).includes(key));
});

test("自定义风格在图库未命中后才传给生图服务，正文要求适用于第二幅插图", async () => {
  const { options, calls } = fixture(
    Response.json({ batchcomplete: true }),
    generated(),
  );
  await illustrate({
    ...options,
    mode: "auto",
    index: 2,
    art: {
      style: "custom",
      prompt: "PrivateImageBrief",
      cover: "单主体",
      inline: "版画质感",
    },
  });
  assert.ok(!JSON.stringify(calls[0]).includes("PrivateImageBrief"));
  const { prompt } = JSON.parse(calls[1].init.body);
  assert.match(prompt, /正文插图 2/);
  assert.match(prompt, /版画质感/);
  assert.match(prompt, /PrivateImageBrief/);
  assert.doesNotMatch(prompt, /扁平图形|单主体/);
  assert.ok(prompt.includes(options.prompt));
});

const planUrl =
  "https://ark.cn-beijing.volces.com/api/plan/v3/images/generations";

test("Seedream 仅使用 Agent Plan 生图接口和订阅模型名，保留水印且每次仅生成一张", async () => {
  const { options, calls, events } = fixture(
    Response.json({ batchcomplete: true }),
    generated(),
  );
  const found = await illustrate({
    ...options,
    mode: "auto",
    provider: "seedream",
  });
  assert.deepEqual(events, ["check", "send", "check", "charge", "send"]);
  assert.ok(!JSON.stringify(calls[0]).includes(key));
  const { url, init } = calls[1];
  assert.equal(url, planUrl);
  assert.equal(init.headers.Authorization, "Bearer " + key);
  assert.equal(init.redirect, "error");
  assert.equal(init.method, "POST");
  const { prompt, ...params } = JSON.parse(init.body);
  assert.ok(prompt.includes(options.prompt));
  assert.ok(!init.body.includes(key));
  assert.deepEqual(params, {
    model: "doubao-seedream-5.5",
    size: "2048x1152",
    response_format: "b64_json",
    output_format: "jpeg",
    watermark: true,
  });
  assert.match(found.credit, /AI 生成示意图.*Seedream 5\.5/);
  assert.equal(found.mime, "image/webp");
});

test("Agent Plan 拒绝、限额、返回链接或单图错误时均不重试、不转按量、不泄露上游内容", async () => {
  for (const response of [
    Response.json({ error: { message: key } }, { status: 401 }),
    Response.json({ error: { message: key } }, { status: 429 }),
    Response.redirect(
      "https://ark.cn-beijing.volces.com/api/v3/images/generations",
    ),
    Response.json({ data: [{ url: "https://example.org/temporary" }] }),
    Response.json({
      data: [{ error: { message: key }, b64_json: png.toString("base64") }],
    }),
  ]) {
    const { options, calls, events } = fixture(response);
    await assert.rejects(
      illustrate({ ...options, mode: "generate", provider: "seedream" }),
      (e) =>
        e.status === 502 &&
        e.message.includes("Agent Plan") &&
        !e.message.includes(key),
    );
    assert.deepEqual(
      calls.map((c) => c.url),
      [planUrl],
    );
    assert.deepEqual(events, ["check", "charge", "send"]);
  }
});

test("Commons 搜索繁忙时记录具体原因，优先图库模式不触发生图消费", async () => {
  const { options, events } = fixture(
    Response.json({
      error: { code: "cirrussearch-too-busy-error", info: key },
    }),
  );
  await assert.rejects(
    illustrate({ ...options, mode: "auto", provider: "seedream" }),
    (e) =>
      e.status === 502 &&
      e.message.includes("搜索繁忙") &&
      !e.message.includes(key),
  );
  assert.deepEqual(events, ["check", "send"]);
});

test("权限、预算、取消及敏感输入在请求前阻断，原样抛出校验错误", async () => {
  const denied = new Error("denied");
  const fail = () => {
    throw denied;
  };
  const { options, calls } = fixture();
  await assert.rejects(
    illustrate({ ...options, check: fail }),
    (error) => error === denied,
  );
  await assert.rejects(
    illustrate({ ...options, mode: "generate", charge: fail }),
    (error) => error === denied,
  );
  await assert.rejects(
    illustrate({ ...options, signal: AbortSignal.abort(key) }),
    { status: 504 },
  );
  await assert.rejects(illustrate({ ...options, query: "AI " + key }), {
    status: 400,
  });
  await assert.rejects(
    illustrate({ ...options, mode: "generate", art: { negative: key } }),
    { status: 400 },
  );
  await assert.rejects(
    illustrate({ ...options, mode: "generate", prompt: "tvly-fixture" }),
    { status: 400 },
  );
  await assert.rejects(
    illustrate({ ...options, mode: "generate", key: undefined }),
    { status: 409 },
  );
  assert.equal(calls.length, 0);

  const interrupted = fixture(results(info()));
  let n = 0;
  await assert.rejects(
    illustrate({
      ...interrupted.options,
      check: () => {
        if (++n === 2) fail();
      },
    }),
    (error) => error === denied,
  );
  assert.equal(interrupted.calls.length, 1);
});

const upstreamError = (error) =>
  error.status === 502 && !error.message.includes(key);

test("图库异常、重定向及错误响应不泄露服务端信息，不自动扣费", async () => {
  for (const response of [
    new Error(key),
    Response.json({ error: { info: key } }),
    Response.redirect("https://example.org/"),
    Response.json({ message: key }, { status: 403 }),
  ]) {
    const { options, calls, events } = fixture(response);
    await assert.rejects(
      illustrate({ ...options, mode: "auto" }),
      upstreamError,
    );
    assert.equal(calls.length, 1);
    assert.ok(!events.includes("charge"));
  }
});

test("拒绝超出限制、格式伪造、无法完整解码的图片及生图返回的任意网址", async () => {
  const wide = await sharp({
    create: { width: 8193, height: 8, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();
  for (const response of [
    image(Buffer.alloc(8 * 1024 * 1024 + 1)),
    image(wide),
    image(png, "image/jpeg"),
    image(png.subarray(0, 12)),
    image("<svg/>"),
  ]) {
    const { options } = fixture(results(info()), response);
    await assert.rejects(illustrate(options), upstreamError);
    assert.equal(options.exclude.size, 0);
  }
  for (const response of [
    new Error(key),
    Response.json({ data: [{ url: "https://example.org/" + key }] }),
    Response.json({ data: [{ b64_json: key }] }),
  ]) {
    const { options, calls } = fixture(response);
    await assert.rejects(
      illustrate({ ...options, mode: "generate" }),
      upstreamError,
    );
    assert.equal(calls.length, 1);
  }
});
