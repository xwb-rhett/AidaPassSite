import type { Express, RequestHandler } from "express";
import { articleUploadName } from "@aidapass/shared/articleImages";
import { articleStats } from "@aidapass/shared/articleLimits";
import { categories } from "@aidapass/shared/sections";
import type { ArticleSection, PublishedArticle } from "@aidapass/shared/types";
import type { DB } from "../../database";
import { articleFields } from "./feed";
import { syncAttachments } from "./attachments";
import {
  publicationState,
  requireWriter,
  type ConfirmArticleActor,
} from "../auth/articleRoles";
import {
  eraseHistoryContent,
  logArticle,
  submitRevision,
  type Actor,
} from "./reviewStore";
import { assert, HttpError } from "../../middleware/http";

type ActiveState = "published" | "private" | "draft";
type Managed = Omit<PublishedArticle, "body"> & {
  profileId: string;
  state: ActiveState | "trashed" | "pending" | "rejected";
  reviewNote?: string | null;
  hasPublishedVersion?: boolean;
  visibility: "public" | "private";
  previousState: ActiveState | null;
  version: number;
  commentsEnabled: boolean;
  updatedAt: string;
};
export type Detail = Managed & { body: string };
type Input = Record<string, unknown>;

function validCover(src: string) {
  if (src.length > 200 || src.includes("..")) return false;
  return (
    !!articleUploadName(src) ||
    /^\/assets\/(?:products|aistudio)\/[\w./-]+\.(?:jpg|jpeg|png|webp)$/i.test(
      src,
    )
  );
}

// Text limits are shared by the browser editor and the local editorial API.
export function articleTextInput(input: Input) {
  const { section, tag } = input;
  assert(section === "news" || section === "literacy", "请选择栏目。");
  const title = typeof input.title === "string" ? input.title.trim() : "";
  assert(title.length >= 1 && title.length <= 80, "标题需要 1–80 个字。");
  const body = typeof input.body === "string" ? input.body.trim() : "";
  const stats = articleStats(body);
  assert(!stats.error, stats.error);
  const tags: readonly string[] = categories[section];
  assert(typeof tag === "string" && tags.includes(tag), "请选择有效分类。");
  const summary = (
    typeof input.summary === "string" && input.summary.trim()
      ? input.summary.trim()
      : stats.excerpt || title
  ).slice(0, 160);
  return { section, title, body, tag, summary } as const;
}

export function articleInput(input: Input, previous?: Detail) {
  const text = articleTextInput(input);
  const { cover = null } = input;
  assert(
    cover === null || (typeof cover === "string" && validCover(cover)),
    "封面地址无效。",
  );
  assert(input.consent === true, "请先确认原创与发布说明。");
  const {
    visibility = previous?.visibility ?? "public",
    commentsEnabled = previous?.commentsEnabled ?? true,
  } = input;
  assert(
    visibility === "public" || visibility === "private",
    "请选择可见范围。",
  );
  assert(typeof commentsEnabled === "boolean", "请选择是否允许评论。");
  return {
    ...text,
    cover,
    visibility,
    commentsEnabled,
  } as const;
}

// A published row remains the reader's copy until a reviewer promotes the
// proposal. This projection is only used by the author and review endpoints.
const source = `FROM (
    SELECT a.id,a.created_at,a.profile_id,a.author,a.version,a.status,a.hidden_state,
      a.previous_state,r.state AS review_state,r.note,
      coalesce(r.updated_at,a.updated_at) AS updated_at,
      coalesce(r.section,a.section) AS section,coalesce(r.title,a.title) AS title,
      coalesce(r.summary,a.summary) AS summary,coalesce(r.body,a.body) AS body,
      coalesce(r.tag,a.tag) AS tag,
      CASE WHEN r.article_id IS NULL THEN a.cover ELSE r.cover END AS cover,
      CASE WHEN r.article_id IS NULL THEN a.visibility ELSE 'public' END AS visibility,
      coalesce(r.comments_enabled,a.comments_enabled) AS comments_enabled
    FROM articles a LEFT JOIN article_reviews r ON r.article_id=a.id
    WHERE a.status='published' OR a.hidden_state IS NOT NULL
  ) a JOIN profiles p ON p.id=a.profile_id`;
const ownerFields = `${articleFields},
  COALESCE(a.review_state,a.hidden_state,'published') AS state,
  a.previous_state AS previousState, a.visibility, a.version,
  a.note AS reviewNote, a.status='published' AS hasPublishedVersion`;

export function proposed(article: Managed) {
  return article.state === "pending" || article.state === "rejected";
}

function jsonFlags<T extends Managed>(row: T) {
  const result = {
    ...row,
    authorAvatar: !!row.authorAvatar,
    commentsEnabled: !!row.commentsEnabled,
  };
  if (proposed(row)) result.hasPublishedVersion = !!row.hasPublishedVersion;
  else {
    delete result.reviewNote;
    delete result.hasPublishedVersion;
  }
  return result;
}

export function managedArticles(db: DB, owner: string) {
  const rows = db
    .prepare(
      `SELECT ${ownerFields} ${source} WHERE a.profile_id=?
    ORDER BY updatedAt DESC,a.id DESC`,
    )
    .all(owner) as Managed[];
  return rows.map(jsonFlags);
}

export function reviewQueue(db: DB, reviewer: string) {
  const rows = db
    .prepare(
      `SELECT ${ownerFields}, EXISTS(SELECT 1 FROM agent_articles WHERE article_id=a.id) AS agentOnly
      ${source} WHERE a.review_state='pending'
    AND a.profile_id<>? ORDER BY updatedAt,a.id`,
    )
    .all(reviewer) as (Managed & { agentOnly: number })[];
  return rows.map((row) => ({ ...jsonFlags(row), agentOnly: !!row.agentOnly }));
}

export function managedArticle(db: DB, owner: string, id: string) {
  const row = db
    .prepare(
      `SELECT ${ownerFields},a.body ${source} WHERE a.profile_id=? AND a.id=?`,
    )
    .get(owner, id) as Detail | undefined;
  if (!row) throw new HttpError(404, "未找到可管理的内容。");
  return jsonFlags(row);
}

export function publishedSection(db: DB, id: string) {
  return db
    .prepare("SELECT section FROM articles WHERE id=? AND status='published'")
    .pluck()
    .get(id) as ArticleSection | undefined;
}

function revision(db: DB, owner: string, id: string, input: Input) {
  const current = managedArticle(db, owner, id);
  assert(input && Number.isSafeInteger(input.version), "请提供内容版本。");
  if (current.version !== input.version)
    throw new HttpError(409, "这篇内容已在其他页面更新，请刷新后再操作。");
  return current;
}

function changeArticle(
  db: DB,
  current: Detail,
  input: Input,
  visitorId: string,
  actor: Actor,
) {
  const next = { ...current };
  const conflict = () => {
    throw new HttpError(409, "这篇内容当前不能执行此操作，请刷新后再试。");
  };
  if (current.state === "trashed" && input.action !== "restore") conflict();
  if (proposed(current) && input.action === "comments") conflict();
  switch (input.action) {
    case "edit":
      assert(
        input.publish === undefined || typeof input.publish === "boolean",
        "请确认发布方式。",
      );
      if (input.publish === false && current.state !== "draft") conflict();
      Object.assign(next, articleInput(input, current));
      next.state =
        input.publish === false
          ? "draft"
          : next.visibility === "private"
            ? "private"
            : "published";
      break;
    case "private":
      if (current.state !== "published") conflict();
      next.visibility = "private";
      next.state = "private";
      break;
    case "public":
      if (current.state !== "private") conflict();
      next.visibility = "public";
      next.state = "published";
      break;
    case "withdraw":
      if (
        current.state !== "published" &&
        current.state !== "private" &&
        !proposed(current)
      )
        conflict();
      next.state = "draft";
      break;
    case "republish":
      if (current.state !== "draft" && current.state !== "rejected") conflict();
      next.state = current.visibility === "private" ? "private" : "published";
      break;
    case "comments":
      assert(
        typeof input.commentsEnabled === "boolean",
        "请选择是否允许评论。",
      );
      next.commentsEnabled = input.commentsEnabled;
      break;
    case "trash":
      if (current.state === "trashed") return conflict();
      next.previousState =
        current.state === "pending" || current.state === "rejected"
          ? "draft"
          : current.state;
      next.state = "trashed";
      break;
    case "restore":
      if (current.state !== "trashed" || !current.previousState)
        return conflict();
      next.state = current.previousState;
      next.previousState = null;
      break;
    default:
      throw new HttpError(400, "不支持的操作。");
  }

  const destination = publicationState(
    actor.role,
    next.section,
    next.visibility,
  );
  if (next.state === "published" && input.action !== "comments")
    next.state = destination;
  const at = new Date().toISOString();
  if (next.state === "pending") {
    const result = db
      .prepare(
        `
      UPDATE articles SET version=version+1,
        hidden_state=CASE WHEN status='published' THEN NULL ELSE 'draft' END,
        previous_state=NULL
      WHERE id=? AND profile_id=? AND version=?
    `,
      )
      .run(next.id, next.profileId, next.version);
    if (result.changes !== 1) conflict();
    submitRevision(db, next, visitorId, at);
  } else {
    writeArticle(
      db,
      next,
      visitorId,
      input.action === "edit" || proposed(current),
    );
  }
  const after = managedArticle(db, next.profileId, next.id);
  logArticle(
    db,
    actor,
    after,
    next.state === "pending" ? "submit" : String(input.action),
  );
  return after;
}

// The caller holds an immediate transaction and has checked the expected
// version. Transfer links before removing the proposal or hiding its base row.
export function writeArticle(
  db: DB,
  next: Detail,
  visitorId: string,
  sync: boolean,
) {
  if (sync) syncAttachments(db, next, visitorId, next.profileId);
  const result = db
    .prepare(
      `
    UPDATE articles SET section=@section,title=@title,summary=@summary,body=@body,
      tag=@tag,cover=@cover,status=@status,hidden_state=@hiddenState,
      previous_state=@previousState,visibility=@visibility,comments_enabled=@comments,
      version=version+1,updated_at=@updatedAt
    WHERE id=@id AND profile_id=@profileId AND version=@version
  `,
    )
    .run({
      ...next,
      status: next.state === "published" ? "published" : "hidden",
      hiddenState: next.state === "published" ? null : next.state,
      comments: Number(next.commentsEnabled),
      updatedAt: new Date().toISOString(),
    });
  if (result.changes !== 1) throw new HttpError(409, "内容版本已变化。");
  db.prepare("DELETE FROM article_reviews WHERE article_id=?").run(next.id);
  if (next.state !== "published")
    db.prepare(
      "UPDATE profiles SET pinned_id=NULL WHERE id=? AND pinned_id=?",
    ).run(next.profileId, next.id);
}

// Both personal and job drafts retain the original receipt for rate limits.
// Call only after checking ownership and the trashed revision in a write transaction.
export function purgeTrashedArticle(
  db: DB,
  owner: string,
  id: string,
  version: number,
) {
  eraseHistoryContent(db, id);
  db.prepare(
    `INSERT INTO deleted_publications (profile_id,visitor_id,idempotency_key,created_at)
     SELECT profile_id,visitor_id,idempotency_key,created_at FROM articles WHERE id=? AND profile_id=?`,
  ).run(id, owner);
  const result = db
    .prepare(
      "DELETE FROM articles WHERE id=? AND profile_id=? AND version=? AND hidden_state='trashed'",
    )
    .run(id, owner, version);
  if (result.changes !== 1) throw new HttpError(409, "内容版本已变化。");
}

export function registerArticleManagement(
  app: Express,
  db: DB,
  authenticate: RequestHandler,
  load: RequestHandler,
  notify: (section: ArticleSection) => void,
  confirmActor: ConfirmArticleActor,
) {
  const path = "/api/profile/articles/:id";
  app.get(path, authenticate, load, (req, res) => {
    res.json(managedArticle(db, res.locals.profile.id, req.params.id));
  });
  app.get(path + "/history", authenticate, load, (req, res) => {
    const article = managedArticle(db, res.locals.profile.id, req.params.id);
    const events = db
      .prepare(
        "SELECT version,action,role,at,note FROM article_history WHERE article_id=? ORDER BY version DESC",
      )
      .all(article.id);
    res.json({ events });
  });
  app.patch(path, authenticate, requireWriter, load, (req, res) => {
    const { before, after } = db
      .transaction(() => {
        const actor = confirmActor(req, res);
        const before = revision(db, actor.id, req.params.id, req.body);
        const live = publishedSection(db, before.id);
        const after = changeArticle(
          db,
          before,
          req.body,
          res.locals.visitorId,
          actor,
        );
        return { before: live, after };
      })
      .immediate();
    // Notify both sections on a move. Never send private content in events.
    const sections = new Set<ArticleSection>();
    if (before && !proposed(after)) sections.add(before);
    if (after.state === "published") sections.add(after.section);
    sections.forEach(notify);
    res.json(after);
  });
  app.delete(path, authenticate, requireWriter, load, (req, res) => {
    db.transaction(() => {
      const actor = confirmActor(req, res);
      const owner = actor.id;
      const row = revision(db, owner, req.params.id, req.body);
      if (row.state !== "trashed")
        throw new HttpError(409, "只有回收站中的内容可以彻底删除。");
      logArticle(db, actor, { ...row, version: row.version + 1 }, "delete");
      purgeTrashedArticle(db, owner, row.id, row.version);
    }).immediate();
    res.json({ ok: true });
  });
}
