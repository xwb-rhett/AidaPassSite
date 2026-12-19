import { useState } from "react";
import type { JobRun } from "../../../shared/api/aiJobs";
import {
  articlesPath,
  draftPath,
  executeTask,
  type AiStatus,
  type Article,
  type Draft,
  type Run,
  type Skill,
  type Task,
} from "../../../shared/api/ai";
import { Pending, useResource, When } from "../desk";
import { Composer, parseSources } from "./Composer";
import {
  DraftList,
  labels,
  PreviewDraft,
  TopicDrafts,
  type TopicAccess,
} from "./Drafts";
import { useTaskAction } from "./useAction";
import { templates } from "./JobForm";

const actions = {
  ask: "试写",
  create: "创建草稿",
  revise: "修订草稿",
  submit: "送审",
};
const states = { running: "执行中", done: "完成", failed: "失败" };

export function History({
  runs,
  topics,
  previewRun,
  pressVersion,
}: {
  runs: (Run | JobRun)[];
  topics?: TopicAccess;
  previewRun?: (run: JobRun) => void;
  pressVersion?: number;
}) {
  return (
    <section>
      {!previewRun && <h3>最近运行</h3>}
      {!runs.length && <p className="op-help">运行后可在这里查看结果。</p>}
      {runs.map((run) => (
        <details key={run.id} className="ai-record" open={run === runs[0]}>
          <summary>
            {"action" in run
              ? actions[run.action]
              : run.trigger === "daily"
                ? "定时运行"
                : "手动运行"}
            {"　"}
            <span className={run.status === "failed" ? "op-held" : "op-column"}>
              {states[run.status]}
            </span>
            <When value={run.createdAt} short />
          </summary>
          <p className="op-meta">
            {"jobId" in run && (
              <span>
                {templates[run.area]?.label} 岗位 v{run.version}
              </span>
            )}
            {run.model}
            {run.skills.map(({ name, version }) => (
              <span key={name}>
                {name} v{version}
              </span>
            ))}
          </p>
          {"jobId" in run &&
            run.status === "done" &&
            (run.drafts?.length === 0 && !run.draftMessage ? (
              <p className="op-help">本次运行已无可用稿件。</p>
            ) : (
              topics &&
              run.area === "news" && <TopicDrafts run={run} access={topics} />
            ))}
          {previewRun &&
            "jobId" in run &&
            run.status === "done" &&
            run.drafts?.length !== 0 && (
              <button
                className="op-link op-column ai-preview-link"
                onClick={() => previewRun(run)}
              >
                查看本次稿件
              </button>
            )}
          {topics &&
          "jobId" in run &&
          run.drafts?.length &&
          run.version !== pressVersion ? (
            <details className="ai-raw-output">
              <summary className="op-help">查看选题原文</summary>
              <p className="ai-text">{run.output}</p>
            </details>
          ) : (
            <p className="ai-text">{run.output}</p>
          )}
          {"articleId" in run && run.articleId && (
            <p className="op-meta">
              {run.articleId}　v{run.version}
            </p>
          )}
        </details>
      ))}
    </section>
  );
}

type Context = { status: AiStatus; active: Skill[] };
type Controls = Context & {
  busy: boolean;
  start: (task: Task) => void;
};

export function Workbench({
  status,
  active,
  authorize,
  connect,
}: Context & { authorize: () => void; connect: () => void }) {
  if (status.writer?.active)
    return <Tasks key={status.writer.id} status={status} active={active} />;
  return (
    <div className="ai-columns">
      <div className="ai-stack">
        <p>
          {status.model
            ? "开始前，请先为内置采编授权。"
            : "接入模型并授权采编后，即可开始试写。"}
        </p>
        <button
          className="op-button op-primary"
          onClick={status.model ? authorize : connect}
        >
          {status.model ? "去授权采编" : "接入模型 API Key"}
        </button>
      </div>
      <History runs={status.runs} />
    </div>
  );
}

function Tasks({ status, active }: Context) {
  const { data, error } = useResource<{ items: Article[]; recent: string[] }>(
    articlesPath,
    true,
  );
  const {
    busy,
    error: issue,
    setError,
    start: execute,
  } = useTaskAction(status.runs);
  const [target, setTarget] = useState("");
  const [browse, setBrowse] = useState(false);
  if (!data) return <Pending error={error} />;

  function start(task: Task) {
    execute(
      task,
      (user, id) => executeTask(user, task, id),
      (run) => {
        if (run.articleId) setTarget(run.articleId);
      },
    );
  }
  const controls = { busy, start, status, active };
  return (
    <div className="ai-stack">
      <details onToggle={(event) => setBrowse(event.currentTarget.open)}>
        <summary className="op-column">
          浏览采编稿件（{data.items.length}）
        </summary>
        {browse && <DraftList items={data.items} />}
      </details>
      <div className="ai-columns">
        <div className="ai-stack">
          <label>
            采编稿件
            <select
              value={target}
              disabled={busy}
              onChange={(e) => {
                setTarget(e.target.value);
                setError("");
              }}
            >
              <option value="">新建稿件</option>
              {data.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {labels[item.status]} v{item.version}　{item.title}
                </option>
              ))}
            </select>
          </label>
          {target ? (
            <Existing key={target} id={target} controls={controls} />
          ) : (
            <Composer {...controls} />
          )}
          {issue && (
            <p className="op-error" role="alert">
              {issue}
            </p>
          )}
        </div>
        <aside className="ai-stack">
          <History runs={status.runs} />
          <details open={!status.runs.length}>
            <summary className="op-column">
              前线近期标题（{data.recent.length}）
            </summary>
            {data.recent.map((title, i) => (
              <p key={i} className="ai-record">
                {title}
              </p>
            ))}
          </details>
        </aside>
      </div>
    </div>
  );
}

function Existing({ id, controls }: { id: string; controls: Controls }) {
  const { data, error } = useResource<Draft>(draftPath(id), true);
  return data ? (
    <DraftActions key={data.version} draft={data} controls={controls} />
  ) : (
    <Pending error={error} />
  );
}

export function DraftActions({
  draft,
  controls,
}: {
  draft: Draft;
  controls: Controls;
}) {
  const [confirm, setConfirm] = useState(false);
  const { title, tag, id, version, status, sources, body, summary } = draft;
  const ready = !!parseSources(sources.join("\n"));
  return (
    <>
      <article>
        <p className="op-meta">
          {tag}　{labels[status]} v{version}
        </p>
        <h3>{title}</h3>
        <PreviewDraft article={draft} compact />
        {draft.report && (
          <p className="op-help">
            请在「稿件预览 → 稿件设置」查看采编核验记录，复核后再送审。
          </p>
        )}
        <p className="op-help">{summary}</p>
        <p tabIndex={0} className="ai-text">
          {body}
        </p>
        <div className="op-help">
          {sources.map((url, i) => (
            <p key={i}>{url}</p>
          ))}
        </div>
      </article>
      {status === "draft" && (
        <div className="op-buttons">
          {!ready && (
            <p className="op-help">请在「稿件预览」补充 HTTPS 来源后保存。</p>
          )}
          {confirm && (
            <>
              <p className="op-help">
                只送审已保存的 v{version}，由人工决定是否发布。
              </p>
              <button
                className="op-button"
                disabled={controls.busy}
                onClick={() => setConfirm(false)}
              >
                取消
              </button>
            </>
          )}
          <button
            className={"op-button" + (confirm ? " op-primary" : "")}
            disabled={controls.busy || !ready}
            onClick={() => {
              if (confirm)
                controls.start({ action: "submit", articleId: id, version });
              setConfirm(!confirm);
            }}
          >
            {confirm ? "确认送审" : "提交审核"}
          </button>
        </div>
      )}
      {status !== "pending" && (
        <div hidden={confirm}>
          <div className="ai-stack">
            <Composer draft={draft} {...controls} />
          </div>
        </div>
      )}
    </>
  );
}
