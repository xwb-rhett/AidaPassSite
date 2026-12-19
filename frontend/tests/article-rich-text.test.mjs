import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const { ArticleBody, visibleSummary } = await tsImport(
  "../src/pages/site/ArticleBody.tsx",
  import.meta.url,
);
const { parseArticle, articleText, plainExcerpt, safeArticleHref } =
  await tsImport("@aidapass/shared/articleBlocks", import.meta.url);
const { parseImages, buildImageMarker, removeImageAt } = await tsImport(
  "@aidapass/shared/articleImages",
  import.meta.url,
);
const render = (body) =>
  renderToStaticMarkup(createElement(ArticleBody, { body }));

test("Writer and reader share Markdown structure, soft breaks, nested emphasis and ordered lists", () => {
  const body =
    "## 标题**重点**\n\n第一行  \n第二行*斜体*、***重点*** 和 `code()`\n\n3. 起点\n4. 终点\n\n- 列表\n\n> 引用";
  const html = render(body);
  assert.match(html, /<h2>标题<strong>重点<\/strong><\/h2>/);
  assert.match(
    html,
    /<p>第一行<br\/>第二行<em>斜体<\/em>、<strong><em>重点<\/em><\/strong> 和 <code>code\(\)<\/code><\/p>/,
  );
  assert.match(
    html,
    /<ol start="3"><li>起点<\/li><li>终点<\/li><\/ol><ul><li>列表<\/li><\/ul>/,
  );
  assert.equal(
    articleText(body),
    "标题重点\n第一行\n第二行斜体、重点 和 code()\n起点\n终点\n列表\n引用",
  );
  assert.equal(plainExcerpt(body), "第一行 第二行斜体、重点 和 code()");
  assert.equal(visibleSummary(body, plainExcerpt(body)), "");
  assert.equal(plainExcerpt("工作👨记录", 3), "工作👨…");
  assert.match(
    render("*开头**重点**结尾*"),
    /<em>开头<strong>重点<\/strong>结尾<\/em>/,
  );
});

test("Links keep their display text and raw HTML stays inert", () => {
  const href = "https://example.com/guide?q=1";
  const body = "链接 [说明](" + href + ") [站内](/news) <script>文字</script>";
  assert.equal(articleText(body), "链接 说明 站内 <script>文字</script>");
  assert.match(
    render(body),
    /href="https:\/\/example\.com\/guide\?q=1"[^>]*rel="noopener noreferrer nofollow ugc">说明<\/a>/,
  );
  assert.doesNotMatch(render(body), /<script/);
  for (const target of [
    "javascript:alert(1)",
    "data:text/html,x",
    "//example.com",
    "/\\example.com",
    "https://a:b@example.com",
    "file:///tmp/x",
  ]) {
    assert.equal(safeArticleHref(target), null);
    assert.doesNotMatch(render("[链接](" + target + ")"), /<a /);
  }
});

test("Fenced examples preserve code, indentation and literal image markers without creating uploads", () => {
  const marker = "![示例](/assets/test.png){auto center 100}";
  const code = 'const html = "<em>text</em>";\n  ' + marker + "\n\n  return 3;";
  const source = "```ts\n" + code + "\n```\n\n`" + marker + "`";
  const html = render(source);
  assert.equal(articleText(source), code + "\n" + marker);
  assert.match(html, /data-lang="ts"/);
  assert.match(html, /class="ap-token-keyword">const</);
  assert.doesNotMatch(html, /<img |<em>/);
  assert.deepEqual(parseImages(source), []);
  const onlyReal = source + "\n\n" + marker;
  assert.equal(parseImages(onlyReal)[0].start, source.length + 2);
  assert.equal(removeImageAt(onlyReal, 0), source + "\n\n");
});

test("A row of local image references renders as a gallery and rotation metadata is reversible", () => {
  const attrs = { wrap: "center", width: 100, ratio: "auto", rotation: 90 };
  const first = buildImageMarker("/api/uploads/1.jpg", "照片", attrs);
  const second = buildImageMarker("/assets/test.png", "图二", {
    ...attrs,
    rotation: 270,
  });
  const body = first + " " + second;
  const group = parseArticle(body)[0];
  assert.equal(group.type, "gallery");
  assert.deepEqual(group.images[0].attrs, attrs);
  assert.equal(group.images[1].attrs.rotation, 270);
  assert.equal(articleText(body), "");
  assert.match(render(body), /class="ap-article-gallery"/);
  assert.equal(render(body).match(/<figure/g).length, 2);
  assert.match(render(body), /data-rotation="270"/);
  assert.equal(parseArticle(first + "\n\n" + second).length, 2);
  assert.match(render("![本地图](/assets/pic.jpg)"), /<img /);
  assert.doesNotMatch(render("![外部图](https://example.org/x.png)"), /<img /);
  assert.doesNotMatch(render("![](/assets/../x.jpg)"), /<img /);
});

test("An inline photo does not erase an enclosing heading or quote", () => {
  const image = "![图](/assets/photo.jpg){4:3 right 42}";
  const html = render("## 段落 " + image + "\n\n> **引文** " + image);
  assert.match(html, /role="heading" aria-level="2"/);
  assert.equal(html.match(/ap-inline-fig--right/g).length, 2);
  assert.match(html, /<blockquote>.*<strong>引文<\/strong>/);
});
