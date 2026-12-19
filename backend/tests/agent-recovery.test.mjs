import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { site, statusPath, clients } from "./main-agent-fixture.mjs";

const cli = join(import.meta.dirname, "../dist/cli.js");

test("freeze-agents requires an explicit recovery database and never guesses from the working directory or positional arguments", async (t) => {
  const app = await site(t);
  const writer = await app.issue();
  const source = app.db.name;
  const cwd = dirname(source);
  const run = (filename, ...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: "utf8",
      env: { DATABASE_PATH: filename },
    });
  const data = join(cwd, "data");
  assert.equal(run(source, "backup", data).status, 0);
  // Make the default path a real, populated database, not a missing file.
  const [backup] = readdirSync(data).filter((name) => name.endsWith(".sqlite"));
  const copy = join(data, "aidapass.sqlite");
  copyFileSync(join(data, backup), copy);
  function frozen() {
    const db = new Database(copy, { readonly: true, fileMustExist: true });
    try {
      return db.prepare("SELECT count(*) FROM agent_freezes").pluck().get();
    } finally {
      db.close();
    }
  }
  for (const result of [
    run(undefined, "freeze-agents"),
    run(source, "freeze-agents", copy),
  ]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /DATABASE_PATH/);
  }
  assert.equal(frozen(), 0);
  assert.equal(run(copy, "freeze-agents").status, 0);
  assert.equal(frozen(), 1);
  assert.equal((await app.get("admin", clients)).frozen, false);
  await app.get(writer, statusPath);
  await app.exchange(writer.token);
});
