import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { page, selectPage } from "./store";

// Reuse A3's decision records, including those written before v10. Only the
// reviewed title is projected. Permanent deletion also erases that snapshot
// and its note. An author's own 'restore' is not a moderation action.
const articles = `
  SELECT h.rowid * 2 AS id,
    CASE WHEN h.action IN ('approve','reject') THEN 'review' ELSE 'moderation' END AS kind,
    CASE WHEN h.action='restore_publication' THEN 'restore' ELSE h.action END AS action,
    coalesce(h.actor_profile_id,'') AS actorId,coalesce(actor.nickname,'已注销账号') AS actor,
    h.role AS actorRole,h.article_id AS targetId,
    coalesce(json_extract(h.snapshot,'$.title'),h.article_id) AS target,
    h.version,h.at,h.note AS reason,NULL AS fromRole,NULL AS toRole,
    coalesce(author.nickname,a.author,'')||' '||coalesce(a.profile_id,'') AS byline
  FROM article_history h LEFT JOIN profiles actor ON actor.id=h.actor_profile_id
  LEFT JOIN articles a ON a.id=h.article_id LEFT JOIN profiles author ON author.id=a.profile_id
  WHERE h.action IN ('approve','reject','take_down','restore_publication')`;
const roles = `
  SELECT h.id * 2 - 1 AS id,'role' AS kind,'set_role' AS action,
    h.actor_profile_id AS actorId,actor.nickname AS actor,'admin' AS actorRole,
    h.profile_id AS targetId,p.nickname AS target,h.version,h.at,h.reason,
    h.from_role AS fromRole,h.to_role AS toRole,'' AS byline
  FROM profile_role_history h JOIN profiles p ON p.id=h.profile_id
  JOIN profiles actor ON actor.id=h.actor_profile_id`;
// Keep existing positive article and role event IDs stable.
const samples = `
  SELECT -h.version AS id,'samples' AS kind,
    CASE WHEN h.enabled THEN 'show_samples' ELSE 'hide_samples' END AS action,
    h.actor_profile_id AS actorId,actor.nickname AS actor,'admin' AS actorRole,
    'sample-visibility' AS targetId,'排版样稿' AS target,h.version,h.at,NULL AS reason,
    NULL AS fromRole,NULL AS toRole,'' AS byline
  FROM sample_visibility_history h JOIN profiles actor ON actor.id=h.actor_profile_id`;

export function listEvents(
  db: DB,
  admin: boolean,
  query: Record<string, unknown>,
) {
  const { kind = admin ? null : "review", articleId } = query;
  assert(
    kind === null ||
      kind === "review" ||
      kind === "moderation" ||
      kind === "role" ||
      kind === "samples",
    "操作类型无效。",
  );
  if (!admin && kind !== "review")
    throw new HttpError(403, "仅可查看审核记录。");
  assert(
    articleId === undefined ||
      (typeof articleId === "string" &&
        !!articleId.trim() &&
        articleId.length <= 100),
    "文章标识无效。",
  );
  const source =
    articleId || kind === "review" || kind === "moderation"
      ? articles
      : kind === "role"
        ? roles
        : kind === "samples"
          ? samples
          : [articles, roles, samples].join(" UNION ALL ");
  return selectPage(
    db,
    `
    SELECT id,kind,action,actorId,actor,actorRole,targetId,target,version,at,reason,fromRole,toRole
    FROM (${source})
    WHERE (@kind IS NULL OR kind=@kind)
      AND (@articleId IS NULL OR targetId=@articleId)
      AND (@q='' OR instr(lower(actor||' '||actorId||' '||target||' '||targetId||' '||byline),lower(@q))>0)`,
    "at DESC, CASE WHEN kind='samples' THEN version END DESC, id DESC",
    { ...page(query), kind, articleId: articleId ?? null },
  );
}
