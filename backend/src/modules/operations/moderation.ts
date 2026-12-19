import type { ArticleSection } from "@aidapass/shared/types";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { changeVersion, page, selectPage } from "./store";
import { publicationChanged, reviewInfo } from "../agents/review";
import { visibleArticle } from "./sampleVisibility";

const withdrawal = `a.status='published' AND EXISTS(
  SELECT 1 FROM agent_notes n WHERE n.article_id=a.id AND n.type='withdraw-request'
    AND NOT ${publicationChanged})`;
// Never coalesce in the revision body. A held publication and a proposed
// replacement may have different titles, attachments and even sections.
const fields = (
  admin: boolean,
) => `a.id,a.title,a.section,coalesce(p.nickname,a.author) AS author,
  a.profile_id AS profileId,a.version,coalesce(a.updated_at,a.created_at) AS updatedAt,
  CASE WHEN t.article_id IS NULL THEN 'published' ELSE 'taken_down' END AS status,
  h.note AS reason,EXISTS(SELECT 1 FROM article_reviews r
    WHERE r.article_id=a.id AND r.state='pending') AS hasProposal,
  ${admin ? withdrawal : "0"} AS withdrawalRequested`;
const source = `FROM articles a LEFT JOIN profiles p ON p.id=a.profile_id
  LEFT JOIN article_takedowns t ON t.article_id=a.id AND t.version=a.version
  LEFT JOIN article_history h ON h.article_id=t.article_id AND h.version=t.version
  WHERE a.visibility='public' AND a.hidden_state IS NULL AND
    ((a.status='published' AND t.article_id IS NULL)
    OR (a.status='hidden' AND t.article_id IS NOT NULL AND h.action='take_down'))`;

type Article = {
  id: string;
  title: string;
  section: ArticleSection;
  author: string;
  profileId: string | null;
  version: number;
  updatedAt: string;
  status: "published" | "taken_down";
  reason: string | null;
  hasProposal: number;
  withdrawalRequested: number;
};

function flags(row: Article) {
  return {
    hasProposal: !!row.hasProposal,
    withdrawalRequested: !!row.withdrawalRequested,
  };
}

export function listArticles(
  db: DB,
  admin: boolean,
  query: Record<string, unknown>,
) {
  const { status = "published", section } = query;
  assert(
    section === undefined || section === "news" || section === "literacy",
    "栏目无效。",
  );
  const requests = status === "withdraw_requested";
  assert(
    status === "published" || status === "taken_down" || requests,
    "文章状态无效。",
  );
  if (!admin && status !== "published")
    throw new HttpError(403, "仅管理员可查询已下架文章或撤稿申请。");
  const { items, total } = selectPage<Article>(
    db,
    `
    SELECT * FROM (SELECT ${fields(admin)} ${source}${admin ? "" : " AND " + visibleArticle})
    WHERE ${requests ? "withdrawalRequested=1" : "status=@status"}
      AND (@section IS NULL OR section=@section)
      AND (@q='' OR instr(lower(title||' '||author||' '||id||' '||coalesce(profileId,'')),lower(@q))>0)`,
    "updatedAt DESC,id DESC",
    { ...page(query), section: section ?? null, status },
  );
  return {
    items: items.map((row) => ({ ...row, ...flags(row) })),
    total,
  };
}

export function articleDetail(db: DB, admin: boolean, id: string) {
  const row = db
    .prepare(
      `SELECT ${fields(admin)},a.body,a.tag,a.summary,a.cover,
    a.profile_id IS NOT NULL AND a.comments_enabled AS commentsEnabled
    ${source} AND a.id=? AND (? OR (${visibleArticle}))`,
    )
    .get(id, Number(admin)) as
    | (Article & {
        body: string;
        tag: string;
        summary: string;
        cover: string | null;
        commentsEnabled: number;
      })
    | undefined;
  if (!row) throw new HttpError(404, "未找到可管理的文章。");
  const { agentNotes, frozen } = reviewInfo(db, id, row.version, admin);
  return {
    ...row,
    agentNotes,
    frozen,
    commentsEnabled: !!row.commentsEnabled,
    ...flags(row),
  };
}

// Called in the same write transaction as the administrator recheck.
export function moderate(
  db: DB,
  actor: string,
  id: string,
  body: Record<string, unknown>,
) {
  const version = changeVersion(body?.version, 1);
  const { action, reason } = body;
  assert(
    typeof reason === "string" &&
      reason.trim().length > 0 &&
      reason.trim().length <= 500,
    "请填写 1–500 字的操作原因。",
  );
  assert(action === "take_down" || action === "restore", "请选择下架或恢复。");
  const down = action === "take_down";
  const current = articleDetail(db, true, id);
  if (current.version !== version || (current.status === "published") !== down)
    throw new HttpError(409, "文章状态或版本已变化，请刷新后再操作。");
  const at = new Date().toISOString();
  db.prepare(
    `UPDATE articles SET status=?,version=version+1,updated_at=? WHERE id=? AND version=?`,
  ).run(down ? "hidden" : "published", at, id, version);
  db.prepare(
    `INSERT INTO article_history
      (article_id,version,actor_profile_id,role,action,at,note,snapshot)
      VALUES (?,?,?,'admin',?,?,?,?)`,
  ).run(
    id,
    version + 1,
    actor,
    down ? "take_down" : "restore_publication",
    at,
    reason.trim(),
    JSON.stringify({ title: current.title }),
  );
  if (down) {
    db.prepare(
      "INSERT INTO article_takedowns(article_id,version) VALUES (?,?)",
    ).run(id, version + 1);
    db.prepare("UPDATE profiles SET pinned_id=NULL WHERE pinned_id=?").run(id);
  } else {
    db.prepare(
      "DELETE FROM article_takedowns WHERE article_id=? AND version=?",
    ).run(id, version);
  }
  return articleDetail(db, true, id);
}
