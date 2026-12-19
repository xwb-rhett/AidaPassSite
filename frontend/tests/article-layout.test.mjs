import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const {
  buildImageMarker,
  parseImages,
  imageLayout,
  widthAfterAlignment,
  showSeparateCover,
} = await tsImport("@aidapass/shared/articleImages", import.meta.url);
const { parseArticle } = await tsImport(
  "@aidapass/shared/articleBlocks",
  import.meta.url,
);
const { ArticleBody } = await tsImport(
  "../src/pages/site/ArticleBody.tsx",
  import.meta.url,
);
const src = "/api/uploads/desk.jpg";
const render = (body) =>
  renderToStaticMarkup(createElement(ArticleBody, { body }));

test("Changing alignment keeps an explicit width and the same markup in the preview and article", () => {
  let width = 55;
  for (const wrap of ["right", "left", "center", "right"]) {
    width = widthAfterAlignment(width, wrap);
    const attrs = { ratio: "16:9", wrap, width };
    const body = buildImageMarker(src, "桌面", attrs);
    const [block] = parseArticle(body);
    assert.equal(block.type, "image");
    assert.deepEqual(block.image.attrs, { ratio: "16:9", wrap, width: 55 });
    const { className } = imageLayout(attrs, true);
    const html = render(body);
    assert.ok(html.includes(`class="${className}"`));
    assert.ok(html.includes('style="width:55%"'));
    assert.ok(html.includes(`data-wrap="${wrap}"`));
    assert.doesNotMatch(html, /margin-inline/);
  }
});

test("A full-width image gains room to move. Old blocks and resized images retain their dimensions.", () => {
  const [legacy] = parseImages(`![](${src}){4:3 block}`);
  assert.equal(legacy.attrs.wrap, "center");
  assert.equal(legacy.attrs.width, 100);
  assert.equal(widthAfterAlignment(100, "center"), 100);
  for (const side of ["left", "right"]) {
    assert.equal(widthAfterAlignment(100, side), 42);
    assert.equal(widthAfterAlignment(70, side), 70);
    assert.equal(widthAfterAlignment(46, side), 46);
  }
});

test("Inline figures float on the requested side. Reopening a post does not repeat the cover.", () => {
  const body = `前文 ![说明](${src}){1:1 right 38} 后文\n\n![](/assets/desk.png){auto left 57}`;
  const html = render(body);
  assert.match(html, /ap-inline-fig--right" style="width:38%"/);
  assert.match(html, /ap-article-img--left" style="width:57%"/);
  assert.equal(showSeparateCover(body, src), false);
  assert.equal(showSeparateCover(body, "/assets/cover.png"), true);
  assert.equal(showSeparateCover(body, null), false);
});
