import type { Express, Request, RequestHandler, Response } from "express";
import type { ArticleSection } from "@aidapass/shared/types";
import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import type { ArticleRole, ConfirmArticleActor } from "../auth/articleRoles";
import { articleDetail, listArticles, moderate } from "./moderation";
import { changeRole, listUsers } from "./roles";
import { listEvents } from "./events";
import { changeSampleVisibility, sampleVisibility } from "./sampleVisibility";
import { registerAgentClients } from "../agents/clients";
import { registerAI } from "../ai/routes";
import type { Model } from "../ai/model";

export type AdminWrite = <T>(
  req: Request,
  res: Response,
  apply: (actorId: string) => T,
) => T;

const requireOperator: RequestHandler = (_req, res, next) => {
  const role = res.locals.articleRole;
  if (role !== "admin" && role !== "reviewer")
    throw new HttpError(403, "该账号没有运营后台权限。");
  next();
};
const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.articleRole !== "admin")
    throw new HttpError(403, "仅管理员可执行此操作。");
  next();
};

export function registerOperations(
  app: Express,
  db: DB,
  authenticate: RequestHandler,
  load: RequestHandler,
  configured: ReadonlyMap<string, ArticleRole>,
  notify: (section: ArticleSection) => void,
  agentApi: boolean,
  confirmActor: ConfirmArticleActor,
  uploadDir: string,
  model?: Model,
  modelFetch?: typeof fetch,
) {
  const operator = [authenticate, requireOperator, load];
  const admin = [authenticate, requireAdmin, load];
  // A logout or demotion can commit while this request waits for SQLite.
  // Authorize and change state under the same lock. Notify only after commit.
  const write: AdminWrite = (req, res, apply) =>
    db
      .transaction(() => {
        const actor = confirmActor(req, res);
        if (actor.role !== "admin")
          throw new HttpError(403, "仅管理员可执行此操作。");
        return apply(actor.id);
      })
      .immediate();
  registerAgentClients(app, db, admin, agentApi, write);
  registerAI(app, db, admin, write, uploadDir, configured, model, modelFetch);

  app.get("/api/operations/session", ...operator, (_req, res) => {
    const { id, nickname } = res.locals.profile;
    res.json({
      profileId: id,
      nickname,
      role: res.locals.articleRole,
      ...(res.locals.siteOwner ? { owner: true } : {}),
    });
  });
  app.get("/api/operations/sample-visibility", ...admin, (_req, res) => {
    res.json(sampleVisibility(db));
  });
  app.patch("/api/operations/sample-visibility", ...admin, (req, res) => {
    const setting = write(req, res, (actor) =>
      changeSampleVisibility(db, actor, req.body),
    );
    if (setting.version !== req.body.version) {
      notify("news");
      notify("literacy");
    }
    res.json(setting);
  });
  app.get("/api/operations/articles", ...operator, (req, res) => {
    res.json(listArticles(db, res.locals.articleRole === "admin", req.query));
  });
  app.get("/api/operations/articles/:id", ...operator, (req, res) => {
    res.json(
      db.transaction(() =>
        articleDetail(db, res.locals.articleRole === "admin", req.params.id),
      )(),
    );
  });
  app.post("/api/operations/articles/:id", ...admin, (req, res) => {
    const article = write(req, res, (actor) =>
      moderate(db, actor, req.params.id, req.body),
    );
    notify(article.section);
    res.json(article);
  });
  app.get("/api/operations/users", ...admin, (req, res) => {
    res.json(listUsers(db, configured, res.locals.profile.id, req.query));
  });
  app.patch("/api/operations/users/:id", ...admin, (req, res) => {
    res.json(
      write(req, res, (actor) =>
        changeRole(db, configured, actor, req.params.id, req.body),
      ),
    );
  });
  app.get("/api/operations/events", ...operator, (req, res) => {
    res.json(listEvents(db, res.locals.articleRole === "admin", req.query));
  });
}
