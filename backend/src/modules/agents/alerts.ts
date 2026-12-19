import { randomUUID } from "node:crypto";
import type { Express } from "express";
import type { DB } from "../../database";

const titles = {
  "alert:auth": "凭证异常",
  "alert:failures": "连续调用失败",
  "alert:burst": "集中送审",
  "alert:traffic": "高频调用",
  "alert:verification": "管理员动态码验证异常",
  "freeze:client": "客户端已冻结",
  "freeze:profile": "采编身份已冻结",
  "freeze:all": "全部 Agent 已冻结",
};
type Notice = { id: string; at: string; action: keyof typeof titles };
export type AlertSender = (
  notice: Notice,
  signal: AbortSignal,
) => Promise<void>;

// Opt in only from the server entry point. Test apps and local labs never
// pick up a production mailbox or API key from the shell implicitly.
export function configuredAlertSender(): AlertSender | undefined {
  const to = process.env.AGENT_ALERT_EMAIL?.trim();
  if (!to) return;
  const endpoint = process.env.EMAIL_API_URL;
  const key = process.env.EMAIL_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (
    to.length > 254 ||
    !/^[^\s@,;<>\x00-\x1f]+@[^\s@,;<>\x00-\x1f]+\.[^\s@,;<>\x00-\x1f]+$/.test(
      to,
    ) ||
    !endpoint?.startsWith("https://") ||
    !URL.canParse(endpoint) ||
    !key ||
    !from
  )
    throw new Error("请核对 AGENT_ALERT_EMAIL 和邮件服务配置。");
  const url = new URL(endpoint);
  if (url.username || url.password || url.hash)
    throw new Error("请核对告警邮件服务地址。");
  return async ({ id, at, action }, signal) => {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": "agent-alert-" + id,
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "AidaPass · " + titles[action],
        text: [
          titles[action],
          "时间 " + at,
          "告警 ID " + id,
          "请登录运营后台，在 Agent 管理中核查告警记录。",
        ].join("\n"),
      }),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("告警投递失败。");
  };
}

const enabled = new WeakSet<DB>();
export function notificationStatus(db: DB) {
  const counts = db
    .prepare(
      `SELECT count(next_at) AS pending,
    count(*)-count(next_at) AS failed FROM agent_alert_outbox`,
    )
    .get() as { pending: number; failed: number };
  return { enabled: enabled.has(db), ...counts };
}

// Called in the same transaction as the audit event. No recipient, credentials,
// article data, prompt or administrator-provided text is copied into the queue.
export function enqueueAlert(db: DB, id: string) {
  if (enabled.has(db))
    db.prepare(
      "INSERT INTO agent_alert_outbox(event_id,next_at) VALUES(?,?)",
    ).run(id, Date.now());
}

function claim(db: DB) {
  return db
    .transaction(() => {
      const now = Date.now();
      const row = db
        .prepare(
          `SELECT e.id,e.at,e.action,q.attempts FROM agent_alert_outbox q
      JOIN agent_events e ON e.id=q.event_id WHERE q.next_at<=?
      ORDER BY q.next_at,q.rowid LIMIT 1`,
        )
        .get(now) as (Notice & { attempts: number }) | undefined;
      if (!row) return;
      const lease = randomUUID();
      db.prepare(
        "UPDATE agent_alert_outbox SET lease=?,next_at=? WHERE event_id=?",
      ).run(lease, now + 60000, row.id);
      return { ...row, lease };
    })
    .immediate();
}

export function startAlerts(app: Express, db: DB, send: AlertSender) {
  const stop = new AbortController();
  enabled.add(db);
  let running = false;
  async function deliver() {
    if (running || stop.signal.aborted || !db.open) return;
    running = true;
    try {
      const job = claim(db);
      if (!job) return;
      const { id, at, action, lease, attempts } = job;
      try {
        if (!Object.hasOwn(titles, action)) throw new Error("未知告警。");
        await send({ id, at, action }, stop.signal);
      } catch {
        if (stop.signal.aborted || !db.open) return;
        // An initial attempt, then retries after one and five minutes.
        const delay = [60000, 300000][attempts];
        db.prepare(
          `UPDATE agent_alert_outbox SET attempts=attempts+1,next_at=?,lease=NULL
          WHERE event_id=? AND lease=?`,
        ).run(delay ? Date.now() + delay : null, id, lease);
        return;
      }
      if (db.open && !stop.signal.aborted)
        db.prepare(
          "DELETE FROM agent_alert_outbox WHERE event_id=? AND lease=?",
        ).run(id, lease);
    } finally {
      running = false;
    }
  }
  const worker = setInterval(() => {
    deliver().catch(() => console.error("Agent 告警队列暂时不可用。"));
  }, 5000);
  worker.unref();
  app.once("shutdown", () => {
    clearInterval(worker);
    enabled.delete(db);
    stop.abort();
  });
}
