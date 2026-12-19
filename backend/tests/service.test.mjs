import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { openDatabase, getContent } from "../dist/database.js";
import { createApp } from "../dist/app.js";
const origin = "http://localhost:3000";
const visibility = "/operations/sample-visibility";
async function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-"));
  const filename = join(dir, "test.sqlite");
  let db = openDatabase(filename);
  const config = {
    origin,
    rateLimit: 10000,
    uploadDir: join(dir, "uploads"),
    articleRoles: { editor: "admin" },
    async profileFetch(_, { headers }) {
      const sub = headers.Authorization.slice(7);
      return ["editor", "author", "other"].includes(sub)
        ? Response.json({ sub })
        : new Response(null, { status: 401 });
    },
    ...options,
  };
  let server = createApp(db, config).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = () => `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    await new Promise((r) => server.close(r));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  function browser(user) {
    let cookie = "";
    const auth = user ? { Authorization: "Bearer " + user } : {};
    return {
      async call(path, method = "GET", body, extra = {}) {
        const response = await fetch(base() + path, {
          method,
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            ...auth,
            ...(cookie ? { Cookie: cookie } : {}),
            ...extra,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const set = response.headers.get("set-cookie");
        if (set) cookie = set.split(";")[0];
        return {
          status: response.status,
          headers: response.headers,
          body: await response.json(),
        };
      },
      async upload(bytes, type = "image/png") {
        const response = await fetch(base() + "/uploads", {
          method: "POST",
          headers: {
            Origin: origin,
            "Content-Type": type,
            ...auth,
            ...(cookie ? { Cookie: cookie } : {}),
          },
          body: bytes,
        });
        const set = response.headers.get("set-cookie");
        if (set) cookie = set.split(";")[0];
        return {
          status: response.status,
          headers: response.headers,
          body: await response.json().catch(() => null),
        };
      },
    };
  }
  return {
    browser,
    dir,
    filename,
    urlFor: (path) => `http://127.0.0.1:${server.address().port}${path}`,
    get db() {
      return db;
    },
    async restart() {
      await new Promise((r) => server.close(r));
      db.close();
      db = openDatabase(filename);
      server = createApp(db, config).listen(0, "127.0.0.1");
      await once(server, "listening");
    },
  };
}
test("bootstrap, seed idempotency, content detail, privacy headers", async (t) => {
  const f = await fixture(t),
    b = f.browser();
  const health = await b.call("/health");
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: "ok" });
  const catalog = (await b.call("/content/catalog")).body;
  assert.ok(
    catalog.news.length &&
      catalog.courses.length &&
      catalog.gear.length &&
      catalog.tiers.length,
  );
  assert.ok(catalog.gear.every((g) => g.image.startsWith("/assets/products/")));
  assert.equal(
    (await b.call("/content/news/" + catalog.news[0].id)).body.id,
    catalog.news[0].id,
  );
  assert.equal((await b.call("/content/news/missing")).status, 404);
  const state = await b.call("/me/state");
  assert.match(state.headers.get("set-cookie"), /HttpOnly/);
  assert.match(state.headers.get("set-cookie"), /SameSite=Lax/);
  assert.equal(state.headers.get("cache-control"), "no-store");
  f.db
    .prepare("UPDATE content SET body=? WHERE kind='news' AND id=?")
    .run(
      JSON.stringify({ ...catalog.news[0], title: "edited" }),
      catalog.news[0].id,
    );
  await f.restart();
  assert.equal(
    (await b.call("/content/news/" + catalog.news[0].id)).body.title,
    "edited",
  );
});
test("state persists across restart, derives recommendation and isolates visitors", async (t) => {
  const f = await fixture(t),
    a = f.browser(),
    b = f.browser();
  const catalog = (await a.call("/content/catalog")).body;
  const initial = (await a.call("/me/state")).body;
  const answers = Object.fromEntries(
    catalog.assessment.questions.map((q) => [q.id, q.options[1].id]),
  );
  const next = {
    ...initial,
    assessment: { answers, step: 3, completed: true },
    bag: [{ productId: catalog.gear[0].id, quantity: 2 }],
    learning: { [catalog.courses[0].id]: "selected" },
    recommendation: { archetype: "forged" },
  };
  const saved = await a.call("/me/state", "PUT", next);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.recommendation.archetype, "creator");
  assert.equal((await b.call("/me/state")).body.bag.length, 0);
  assert.equal((await a.call("/me/state", "PUT", next)).status, 409);
  await f.restart();
  const restored = (await a.call("/me/state")).body;
  assert.equal(restored.bag[0].quantity, 2);
  assert.equal(restored.assessment.completed, true);
  assert.equal(restored.learning[catalog.courses[0].id], "selected");
});
test("validation, source checks and malformed bodies cannot change saved state", async (t) => {
  const f = await fixture(t),
    a = f.browser();
  const initial = (await a.call("/me/state")).body;
  for (const next of [
    { ...initial, bag: [{ productId: "missing", quantity: 1 }] },
    { ...initial, learning: { missing: "selected" } },
    {
      ...initial,
      assessment: { answers: { q1: "forged" }, step: 0, completed: false },
    },
    { ...initial, assessment: { answers: {}, step: 0, completed: true } },
  ])
    assert.equal((await a.call("/me/state", "PUT", next)).status, 400);
  assert.equal(
    (
      await a.call("/me/state", "PUT", initial, {
        Origin: "https://attacker.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await a.call("/me/state", "PUT", initial, {
        "Content-Type": "text/plain",
      })
    ).status,
    415,
  );
  assert.equal((await a.call("/me/state")).body.revision, 0);
});
test("request idempotency, ownership, server pricing and no fake issuance", async (t) => {
  const f = await fixture(t),
    a = f.browser(),
    b = f.browser();
  const catalog = (await a.call("/content/catalog")).body;
  const state = (await a.call("/me/state")).body;
  const input = {
    idempotencyKey: crypto.randomUUID(),
    email: "person@example.com",
    name: "workbench",
    tier: "FAST",
    scenario: "个人实践",
    consent: true,
  };
  const first = await a.call("/requests/compute", "POST", input);
  assert.equal(first.status, 201);
  assert.equal(first.body.status, "pending");
  assert.equal(first.body.details.apiKey, undefined);
  const repeat = await a.call("/requests/compute", "POST", input);
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.id, first.body.id);
  assert.equal(
    (await a.call("/requests/compute", "POST", { ...input, tier: "CODE" }))
      .status,
    409,
  );
  assert.equal((await b.call("/requests/" + first.body.id)).status, 404);
  assert.equal((await b.call("/requests")).body.length, 0);
  assert.equal(
    (
      await a.call("/requests/compute", "POST", {
        ...input,
        idempotencyKey: crypto.randomUUID(),
        email: "broken",
      })
    ).status,
    400,
  );
  await a.call("/me/state", "PUT", {
    ...state,
    bag: [{ productId: catalog.gear[0].id, quantity: 2 }],
  });
  const inquiry = await a.call("/requests/inquiry", "POST", {
    ...input,
    idempotencyKey: crypto.randomUUID(),
    total: 0,
    price: 0,
  });
  assert.equal(inquiry.status, 201);
  assert.equal(inquiry.body.details.total, catalog.gear[0].price * 2);
  await f.restart();
  assert.equal(
    (await a.call("/requests/" + inquiry.body.id)).body.details.items[0]
      .quantity,
    2,
  );
});
test("online backup and restore retain records and schema", async (t) => {
  const f = await fixture(t),
    a = f.browser();
  const initial = (await a.call("/me/state")).body;
  await a.call("/me/state", "PUT", {
    ...initial,
    assessment: { answers: { q1: "q1-a" }, step: 1, completed: false },
  });
  await a.call("/requests/compute", "POST", {
    idempotencyKey: crypto.randomUUID(),
    email: "backup@example.com",
    name: "",
    tier: "FAST",
    scenario: "个人实践",
    consent: true,
  });
  const target = join(f.dir, "snapshot.sqlite");
  await f.db.backup(target);
  const restored = openDatabase(target);
  try {
    assert.equal(restored.pragma("integrity_check", { simple: true }), "ok");
    assert.equal(
      restored.prepare("SELECT count(*) AS n FROM requests").get().n,
      1,
    );
    assert.equal(
      JSON.parse(restored.prepare("SELECT body FROM visitor_state").get().body)
        .assessment.answers.q1,
      "q1-a",
    );
  } finally {
    restored.close();
  }
});
test("rate limits and production cookies", async (t) => {
  const f = await fixture(t, { rateLimit: 2, production: true }),
    a = f.browser();
  const r = await a.call("/me/state");
  assert.match(r.headers.get("set-cookie"), /Secure/);
  await a.call("/me/state");
  assert.equal((await a.call("/me/state")).status, 429);
  assert.equal((await a.call("/health")).status, 200);
});
test("admin news publishes immediately and stays public and idempotent while guest posts are refused", async (t) => {
  const f = await fixture(t),
    author = f.browser("editor"),
    reader = f.browser();
  assert.deepEqual((await reader.call("/articles")).body, []);

  const input = {
    idempotencyKey: randomUUID(),
    section: "news",
    title: "测试投稿：把主机装进旧工具箱",
    body: "## 为什么想这么做\n\n桌面上的主机一直裸放，线材和灰尘都很难处理。\n\n- 先量尺寸\n- 再规划风道\n\n> 先让它稳定运行。",
    tag: "新鲜科技",
    cover: "/assets/products/mecha_orbital_telemetry_deck_1794982547280.jpg",
    summary: "一次把桌面主机装进旧工具箱的尝试。",
    author: "伪造署名",
    consent: true,
  };
  for (const fields of [{}, { section: "literacy", tag: "作品展示" }]) {
    assert.equal(
      (await reader.call("/articles", "POST", { ...input, ...fields })).status,
      401,
    );
  }
  assert.deepEqual((await reader.call("/articles")).body, []);
  assert.equal(
    (await author.call("/profile", "PUT", { nickname: "测试玩家" })).status,
    200,
  );
  const created = await author.call("/articles", "POST", input);
  assert.equal(created.status, 201);
  assert.equal(created.body.state, "published");
  assert.equal(created.body.title, input.title);
  assert.equal(created.body.author, "测试玩家");
  assert.ok(created.body.body.includes("为什么想这么做"));

  const list = await reader.call("/articles?section=news");
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].summary, input.summary);
  assert.equal(list.body[0].body, undefined);
  assert.equal(list.body[0].cover, input.cover);

  const detail = await reader.call(`/articles/${created.body.id}`);
  assert.equal(detail.status, 200);
  assert.ok(detail.body.body.includes("先量尺寸"));
  assert.equal((await reader.call("/articles/not-found")).status, 404);

  const again = await author.call("/articles", "POST", input);
  assert.equal(again.status, 200);
  assert.equal(again.body.id, created.body.id);
  assert.equal(
    (await reader.call("/articles?section=literacy")).body.length,
    0,
  );

  const wrongSection = await author.call("/articles", "POST", {
    ...input,
    idempotencyKey: randomUUID(),
    section: "gear",
  });
  assert.equal(wrongSection.status, 400);
  const emptyTitle = await author.call("/articles", "POST", {
    ...input,
    idempotencyKey: randomUUID(),
    title: "",
  });
  assert.equal(emptyTitle.status, 400);
  const noConsent = await author.call("/articles", "POST", {
    ...input,
    idempotencyKey: randomUUID(),
    consent: false,
  });
  assert.equal(noConsent.status, 400);
  const richBody = "**" + "写".repeat(6000) + "**\n\n" + "作".repeat(6000);
  const post = (body) =>
    author.call("/articles", "POST", {
      ...input,
      idempotencyKey: randomUUID(),
      body,
      summary: "",
    });
  const atLimit = await post(richBody);
  assert.equal(atLimit.status, 201);
  assert.ok(!atLimit.body.summary.includes("**"));
  assert.equal((await post(richBody + "！")).status, 400);
});

test("uploads require a member, stay private to the account until publication, then allow public reads", async (t) => {
  const f = await fixture(t),
    a = f.browser("author");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  assert.equal((await f.browser().upload(png)).status, 401);
  assert.equal((await f.browser("expired").upload(png)).status, 401);
  assert.equal(f.db.prepare("SELECT count(*) FROM uploads").pluck().get(), 0);
  const uploaded = await a.upload(png);
  assert.equal(uploaded.status, 201);
  assert.match(uploaded.body.url, /^\/api\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal(uploaded.body.bytes, png.length);

  const url = f.urlFor(uploaded.body.url);
  const cookie = uploaded.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(url, { headers: { Cookie: cookie } })).status, 404);
  const preview = await fetch(url, {
    headers: { Authorization: "Bearer author" },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png);
  assert.equal((await fetch(url)).status, 404);

  const fake = await a.upload(Buffer.from("not an image"), "image/png");
  assert.equal(fake.status, 400);
  const svg = await a.upload(
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    "image/svg+xml",
  );
  assert.equal(svg.status, 415);

  const created = await a.call("/articles", "POST", {
    idempotencyKey: randomUUID(),
    section: "literacy",
    title: "带图片的投稿",
    body: `先写一段。\n\n![桌面](${uploaded.body.url}){4:3 right 42}\n\n环绕文字。`,
    tag: "玩家故事",
    cover: null,
    summary: "带一张图片的测试投稿。",
    author: "测试玩家",
    consent: true,
  });
  assert.equal(created.status, 201);
  assert.ok(created.body.body.includes("{4:3 right 42}"));
  const served = await fetch(url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type").split(";")[0], "image/png");
  assert.equal(served.headers.get("cache-control"), "private, no-store");
  assert.equal(served.headers.get("set-cookie"), null);
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);
});

test("CLI import validates, creates backup and preserves state", async (t) => {
  const f = await fixture(t),
    b = f.browser();
  await b.call("/me/state");
  const gear = getContent(f.db, "gear", "gear-petti");
  const input = join(f.dir, "content.json");
  writeFileSync(
    input,
    JSON.stringify([
      { kind: "gear", id: gear.id, position: 0, body: { ...gear, price: 600 } },
    ]),
  );
  execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("../dist/cli.js", import.meta.url)),
      "import",
      input,
    ],
    {
      env: { ...process.env, DATABASE_PATH: f.filename },
    },
  );
  assert.equal(getContent(f.db, "gear", gear.id).price, 600);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM visitors").get().n, 1);
});
test("bounded local mixed read/write smoke (not a 2-core Linux benchmark)", async (t) => {
  const f = await fixture(t);
  const clients = Array.from({ length: 12 }, () => f.browser());
  const latencies = [];
  const started = performance.now();
  await Promise.all(
    clients.map(async (b) => {
      let state = (await b.call("/me/state")).body;
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        const r = await b.call(i % 2 ? "/me/state" : "/content/courses");
        assert.equal(r.status, 200);
        latencies.push(performance.now() - start);
        if (i % 3 === 0) {
          const result = await b.call("/me/state", "PUT", state);
          assert.equal(result.status, 200);
          state = result.body;
        }
      }
    }),
  );
  latencies.sort((a, b) => a - b);
  const report = {
    environment: process.platform,
    node: process.version,
    clients: 12,
    readRequests: 120,
    writeRequests: 48,
    elapsedMs: Math.round(performance.now() - started),
    p95ReadMs: Math.round(latencies[Math.floor(latencies.length * 0.95)]),
    processRssMiB: Math.round(process.memoryUsage().rss / 1024 / 1024),
    note: "Includes test runner and API in same process. CPU and 2GB OS memory limits NOT applied; Ubuntu verification pending.",
  };
  mkdirSync(".local-tmp", { recursive: true });
  writeFileSync(
    ".local-tmp/resource-smoke.json",
    JSON.stringify(report, null, 2),
  );
  console.log(report);
});

test("sample visibility survives restarts and gates both public sections without changing articles", async (t) => {
  const f = await fixture(t);
  const admin = f.browser("editor");
  const reader = f.browser();
  const sections = ["news", "literacy"];
  const insert = f.db.prepare(
    `INSERT INTO articles (id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at)
     VALUES(@id,@id,'test',@section,@id,'摘要','正文',@tag,'作者',@date)`,
  );
  for (const section of sections) {
    insert.run({
      section,
      id: "real-" + section,
      tag: "真实",
      date: "2026-01-01T00:00:00Z",
    });
    insert.run({
      section,
      id: "sample-" + section,
      tag: "样稿",
      date: "2026-01-02T00:00:00Z",
    });
  }
  const ids = (rows) => rows.map((item) => item.id);
  async function check(enabled, version) {
    assert.deepEqual((await admin.call(visibility)).body, { enabled, version });
    for (const section of sections) {
      const real = "real-" + section;
      const sample = "sample-" + section;
      const visible = enabled ? [sample, real] : [real];
      const feed = "/feed?section=" + section;
      const { body } = await reader.call(feed + "&samples=1");
      assert.deepEqual(ids(body.items), visible);
      assert.equal(body.hasSamples, enabled);
      assert.deepEqual(body.tags, enabled ? ["样稿", "真实"] : ["真实"]);
      for (const suffix of ["", "&samples=0"])
        assert.deepEqual(ids((await reader.call(feed + suffix)).body.items), [
          real,
        ]);
      assert.deepEqual(
        ids((await reader.call(feed + "&samples=1&q=sample")).body.items),
        enabled ? [sample] : [],
      );
      assert.deepEqual(
        ids((await reader.call("/articles?section=" + section)).body),
        visible,
      );
      assert.equal(
        (await reader.call("/articles/" + sample)).status,
        enabled ? 200 : 404,
      );
      assert.equal((await reader.call("/articles/" + real)).body.body, "正文");
    }
    assert.equal((await reader.call("/articles")).body.length, enabled ? 4 : 2);
  }
  await check(false, 0);
  for (const [version, enabled] of [true, false].entries()) {
    const changed = await admin.call(visibility, "PATCH", { enabled, version });
    assert.equal(changed.status, 200);
    await f.restart();
    await check(enabled, version + 1);
  }
  assert.equal(
    f.db
      .prepare("SELECT count(*) FROM articles WHERE status='published'")
      .pluck()
      .get(),
    4,
  );
});

test("published feed stays stable while paginating more than 100 same-time items", async (t) => {
  const f = await fixture(t),
    b = f.browser();
  const insert = f.db.prepare(
    "INSERT INTO articles (id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at,status) VALUES(?,?,'test','news',?,'摘要','正文','AI 动态','作者','2026-01-01T00:00:00.000Z',?)",
  );
  const add = (id, status = "published") =>
    insert.run(id, id, "Title " + id, status);
  const ids = Array.from(
    { length: 127 },
    (_, i) => "article-" + String(i).padStart(3, "0"),
  );
  ids.forEach((id) => add(id));
  add("hidden", "hidden");
  add("sample-one");
  const enabled = await f.browser("editor").call(visibility, "PATCH", {
    enabled: true,
    version: 0,
  });
  assert.equal(enabled.status, 200);
  const first = await b.call("/feed?section=news&samples=1");
  assert.equal(first.body.hasSamples, true);
  assert.equal(first.body.items[0].id, "sample-one");
  assert.deepEqual(first.body.tags, ["AI 动态"]);
  assert.equal(first.body.items[0].body, undefined);
  assert.equal(first.body.items[0].visitor_id, undefined);
  let next = "",
    seen = [];
  do {
    const response = await b.call("/feed?section=news&before=" + next);
    assert.equal(response.status, 200);
    seen.push(...response.body.items.map((item) => item.id));
    if (!next) add("newer");
    next = response.body.next;
    assert.ok(seen.length <= 127);
  } while (next);
  assert.deepEqual(seen, ids.reverse());
  assert.equal(
    (await b.call("/feed?section=news&q=title+article-008")).body.items.length,
    1,
  );
  assert.equal((await b.call("/feed?section=literacy")).body.items.length, 0);
  assert.equal((await b.call("/feed?section=news&limit=100")).status, 400);
  assert.equal((await b.call("/feed?section=invalid")).status, 400);
});
test("section stream only notifies for new posts and the cover must belong to the publisher", async (t) => {
  const f = await fixture(t),
    author = f.browser("editor"),
    other = f.browser("other");
  const image = await author.upload(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  assert.equal(image.status, 201);
  const input = {
    section: "news",
    title: "带图新闻",
    body: "正文",
    author: "测试",
    cover: image.body.url,
    consent: true,
    tag: "AI 动态",
    idempotencyKey: randomUUID(),
  };
  assert.equal((await other.call("/articles", "POST", input)).status, 400);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const events = await fetch(f.urlFor("/api/feed/events?section=news"), {
      signal: ctrl.signal,
    });
    assert.match(events.headers.get("content-type"), /text\/event-stream/);
    const stream = events.body.getReader();
    let data = "";
    const consume = (async () => {
      for (;;) {
        const chunk = await stream.read();
        if (chunk.done) break;
        data += new TextDecoder().decode(chunk.value);
      }
    })().catch((e) => {
      if (e.name !== "AbortError") throw e;
    });
    assert.equal(
      (
        await author.call("/articles", "POST", {
          ...input,
          section: "literacy",
          tag: "作品展示",
          idempotencyKey: randomUUID(),
        })
      ).status,
      201,
    );
    const published = await author.call("/articles", "POST", input);
    assert.equal(published.status, 201);
    assert.equal(
      (await author.call("/articles", "POST", input)).body.id,
      published.body.id,
    );
    const feed = (await other.call("/feed?section=news")).body;
    assert.equal(feed.items.length, 1);
    assert.equal(feed.items[0].cover, input.cover);
    await new Promise((resolve) => setTimeout(resolve, 100));
    ctrl.abort();
    await consume;
    assert.deepEqual(data.match(/^data: .+$/gm), ["data: changed"]);
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
});
