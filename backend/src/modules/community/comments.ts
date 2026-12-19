import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { requireCommenter } from "../auth/articleRoles";
import { visibleArticle } from "../operations/sampleVisibility";

export function migrateComments(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_comments (
      id TEXT PRIMARY KEY,
      article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comments_thread ON article_comments(article_id,created_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS comments_recent ON article_comments(created_at,article_id);
    CREATE INDEX IF NOT EXISTS comments_profile ON article_comments(profile_id);
    CREATE TABLE IF NOT EXISTS comment_submissions (
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      submitted_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS submissions_by_time ON comment_submissions(submitted_at);
    CREATE INDEX IF NOT EXISTS submissions_by_author ON comment_submissions(profile_id);
  `);
}

export function registerComments(
  app: Express,
  db: DB,
  authenticate: RequestHandler,
  load: RequestHandler,
  notify: (section: "news") => void,
) {
  const route = "/api/articles/:id/comments";
  function parent(id: string) {
    const post = db
      .prepare(
        `
      SELECT profile_id,comments_enabled,section FROM articles a
       WHERE id=? AND ${visibleArticle} AND profile_id IS NOT NULL
    `,
      )
      .get(id) as
      | { profile_id: string; comments_enabled: number; section: string }
      | undefined;
    if (!post) throw new HttpError(404, "内容不存在或尚未公开。");
    return post;
  }

  // Closing comments prevents replies, but keeps the existing conversation readable.
  app.get(route, (req, res) => {
    const id = req.params.id;
    const { comments_enabled } = parent(id);
    const before = req.query.before;
    const args = [id];
    if (before !== undefined) {
      assert(
        typeof before === "string" && before.length > 0 && before.length <= 80,
        "请检查评论分页参数。",
      );
      args.push(id, before);
    }
    const items = db
      .prepare(
        `
      SELECT c.id,c.body,c.created_at AS createdAt,p.nickname AS author,
             p.id AS profileId,p.avatar_color AS authorColor,p.avatar_version AS authorAvatarVersion,
             CASE WHEN p.plate_visible THEN p.plate END AS authorPlate
      FROM article_comments c JOIN profiles p ON p.id=c.profile_id
      WHERE c.article_id=?
      ${before === undefined ? "" : "AND (c.created_at,c.id)<(SELECT created_at,id FROM article_comments WHERE article_id=? AND id=?)"}
      ORDER BY c.created_at DESC,c.id DESC LIMIT 21
    `,
      )
      .all(...args) as { id: string; authorAvatarVersion: string | null }[];
    const more = items.length > 20;
    if (more) items.pop();
    const total = db
      .prepare("SELECT count(*) FROM article_comments WHERE article_id=?")
      .pluck()
      .get(id);
    res.json({
      enabled: !!comments_enabled,
      total,
      items: items.map((row) => ({
        ...row,
        authorAvatar: !!row.authorAvatarVersion,
      })),
      next: more ? items.at(-1)?.id : null,
    });
  });
  app.post(route, authenticate, requireCommenter, load, (req, res) => {
    const id = req.params.id;
    const author = res.locals.profile.id;
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    assert(
      body &&
        body.length <= 1000 &&
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body),
      "评论需要 1–1000 个字。",
    );
    const { section, result } = db
      .transaction(() => {
        const post = parent(id);
        if (!post.comments_enabled)
          throw new HttpError(403, "作者已关闭评论。");
        // Keep only short-lived timestamps, independent of moderation and removals.
        const now = Date.now();
        db.prepare("DELETE FROM comment_submissions WHERE submitted_at<=?").run(
          now - 60000,
        );
        const count = db
          .prepare(
            "SELECT count(*) FROM comment_submissions WHERE profile_id=?",
          )
          .pluck()
          .get(author) as number;
        if (count >= 10) throw new HttpError(429, "评论过于频繁，请稍后再试。");
        db.prepare(
          "INSERT INTO comment_submissions(profile_id,submitted_at) VALUES(?,?)",
        ).run(author, now);
        const key = randomUUID();
        db.prepare(
          "INSERT INTO article_comments (id,article_id,profile_id,body,created_at) VALUES(?,?,?,?,?)",
        ).run(key, id, author, body, new Date(now).toISOString());
        return {
          section: post.section,
          result: { id: key, profileId: author },
        };
      })
      .immediate();
    if (section === "news") notify(section);
    res.status(201).json(result);
  });
  app.delete(
    route + "/:commentId",
    authenticate,
    requireCommenter,
    load,
    (req, res) => {
      const { id, commentId } = req.params;
      const user = res.locals.profile.id;
      const section = db.transaction(() => {
        const post = parent(id);
        const result = db
          .prepare(
            "DELETE FROM article_comments WHERE article_id=? AND id=? AND (profile_id=? OR ?=?)",
          )
          .run(id, commentId, user, post.profile_id, user);
        if (!result.changes) throw new HttpError(404, "评论不存在或无权删除。");
        return post.section;
      })();
      if (section === "news") notify(section);
      res.json({ ok: true });
    },
  );
}
