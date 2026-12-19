import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { hash, plainObject } from "../../input";
import { articleInput, managedArticle } from "./articleManagement";
import { syncAttachments } from "./attachments";
import {
  publicationState,
  type ConfirmArticleActor,
} from "../auth/articleRoles";
import { logArticle, submitRevision } from "./reviewStore";
import { publishedArticles } from "./feed";

function articleDetail(db: DB, id: string) {
  const [article] = publishedArticles(db, "WHERE id=?", [id], true);
  if (!article) throw new HttpError(404, "文章不存在或尚未公开。");
  return article;
}

export function registerArticleReads(app: Express, db: DB) {
  app.get("/api/articles", (req, res) => {
    const section = req.query.section;
    assert(
      section === undefined || section === "news" || section === "literacy",
      "栏目无效。",
    );
    res.json(
      publishedArticles(
        db,
        (section ? "WHERE section=? " : "") +
          "ORDER BY createdAt DESC,id DESC LIMIT 100",
        section ? [section] : [],
      ),
    );
  });
  app.get("/api/articles/:id", (req, res) => {
    res.json(articleDetail(db, req.params.id));
  });
}

export function registerPublishing(
  app: Express,
  db: DB,
  writer: RequestHandler[],
  notifyPublished: (section: "news" | "literacy") => void,
  confirmActor: ConfirmArticleActor,
) {
  app.post("/api/articles", ...writer, (req, res) => {
    const input = req.body;
    assert(plainObject(input), "提交格式无效。");
    assert(
      typeof input.idempotencyKey === "string" &&
        /^[a-f0-9-]{36}$/.test(input.idempotencyKey),
      "提交标识无效。",
    );
    const {
      section,
      title,
      body,
      tag,
      cover,
      summary,
      visibility,
      commentsEnabled,
    } = articleInput(input);
    const profileId: string = res.locals.profile.id;
    const author: string = res.locals.profile.nickname;

    const payloadHash = hash(
      // A rename between retries doesn't turn the same submission into another article.
      JSON.stringify({
        section,
        title,
        body,
        tag,
        cover,
        author: profileId,
        summary,
        ...(visibility === "private" && { visibility }),
        ...(!commentsEnabled && { commentsEnabled }),
      }),
    );
    const result = db
      .transaction(() => {
        const actor = confirmActor(req, res);
        const state = publicationState(actor.role, section, visibility);
        const previous = db
          .prepare(
            "SELECT * FROM articles WHERE (visitor_id=? OR profile_id=?) AND idempotency_key=?",
          )
          .get(res.locals.visitorId, profileId, input.idempotencyKey) as any;
        if (previous) {
          if (
            previous.profile_id !== profileId ||
            previous.payload_hash !== payloadHash ||
            previous.version !== 1 ||
            (previous.status !== "published" &&
              previous.hidden_state !== "private" &&
              !(
                previous.hidden_state === "draft" &&
                db
                  .prepare(
                    "SELECT 1 FROM article_reviews WHERE article_id=? AND state='pending'",
                  )
                  .get(previous.id)
              ))
          )
            throw new HttpError(409, "该提交标识已用于其他文章，请重新发布。");
          return { row: previous, created: false };
        }
        if (
          db
            .prepare(
              `
        SELECT 1 FROM deleted_publications
        WHERE (visitor_id=? OR profile_id=?) AND idempotency_key=?
      `,
            )
            .get(res.locals.visitorId, profileId, input.idempotencyKey)
        )
          throw new HttpError(409, "这篇内容已彻底删除，不能重复提交。");
        const recent = db
          .prepare(
            `
        SELECT (SELECT count(*) FROM articles WHERE visitor_id=@visitor AND created_at>@since)
             + (SELECT count(*) FROM deleted_publications WHERE visitor_id=@visitor AND created_at>@since) AS n
      `,
          )
          .get({
            visitor: res.locals.visitorId,
            since: new Date(Date.now() - 3600000).toISOString(),
          }) as { n: number };
        if (recent.n >= 5)
          throw new HttpError(429, "每小时最多发布 5 篇文章，请稍后再试。");
        const row = {
          id: randomUUID(),
          visitor_id: res.locals.visitorId,
          idempotency_key: input.idempotencyKey,
          payload_hash: payloadHash,
          section,
          title,
          summary,
          body,
          tag,
          cover,
          profile_id: profileId,
          author,
          status: state === "published" ? "published" : "hidden",
          hidden_state:
            state === "published"
              ? null
              : state === "pending"
                ? "draft"
                : "private",
          visibility,
          comments_enabled: Number(commentsEnabled),
          created_at: new Date().toISOString(),
        };
        db.prepare(
          `INSERT INTO articles (id,visitor_id,idempotency_key,payload_hash,section,title,summary,body,tag,cover,
          profile_id,author,status,hidden_state,visibility,comments_enabled,created_at)
         VALUES (@id,@visitor_id,@idempotency_key,@payload_hash,@section,@title,@summary,@body,@tag,@cover,
          @profile_id,@author,@status,@hidden_state,@visibility,@comments_enabled,@created_at)`,
        ).run(row);
        if (state === "pending") {
          submitRevision(
            db,
            { ...row, profileId, commentsEnabled },
            row.visitor_id,
            row.created_at,
          );
        } else {
          syncAttachments(db, row, row.visitor_id, profileId);
        }
        logArticle(
          db,
          actor,
          managedArticle(db, profileId, row.id),
          state === "pending"
            ? "submit"
            : state === "private"
              ? "private"
              : "publish",
        );
        return { row, created: true };
      })
      .immediate();
    if (result.created && result.row.status === "published")
      notifyPublished(section);
    res
      .status(result.created ? 201 : 200)
      .json(managedArticle(db, profileId, result.row.id));
  });
}
