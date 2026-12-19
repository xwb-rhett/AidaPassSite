import type { Express, RequestHandler } from "express";
import type { ArticleSection } from "@aidapass/shared/types";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import {
  requireReviewer,
  type ConfirmArticleActor,
} from "../auth/articleRoles";
import { checkDecision, reviewInfo } from "../agents/review";
import {
  managedArticle,
  publishedSection,
  reviewQueue,
  writeArticle,
} from "./articleManagement";
import { logArticle, type Actor } from "./reviewStore";

function pending(db: DB, id: string, reviewer: string, version?: number) {
  const row = db
    .prepare(
      `
    SELECT a.profile_id AS owner,a.version,r.state
    FROM articles a LEFT JOIN article_reviews r ON r.article_id=a.id
    WHERE a.id=? AND a.profile_id IS NOT NULL
      AND (a.status='published' OR a.hidden_state='draft')
  `,
    )
    .get(id) as
    { owner: string; version: number; state: string | null } | undefined;
  if (row?.owner === reviewer) throw new HttpError(403, "不能审核自己的稿件。");
  if (
    version !== undefined &&
    row &&
    (row.version !== version || row.state !== "pending")
  )
    throw new HttpError(409, "该版本已变更或已处理，请重新查看待审稿。");
  if (!row || row.state !== "pending")
    throw new HttpError(404, "未找到待审稿。");
  return managedArticle(db, row.owner, id);
}

// The caller holds the write transaction, and only notifies readers after commit.
function decideReview(
  db: DB,
  actor: Actor,
  id: string,
  input: Record<string, unknown>,
  uploadDir: string,
) {
  const { version, decision, note } = input;
  assert(
    typeof version === "number" && Number.isSafeInteger(version) && version > 0,
    "请提供待审版本。",
  );
  assert(decision === "approve" || decision === "reject", "请选择通过或退回。");
  assert(
    note === undefined ||
      (typeof note === "string" && note.trim().length <= 500),
    "审核意见最多 500 字。",
  );
  const reason: string | null = note?.trim() || null;
  assert(decision !== "reject" || reason, "退回时请填写原因。");
  const proposal = pending(db, id, actor.id, version);
  checkDecision(db, id, version, decision, actor.id, uploadDir);
  const oldSection = publishedSection(db, proposal.id);
  if (decision === "approve") {
    // Only the author's already attached files can be promoted.
    writeArticle(db, { ...proposal, state: "published" }, "", true);
  } else {
    db.prepare(
      "UPDATE articles SET version=version+1 WHERE id=? AND version=?",
    ).run(proposal.id, version);
    db.prepare(
      "UPDATE article_reviews SET state='rejected',note=?,updated_at=? WHERE article_id=?",
    ).run(reason, new Date().toISOString(), proposal.id);
  }
  const article = managedArticle(db, proposal.profileId, proposal.id);
  logArticle(db, actor, article, decision, reason);
  return { article, oldSection };
}

export function registerReviews(
  app: Express,
  db: DB,
  authenticate: RequestHandler,
  load: RequestHandler,
  notify: (section: ArticleSection) => void,
  uploadDir: string,
  confirmActor: ConfirmArticleActor,
) {
  const guard = [authenticate, requireReviewer, load];
  const path = "/api/reviews/:id";
  app.get("/api/reviews", ...guard, (_req, res) => {
    res.json({ items: reviewQueue(db, res.locals.profile.id) });
  });
  app.get(path, ...guard, (req, res) => {
    res.json(
      db.transaction(() => {
        const article = pending(db, req.params.id, res.locals.profile.id);
        return { ...article, ...reviewInfo(db, article.id, article.version) };
      })(),
    );
  });
  app.post(path, ...guard, (req, res) => {
    const { article, oldSection } = db
      .transaction(() => {
        const actor = confirmActor(req, res);
        return decideReview(
          db,
          actor,
          req.params.id,
          req.body ?? {},
          uploadDir,
        );
      })
      .immediate();
    const decision = req.body.decision;
    if (decision === "approve") {
      if (oldSection && oldSection !== article.section) notify(oldSection);
      notify(article.section);
    }
    res.json(article);
  });
}
