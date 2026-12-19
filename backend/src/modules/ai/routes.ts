import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { confirmed, createClient } from "../agents/clients";
import { fields } from "../agents/store";
import type { AdminWrite } from "../operations/routes";
import type { Model } from "./model";
import { registerModelSettings } from "./settings";
import { run } from "./runtime";
import { readArticles } from "./editorial";
import { HttpError } from "../../middleware/http";
import { registerSkills } from "./skills";
import type { ArticleRole } from "../auth/articleRoles";
import { registerJobs } from "./jobs";
import { registerPressTools } from "./pressTools";
import { registerManuscripts } from "./manuscripts";
import { identity, overview } from "./store";

export function registerAI(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
  uploadDir: string,
  configured: ReadonlyMap<string, ArticleRole>,
  deployment?: Model,
  modelFetch?: typeof fetch,
) {
  const path = "/api/operations/ai";
  const current = registerModelSettings(
    app,
    db,
    guard,
    write,
    deployment,
    modelFetch,
  );
  registerSkills(app, db, guard, write, (text) => current()?.validate?.(text));
  registerPressTools(app, db, guard, write);
  registerJobs(app, db, guard, write, configured, current, {
    uploadDir,
    send: modelFetch ?? fetch,
  });
  registerManuscripts(app, db, guard, write, uploadDir, current);
  app.get(path, ...guard, (_req, res) => {
    res.json(
      db.transaction(() => overview(db, current(res.locals.fixtureIdentity)))(),
    );
  });
  app.post(path + "/grant", ...guard, (req, res) => {
    const result = confirmed(db, write, req, res, "ai:grant", (actor, body) => {
      fields(body, ["reason", "dailyLimit", "days"]);
      createClient(
        db,
        actor,
        {
          days: body.days,
          dailyLimit: body.dailyLimit,
          name: "内置前线采编",
          role: "writer",
          profileId: identity(db)?.profileId,
          actions: ["create", "revise", "submit"],
        },
        true,
      );
      return overview(db, current(res.locals.fixtureIdentity));
    });
    res.json(result);
  });
  for (const suffix of ["/articles", "/articles/:id"]) {
    app.get(path + suffix, ...guard, (req, res) => {
      const client = identity(db);
      if (!client) throw new HttpError(409, "请先授权内置采编。");
      res.json(readArticles(db, client.id, req.params.id));
    });
  }
  app.post(path + "/runs", ...guard, (req, res, next) => {
    run(
      db,
      (apply) => write(req, res, apply),
      req.body,
      uploadDir,
      () => current(res.locals.fixtureIdentity),
    )
      .then((result) => res.json(result))
      .catch(next);
  });
}
