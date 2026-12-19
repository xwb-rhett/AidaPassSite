import type { DB } from "../../database";
import { assert } from "../../middleware/http";

export function migrateOperations(db: DB) {
  const saved = db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='profile_role_history'",
    )
    .pluck()
    .get() as string | undefined;
  const upgrade = saved && !saved.includes("'admin'");
  if (upgrade)
    db.exec("ALTER TABLE profile_role_history RENAME TO roles_before_v14");
  db.exec(`
    -- The newest entry is the grant. The site owner is stored separately.
    CREATE TABLE IF NOT EXISTS profile_role_history (
      id INTEGER PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id),
      version INTEGER NOT NULL CHECK(version>0),
      actor_profile_id TEXT NOT NULL REFERENCES profiles(id),
      from_role TEXT NOT NULL CHECK(from_role IN ('author','creator','reviewer','admin')),
      to_role TEXT NOT NULL CHECK(to_role IN ('author','creator','reviewer','admin')),
      reason TEXT NOT NULL, at TEXT NOT NULL,
      UNIQUE(profile_id, version)
    );
    -- Only a matching marker permits a restore. Legacy hidden rows and
    -- author-controlled non-public states never receive one during migration.
    CREATE TABLE IF NOT EXISTS article_takedowns (
      article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      FOREIGN KEY(article_id,version) REFERENCES article_history(article_id,version)
    );
    CREATE INDEX IF NOT EXISTS operations_article_events ON article_history(at DESC)
      WHERE action IN ('approve','reject','take_down','restore_publication');
    -- Version zero is reserved for the isolated, seeded column preview.
    CREATE TABLE IF NOT EXISTS sample_visibility_history (
      version INTEGER PRIMARY KEY CHECK(version>=0),
      enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      actor_profile_id TEXT REFERENCES profiles(id),
      at TEXT NOT NULL,
      CHECK((version=0) = (actor_profile_id IS NULL))
    );
  `);
  if (upgrade)
    db.exec(`
    INSERT INTO profile_role_history SELECT id,profile_id,version,actor_profile_id,from_role,to_role,reason,at FROM roles_before_v14;
    DROP TABLE roles_before_v14;
  `);
}

type Query = Record<string, unknown>;

export function page(query: Query) {
  const { q = "", limit = "30", offset = "0" } = query;
  assert(typeof q === "string" && q.length <= 80, "搜索内容最多 80 字。");
  assert(
    typeof limit === "string" &&
      /^\d+$/.test(limit) &&
      +limit >= 1 &&
      +limit <= 100,
    "每页可查看 1–100 条记录。",
  );
  assert(
    typeof offset === "string" &&
      /^\d+$/.test(offset) &&
      Number.isSafeInteger(+offset),
    "分页起点无效。",
  );
  return { q: q.trim(), limit: +limit, offset: +offset };
}

// The list and total must agree even when a second connection is writing.
// Only internal SQL fragments are supplied here. Bind every request value.
export function selectPage<T>(
  db: DB,
  sql: string,
  order: string,
  params: ReturnType<typeof page> & Record<string, unknown>,
) {
  return db.transaction(() => {
    const total = db
      .prepare("SELECT count(*) FROM (" + sql + ")")
      .pluck()
      .get(params) as number;
    const items = db
      .prepare(sql + " ORDER BY " + order + " LIMIT @limit OFFSET @offset")
      .all(params) as T[];
    return { items, total };
  })();
}

export function changeVersion(version: unknown, minimum: number) {
  assert(
    typeof version === "number" &&
      Number.isSafeInteger(version) &&
      version >= minimum,
    "请提供有效版本。",
  );
  return version;
}
