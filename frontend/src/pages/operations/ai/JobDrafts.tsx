import { Fragment, useEffect, useRef, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { pageSize, type Page } from "../../../shared/api/operations";
import {
  changeJobDraft,
  jobDraftsPath,
  type DraftAction,
  type Job,
  type JobDraft,
  type JobRun,
} from "../../../shared/api/aiJobs";
import { Pager, Pending, SearchBox, useDesk, useResource, When } from "../desk";
import {
  DraftFilters,
  labels,
  PreviewDraft,
  TopicDrafts,
  type TopicAccess,
} from "./Drafts";
import { History } from "./Workbench";
import { templates } from "./JobForm";
import { useAction } from "./useAction";

const all = { q: "", status: "", runId: "", offset: 0, trash: false };

export function JobDrafts({
  job,
  runs,
  authorized,
  authorize,
  latest,
}: {
  job: Job;
  runs: JobRun[];
  authorized: boolean;
  authorize: () => void;
  latest: string;
}) {
  const { reload } = useDesk();
  const [history, showHistory] = useState(false);
  const [query, setQuery] = useState(all);
  const [searchKey, resetSearch] = useState(0);
  const path = jobDraftsPath(job.id, query);
  const { data, error } = useResource<Page<JobDraft>>(path, true);
  useEffect(() => {
    // A move or a purge can remove the last result on the current page.
    if (data && query.offset && query.offset >= data.total) {
      const offset =
        Math.max(0, Math.ceil(data.total / pageSize) - 1) * pageSize;
      setQuery((prev) => ({ ...prev, offset }));
    }
  }, [data, query.offset]);
  const news = job.area === "news";
  const filter = (patch: Partial<typeof all>) =>
    setQuery((prev) => ({ ...prev, offset: 0, ...patch }));
  const search = (q: string) => filter({ q });
  function previewRun(run?: JobRun) {
    showHistory(false);
    resetSearch((n) => n + 1);
    setQuery({ ...all, runId: run?.id ?? "" });
  }
  function showList(trash: boolean) {
    showHistory(false);
    if (query.trash === trash) return;
    resetSearch((n) => n + 1);
    setQuery({ ...all, trash });
  }
  const topics = news
    ? { authorized, authorize, onStored: previewRun }
    : undefined;
  const hiddenArticles =
    !query.trash &&
    !authorized &&
    runs.some(
      (run) =>
        run.area === "news" && run.drafts?.length === 0 && run.draftMessage,
    );
  const count =
    latest && data?.items.filter((item) => item.runId === latest).length;
  const pressVersion = job.press ? job.version : undefined;
  const summary = runs.find(
    (run) => run.id === latest && run.version === pressVersion,
  )?.output;
  return (
    <>
      <div className="ai-results-nav" role="group" aria-label="岗位结果">
        <button
          aria-pressed={!history && !query.trash}
          onClick={() => showList(false)}
        >
          稿件预览{!query.trash && data && "（" + data.total + "）"}
        </button>
        <button aria-pressed={history} onClick={() => showHistory(true)}>
          运行记录
        </button>
        <button
          aria-pressed={!history && query.trash}
          onClick={() => showList(true)}
        >
          回收站{query.trash && data && "（" + data.total + "）"}
        </button>
        <button
          className="op-icon"
          aria-label="刷新岗位结果"
          title="刷新岗位结果"
          onClick={reload}
        >
          <RefreshCw size={16} aria-hidden />
        </button>
      </div>
      <div hidden={history}>
        <div className="ai-drafts">
          {query.runId && (
            <div className="op-toolbar">
              <p className="op-meta">
                本次运行
                {data?.items[0] && <When value={data.items[0].createdAt} />}
              </p>
              <button
                className="op-link op-column"
                onClick={() => previewRun()}
              >
                查看全部稿件
              </button>
            </div>
          )}
          {news ? (
            <DraftFilters
              key={searchKey}
              includePrivate
              trash={query.trash}
              status={query.status}
              filter={(status) => filter({ status })}
              search={search}
            />
          ) : (
            <div className="op-filters">
              <SearchBox key={searchKey} label="搜索稿件标题" search={search} />
            </div>
          )}
          {!query.trash &&
            !query.runId &&
            !query.q &&
            !query.status &&
            !query.offset &&
            !!count && (
              <p className="op-status" role="status">
                {summary || "本次运行已保存 " + count + " 篇稿件"}
              </p>
            )}
          {!data ? (
            <Pending error={error} />
          ) : (
            <>
              {!data.total && !hiddenArticles && (
                <p className="op-empty" role="status">
                  {query.q || query.status
                    ? "没有匹配的稿件，请调整筛选条件。"
                    : query.trash
                      ? "本岗位的回收站为空。"
                      : query.runId
                        ? "这次运行暂无可预览的稿件。"
                        : job.press
                          ? "本岗位还没有稿件。联网成稿后，可在这里逐篇核对来源和配图。"
                          : "本岗位还没有稿件。运行后，每个选题会单独保存为一篇草稿。"}
                </p>
              )}
              {hiddenArticles && (
                <p className="op-help">
                  部分采编稿件需
                  <button className="op-link op-column" onClick={authorize}>
                    恢复采编授权
                  </button>
                  后查看。
                </p>
              )}
              {!query.trash &&
                news &&
                !authorized &&
                data.items.some(
                  (row) => row.area === "news" && row.status === "private",
                ) && (
                  <p className="op-help">
                    文字草稿可直接编辑。如需配图或送审，请先
                    <button className="op-link op-column" onClick={authorize}>
                      开通采编授权
                    </button>
                    ，再按批转为采编草稿。
                  </p>
                )}
              <JobDraftRows
                key={path}
                items={data.items}
                job={job}
                topics={topics}
              />
              <Pager
                total={data.total}
                offset={query.offset}
                change={(offset) => filter({ offset })}
              />
            </>
          )}
        </div>
      </div>
      <div hidden={!history}>
        <History
          runs={runs}
          previewRun={previewRun}
          topics={topics}
          pressVersion={pressVersion}
        />
      </div>
    </>
  );
}

const feedback: Record<DraftAction, string> = {
  trash: "已移入回收站。",
  restore: "已还原至稿件预览。",
  purge: "稿件已彻底删除。",
};

export function JobDraftRows({
  items,
  job,
  topics,
}: {
  items: JobDraft[];
  job: Job;
  topics?: TopicAccess;
}) {
  const { busy, error, perform, setError } = useAction();
  const [target, select] = useState<JobDraft>();
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!target) return;
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [target]);

  function reviewDeletion(article?: JobDraft) {
    setError("");
    setNotice("");
    select(article);
  }
  function change(article: JobDraft, action: DraftAction) {
    setNotice("");
    void perform(
      (user) => changeJobDraft(user, job.id, article, action),
      () => {
        select(undefined);
        setNotice(feedback[action]);
      },
    );
  }

  // A restored text draft can follow an already converted item in its batch.
  const batches = new Set(
    items
      .filter(
        (row) =>
          row.area === "news" && !row.trashedAt && row.status === "private",
      )
      .map((row) => row.runId),
  );
  return (
    <>
      {notice && (
        <p className="op-status" role="status">
          {notice}
        </p>
      )}
      {!target && error && (
        <p className="op-error" role="alert">
          {error}
        </p>
      )}
      {items.map((article, i) => {
        const key = article.runId + ":" + article.position;
        const origin =
          article.area !== job.area
            ? templates[article.area]?.label
            : undefined;
        const editable =
          !article.hasPublishedVersion &&
          (article.status === "private" ||
            article.status === "draft" ||
            article.status === "rejected");
        if (article.trashedAt)
          return (
            <div key={key} className="ai-draft-row ai-bin-row">
              <span>
                <strong>{article.title}</strong>
                <span className="op-meta">
                  {origin && <span>{origin}</span>}
                  {article.status === "private"
                    ? "文字草稿"
                    : labels[article.status]}
                  {"　"}移入于 <When value={article.trashedAt} short />
                </span>
              </span>
              {editable && (
                <div className="op-buttons">
                  <button
                    className="op-link op-column"
                    disabled={busy}
                    onClick={() => change(article, "restore")}
                    aria-label={"还原 · " + article.title}
                  >
                    还原
                  </button>
                  <button
                    className="op-link op-warn"
                    disabled={busy}
                    onClick={() => reviewDeletion(article)}
                    aria-haspopup="dialog"
                    aria-label={"彻底删除 · " + article.title}
                  >
                    彻底删除
                  </button>
                </div>
              )}
            </div>
          );
        return (
          <Fragment key={key}>
            {topics?.authorized &&
              batches.has(article.runId) &&
              items[i - 1]?.runId !== article.runId && (
                <TopicDrafts
                  batchTime={article.createdAt}
                  run={{ jobId: job.id, id: article.runId }}
                  access={topics}
                />
              )}
            <div className="ai-job-draft">
              <PreviewDraft
                origin={origin}
                article={
                  article.status === "private" ? { ...article, job } : article
                }
              />
              {editable && (
                <button
                  className="op-icon"
                  title="移入回收站"
                  aria-label={"移入回收站 · " + article.title}
                  aria-haspopup="dialog"
                  disabled={busy}
                  onClick={() => reviewDeletion(article)}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              )}
            </div>
          </Fragment>
        );
      })}
      {target && (
        <dialog
          className="op-dialog"
          ref={dialog}
          aria-labelledby="ai-delete-title"
          aria-describedby="ai-delete-target ai-delete-detail"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) reviewDeletion();
          }}
        >
          <h2 id="ai-delete-title">
            {target.trashedAt ? "彻底删除稿件？" : "移入回收站？"}
          </h2>
          <p className="op-target" id="ai-delete-target">
            {target.title}
          </p>
          <p className="op-help" id="ai-delete-detail">
            {target.trashedAt
              ? "此操作无法撤销。稿件将永久删除，岗位运行记录会保留。"
              : "可在本岗位的回收站中还原。运行记录和其他稿件不受影响。"}
          </p>
          {error && (
            <p className="op-error" role="alert">
              {error}
            </p>
          )}
          <div className="op-buttons">
            <button
              className="op-button"
              disabled={busy}
              onClick={() => reviewDeletion()}
            >
              取消
            </button>
            <button
              className={
                "op-button " + (target.trashedAt ? "op-danger" : "op-primary")
              }
              disabled={busy}
              onClick={() =>
                change(target, target.trashedAt ? "purge" : "trash")
              }
            >
              {busy
                ? "处理中…"
                : target.trashedAt
                  ? "确认彻底删除"
                  : "确认移入"}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
