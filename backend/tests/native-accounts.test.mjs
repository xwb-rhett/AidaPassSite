import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp, bootstrapOwner } from "../dist/app.js";
import { openDatabase, SCHEMA_VERSION } from "../dist/database.js";

const cli = join(import.meta.dirname, "../dist/cli.js");
const origin = "https://accounts.example.test";
const password = () => randomBytes(24).toString("hex");
const key = randomBytes(32).toString("hex");
const secret = "A".repeat(32);
function code(offset = 0, keyBytes = Buffer.alloc(20)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const mac = createHmac("sha1", keyBytes).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-auth-"));
  const filename = join(dir, "site.sqlite");
  const mail = join(dir, "mail.json");
  const mock = join(dir, "mail.mjs");
  writeFileSync(
    mock,
    `import { writeFileSync } from "node:fs";
    globalThis.fetch = async (url,options) => {
      if(url !== "https://mail.example.test/") throw new Error("bad destination");
      writeFileSync(process.env.TEST_INBOX,options.body);
      return new Response(null,{status:204});
    };`,
  );
  const cleanup = [];
  t.after(async () => {
    for (const close of cleanup) await close();
    rmSync(dir, { recursive: true, force: true });
  });
  const run = (command, input, override = {}, args = []) =>
    spawnSync(
      process.execPath,
      ["--import", pathToFileURL(mock).href, cli, command, ...args],
      {
        encoding: "utf8",
        input: JSON.stringify(input || {}),
        env: {
          ...process.env,
          NODE_OPTIONS: "",
          DATABASE_PATH: filename,
          APP_ORIGIN: origin,
          AIDAPASS_AUTH_KEY: key,
          EMAIL_API_URL: "https://mail.example.test/",
          EMAIL_API_KEY: "stub",
          EMAIL_FROM: "accounts@example.test",
          TEST_INBOX: mail,
          ...override,
        },
      },
    );
  return { filename, run, mail, start: () => serve(cleanup, filename) };
}

async function serve(cleanup, filename) {
  const db = openDatabase(filename);
  const inbox = [];
  const app = createApp(db, {
    origin,
    production: true,
    sendMail: async (to, url) => {
      inbox.push({ to, url });
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanup.push(async () => {
    app.emit("shutdown");
    const done = once(server, "close");
    server.close();
    server.closeAllConnections();
    await done;
    db.close();
  });
  const call = async (path, body, headers = {}, status = 200, method) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          ...headers,
        },
        body: JSON.stringify(body),
        method: method || (body ? "POST" : "GET"),
      },
    );
    const data = await res.json();
    assert.equal(res.status, status, path + " " + (data.error || ""));
    const setCookie = res.headers.get("set-cookie");
    return {
      ...data,
      setCookie,
      headers: {
        Cookie: setCookie?.split(";")[0],
        "X-AidaPass-Account": data.user?.id,
      },
    };
  };
  return { db, inbox, call };
}

test("owner initialization is offline, unique and bound to one UUID; recovery invalidates old sessions and links", async (t) => {
  setEnv(t, "AIDAPASS_AUTH_KEY", key);
  const { run, start } = fixture(t);
  const input = { email: "owner@example.test", password: password(), secret };
  assert.notEqual(run("init-owner", input).status, 0);
  assert.equal(run("migrate").status, 0);
  assert.notEqual(
    run("init-owner", input, { AIDAPASS_AUTH_KEY: "" }).status,
    0,
  );
  assert.notEqual(run("init-owner", input, {}, ["unexpected"]).status, 0);
  const result = run("init-owner", input);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(
    !result.stdout.includes(input.password) && !result.stdout.includes(secret),
  );
  assert.notEqual(run("init-owner", input).status, 0);
  const { db, inbox, call } = await start();
  const owner = db.prepare("SELECT * FROM site_accounts").get();
  assert.ok(result.stdout.includes(owner.id));
  assert.equal(owner.number, "000000");
  assert.equal(owner.username, "admin");
  assert.match(owner.password, /^scrypt-v1:/);
  assert.notEqual(owner.mfa, secret);
  const login = { login: "admin", password: input.password };
  assert.equal((await call("auth/login", login)).mfaRequired, true);
  const otp = code();
  const signed = await call("auth/login", { ...login, code: otp });
  assert.equal(signed.user.id, owner.id);
  assert.match(signed.setCookie, /HttpOnly; Secure; SameSite=Lax/i);
  assert.match(signed.setCookie, /Max-Age=43200/);
  assert.notEqual(
    db.prepare("SELECT token_hash FROM site_sessions").pluck().get(),
    signed.headers.Cookie.split("=")[1],
  );
  await call("auth/login", { ...login, code: otp }, {}, 400);
  await call(
    "operations/session",
    undefined,
    { Cookie: signed.headers.Cookie },
    401,
  );
  await call(
    "operations/session",
    undefined,
    { ...signed.headers, "X-AidaPass-Account": "another" },
    401,
  );
  await call(
    "operations/session",
    undefined,
    { ...signed.headers, Authorization: "Bearer ops-admin" },
    401,
  );
  await call("auth/forgot", { email: input.email });
  assert.equal(inbox.length, 1);
  const token = inbox[0].url.split("#reset=")[1];
  assert.notEqual(
    db.prepare("SELECT token_hash FROM site_tokens").pluck().get(),
    token,
  );
  const update = {
    ...input,
    id: owner.id,
    password: password(),
    secret: "B".repeat(32),
  };
  assert.notEqual(
    run("recover-owner", update, {
      AIDAPASS_AUTH_KEY: password() + "00".repeat(8),
    }).status,
    0,
  );
  assert.notEqual(
    run("recover-owner", { ...update, id: "different" }).status,
    0,
  );
  assert.equal(
    (await call("operations/session", undefined, signed.headers)).owner,
    true,
  );
  assert.equal(run("recover-owner", update).status, 0);
  assert.equal(
    (await call("auth/session", undefined, signed.headers)).user,
    null,
  );
  await call("auth/login", login, {}, 401);
  await call("auth/reset", { token, newPassword: password() }, {}, 400);
  assert.equal(
    (
      await call("auth/login", {
        login: input.email,
        password: update.password,
      })
    ).mfaRequired,
    true,
  );
  const updated = db.prepare("SELECT * FROM site_accounts").get();
  assert.equal(updated.id, owner.id);
  assert.equal(updated.profile_id, owner.profile_id);
  assert.notEqual(updated.mfa, owner.mfa);
});

test("grant and revoke require a fresh owner code and immediately invalidate the target's session", async (t) => {
  setEnv(t, "AIDAPASS_AUTH_KEY", key);
  let now = Date.UTC(2026, 11, 16);
  t.mock.method(Date, "now", () => now);
  const { db, call, inbox } = await fixture(t).start();
  const owner = {
    email: "owner@example.test",
    password: password(),
    secret,
    confirmedStep: Math.floor(now / 30000),
  };
  await bootstrapOwner(db, owner);
  const login = () =>
    call("auth/login", {
      login: "admin",
      password: owner.password,
      code: code(),
    });
  await call(
    "auth/login",
    { login: "admin", password: owner.password, code: code() },
    {},
    400,
  );
  now += 30000;
  const root = await login();
  const adminProfile = (await call("profile/card", undefined, root.headers))
    .profile.id;
  const user = {
    username: "daily",
    email: "daily@example.test",
    password: password(),
  };
  await call("auth/register", user);
  await call("auth/verify", { token: inbox[0].url.split("#verify=")[1] });
  const credentials = { login: user.username, password: user.password };
  const member = await call("auth/login", credentials);
  const target = (await call("profile/card", undefined, member.headers)).profile
    .id;
  const edit = (id, headers, role, version, otp, status) =>
    call(
      "operations/users/" + id,
      { role, version, code: otp },
      headers,
      status,
      "PATCH",
    );
  await edit(target, root.headers, "admin", 0, code(), 400);
  const setup = await call(
    "auth/mfa/setup",
    { password: user.password },
    member.headers,
  );
  const bits = Array.from(setup.secret, (c) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const bytes = Buffer.from(
    bits.match(/.{8}/g).map((value) => parseInt(value, 2)),
  );
  await call("auth/mfa/confirm", { code: code(0, bytes) }, member.headers);
  const requestReset = async () => {
    await call("auth/forgot", { email: user.email });
    const link = inbox.at(-1);
    assert.equal(link.to, user.email);
    assert.match(link.url, /#reset=[a-f0-9]{64}$/);
    return link.url.split("#reset=")[1];
  };
  const beforeGrant = await requestReset();
  await edit(target, root.headers, "admin", 0, code(), 400);
  now += 30000;
  await edit(target, root.headers, "admin", 0, code(), 200);
  await call(
    "auth/reset",
    { token: beforeGrant, newPassword: password() },
    {},
    400,
  );
  await call("operations/session", undefined, member.headers, 401);
  const promoted = await call("auth/login", {
    ...credentials,
    code: code(0, bytes),
  });
  assert.equal(
    (await call("operations/session", undefined, promoted.headers)).role,
    "admin",
  );
  await edit(adminProfile, promoted.headers, "author", 0, code(), 403);
  await edit(target, promoted.headers, "author", 1, code(), 403);
  await edit(target, root.headers, "author", 1, code(), 400);
  now += 30000;
  const other = await call("auth/login", {
    ...credentials,
    code: code(0, bytes),
  });
  const beforeRemoval = await requestReset();
  // Simulate failure after revoking sessions but before recording the role.
  const log = t.mock.method(console, "error", () => {});
  db.exec(`CREATE TEMP TRIGGER fail_role_log BEFORE INSERT ON profile_role_history
    BEGIN SELECT RAISE(ABORT, 'role history unavailable'); END`);
  await edit(target, root.headers, "author", 1, code(), 500);
  db.exec("DROP TRIGGER fail_role_log");
  log.mock.restore();
  for (const device of [promoted, other]) {
    assert.equal(
      (await call("operations/session", undefined, device.headers)).role,
      "admin",
    );
  }
  assert.equal(
    db
      .prepare("SELECT count(*) FROM site_tokens WHERE kind='reset'")
      .pluck()
      .get(),
    1,
  );
  now += 30000;
  await edit(target, root.headers, "author", 1, code(), 200);
  await call("operations/session", undefined, promoted.headers, 401);
  await call("operations/session", undefined, other.headers, 401);
  await call(
    "auth/reset",
    { token: beforeRemoval, newPassword: password() },
    {},
    400,
  );
  const demoted = await call("auth/login", {
    ...credentials,
    code: code(0, bytes),
  });
  await call("operations/session", undefined, demoted.headers, 403);
  assert.deepEqual(
    db.prepare("SELECT reason FROM profile_role_history").pluck().all(),
    ["", ""],
  );
});

function setEnv(t, name, value) {
  const before = process.env[name];
  process.env[name] = value;
  t.after(() => {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  });
}

test("v13 migration keeps authors, grants and assessments separate until a verified profile claim", async (t) => {
  setEnv(t, "ARTICLE_ROLES", JSON.stringify({ legacy: "admin" }));
  const { filename, run, mail, start } = fixture(t);
  const old = openDatabase(filename);
  old.exec(`
    DROP INDEX ability_attempt_site_owner;
    ALTER TABLE ability_attempts DROP COLUMN site_account_id;
    DROP TABLE site_sessions; DROP TABLE site_tokens; DROP TABLE site_accounts; DROP TABLE site_security_events;
    DROP TABLE profile_role_history;
    CREATE TABLE profile_role_history (
      id INTEGER PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES profiles(id),
      version INTEGER NOT NULL, actor_profile_id TEXT NOT NULL REFERENCES profiles(id),
      from_role TEXT NOT NULL CHECK(from_role IN ('author','creator','reviewer')),
      to_role TEXT NOT NULL CHECK(to_role IN ('author','creator','reviewer')),
      reason TEXT NOT NULL,at TEXT NOT NULL,UNIQUE(profile_id,version));
    INSERT INTO profiles(id,owner_hash,nickname) VALUES ('original','oldhash','legacy'),('operator','oldop','operator');
    INSERT INTO profile_role_history VALUES (15,'original',1,'operator','author','reviewer','old role','2026-01-01');
    INSERT INTO articles(id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at,profile_id)
      VALUES('oldpost','orig','hash','news','original','summary','body','tag','legacy','2026-01-01','original');
    INSERT INTO ability_accounts VALUES ('exam','person@example.test','digest',1,'2026-01-01');
    INSERT INTO ability_attempts(id,visitor_id,account_id,mode,questions,versions,created_at,updated_at)
      VALUES('paper','visitor','exam','quick','[]','{}','2026-01-01','2026-01-02');
    PRAGMA user_version=13;`);
  old.close();
  const invite = {
    profileId: "original",
    username: "claimant",
    email: "person@example.test",
  };
  assert.notEqual(run("invite-profile", invite).status, 0);
  const { db, call, inbox } = await start();
  assert.equal(db.pragma("user_version", { simple: true }), SCHEMA_VERSION);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  assert.deepEqual(
    db.prepare("SELECT id,version,to_role FROM profile_role_history").get(),
    { id: 15, version: 1, to_role: "reviewer" },
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM site_accounts").pluck().get(),
    0,
  );
  const other = {
    username: "legacy",
    email: "other@example.test",
    password: password(),
  };
  await call("auth/register", { ...other, username: "ADMIN" }, {}, 400);
  await call("auth/register", other);
  await call("auth/verify", { token: inbox[0].url.split("#verify=")[1] });
  const { headers } = await call("auth/login", {
    login: other.email,
    password: other.password,
  });
  const card = await call("profile/card", undefined, headers);
  assert.equal(card.articleRole, "author");
  assert.notEqual(card.profile.id, "original");
  assert.deepEqual((await call("profile", undefined, headers)).managed, []);
  assert.notEqual(
    run("invite-profile", { ...invite, email: other.email }).status,
    0,
  );
  const result = run("invite-profile", invite);
  assert.equal(result.status, 0, result.stderr);
  const letter = JSON.parse(readFileSync(mail, "utf8"));
  const token = letter.text.split("#reset=")[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.ok(!result.stdout.includes(token));
  assert.deepEqual(letter.to, [invite.email]);
  await call("auth/verify", { token }, {}, 400);
  const newPassword = password();
  await call("auth/reset", { token, newPassword });
  await call("auth/reset", { token, newPassword }, {}, 400);
  const signed = await call("auth/login", {
    login: invite.username,
    password: newPassword,
  });
  const profile = await call("profile", undefined, signed.headers);
  assert.equal(profile.profile.id, "original");
  assert.equal(profile.articles[0].id, "oldpost");
  assert.equal(
    (await call("profile/card", undefined, signed.headers)).articleRole,
    "reviewer",
  );
  assert.equal(
    (await call("operations/session", undefined, signed.headers)).role,
    "reviewer",
  );
  const ability = await call("ability", undefined, signed.headers);
  assert.deepEqual(ability.account, {
    source: "site",
    email: invite.email,
    verified: true,
  });
  assert.deepEqual(ability.attempts, []);
  assert.equal(
    db
      .prepare("SELECT account_id FROM ability_attempts WHERE id='paper'")
      .pluck()
      .get(),
    "exam",
  );
  assert.notEqual(
    run("invite-profile", {
      ...invite,
      email: "third@example.test",
      username: "new_claim",
    }).status,
    0,
  );
  await call("auth/forgot", { email: invite.email });
  db.exec(`
    INSERT INTO ability_sessions VALUES('stale','exam',1999999999999);
    INSERT INTO ability_tokens VALUES('unused','exam','reset',1999999999999);`);
  assert.equal(run("expire-sessions").status, 0);
  for (const table of [
    "site_sessions",
    "site_tokens",
    "ability_sessions",
    "ability_tokens",
  ])
    assert.equal(
      db
        .prepare("SELECT count(*) FROM " + table)
        .pluck()
        .get(),
      0,
    );
  assert.equal(
    (await call("auth/session", undefined, signed.headers)).user,
    null,
  );
  assert.equal(
    db.prepare("SELECT count(*) FROM ability_attempts").pluck().get(),
    1,
  );
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});
