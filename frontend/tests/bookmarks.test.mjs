import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";

// Replace only the account and site context, plus React's missing server snapshot.
async function loadBookmarks() {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const parent = context.parentURL?.split("?")[0];
      const article = parent?.endsWith("/articleBookmarks.ts");
      if (
        (article && specifier === "react") ||
        ((article || parent?.endsWith("/GearBookmark.tsx")) &&
          /\/(App|useCloudUser)(\.tsx?)?$/.test(specifier))
      ) {
        return {
          url: new URL("./bookmark-fixture.mjs", import.meta.url).href,
          shortCircuit: true,
        };
      }
      return next(specifier, context);
    },
  });
  try {
    const { useArticleBookmarks } = await tsImport(
      "../src/shared/auth/articleBookmarks.ts",
      import.meta.url,
    );
    const { useGearBookmarks } = await tsImport(
      "../src/pages/gear/GearBookmark.tsx",
      import.meta.url,
    );
    return { useArticleBookmarks, useGearBookmarks };
  } finally {
    hooks.deregister();
  }
}
const { useArticleBookmarks, useGearBookmarks } = await loadBookmarks();

for (const key of ["window", "localStorage"]) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else delete globalThis[key];
  });
}

class Storage {
  getItem(key) {
    return this[key] ?? null;
  }
  setItem(key, value) {
    this[key] = value;
  }
  removeItem(key) {
    delete this[key];
  }
}

function view(storage, id, ready = true, issue) {
  globalThis.window = new EventTarget();
  window.identity = { ready, user: id ? { id } : null, issue };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  let current;
  function Snapshot() {
    current = { articles: useArticleBookmarks(), gear: useGearBookmarks() };
    return null;
  }
  renderToStaticMarkup(createElement(Snapshot));
  return current;
}

const article = {
  id: "example",
  section: "news",
  title: "测试资讯",
  tag: "AI 动态",
  author: "同名作者",
  summary: "摘要",
  body: "未收藏的全文",
  cover: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

test("article bookmarks require login and stay separate across members and browsers", () => {
  const local = new Storage(),
    other = new Storage();
  const saved = (id) => view(local, id).articles;
  saved(null).toggle(article);
  view(local, "one", false).articles.toggle(article);
  assert.deepEqual(Object.keys(local), []);
  saved("one").toggle(article);
  assert.equal(saved("one").items[0].title, article.title);
  assert.ok(!("body" in saved("one").items[0]));
  assert.deepEqual(view(local, "one", false).articles.items, []);
  assert.deepEqual(saved(null).items, []);
  assert.deepEqual(saved("one:two").items, []);
  assert.deepEqual(view(other, "one").articles.items, []);
  saved("one:two").toggle({ ...article, title: "第二个账号" });
  saved("one").toggle(article);
  assert.deepEqual(saved("one").items, []);
  assert.equal(saved("one:two").items[0].title, "第二个账号");
});

test("gear bookmarks keep independent guest and member selections on each browser", () => {
  const local = new Storage(),
    other = new Storage();
  const gear = (id) => view(local, id).gear;
  view(local, null, false).gear.toggle("pending");
  gear(null).toggle("guest");
  const expired = view(local, null, true, "登录状态已失效").gear;
  assert.equal(expired.saved.size, 0);
  expired.toggle("expired");
  assert.equal(gear("one").saved.size, 0);
  gear("one").toggle("z1");
  assert.equal(view(local, "one", false).gear.saved.size, 0);
  assert.equal(gear("one:two").saved.size, 0);
  gear("one:two").toggle("z1");
  assert.equal(view(other, "one").gear.saved.size, 0);
  assert.deepEqual([...gear(null).saved], ["guest"]);
  gear("one").toggle("z1");
  assert.equal(gear("one").saved.size, 0);
  assert.deepEqual([...gear("one:two").saved], ["z1"]);
  assert.deepEqual([...gear(null).saved], ["guest"]);
});
