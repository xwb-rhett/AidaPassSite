import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { bootstrapOwner } from "../dist/app.js";
import { attachmentSite } from "./native-attachment-fixture.mjs";

export function ownerCode() {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", Buffer.alloc(20)).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}

export async function ownerSite(t, options) {
  const previousKey = process.env.AIDAPASS_AUTH_KEY;
  process.env.AIDAPASS_AUTH_KEY = randomBytes(32).toString("hex");
  t.after(() => {
    if (previousKey === undefined) delete process.env.AIDAPASS_AUTH_KEY;
    else process.env.AIDAPASS_AUTH_KEY = previousKey;
  });
  const site = await attachmentSite(t, options);
  const { db, login } = site;
  const password = randomBytes(24).toString("hex");
  // The isolated owner's Base32 secret decodes to twenty zero bytes.
  await bootstrapOwner(db, {
    email: "chief@example.test",
    secret: "A".repeat(32),
    password,
  });
  const loginOwner = () =>
    login({ login: "admin", password, code: ownerCode() });
  return { ...site, admin: await loginOwner(), loginOwner };
}

export async function newsroom(t) {
  const site = await ownerSite(t);
  const { admin, register, login, write } = site;
  const author = await login(await register("writer"));
  const reviewer = await login(await register("editor"));
  const reader = await login(await register("reader"));
  const { profile } = await write(reviewer, "/api/profile/card", "GET");
  const assign = (role, version) =>
    write(admin, "/api/operations/users/" + profile.id, "PATCH", {
      version,
      role,
      reason: "核对审核权限变更后的访问范围",
    });
  return { ...site, author, reviewer, reader, assign };
}

// Model a second server committing a change while the request is waiting
// for the SQLite writer lock. Do not rely on sleep or a scheduling race.
export function beforeWrite(t, db, change) {
  const transaction = db.transaction;
  t.mock.method(
    db,
    "transaction",
    function (...args) {
      change();
      return transaction.apply(this, args);
    },
    { times: 1 },
  );
}

export function revokeBeforeWrite(t, db, headers) {
  beforeWrite(t, db, () => {
    const { changes } = db
      .prepare("DELETE FROM site_sessions WHERE account_id=?")
      .run(headers["X-AidaPass-Account"]);
    assert.equal(changes, 1);
  });
}
