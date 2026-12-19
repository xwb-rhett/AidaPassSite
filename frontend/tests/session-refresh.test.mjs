import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { tsImport } from "tsx/esm/api";

const { memberApi } = await tsImport(
  "../src/shared/api/profile.ts",
  import.meta.url,
);
const { authorImages } = await tsImport(
  "../src/shared/components/UploadImage.tsx",
  import.meta.url,
);
const { accountRequest } = await tsImport(
  "../src/shared/auth/session.ts",
  import.meta.url,
);
const { signOutAccount } = await tsImport(
  "../src/shared/auth/signOut.ts",
  import.meta.url,
);

function mockLogin(t, response = 200) {
  globalThis.window = new EventTarget();
  globalThis.location = { origin: "https://example.test" };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.location;
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers.Authorization, undefined);
    assert.equal(init.credentials, "same-origin");
    calls.push({
      url,
      method: init.method,
      body: init.body,
      account: init.headers["X-AidaPass-Account"],
    });
    if (typeof response === "function") return response(init);
    if (response !== 200)
      return Response.json({ error: "test response" }, { status: response });
    if (url.startsWith("/api/uploads/"))
      return new Response("fixture", {
        headers: { "Content-Type": "image/png" },
      });
    return Response.json({ ok: true });
  });
  return calls;
}

test("a rejected cookie invalidates only the requesting member and never replays a publication", async (t) => {
  const calls = mockLogin(t, 401);
  const rejected = [];
  window.addEventListener("aidapass:session-rejected", (event) =>
    rejected.push(event.detail),
  );
  const body = JSON.stringify({ idempotencyKey: "original" });
  await assert.rejects(
    memberApi("one A", "/articles", { method: "POST", body }),
    { status: 401 },
  );
  assert.deepEqual(calls, [
    { url: "/api/articles", method: "POST", body, account: "one%20A" },
  ]);
  assert.deepEqual(rejected, ["one A"]);
});

test("no retries on profile outages and no background logout", async (t) => {
  const calls = mockLogin(t, 503);
  const rejected = [];
  window.addEventListener("aidapass:session-rejected", (event) =>
    rejected.push(event.detail),
  );
  await assert.rejects(memberApi("one", "/profile/card"), { status: 503 });
  assert.equal(calls.length, 1);
  assert.deepEqual(rejected, []);
});

test("MFA, device revocation and sign-out all bind to the displayed member", async (t) => {
  const calls = mockLogin(t);
  await accountRequest("one", "mfa/setup", "POST", { password: "fixture" });
  await accountRequest("one", "mfa/confirm", "POST", { code: "001233" });
  await accountRequest("one", "sessions");
  await accountRequest("one", "sessions/abc", "DELETE");
  await signOutAccount("one");
  assert.equal(calls[2].body, undefined);
  assert.equal(calls[3].body, "{}");
  assert.equal(calls[4].body, "{}");
  assert.deepEqual(
    calls.map(({ url, method, account }) => [url, method, account]),
    [
      ["/api/auth/mfa/setup", "POST", "one"],
      ["/api/auth/mfa/confirm", "POST", "one"],
      ["/api/auth/sessions", "GET", "one"],
      ["/api/auth/sessions/abc", "DELETE", "one"],
      ["/api/auth/logout", "POST", "one"],
    ],
  );
  await assert.rejects(accountRequest("", "sessions"), { status: 401 });
  assert.equal(calls.length, 5);
});

test("author previews send credentials only to canonical upload paths and dispose temporary URLs", async (t) => {
  const calls = mockLogin(t);
  const images = authorImages("one");
  const path = "/api/uploads/" + "a".repeat(32) + ".png";
  for (const src of [
    "/assets/products/example.jpg",
    "https://example.test" + path,
    "//example.test" + path,
    path + "?other=1",
    "/api/uploads/../profile",
    "blob:local-preview",
  ]) {
    assert.equal(await images.read(src), src);
  }
  assert.equal(calls.length, 0);
  const [first, second] = await Promise.all([
    images.read(path),
    images.read(path),
  ]);
  assert.equal(first, second);
  assert.equal(resolveObjectURL(first).type, "image/png");
  assert.deepEqual(
    calls.map(({ url, account }) => [url, account]),
    [[path, "one"]],
  );
  images.dispose();
  assert.equal(resolveObjectURL(first), undefined);
  assert.equal(await images.read(path), "data:,");
  assert.equal(calls.length, 1);

  const next = authorImages("two");
  t.after(() => next.dispose());
  const fresh = await next.read(path);
  assert.notEqual(fresh, first);
  assert.equal(resolveObjectURL(fresh).type, "image/png");
  assert.equal(calls[1].account, "two");
});

test("discarded image requests cannot reject the current session, but an active 401 does", async (t) => {
  const late = Promise.withResolvers();
  let request;
  mockLogin(t, (init) => {
    request = init;
    return late.promise;
  });
  const rejected = [];
  window.addEventListener("aidapass:session-rejected", (event) =>
    rejected.push(event.detail),
  );
  const path = "/api/uploads/" + "b".repeat(32) + ".jpg";
  const previous = authorImages("one");
  const pending = previous.read(path);
  previous.dispose();
  late.resolve(new Response(null, { status: 401 }));
  assert.equal(await pending, "data:,");
  assert.deepEqual(rejected, []);
  assert.equal(request.signal.aborted, true);
  assert.equal(request.cache, "no-store");
  assert.equal(request.redirect, "error");

  const active = authorImages("one");
  t.after(() => active.dispose());
  assert.equal(await active.read(path), "data:,");
  assert.deepEqual(rejected, ["one"]);
});

test("a timed-out private preview can retry without cancelling other images", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stalled = Promise.withResolvers();
  const calls = mockLogin(t, (init) => {
    if (calls.length === 1) {
      init.signal.addEventListener("abort", () =>
        stalled.reject(init.signal.reason),
      );
      return stalled.promise;
    }
    return new Response("fixture", {
      headers: { "Content-Type": "image/png" },
    });
  });
  const images = authorImages("one");
  t.after(() => images.dispose());
  const path = "/api/uploads/" + "d".repeat(32) + ".png";
  const pending = images.read(path);
  const other = await images.read("/api/uploads/" + "e".repeat(32) + ".png");
  t.mock.timers.tick(15000);
  assert.equal(await pending, "data:,");
  assert.equal(resolveObjectURL(await images.read(path)).type, "image/png");
  assert.equal(resolveObjectURL(other).type, "image/png");
  assert.equal(calls.length, 3);
});

test("switching away while an image body is loading creates no temporary URL", async (t) => {
  const loading = Promise.withResolvers();
  const body = Promise.withResolvers();
  const create = t.mock.method(URL, "createObjectURL");
  mockLogin(t, () => ({
    ok: true,
    headers: new Headers({ "Content-Type": "image/png" }),
    blob() {
      loading.resolve();
      return body.promise;
    },
  }));
  const images = authorImages("one");
  const pending = images.read("/api/uploads/" + "c".repeat(32) + ".png");
  await loading.promise;
  images.dispose();
  body.resolve(new Blob(["fixture"], { type: "image/png" }));
  assert.equal(await pending, "data:,");
  assert.equal(create.mock.callCount(), 0);
});
