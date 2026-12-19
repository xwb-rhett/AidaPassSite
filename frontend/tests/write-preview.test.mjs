import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const { ArticlePreview } = await tsImport(
  "../src/pages/write/ArticlePreview.tsx",
  import.meta.url,
);

function preview(fields) {
  return renderToStaticMarkup(
    createElement(ArticlePreview, {
      section: "literacy",
      tag: "作品展示",
      author: "测试玩家",
      title: "",
      body: "",
      summary: "",
      cover: null,
      minutes: 1,
      count: 0,
      open: true,
      compact: false,
      publish: false,
      paragraph: 0,
      focusIndex: null,
      onClose: () => {},
      ...fields,
    }),
  );
}

test("Empty drafts show guidance without an invented article, author line or reading time", () => {
  for (const section of ["news", "literacy"]) {
    for (const compact of [false, true]) {
      for (const publish of [false, true]) {
        const html = preview({
          section,
          compact,
          publish,
          title: "  ",
          body: "\n",
        });
        assert.match(html, /wp-guide/);
        assert.doesNotMatch(
          html,
          /输入标题|测试玩家|分钟阅读|wp-meta|wp-follow/,
        );
      }
    }
  }
});

test("Partially filled previews only show available text or a chosen cover", () => {
  const titleOnly = preview({ title: "新项目" });
  assert.match(titleOnly, /<h3>新项目<\/h3>/);
  assert.doesNotMatch(titleOnly, /wp-guide|分钟阅读|wp-follow/);
  const summaryOnly = preview({ publish: true, summary: "一段简介" });
  assert.match(summaryOnly, /一段简介/);
  assert.doesNotMatch(summaryOnly, /wp-guide|输入标题|测试玩家/);
  const coverOnly = preview({
    publish: true,
    cover: "/api/uploads/example.png",
  });
  assert.match(coverOnly, /example\.png/);
  assert.doesNotMatch(coverOnly, /wp-guide|输入标题/);
});

test("A written draft shows real author, time and content with follow controls only on desktop", () => {
  for (const compact of [true, false]) {
    const html = preview({ compact, body: "正文内容", count: 4 });
    assert.match(html, /正文内容/);
    assert.match(html, /测试玩家/);
    assert.match(html, /1 分钟阅读/);
    assert.equal(html.includes("wp-follow"), !compact);
    assert.doesNotMatch(html, /wp-guide|输入标题/);
  }
});
