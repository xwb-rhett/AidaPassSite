import { stripImageMarkers } from "@aidapass/shared/articleImages";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { permitted } from "../agents/execution";
import { record } from "../agents/security";
import { fields } from "../agents/store";
import { jobArticleSql } from "../agents/submissions";
import { purgeTrashedArticle } from "../content/articleManagement";
import { changeVersion, page, selectPage } from "../operations/store";
import { cleanText } from "./jobStore";
import type { Area } from "./jobSources";
import type { Model } from "./model";
import { availableWriter, writer } from "./store";
import type { Topic } from "./topicFormat";

const statuses = ["private", "draft", "pending", "rejected", "published"];
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
type Row = {
  runId: string;
  area: Area;
  position: number;
  createdAt: string;
  id: string | null;
  title: string;
  status: string;
  version: number;
  proposal: string | null;
  trashedAt: string | null;
  hasPublishedVersion: number | null;
};

// Only unconverted drafts have a proposal. An inaccessible article must
// disappear from both the page and the total, never fall back to AI output.
const visibleSql = `
  SELECT r.id AS runId,r.area,r.rowid AS seq,r.created_at AS createdAt,d.position,
    a.id,coalesce(a.title,json_extract(d.proposal,'$.title')) AS title,
    coalesce(a.status,'private') AS status,coalesce(a.version,d.version) AS version,d.proposal,
    d.trashed_at AS trashedAt,a.hasPublishedVersion
  FROM ai_job_runs r JOIN ai_job_drafts d ON d.run_id=r.id
  LEFT JOIN (${jobArticleSql}) a ON a.id=d.article_id AND a.inTrash=(d.trashed_at IS NOT NULL)
  WHERE r.job_id=@jobId AND r.status='done' AND (@runId IS NULL OR r.id=@runId)
    AND (a.id IS NOT NULL OR (d.article_id IS NULL AND d.proposal IS NOT NULL))`;
const listSql = `SELECT runId,area,position,createdAt,id,title,status,version,proposal,trashedAt,hasPublishedVersion
  FROM (${visibleSql}) WHERE (trashedAt IS NOT NULL)=@trash
    AND (@status IS NULL OR status=@status) AND instr(lower(title),lower(@q))>0`;

export function jobDrafts(db: DB, jobId: string, query: unknown) {
  fields(query, ["limit", "offset", "status", "runId", "q", "trash"]);
  const { status, runId, trash } = query;
  assert(trash === undefined || trash === "1", "回收站筛选参数无效。");
  assert(
    status === undefined ||
      (typeof status === "string" && statuses.includes(status)),
    "稿件状态无效。",
  );
  assert(
    runId === undefined || (typeof runId === "string" && uuid.test(runId)),
    "运行编号无效。",
  );
  const { items, total } = selectPage<Row>(
    db,
    listSql,
    "trashedAt DESC,createdAt DESC,seq DESC,position",
    {
      ...page({ limit: "20", ...query }),
      jobId,
      writerProfile: availableWriter(db)?.profileId ?? null,
      status: status ?? null,
      runId: runId ?? null,
      trash: Number(trash === "1"),
    },
  );
  return {
    items: items.map(({ proposal, trashedAt, hasPublishedVersion, ...row }) => {
      const item = {
        ...row,
        ...(trashedAt && { trashedAt }),
        ...(hasPublishedVersion && { hasPublishedVersion: true }),
      };
      if (!proposal) return item;
      const { summary, body } = JSON.parse(proposal) as Topic;
      return { ...item, summary, body };
    }),
    total,
  };
}

export function editJobDraft(
  db: DB,
  actorId: string,
  jobId: string,
  runId: string,
  index: string,
  body: unknown,
  model?: Model,
) {
  assert(/^[0-4]$/.test(index), "稿件序号无效。");
  fields(body, ["version", "title", "summary", "body"]);
  const position = Number(index);
  const version = changeVersion(body.version, 1);
  const copy = {
    title: cleanText(body.title, 80),
    summary: cleanText(body.summary, 160, false),
    body: cleanText(body.body, 24000),
  };
  assert(!/[\r\n]/.test(copy.title), "标题不能换行。");
  for (const value of Object.values(copy)) {
    assert(stripImageMarkers(value) === value, "文字稿不支持插入图片。");
    model?.validate?.(value);
  }
  const row = db
    .prepare<
      [string, string, number],
      Pick<Row, "area" | "createdAt" | "proposal" | "version" | "trashedAt">
    >(
      `SELECT r.area,r.created_at AS createdAt,d.proposal,d.version,d.trashed_at AS trashedAt FROM ai_job_runs r
     JOIN ai_job_drafts d ON d.run_id=r.id
     WHERE r.job_id=? AND r.id=? AND r.status='done' AND d.position=?`,
    )
    .get(jobId, runId, position);
  if (!row) throw new HttpError(404, "未找到该岗位的稿件。");
  if (row.trashedAt)
    throw new HttpError(409, "稿件已移入回收站或删除，请刷新后核对。");
  if (!row.proposal || row.version !== version)
    throw new HttpError(409, "稿件已转存或更新，请刷新后再编辑。");
  const proposal = { ...JSON.parse(row.proposal), ...copy };
  db.prepare(
    "UPDATE ai_job_drafts SET proposal=?,version=version+1 WHERE run_id=? AND position=?",
  ).run(JSON.stringify(proposal), runId, position);
  record(db, {
    actorId,
    action: "ai:job-draft-edit",
    reason: runId + "#" + position,
    version: version + 1,
  });
  return {
    runId,
    area: row.area,
    position,
    createdAt: row.createdAt,
    id: null,
    status: "private",
    version: version + 1,
    ...copy,
  };
}

// Invoked under the administrator's immediate write lock. An article can
// start at version 1 just like the text draft it replaced, so check both.
export function changeJobDraft(
  db: DB,
  actorId: string,
  jobId: string,
  runId: string,
  index: string,
  body: unknown,
) {
  assert(/^[0-4]$/.test(index), "稿件序号无效。");
  fields(body, ["action", "id", "version"]);
  const { action, id } = body;
  assert(
    action === "trash" || action === "restore" || action === "purge",
    "稿件操作无效。",
  );
  assert(
    id === null || (typeof id === "string" && uuid.test(id)),
    "请提供稿件标识。",
  );
  const version = changeVersion(body.version, 1);
  const position = Number(index);
  const row = db.prepare(`${visibleSql} AND d.position=@position`).get({
    jobId,
    runId,
    position,
    writerProfile: availableWriter(db)?.profileId ?? null,
  }) as Row | undefined;
  if (!row) throw new HttpError(404, "未找到该岗位的稿件或无权访问。");
  if (row.id !== id || row.version !== version)
    throw new HttpError(409, "稿件已变更，请刷新后核对。");
  if ((action === "trash") !== (row.trashedAt === null))
    throw new HttpError(409, "稿件所在位置已变化，请刷新后核对。");
  const at = new Date().toISOString();
  if (id !== null) {
    if (
      row.hasPublishedVersion ||
      (row.status !== "draft" && row.status !== "rejected")
    )
      throw new HttpError(409, "只能回收未发布的采编草稿或退回稿。");
    const client = writer(db);
    permitted(client, "revise");
    // Keep the review and attachment links intact until a permanent delete.
    db.prepare(
      `INSERT INTO article_history (article_id,version,actor_profile_id,role,action,at)
      VALUES (?,?,?,'admin',?,?)`,
    ).run(id, version + 1, actorId, action === "purge" ? "delete" : action, at);
    if (action === "purge") {
      purgeTrashedArticle(db, client.profileId, id, version);
      // Retain the idempotency key and usage, never the old article title.
      db.prepare(
        "UPDATE agent_receipts SET result=json_object('id',article_id) WHERE article_id=?",
      ).run(id);
    } else {
      const trash = action === "trash";
      const result = db
        .prepare(
          `UPDATE articles SET hidden_state=?,previous_state=?,version=version+1,updated_at=?
        WHERE id=? AND profile_id=? AND version=? AND status='hidden' AND hidden_state=?`,
        )
        .run(
          trash ? "trashed" : "draft",
          trash ? "draft" : null,
          at,
          id,
          client.profileId,
          version,
          trash ? "draft" : "trashed",
        );
      if (result.changes !== 1)
        throw new HttpError(409, "稿件状态已变化，请刷新后核对。");
    }
  }
  // Keep an empty position after purge. A replay must never recreate it
  // from the original run report or shift another topic into its place.
  if (action === "purge") {
    db.prepare(
      "UPDATE ai_job_drafts SET proposal=NULL,issue=NULL WHERE run_id=? AND position=?",
    ).run(runId, position);
  } else {
    db.prepare(
      "UPDATE ai_job_drafts SET trashed_at=?,version=version+1 WHERE run_id=? AND position=?",
    ).run(action === "trash" ? at : null, runId, position);
  }
  record(db, {
    actorId,
    action: "ai:job-draft-" + action,
    articleId: id ?? undefined,
    reason: runId + "#" + position,
    version: version + 1,
  });
  return { ok: true };
}
