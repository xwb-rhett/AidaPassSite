import assert from "node:assert/strict";
import test from "node:test";
import {
  ownerSite,
  ownerCode,
  revokeBeforeWrite,
  beforeWrite,
} from "./native-newsroom-fixture.mjs";

const agents = "/api/operations/agents";
const samples = "/api/operations/sample-visibility";
const users = "/api/operations/users/";
const reason = "运营权限复核";
const alert = { scope: "all", frozen: true, reason };

async function setup(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) });
  const site = await ownerSite(t, { agentApi: true });
  const fresh = () => {
    t.mock.timers.tick(30000);
    return ownerCode();
  };
  const issue = async () =>
    site.write(
      site.admin,
      agents,
      "POST",
      {
        name: "采编验收",
        role: "writer",
        days: 1,
        code: fresh(),
      },
      201,
    );
  return { ...site, fresh, issue };
}

test("an expired administrator cannot publish samples or leave a settings event while waiting for the lock", async (t) => {
  const { db, admin, write } = await setup(t);
  beforeWrite(t, db, () => t.mock.timers.tick(12 * 60 * 60 * 1000));
  await write(admin, samples, "PATCH", { enabled: true, version: 0 }, 401);
  assert.equal(
    db.prepare("SELECT count(*) FROM sample_visibility_history").pluck().get(),
    0,
  );
  await write(admin, "/api/operations/session", "GET", undefined, 401);
});

test("an administrator session revoked just before a role change cannot appoint another reviewer", async (t) => {
  const { db, admin, login, register, write } = await setup(t);
  const member = await login(await register("staff"));
  const card = () => write(member, "/api/profile/card", "GET");
  const target = (await card()).profile.id;
  revokeBeforeWrite(t, db, admin);
  await write(
    admin,
    users + target,
    "PATCH",
    { role: "reviewer", version: 0 },
    401,
  );
  assert.equal((await card()).articleRole, "author");
  assert.equal(
    db.prepare("SELECT count(*) FROM profile_role_history").pluck().get(),
    0,
  );
});

for (const action of ["revoke", "freeze"]) {
  test(
    "revoked admin cannot commit an in-flight Agent " +
      action +
      " or attribute it to the former session",
    async (t) => {
      const { db, admin, write, issue, loginOwner, fresh } = await setup(t);
      const { client, token } = await issue();
      const { accessToken } = await write(
        { Authorization: "Bearer " + token },
        "/api/agents/v1/token",
        "POST",
        {},
      );
      const checkAgent = (status) =>
        write(
          { Authorization: "Bearer " + accessToken },
          "/api/agents/v1/status",
          "GET",
          undefined,
          status,
        );
      const path =
        agents +
        (action === "freeze" ? "/freeze" : "/" + client.id + "/revoke");
      const payload = action === "freeze" ? alert : {};
      revokeBeforeWrite(t, db, admin);
      await write(admin, path, "POST", payload, 401);
      assert.equal(
        db.prepare("SELECT count(*) FROM agent_freezes").pluck().get(),
        0,
      );
      assert.equal(
        db
          .prepare("SELECT revoked_at FROM agent_clients WHERE id=?")
          .pluck()
          .get(client.id),
        null,
      );
      const events = () =>
        db
          .prepare(
            "SELECT action,actor_id,reason FROM agent_events WHERE action IN ('freeze:all','revoke')",
          )
          .all();
      assert.deepEqual(events(), []);
      await checkAgent(200);
      fresh();
      const current = await loginOwner();
      const operator = await write(current, "/api/operations/session", "GET");
      // A failure after invalidating credentials must roll back the entire
      // administrative action. A successful retry must create exactly one event.
      const log = t.mock.method(console, "error", () => {});
      db.exec(`CREATE TEMP TRIGGER unavailable BEFORE INSERT ON agent_events
        WHEN NEW.action IN ('freeze:all','revoke')
        BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`);
      const failed = await write(current, path, "POST", payload, 500);
      assert.doesNotMatch(failed.error, /audit unavailable|SQLITE/);
      db.exec("DROP TRIGGER unavailable");
      log.mock.restore();
      assert.equal(
        db.prepare("SELECT count(*) FROM agent_freezes").pluck().get(),
        0,
      );
      assert.deepEqual(events(), []);
      await checkAgent(200);
      await write(current, path, "POST", payload);
      assert.deepEqual(events(), [
        {
          action: action === "freeze" ? "freeze:all" : "revoke",
          actor_id: operator.profileId,
          reason: action === "freeze" ? reason : "",
        },
      ]);
      await checkAgent(401);
      if (action === "freeze") {
        await write(current, path, "POST", {
          ...alert,
          frozen: false,
          code: fresh(),
        });
        await checkAgent(401);
      }
    },
  );
}

test("grant and unfreeze recheck the owner session, and a rejected write cannot release a freeze", async (t) => {
  const { admin, db, loginOwner, fresh, write } = await setup(t);
  revokeBeforeWrite(t, db, admin);
  await write(
    admin,
    agents,
    "POST",
    { name: "旧会话", role: "writer", days: 1, code: fresh() },
    401,
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_clients").pluck().get(),
    0,
  );
  fresh();
  const current = await loginOwner();
  await write(current, agents + "/freeze", "POST", alert);
  revokeBeforeWrite(t, db, current);
  await write(
    current,
    agents + "/freeze",
    "POST",
    { ...alert, frozen: false, code: fresh() },
    401,
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM agent_freezes").pluck().get(),
    1,
  );
});
