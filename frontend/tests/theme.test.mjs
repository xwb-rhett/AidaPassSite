import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../public/assets/theme.js", import.meta.url),
  "utf8",
);

function load({ saved, dark = false, blocked = false } = {}) {
  const root = { dataset: {}, style: {} };
  const meta = {};
  const storage = new Map([["aidapass.theme", saved]]);
  const media = new EventTarget();
  media.matches = dark;
  const window = new EventTarget();
  window.matchMedia = (query) => {
    assert.equal(query, "(prefers-color-scheme: dark)");
    return media;
  };
  runInNewContext(source, {
    window,
    document: { documentElement: root, querySelector: () => meta },
    get localStorage() {
      if (blocked) throw new Error("Storage unavailable");
      return {
        getItem: storage.get.bind(storage),
        setItem: storage.set.bind(storage),
      };
    },
  });
  return {
    root,
    meta,
    storage,
    theme: window.aidaTheme,
    system(value) {
      media.matches = value;
      media.dispatchEvent(new Event("change"));
    },
    sync(key) {
      window.dispatchEvent(Object.assign(new Event("storage"), { key }));
    },
  };
}

test("first paint respects the saved appearance and follows system changes only in auto", () => {
  const { root, theme, system, storage, meta } = load({ saved: "dark" });
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.style.colorScheme, "dark");
  assert.equal(meta.content, "#10141b");
  theme.set("light");
  system(true);
  assert.equal(root.dataset.theme, "light");
  assert.equal(storage.get("aidapass.theme"), "light");
  theme.set("system");
  assert.equal(root.dataset.theme, "dark");
  system(false);
  assert.equal(root.dataset.theme, "light");
});

test("other tabs, storage clearing and invalid preferences update the picker", () => {
  const { root, storage, sync, theme } = load({ saved: "invalid", dark: true });
  assert.equal(root.dataset.themeMode, "system");
  assert.equal(root.dataset.theme, "dark");
  const changes = [];
  const unsubscribe = theme.subscribe(() =>
    changes.push(root.dataset.themeMode),
  );
  storage.set("aidapass.theme", "light");
  sync("another.key");
  sync("aidapass.theme");
  assert.equal(root.dataset.theme, "light");
  storage.clear();
  sync(null);
  assert.equal(root.dataset.theme, "dark");
  unsubscribe();
  theme.set("dark");
  assert.deepEqual(changes, ["light", "system"]);
});

test("switching still works for this page with local storage blocked", () => {
  const { root, theme } = load({ blocked: true });
  assert.equal(root.dataset.theme, "light");
  theme.set("dark");
  assert.equal(root.dataset.theme, "dark");
});
