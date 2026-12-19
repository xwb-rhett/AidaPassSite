import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { register, tsImport } from "tsx/esm/api";

const { observeOperator } = await tsImport(
  "../src/pages/operations/observeOperator.ts",
  import.meta.url,
);
const { readOperation } = await tsImport(
  "../src/shared/api/operations.ts",
  import.meta.url,
);

function desk(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout,
    clearTimeout,
  });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  const requests = [];
  const received = [];
  const errors = [];
  const rejected = [];
  window.addEventListener("aidapass:session-rejected", (event) =>
    rejected.push(event.detail),
  );
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { promise, resolve } = Promise.withResolvers();
    requests.push({ url, options, resolve });
    return promise;
  });
  const subscriptions = [];
  t.after(() => {
    subscriptions.forEach((stop) => stop());
    delete globalThis.window;
    delete globalThis.document;
  });
  const receive = (data) => received.push(data);
  const fail = (error) => errors.push(error.status);
  const observe = () => {
    const stop = observeOperator("one", receive, fail);
    subscriptions.push(stop);
    return stop;
  };
  async function respond(index, body, status = 200) {
    requests[index].resolve(Response.json(body, { status }));
    await setImmediate();
  }
  const focus = () => window.dispatchEvent(new Event("focus"));
  function hide(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  const tick = (ms) => t.mock.timers.tick(ms);
  return {
    requests,
    received,
    rejected,
    errors,
    observe,
    receive,
    fail,
    respond,
    focus,
    hide,
    tick,
  };
}

const reviewer = { profileId: "editor", nickname: "编辑", role: "reviewer" };

test("a focused operations window rechecks revoked access without a tab change or resubmitting a decision", async (t) => {
  const { observe, respond, requests, received, errors, focus, tick } = desk(t);
  const stop = observe();
  await respond(0, reviewer);
  focus();
  focus();
  tick(150);
  assert.equal(requests.length, 2);
  for (const { url, options } of requests) {
    assert.equal(url, "/api/operations/session");
    assert.equal(options.method, undefined);
    assert.equal(options.body, undefined);
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.headers["X-AidaPass-Account"], "one");
  }
  await respond(1, { error: "权限已撤销" }, 403);
  assert.deepEqual(errors, [403]);
  assert.deepEqual(received, [reviewer]);
  stop();
  focus();
  tick(60_000);
  assert.equal(requests.length, 2);
});

test("role checks run only while visible, combine return events and surface outage errors for retry", async (t) => {
  const { observe, respond, requests, received, errors, focus, hide, tick } =
    desk(t);
  observe();
  const admin = { ...reviewer, role: "admin" };
  await respond(0, admin);
  hide(true);
  focus();
  tick(60_000);
  assert.equal(requests.length, 1);
  hide(false);
  focus();
  tick(150);
  assert.equal(requests.length, 2);
  await respond(1, reviewer);
  assert.deepEqual(received, [admin, reviewer]);
  tick(30_000);
  await respond(2, { error: "服务暂时不可用" }, 503);
  assert.deepEqual(errors, [503]);
});

test("late operator and manuscript reads cannot restore content or invalidate a replacement session", async (t) => {
  const {
    observe,
    respond,
    received,
    errors,
    rejected,
    receive,
    fail,
    focus,
    tick,
  } = desk(t);
  const stop = observe();
  focus();
  tick(150);
  await respond(1, reviewer);
  await respond(0, { ...reviewer, role: "admin" });
  const cancel = readOperation("one", "/reviews/first", receive, fail);
  const leave = readOperation("one", "/operations/users", receive, fail);
  cancel();
  leave();
  await respond(2, { title: "离开后的稿件" });
  await respond(3, { error: "过期" }, 401);
  focus();
  tick(150);
  stop();
  await respond(4, { error: "过期" }, 401);
  assert.deepEqual(received, [reviewer]);
  assert.deepEqual(errors, []);
  assert.deepEqual(rejected, []);
  observe();
  await respond(5, { error: "当前会话过期" }, 401);
  assert.deepEqual(errors, [401]);
  assert.deepEqual(rejected, ["one"]);
});

test("only the owner can select administrator, and the code for removing one is masked", async (t) => {
  const modules = register({ namespace: "operations-owner-dialog" });
  t.after(() => modules.unregister());
  const { DeskContext } = await modules.import(
    "../src/pages/operations/desk.tsx",
    import.meta.url,
  );
  const { DecisionDialog } = await modules.import(
    "../src/pages/operations/DecisionDialog.tsx",
    import.meta.url,
  );
  function render(owner, role) {
    const decision = {
      action: "set_role",
      target: { id: "user", nickname: "编辑", version: 1, role },
    };
    return renderToStaticMarkup(
      createElement(
        DeskContext.Provider,
        { value: { userId: "one", operator: { role: "admin", owner } } },
        createElement(DecisionDialog, { decision }),
      ),
    );
  }
  assert.doesNotMatch(
    render(false, "author"),
    /value="admin"|超级管理员动态码|textarea|调整角色理由/,
  );
  assert.match(render(true, "author"), /value="admin"/);
  const remove = render(true, "admin");
  assert.doesNotMatch(remove, /textarea|调整角色理由/);
  assert.match(remove, /超级管理员动态码/);
  assert.match(
    remove,
    /type="password"[^>]*inputMode="numeric"[^>]*autoComplete="one-time-code"[^>]*maxLength="6"/i,
  );
});
