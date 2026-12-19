import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { changePassword } = await tsImport(
  "../src/pages/account/PasswordPanel.tsx",
  import.meta.url,
);
const credentials = {
  oldPassword: " old test value ",
  newPassword: " new test value ",
  confirmation: " new test value ",
};
const active = () => true;

function setup(t) {
  globalThis.window = new EventTarget();
  globalThis.location = { origin: "https://example.test" };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.location;
  });
  const server = { user: { id: "one" }, status: 200, writes: [] };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "/api/auth/session")
      return Response.json({ user: server.user });
    assert.equal(url, "/api/auth/password");
    assert.equal(init.method, "POST");
    assert.equal(init.headers["X-AidaPass-Account"], "one");
    assert.equal(init.headers.Authorization, undefined);
    server.writes.push(JSON.parse(init.body));
    return Response.json(
      server.status === 200 ? { ok: true } : { error: credentials.newPassword },
      { status: server.status },
    );
  });
  return server;
}

test("invalid credentials stop before looking up the session", async (t) => {
  setup(t);
  for (const [field, value] of [
    ["oldPassword", ""],
    ["newPassword", "short"],
    ["newPassword", "x".repeat(129)],
    ["newPassword", credentials.oldPassword],
    ["confirmation", "unmatched"],
  ]) {
    const issue = await changePassword(
      "one",
      { ...credentials, [field]: value },
      active,
    );
    assert.equal(issue?.field, field);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a disconnected form or switched account cannot submit a password change", async (t) => {
  const server = setup(t);
  assert.ok(await changePassword("one", credentials, () => false));
  for (const user of [{ id: "two" }, null, {}]) {
    server.user = user;
    assert.ok(await changePassword("one", credentials, active));
  }
  assert.equal(server.writes.length, 0);
});

test("MFA is checked against the live account and passwords are submitted exactly once", async (t) => {
  const server = setup(t);
  server.user.mfa = true;
  for (const code of [undefined, "123", "12345x"])
    assert.ok(await changePassword("one", { ...credentials, code }, active));
  assert.equal(server.writes.length, 0);
  const result = await changePassword(
    "one",
    { ...credentials, code: "001234" },
    active,
  );
  assert.equal(result, null);
  assert.deepEqual(server.writes, [
    {
      currentPassword: credentials.oldPassword,
      newPassword: credentials.newPassword,
      code: "001234",
    },
  ]);
});

test("failed updates never reflect server-provided passwords or replay a write", async (t) => {
  const server = setup(t);
  for (const status of [400, 429, 503]) {
    server.status = status;
    const issue = await changePassword("one", credentials, active);
    assert.ok(issue.message);
    assert.equal(issue.message.includes(credentials.newPassword), false);
  }
  assert.equal(server.writes.length, 3);
});
