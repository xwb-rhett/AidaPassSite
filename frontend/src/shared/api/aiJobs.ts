import type { ArtDirection } from "@aidapass/shared/artDirection";
import { aiPath, generationRequestMs, type Article, type Run } from "./ai";
import { pageSize, sendOperation } from "./operations";

export type JobArea = "news" | "community" | "gear" | "energy";
export type PressOptions = {
  query: string;
  days: 1 | 3 | 7;
  sites: string[];
  count: number;
  length: "brief" | "standard" | "deep";
  images: "none" | "commons" | "generate" | "auto";
  imageCount: 1 | 2 | 3;
  art?: ArtDirection;
};
export type JobInput = {
  name: string;
  area: JobArea;
  instruction: string;
  permissions: ("catalog" | "metrics")[];
  skills: string[];
  dailyLimit: number;
  dailyAt: string | null;
  enabled: boolean;
  press?: PressOptions | null;
};
export type Job = JobInput & {
  id: string;
  version: number;
  used: number;
  updatedAt: string;
};
export type JobRun = Omit<Run, "articleId" | "action" | "version"> & {
  jobId: string;
  area: JobArea;
  version: number;
  trigger: "manual" | "daily";
  drafts?: Article[];
  draftMessage?: string;
};
type Origin = {
  runId: string;
  area: JobArea;
  position: number;
  createdAt: string;
};
export type PrivateDraft = Origin & {
  id: null;
  status: "private";
  title: string;
  summary: string;
  body: string;
  version: number;
};
export type JobDraft = (PrivateDraft | (Origin & Article)) & {
  trashedAt?: string;
  hasPublishedVersion?: boolean;
};
export type DraftAction = "trash" | "restore" | "purge";

export const jobsPath = aiPath + "/jobs";
const jobPath = (id: string) => jobsPath + "/" + encodeURIComponent(id);
export const jobRunsPath = (id: string) => jobPath(id) + "/runs";
const batchPath = (jobId: string, runId: string) =>
  jobRunsPath(jobId) + "/" + encodeURIComponent(runId) + "/drafts";

export function jobDraftsPath(
  id: string,
  {
    offset,
    q,
    status,
    runId,
    trash,
  }: {
    offset: number;
    q: string;
    status: string;
    runId: string;
    trash?: boolean;
  },
) {
  const query = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });
  if (q.trim()) query.set("q", q.trim());
  if (status) query.set("status", status);
  if (runId) query.set("runId", runId);
  if (trash) query.set("trash", "1");
  return jobPath(id) + "/drafts?" + query;
}

export function changeJobDraft(
  user: string,
  jobId: string,
  { runId, position, version, id }: JobDraft,
  action: DraftAction,
) {
  return sendOperation<{ ok: true }>(
    user,
    batchPath(jobId, runId) + "/" + position,
    {
      method: "PATCH",
      redirect: "error",
      body: JSON.stringify({ action, version, id }),
    },
  );
}

export function savePrivateDraft(
  user: string,
  jobId: string,
  { runId, position, title, summary, body, version }: PrivateDraft,
) {
  return sendOperation<PrivateDraft>(
    user,
    batchPath(jobId, runId) + "/" + position,
    {
      method: "PUT",
      redirect: "error",
      body: JSON.stringify({
        version,
        title: title.trim(),
        summary: summary.trim(),
        body: body.trim(),
      }),
    },
  );
}

export function storeTopics(
  user: string,
  { jobId, id }: Pick<JobRun, "jobId" | "id">,
) {
  return sendOperation<JobRun>(user, batchPath(jobId, id), {
    method: "POST",
    redirect: "error",
    body: "{}",
  });
}

export function saveJob(
  user: string,
  {
    name,
    area,
    instruction,
    permissions,
    skills,
    dailyLimit,
    dailyAt,
    enabled,
    press,
  }: JobInput,
  previous?: Job,
  code?: string,
) {
  return sendOperation<Job>(user, previous ? jobPath(previous.id) : jobsPath, {
    method: previous ? "PUT" : "POST",
    redirect: "error",
    body: JSON.stringify({
      name: name.trim(),
      area,
      instruction: instruction.trim(),
      permissions,
      skills,
      dailyLimit,
      dailyAt,
      enabled,
      press: area === "news" ? press : undefined,
      version: previous?.version,
      code: enabled && !window.__AIDAPASS_DEMO__ ? code : undefined,
    }),
  });
}

export function pauseJob(user: string, { id, version }: Job) {
  return sendOperation<Job>(user, jobPath(id), {
    method: "PATCH",
    body: JSON.stringify({ version, enabled: false }),
  });
}

export type RunBrief = {
  prompt: string;
  articlePrompts?: string[];
  press?: Partial<
    Pick<
      PressOptions,
      "query" | "count" | "length" | "images" | "imageCount" | "art"
    >
  >;
};

export function runJob(
  user: string,
  { id, version }: Job,
  { prompt, articlePrompts, press }: RunBrief,
  requestId: string,
) {
  return sendOperation<JobRun>(
    user,
    jobRunsPath(id),
    {
      method: "POST",
      body: JSON.stringify({
        version,
        prompt: prompt.trim(),
        articlePrompts,
        press,
        requestId,
      }),
    },
    generationRequestMs,
  );
}
