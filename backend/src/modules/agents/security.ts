import { randomUUID } from "node:crypto";
import type { DB } from "../../database";
import { hash } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import { page, selectPage } from "../operations/store";
import { fields, reason, redactTokens, type Input } from "./store";
import type { Agent } from "./clients";
import { enqueueAlert } from "./alerts";

type Subject = { id: string; profileId: string };
type Entry = {
  action: string;
  actorId?: string;
  client?: Subject;
  profileId?: string;
  articleId?: string;
  version?: number;
  outcome?: "allow" | "deny" | "alert";
  reason?: string;
  status?: number;
};
export function record(db: DB, event: Entry) {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO agent_events
    (id,at,client_id,profile_id,actor_id,action,article_id,version,outcome,reason,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    new Date().toISOString(),
    event.client?.id ?? null,
    event.client?.profileId ?? event.profileId ?? null,
    event.actorId ?? null,
    event.action,
    event.articleId ?? null,
    event.version ?? null,
    event.outcome ?? "allow",
    redactTokens(event.reason ?? ""),
    event.status ?? null,
  );
  if (event.outcome === "alert") enqueueAlert(db, id);
  return id;
}

const tenMinutes = 600000;
function since(ms: number) {
  return new Date(Date.now() - ms).toISOString();
}

// Coalesce repeated signals, but never suppress a freeze or the underlying
// request audit. Attribution comes only from the authenticated server context.
function signal(
  db: DB,
  action: string,
  reason: string,
  client?: Subject,
  actorId?: string,
) {
  const byProfile = action === "alert:burst" || action === "alert:traffic";
  const previous = db
    .prepare(
      `SELECT 1 FROM agent_events
    WHERE outcome='alert' AND action=? AND at>? AND actor_id IS ?
    AND ${byProfile ? "profile_id" : "client_id"} IS ? LIMIT 1`,
    )
    .get(
      action,
      since(tenMinutes),
      actorId ?? null,
      (byProfile ? client?.profileId : client?.id) ?? null,
    );
  if (!previous)
    record(db, { client, actorId, action, reason, outcome: "alert" });
}

export function verificationDenied(
  db: DB,
  actorId: string,
  action: string,
  status: number,
) {
  record(db, {
    actorId,
    action,
    status,
    outcome: "deny",
    reason: "管理员动态码验证未通过",
  });
  if (
    db
      .prepare(
        `SELECT 1 FROM agent_events WHERE actor_id=? AND outcome='deny'
    AND at>=? LIMIT 1 OFFSET 2`,
      )
      .get(actorId, since(tenMinutes))
  )
    signal(
      db,
      "alert:verification",
      "10 分钟内 3 次管理员动态码验证失败",
      undefined,
      actorId,
    );
}

function recentCalls(db: DB, client: Subject) {
  return db
    .prepare(
      `SELECT count(*) FROM agent_events
    WHERE profile_id=? AND at>=? AND actor_id IS NULL AND outcome<>'alert'
      AND status IS NOT 401`,
    )
    .pluck()
    .get(client.profileId, since(60000)) as number;
}

function warnTraffic(db: DB, client: Subject) {
  signal(db, "alert:traffic", "1 分钟内 100 次调用", client);
}

export function checkTraffic(db: DB, client: Agent) {
  const calls = recentCalls(db, client);
  if (calls >= 120) throw new HttpError(429, "身份每分钟最多请求 120 次。");
  if (calls >= 99) warnTraffic(db, client);
}

export function checkSubmissions(db: DB, client: Agent) {
  if (
    db
      .prepare(
        `SELECT 1 FROM agent_receipts r JOIN agent_clients c ON c.id=r.client_id
    WHERE c.profile_id=? AND r.action='submit' AND r.at>=? LIMIT 1 OFFSET 2`,
      )
      .get(client.profileId, since(300000))
  )
    signal(db, "alert:burst", "5 分钟内 3 次送审", client);
}

export function events(db: DB, query: Input) {
  fields(query, ["clientId", "alerts", "limit", "offset"]);
  const { clientId, alerts } = query;
  assert(
    clientId === undefined ||
      (typeof clientId === "string" && clientId.length <= 64),
    "客户端无效。",
  );
  assert(
    alerts === undefined || alerts === "1" || alerts === "0",
    "告警筛选无效。",
  );
  return selectPage(
    db,
    `SELECT id,at,client_id AS clientId,profile_id AS profileId,
    actor_id AS actorId,action,article_id AS articleId,version,outcome,reason FROM agent_events
    WHERE (@clientId='' OR client_id=@clientId) AND (@alerts=0 OR outcome='alert')`,
    "at DESC,rowid DESC",
    {
      ...page(query),
      clientId: clientId ?? "",
      alerts: Number(alerts === "1"),
    },
  );
}

export function frozen(db: DB, profile = "", id = "") {
  return !!db
    .prepare(
      `SELECT 1 FROM agent_freezes WHERE scope='all' OR
    (scope='profile' AND target=?) OR (scope='client' AND target=?)`,
    )
    .get(profile, id);
}

function freeze(
  db: DB,
  scope: string,
  target: string,
  enable: boolean,
  note: string,
  actorId?: string,
) {
  const subject =
    scope === "all"
      ? undefined
      : (db
          .prepare(
            `SELECT id,profile_id AS profileId
    FROM agent_clients WHERE ${scope === "client" ? "id" : "profile_id"}=? ORDER BY rowid DESC LIMIT 1`,
          )
          .get(target) as Subject | undefined);
  if (!subject && scope !== "all")
    throw new HttpError(404, "未找到指定身份或客户端。");
  if (enable) {
    db.prepare(
      "INSERT OR IGNORE INTO agent_freezes(scope,target) VALUES (?,?)",
    ).run(scope, target);
    // A global freeze (including snapshot recovery) must not leave a paid
    // schedule armed when operators subsequently release the freeze.
    if (scope === "all")
      db.prepare(
        "UPDATE ai_jobs SET enabled=0,next_at=NULL,version=version+1,updated_at=? WHERE enabled=1",
      ).run(new Date().toISOString());
    db.prepare(
      `UPDATE agent_clients SET revoked_at=@at,revoked_by=@actor,revoke_reason=@note
      WHERE revoked_at IS NULL AND (@scope='all' OR (@scope='profile' AND profile_id=@target)
      OR (@scope='client' AND id=@target))`,
    ).run({
      scope,
      target,
      actor: actorId ?? null,
      note,
      at: new Date().toISOString(),
    });
    // Keep only the expired digest for attribution until normal cleanup.
    db.prepare(
      `UPDATE agent_sessions SET expires_at=min(expires_at,@at)
      WHERE @scope='all' OR (@scope='client' AND client_id=@target)
      OR (@scope='profile' AND client_id IN (SELECT id FROM agent_clients WHERE profile_id=@target))`,
    ).run({ at: new Date().toISOString(), scope, target });
  } else {
    const released = db
      .prepare("DELETE FROM agent_freezes WHERE scope=? AND target=?")
      .run(scope, target);
    if (!released.changes)
      throw new HttpError(409, "该对象未处于冻结状态，请刷新后核对。");
  }
  record(db, {
    action: (enable ? "freeze:" : "unfreeze:") + scope,
    client: subject,
    actorId,
    outcome: enable ? "alert" : "allow",
    reason: note,
  });
}
export function freezeAfterRestore(db: DB) {
  db.transaction(() => {
    freeze(db, "all", "", true, "恢复隔离或紧急停用（本机 CLI）");
    db.prepare("DELETE FROM agent_sessions").run();
  }).immediate();
}
export function setFreeze(db: DB, actorId: string, input: unknown) {
  fields(input, ["scope", "targetId", "frozen", "reason"]);
  const { scope, targetId, frozen: enable } = input;
  assert(
    typeof enable === "boolean" &&
      (scope === "all" || scope === "client" || scope === "profile"),
    "冻结操作无效。",
  );
  assert(
    scope === "all"
      ? targetId === undefined
      : typeof targetId === "string" && !!targetId,
    "请选择冻结目标。",
  );
  const note = reason(input.reason);
  // The caller holds the administrator write transaction.
  freeze(db, scope, (targetId ?? "") as string, enable, note, actorId);
  return { ok: true };
}

// Resolve only a known credential's owner for audit, even after revocation.
// This lookup cannot return a grant or authorize any operation.
type Credential = string | { clientId: string };
function deniedSubject(db: DB, authorization?: Credential) {
  if (typeof authorization === "object")
    return db
      .prepare(
        "SELECT id,profile_id AS profileId FROM agent_clients WHERE id=? AND token_hash='internal:'||id",
      )
      .get(authorization.clientId) as Subject | undefined;
  const token = /^Bearer (ap(?:agt|acc)_[a-f0-9]{64})$/i.exec(
    authorization ?? "",
  )?.[1];
  if (!token) return;
  return db
    .prepare(
      `SELECT id,profile_id AS profileId FROM agent_clients
    WHERE token_hash=@digest OR id=(SELECT client_id FROM agent_sessions WHERE digest=@digest)`,
    )
    .get({ digest: hash(token) }) as Subject | undefined;
}
export function denied(
  db: DB,
  event: Entry,
  error: unknown,
  authorization?: Credential,
) {
  const status = error instanceof HttpError ? error.status : 500;
  const client = event.client;
  // Log a server-defined reason, never request text, headers or raw SQL errors.
  return db
    .transaction(() => {
      const subject =
        client ??
        (status === 401 ? deniedSubject(db, authorization) : undefined);
      const id = record(db, {
        ...event,
        client: subject,
        outcome: "deny",
        status,
        reason:
          status === 403
            ? "权限不足"
            : status === 404
              ? "对象不可用"
              : status === 429
                ? "达到限额"
                : status === 401
                  ? "凭证无效"
                  : status === 409
                    ? "状态或版本冲突"
                    : status === 500
                      ? "服务异常"
                      : "请求无效",
      });
      if (
        status === 401 &&
        db
          .prepare(
            `SELECT 1 FROM agent_events WHERE
          client_id IS ? AND status=401 AND at>=? LIMIT 1 OFFSET 4`,
          )
          .get(subject?.id ?? null, since(tenMinutes))
      )
        signal(db, "alert:auth", "10 分钟内 5 次凭证验证失败", subject);
      if (client && (status === 403 || status === 429)) {
        const count = db
          .prepare(
            `SELECT count(*) FROM agent_events WHERE client_id=? AND status=? AND at>=?`,
          )
          .pluck()
          .get(
            client.id,
            status,
            new Date(Date.now() - 600000).toISOString(),
          ) as number;
        if (count >= 5 && !frozen(db, client.profileId, client.id)) {
          freeze(
            db,
            "client",
            client.id,
            true,
            status === 403 ? "10 分钟内 5 次越权" : "10 分钟内 5 次超过限额",
          );
          return id;
        }
      }
      if (
        client &&
        status !== 401 &&
        !frozen(db, client.profileId, client.id)
      ) {
        // A rejected operation rolled back its original traffic check.
        if (recentCalls(db, client) >= 100) warnTraffic(db, client);
        const streak = db
          .prepare(
            `SELECT count(*) FROM (
          SELECT outcome FROM agent_events WHERE client_id=? AND at>=?
          AND actor_id IS NULL AND outcome<>'alert' AND status IS NOT 401
          ORDER BY at DESC,rowid DESC LIMIT 5
        ) WHERE outcome='deny'`,
          )
          .pluck()
          .get(client.id, since(tenMinutes));
        if (streak === 5)
          signal(
            db,
            "alert:failures",
            "10 分钟内连续 5 次业务调用失败",
            client,
          );
      }
      return id;
    })
    .immediate();
}

export function quota(db: DB, client: Agent) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const used = db
    .prepare(
      `SELECT count(*) FROM agent_receipts r JOIN agent_clients c ON c.id=r.client_id
    WHERE c.profile_id=? AND r.action='submit' AND r.at>=?`,
    )
    .pluck()
    .get(client.profileId, start.toISOString()) as number;
  const limit = client.dailyLimit;
  return {
    limit,
    used,
    remaining: Math.max(0, limit - used),
    resetAt: new Date(+start + 86400000).toISOString(),
  };
}
export function budget(db: DB, client: Agent, action: string, bytes = 0) {
  if (action === "submit") {
    if (!quota(db, client).remaining)
      throw new HttpError(429, "今日送审额度已用完。");
    const pending = db
      .prepare(
        `SELECT count(*) FROM article_reviews r JOIN articles a ON a.id=r.article_id
      WHERE a.profile_id=? AND r.state='pending'`,
      )
      .pluck()
      .get(client.profileId) as number;
    if (pending >= 10) throw new HttpError(429, "请先处理积压的待审稿件。");
  }
  if (action === "upload") {
    const used = db
      .prepare(
        "SELECT coalesce(sum(bytes),0) FROM uploads WHERE profile_id=? AND created_at>=?",
      )
      .pluck()
      .get(
        client.profileId,
        new Date(Date.now() - 86400000).toISOString(),
      ) as number;
    if (used + bytes > 64 * 1024 * 1024)
      throw new HttpError(429, "24 小时图片上传限额为 64 MiB。");
  }
  checkActionRate(db, client, action);
}

// Check the whole batch before a paid search. Each committed write still
// checks its own receipt under the normal transaction lock.
export function checkActionRate(
  db: DB,
  client: Agent,
  action: string,
  requested = 1,
) {
  const hour = new Date(Date.now() - 3600000).toISOString();
  const limit = action === "revise" ? 30 : 120;
  const used = db
    .prepare(
      `SELECT count(*) FROM agent_receipts r JOIN agent_clients c ON c.id=r.client_id
    WHERE c.profile_id=? AND r.action=? AND r.at>=?`,
    )
    .pluck()
    .get(client.profileId, action, hour) as number;
  if (used + requested > limit)
    throw new HttpError(429, "该操作过于频繁，请稍后重试。");
}
