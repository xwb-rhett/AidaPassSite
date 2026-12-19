import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase } from "../dist/database.js";
import { createApp } from "../dist/app.js";
async function fixture(t, opts = {}) {
  const db = openDatabase(":memory:");
  const mails = [];
  const app = createApp(db, {
    origin: "http://localhost:3000",
    rateLimit: 10000,
    sendMail: async (to, url, kind) => {
      mails.push({ to, url, kind });
    },
    ...opts,
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
  });
  function browser() {
    const cookies = new Map();
    return async (path, method = "GET", body, headers = {}) => {
      const endpoint = path.startsWith("/api/") ? path : "/api/ability" + path;
      const r = await fetch(
        `http://127.0.0.1:${server.address().port}${endpoint}`,
        {
          method,
          headers: {
            Origin: "http://localhost:3000",
            "Content-Type": "application/json",
            Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
      );
      for (const c of r.headers.getSetCookie()) {
        const pair = c.split(";")[0],
          i = pair.indexOf("=");
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
      return { status: r.status, body: await r.json() };
    };
  }
  return { db, mails, browser };
}
function uncertain(a) {
  return Object.fromEntries(a.questions.map((q) => [q.id, -1]));
}
test("anonymous score, secret isolation, revisions, submission idempotency and ownership", async (t) => {
  const f = await fixture(t),
    call = f.browser(),
    other = f.browser();
  let r = await call("/attempts", "POST", { mode: "quick" });
  assert.equal(r.status, 200);
  let a = r.body;
  assert.equal(a.questions.length, 10);
  assert.ok(
    a.questions.every(
      (q) => !("correct" in q) && !("explanation" in q) && !("best" in q),
    ),
  );
  assert.equal(
    (await call(`/attempts/${a.id}/submit`, "POST", { revision: 0 })).status,
    400,
  );
  assert.equal((await other(`/attempts/${a.id}`)).status, 404);
  r = await call(`/attempts/${a.id}`, "PUT", {
    revision: 0,
    answers: uncertain(a),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.prediction, null);
  assert.equal(
    (
      await call(`/attempts/${a.id}`, "PUT", {
        revision: 0,
        answers: {},
        prediction: 0,
      })
    ).status,
    409,
  );
  r = await call(`/attempts/${a.id}/submit`, "POST", { revision: 1 });
  assert.equal(r.status, 200);
  assert.equal(r.body.report.dimensions.length, 5);
  assert.equal(r.body.report.evidence, undefined);
  assert.equal(r.body.reportLimited, true);
  const report = r.body.report;
  assert.deepEqual(
    (await call(`/attempts/${a.id}/submit`, "POST", { revision: 1 })).body
      .report,
    report,
  );
  assert.equal(
    (await call(`/attempts/${a.id}`, "PUT", { revision: 2, answers: {} }))
      .status,
    409,
  );
  assert.equal((await call(`/attempts/${a.id}`, "DELETE", {})).status, 200);
  assert.equal((await call(`/attempts/${a.id}`)).status, 404);
});
test("legacy accounts require verification, retain historical full reports and support reset and deletion", async (t) => {
  const f = await fixture(t),
    call = f.browser(),
    other = f.browser();
  const credentials = {
    email: "person@example.com",
    password: "a-strong-password",
  };
  const start = () => call("/attempts", "POST", { mode: "full" });
  assert.equal((await start()).status, 401);
  assert.equal((await call("/auth/register", "POST", credentials)).status, 200);
  assert.equal((await start()).status, 403);
  assert.equal(
    f.db.prepare("SELECT count(*) FROM ability_attempts").pluck().get(),
    0,
  );
  const token = new URL(f.mails[0].url).searchParams.get("verify");
  assert.equal((await call("/auth/verify", "POST", { token })).status, 200);
  assert.equal((await call("/auth/verify", "POST", { token })).status, 400);
  const a = (await start()).body;
  assert.equal(a.questions.length, 46);
  const path = "/attempts/" + a.id;
  await call(path, "PUT", {
    revision: 0,
    answers: uncertain(a),
    prediction: 0,
  });
  const submitted = await call(path + "/submit", "POST", { revision: 1 });
  assert.ok(submitted.body.report.archetype);
  // Reproduce a submitted visitor paper created before v17.
  f.db
    .prepare("UPDATE ability_attempts SET account_id=NULL WHERE id=?")
    .run(a.id);
  await call("/auth/logout", "POST", {});
  assert.deepEqual((await call("/")).body.attempts, []);
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path + "/claim", "POST", {})).status, 403);
  await call("/auth/login", "POST", credentials);
  const locked = (await call(path)).body;
  assert.equal(locked.report, null);
  assert.equal(locked.locked, true);
  const r = await call(path + "/claim", "POST", {});
  assert.equal(r.status, 200);
  assert.ok(r.body.report);
  assert.equal((await call(`/attempts/${a.id}/claim`, "POST", {})).status, 200);
  assert.equal((await other(`/attempts/${a.id}`)).status, 404);
  assert.equal(
    (
      await other("/auth/login", "POST", {
        email: "person@example.com",
        password: "a-strong-password",
      })
    ).status,
    200,
  );
  assert.ok((await other(`/attempts/${a.id}`)).body.report);
  await other("/auth/forgot", "POST", { email: "person@example.com" });
  const reset = new URL(f.mails.at(-1).url).searchParams.get("reset");
  assert.equal(
    (
      await other("/auth/reset", "POST", {
        token: reset,
        password: "another-password-123",
      })
    ).status,
    200,
  );
  assert.equal((await call(`/attempts/${a.id}`)).status, 404);
  await other("/auth/login", "POST", {
    email: "person@example.com",
    password: "another-password-123",
  });
  assert.equal(
    (await other("/auth/account", "DELETE", { password: "wrong" })).status,
    403,
  );
  assert.equal(
    (
      await other("/auth/account", "DELETE", {
        password: "another-password-123",
      })
    ).status,
    200,
  );
  assert.equal(
    f.db.prepare("SELECT count(*) n FROM ability_attempts").get().n,
    0,
  );
  assert.ok(
    f.db.prepare("SELECT count(*) n FROM ability_deletions").get().n >= 2,
  );
});
test("mail failure preserves anonymous attempt; invalid answers rejected; retention and production defaults", async (t) => {
  const f = await fixture(t, {
      sendMail: async () => {
        throw Error("offline");
      },
    }),
    call = f.browser();
  const a = (await call("/attempts", "POST", { mode: "quick" })).body;
  assert.equal(
    (
      await call("/auth/register", "POST", {
        email: "mail@example.com",
        password: "long-enough-password",
      })
    ).status,
    503,
  );
  assert.equal((await call(`/attempts/${a.id}`)).status, 200);
  assert.equal(
    (
      await call(`/attempts/${a.id}`, "PUT", {
        revision: 0,
        answers: { invalid: 2 },
      })
    ).status,
    400,
  );
  f.db
    .prepare("UPDATE ability_attempts SET updated_at=? WHERE id=?")
    .run("2000-01-01", a.id);
  assert.equal((await call(`/attempts/${a.id}`)).status, 404);
  const p = await fixture(t, { production: true });
  assert.equal(
    (await p.browser()("/attempts", "POST", { mode: "quick" })).status,
    503,
  );
});

test("主站答卷随账号跨设备保留，游客只能看到未认领的简版，换号后须重取身份", async (t) => {
  const { browser, db, mails } = await fixture(t);
  const first = browser(),
    second = browser();
  const credentials = {
    username: "reader",
    email: "reader@example.test",
    password: "non-production-password-124",
  };
  const signIn = async (call) => {
    const result = await call("/api/auth/login", "POST", {
      login: credentials.username,
      password: credentials.password,
    });
    assert.equal(result.status, 200);
    const index = (await call("/")).body;
    assert.equal(index.canStartFull, true);
    assert.equal(index.account.source, "site");
    return { "X-Ability-Scope": index.scope };
  };
  const guest = (await first("/attempts", "POST", { mode: "quick" })).body;
  const guestPath = "/attempts/" + guest.id;
  await first("/api/auth/register", "POST", credentials);
  await first("/api/auth/verify", "POST", {
    token: mails.at(-1).url.split("#verify=")[1],
  });
  assert.equal(
    (
      await first("/attempts", "POST", {
        mode: "full",
        email: credentials.email,
      })
    ).status,
    401,
  );
  const scope = await signIn(first);
  assert.equal(
    (await first(guestPath, "GET", undefined, scope)).body.bound,
    false,
  );
  const paper = (await first("/attempts", "POST", { mode: "full" }, scope))
    .body;
  const path = "/attempts/" + paper.id;
  assert.equal(paper.bound, true);
  assert.equal(paper.locked, false);
  assert.ok(
    paper.questions.every(
      (q) =>
        !("correct" in q || "best" in q || "worst" in q || "explanation" in q),
    ),
  );
  const remote = await signIn(second);
  assert.equal((await second(guestPath, "GET", undefined, remote)).status, 404);
  assert.equal((await second(path, "GET", undefined, scope)).status, 412);
  const result = await second(
    path,
    "PUT",
    { revision: 0, answers: uncertain(paper), prediction: 0 },
    remote,
  );
  assert.equal(result.status, 200);
  const report = (await first(path + "/submit", "POST", { revision: 1 }, scope))
    .body.report;
  assert.ok(report.archetype);
  db.prepare(
    "UPDATE ability_attempts SET updated_at='2000-01-01' WHERE id=?",
  ).run(paper.id);
  await first("/api/auth/logout", "POST", {});
  assert.deepEqual(
    (await first("/")).body.attempts.map((a) => a.id),
    [guest.id],
  );
  assert.equal((await first(path, "DELETE", {}, scope)).status, 412);
  assert.equal((await first(path)).status, 404);
  assert.deepEqual(
    (await second(path, "GET", undefined, remote)).body.report,
    report,
  );
  assert.equal((await second(path, "DELETE", {}, remote)).status, 200);
  assert.equal((await second(path, "GET", undefined, remote)).status, 404);
  assert.deepEqual(
    db.prepare("SELECT id FROM ability_deletions").pluck().all(),
    [paper.id],
  );
});

test("assessment attempts are independent of WorkBuddy, and a stale tab cannot claim for the next account", async (t) => {
  const { browser, db, mails } = await fixture(t);
  const active = browser(),
    other = browser();
  const a = { email: "a@example.test", password: "distinct-long-password-a" };
  const b = { email: "b@example.test", password: "distinct-long-password-b" };
  const state = async (call) => (await call("/")).body;
  const signup = async (call, credentials) => {
    assert.equal(
      (await call("/auth/register", "POST", credentials)).status,
      200,
    );
    const token = new URL(mails.at(-1).url).searchParams.get("verify");
    assert.equal((await call("/auth/verify", "POST", { token })).status, 200);
  };
  const start = async (call) =>
    (await call("/attempts", "POST", { mode: "quick" })).body;
  const guest = await start(active);
  const guestPath = "/attempts/" + guest.id;
  const guestIndex = await state(active);
  assert.equal(guestIndex.account, null);
  assert.equal(guestIndex.sessionExpiresInMs, null);
  await signup(other, b);
  assert.equal(
    (await other(guestPath, "GET", undefined, { Authorization: "Bearer a" }))
      .status,
    404,
  );
  assert.equal((await other(guestPath + "/claim", "POST", {})).status, 404);
  await signup(active, a);
  const first = await state(active);
  assert.notEqual(first.scope, guestIndex.scope);
  assert.ok(first.sessionExpiresInMs > 0);
  const fromA = { "X-Ability-Scope": first.scope };
  const bound = await start(active);
  const path = "/attempts/" + bound.id;
  assert.equal((await active(path, "GET", undefined, fromA)).status, 200);
  assert.equal((await active("/auth/login", "POST", b)).status, 200);
  const second = await state(active);
  assert.notEqual(second.scope, first.scope);
  assert.equal(second.account.email, b.email);
  assert.deepEqual(
    second.attempts.map(({ id }) => id),
    [guest.id],
  );
  for (const [url, method, body] of [
    ["/", "GET"],
    [guestPath + "/claim", "POST", {}],
    [guestPath, "PUT", { revision: 0, answers: {} }],
    [guestPath, "DELETE", {}],
    ["/attempts", "POST", { mode: "quick" }],
    ["/auth/logout", "POST", {}],
    ["/auth/account", "DELETE", { password: b.password }],
  ]) {
    assert.equal((await active(url, method, body, fromA)).status, 412);
  }
  assert.equal(
    db
      .prepare("SELECT account_id FROM ability_attempts WHERE id=?")
      .get(guest.id).account_id,
    null,
  );
  assert.equal((await active(guestPath)).body.reportLimited, true);
  for (const [suffix, method, body] of [
    ["", "GET"],
    ["", "PUT", { revision: 0, answers: {} }],
    ["/submit", "POST", { revision: 0 }],
    ["/claim", "POST", {}],
    ["", "DELETE", {}],
  ]) {
    assert.equal(
      (await active(path + suffix, method, body, { Authorization: "Bearer a" }))
        .status,
      404,
    );
  }
  await active("/auth/login", "POST", a);
  const own = { "X-Ability-Scope": (await state(active)).scope };
  assert.equal(
    (await active(guestPath + "/claim", "POST", {}, own)).status,
    200,
  );
  assert.equal(
    (await active(guestPath + "/claim", "POST", {}, own)).status,
    200,
  );
  assert.equal(
    db
      .prepare("SELECT count(*) FROM ability_events WHERE kind='claim'")
      .pluck()
      .get(),
    1,
  );
  assert.equal((await other(guestPath)).status, 404);
  await other("/auth/login", "POST", a);
  assert.equal((await other(guestPath)).status, 200);
  assert.equal((await other(path)).status, 200);
  await active("/auth/logout", "POST", {}, own);
  assert.equal((await active(guestPath)).status, 404);
  assert.equal((await active(path)).status, 404);
  assert.deepEqual((await state(active)).attempts, []);
  assert.equal((await other(guestPath)).status, 200);
});

test("expiry clears access to bound attempts without silently starting a guest attempt from an old page", async (t) => {
  const { browser, db } = await fixture(t);
  const call = browser();
  await call("/auth/register", "POST", {
    email: "one@example.test",
    password: "sufficiently-long",
  });
  const a = (await call("/attempts", "POST", { mode: "quick" })).body;
  const page = (await call("/")).body;
  assert.equal(page.account.verified, false);
  db.prepare("UPDATE ability_sessions SET expires=?").run(Date.now() - 1000);
  const old = { "X-Ability-Scope": page.scope };
  assert.equal(
    (await call("/attempts", "POST", { mode: "quick" }, old)).status,
    412,
  );
  assert.equal((await call("/attempts/" + a.id)).status, 404);
  const guest = (await call("/")).body;
  assert.notEqual(guest.scope, page.scope);
  assert.equal(guest.account, null);
  assert.deepEqual(guest.attempts, []);
  assert.equal(
    db.prepare("SELECT count(*) FROM ability_attempts").pluck().get(),
    1,
  );
});
