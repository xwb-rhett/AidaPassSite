import { randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import type { DB } from "../../database";
import { hash, plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import type { ArticleRole } from "./articleRoles";
import {
  byId,
  findLogin,
  revokeAll,
  securityEvent,
  userView,
  type Account,
} from "./accountStore";
import {
  registerAccount,
  resetPassword,
  sendAccountLink,
  verifyEmail,
  type MailOptions,
} from "./accountMail";
import {
  consumeCode,
  hashPassword,
  newSecret,
  passwordMatches,
  sealSecret,
  validateCode,
} from "./credentials";

type Session = Account & {
  session_id: string;
  expires: number;
  pending_secret: string | null;
  pending_until: number | null;
};
type Options = MailOptions & {
  production?: boolean;
  sendRegistrationMail?: MailOptions["sendMail"];
};
const cookie = "aidapass_member";
const expired = () => new HttpError(401, "登录状态已失效，请重新登录。");
function sessionHash(req: Request) {
  const token = req
    .get("cookie")
    ?.match(/(?:^|;\s*)aidapass_member=([0-9a-f]{64})(?:;|$)/)?.[1];
  return token && hash(token);
}

function lookup(db: DB, req: Request) {
  const token = sessionHash(req);
  if (!token) return;
  return db
    .prepare(
      `SELECT u.*,p.owner_hash,p.nickname,s.id AS session_id,s.expires,s.pending_secret,s.pending_until
    FROM site_sessions s JOIN site_accounts u ON u.id=s.account_id JOIN profiles p ON p.id=u.profile_id
    WHERE s.token_hash=? AND s.expires>? AND u.verified=1`,
    )
    .get(token, Date.now()) as Session | undefined;
}

export function memberIdentity(db: DB, req: Request) {
  const user = lookup(db, req);
  if (!user) return;
  const { id, email, expires } = user;
  return { id, email, expires, verified: true, source: "site" as const };
}

function current(db: DB, req: Request) {
  const user = lookup(db, req);
  if (!user || req.get("X-AidaPass-Account") !== user.id) throw expired();
  return user;
}

// Call while holding the write lock. A concurrent session or role revocation
// must take effect even if the request already passed the router guard.
export function confirmMemberSession(db: DB, req: Request, profileId: string) {
  const user = current(db, req);
  if (user.profile_id !== profileId) throw expired();
  return user.id;
}

export function memberAuth(
  db: DB,
  roleFor: (hash: string) => ArticleRole,
): RequestHandler {
  return (req, res, next) => {
    const user = current(db, req);
    const role = roleFor(user.owner_hash);
    if (role.startsWith("agent-") || (role === "admin" && !user.mfa))
      throw new HttpError(403, "当前账号无法使用该权限。");
    res.locals.ownerHash = user.owner_hash;
    res.locals.articleRole = role;
    res.locals.memberId = user.id;
    res.locals.siteOwner = user.number === "000000";
    next();
  };
}

function run(
  handler: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

function authenticateAgain(db: DB, req: Request, original: Session) {
  const user = current(db, req);
  if (
    user.session_id !== original.session_id ||
    user.password !== original.password ||
    user.mfa !== original.mfa
  )
    throw expired();
  return user;
}

export function registerAccounts(
  app: Express,
  db: DB,
  options: Options,
  roleFor: (hash: string) => ArticleRole,
) {
  const cookieOptions = {
    httpOnly: true,
    secure: !!options.production,
    sameSite: "lax" as const,
    path: "/",
  };
  const limits = new Map<string, { count: number; until: number }>();
  function limit(key: string, max: number) {
    const now = Date.now();
    if (limits.size > 2048)
      for (const [id, item] of limits) if (item.until <= now) limits.delete(id);
    const bucket = limits.get(key);
    if (!bucket || bucket.until <= now) {
      if (limits.size >= 8192) throw new HttpError(429, "请稍后重试。");
      limits.set(key, { count: 1, until: now + 10 * 60000 });
    } else if (++bucket.count > max)
      throw new HttpError(429, "操作过于频繁，请稍后重试。");
  }
  app.use("/api/auth", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST") {
      assert(plainObject(req.body), "请使用 JSON 对象提交。");
      const path = req.path.toLowerCase().replace(/\/$/, "");
      if (path !== "/logout") limit("ip:" + req.ip, 60);
      if (["/register", "/resend", "/forgot"].includes(path)) {
        limit("mail:" + req.ip, 12);
        if (typeof req.body.email === "string")
          limit("to:" + hash(req.body.email.trim().toLowerCase()), 6);
      }
      if (["/mfa/setup", "/mfa/confirm", "/password"].includes(path))
        limit("factor:" + current(db, req).id, 12);
    }
    next();
  });

  app.get("/api/auth/session", (req, res) => {
    const user = lookup(db, req);
    res.json({ user: user ? userView(user) : null });
  });
  // Only the new-account request may use the loopback preview transport.
  // Resends, recovery, profile claims and assessments retain normal delivery.
  const registrationMail =
    !options.production && /^http:\/\/127\.0\.0\.1:\d+$/.test(options.origin)
      ? options.sendRegistrationMail
      : undefined;
  const registration = registrationMail
    ? { origin: options.origin, sendMail: registrationMail }
    : options;
  app.post(
    "/api/auth/register",
    run(async (req, res) => {
      await registerAccount(db, registration, req.body);
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/resend",
    run(async (req, res) => {
      await sendAccountLink(db, options, req.body.email, "verify");
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/forgot",
    run(async (req, res) => {
      await sendAccountLink(db, options, req.body.email, "reset");
      res.json({ ok: true });
    }),
  );
  app.post("/api/auth/verify", (req, res) => {
    verifyEmail(db, req.body.token);
    res.json({ ok: true });
  });
  app.post(
    "/api/auth/reset",
    run(async (req, res) => {
      await resetPassword(db, req.body.token, req.body.newPassword);
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/login",
    run(async (req, res) => {
      const { login, password, code } = req.body;
      assert(
        typeof login === "string" && login.trim() && login.length <= 254,
        "请输入用户名或邮箱。",
      );
      const match = findLogin(db, login.trim().toLowerCase());
      const key = "login:" + (match?.id ?? hash(login.trim().toLowerCase()));
      limit(key, 12);
      const valid = await passwordMatches(password, match?.password);
      if (!valid || !match) throw new HttpError(401, "账号或密码不正确。");
      if (!match.verified) throw new HttpError(403, "请先验证邮箱。");
      const result = db
        .transaction(() => {
          const user = byId(db, match.id);
          if (!user || user.password !== match.password || !user.verified)
            throw expired();
          const privileged = roleFor(user.owner_hash) === "admin";
          if (privileged && !user.mfa)
            throw new HttpError(403, "管理员必须开启二次验证。");
          if (user.mfa) {
            if (code === undefined || code === "") return;
            consumeCode(db, user.id, code);
          }
          const token = randomBytes(32).toString("hex");
          const maxAge = privileged ? 12 * 3600000 : 14 * 86400000;
          const now = Date.now();
          db.prepare(
            "DELETE FROM site_sessions WHERE expires<=? OR token_hash=?",
          ).run(now, sessionHash(req) ?? null);
          db.prepare("DELETE FROM site_tokens WHERE expires<=?").run(now);
          db.prepare(
            `INSERT INTO site_sessions (id,account_id,token_hash,device,created_at,expires)
        VALUES (?,?,?,?,?,?)`,
          ).run(
            randomUUID(),
            user.id,
            hash(token),
            (req.get("User-Agent") || "未知设备").slice(0, 180),
            now,
            now + maxAge,
          );
          db.prepare(
            `DELETE FROM site_sessions WHERE id IN (
        SELECT id FROM site_sessions WHERE account_id=? ORDER BY created_at DESC,rowid DESC LIMIT -1 OFFSET 10)`,
          ).run(user.id);
          securityEvent(db, user.id, "login");
          return { user: userView(user), token, maxAge };
        })
        .immediate();
      if (!result) {
        res.json({ mfaRequired: true });
        return;
      }
      limits.delete(key);
      res.cookie(cookie, result.token, {
        ...cookieOptions,
        maxAge: result.maxAge,
      });
      res.json({ user: result.user });
    }),
  );
  app.post("/api/auth/logout", (req, res) => {
    const user = lookup(db, req);
    const expected = req.get("X-AidaPass-Account");
    if (user && expected !== undefined && user.id !== expected) throw expired();
    if (user)
      db.prepare("DELETE FROM site_sessions WHERE id=?").run(user.session_id);
    res.clearCookie(cookie, cookieOptions);
    res.json({ ok: true });
  });
  app.get("/api/auth/sessions", (req, res) => {
    const user = current(db, req);
    const rows = db
      .prepare(
        `SELECT id,created_at,expires,device FROM site_sessions
      WHERE account_id=? AND expires>? ORDER BY created_at DESC`,
      )
      .all(user.id, Date.now()) as {
      id: string;
      created_at: number;
      expires: number;
      device: string;
    }[];
    res.json({
      items: rows.map((row) => ({
        id: row.id,
        current: row.id === user.session_id,
        createdAt: new Date(row.created_at).toISOString(),
        expiresAt: new Date(row.expires).toISOString(),
        device: row.device,
      })),
    });
  });
  app.delete("/api/auth/sessions/:id", (req, res) => {
    const user = current(db, req);
    const result = db
      .prepare("DELETE FROM site_sessions WHERE id=? AND account_id=?")
      .run(req.params.id, user.id);
    if (!result.changes) throw new HttpError(404, "此登录会话不存在。");
    if (req.params.id === user.session_id)
      res.clearCookie(cookie, cookieOptions);
    securityEvent(db, user.id, "session_revoked");
    res.json({ ok: true });
  });
  app.post(
    "/api/auth/password",
    run(async (req, res) => {
      const user = current(db, req);
      const { currentPassword, newPassword, code } = req.body;
      assert(
        await passwordMatches(currentPassword, user.password),
        "当前密码不正确。",
      );
      assert(currentPassword !== newPassword, "新密码需与当前密码不同。");
      const digest = await hashPassword(newPassword);
      db.transaction(() => {
        authenticateAgain(db, req, user);
        if (user.mfa) consumeCode(db, user.id, code);
        db.prepare("UPDATE site_accounts SET password=? WHERE id=?").run(
          digest,
          user.id,
        );
        revokeAll(db, user.id);
        securityEvent(db, user.id, "password_changed");
      }).immediate();
      res.clearCookie(cookie, cookieOptions);
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/mfa/setup",
    run(async (req, res) => {
      const user = current(db, req);
      assert(!user.mfa, "已绑定验证器。");
      assert(
        await passwordMatches(req.body.password, user.password),
        "密码不正确。",
      );
      authenticateAgain(db, req, user);
      const secret = newSecret();
      db.prepare(
        "UPDATE site_sessions SET pending_secret=?,pending_until=? WHERE id=?",
      ).run(
        sealSecret(db, user.id, secret),
        Date.now() + 600000,
        user.session_id,
      );
      res.json({
        secret,
        uri:
          "otpauth://totp/AidaPass:" +
          encodeURIComponent(user.username) +
          "?secret=" +
          secret +
          "&issuer=AidaPass",
      });
    }),
  );
  app.post("/api/auth/mfa/confirm", (req, res) => {
    db.transaction(() => {
      const user = current(db, req);
      assert(
        !user.mfa &&
          user.pending_secret &&
          user.pending_until &&
          user.pending_until > Date.now(),
        "请重新开始绑定验证器。",
      );
      const step = validateCode(
        db,
        user.id,
        user.pending_secret,
        req.body.code,
      );
      db.prepare("UPDATE site_accounts SET mfa=?,mfa_step=? WHERE id=?").run(
        user.pending_secret,
        step,
        user.id,
      );
      db.prepare(
        "UPDATE site_sessions SET pending_secret=NULL,pending_until=NULL WHERE id=?",
      ).run(user.session_id);
      db.prepare("DELETE FROM site_sessions WHERE account_id=? AND id<>?").run(
        user.id,
        user.session_id,
      );
      securityEvent(db, user.id, "mfa_enabled");
    }).immediate();
    res.json({ ok: true });
  });
}
