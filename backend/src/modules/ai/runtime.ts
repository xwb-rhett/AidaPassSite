import type { DB } from "../../database";
import { hash } from "../../input";
import { HttpError } from "../../middleware/http";
import { permitted, runWriterTool } from "../agents/execution";
import type { Model } from "./model";
import { cutoff, readRuns, reserveModel, usage, writer } from "./store";
import { loadSkills } from "./skills";
import {
  draftBody,
  modelInput,
  parseTask,
  writerArticle,
  type Task,
} from "./editorial";

type Authorize = <T>(apply: (actorId: string) => T) => T;

function begin(db: DB, actorId: string, task: Task, model?: Model) {
  const { id, action, articleId, version } = task;
  const client = writer(db);
  if (action !== "ask") permitted(client, action);
  const fingerprint = hash(JSON.stringify([actorId, client.id, task]));
  const existing = db
    .prepare("SELECT fingerprint FROM ai_runs WHERE id=?")
    .pluck()
    .get(id);
  if (existing) {
    if (existing !== fingerprint)
      throw new HttpError(409, "任务编号已用于其他请求。");
    return { replay: readRuns(db, id)[0] };
  }

  const skills = loadSkills(db, task.skills);
  const versions = skills.map(({ name, version }) => ({ name, version }));
  let inference;
  if (action !== "submit") {
    if (!model) throw new HttpError(503, "未配置服务端模型。");
    if (usage(db) >= model.dailyLimit)
      throw new HttpError(429, "今日模型调用已达上限。");
    inference = {
      model,
      ...modelInput(
        db,
        client,
        task,
        skills.map((s) => s.markdown),
        model,
      ),
    };
  }
  reserveModel(db);
  db.prepare(
    `INSERT INTO ai_runs(id,actor_id,client_id,fingerprint,action,model,skills,created_at,status,article_id,version)
    VALUES(?,?,?,?,?,?,?,?,'running',?,?)`,
  ).run(
    id,
    actorId,
    client.id,
    fingerprint,
    action,
    inference?.model.name ?? null,
    JSON.stringify(versions),
    new Date().toISOString(),
    articleId ?? null,
    version ?? null,
  );
  return { client, inference };
}

// Reserve before fetching. No SQLite write lock is held during model I/O.
// Recheck the initiating session and original grant before committing any result.
export async function run(
  db: DB,
  authorize: Authorize,
  request: unknown,
  uploadDir: string,
  currentModel: () => Model | undefined,
) {
  const task = parseTask(request);
  const { id, action, articleId, version } = task;
  const started = authorize((actor) =>
    begin(db, actor, task, action === "submit" ? undefined : currentModel()),
  );
  if (started.replay) return started.replay;
  const { client, inference } = started;
  try {
    const text = inference
      ? await inference.model.generate(inference.system, inference.input, id)
      : "";
    const body =
      inference && action !== "ask"
        ? draftBody(task, text, inference.model)
        : { version };
    const result = authorize(() => {
      writer(db, client.id);
      inference?.model.checkCurrent?.();
      const active = db
        .prepare(
          "SELECT 1 FROM ai_runs WHERE id=? AND status='running' AND created_at>=?",
        )
        .get(id, cutoff());
      if (!active) throw new HttpError(409, "任务已失效。");
      let article;
      if (action !== "ask") {
        try {
          article = runWriterTool(
            db,
            client.id,
            uploadDir,
            action,
            action === "revise" && articleId
              ? { ...body, cover: writerArticle(db, client, articleId).cover }
              : body,
            id,
            articleId,
          );
        } catch (error) {
          // The tool rolled its own changes back. Commit its denial audit.
          return { error };
        }
      }
      const output =
        action === "ask"
          ? text
          : action === "submit"
            ? "已提交人工审核。"
            : "已保存草稿。";
      db.prepare(
        "UPDATE ai_runs SET status='done',output=?,article_id=?,version=? WHERE id=?",
      ).run(output, article?.id ?? null, article?.version ?? null, id);
      return { run: readRuns(db, id)[0] };
    });
    if ("error" in result) throw result.error;
    return result.run;
  } catch (error) {
    const message =
      error instanceof HttpError ? error.message : "任务执行失败。";
    db.prepare(
      "UPDATE ai_runs SET status='failed',output=? WHERE id=? AND status='running'",
    ).run(message, id);
    throw error;
  }
}
