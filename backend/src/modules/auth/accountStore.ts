import { randomUUID } from "node:crypto";
import type { DB } from "../../database";
import { hash } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import { emailAddress, hashPassword, sealSecret } from "./credentials";

export function migrateAccounts(db: DB) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS site_accounts (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT,
    profile_id TEXT UNIQUE REFERENCES profiles(id),
    verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
    number TEXT UNIQUE CHECK(number IS NULL OR number='000000'),
    mfa TEXT, mfa_step INTEGER NOT NULL DEFAULT -1, created_at INTEGER NOT NULL,
    CHECK(number IS NULL OR (username='admin' AND verified=1 AND mfa IS NOT NULL)),
    CHECK(verified=0 OR (password IS NOT NULL AND profile_id IS NOT NULL))
  );
  CREATE TABLE IF NOT EXISTS site_sessions (
    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE,
    account_id TEXT NOT NULL REFERENCES site_accounts(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL, expires INTEGER NOT NULL, device TEXT NOT NULL,
    pending_secret TEXT, pending_until INTEGER
  );
  CREATE INDEX IF NOT EXISTS site_session_account ON site_sessions(account_id);
  CREATE INDEX IF NOT EXISTS site_session_expiry ON site_sessions(expires);
  CREATE TABLE IF NOT EXISTS site_tokens (
    token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES site_accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('verify','reset','claim')), expires INTEGER NOT NULL,
    UNIQUE(account_id,kind)
  );
  CREATE TABLE IF NOT EXISTS site_security_events (
    id INTEGER PRIMARY KEY, account_id TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL
  );
  `);
}

export type Account = {
  id: string;
  username: string;
  email: string;
  number: string | null;
  password: string | null;
  profile_id: string | null;
  verified: number;
  mfa: string | null;
  owner_hash: string;
  nickname: string;
};

const fields = `SELECT u.*,p.nickname,p.owner_hash FROM site_accounts u
  LEFT JOIN profiles p ON p.id=u.profile_id`;

export function findLogin(db: DB, login: string) {
  return db
    .prepare(fields + " WHERE u.username=? OR u.email=?")
    .get(login, login) as Account | undefined;
}

export function byId(db: DB, id: string) {
  return db.prepare(fields + " WHERE u.id=?").get(id) as Account | undefined;
}

export function userView(user: Account) {
  return {
    id: user.id,
    username: user.username,
    name: user.nickname,
    email: user.email,
    number: user.number,
    role: user.number === "000000" ? "super_admin" : "member",
    mfa: !!user.mfa,
  };
}

export function securityEvent(db: DB, id: string, action: string) {
  db.prepare(
    "INSERT INTO site_security_events (account_id,action,at) VALUES(?,?,?)",
  ).run(id, action, Date.now());
}

export function revokeAll(db: DB, id: string) {
  db.prepare("DELETE FROM site_sessions WHERE account_id=?").run(id);
  db.prepare("DELETE FROM site_tokens WHERE account_id=?").run(id);
}

export function newProfile(db: DB, id: string, username: string) {
  const profileId = randomUUID();
  db.prepare(
    "INSERT INTO profiles (id,owner_hash,nickname) VALUES (?,?,?)",
  ).run(profileId, hash("aidapass:member:" + id), username.slice(0, 20));
  return profileId;
}

type OwnerInput = {
  email: string;
  password: string;
  secret: string;
  confirmedStep?: number;
};
export async function bootstrapOwner(db: DB, input: OwnerInput) {
  const email = emailAddress(input.email);
  const id = randomUUID();
  const secret = sealSecret(db, id, input.secret);
  const password = await hashPassword(input.password);
  return db
    .transaction(() => {
      if (
        db.prepare("SELECT 1 FROM site_accounts WHERE number IS NOT NULL").get()
      )
        throw new HttpError(409, "0 号管理员已经初始化。");
      assert(!findLogin(db, email), "该邮箱已被占用。");
      const profile = newProfile(db, id, "admin");
      db.prepare(
        `INSERT INTO site_accounts(id,username,email,password,profile_id,verified,number,mfa,mfa_step,created_at)
      VALUES (?,'admin',?,?,?,1,'000000',?,?,?)`,
      ).run(
        id,
        email,
        password,
        profile,
        secret,
        input.confirmedStep ?? -1,
        Date.now(),
      );
      securityEvent(db, id, "owner_created");
      return { id, username: "admin", number: "000000" };
    })
    .immediate();
}

// Local disaster recovery rotates both factors. It cannot create another owner.
export async function recoverOwner(db: DB, input: OwnerInput & { id: string }) {
  const email = emailAddress(input.email);
  const password = await hashPassword(input.password);
  db.transaction(() => {
    const owner = findLogin(db, email);
    assert(
      owner && owner.id === input.id && owner.number === "000000",
      "管理员身份不匹配。",
    );
    const encrypted = sealSecret(db, owner.id, input.secret);
    db.prepare(
      "UPDATE site_accounts SET password=?,mfa=?,mfa_step=? WHERE id=?",
    ).run(password, encrypted, input.confirmedStep ?? -1, owner.id);
    revokeAll(db, owner.id);
    securityEvent(db, owner.id, "owner_recovered");
  }).immediate();
}
