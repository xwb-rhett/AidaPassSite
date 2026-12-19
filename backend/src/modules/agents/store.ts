import type { DB } from "../../database";
import { plainObject } from "../../input";
import { assert } from "../../middleware/http";

export function migrateAgents(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_clients (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
      profile_id TEXT NOT NULL REFERENCES profiles(id),
      role TEXT NOT NULL CHECK(role IN ('writer','reviewer')),
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES profiles(id), reason TEXT NOT NULL,
      revoked_at TEXT, revoked_by TEXT REFERENCES profiles(id), revoke_reason TEXT,
      last_used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS agent_profile ON agent_clients(profile_id,expires_at);
    -- An unpublished working copy can coexist with a public article. Only
    -- submission transfers it to the site's normal review and image tables.
    CREATE TABLE IF NOT EXISTS agent_articles (
      article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
      sources TEXT NOT NULL DEFAULT '[]', draft TEXT
    );
    CREATE TABLE IF NOT EXISTS agent_draft_uploads (
      article_id TEXT NOT NULL REFERENCES agent_articles(article_id) ON DELETE CASCADE,
      upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
      PRIMARY KEY(article_id,upload_id)
    );
    CREATE INDEX IF NOT EXISTS agent_files ON agent_draft_uploads(upload_id,article_id);
    CREATE TABLE IF NOT EXISTS agent_receipts (
      client_id TEXT NOT NULL REFERENCES agent_clients(id), request_key TEXT NOT NULL,
      fingerprint TEXT NOT NULL, action TEXT NOT NULL, article_id TEXT, version INTEGER,
      at TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(client_id,request_key)
    );
    CREATE INDEX IF NOT EXISTS agent_article_actions ON agent_receipts(article_id,version);
    CREATE INDEX IF NOT EXISTS agent_usage ON agent_receipts(client_id,action,at);
    CREATE TABLE IF NOT EXISTS agent_grants (
      client_id TEXT PRIMARY KEY REFERENCES agent_clients(id),
      actions TEXT NOT NULL, owner TEXT NOT NULL,
      daily_limit INTEGER NOT NULL CHECK(daily_limit BETWEEN 1 AND 100)
    );
    -- Pre-v12 credentials and incomplete grants must never acquire new rights.
    UPDATE agent_clients SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      revoke_reason='权限策略升级，请重新授权'
      WHERE revoked_at IS NULL AND NOT EXISTS
      (SELECT 1 FROM agent_grants WHERE client_id=agent_clients.id);
    CREATE TABLE IF NOT EXISTS agent_assignments (
      client_id TEXT NOT NULL REFERENCES agent_clients(id),
      article_id TEXT NOT NULL REFERENCES agent_articles(article_id) ON DELETE CASCADE,
      version INTEGER NOT NULL, PRIMARY KEY(client_id,article_id)
    );
    CREATE TABLE IF NOT EXISTS agent_sessions (
      digest TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES agent_clients(id),
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_session_expiry ON agent_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS agent_session_client ON agent_sessions(client_id);
    CREATE TABLE IF NOT EXISTS agent_freezes (
      scope TEXT NOT NULL CHECK(scope IN ('client','profile','all')),
      target TEXT NOT NULL, PRIMARY KEY(scope,target)
    );
    CREATE TABLE IF NOT EXISTS agent_events (
      id TEXT PRIMARY KEY, at TEXT NOT NULL, client_id TEXT, profile_id TEXT,
      actor_id TEXT, action TEXT NOT NULL, article_id TEXT, version INTEGER,
      outcome TEXT NOT NULL CHECK(outcome IN ('allow','deny','alert')),
      reason TEXT NOT NULL, status INTEGER
    );
    CREATE INDEX IF NOT EXISTS agent_event_time ON agent_events(at);
    CREATE INDEX IF NOT EXISTS agent_event_client ON agent_events(client_id,at);
    CREATE INDEX IF NOT EXISTS agent_event_profile ON agent_events(profile_id,at);
    CREATE INDEX IF NOT EXISTS agent_event_alerts ON agent_events(action,at) WHERE outcome='alert';
    CREATE INDEX IF NOT EXISTS agent_event_actor_denials ON agent_events(actor_id,at) WHERE outcome='deny' AND actor_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS agent_alert_outbox (
      event_id TEXT PRIMARY KEY REFERENCES agent_events(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
      next_at INTEGER, lease TEXT
    );
    CREATE INDEX IF NOT EXISTS agent_alert_due ON agent_alert_outbox(next_at);
    CREATE TABLE IF NOT EXISTS agent_notes (
      article_id TEXT NOT NULL REFERENCES agent_articles(article_id) ON DELETE CASCADE,
      version INTEGER NOT NULL, client_id TEXT NOT NULL REFERENCES agent_clients(id),
      type TEXT NOT NULL CHECK(type IN ('withdraw-request','review')), decision TEXT,
      note TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(article_id,version,client_id,type)
    );
    CREATE TABLE IF NOT EXISTS agent_checks (
      article_id TEXT NOT NULL REFERENCES agent_articles(article_id) ON DELETE CASCADE,
      version INTEGER NOT NULL, client_id TEXT NOT NULL REFERENCES agent_clients(id),
      digest TEXT NOT NULL, sources TEXT NOT NULL, content_key TEXT NOT NULL,
      at TEXT NOT NULL, PRIMARY KEY(article_id,version)
    );
    CREATE INDEX IF NOT EXISTS agent_duplicates ON agent_checks(content_key,at);
  `);
}

export type Input = Record<string, unknown>;
export function fields(
  value: unknown,
  allowed: string[],
): asserts value is Input {
  assert(
    plainObject(value) &&
      Object.keys(value as Input).every((k) => allowed.includes(k)),
    "请求包含不支持的字段。",
  );
}
export function redactTokens(text: string) {
  return text.replace(/ap(?:agt|acc)_[a-f0-9]{64}/gi, "[凭证已隐藏]");
}
export function reason(value: unknown) {
  assert(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= 500,
    "请填写 1–500 字的原因。",
  );
  return redactTokens(value.trim());
}
