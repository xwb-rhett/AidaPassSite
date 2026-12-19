import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { tsImport } from "tsx/esm/api";

const { observeAccount, refreshCloudProfile } = await tsImport(
  "../src/shared/auth/useCloudUser.ts",
  import.meta.url,
);
const member = (id) => ({ user: { id } });

function observe(t, data = member("A")) {
  const calls = [];
  const states = [];
  const page = new EventTarget();
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = page;
  globalThis.document = new EventTarget();
  const response = { status: 200, session: data };
  t.mock.method(
    globalThis,
    "fetch",
    async (url, { headers, credentials, cache }) => {
      assert.equal(credentials, "same-origin");
      assert.equal(headers.Authorization, undefined);
      if (url === "/api/auth/session") {
        assert.equal(cache, "no-store");
        return Response.json(response.session);
      }
      calls.push({ url, headers });
      const id = headers["X-AidaPass-Account"];
      if (response.delay) await response.delay;
      return Response.json({ profile: { id } }, { status: response.status });
    },
  );
  const stop = observeAccount((state) => states.push(state));
  t.after(() => {
    stop();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  return {
    calls,
    states,
    response,
    page,
    stop,
    current: () => states.at(-1),
    change(session) {
      response.session = session;
      page.dispatchEvent(
        Object.assign(new Event("storage"), { key: "aidapass:account-change" }),
      );
    },
  };
}

test("membership requires both a valid cookie session and the verified member card, including on restore", async (t) => {
  const { current, states, calls, response, change, page } = observe(t, {
    user: {},
  });
  await settle();
  assert.equal(current().user, null);
  assert.match(current().issue, /重新登录/);
  change({ user: null });
  await settle();
  assert.equal(current().user, null);
  assert.equal(calls.length, 0);
  response.status = 401;
  change(member("A"));
  await settle();
  assert.ok(states.every((state) => !state.user));
  assert.equal(calls[0].url, "/api/profile/card");
  assert.equal(calls[0].headers["X-AidaPass-Account"], "A");
  response.status = 200;
  refreshCloudProfile();
  await settle();
  assert.equal(current().user.id, "A");
  response.session = { user: null };
  page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.equal(current().user, null);
  await settle();
  assert.equal(current().user, null);
});

test("a storage event clears the old identity immediately and ignores a late card response", async (t) => {
  const { response, current, change } = observe(t);
  await settle();
  assert.equal(current().user.id, "A");
  const stale = Promise.withResolvers();
  response.delay = stale.promise;
  refreshCloudProfile();
  await settle();
  response.delay = null;
  change(member("B"));
  assert.equal(current().user, null);
  assert.equal(current().ready, false);
  await settle();
  assert.equal(current().card.id, "B");
  stale.resolve();
  await settle();
  assert.equal(current().card.id, "B");
  change(member("A"));
  change({ user: null });
  await settle();
  assert.equal(current().user, null);
  assert.equal(current().card, undefined);
});

test("only a rejection for the active account invalidates it, an outage allows retry", async (t) => {
  const { current, response, page, calls, stop } = observe(t, member("B"));
  response.status = 503;
  await settle();
  assert.match(current().issue, /重试/);
  response.status = 200;
  refreshCloudProfile();
  await settle();
  response.status = 503;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  page.dispatchEvent(
    new CustomEvent("aidapass:session-rejected", { detail: "A" }),
  );
  assert.equal(current().user.id, "B");
  response.status = 401;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  assert.equal(current().user, null);
  assert.match(current().issue, /重新登录/);
  const count = calls.length;
  stop();
  refreshCloudProfile();
  await settle();
  assert.equal(calls.length, count);
});
