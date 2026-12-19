import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const { PublishPanel } = await tsImport(
  "../src/pages/write/PublishPanel.tsx",
  import.meta.url,
);
const { ArticlePreview } = await tsImport(
  "../src/pages/write/ArticlePreview.tsx",
  import.meta.url,
);
const { ComposerTools } = await tsImport(
  "../src/pages/write/ComposerTools.tsx",
  import.meta.url,
);
const draft = {
  section: "news",
  title: "离线语音识别测试",
  body: "## 连续对话\n\n先测端侧延迟。",
  summary: "语音识别体验",
  tag: "深度观察",
  cover: null,
  author: "内置前线采编",
};

test("采编稿件复用发布设置中的分类、封面、摘要，不开放普通发帖或跨栏目入口", () => {
  const html = renderToStaticMarkup(
    createElement(PublishPanel, {
      draft,
      editorial: createElement("button", {}, "提交审核"),
      member: { name: draft.author },
      articleRole: "admin",
      excerpt: draft.summary,
      submitLabel: "直接发布",
    }),
  );
  for (const label of [
    "稿件设置",
    "内容分类",
    "深度观察",
    "上传封面",
    "摘要",
    "提交审核",
  ])
    assert.ok(html.includes(label));
  assert.doesNotMatch(
    html,
    /玩家基地|可见范围|评论设置|直接发布|发布到|个人主页/,
  );
});

test("岗位文字稿沿用前台排版工具和摘要设置，仅允许保存草稿", () => {
  const tools = renderToStaticMarkup(
    createElement(ComposerTools, {
      active: [],
      canImport: false,
      canUndo: false,
      canRedo: false,
      textOnly: true,
    }),
  );
  assert.match(tools, /aria-label="正文格式"/);
  assert.match(tools, /aria-label="图片"[^>]*disabled/);
  const panel = renderToStaticMarkup(
    createElement(PublishPanel, {
      draft,
      textOnly: true,
      editorial: createElement("button", {}, "保存草稿"),
      member: { name: draft.author },
      articleRole: "admin",
      excerpt: draft.summary,
      submitLabel: "直接发布",
    }),
  );
  for (const label of ["稿件设置", "摘要", "保存草稿"])
    assert.ok(panel.includes(label));
  assert.doesNotMatch(
    panel,
    /内容分类|上传封面|选择封面|提交审核|直接发布|发布到|个人主页/,
  );
});

function render(publish, overrides = {}) {
  return renderToStaticMarkup(
    createElement(ArticlePreview, {
      ...draft,
      byline: "前线采编",
      open: true,
      publish,
      compact: false,
      count: 12,
      minutes: 1,
      focusIndex: null,
      paragraph: 0,
      ...overrides,
    }),
  );
}

test("岗位文字稿显示手机正文和对应栏目卡片，按文字处理模型返回的 HTML", () => {
  const fields = {
    author: "前线选题",
    byline: "文字草稿",
    body: draft.body + "\n\n<script>example()</script>",
  };
  const html = render(false, fields);
  assert.match(html, /手机正文/);
  assert.match(html, /文字草稿/);
  assert.match(html, /前线选题/);
  assert.match(html, /<h2[^>]*>连续对话/);
  assert.doesNotMatch(html, /<script>|玩家投稿|前线采编/);
  assert.match(render(true, fields), /前线列表/);
  assert.match(render(true, { ...fields, section: "literacy" }), /基地卡片/);
  assert.match(render(true, { ...fields, listLabel: "装备卡片" }), /装备卡片/);
});

test("采编预览沿用前线列表与手机正文格式，保留采编署名和真实正文层级", () => {
  const body = render(false);
  assert.match(body, /手机正文/);
  assert.match(body, /<h2[^>]*>连续对话/);
  assert.match(body, /内置前线采编/);
  assert.doesNotMatch(body, /玩家投稿/);
  const list = render(true);
  assert.match(list, /前线列表/);
  assert.match(list, /离线语音识别测试/);
  assert.match(list, /语音识别体验/);
});
