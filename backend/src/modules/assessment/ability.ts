import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { DB } from "../../database";
import { memberIdentity } from "../auth/accounts";
import {
  dimensions,
  form,
  publicQuestion,
  validateAnswers,
  score,
} from "./ability-bank";
const scrypt = promisify(scryptCallback);
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const stamp = () => new Date().toISOString();
const versions = {
  framework: "ACF-2.0",
  bank: "2.0.0",
  form: "2.0.0",
  scoring: "2.0.0",
  report: "2.0.0",
};
class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const check = (v: unknown, m: string, status = 400) => {
  if (!v) throw new Failure(status, m);
};
export function migrateAbility(db: DB) {
  db.exec(`
CREATE TABLE IF NOT EXISTS ability_accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,verified INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ability_sessions(token TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES ability_accounts(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ability_tokens(token TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES ability_accounts(id) ON DELETE CASCADE,kind TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ability_versions(id TEXT PRIMARY KEY,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ability_attempts(id TEXT PRIMARY KEY,visitor_id TEXT NOT NULL,account_id TEXT REFERENCES ability_accounts(id) ON DELETE CASCADE,mode TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'draft',revision INTEGER NOT NULL DEFAULT 0,answers TEXT NOT NULL DEFAULT '{}',prediction INTEGER,questions TEXT NOT NULL,versions TEXT NOT NULL,report TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ability_attempt_owner ON ability_attempts(account_id,visitor_id);
CREATE TABLE IF NOT EXISTS ability_events(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,mode TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ability_deletions(id TEXT PRIMARY KEY,deleted_at TEXT NOT NULL);
`);
  if (
    !db
      .prepare(
        "SELECT 1 FROM pragma_table_info('ability_attempts') WHERE name='site_account_id'",
      )
      .get()
  )
    db.exec(`ALTER TABLE ability_attempts ADD COLUMN site_account_id TEXT
      REFERENCES site_accounts(id) ON DELETE CASCADE
      CHECK (site_account_id IS NULL OR account_id IS NULL)`);
  db.exec(`CREATE INDEX IF NOT EXISTS ability_attempt_site_owner
    ON ability_attempts(site_account_id,updated_at) WHERE site_account_id IS NOT NULL`);
  db.prepare("INSERT OR IGNORE INTO ability_versions VALUES (?,?)").run(
    "2.0.0",
    JSON.stringify({
      versions,
      status: "internal",
      questions: [...form("quick"), ...form("full")],
    }),
  );
}
export function abilityRouter(
  db: DB,
  options: {
    origin: string;
    production?: boolean;
    sendMail?: (to: string, url: string, kind: string) => Promise<void>;
  },
) {
  const router = Router();
  const mailReady =
    !!options.sendMail ||
    !!(
      process.env.EMAIL_API_URL &&
      process.env.EMAIL_API_KEY &&
      process.env.EMAIL_FROM
    );
  const enabled = (mode: string) =>
    process.env[
      mode === "quick" ? "ABILITY_QUICK_ENABLED" : "ABILITY_FULL_ENABLED"
    ] === "true" ||
    (!options.production &&
      process.env[
        mode === "quick" ? "ABILITY_QUICK_ENABLED" : "ABILITY_FULL_ENABLED"
      ] !== "false");
  const event = (kind: string, mode?: string) =>
    db
      .prepare(
        "INSERT INTO ability_events(kind,mode,created_at) VALUES (?,?,?)",
      )
      .run(kind, mode || null, stamp());
  const cookie = {
    httpOnly: true,
    secure: !!options.production,
    sameSite: "lax" as const,
    path: "/",
  };
  const wrapper = (fn: any) => (req: any, res: any, next: any) =>
    Promise.resolve()
      .then(() => fn(req, res))
      .catch(next);
  const limits = new Map<string, { count: number; end: number }>();
  const guest = "account_id IS NULL AND site_account_id IS NULL";
  const visible =
    "(account_id=? OR site_account_id=? OR (" + guest + " AND visitor_id=?))";
  function identify(req: Request, res: Response) {
    const now = Date.now();
    const token = req
      .get("cookie")
      ?.match(/(?:^|;\s*)aidapass_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    const site = memberIdentity(db, req);
    const account =
      site ??
      (token
        ? (db
            .prepare(
              "SELECT a.*,s.expires,'ability' AS source FROM ability_accounts a JOIN ability_sessions s ON s.account_id=a.id WHERE s.token=? AND s.expires>?",
            )
            .get(hash(token), now) as any)
        : null);
    // Scope detects stale tabs. Permissions come only from the session.
    const key = site ? "site:" + site.id : (account?.id ?? "");
    const scope = hash("ability:" + res.locals.visitorId + ":" + key);
    const expected = req.get("X-Ability-Scope");
    if (
      expected !== undefined ||
      (site && /^\/attempts(?:\/|$)/i.test(req.path))
    )
      check(expected === scope, "测评身份已变化，请重新选择记录。", 412);
    res.locals.account = account;
    res.locals.scope = scope;
    res.locals.owners = [site ? null : (account?.id ?? null), site?.id ?? null];
    db.prepare(
      "DELETE FROM ability_attempts WHERE " + guest + " AND updated_at < ?",
    ).run(new Date(now - 30 * 86400000).toISOString());
    db.prepare("DELETE FROM ability_sessions WHERE expires<?").run(now);
    db.prepare("DELETE FROM ability_tokens WHERE expires<?").run(now);
    return account;
  }
  router.use("/auth", (req, res, next) => {
    const account = identify(req, res);
    if (
      account?.source === "site" &&
      /^\/(?:register|login|logout|account)\/?$/i.test(req.path)
    )
      throw new Failure(409, "当前已登录主站，请通过主站管理账号。");
    const now = Date.now();
    for (const [k, b] of limits) if (b.end < now) limits.delete(k);
    const key = req.ip || "unknown";
    const b = limits.get(key) || { count: 0, end: now + 900000 };
    limits.set(key, b);
    if (++b.count > 20) throw new Failure(429, "操作较多，请 15 分钟后重试。");
    next();
  });

  // Resolve the session and ownership under the same lock as the write.
  function attemptHandler(
    fn: (req: Request, res: Response) => unknown,
  ): RequestHandler {
    const run = db.transaction((req: Request, res: Response) => {
      identify(req, res);
      return fn(req, res);
    });
    return (req, res) => {
      res.json(run.immediate(req, res));
    };
  }
  function requireFull(res: Response) {
    check(res.locals.account, "请先登录或注册，再开始完整测评。", 401);
    check(res.locals.account.verified, "请先验证邮箱。", 403);
  }
  const bound = (a: any) => !!(a.account_id || a.site_account_id);
  const own = (id: string, res: Response) => {
    const a = db
      .prepare("SELECT * FROM ability_attempts WHERE id=? AND " + visible)
      .get(id, ...res.locals.owners, res.locals.visitorId) as any;
    check(a, "记录不存在或不属于当前身份。", 404);
    if (a.mode === "full") requireFull(res);
    return a;
  };
  const view = (a: any) => {
    const reportLimited = a.mode === "quick";
    const locked = !reportLimited && !bound(a);
    const report = a.report && !locked ? JSON.parse(a.report) : null;
    return {
      bound: bound(a),
      reportLimited,
      id: a.id,
      mode: a.mode,
      status: a.status,
      revision: a.revision,
      answers: JSON.parse(a.answers),
      prediction: a.prediction,
      questions: JSON.parse(a.questions).map(publicQuestion),
      versions: JSON.parse(a.versions),
      updatedAt: a.updated_at,
      locked,
      report:
        report && reportLimited
          ? {
              dimensions: report.dimensions.map(
                ({ id, name, score, count }: any) => ({
                  id,
                  name,
                  score,
                  count,
                }),
              ),
              versions: report.versions,
            }
          : report,
    };
  };
  router.get(
    "/",
    attemptHandler((_req, res) => {
      const { account, scope, owners, visitorId } = res.locals;
      return {
        status: "internal",
        enabled: enabled("quick"),
        fullEnabled: enabled("full"),
        canStartFull: enabled("full") && !!account?.verified,
        mailReady,
        scope,
        sessionExpiresInMs: account
          ? Math.max(0, account.expires - Date.now())
          : null,
        account: account
          ? {
              email: account.email,
              verified: !!account.verified,
              source: account.source,
            }
          : null,
        dimensions,
        versions,
        attempts: db
          .prepare(
            "SELECT id,mode,status,updated_at AS updatedAt FROM ability_attempts WHERE " +
              visible +
              " AND (mode='quick' OR ?=1) ORDER BY updated_at DESC LIMIT 100",
          )
          .all(...owners, visitorId, Number(!!account?.verified)),
      };
    }),
  );
  router.post(
    "/attempts",
    attemptHandler((req, res) => {
      const mode = req.body?.mode;
      check(mode === "quick" || mode === "full", "版本无效");
      check(enabled(mode), "此版本尚未开放。", 503);
      if (mode === "full") requireFull(res);
      const id = randomUUID(),
        now = stamp();
      db.prepare(
        "INSERT INTO ability_attempts(id,visitor_id,account_id,site_account_id,mode,questions,versions,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        res.locals.visitorId,
        ...res.locals.owners,
        mode,
        JSON.stringify(form(mode)),
        JSON.stringify(versions),
        now,
        now,
      );
      event("start", mode);
      return view(own(id, res));
    }),
  );
  router.get(
    "/attempts/:id",
    attemptHandler((req, res) => {
      const a = own(req.params.id, res);
      if (a.status === "submitted") event("report_view", a.mode);
      return view(a);
    }),
  );
  router.put(
    "/attempts/:id",
    attemptHandler((req, res) => {
      const a = own(req.params.id, res);
      check(a.mode === "quick" || bound(a), "请先关联历史答卷。", 409);
      check(a.status === "draft", "已提交的答案不能修改。", 409);
      check(
        a.revision === req.body?.revision,
        "其他页面已更新。请保留本页答案并重新加载记录。",
        409,
      );
      const questions = JSON.parse(a.questions);
      try {
        validateAnswers(a.mode, req.body.answers, false, questions);
      } catch {
        throw new Failure(400, "答案格式无效。");
      }
      const { answers, prediction } = req.body;
      const n = questions.filter((q: any) => q.type === "objective").length;
      check(
        prediction == null ||
          (Number.isInteger(prediction) && prediction >= 0 && prediction <= n),
        "预计答对数量无效",
      );
      db.prepare(
        "UPDATE ability_attempts SET answers=?,prediction=?,revision=revision+1,updated_at=? WHERE id=?",
      ).run(JSON.stringify(answers), prediction ?? null, stamp(), a.id);
      return view(own(a.id, res));
    }),
  );
  router.post(
    "/attempts/:id/submit",
    attemptHandler((req, res) => {
      const a = own(req.params.id, res);
      if (a.status === "submitted") return view(a);
      check(a.mode === "quick" || bound(a), "请先关联历史答卷。", 409);
      check(
        a.revision === req.body?.revision,
        "记录版本冲突，请重新加载。",
        409,
      );
      const questions = JSON.parse(a.questions);
      const answers = JSON.parse(a.answers);
      check(
        questions.every((q: any) => answers[q.id] !== undefined),
        "请逐题作答，可选择不确定或不愿回答。",
      );
      if (a.mode === "full")
        check(Number.isInteger(a.prediction), "请填写预计答对数量。");
      const report = score(a.mode, answers, a.prediction, questions);
      const now = stamp();
      db.prepare(
        "UPDATE ability_attempts SET report=?,status='submitted',revision=revision+1,updated_at=? WHERE id=?",
      ).run(
        JSON.stringify({
          ...report,
          versions: JSON.parse(a.versions),
          completedAt: now,
        }),
        now,
        a.id,
      );
      event("submit", a.mode);
      return view(own(a.id, res));
    }),
  );
  router.post(
    "/attempts/:id/claim",
    attemptHandler((req, res) => {
      check(res.locals.account?.verified, "请先验证邮箱。", 403);
      const a = own(req.params.id, res);
      if (bound(a)) return view(a);
      db.prepare(
        "UPDATE ability_attempts SET account_id=?, site_account_id=? WHERE id=? AND " +
          guest +
          " AND visitor_id=?",
      ).run(...res.locals.owners, a.id, res.locals.visitorId);
      event("claim", a.mode);
      return view(own(a.id, res));
    }),
  );
  router.delete(
    "/attempts/:id",
    attemptHandler((req, res) => {
      const a = own(req.params.id, res);
      db.prepare("INSERT OR IGNORE INTO ability_deletions VALUES (?,?)").run(
        a.id,
        stamp(),
      );
      db.prepare("DELETE FROM ability_attempts WHERE id=?").run(a.id);
      return { ok: true };
    }),
  );
  const email = (input: any) => {
    check(
      typeof input === "string" &&
        input.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input),
      "请输入有效邮箱",
    );
    return input.trim().toLowerCase();
  };
  const password = (input: any) => {
    check(
      typeof input === "string" && input.length >= 12 && input.length <= 128,
      "密码需要 12–128 个字符",
    );
    return input as string;
  };
  async function encode(p: string) {
    const salt = randomBytes(16).toString("hex");
    return salt + ":" + ((await scrypt(p, salt, 64)) as Buffer).toString("hex");
  }
  async function matches(p: any, stored: string) {
    if (typeof p !== "string" || p.length > 128) return false;
    const [salt, key] = stored.split(":");
    const actual = (await scrypt(p, salt, 64)) as Buffer;
    return timingSafeEqual(actual, Buffer.from(key, "hex"));
  }
  async function send(a: any, kind: string) {
    check(mailReady, "邮件服务尚未配置，答卷已保留。", 503);
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO ability_tokens VALUES (?,?,?,?)").run(
      hash(token),
      a.id,
      kind,
      Date.now() + (kind === "verify" ? 86400000 : 3600000),
    );
    const url = options.origin + "/ability?" + kind + "=" + token;
    try {
      if (options.sendMail) await options.sendMail(a.email, url, kind);
      else {
        const endpoint = new URL(process.env.EMAIL_API_URL!);
        check(endpoint.protocol === "https:", "邮件接口必须使用 HTTPS", 503);
        const r = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + process.env.EMAIL_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM,
            to: [a.email],
            subject:
              kind === "verify" ? "验证 AidaPass 邮箱" : "重置 AidaPass 密码",
            text: "请打开以下链接完成操作：" + url,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) throw new Error("mail");
      }
    } catch {
      db.prepare("DELETE FROM ability_tokens WHERE token=?").run(hash(token));
      throw new Failure(503, "邮件发送失败，请稍后重试；答卷已保留。");
    }
  }
  function session(a: any, res: any) {
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO ability_sessions VALUES (?,?,?)").run(
      hash(token),
      a.id,
      Date.now() + 30 * 86400000,
    );
    res.cookie("aidapass_session", token, { ...cookie, maxAge: 30 * 86400000 });
  }
  router.post(
    "/auth/register",
    wrapper(async (req: any, res: any) => {
      const e = email(req.body.email),
        p = password(req.body.password);
      check(
        !db.prepare("SELECT id FROM ability_accounts WHERE email=?").get(e),
        "该邮箱已注册，请登录或重置密码。",
        409,
      );
      const a = { id: randomUUID(), email: e };
      db.prepare("INSERT INTO ability_accounts VALUES (?,?,?,0,?)").run(
        a.id,
        e,
        await encode(p),
        stamp(),
      );
      session(a, res);
      await send(a, "verify");
      res.json({ ok: true });
    }),
  );
  router.post(
    "/auth/login",
    wrapper(async (req: any, res: any) => {
      const e = email(req.body.email);
      const a = db
        .prepare("SELECT * FROM ability_accounts WHERE email=?")
        .get(e) as any;
      const dummy = "00000000000000000000000000000000:" + "00".repeat(64);
      const valid = await matches(req.body.password, a?.password || dummy);
      check(a && valid, "邮箱或密码不正确。", 401);
      session(a, res);
      res.json({ ok: true });
    }),
  );
  router.post(
    "/auth/logout",
    wrapper((req: any, res: any) => {
      const t = (req.get("cookie") || "").match(
        /aidapass_session=([a-f0-9]{64})/,
      )?.[1];
      if (t)
        db.prepare("DELETE FROM ability_sessions WHERE token=?").run(hash(t));
      res.clearCookie("aidapass_session", cookie);
      res.json({ ok: true });
    }),
  );
  for (const [route, kind] of [
    ["resend", "verify"],
    ["forgot", "reset"],
  ])
    router.post(
      "/auth/" + route,
      wrapper(async (req: any, res: any) => {
        const a = db
          .prepare("SELECT * FROM ability_accounts WHERE email=?")
          .get(email(req.body.email)) as any;
        if (a && (kind !== "verify" || !a.verified)) await send(a, kind);
        res.json({ ok: true });
      }),
    );
  for (const kind of ["verify", "reset"])
    router.post(
      "/auth/" + kind,
      wrapper(async (req: any, res: any) => {
        check(typeof req.body.token === "string", "链接无效");
        const t = db
          .prepare(
            "SELECT * FROM ability_tokens WHERE token=? AND kind=? AND expires>?",
          )
          .get(hash(req.body.token), kind, Date.now()) as any;
        check(t, "链接已过期或已使用。");
        const encoded =
          kind === "reset" ? await encode(password(req.body.password)) : null;
        db.transaction(() => {
          const current = db
            .prepare("SELECT token FROM ability_tokens WHERE token=?")
            .get(t.token);
          check(current, "链接已使用。");
          if (kind === "verify")
            db.prepare("UPDATE ability_accounts SET verified=1 WHERE id=?").run(
              t.account_id,
            );
          else {
            db.prepare("UPDATE ability_accounts SET password=? WHERE id=?").run(
              encoded,
              t.account_id,
            );
            db.prepare("DELETE FROM ability_sessions WHERE account_id=?").run(
              t.account_id,
            );
          }
          db.prepare(
            "DELETE FROM ability_tokens WHERE account_id=? AND kind=?",
          ).run(t.account_id, kind);
        })();
        res.json({ ok: true });
      }),
    );
  router.delete(
    "/auth/account",
    wrapper(async (req: any, res: any) => {
      const a = res.locals.account;
      check(a, "请先登录。", 401);
      check(await matches(req.body.password, a.password), "密码不正确。", 403);
      db.transaction(() => {
        db.prepare(
          "INSERT OR IGNORE INTO ability_deletions SELECT id,? FROM ability_attempts WHERE account_id=?",
        ).run(stamp(), a.id);
        db.prepare("INSERT OR IGNORE INTO ability_deletions VALUES (?,?)").run(
          a.id,
          stamp(),
        );
        db.prepare("DELETE FROM ability_accounts WHERE id=?").run(a.id);
      })();
      res.clearCookie("aidapass_session", cookie);
      res.json({ ok: true });
    }),
  );
  router.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err instanceof Failure ? err.status : 500).json({
      error:
        err instanceof Failure ? err.message : "服务暂时无法处理，请重试。",
    });
  });
  return router;
}
