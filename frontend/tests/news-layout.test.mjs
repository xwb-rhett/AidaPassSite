import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const { newsLayout } = await tsImport(
  "../src/pages/frontline/newsLayout.ts",
  import.meta.url,
);
const { NewsHeadline, headlinePause } = await tsImport(
  "../src/pages/site/NewsHeadline.tsx",
  import.meta.url,
);

test("the news lead replaces just one row even as more pages arrive", () => {
  const feed = Array.from({ length: 24 }, (_, id) => ({
    id: String(id),
    cover: id ? "/cover-" + id : null,
  }));
  const { feature, rows } = newsLayout(feed, feed, []);
  assert.equal(feature, feed[1]);
  assert.deepEqual(rows, [feed[0], ...feed.slice(2)]);
  assert.equal(newsLayout(feed, feed, ["/cover-1"]).feature, feed[2]);
  assert.deepEqual(
    newsLayout(
      feed,
      feed,
      feed.slice(1, 5).map((item) => item.cover),
    ),
    {
      feature: undefined,
      rows: feed,
    },
  );
});

test("category results share the lead, while search and compact mode keep every match", () => {
  const lead = { id: "one", cover: "/lead" };
  const other = { id: "two", cover: "/other" };
  assert.deepEqual(newsLayout([other], [lead], []), {
    feature: lead,
    rows: [other],
  });
  assert.deepEqual(newsLayout([{ ...lead }], [lead], []), {
    feature: lead,
    rows: [],
  });
  assert.deepEqual(newsLayout([lead, other], [], []), {
    feature: undefined,
    rows: [lead, other],
  });
});

test("news headlines favor a central pause without stranding a prefix, punctuation or a short ending", () => {
  for (const [left, right] of [
    ["从概念草图到产品说明，", "如何让多张图保持同一个设计？"],
    ["开源工具周报看什么？", "先查更新日志里的兼容性"],
    ["“记忆去哪了？”", "看懂模型上下文"],
    ["快讯：从构思到动手，", "如何用好 AI 助手？"],
    ["A local model: ", "what changed?"],
  ]) {
    assert.equal(headlinePause(left + right), left.length);
  }
  for (const title of [
    "快讯：这是一条新的消息",
    "桌面工具真的能提高效率，吗？",
    "https://example.com/abc",
    "AI 协作指南",
  ]) {
    assert.equal(headlinePause(title), -1);
  }
});

test("the lead and list keep all text in the heading and never insert a forced break", () => {
  const title = "一个人，能不能带一支 AI 团队？";
  for (const as of ["h2", "h3"]) {
    const html = renderToStaticMarkup(
      createElement(NewsHeadline, { title, as }),
    );
    assert.ok(html.startsWith("<" + as + " "));
    assert.equal(html.replace(/<[^>]+>/g, ""), title);
    assert.doesNotMatch(html, /<br[ />]/);
  }
});
