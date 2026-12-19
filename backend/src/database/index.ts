import { migrateAbility } from "../modules/assessment/ability";
import { migrateComments } from "../modules/community/comments";
import { migrateAttachments } from "../modules/content/attachments";
import { migrateReviews } from "../modules/content/reviewStore";
import { migrateOperations } from "../modules/operations/store";
import { migrateAccounts } from "../modules/auth/accountStore";
import { migrateAgents } from "../modules/agents/store";
import { migrateAI } from "../modules/ai/store";
import { migrateSkills } from "../modules/ai/skills";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as seed from "@aidapass/shared/catalog";

export const SCHEMA_VERSION = 24;
export function openDatabase(filename: string) {
  if (filename !== ":memory:")
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = FULL");
  const previousVersion = Number(db.pragma("user_version", { simple: true }));
  if (previousVersion > SCHEMA_VERSION) {
    db.close();
    throw new Error(
      "Database schema is newer than this release. Refusing to start.",
    );
  }
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS content (
        kind TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL, body TEXT NOT NULL,
        PRIMARY KEY(kind,id)
      );
      CREATE TABLE IF NOT EXISTS visitors (
        id TEXT PRIMARY KEY, created_at TEXT NOT NULL, last_seen TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS visitor_state (
        visitor_id TEXT PRIMARY KEY REFERENCES visitors(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL, payload_hash TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('compute','inquiry')), status TEXT NOT NULL DEFAULT 'pending',
        body TEXT NOT NULL, created_at TEXT NOT NULL,
        UNIQUE(visitor_id,idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS requests_visitor ON requests(visitor_id,created_at);
      CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        visitor_id TEXT REFERENCES visitors(id) ON DELETE SET NULL,
        idempotency_key TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        section TEXT NOT NULL CHECK(section IN ('news','literacy')),
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        body TEXT NOT NULL,
        tag TEXT NOT NULL,
        cover TEXT,
        author TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden')),
        created_at TEXT NOT NULL,
        UNIQUE(visitor_id,idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS articles_feed ON articles(section,status,created_at DESC);
      CREATE TABLE IF NOT EXISTS uploads (
        id TEXT PRIMARY KEY,
        visitor_id TEXT REFERENCES visitors(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        mime TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS uploads_visitor ON uploads(visitor_id,created_at);
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        owner_hash TEXT NOT NULL UNIQUE,
        nickname TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        avatar BLOB,
        avatar_version TEXT,
        avatar_color TEXT,
        plate TEXT,
        plate_visible INTEGER NOT NULL DEFAULT 0,
        pinned_id TEXT REFERENCES articles(id) ON DELETE SET NULL
      );
    `);
    /* 兼容早期创建过 articles 表、但缺少 payload_hash 列的开发数据库 */
    const articleColumns = new Set(
      (db.prepare("PRAGMA table_info(articles)").all() as any[]).map(
        (column) => column.name,
      ),
    );
    if (!articleColumns.has("payload_hash"))
      db.exec(
        "ALTER TABLE articles ADD COLUMN payload_hash TEXT NOT NULL DEFAULT ''",
      );
    // Existing bylines and browser cookies do not establish account ownership.
    if (!articleColumns.has("profile_id"))
      db.exec(
        "ALTER TABLE articles ADD COLUMN profile_id TEXT REFERENCES profiles(id)",
      );
    // Keep the original publication gate. A legacy hidden row with no
    // owner-initiated transition cannot be restored through these endpoints.
    for (const [name, definition] of Object.entries({
      hidden_state: "TEXT CHECK(hidden_state IN ('private','draft','trashed'))",
      previous_state:
        "TEXT CHECK(previous_state IN ('published','private','draft'))",
      visibility:
        "TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','private'))",
      comments_enabled:
        "INTEGER NOT NULL DEFAULT 1 CHECK(comments_enabled IN (0,1))",
      version: "INTEGER NOT NULL DEFAULT 1 CHECK(version > 0)",
      updated_at: "TEXT",
    })) {
      if (!articleColumns.has(name))
        db.exec(`ALTER TABLE articles ADD COLUMN ${name} ${definition}`);
    }
    // Preserve the existing public profile on upgrade, including its pinned post.
    const profileColumns = db.prepare("PRAGMA table_info(profiles)").all() as {
      name: string;
    }[];
    for (const column of ["bio_visible", "list_visible"]) {
      if (!profileColumns.some(({ name }) => name === column))
        db.exec(
          `ALTER TABLE profiles ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 1 CHECK(${column} IN (0,1))`,
        );
    }
    db.exec(`
      CREATE INDEX IF NOT EXISTS articles_profile ON articles(profile_id,status,created_at DESC,id DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS profile_publication ON articles(profile_id,idempotency_key)
        WHERE profile_id IS NOT NULL;
      -- Retain only submission receipts so a delayed retry cannot recreate
      -- permanently deleted content or reset the publication rate limit.
      CREATE TABLE IF NOT EXISTS deleted_publications (
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        visitor_id TEXT REFERENCES visitors(id) ON DELETE SET NULL,
        idempotency_key TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(profile_id,idempotency_key),
        UNIQUE(visitor_id,idempotency_key)
      );
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
    migrateAttachments(db, articleColumns);
    migrateReviews(db);
    migrateOperations(db);
    migrateAccounts(db);
    migrateAgents(db);
    migrateAI(db,previousVersion);
    migrateSkills(db);
    migrateAbility(db);
    migrateComments(db);
    importContent(db, initialContent(), false);
  })();
  return db;
}
export type DB = ReturnType<typeof openDatabase>;
export type ContentRecord = {
  kind: string;
  id: string;
  position: number;
  body: unknown;
};
export const contentKinds = [
  "news",
  "courses",
  "gear",
  "tiers",
  "config",
] as const;
export function initialContent(): ContentRecord[] {
  const records: ContentRecord[] = [];
  const groups = {
    news: seed.NEWS_ARTICLES,
    courses: seed.LITERACY_COURSES,
    gear: seed.GEAR_PRODUCTS,
    tiers: seed.COMPUTE_TIERS,
  };
  for (const [kind, rows] of Object.entries(groups))
    rows.forEach((body, position) => {
      records.push({
        kind,
        id: "id" in body ? body.id : body.code,
        position,
        body,
      });
    });
  records.push({
    kind: "config",
    id: "assessment",
    position: 0,
    body: {
      questions: seed.ASSESSMENT_QUESTIONS,
      recommendations: seed.PORTRAIT_RECOMMENDATIONS,
    },
  });
  return records;
}
export function importContent(
  db: Database.Database,
  records: ContentRecord[],
  overwrite: boolean,
) {
  const sql = overwrite
    ? "INSERT INTO content VALUES (@kind,@id,@position,@body) ON CONFLICT(kind,id) DO UPDATE SET position=excluded.position,body=excluded.body"
    : "INSERT OR IGNORE INTO content VALUES (@kind,@id,@position,@body)";
  const insert = db.prepare(sql);
  for (const row of records)
    insert.run({ ...row, body: JSON.stringify(row.body) });
}
export function listContent(db: DB, kind: string): any[] {
  return (
    db
      .prepare("SELECT body FROM content WHERE kind=? ORDER BY position,id")
      .all(kind) as { body: string }[]
  ).map((r) => JSON.parse(r.body));
}
export function getContent(db: DB, kind: string, id: string): any {
  const row = db
    .prepare("SELECT body FROM content WHERE kind=? AND id=?")
    .get(kind, id) as { body: string } | undefined;
  return row ? JSON.parse(row.body) : null;
}
