import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { savePrivateAvatar } = await tsImport(
  "../src/pages/account/PrivateAvatar.tsx",
  import.meta.url,
);
const { accountAvatar } = await tsImport(
  "../src/shared/components/AvatarButton.tsx",
  import.meta.url,
);

test("restoring defaults previews the same public photo the header will use", () => {
  const account = {
    user: { id: "one" },
    profile: { avatarColor: "#1D4ED8" },
    avatarUrl: "private",
  };
  const card = { nickname: "阿远", avatar: "public", avatarColor: "#0F172A" };
  assert.equal(accountAvatar(account, card).image, "private");
  const reset = accountAvatar(account, card, { color: null });
  assert.deepEqual(reset, { initial: "阿", color: "#0F172A", image: "public" });
  assert.deepEqual(
    reset,
    accountAvatar({ ...account, profile: null, avatarUrl: null }, card),
  );
});

test("a private color hides the public photo while following nickname changes", () => {
  const account = {
    user: { id: "one", email: "sample@example.com" },
    profile: { avatarColor: "#1D4ED8" },
  };
  const card = { nickname: "海风", avatar: "public" };
  const actual = accountAvatar(account, card);
  assert.deepEqual(actual, { initial: "海", color: "#1D4ED8", image: null });
  assert.deepEqual(
    actual,
    accountAvatar({ ...account, avatarUrl: "private" }, card, {
      color: "#1D4ED8",
    }),
  );
  assert.equal(
    accountAvatar(account, { ...card, nickname: "云端" }).initial,
    "云",
  );
  assert.equal(accountAvatar(account).initial, "S");
});

function setup(t) {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
  });
  globalThis.window = new EventTarget();
  t.after(() => {
    delete globalThis.window;
    delete globalThis.localStorage;
    if (original) Object.defineProperty(globalThis, "localStorage", original);
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/auth/session");
    return Response.json({ user: { id: "one" } });
  });
  return data;
}

test("a private color and reset use the confirmed member key and leave other accounts untouched", async (t) => {
  const data = setup(t);
  const key = "aidapass:member:one:private-avatar";
  const other = "aidapass:member:two:private-avatar";
  data.set(other, "#0F172A");
  await savePrivateAvatar("one", "#1D4ED8", () => true);
  assert.equal(data.get(key), "#1D4ED8");
  await savePrivateAvatar("one", null, () => true);
  assert.equal(data.has(key), false);
  assert.equal(data.get(other), "#0F172A");
});

test("a switch, invalid image or closed private avatar editor never writes to local storage", async (t) => {
  const data = setup(t);
  await assert.rejects(savePrivateAvatar("two", "#1D4ED8", () => true));
  await assert.rejects(savePrivateAvatar("one", "#1D4ED8", () => false));
  await assert.rejects(
    savePrivateAvatar("one", "https://example.test/fake", () => true),
  );
  await assert.rejects(
    savePrivateAvatar(
      "one",
      new File(["x"], "fake.svg", { type: "image/svg+xml" }),
      () => true,
    ),
  );
  assert.equal(data.size, 0);
});

test("a private photo is stored on this browser only, without submitting it to the upload service", async (t) => {
  const data = setup(t);
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = "data:" + file.type + ";base64,dGVzdA==";
      this.onload();
    }
  };
  t.after(() => {
    delete globalThis.FileReader;
  });
  await savePrivateAvatar(
    "one",
    new File(["test"], "test.png", { type: "image/png" }),
    () => true,
  );
  assert.equal(
    data.get("aidapass:member:one:private-avatar"),
    "data:image/png;base64,dGVzdA==",
  );
  assert.equal(fetch.mock.callCount(), 1);
});
