import { randomBytes, randomUUID } from "node:crypto";
import type { DB } from "../../database";
import { hash } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import {
  byId,
  findLogin,
  newProfile,
  revokeAll,
  securityEvent,
} from "./accountStore";
import { emailAddress, hashPassword, loginName } from "./credentials";

type MailKind = "reset" | "verify" | "claim";
export type MailOptions = {
  origin: string;
  sendMail?: (to: string, url: string, kind: string) => Promise<void>;
};

export function checkMail(options: MailOptions) {
  if (
    !options.sendMail &&
    !(
      process.env.EMAIL_API_URL?.startsWith("https://") &&
      process.env.EMAIL_API_KEY &&
      process.env.EMAIL_FROM
    )
  )
    throw new HttpError(503, "站点尚未配置邮件服务，请联系管理员。");
}

async function sendLink(
  db: DB,
  options: MailOptions,
  id: string,
  email: string,
  kind: MailKind,
) {
  checkMail(options);
  const token = randomBytes(32).toString("hex");
  const key = hash(token);
  const action = kind === "verify" ? "verify" : "reset";
  const url =
    new URL("/login.html", options.origin).href + "#" + action + "=" + token;
  db.prepare(
    `INSERT INTO site_tokens (token_hash,account_id,kind,expires) VALUES(?,?,?,?)
    ON CONFLICT(account_id,kind) DO UPDATE SET token_hash=excluded.token_hash,expires=excluded.expires`,
  ).run(key, id, kind, Date.now() + (kind === "reset" ? 30 : 60) * 60000);
  try {
    if (options.sendMail) return await options.sendMail(email, url, action);
    const subject =
      kind === "verify"
        ? "验证 AidaPass 邮箱"
        : kind === "claim"
          ? "认领 AidaPass 历史资料"
          : "重置 AidaPass 密码";
    const response = await fetch(process.env.EMAIL_API_URL!, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + process.env.EMAIL_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [email],
        subject,
        text:
          subject +
          "。仅在你本人发起此操作时打开以下链接，其他情况请忽略。\n" +
          url,
      }),
    });
    if (!response.ok) throw new Error("send");
  } catch {
    db.prepare("DELETE FROM site_tokens WHERE token_hash=?").run(key);
    throw new HttpError(503, "邮件未能送达，请稍后再试。");
  }
}

export async function registerAccount(
  db: DB,
  options: MailOptions,
  input: Record<string, unknown>,
) {
  const username = loginName(input.username);
  const email = emailAddress(input.email);
  checkMail(options);
  const password = await hashPassword(input.password);
  const id = randomUUID();
  const inserted = db
    .transaction(() => {
      db.prepare(
        "DELETE FROM site_accounts WHERE verified=0 AND created_at<?",
      ).run(Date.now() - 86400000);
      if (findLogin(db, username)) throw new HttpError(409, "该用户名不可用。");
      if (findLogin(db, email)) return false;
      db.prepare(
        "INSERT INTO site_accounts(id,username,email,password,created_at) VALUES(?,?,?,?,?)",
      ).run(id, username, email, password, Date.now());
      return true;
    })
    .immediate();
  if (inserted) {
    try {
      await sendLink(db, options, id, email, "verify");
    } catch (error) {
      db.prepare(
        `DELETE FROM site_accounts WHERE id=? AND verified=0 AND
        NOT EXISTS(SELECT 1 FROM site_tokens WHERE account_id=?)`,
      ).run(id, id);
      throw error;
    }
  }
}

export async function sendAccountLink(
  db: DB,
  options: MailOptions,
  value: unknown,
  kind: "verify" | "reset",
) {
  const email = emailAddress(value);
  checkMail(options);
  const account = findLogin(db, email);
  if (
    account &&
    account.password &&
    Boolean(account.verified) === (kind === "reset")
  )
    await sendLink(db, options, account.id, email, kind);
}

function lookupToken(db: DB, value: unknown, action: "verify" | "reset") {
  assert(
    typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
    "链接无效或已过期。",
  );
  const row = db
    .prepare(
      "SELECT account_id,kind FROM site_tokens WHERE token_hash=? AND expires>?",
    )
    .get(hash(value), Date.now()) as
    { account_id: string; kind: MailKind } | undefined;
  assert(
    row &&
      (row.kind === action || (row.kind === "claim" && action === "reset")),
    "链接无效或已过期。",
  );
  return row;
}

export function verifyEmail(db: DB, value: unknown) {
  db.transaction(() => {
    const { account_id: id } = lookupToken(db, value, "verify");
    const user = byId(db, id);
    assert(
      user && !user.verified && !user.profile_id && user.password,
      "请重新申请验证邮件。",
    );
    const profile = newProfile(db, id, user.username);
    db.prepare(
      "UPDATE site_accounts SET verified=1,profile_id=? WHERE id=?",
    ).run(profile, id);
    revokeAll(db, id);
    securityEvent(db, id, "email_verified");
  }).immediate();
}

export async function resetPassword(db: DB, value: unknown, next: unknown) {
  lookupToken(db, value, "reset");
  const password = await hashPassword(next);
  db.transaction(() => {
    const { account_id: id, kind } = lookupToken(db, value, "reset");
    db.prepare("UPDATE site_accounts SET verified=1,password=? WHERE id=?").run(
      password,
      id,
    );
    revokeAll(db, id);
    securityEvent(
      db,
      id,
      kind === "claim" ? "profile_claimed" : "password_reset",
    );
  }).immediate();
}

// Only the server CLI may associate a verified legacy profile with a new login.
// No public lookup by nickname/email and no reassignment of an existing login.
export async function inviteProfile(
  db: DB,
  options: MailOptions,
  input: Record<string, unknown>,
) {
  const username = loginName(input.username);
  const email = emailAddress(input.email);
  const profile = input.profileId;
  checkMail(options);
  const id = randomUUID();
  db.transaction(() => {
    assert(
      typeof profile === "string" &&
        !!db
          .prepare(
            `SELECT 1 FROM profiles p WHERE p.id=?
      AND NOT EXISTS(SELECT 1 FROM agent_clients c WHERE c.profile_id=p.id)
      AND NOT EXISTS(SELECT 1 FROM site_accounts u WHERE u.profile_id=p.id AND u.verified=1)`,
          )
          .get(profile),
      "请选择尚未绑定的历史用户资料。",
    );
    db.prepare(
      "DELETE FROM site_accounts WHERE profile_id=? AND verified=0 AND password IS NULL",
    ).run(profile);
    assert(
      !findLogin(db, username) && !findLogin(db, email),
      "账号或邮箱已被占用，请核对归属。",
    );
    db.prepare(
      "INSERT INTO site_accounts(id,username,email,profile_id,created_at) VALUES(?,?,?,?,?)",
    ).run(id, username, email, profile, Date.now());
    securityEvent(db, id, "profile_invited");
  }).immediate();
  await sendLink(db, options, id, email, "claim");
}
