import assert from "node:assert/strict";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import { importContent, openDatabase } from "../dist/database.js";

const { areas, jobContext } = await tsImport(
  "../src/modules/ai/jobSources.ts",
  import.meta.url,
);

function setup(t) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  return db;
}

const both = ["catalog", "metrics"];

test("only the requested read sections are returned for every area", (t) => {
  const db = setup(t);
  for (const area of areas) {
    assert.deepEqual(jobContext(db, area, []), {});
    const { catalog, metrics } = jobContext(db, area, both);
    assert.ok(Array.isArray(catalog));
    assert.ok(Number.isInteger(metrics.total));
    assert.deepEqual(jobContext(db, area, ["catalog"]), { catalog });
    assert.deepEqual(jobContext(db, area, ["metrics"]), { metrics });
  }
});

test("the job feed isolates sections and excludes samples and all unpublished states from counts and excerpts", (t) => {
  const db = setup(t);
  db.exec(`
    INSERT INTO sample_visibility_history VALUES (0,1,NULL,'2026-12-01');
    INSERT INTO articles (id,section,idempotency_key,payload_hash,title,summary,tag,author,body,created_at,status,visibility,hidden_state)
    VALUES
    ('sample-news','news','a','','sample','','sample','author','body','2026-12-06','published','public',NULL),
    ('draft','news','b','','draft','','draft','author','body','2026-12-05','hidden','public','draft'),
    ('trashed','news','c','','trashed','','trash','author','body','2026-12-04','published','public','trashed'),
    ('private','news','d','','private','','private','author','body','2026-12-03','published','private',NULL),
    ('news','news','e','','报道','消息','行业快讯','author','body','2026-12-02','published','public',NULL),
    ('base','literacy','f','','作品','项目','作品展示','author','body','2026-12-01','published','public',NULL)
  `);
  assert.deepEqual(jobContext(db, "news", both), {
    catalog: [{ title: "报道", summary: "消息", category: "行业快讯" }],
    metrics: { total: 1, categories: 1 },
  });
  assert.deepEqual(jobContext(db, "community", both), {
    catalog: [{ title: "作品", summary: "项目", category: "作品展示" }],
    metrics: { total: 1, categories: 1 },
  });
});

test("the latest ten excerpts are bounded and mask pasted secrets before clipping", (t) => {
  const db = setup(t);
  const insert = db.prepare(`
    INSERT INTO articles (id,section,idempotency_key,payload_hash,title,summary,tag,author,body,created_at)
    VALUES (?, 'news', ?, '', ?, ?, '产品发布', 'author','body', ?)
  `);
  for (let i = 1; i <= 12; i++)
    insert.run(
      String(i),
      String(i),
      "标题" + i,
      "x ".repeat(100),
      "2026-12-" + String(i).padStart(2, "0"),
    );
  const { catalog, metrics } = jobContext(db, "news", both);
  assert.deepEqual(metrics, { total: 12, categories: 1 });
  assert.equal(catalog.length, 10);
  assert.equal(catalog[0].title, "标题12");
  assert.equal(catalog[9].title, "标题3");
  assert.equal(catalog[0].summary.length, 160);

  const fields = [
    "email@example.test",
    "sk-test-secret-123",
    "Bearer 1234",
    "https://example.test/?token=private",
    "apagt_" + "a".repeat(64),
  ];
  for (const value of fields) {
    db.prepare("UPDATE articles SET title=?, summary=? WHERE id='12'").run(
      value,
      " ".repeat(159) + value,
    );
    const masked = jobContext(db, "news", ["catalog"]).catalog[0];
    assert.equal(masked.title, "[已隐藏]");
    assert.equal(masked.summary, "[已隐藏]");
  }
});

test("gear uses the public inventory including Z1 while omitting samples, prices and commerce fields", (t) => {
  const db = setup(t);
  importContent(
    db,
    [
      {
        kind: "gear",
        id: "demo",
        position: 0,
        body: { id: "demo", name: "Demo", sample: true },
      },
      {
        kind: "gear",
        id: "board",
        position: 1,
        body: {
          id: "board",
          name: "开发板",
          category: "开发",
          description: "公开描述",
          price: 1200,
          stock: 300,
          specs: [{ label: "note", value: "internal" }],
        },
      },
    ],
    false,
  );
  const { catalog, metrics } = jobContext(db, "gear", both);
  assert.deepEqual(metrics, { total: 2, categories: 2 });
  assert.equal(catalog[0].title, "CYBERSIGHT Z1");
  assert.deepEqual(catalog[1], {
    title: "开发板",
    summary: "公开描述",
    category: "开发",
  });
});

test("energy exposes public tier descriptions and counts only", (t) => {
  const db = setup(t);
  const tiers = jobContext(db, "energy", both);
  assert.ok(tiers.catalog.length > 0);
  assert.deepEqual(tiers.metrics, { total: tiers.catalog.length });
  for (const row of tiers.catalog)
    assert.deepEqual(Object.keys(row), ["title", "summary"]);
  assert.doesNotMatch(JSON.stringify(tiers), /¥|Token|price|latency|models/);
});
