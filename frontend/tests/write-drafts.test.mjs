import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { DraftBook, draftHref, listProfileDrafts } = await tsImport(
  "../src/pages/write/useDrafts.ts",
  import.meta.url,
);
const { clearArticleEdits } = await tsImport(
  "../src/pages/write/articleEdits.ts",
  import.meta.url,
);
const prefix = "aidapass:article-draft:";
const original = {
  title: "录音和笔记",
  section: "literacy",
  body: "第一份稿件",
  cover: null,
  tag: "经验分享",
  summary: "",
  author: "玩家",
  updatedAt: 124,
};

class TestStorage {
  data = new Map();
  get length() {
    return this.data.size;
  }
  key(i) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(key) {
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    this.data.set(key, value);
  }
  removeItem(key) {
    this.data.delete(key);
  }
}

const descriptors = new Map(
  ["localStorage", "sessionStorage"].map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ]),
);
function useBrowser(browser = {}) {
  for (const key of descriptors.keys())
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: browser[key] ?? new TestStorage(),
    });
}
beforeEach(() => useBrowser());
afterEach(() => {
  for (const [key, desc] of descriptors) {
    if (desc) Object.defineProperty(globalThis, key, desc);
    else delete globalThis[key];
  }
});

test("Opening a legacy draft leaves other sections untouched, including after a destination change", () => {
  localStorage.setItem(prefix + "literacy", JSON.stringify(original));
  const news = JSON.stringify({
    ...original,
    section: "news",
    tag: "AI 动态",
    title: "已有资讯",
  });
  localStorage.setItem(prefix + "news", news);
  const book = new DraftBook("literacy");
  assert.equal(book.init().body, original.body);
  book.write({ ...original, section: "news", tag: "AI 动态" });
  assert.equal(localStorage.getItem(prefix + "news"), news);
  assert.equal(new DraftBook("literacy").init().section, "news");
  assert.equal(new DraftBook("news").init().title, "已有资讯");
  book.activate(null);
  book.write({ ...original, body: "第二篇" });
  assert.equal(book.items.length, 3);
  assert.equal(new DraftBook("literacy").init().body, "第二篇");
});

test("Guest and member drafts and open-document pointers stay separate", () => {
  localStorage.setItem(prefix + "literacy", JSON.stringify(original));
  const first = new DraftBook("literacy", "member");
  const second = new DraftBook("literacy", "member:two");
  assert.equal(first.init(), null);
  first.write({ ...original, title: "第一位用户" });
  assert.equal(second.init(), null);
  second.write({ ...original, title: "第二位用户" });
  assert.deepEqual(
    listProfileDrafts("member").map((d) => d.title),
    ["第一位用户"],
  );
  assert.deepEqual(
    listProfileDrafts("member:two").map((d) => d.title),
    ["第二位用户"],
  );
  assert.deepEqual(listProfileDrafts(""), []);
  assert.equal(first.init(second.current.id), null);
  assert.equal(new DraftBook("literacy", "member").init(), null);
  assert.equal(
    new DraftBook("literacy", "member:two").init().title,
    "第二位用户",
  );
  assert.equal(new DraftBook("literacy").init().title, original.title);
});

test("a draft link and the same login do not transfer local drafts between browsers", () => {
  const originalBrowser = { localStorage, sessionStorage };
  const first = new DraftBook("literacy", "member");
  first.write(original);
  const id = first.current.id;
  useBrowser();
  const second = new DraftBook("literacy", "member");
  assert.equal(second.init(id), null);
  assert.deepEqual(listProfileDrafts("member"), []);
  second.write({ ...original, title: "另一个浏览器" });
  assert.deepEqual(
    listProfileDrafts("member").map((d) => d.title),
    ["另一个浏览器"],
  );
  useBrowser(originalBrowser);
  assert.equal(new DraftBook("literacy", "member").init().body, original.body);
  assert.equal(listProfileDrafts("member")[0].title, original.title);
});

test("Profile links reopen the selected draft after changing its destination and starting another", () => {
  const book = new DraftBook("literacy", "member");
  book.write(original);
  book.write({ ...original, section: "news", tag: "AI 动态" });
  const url = new URL(draftHref(book.current), "https://example.test");
  assert.equal(url.pathname, "/write/literacy");
  assert.equal(book.init(""), null);
  book.write({ ...original, title: "新稿件" });
  assert.equal(listProfileDrafts("member").length, 2);
  const reopened = new DraftBook("literacy", "member");
  assert.equal(reopened.init().title, "新稿件");
  const selected = reopened.init(url.searchParams.get("draft"));
  assert.equal(selected.title, original.title);
  assert.equal(selected.section, "news");
  assert.equal(new DraftBook("literacy", "member").init().id, selected.id);
});

test("Stale tabs write a separate draft, and publishing never removes a newer revision", () => {
  const first = new DraftBook("literacy");
  first.write(original);
  const second = new DraftBook("literacy");
  const stale = second.init();
  first.write({ ...original, body: "窗口 A" });
  assert.equal(second.remove(stale), false);
  second.write({ ...original, body: "窗口 B" });
  assert.equal(second.forked, true);
  first.refresh();
  assert.deepEqual(first.items.map((i) => i.body).sort(), ["窗口 A", "窗口 B"]);
  first.published = true;
  assert.ok(first.remove(first.current));
  first.write(original);
  first.refresh();
  assert.deepEqual(
    first.items.map((i) => i.body),
    ["窗口 B"],
  );
});

test("Version history is bounded, and a restored version can be undone", () => {
  const book = new DraftBook("literacy");
  for (let i = 0; i < 20; i++)
    book.write({ ...original, body: String(i) }, true);
  assert.equal(book.current.history.length, 12);
  assert.equal(book.current.history[0].body, "18");
  assert.ok(book.current.history.every((v) => !("history" in v)));
  book.write(book.current.history[0], true);
  const restored = new DraftBook("literacy").init();
  assert.equal(restored.body, "18");
  assert.equal(restored.history[0].body, "19");
});

test("An edit can only resume for the same member, post and server version", () => {
  const local = new DraftBook("literacy", "member");
  local.write({ ...original, title: "未发布稿件" });
  const source = {
    ...original,
    id: "post-1",
    version: 7,
    visibility: "private",
    commentsEnabled: false,
  };
  const edit = new DraftBook("literacy", "member", source);
  assert.throws(() => new DraftBook("literacy", null, source), /请登录/);
  assert.equal(edit.init(local.current.id), null);
  edit.write(source);
  assert.equal(edit.current, null);
  edit.write({
    ...source,
    section: "news",
    tag: "AI 动态",
    body: "未提交的修改",
  });
  const reopened = new DraftBook("literacy", "member", source);
  const restored = reopened.init(local.current.id);
  assert.equal(restored.body, "未提交的修改");
  assert.equal(restored.section, "news");
  assert.equal(restored.visibility, "private");
  assert.equal(restored.commentsEnabled, false);
  assert.equal(restored.history[0].body, original.body);
  assert.ok(!("id" in restored.history[0]));
  assert.equal(new DraftBook("literacy", "other", source).init(), null);
  assert.equal(
    new DraftBook("literacy", "member", { ...source, id: "post-2" }).init(),
    null,
  );
  const newer = new DraftBook("literacy", "member", { ...source, version: 8 });
  assert.equal(newer.init(), null);
  assert.deepEqual(
    newer.earlier.map((d) => d.body),
    ["未提交的修改"],
  );
  assert.deepEqual(
    listProfileDrafts("member").map((d) => d.title),
    ["未发布稿件"],
  );
  reopened.published = true;
  assert.ok(reopened.remove(restored));
  assert.equal(new DraftBook("literacy", "member", source).init(), null);
  assert.equal(new DraftBook("literacy", "member").init().id, local.current.id);
});

test("Permanent deletion clears only this member's edit copies and tab pointers for the chosen post", () => {
  const book = (userId, id, version = 1) =>
    new DraftBook("literacy", userId, { ...original, id, version });
  const copies = [
    book("a", "post"),
    book("a", "post", 2),
    book("a", "post-1"),
    book("b", "post"),
    new DraftBook("literacy", "a"),
  ];
  for (const copy of copies) copy.write({ ...original, body: "未提交的正文" });
  clearArticleEdits("a", "post");
  assert.equal(sessionStorage.length, 3);
  assert.equal(localStorage.length, 3);
  const latest = book("a", "post", 2);
  assert.equal(latest.init(), null);
  assert.deepEqual(latest.earlier, []);
  for (const remaining of copies.slice(2))
    assert.equal(remaining.init().body, "未提交的正文");
});

test("Visibility and comments can change independently, persist and be restored", () => {
  const book = new DraftBook("literacy", "member");
  book.write(original);
  book.write({ ...original, visibility: "private" }, true);
  book.write(
    { ...original, visibility: "private", commentsEnabled: false },
    true,
  );
  const reopened = new DraftBook("literacy", "member");
  const restored = reopened.init();
  assert.equal(restored.commentsEnabled, false);
  assert.equal(restored.visibility, "private");
  assert.equal(restored.history[0].commentsEnabled, true);
  assert.equal(restored.history[0].visibility, "private");
  assert.equal(restored.history[1].visibility, "public");
  reopened.write(restored.history[1], true);
  assert.equal(reopened.current.visibility, "public");
  assert.equal(reopened.current.commentsEnabled, true);
});

test("A failed write never advances the in-memory saved version or removes the previous one", () => {
  const book = new DraftBook("literacy");
  book.write(original);
  const saved = book.current;
  localStorage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  const key = book.requestKey("unchanged");
  const reopened = new DraftBook("literacy");
  reopened.init();
  assert.equal(reopened.requestKey("unchanged"), key);
  assert.throws(
    () => book.write({ ...original, body: "未保存的改动" }),
    /QuotaExceededError/,
  );
  assert.equal(book.current, saved);
  assert.equal(new DraftBook("literacy").init().body, original.body);
});

test("An unchanged publish uses the same retry key across tabs and reloads", () => {
  const book = new DraftBook("literacy");
  book.write(original);
  const tab = new DraftBook("literacy");
  tab.init();
  const payload = JSON.stringify(original);
  const id = book.requestKey(payload);
  assert.equal(book.requestKey(payload), id);
  assert.equal(tab.requestKey(payload), id);
  const reopened = new DraftBook("literacy");
  reopened.init();
  assert.equal(reopened.requestKey(payload), id);
  assert.notEqual(
    reopened.requestKey(JSON.stringify({ ...original, body: "修订" })),
    id,
  );
});
