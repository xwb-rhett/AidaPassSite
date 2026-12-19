import type { DB } from "../../database";
import { plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";

// Public readers alias articles as "a". A stale status in an old import must
// not override an explicit privacy or withdrawal flag.
export const visibleArticle = `a.status='published' AND a.visibility='public'
  AND a.hidden_state IS NULL AND (
  a.id NOT LIKE 'sample-%' OR
  (SELECT enabled FROM sample_visibility_history ORDER BY version DESC LIMIT 1)=1
)`;

export function sampleVisibility(db: DB) {
  const row = db
    .prepare(
      "SELECT enabled,version FROM sample_visibility_history ORDER BY version DESC LIMIT 1",
    )
    .get() as { enabled: number; version: number } | undefined;
  return { enabled: row?.enabled === 1, version: row?.version ?? 0 };
}

export function changeSampleVisibility(
  db: DB,
  actor: string,
  body: Record<string, unknown> | undefined,
) {
  const { enabled, version } = body ?? {};
  assert(
    body &&
      plainObject(body) &&
      Object.keys(body).length === 2 &&
      typeof enabled === "boolean" &&
      typeof version === "number" &&
      Number.isSafeInteger(version) &&
      version >= 0,
    "请提供样稿显示状态和有效版本。",
  );

  // The latest audit entry is the setting. The caller holds the write lock.
  const current = sampleVisibility(db);
  if (version !== current.version)
    throw new HttpError(409, "样稿显示设置已更改，请刷新后再操作。");
  if (enabled === current.enabled) return current;
  db.prepare(
    "INSERT INTO sample_visibility_history(version,enabled,actor_profile_id,at) VALUES(?,?,?,?)",
  ).run(version + 1, Number(enabled), actor, new Date().toISOString());
  return { enabled, version: version + 1 };
}
