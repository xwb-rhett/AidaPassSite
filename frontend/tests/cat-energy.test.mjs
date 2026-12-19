import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import {
  cancel,
  linked,
  publish,
  reconcile,
  retryLogout,
} from "../public/cat-link.js";

const { daily, totals, historyFor, desktopSummary, defaults, dateAt } =
  await tsImport("../src/pages/energy/energyData.ts", import.meta.url);

const storage = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
});

test("desktop sign-in strips the fragment on all hosts and only accepts it on the local desktop origin", () => {
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(
    index,
    /<script src="\/cat-login\.js"><\/script>[\s\S]*src="\/src\/main\.tsx"/,
  );
  assert.doesNotMatch(index, /<script\s*>/);
  const script = readFileSync(
    new URL("../public/cat-login.js", import.meta.url),
    "utf8",
  );
  const secret = "a".repeat(64);
  for (const [origin, embedded, allowed] of [
    ["https://example.test", false, false],
    ["http://127.0.0.1:3107", true, false],
    ["http://127.0.0.1:3107", false, true],
  ]) {
    const window = new EventTarget();
    window.top = embedded ? {} : window;
    const session = new Map();
    let path;
    runInNewContext(script, {
      location: {
        origin,
        pathname: "/compute",
        search: "?tab=home",
        hash: "#cat-login=4567." + secret,
      },
      history: {
        replaceState: (_state, _title, url) => {
          path = url;
        },
      },
      sessionStorage: {
        setItem: (key, value) => session.set(key, value),
        removeItem: (key) => session.delete(key),
      },
      window,
      Event,
    });
    assert.equal(path, "/compute?tab=home");
    assert.equal(session.has("aidapass.cat.pending"), allowed);
    if (allowed)
      assert.equal(
        JSON.parse(session.get("aidapass.cat.pending")).secret,
        secret,
      );
  }
});

test("Desktop mirrors each account's energy overview without exporting keys or profiles", () => {
  const started = Date.now();
  for (const [id, amount] of [
    ["first", 20000],
    ["second", 23000],
  ]) {
    localStorage.setItem(
      "aidapass.energy.local-preview.v1.user." + id,
      JSON.stringify({
        started,
        credits: [{ amount }],
        keys: [{ id: "private" }],
        projects: [{ id: "default" }],
        profile: "OpenAI",
        profiles: defaults,
      }),
    );
  }
  const history = historyFor(started);
  const snapshot = desktopSummary("first");
  assert.deepEqual(snapshot, {
    balanceCents: 20000 - totals(history).cents,
    days: daily(history, 30, started).map(({ at, ...row }) => ({
      date: dateAt(at),
      ...row,
    })),
  });
  for (const days of [7, 14, 30])
    assert.deepEqual(
      totals(snapshot.days.slice(-days)),
      totals(daily(history, days, started)),
    );
  assert.equal(
    desktopSummary("second").balanceCents,
    snapshot.balanceCents + 3000,
  );
  assert.throws(() => desktopSummary("other"));
});

test("A stale port cannot read the overview, and a disconnected logout retries without account data", async () => {
  globalThis.location = { origin: "http://127.0.0.1:3107" };
  globalThis.window = {};
  window.top = window;
  const link = {
    port: 45678,
    secret: randomBytes(32).toString("hex"),
    accountId: "first",
  };
  let mode = "wrong";
  const received = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    assert.equal(target.origin, "http://127.0.0.1:45678");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    if (mode === "offline") throw new Error("Cat is closed");
    if (target.pathname === "/cat/verify") {
      assert.equal(init.headers, undefined);
      const nonce = target.searchParams.get("nonce");
      assert.match(nonce, /^[0-9a-f]{32}$/);
      const proof = createHmac("sha256", link.secret)
        .update(nonce)
        .digest("hex");
      return Response.json({ proof: mode === "wrong" ? "" : proof });
    }
    assert.equal(init.headers.Authorization, "Bearer " + link.secret);
    received.push(target.pathname);
    return Response.json({ ok: true });
  };
  const snapshot = () => ({ balanceCents: 100 });
  await assert.rejects(publish(link, true, snapshot));
  assert.deepEqual(received, []);
  assert.equal(linked(), null);
  mode = "online";
  await cancel(link);
  assert.equal(linked(), null);
  await publish(link, true, snapshot);
  await publish(link, false, snapshot);
  assert.equal(linked().accountId, link.accountId);
  mode = "offline";
  await reconcile("second");
  assert.equal(linked(), null);
  assert.equal(
    JSON.parse(localStorage.getItem("aidapass.cat.revoked")).accountId,
    undefined,
  );
  mode = "online";
  await retryLogout();
  assert.equal(localStorage.getItem("aidapass.cat.revoked"), null);
  assert.deepEqual(received, [
    "/cat/cancel",
    "/cat/approve",
    "/cat/sync",
    "/cat/logout",
  ]);
});
