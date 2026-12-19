import { modelGenerationMs } from "@aidapass/shared/modelProviders";
import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import { activeWriter } from "../agents/clients";
import { frozen } from "../agents/security";
import type { Model } from "./model";
import { newsResult, type Topic } from "./topicFormat";

export function savePrivateDrafts(
  db: DB,
  runId: string,
  topics: Topic[],
  issue: string | null,
) {
  const insert = db.prepare(
    "INSERT INTO ai_job_drafts(run_id,position,proposal,issue) VALUES(?,?,?,?)",
  );
  topics.forEach((draft, index) =>
    insert.run(runId, index, JSON.stringify(draft), issue),
  );
}

// Previews for older reports stay inside the job. Migration never creates
// author-owned articles, requests inference or consumes a writer grant.
function backfillDrafts(db: DB) {
  const read = db.prepare<
    [number],
    { num: number; id: string; output: string }
  >(
    `SELECT r.rowid AS num,r.id,r.output FROM ai_job_runs r WHERE r.rowid>?
      AND r.status='done' AND trim(r.output)<>''
      AND NOT EXISTS (SELECT 1 FROM ai_job_drafts d WHERE d.run_id=r.id)
      ORDER BY r.rowid LIMIT 50`,
  );
  let after = 0;
  for (;;) {
    const batch = read.all(after);
    if (!batch.length) break;
    for (const row of batch) {
      after = row.num;
      try {
        savePrivateDrafts(db, row.id, newsResult(row.output).topics, null);
      } catch (error) {
        // Leave an old report with potential credentials in its original scope.
        if (!(error instanceof HttpError && error.status === 400)) throw error;
      }
    }
  }
}

export function migrateAI(db: DB, previousVersion: number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_runs (
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES profiles(id),
      client_id TEXT NOT NULL REFERENCES agent_clients(id),
      fingerprint TEXT NOT NULL, action TEXT NOT NULL, model TEXT,
      skills TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','done','failed')),
      output TEXT NOT NULL DEFAULT '', article_id TEXT, version INTEGER
    );
    CREATE INDEX IF NOT EXISTS ai_run_time ON ai_runs(created_at);
    CREATE INDEX IF NOT EXISTS ai_running ON ai_runs(status) WHERE status='running';
    CREATE TABLE IF NOT EXISTS ai_jobs (
      id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE, area TEXT NOT NULL,
      instruction TEXT NOT NULL, permissions TEXT NOT NULL, skills TEXT NOT NULL,
      daily_limit INTEGER NOT NULL CHECK(daily_limit BETWEEN 1 AND 100),
      daily_at TEXT, next_at INTEGER, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      version INTEGER NOT NULL CHECK(version>0), updated_at TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES profiles(id), demo INTEGER NOT NULL,
      UNIQUE(demo,name)
    );
    CREATE TABLE IF NOT EXISTS ai_job_runs (
      id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES ai_jobs(id),
      area TEXT NOT NULL,
      version INTEGER NOT NULL, actor_id TEXT NOT NULL REFERENCES profiles(id),
      trigger TEXT NOT NULL CHECK(trigger IN ('manual','daily')),
      fingerprint TEXT NOT NULL, model TEXT, skills TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','done','failed')),
      output TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS ai_job_history ON ai_job_runs(job_id,created_at);
    CREATE INDEX IF NOT EXISTS ai_job_usage ON ai_job_runs(created_at);
    CREATE INDEX IF NOT EXISTS ai_job_running ON ai_job_runs(status) WHERE status='running';
    CREATE TABLE IF NOT EXISTS ai_job_drafts (
      run_id TEXT NOT NULL REFERENCES ai_job_runs(id) ON DELETE CASCADE,
      position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 4),
      article_id TEXT UNIQUE REFERENCES agent_articles(article_id) ON DELETE SET NULL,
      version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
      proposal TEXT, issue TEXT, trashed_at TEXT, PRIMARY KEY(run_id,position)
    );
    CREATE TABLE IF NOT EXISTS ai_model_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version>0),
      provider TEXT, name TEXT, sealed TEXT,
      CHECK ((provider IS NULL AND name IS NULL AND sealed IS NULL) OR
             (provider IS NOT NULL AND name IS NOT NULL AND sealed IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS ai_press_tools (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL,
      search_key TEXT, image_key TEXT, image_limit INTEGER NOT NULL CHECK(image_limit BETWEEN 0 AND 50)
    );
    CREATE TABLE IF NOT EXISTS ai_press_jobs (
      job_id TEXT PRIMARY KEY REFERENCES ai_jobs(id) ON DELETE CASCADE, options TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_press_runs (
      run_id TEXT PRIMARY KEY REFERENCES ai_job_runs(id) ON DELETE CASCADE, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_press_calls (
      run_id TEXT NOT NULL REFERENCES ai_press_runs(run_id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('model','image')), at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ai_press_usage ON ai_press_calls(kind,at);
    CREATE TABLE IF NOT EXISTS ai_press_reports (
      article_id TEXT PRIMARY KEY REFERENCES agent_articles(article_id) ON DELETE CASCADE, report TEXT NOT NULL
    );
  `);
  if (previousVersion < 21) {
    if (
      !db
        .prepare(
          "SELECT 1 FROM pragma_table_info('ai_job_drafts') WHERE name='version'",
        )
        .get()
    )
      db.exec(
        "ALTER TABLE ai_job_drafts ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK(version>0)",
      );
    backfillDrafts(db);
  }
  if (
    previousVersion < 22 &&
    !db
      .prepare(
        "SELECT 1 FROM pragma_table_info('ai_job_drafts') WHERE name='trashed_at'",
      )
      .get()
  )
    db.exec("ALTER TABLE ai_job_drafts ADD COLUMN trashed_at TEXT");
  // Before v24 a job could never change areas, so its current area is
  // authoritative for every pre-existing run, including recycled drafts.
  if (
    previousVersion < 24 &&
    !db
      .prepare(
        "SELECT 1 FROM pragma_table_info('ai_job_runs') WHERE name='area'",
      )
      .get()
  ) {
    db.exec(`
      ALTER TABLE ai_job_runs ADD COLUMN area TEXT NOT NULL DEFAULT '';
      UPDATE ai_job_runs SET area=(SELECT area FROM ai_jobs WHERE id=ai_job_runs.job_id);
    `);
  }
}

export function identity(db: DB) {
  return db
    .prepare(
      `SELECT c.id,c.profile_id AS profileId,c.expires_at AS expiresAt,
    c.revoked_at IS NOT NULL AS revoked,g.client_id IS NOT NULL AS granted
    FROM agent_clients c LEFT JOIN agent_grants g ON c.id=g.client_id
    WHERE c.token_hash='internal:'||c.id AND c.role='writer' ORDER BY c.rowid DESC LIMIT 1`,
    )
    .get() as
    | {
        id: string;
        profileId: string;
        expiresAt: string;
        revoked: number;
        granted: number;
      }
    | undefined;
}

export function availableWriter(db: DB, row = identity(db)) {
  if (
    row?.granted &&
    !row.revoked &&
    row.expiresAt > new Date().toISOString() &&
    !frozen(db, row.profileId, row.id)
  )
    return row;
}

export function writer(db: DB, clientId = identity(db)?.id) {
  if (clientId) {
    try {
      return activeWriter(db, clientId);
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 401)) throw error;
    }
  }
  throw new HttpError(409, "内置采编未授权、已冻结或已失效，请核对授权。");
}

export function usage(db: DB) {
  return db
    .prepare(
      `SELECT (SELECT count(*) FROM ai_runs WHERE model IS NOT NULL AND created_at>=@today)
        + (SELECT count(*) FROM ai_job_runs j WHERE model IS NOT NULL AND created_at>=@today
          AND NOT EXISTS(SELECT 1 FROM ai_press_runs p WHERE p.run_id=j.id))
        + (SELECT count(*) FROM ai_press_calls WHERE kind='model' AND at>=@today)`,
    )
    .pluck()
    .get({ today: new Date().toISOString().slice(0, 10) }) as number;
}

// Keep the single-task reservation through generation and the final write.
export const cutoff = () =>
  new Date(Date.now() - modelGenerationMs - 30_000).toISOString();
export const interrupted = "任务中断，请核实后重新发起。";
// A multi-article run can outlive a single inference. Each new step renews
// its reservation only after the initiating permissions have been rechecked.
export const jobActivity =
  "coalesce((SELECT updated_at FROM ai_press_runs WHERE run_id=ai_job_runs.id),created_at)";

export class ModelBusy extends HttpError {}

// Both workspaces reserve the same model under the caller's write lock.
export function reserveModel(db: DB) {
  for (const table of ["ai_runs", "ai_job_runs"]) {
    db.prepare(
      `UPDATE ${table} SET status='failed',output=? WHERE status='running' AND ${table === "ai_job_runs" ? jobActivity : "created_at"}<?`,
    ).run(interrupted, cutoff());
    if (db.prepare(`SELECT 1 FROM ${table} WHERE status='running'`).get())
      throw new ModelBusy(409, "已有任务运行中，请稍后再试。");
  }
}

export function readRuns(db: DB, id?: string) {
  const rows = db
    .prepare(
      `SELECT id,action,created_at AS createdAt,model,skills,status,
    output,article_id AS articleId,version FROM ai_runs ` +
        (id ? "WHERE id=?" : "ORDER BY created_at DESC,rowid DESC LIMIT 20"),
    )
    .all(...(id ? [id] : [])) as {
    skills: string;
    status: string;
    createdAt: string;
    output: string;
  }[];
  return rows.map((row) => {
    // An interrupted request is never automatically sent to the provider again.
    if (row.status === "running" && row.createdAt < cutoff()) {
      row.status = "failed";
      row.output = interrupted;
    }
    return { ...row, skills: JSON.parse(row.skills) };
  });
}

export function overview(db: DB, model?: Model) {
  const row = identity(db);
  const active = !!availableWriter(db, row);
  return {
    model: model?.name ?? null,
    dailyLimit: model?.dailyLimit ?? 0,
    used: usage(db),
    writer: row
      ? { id: row.id, expiresAt: row.expiresAt, revoked: !!row.revoked, active }
      : null,
    runs: readRuns(db),
  };
}
