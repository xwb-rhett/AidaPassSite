import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { confirmed } from "../agents/clients";
import { fields } from "../agents/store";
import { HttpError } from "../../middleware/http";
import { importTopics } from "./topics";
import { changeJobDraft, editJobDraft, jobDrafts } from "./jobDrafts";
import type { ArticleRole } from "../auth/articleRoles";
import { resolveRole } from "../operations/roles";
import type { AdminWrite } from "../operations/routes";
import type { Model } from "./model";
import { job, jobs, pauseJob, saveJob } from "./jobStore";
import { jobRuns, jobRuntime, manualRequest, scheduleJobs } from "./jobRuntime";

export function registerJobs(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
  configured: ReadonlyMap<string, ArticleRole>,
  current: (demo: boolean) => Model | undefined,
  tools: { uploadDir: string; send: typeof fetch },
) {
  const path = "/api/operations/ai/jobs";
  const { run, tick } = jobRuntime(
    db,
    current,
    resolveRole(db, configured),
    tools,
  );
  scheduleJobs(app, db, tick);
  app.get(path, ...guard, (_req, res) => {
    res.json({ items: jobs(db, !!res.locals.fixtureIdentity) });
  });
  const save: RequestHandler = (req, res) => {
    const demo = !!res.locals.fixtureIdentity;
    const id = req.params.id;
    const apply = (actor: string, body: unknown) =>
      saveJob(db, actor, demo, body, current(demo), id);
    const result =
      req.body?.enabled === true
        ? confirmed(
            db,
            write,
            req,
            res,
            id ? "ai:job-edit" : "ai:job-create",
            apply,
          )
        : write(req, res, (actor) => apply(actor, req.body));
    res.status(id ? 200 : 201).json(result);
  };
  app.post(path, ...guard, save);
  app.put(path + "/:id", ...guard, save);
  app.patch(path + "/:id", ...guard, (req, res) => {
    res.json(
      write(req, res, (actor) =>
        pauseJob(
          db,
          actor,
          !!res.locals.fixtureIdentity,
          req.params.id,
          req.body,
        ),
      ),
    );
  });
  app.get(path + "/:id/runs", ...guard, (req, res) => {
    const item = job(db, !!res.locals.fixtureIdentity, req.params.id);
    res.json({ items: jobRuns(db, item.id) });
  });
  app.get(path + "/:id/drafts", ...guard, (req, res) => {
    res.json(
      db.transaction(() => {
        const item = job(db, !!res.locals.fixtureIdentity, req.params.id);
        return jobDrafts(db, item.id, req.query);
      })(),
    );
  });
  const draftPath = path + "/:id/runs/:runId/drafts/:position";
  app.patch(draftPath, ...guard, (req, res) => {
    const { id, runId, position } = req.params;
    res.json(
      write(req, res, (actor) => {
        const item = job(db, !!res.locals.fixtureIdentity, id);
        return changeJobDraft(db, actor, item.id, runId, position, req.body);
      }),
    );
  });
  app.put(draftPath, ...guard, (req, res) => {
    const demo = !!res.locals.fixtureIdentity;
    const { id, runId, position } = req.params;
    res.json(
      write(req, res, (actor) => {
        const item = job(db, demo, id);
        return editJobDraft(
          db,
          actor,
          item.id,
          runId,
          position,
          req.body,
          current(demo),
        );
      }),
    );
  });
  app.post(path + "/:id/runs/:runId/drafts", ...guard, (req, res) => {
    const demo = !!res.locals.fixtureIdentity;
    const { id, runId } = req.params;
    res.json(
      write(req, res, (actor) => {
        fields(req.body, []);
        if (job(db, demo, id).area !== "news")
          throw new HttpError(409, "仅前线岗位可以转存选题。");
        importTopics(db, actor, id, runId, current(demo));
        return jobRuns(db, id, runId)[0];
      }),
    );
  });
  app.post(path + "/:id/runs", ...guard, (req, res, next) => {
    run(
      (apply) => write(req, res, apply),
      !!res.locals.fixtureIdentity,
      req.params.id,
      manualRequest(req.body),
    )
      .then((result) => res.json(result))
      .catch(next);
  });
}
