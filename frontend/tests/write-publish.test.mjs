import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

const { PublishPanel } = await tsImport(
  "../src/pages/write/PublishPanel.tsx",
  import.meta.url,
);
const { editSourceFor } = await tsImport(
  "../src/pages/write/useDrafts.ts",
  import.meta.url,
);
const { articleStats } = await tsImport(
  "@aidapass/shared/articleLimits",
  import.meta.url,
);
const { publicationMode, articlePath, inReview, hasPublicCopy } =
  await tsImport("../src/pages/site/articlePolicy.ts", import.meta.url);

function panel(settings = {}, props = {}) {
  return renderToStaticMarkup(
    createElement(PublishPanel, {
      draft: {
        section: "literacy",
        title: "整理新桌面",
        body: "正文内容",
        summary: "",
        cover: null,
        tag: "经验分享",
        author: "测试玩家",
        ...settings,
      },
      member: { name: "测试玩家" },
      excerpt: "正文内容",
      editing: false,
      saveDraft: false,
      busy: false,
      consent: false,
      submitLabel: "发布到基地",
      ...props,
    }),
  );
}

test("guests can back up local text and sign in, without upload or publish controls", () => {
  const html = panel({}, { member: undefined });
  assert.match(html, /登录后投稿/);
  assert.match(html, /导出 Markdown/);
  assert.match(html, /href="\/login.html\?next=\/write\/literacy"/);
  assert.doesNotMatch(
    html,
    /可见范围|允许评论|发布到|wc-author|上传封面|write-consent/,
  );
});

test("review expectations follow the destination section, verified role and visibility", () => {
  const news = { section: "news", tag: "新鲜科技" };
  for (const articleRole of ["author", "creator", "reviewer"]) {
    assert.equal(publicationMode("news", articleRole), "review");
    assert.match(panel(news, { articleRole }), /审核通过后公开/);
    assert.match(
      panel(news, { articleRole, hasPublishedVersion: true }),
      /原版仍可见/,
    );
    assert.doesNotMatch(
      panel({ ...news, visibility: "private" }, { articleRole }),
      /审核通过后/,
    );
    assert.equal(publicationMode("literacy", articleRole), "direct");
    assert.match(panel({}, { articleRole }), /发布后所有人可见/);
  }
  for (const section of ["news", "literacy"]) {
    assert.equal(publicationMode(section, "admin"), "direct");
    for (const articleRole of ["agent-writer", "agent-reviewer"]) {
      assert.equal(publicationMode(section, articleRole), "blocked");
      assert.match(panel({ section }, { articleRole }), /不能向此栏目投稿/);
    }
  }
  assert.match(panel(news, { articleRole: "admin" }), /发布后所有人可见/);
  assert.match(
    panel(news, { reviewNote: "来源需补齐", setSaveDraft: () => {} }),
    /退回原因.*来源需补齐.*重新送审/,
  );
});

test("unpublished revisions route to owner progress while the existing public page stays readable", () => {
  const row = { id: "42", section: "news" };
  for (const state of ["pending", "rejected"]) {
    const proposal = { ...row, state };
    assert.ok(inReview(proposal));
    assert.equal(articlePath(proposal), "/profile");
    assert.equal(hasPublicCopy(proposal), false);
    assert.equal(
      hasPublicCopy({ ...proposal, hasPublishedVersion: true }),
      true,
    );
  }
  assert.equal(articlePath({ ...row, state: "published" }), "/news/42");
  assert.equal(articlePath({ ...row, state: "private" }), "/mine/42");
  assert.equal(articlePath({ ...row, state: "trashed" }), "/profile?tab=trash");
  assert.equal(articlePath({ ...row, state: "draft" }), "/profile?tab=drafts");
});

test("Members can adjust visibility and comments when creating or editing", () => {
  const fresh = panel();
  assert.match(fresh, /aria-pressed="true">公开/);
  assert.match(fresh, /wc-comments" role="switch" aria-checked="true"/);
  assert.doesNotMatch(fresh, /游客投稿|仅保存草稿/);
  const privateEdit = panel(
    { visibility: "private", commentsEnabled: false },
    { editing: true, submitLabel: "保存修改" },
  );
  assert.match(privateEdit, /aria-pressed="true">仅自己可见/);
  assert.match(privateEdit, /wc-comments" role="switch" aria-checked="false"/);
  assert.match(
    privateEdit,
    /其他公开稿件共用的图片仍可见，已下载或缓存的副本无法收回/,
  );
  assert.match(privateEdit, /保存修改/);
  assert.doesNotMatch(privateEdit, /id="wc-author"|发布后所有人可见/);
});

test("Withdrawn posts can stay in drafts or be republished", () => {
  for (const saveDraft of [false, true]) {
    const html = panel(
      {},
      {
        editing: true,
        setSaveDraft: () => {},
        saveDraft,
        submitLabel: saveDraft ? "保存草稿" : "重新发布",
      },
    );
    assert.match(
      html,
      saveDraft
        ? /aria-pressed="true">仅保存草稿/
        : /aria-pressed="true">重新发布/,
    );
    if (saveDraft) {
      assert.match(html, /保存到个人主页的草稿中/);
      assert.doesNotMatch(html, /发布后所有人可见/);
    }
  }
});

test("Automatic summaries follow body edits, and title edits only affect a title fallback", () => {
  const body = "## 旧标题\n\n" + "一段有格式的**正文**。".repeat(16);
  const original = {
    id: "post",
    version: 1,
    updatedAt: "2026-12-15T01:00:00.000Z",
    title: "旧标题",
    body,
    summary: articleStats(body).excerpt,
    section: "literacy",
    tag: "经验分享",
    author: "测试玩家",
  };
  const source = editSourceFor(original);
  assert.equal(source.summary, "");
  const after = (source, edits) => {
    const draft = { ...source, ...edits };
    return panel(draft, {
      editing: true,
      submitLabel: "保存修改",
      excerpt: articleStats(draft.body).excerpt || draft.title,
    });
  };
  const changed = after(source, { body: "新的正文" });
  assert.match(changed, /class="wp-follow" role="switch" aria-checked="true"/);
  assert.match(changed, /id="wc-summary"[^>]*>新的正文<\/textarea>/);
  assert.ok(after(source, { title: "新标题" }).includes(original.summary));
  const imageOnly = editSourceFor({
    ...original,
    body: "![照片](/api/uploads/example.png)",
    summary: original.title,
  });
  assert.match(
    after(imageOnly, { title: "新标题" }),
    /id="wc-summary"[^>]*>新标题<\/textarea>/,
  );
  const manual = editSourceFor({ ...original, summary: "手填介绍" });
  for (const edits of [{ title: "新标题" }, { body: "新的正文" }]) {
    const html = after(manual, edits);
    assert.match(html, /class="wp-follow" role="switch" aria-checked="false"/);
    assert.match(html, /id="wc-summary"[^>]*>手填介绍<\/textarea>/);
  }
});
