import { createContext, useContext, useState, type ReactNode } from "react";
import { Eye, FilePlus2 } from "lucide-react";
import {
  draftPath,
  executeTask,
  saveDraft,
  uploadDraftImage,
  type Article,
  type Draft,
} from "../../../shared/api/ai";
import {
  storeTopics,
  savePrivateDraft,
  type Job,
  type JobRun,
  type PrivateDraft,
} from "../../../shared/api/aiJobs";
import { sendOperation } from "../../../shared/api/operations";
import { SearchBox, useDesk, When } from "../desk";
import { parseSources } from "./Composer";
import { useAction } from "./useAction";

export const labels = {
  draft: "草稿",
  pending: "待审",
  published: "已发布",
  rejected: "已退回",
};

type TextEntry = PrivateDraft & { job: Job };
type Entry = Article | TextEntry;
type Session = {
  editor: typeof import("./DraftEditor");
  draft: Draft | TextEntry;
};
function entryKey(article: Entry) {
  return article.status === "private"
    ? article.runId + ":" + article.position
    : article.id;
}

const PreviewContext = createContext<{
  opening?: string;
  issue?: { id: string; message: string };
  open: (article: Entry, button: HTMLButtonElement) => void;
} | null>(null);

// One editor across all results. Filtering or refreshing a list must not
// discard unsaved edits or silently advance the editor's version token.
export function DraftHost({ children }: { children: ReactNode }) {
  const { userId, reload, denied } = useDesk();
  const [session, setSession] = useState<Session>();
  const [opening, setOpening] = useState<string>();
  const [issue, setIssue] = useState<{ id: string; message: string }>();
  async function open(article: Entry, button: HTMLButtonElement) {
    if (opening || session) return;
    const id = entryKey(article);
    setOpening(id);
    setIssue(undefined);
    try {
      const [editor, draft] = await Promise.all([
        import("./DraftEditor"),
        article.status === "private"
          ? article
          : sendOperation<Draft>(userId, draftPath(article.id)),
      ]);
      if (button.getClientRects().length) setSession({ editor, draft });
    } catch (e) {
      if (!button.isConnected) return;
      denied(e as Error);
      setIssue({ id, message: (e as Error).message });
    } finally {
      setOpening(undefined);
    }
  }
  function close() {
    setSession(undefined);
    reload();
  }
  const active = session?.draft;
  return (
    <PreviewContext.Provider value={{ opening, open, issue }}>
      {children}
      {session &&
        active &&
        (active.status === "private" ? (
          <session.editor.TextDraftEditor
            userId={userId}
            draft={active}
            job={active.job}
            close={close}
            save={(draft) => savePrivateDraft(userId, active.job.id, draft)}
          />
        ) : (
          <session.editor.DraftEditor
            userId={userId}
            draft={active}
            close={close}
            save={(draft, key) =>
              saveDraft(userId, { ...draft, id: active.id }, key)
            }
            submit={async (draft, key) => {
              if (
                draft.status !== "draft" ||
                !parseSources(draft.sources.join("\n"))
              )
                throw new Error("请先为草稿补充有效的 HTTPS 来源并保存。");
              const run = await executeTask(
                userId,
                {
                  action: "submit",
                  articleId: active.id,
                  version: draft.version,
                },
                key,
              );
              if (run.status !== "done" || !run.version)
                throw new Error(run.output || "送审尚未完成，请刷新后核对。");
              return run.version;
            }}
            upload={(file) => uploadDraftImage(userId, active.id, file)}
          />
        ))}
    </PreviewContext.Provider>
  );
}

export function PreviewDraft({
  article,
  origin,
  compact = false,
}: {
  article: Entry;
  origin?: string;
  compact?: boolean;
}) {
  const preview = useContext(PreviewContext);
  const key = entryKey(article);
  const busy = preview?.opening === key;
  return (
    <>
      <button
        type="button"
        className={compact ? "op-button ai-preview-link" : "ai-draft-row"}
        onClick={(e) => preview?.open(article, e.currentTarget)}
        disabled={!!preview?.opening && !busy}
        aria-haspopup="dialog"
        aria-busy={busy}
        aria-label={"稿件预览 · " + article.title}
      >
        {!compact && (
          <span>
            <strong>{article.title}</strong>
            <span className="op-meta">
              {origin && <span>{origin}</span>}
              {article.status === "private"
                ? "文字草稿"
                : labels[article.status]}
              　v{article.version}
              {"createdAt" in article && (
                <When value={article.createdAt} short />
              )}
            </span>
          </span>
        )}
        <span>
          <Eye size={16} aria-hidden />
          {busy ? "打开中…" : "稿件预览"}
        </span>
      </button>
      {preview?.issue?.id === key && (
        <p className="op-error" role="alert">
          {preview.issue.message}
        </p>
      )}
    </>
  );
}

export function DraftFilters({
  status,
  filter,
  search,
  includePrivate,
  trash,
  children,
}: {
  status: string;
  filter: (value: string) => void;
  search: (q: string) => void;
  includePrivate?: boolean;
  trash?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="op-filters">
      <SearchBox label="搜索稿件标题" search={search} />
      <select
        aria-label="稿件状态"
        value={status}
        onChange={(e) => filter(e.target.value)}
      >
        <option value="">全部状态</option>
        {includePrivate && <option value="private">文字草稿</option>}
        {Object.entries(labels).map(([key, label]) =>
          !trash || key === "draft" || key === "rejected" ? (
            <option key={key} value={key}>
              {label}
            </option>
          ) : null,
        )}
      </select>
      {children}
    </div>
  );
}

export function DraftList({ items }: { items: Article[] }) {
  const [query, search] = useState("");
  const [status, filter] = useState("");
  const visible = items.filter(
    (row) =>
      (!status || row.status === status) &&
      row.title.toLowerCase().includes(query.toLowerCase()),
  );
  if (!items.length)
    return (
      <p className="op-empty">
        暂无稿件。运行前线选题岗位或在采编工作台创建草稿后，可在这里预览。
      </p>
    );
  return (
    <div className="ai-drafts">
      <DraftFilters status={status} filter={filter} search={search}>
        <p className="op-meta" role="status">
          {items.length >= 100 ? "最近 100 篇中匹配 " : "共 "}
          {visible.length} 篇
        </p>
      </DraftFilters>
      {!visible.length && (
        <p className="op-empty">没有匹配的稿件，请换个标题或状态。</p>
      )}
      {visible.map((article) => (
        <PreviewDraft key={article.id} article={article} />
      ))}
    </div>
  );
}

export type TopicAccess = {
  authorized: boolean;
  authorize: () => void;
  onStored: (run: JobRun) => void;
};
export function TopicDrafts({
  run,
  access,
  batchTime,
}: {
  run: Pick<JobRun, "id" | "jobId" | "drafts" | "draftMessage">;
  access: TopicAccess;
  batchTime?: string;
}) {
  const { busy, error, setError, perform } = useAction();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="ai-topic-drafts">
      {run.draftMessage && <p className="op-help">{run.draftMessage}</p>}
      {!access.authorized ? (
        <button className="op-button" onClick={access.authorize}>
          去采编授权
        </button>
      ) : (
        !run.drafts && (
          <>
            {confirm && (
              <p className="op-help">
                将转换本次运行的全部文字草稿，包括筛选隐藏的稿件。回收站中的稿件不会转换。
              </p>
            )}
            <div className="op-toolbar">
              {batchTime && (
                <span className="op-help">
                  <When value={batchTime} /> 运行
                </span>
              )}
              <div className="op-buttons">
                {confirm && (
                  <button
                    className="op-link"
                    disabled={busy}
                    onClick={() => {
                      setConfirm(false);
                      setError("");
                    }}
                  >
                    取消
                  </button>
                )}
                <button
                  className={
                    confirm ? "op-button op-primary" : "op-link op-column"
                  }
                  disabled={busy}
                  onClick={() => {
                    if (!confirm) return setConfirm(true);
                    void perform(
                      (user) => storeTopics(user, run),
                      access.onStored,
                    );
                  }}
                >
                  <FilePlus2 size={16} aria-hidden />
                  {busy
                    ? "正在转换…"
                    : confirm
                      ? "确认转换"
                      : "本次全部转为采编草稿"}
                </button>
              </div>
            </div>
          </>
        )
      )}
      {error && (
        <p className="op-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
