import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { observeProfile } = await tsImport(
  "../src/pages/profile/observeProfile.ts",
  import.meta.url,
);
const { changeManagedArticle, getPublicProfile } = await tsImport(
  "../src/shared/api/profile.ts",
  import.meta.url,
);

function browser(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout,
    clearTimeout,
  });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  return {
    focus: () => window.dispatchEvent(new Event("focus")),
    hide(hidden) {
      document.hidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    tick: (ms) => t.mock.timers.tick(ms),
  };
}

test("public profiles and submission progress refresh only while visible, once when focus returns", (t) => {
  const { focus, hide, tick } = browser(t);
  let count = 0;
  const stop = observeProfile(() => count++, true);
  tick(30_000);
  assert.equal(count, 1);
  hide(true);
  focus();
  tick(90_000);
  assert.equal(count, 1);
  hide(false);
  focus();
  focus();
  tick(200);
  assert.equal(count, 2);
  tick(30_000);
  assert.equal(count, 3);
  focus();
  stop();
  focus();
  hide(false);
  tick(60_000);
  assert.equal(count, 3);
});

test("an author without pending articles still rechecks on focus without polling", (t) => {
  const { focus, tick } = browser(t);
  let count = 0;
  const stop = observeProfile(() => count++, false);
  tick(90_000);
  assert.equal(count, 0);
  focus();
  tick(30_000);
  assert.equal(count, 1);
  stop();
});

test("refreshing a public profile only reads published data and clears a withdrawn pinned item", async (t) => {
  const pinned = { id: "one", title: "已发布的原版", section: "literacy" };
  const pages = [
    { profile: { id: "writer", pinnedId: "one" }, articles: [pinned] },
    { profile: { id: "writer", pinnedId: null }, articles: [] },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/profiles/writer");
    assert.equal(init.headers["X-AidaPass-Account"], undefined);
    return Response.json(pages.shift());
  });
  const first = await getPublicProfile("writer");
  assert.deepEqual(first.articles, [pinned]);
  const after = await getPublicProfile(first.profile.id);
  assert.deepEqual(after.articles, []);
  assert.equal(after.profile.pinnedId, null);
  assert.equal(after.managed, undefined);
});

test("withdraw, restore, resubmit and cross-section edits never replay a stale version", async (t) => {
  browser(t);
  const calls = [];
  let notifications = 0;
  window.addEventListener("aidapass:articles-changed", () => notifications++);
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/profile/articles/item%2F42");
    assert.equal(init.method, "PATCH");
    assert.equal(init.headers["X-AidaPass-Account"], "author");
    calls.push(JSON.parse(init.body));
    return Response.json({ error: "版本已变化" }, { status: 409 });
  });
  const actions = [
    { action: "withdraw", version: 2 },
    { action: "restore", version: 3 },
    { action: "republish", version: 4 },
    {
      action: "edit",
      version: 5,
      section: "news",
      title: "改稿",
      body: "正文",
      tag: "行业快讯",
      cover: null,
      summary: "摘要",
      consent: true,
    },
  ];
  for (const action of actions) {
    await assert.rejects(changeManagedArticle("author", "item/42", action), {
      status: 409,
    });
  }
  assert.deepEqual(calls, actions);
  assert.equal(notifications, 0);
});
