import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountChange,
  authRequest,
  destinationFor,
  mailLink,
  notifyAccountChange,
} from "../public/auth.js";

test("login returns only to supported site routes or the local desktop preview", () => {
  const origin = "https://example.org";
  for (const page of ["profile", "account", "operations", "ability"]) {
    assert.equal(destinationFor(page, origin), "/" + page);
  }
  for (const path of [
    "/write/literacy",
    "/write/news",
    "/news/news_123",
    "/literacy/tech-1",
  ]) {
    assert.equal(destinationFor(path, origin), path);
  }
  for (const next of [
    null,
    "//other.test",
    "https://other.test",
    "/news/..",
    "/news/a?url=x",
    "/news/x%2fy",
    "ability?next=//other.test",
    "ability/../operations",
    "cat",
  ]) {
    assert.equal(destinationFor(next, origin), "/");
  }
  assert.equal(destinationFor("cat", "http://127.0.0.1:3107"), "/compute");
  assert.equal(destinationFor("profile", origin, true), "/account/security");
});

test("mail links accept one exact token and action in the fragment", () => {
  const token = "ab07".repeat(16);
  for (const action of ["verify", "reset"]) {
    assert.deepEqual(mailLink("#" + action + "=" + token), { action, token });
  }
  for (const fragment of [
    "?reset=",
    "#claim=",
    "#verify=x",
    "#reset=0",
    "#verify=" + token + "&reset=",
  ]) {
    assert.equal(mailLink(fragment + token), null);
  }
  assert.equal(mailLink("#reset=" + token.slice(1)), null);
});

test("account actions send credentials only in same-origin JSON requests", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, ...init });
    if (url.endsWith("/session")) return Response.json({ user: null });
    if (url.endsWith("/login")) return Response.json({ mfaRequired: true });
    return Response.json({ ok: true });
  });
  assert.equal((await authRequest("session")).user, null);
  const credentials = {
    login: "member",
    password: "sample-password",
    code: "012345",
  };
  assert.equal((await authRequest("login", credentials)).mfaRequired, true);
  const reset = { token: "ab".repeat(32), newPassword: "new-sample-password" };
  await authRequest("reset", reset);
  await authRequest("logout", {}, "member-id");
  assert.deepEqual(
    calls.map((r) => r.url),
    [
      "/api/auth/session",
      "/api/auth/login",
      "/api/auth/reset",
      "/api/auth/logout",
    ],
  );
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].body, undefined);
  for (const request of calls) {
    assert.equal(request.cache, "no-store");
    assert.equal(request.credentials, "same-origin");
    assert.equal(request.redirect, "error");
    assert.equal(request.referrerPolicy, "no-referrer");
  }
  for (const request of calls.slice(1)) {
    assert.equal(request.method, "POST");
    assert.equal(request.headers["Content-Type"], "application/json");
  }
  assert.deepEqual(JSON.parse(calls[1].body), credentials);
  assert.deepEqual(JSON.parse(calls[2].body), reset);
  assert.equal(calls[3].headers["X-AidaPass-Account"], "member-id");
});

test("failed and malformed responses cannot complete a login or reset", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "重置链接已过期" }, { status: 400 }),
  );
  await assert.rejects(authRequest("reset", {}), /重置链接已过期/);
  fetch.mock.mockImplementation(async () => Response.json({ user: null }));
  await assert.rejects(authRequest("login", {}), /响应异常/);
  await assert.rejects(authRequest("verify", {}), /响应异常/);
  fetch.mock.mockImplementation(
    async () => new Response("offline", { status: 503 }),
  );
  await assert.rejects(authRequest("login", {}), /无法连接/);
});

test("the cross-tab signal is a timestamp and works with storage disabled", (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  const calls = [];
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      setItem(...args) {
        calls.push(args);
      },
    },
  });
  notifyAccountChange();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], accountChange);
  assert.match(calls[0][1], /^\d+$/);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("disabled");
    },
  });
  assert.doesNotThrow(notifyAccountChange);
});
