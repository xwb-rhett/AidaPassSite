import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { homeSections } = await tsImport(
  "../src/pages/home/homeSections.ts",
  import.meta.url,
);
function entry(
  id,
  tag,
  section = "news",
  summary = "这是一篇有完整摘要的已发布文章。",
) {
  return { id, title: "标题 " + id, section, tag, summary };
}

test("The four homepage headings open columns, featured titles open distinct detail routes", () => {
  const sections = homeSections(
    [entry("n1", "深度观察")],
    [entry("p1", "作品展示", "literacy")],
    [],
  );
  assert.deepEqual(
    sections.map(({ title, path }) => [title, path]),
    [
      ["前线", "/news"],
      ["基地", "/literacy"],
      ["装备", "/gear"],
      ["能量仓", "/compute"],
    ],
  );
  assert.deepEqual(
    sections.map((s) => s.picks[0].href),
    ["/news/n1", "/literacy/p1", "/gear/cybersight-z1", "/compute/docs"],
  );
  for (const { picks, path } of sections) {
    assert.ok(picks.every((p) => p.href !== path && !p.href.startsWith("#")));
  }
});

test("Picks favor distinct tags and fuller summaries while keeping brief posts reachable", () => {
  const recent = [
    entry("1", "AI 动态", "news", "短讯"),
    entry("2", "AI 动态"),
    entry("3", "AI 动态"),
    entry("4", "行业快讯"),
  ];
  assert.deepEqual(
    homeSections(recent, [], [])[0].picks.map((p) => p.href),
    ["/news/2", "/news/4", "/news/3"],
  );
  assert.equal(
    homeSections(recent.slice(0, 1), [], [])[0].picks[0].href,
    "/news/1",
  );
});

test("Empty feeds use no invented articles and the featured product follows the equipment catalog", () => {
  const gear = [
    {
      id: "test",
      name: "演示",
      sample: true,
      featured: true,
      image: "/test.jpg",
    },
    { id: "new", name: "新产品", featured: true, image: "/new.jpg" },
  ];
  const [news, base, products] = homeSections([], [], gear);
  assert.deepEqual(news.picks, []);
  assert.deepEqual(
    base.picks.map((p) => p.href),
    ["/ability"],
  );
  assert.deepEqual(
    products.picks.map((p) => p.href),
    ["/gear/new", "/gear/cybersight-z1"],
  );
});
