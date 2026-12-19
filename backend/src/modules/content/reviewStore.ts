import type { DB } from "../../database";
import type { ArticleRole } from "../auth/articleRoles";
import type { ArticleSection } from "@aidapass/shared/types";
import { syncAttachments } from "./attachments";

type Content = {
  id: string;
  profileId: string;
  section: ArticleSection;
  title: string;
  summary: string;
  tag: string;
  body: string;
  cover: string | null;
  commentsEnabled: boolean;
};

export function migrateReviews(db: DB) {
  // Public reads, search, comments, pins, exports and SSE continue to use
  // articles exclusively. No existing publication changes on upgrade.
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_reviews (
      article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
      state TEXT NOT NULL CHECK(state IN ('pending','rejected')),
      section TEXT NOT NULL CHECK(section IN ('news','literacy')),
      title TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL,
      tag TEXT NOT NULL, cover TEXT,
      comments_enabled INTEGER NOT NULL CHECK(comments_enabled IN (0,1)),
      note TEXT, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS review_queue ON article_reviews(state,updated_at,article_id);
    CREATE TABLE IF NOT EXISTS review_uploads (
      article_id TEXT NOT NULL REFERENCES article_reviews(article_id) ON DELETE CASCADE,
      upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
      PRIMARY KEY(article_id,upload_id)
    );
    CREATE INDEX IF NOT EXISTS review_files ON review_uploads(upload_id,article_id);
    CREATE TABLE IF NOT EXISTS article_history (
      article_id TEXT NOT NULL, version INTEGER NOT NULL,
      actor_profile_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      role TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL,
      note TEXT, snapshot TEXT,
      PRIMARY KEY(article_id,version)
    );
  `);
}

// Always validate and link the new images before dropping any previous links.
// A pending revision must never grant public access to its new attachments.
export function submitRevision(
  db: DB,
  article: Content,
  visitor: string,
  at: string,
) {
  db.prepare(
    `
    INSERT INTO article_reviews
      (article_id,state,section,title,summary,body,tag,cover,comments_enabled,updated_at)
    VALUES (@id,'pending',@section,@title,@summary,@body,@tag,@cover,@comments,@at)
    ON CONFLICT(article_id) DO UPDATE SET state='pending', section=excluded.section,
      title=excluded.title, summary=excluded.summary, body=excluded.body, tag=excluded.tag,
      cover=excluded.cover, comments_enabled=excluded.comments_enabled, note=NULL,
      updated_at=excluded.updated_at
  `,
  ).run({ ...article, comments: Number(article.commentsEnabled), at });
  syncAttachments(db, article, visitor, article.profileId, true);
  db.prepare(
    `DELETE FROM article_uploads WHERE article_id=? AND NOT EXISTS
    (SELECT 1 FROM articles WHERE id=? AND status='published')`,
  ).run(article.id, article.id);
}

export type Actor = { id: string; role: ArticleRole };
export function logArticle(
  db: DB,
  actor: Actor,
  article: Content & { version: number; state: string },
  action: string,
  note: string | null = null,
) {
  const {
    id,
    version,
    section,
    title,
    summary,
    body,
    tag,
    cover,
    commentsEnabled,
    state,
  } = article;
  const snapshot = JSON.stringify({
    section,
    title,
    summary,
    body,
    tag,
    cover,
    commentsEnabled,
    state,
  });
  db.prepare(
    `INSERT INTO article_history
    (article_id,version,actor_profile_id,role,action,at,note,snapshot)
    VALUES (?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    version,
    actor.id,
    actor.role,
    action,
    new Date().toISOString(),
    note,
    snapshot,
  );
}

export function eraseHistoryContent(db: DB, id: string) {
  // Keep the audit trail, never the deleted manuscript or review comments.
  db.prepare(
    "UPDATE article_history SET snapshot=NULL, note=NULL WHERE article_id=?",
  ).run(id);
}
