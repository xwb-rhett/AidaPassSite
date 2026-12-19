import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import { runWriterTool } from "../agents/execution";
import { record } from "../agents/security";
import { writerSummaries } from "../agents/submissions";
import type { Model } from "./model";
import type { Area } from "./jobSources";
import { availableWriter, savePrivateDrafts, writer } from "./store";
import { newsResult, type Topic } from "./topicFormat";

type Link = {
  runId: string;
  articleId: string | null;
  issue: string | null;
  privateCopy: number;
  trashedAt: string | null;
};
type Links = {
  drafts?: ReturnType<typeof writerSummaries>;
  draftMessage?: string;
};

export function draftLinks(db: DB, runIds: string[]) {
  const byRun = new Map<string, Links>();
  if (!runIds.length) return byRun;
  const links = db
    .prepare<[string], Link>(
      `SELECT run_id AS runId,article_id AS articleId,issue,proposal IS NOT NULL AS privateCopy,
       trashed_at AS trashedAt FROM ai_job_drafts
     WHERE run_id IN (SELECT value FROM json_each(?)) ORDER BY run_id,position`,
    )
    .all(JSON.stringify(runIds));
  if (!links.length) return byRun;
  const client = availableWriter(db);
  const ids = links.flatMap((row) => (row.articleId ? [row.articleId] : []));
  const summaries =
    client && ids.length ? writerSummaries(db, client.profileId, ids) : [];
  const available = new Map(summaries.map((row) => [row.id, row]));
  for (const link of links) {
    if (link.trashedAt) continue;
    const state = byRun.get(link.runId) ?? {};
    const draft = link.articleId && available.get(link.articleId);
    if (link.privateCopy) {
      if (link.issue) state.draftMessage = link.issue;
    } else if (draft) (state.drafts ??= []).push(draft);
    else {
      state.drafts ??= [];
      state.draftMessage = client ? "原稿件已不可访问。" : "请先恢复采编授权。";
    }
    byRun.set(link.runId, state);
  }
  // A fully removed batch still has a report, but no conversion action.
  for (const { runId } of links)
    if (!byRun.has(runId)) byRun.set(runId, { drafts: [] });
  return byRun;
}

// Both automatic creation and explicit import use the writer's normal
// receipts and quotas. Save the whole batch or none of it.
export function materialize(
  db: DB,
  actorId: string,
  runId: string,
  topics: {
    draft: Topic & { cover?: string | null; sources?: string[] };
    position: number;
    report?: object;
  }[],
  expectedClient?: string,
) {
  const client = writer(db);
  if (expectedClient && client.id !== expectedClient)
    throw new HttpError(409, "采编授权已变化，请核对后手动存稿。");
  const link = db.prepare(`INSERT INTO ai_job_drafts(run_id,position,article_id)
    VALUES(?,?,?) ON CONFLICT(run_id,position) DO UPDATE SET
    article_id=excluded.article_id,proposal=NULL,issue=NULL
    WHERE trashed_at IS NULL AND proposal IS NOT NULL`);
  for (const { draft, position, report } of topics) {
    const result = runWriterTool(
      db,
      client.id,
      "",
      "create",
      { ...draft, sources: report ? draft.sources : [] },
      "topic:" + runId + ":" + position,
    );
    if (!link.run(runId, position, result.id).changes)
      throw new HttpError(409, "该批稿件已变化，请刷新后核对。");
    if (report)
      db.prepare(
        "INSERT INTO ai_press_reports(article_id,report) VALUES(?,?)",
      ).run(result.id, JSON.stringify(report));
    record(db, {
      actorId,
      action: "ai:topic-draft",
      articleId: result.id,
      version: result.version,
      reason: runId,
    });
  }
}

function numbered(topics: Topic[]) {
  return topics.map((draft, position) => ({ draft, position }));
}

export function saveJobResult(
  db: DB,
  actorId: string,
  runId: string,
  text: string,
  {
    model,
    area,
    count,
    clientId,
  }: { model: Model; area: Area; count?: number; clientId?: string },
) {
  const { output, topics } = newsResult(text, model, count);
  if (area !== "news" || !clientId) {
    savePrivateDrafts(
      db,
      runId,
      topics,
      area === "news" ? "选题已保留为岗位文字稿，可在采编授权后转存。" : null,
    );
    return output;
  }
  try {
    db.transaction(() =>
      materialize(db, actorId, runId, numbered(topics), clientId),
    )();
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    savePrivateDrafts(db, runId, topics, error.message);
  }
  return output;
}

export function importTopics(
  db: DB,
  actorId: string,
  jobId: string,
  runId: string,
  model?: Model,
) {
  const run = db
    .prepare<[string, string], { area: Area; status: string; output: string }>(
      "SELECT area,status,output FROM ai_job_runs WHERE job_id=? AND id=?",
    )
    .get(jobId, runId);
  if (!run) throw new HttpError(404, "未找到该岗位的运行记录。");
  if (run.area !== "news")
    throw new HttpError(409, "只能转存前线栏目生成的选题。");
  if (run.status !== "done") throw new HttpError(409, "只能转存已完成的选题。");
  writer(db);
  const rows = db
    .prepare<[string], { position: number; proposal: string | null }>(
      `SELECT position,CASE WHEN trashed_at IS NULL THEN proposal END AS proposal
       FROM ai_job_drafts WHERE run_id=? ORDER BY position`,
    )
    .all(runId);
  const topics = rows.length
    ? rows.flatMap(({ proposal, position }) =>
        proposal ? [{ draft: JSON.parse(proposal) as Topic, position }] : [],
      )
    : numbered(newsResult(run.output, model).topics);
  if (topics.length) materialize(db, actorId, runId, topics);
}
