import express from "express";
import { resolve } from "node:path";
import type { DB } from "./database";
import { installApiMiddleware, installErrorHandlers } from "./middleware/api";
import { abilityRouter } from "./modules/assessment/ability";
import { registerVisitor } from "./modules/auth/visitor";
import { fixtureAuth } from "./modules/auth/fixtureAuth";
import { memberAuth, registerAccounts } from "./modules/auth/accounts";
import type { MailOptions } from "./modules/auth/accountMail";
export { verifyEmail } from "./modules/auth/accountMail";
export { bootstrapOwner } from "./modules/auth/accountStore";
import {
  articleActorGuard,
  articleRoleMap,
  requireWriter,
  type ArticleRole,
} from "./modules/auth/articleRoles";
import { registerOperations } from "./modules/operations/routes";
import type { Model } from "./modules/ai/model";
export { configuredModel } from "./modules/ai/model";
export { requestedCount } from "./modules/ai/topicFormat";
import { registerAgentApi } from "./modules/agents/routes";
import { startAlerts, type AlertSender } from "./modules/agents/alerts";
export { configuredAlertSender } from "./modules/agents/alerts";
import { resolveRole } from "./modules/operations/roles";
import { registerComments } from "./modules/community/comments";
import { registerArticleManagement } from "./modules/content/articleManagement";
import { registerReviews } from "./modules/content/reviews";
import {
  registerArticleReads,
  registerPublishing,
} from "./modules/content/articles";
import { registerCatalog } from "./modules/content/catalog";
import { registerFeed } from "./modules/content/feed";
import {
  registerImageReads,
  registerImageUploads,
} from "./modules/content/uploads";
import { registerProfiles } from "./modules/user/profiles";
import { registerRequests } from "./modules/user/requests";
import { registerVisitorState } from "./modules/user/state";

export function createApp(
  db: DB,
  options: {
    origin: string;
    production?: boolean;
    rateLimit?: number;
    sendMail?: MailOptions["sendMail"];
    sendRegistrationMail?: MailOptions["sendMail"];
    uploadDir?: string;
    profileFetch?: typeof fetch;
    articleRoles?: Record<string, ArticleRole>;
    agentApi?: boolean;
    aiModel?: Model;
    modelFetch?: typeof fetch;
    sendAgentAlert?: AlertSender;
  },
) {
  const origin = new URL(options.origin).origin;
  const uploadDir = options.uploadDir || resolve(process.cwd(), "data/uploads");
  const app = express();
  installApiMiddleware(app, origin, options);
  app.get("/api/health", (_req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok" });
  });
  registerCatalog(app, db);
  const notifyPublished = registerFeed(app, db);
  registerArticleReads(app, db);
  const configured = articleRoleMap(options.articleRoles);
  const roleFor = resolveRole(db, configured);
  const member = memberAuth(db, roleFor);
  const fixture =
    !options.production &&
    options.profileFetch &&
    fixtureAuth(origin, options.profileFetch, roleFor);
  const authenticate: express.RequestHandler = (req, res, next) => {
    if (req.get("Authorization") !== undefined) {
      if (!fixture)
        return res.status(401).json({ error: "请使用本站登录会话。" });
      return fixture(req, res, next);
    }
    return member(req, res, next);
  };
  registerAccounts(app, db, { ...options, origin }, roleFor);
  registerImageReads(app, db, uploadDir, authenticate);

  registerVisitor(app, db, options.production);
  const load = registerProfiles(app, db, notifyPublished, authenticate);
  const confirmActor = articleActorGuard(db, roleFor);
  registerArticleManagement(
    app,
    db,
    authenticate,
    load,
    notifyPublished,
    confirmActor,
  );
  registerReviews(
    app,
    db,
    authenticate,
    load,
    notifyPublished,
    uploadDir,
    confirmActor,
  );
  registerOperations(
    app,
    db,
    authenticate,
    load,
    configured,
    notifyPublished,
    options.agentApi === true,
    confirmActor,
    uploadDir,
    options.aiModel,
    options.modelFetch,
  );
  if (options.agentApi === true) registerAgentApi(app, db, uploadDir);
  registerComments(app, db, authenticate, load, notifyPublished);
  app.use("/api/ability", abilityRouter(db, options));
  registerVisitorState(app, db);
  registerRequests(app, db);
  const writer = [authenticate, requireWriter, load];
  registerPublishing(app, db, writer, notifyPublished, confirmActor);
  registerImageUploads(app, db, uploadDir, writer);
  installErrorHandlers(app);
  if (options.sendAgentAlert) startAlerts(app, db, options.sendAgentAlert);
  return app;
}
