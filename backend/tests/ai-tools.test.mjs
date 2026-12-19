import assert from "node:assert/strict";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import { openDatabase } from "../dist/database.js";
import { article, grant } from "./main-agent-fixture.mjs";

const { activeWriter, authenticateAgent, createClient, exchangeToken } =
  await tsImport("../src/modules/agents/clients.ts", import.meta.url);
const { runWriterTool } = await tsImport(
  "../src/modules/agents/execution.ts",
  import.meta.url,
);

function setup(t) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  db.exec(
    "INSERT INTO profiles(id,owner_hash,nickname) VALUES ('admin','owner','admin')",
  );
  const issue = (fields = {}, internal = true) =>
    createClient(db, "admin", { ...grant, ...fields }, internal);
  return { db, issue };
}

test("built-in author cannot exchange credentials or switch to or from an external profile", (t) => {
  const { db, issue } = setup(t);
  const { client, token } = issue();
  const external = issue({}, false);
  assert.equal(token, null);
  assert.equal(activeWriter(db, client.id).profileId, client.profileId);
  assert.throws(() => activeWriter(db, external.client.id), { status: 401 });
  // Even a stale access session must never resolve an internal credential.
  const { accessToken } = exchangeToken(db, client, {});
  assert.throws(() => authenticateAgent(db, "Bearer " + accessToken), {
    status: 401,
  });
  db.exec("UPDATE agent_clients SET revoked_at='2026-01-01'");
  assert.throws(() => activeWriter(db, client.id), { status: 401 });
  assert.throws(() => issue({ profileId: client.profileId }, false), {
    status: 409,
  });
  assert.throws(() => issue({ profileId: external.client.profileId }), {
    status: 409,
  });
  const renewed = issue({ profileId: client.profileId });
  assert.equal(activeWriter(db, renewed.client.id).profileId, client.profileId);
  assert.throws(
    () => runWriterTool(db, client.id, "", "create", article, "stale"),
    { status: 401 },
  );
  assert.equal(
    db
      .prepare("SELECT client_id FROM agent_events WHERE outcome='deny'")
      .pluck()
      .get(),
    client.id,
  );
});

test("each built-in lookup enforces grant, role, expiry and freeze checks", (t) => {
  const { db, issue } = setup(t);
  const { id, profileId } = issue().client;
  for (const [scope, target] of [
    ["all", ""],
    ["profile", profileId],
    ["client", id],
  ]) {
    db.prepare("INSERT INTO agent_freezes VALUES (?,?)").run(scope, target);
    assert.throws(() => activeWriter(db, id), { status: 401 });
    db.exec("DELETE FROM agent_freezes");
  }
  db.exec("UPDATE agent_clients SET role='reviewer'");
  assert.throws(() => activeWriter(db, id), { status: 401 });
  db.exec("UPDATE agent_clients SET role='writer',expires_at='2026-01-01'");
  assert.throws(() => activeWriter(db, id), { status: 401 });
  db.exec(
    "UPDATE agent_clients SET expires_at='2099-01-01'; DELETE FROM agent_grants",
  );
  assert.throws(() => activeWriter(db, id), { status: 401 });
});

test("built-in tools scope writes, preserve receipts, seal human review and enforce quotas", (t) => {
  const { db, issue } = setup(t);
  const { id } = issue({
    actions: ["create", "revise", "submit"],
    dailyLimit: 1,
  }).client;
  const write = (...args) => runWriterTool(db, id, "", ...args);
  const draft = write("create", article, "first");
  assert.deepEqual(write("create", article, "first"), {
    ...draft,
    replayed: true,
  });
  assert.throws(
    () => write("create", { ...article, body: "不同内容" }, "first"),
    { status: 409 },
  );
  const edit = { ...article, version: draft.version, body: "新的内容" };
  const other = issue({ actions: ["revise"] }).client;
  assert.throws(
    () => runWriterTool(db, other.id, "", "revise", edit, "cross", draft.id),
    { status: 404 },
  );
  const revision = write("revise", edit, "edit", draft.id);
  assert.throws(() => write("revise", edit, "stale", draft.id), {
    status: 409,
  });
  const submit = (row) =>
    write("submit", { version: row.version }, "submit:" + row.id, row.id);
  const pending = submit(revision);
  assert.equal(pending.status, "pending");
  assert.equal(submit(revision).replayed, true);
  assert.equal(
    db.prepare("SELECT status FROM articles").pluck().get(),
    "hidden",
  );
  assert.equal(
    db.prepare("SELECT version FROM agent_checks").pluck().get(),
    pending.version,
  );
  const second = write("create", article, "second");
  assert.throws(() => submit(second), { status: 429 });
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_receipts").pluck().get(),
    4,
  );
});

test("a failed tool rolls back inside its caller transaction and keeps the denial", (t) => {
  const { db, issue } = setup(t);
  const { id } = issue({ actions: ["create", "cancel"] }).client;
  const write = (...args) => runWriterTool(db, id, "", ...args);
  db.transaction(() => {
    assert.throws(() => write("submit", { version: 1 }, "blocked", "other"), {
      status: 403,
    });
    assert.throws(() => write("cancel", { version: 1 }, "unused", "other"), {
      status: 403,
    });
    db.exec(
      "CREATE TRIGGER no_receipt BEFORE INSERT ON agent_receipts BEGIN SELECT RAISE(ABORT,'failed'); END;",
    );
    assert.throws(() => write("create", article, "aborted"), /failed/);
  }).immediate();
  assert.equal(db.prepare("SELECT count(*) FROM articles").pluck().get(), 0);
  assert.deepEqual(
    db
      .prepare(
        "SELECT status FROM agent_events WHERE client_id=? AND outcome='deny' ORDER BY rowid",
      )
      .pluck()
      .all(id),
    [403, 403, 500],
  );
});
