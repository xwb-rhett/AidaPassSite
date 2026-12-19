import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { imageNamePattern } from "@aidapass/shared/articleImages";
import type { DB } from "../../database";
import { hash } from "../../input";
import { HttpError } from "../../middleware/http";
import { record } from "./security";
import type { Agent } from "./clients";

// Content remains in article_history. Seal the actual pending projection, source
// list and attachment bytes so a changed object cannot inherit an approval.
function snapshot(db: DB, id: string, uploadDir: string) {
  const row = db
    .prepare(
      `SELECT a.id,a.profile_id,a.version,r.section,r.title,r.summary,
    r.tag,r.body,r.cover,r.comments_enabled,m.sources FROM article_reviews r
    JOIN articles a ON a.id=r.article_id JOIN agent_articles m ON m.article_id=a.id
    WHERE a.id=? AND r.state='pending'`,
    )
    .get(id) as { version: number; sources: string; body: string } | undefined;
  if (!row) throw new HttpError(409, "待审稿件已变化。");
  const images = db
    .prepare(
      `SELECT u.filename FROM review_uploads r JOIN uploads u ON u.id=r.upload_id
    WHERE r.article_id=? ORDER BY u.filename`,
    )
    .pluck()
    .all(id) as string[];
  if (images.length > 12) throw new HttpError(409, "每稿最多关联 12 张图片。");
  const digest = createHash("sha256").update(JSON.stringify([row, images]));
  for (const name of images) {
    if (!imageNamePattern.test(name))
      throw new HttpError(409, "待审图片无效。");
    try {
      digest.update(
        createHash("sha256")
          .update(readFileSync(join(uploadDir, name)))
          .digest(),
      );
    } catch {
      throw new HttpError(409, "待审图片缺失，请退回重审。");
    }
  }
  return { ...row, digest: digest.digest("hex") };
}

export function seal(db: DB, id: string, client: Agent, uploadDir: string) {
  const { version, sources, digest, body } = snapshot(db, id, uploadDir);
  const key = hash(body.normalize("NFKC").replace(/\s+/g, "").toLowerCase());
  const copies = db
    .prepare(
      `SELECT count(DISTINCT s.article_id) FROM agent_checks s
    JOIN agent_clients c ON c.id=s.client_id WHERE c.profile_id=? AND s.content_key=? AND s.article_id<>? AND s.at>=?`,
    )
    .pluck()
    .get(
      client.profileId,
      key,
      id,
      new Date(Date.now() - 3600000).toISOString(),
    ) as number;
  if (copies >= 2) throw new HttpError(429, "请核查重复稿件。");
  db.prepare(
    `INSERT INTO agent_checks(article_id,version,client_id,digest,sources,content_key,at)
    VALUES(?,?,?,?,?,?,?)`,
  ).run(id, version, client.id, digest, sources, key, new Date().toISOString());
}

// Both review desks query a row named visible (id, profileId, version).
// Taking an article down and restoring it advances the version without a
// submission. Keep the last submitter's freeze, but never reuse its approval.
export const frozenReview = `EXISTS(
  SELECT 1 FROM agent_freezes f WHERE f.scope='all'
    OR (f.scope='profile' AND f.target=visible.profileId)
    OR (f.scope='client' AND f.target=(
      SELECT s.client_id FROM agent_checks s WHERE s.article_id=visible.id
      AND s.version<=visible.version ORDER BY s.version DESC LIMIT 1))
    OR EXISTS(SELECT 1 FROM agent_notes n JOIN agent_clients c ON c.id=n.client_id
      WHERE n.article_id=visible.id AND n.version=visible.version AND n.type='review'
      AND ((f.scope='client' AND f.target=c.id) OR (f.scope='profile' AND f.target=c.profile_id)))
)`;

// A request follows the public copy, even if draft edits or returns advance
// the article version. Both the operations list and individual notes use n.
export const publicationChanged = `EXISTS(
  SELECT 1 FROM article_history changed
  WHERE changed.article_id=n.article_id AND changed.version>n.version
    AND changed.action IN ('approve','take_down','restore_publication'))`;

type AgentNote = {
  type: "review" | "withdraw-request";
  decision: "approve" | "reject" | null;
  note: string;
  at: string;
  clientId: string;
  version: number;
  historical: number;
};

export function reviewInfo(
  db: DB,
  id: string,
  version: number,
  includeNotes = true,
) {
  const row = db
    .prepare(
      `SELECT sources, ${frozenReview} AS held FROM (
        SELECT a.id,a.profile_id AS profileId,? AS version,m.sources
        FROM agent_articles m JOIN articles a ON a.id=m.article_id WHERE m.article_id=?
      ) visible`,
    )
    .get(version, id) as { sources: string; held: number } | undefined;
  const agentNotes =
    includeNotes && row
      ? db
          .prepare<[string, number], AgentNote>(
            `SELECT type,decision,note,at,client_id AS clientId,version,
              type='withdraw-request' AND ${publicationChanged} AS historical
            FROM agent_notes n WHERE article_id=? AND (version=? OR type='withdraw-request')
            ORDER BY version DESC,at DESC`,
          )
          .all(id, version)
          .map(({ historical, ...note }) =>
            historical ? { ...note, historical: true } : note,
          )
      : [];
  return {
    agentNotes,
    frozen: !!row?.held,
    sources: row ? JSON.parse(row.sources) : [],
  };
}
export function checkDecision(
  db: DB,
  id: string,
  version: number,
  action: string,
  actorId: string,
  uploadDir: string,
) {
  if (!db.prepare("SELECT 1 FROM agent_articles WHERE article_id=?").get(id))
    return;
  const check = db
    .prepare(
      `SELECT s.digest,c.id,c.profile_id AS profileId FROM agent_checks s
    JOIN agent_clients c ON c.id=s.client_id WHERE s.article_id=? AND s.version=?`,
    )
    .get(id, version) as
    { id: string; profileId: string; digest: string } | undefined;
  if (action === "approve") {
    if (reviewInfo(db, id, version, false).frozen)
      throw new HttpError(409, "关联凭证已冻结，请先人工排查。");
    if (!check || snapshot(db, id, uploadDir).digest !== check.digest)
      throw new HttpError(
        409,
        "待审内容缺少有效校验或发生变化，请退回重新送审。",
      );
  }
  record(db, { client: check, action, actorId, articleId: id, version });
}
