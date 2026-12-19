import type { Express, Response } from "express";
import type { DB } from "../../database";
import { visibleArticle } from "../operations/sampleVisibility";

// Keep author metadata identical in the feed, article and owner views.
export const articleFields = `
  a.id, a.section, a.title, a.summary, a.tag, a.cover, a.created_at AS createdAt,
  coalesce(a.updated_at, a.created_at) AS updatedAt,
  a.profile_id IS NOT NULL AND a.comments_enabled AS commentsEnabled,
  coalesce(p.nickname, a.author) AS author, a.profile_id AS profileId,
  CASE WHEN p.plate_visible THEN p.plate END AS authorPlate,
  p.avatar_color AS authorColor, p.avatar_version AS authorAvatarVersion,
  p.avatar_version IS NOT NULL AS authorAvatar`;

// Public articles and exports share the publication gate.
export function publishedArticles(
  db: DB,
  clause: string,
  values: (string | number)[] = [],
  includeBody = false,
) {
  const rows = db
    .prepare(
      `
    SELECT * FROM (
      SELECT ${articleFields} ${includeBody ? ", a.body" : ""}
      FROM articles a LEFT JOIN profiles p ON p.id=a.profile_id
      WHERE ${visibleArticle}
    ) ${clause}
  `,
    )
    .all(...values) as {
    id: string;
    authorAvatar: number;
    commentsEnabled: number;
  }[];
  return rows.map((row) => ({
    ...row,
    authorAvatar: Boolean(row.authorAvatar),
    commentsEnabled: Boolean(row.commentsEnabled),
  }));
}

// Aggregate the recent comment window before looking up article details. A
// story can be active this week even when it is not on the newest feed page.
function hotNews(db: DB) {
  const now = Date.now();
  return db
    .prepare(
      `
      WITH recent AS (
        SELECT article_id, count(*) AS comments, max(created_at) AS latest
        FROM article_comments WHERE created_at BETWEEN ? AND ?
        GROUP BY article_id
      )
      SELECT a.id, a.title, r.comments
      FROM recent r JOIN articles a ON a.id=r.article_id
      WHERE a.section='news' AND ${visibleArticle}
        AND a.profile_id IS NOT NULL AND a.id NOT LIKE 'sample-%'
      ORDER BY r.comments DESC, r.latest DESC, a.id DESC LIMIT 6
    `,
    )
    .all(
      new Date(now - 7 * 86_400_000).toISOString(),
      new Date(now).toISOString(),
    );
}

// One stream per open section. Only invalidations cross the stream. The feed
// remains the single source of truth for visibility, filters and sort order.
export function registerFeed(app: Express, db: DB) {
  const listeners = {
    news: new Set<Response>(),
    literacy: new Set<Response>(),
  };
  app.get("/api/feed/events", (req, res) => {
    const section = req.query.section;
    if (section !== "news" && section !== "literacy")
      return res.status(400).json({ error: "栏目无效。" });
    const clients = listeners[section];
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.write("retry: 4000\n: connected\n\n");
    clients.add(res);
    const heartbeat = setInterval(() => {
      if (!res.write(": heartbeat\n\n")) res.end();
    }, 20000);
    heartbeat.unref();
    res.once("close", () => {
      clearInterval(heartbeat);
      clients.delete(res);
    });
  });
  app.addListener("shutdown", () => {
    for (const clients of Object.values(listeners))
      for (const stream of clients) stream.end();
  });

  app.get("/api/feed", (req, res) => {
    const { section, q = "", tag = "", before = "", samples = "0" } = req.query;
    const limit = Number(req.query.limit ?? 12);
    if (
      (section !== "news" && section !== "literacy") ||
      typeof q !== "string" ||
      q.length > 100 ||
      typeof tag !== "string" ||
      tag.length > 32 ||
      typeof before !== "string" ||
      before.length > 80 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 60
    )
      return res.status(400).json({ error: "请检查栏目和筛选条件。" });

    const includeSamples = samples === "1";
    const scope =
      "section=?" + (includeSamples ? "" : " AND id NOT LIKE 'sample-%'");
    const conditions = [scope];
    const params: string[] = [section];
    if (tag) {
      conditions.push("tag=?");
      params.push(tag);
    }
    if (q.trim()) {
      conditions.push(
        "instr(lower(title||' '||summary||' '||author||' '||tag),lower(?))>0",
      );
      params.push(q.trim());
    }
    // A cursor stays valid when new rows arrive while reading older pages.
    if (before) {
      conditions.push(
        `(createdAt, id) < (SELECT created_at, id FROM articles a WHERE id=? AND section=? AND ${visibleArticle})`,
      );
      params.push(before, section);
    }
    const items = publishedArticles(
      db,
      "WHERE " +
        conditions.join(" AND ") +
        " ORDER BY createdAt DESC,id DESC LIMIT ?",
      [...params, limit + 1],
    );
    const tags = before
      ? undefined
      : db
          .prepare(
            `SELECT tag FROM articles a WHERE ${visibleArticle} AND ` +
              scope +
              " GROUP BY tag ORDER BY max(created_at) DESC,tag",
          )
          .pluck()
          .all(section);
    const more = items.length > limit;
    if (more) items.pop();
    const hasSamples =
      !before &&
      !!db
        .prepare(
          `SELECT 1 FROM articles a WHERE a.section=? AND a.id LIKE 'sample-%' AND ${visibleArticle} LIMIT 1`,
        )
        .get(section);
    const hot =
      section === "news" &&
      req.query.hot === "1" &&
      !before &&
      !tag &&
      !q.trim()
        ? hotNews(db)
        : undefined;
    res.json({
      items,
      tags,
      hasSamples,
      hot,
      next: more ? items.at(-1)!.id : null,
    });
  });
  return (section: keyof typeof listeners) => {
    for (const client of listeners[section]) {
      if (!client.write("data: changed\n\n")) client.end();
    }
  };
}
