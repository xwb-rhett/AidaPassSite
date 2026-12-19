import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FileText,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ArticleBody, plainExcerpt, visibleSummary } from "../site/ArticleBody";
import { UploadImage } from "../../shared/components/UploadImage";
import { isSafeImageSrc, showSeparateCover } from "@aidapass/shared/articleImages";
import type { Draft, DraftDrawerProps, DraftItem } from "./useDrafts";
import "./drafts.css";

function titleOf(draft: Draft) {
  return draft.title.trim() || plainExcerpt(draft.body, 30) || "未命名草稿";
}
function timeOf(at: number) {
  if (!at || !Number.isFinite(new Date(at).getTime())) return "本机草稿";
  return new Date(at).toLocaleString("zh-CN", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

type Selection = {
  record: DraftItem;
  draft: DraftItem | DraftItem["history"][number];
  archived: boolean;
  earlier: boolean;
};

export function DraftDrawer(props: DraftDrawerProps) {
  return props.mode ? <Contents {...props} key={props.mode} /> : null;
}

function Contents({
  mode,
  current,
  items,
  earlier,
  failed,
  close,
  load,
  newDraft,
  restore,
  remove,
}: DraftDrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<Selection | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const backButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<number | null>(null);
  const history = mode === "history";
  const term = query.trim().toLowerCase();
  const matches = items.filter(
    (item) =>
      !term ||
      [item.title, item.body, item.tag, item.author].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );
  const selected = preview?.draft;
  const active =
    preview?.record.id === current?.id &&
    preview?.record.revision === current?.revision;
  const label = history ? "历史版本" : "草稿箱";

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (preview) backButton.current?.focus({ preventScroll: true });
    else if (trigger.current !== null)
      dialog.current
        ?.querySelectorAll<HTMLButtonElement>(".draft-row")
        [trigger.current]?.focus();
  }, [preview]);

  function back() {
    setError("");
    if (confirm) setConfirm(false);
    else if (preview) setPreview(null);
    else close();
  }

  function choose() {
    if (!preview) return;
    if (preview.archived) {
      if (!restore(preview.draft, preview.earlier))
        setError("无法恢复这个版本，请检查本机可用空间。");
    } else if (active) close();
    else if (!load(preview.record))
      setError("无法打开，请返回列表检查这篇草稿是否已更改。");
  }

  function row(
    record: DraftItem,
    draft: Selection["draft"],
    index: number,
    prior = false,
  ) {
    const editing =
      record.id === current?.id && record.revision === current.revision;
    const archived = history && (prior || index > 0);
    const title = titleOf(draft);
    return (
      <li key={record.id + "-" + index}>
        <button
          type="button"
          className="draft-row"
          aria-current={editing && !archived ? "true" : undefined}
          onClick={() => {
            trigger.current = index;
            setPreview({ record, draft, archived, earlier: prior });
            setError("");
          }}
        >
          <span className="draft-meta">
            {history ? <History size={15} /> : <FileText size={15} />}
            {history
              ? prior
                ? "未提交的本机修改"
                : archived
                  ? "历史版本"
                  : "当前版本"
              : draft.section === "news"
                ? "前线"
                : "基地"}
            {!history && editing && <b>正在编辑</b>}
            <time>{timeOf(draft.updatedAt)}</time>
          </span>
          <strong>{title}</strong>
          <span className="draft-topic">
            {draft.tag}　·　{draft.author || "未署名"}
          </span>
          <ChevronRight className="draft-arrow" size={17} />
        </button>
      </li>
    );
  }

  return (
    <dialog
      className="ap-drafts"
      ref={dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) back();
      }}
    >
      <div className="draft-sheet">
        <div className="draft-head">
          {preview && (
            <button
              className="draft-icon"
              type="button"
              onClick={back}
              ref={backButton}
              aria-label={"返回" + label}
            >
              <ArrowLeft size={19} />
            </button>
          )}
          <h2>{preview ? (history ? "版本预览" : "草稿预览") : label}</h2>
          {!preview && !history && <span>{items.length}</span>}
          <button
            type="button"
            aria-label={"关闭" + label}
            className="draft-icon"
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>

        {failed && (
          <p className="draft-issue" role="alert">
            当前更改没有保存。请保留此页面，先检查浏览器存储空间。
          </p>
        )}
        {!preview && (
          <div className="draft-instructions">
            <p>
              {history
                ? "保留最近 12 个历史版本。恢复旧版时，当前内容也会留在历史中。"
                : "草稿只保存在当前浏览器，清除网站数据会删除这些草稿。"}
            </p>
            {history && earlier.length > 0 && (
              <p>
                原文已更新。恢复此前的本机修改时，将保留当前可见范围和评论设置。
              </p>
            )}
            {!history && items.length > 1 && (
              <label className="draft-search">
                <Search size={17} />
                <input
                  type="search"
                  aria-label="搜索草稿"
                  placeholder="搜索标题或正文"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
          </div>
        )}

        <div className="draft-scroll" key={preview ? "detail" : "list"}>
          {preview && selected ? (
            <article
              className="draft-reader"
              onClick={(e) => {
                if ((e.target as Element).closest("a")) e.preventDefault();
              }}
            >
              <div className="draft-meta">
                {selected.section === "news" ? "前线" : "基地"}　/　
                {selected.tag}
              </div>
              <h3>{selected.title || "未命名草稿"}</h3>
              <div className="draft-meta">
                {selected.author || "未署名"}
                <time>{timeOf(selected.updatedAt)}</time>
              </div>
              {visibleSummary(selected.body, selected.summary) && (
                <p>{selected.summary}</p>
              )}
              {selected.cover &&
                isSafeImageSrc(selected.cover) &&
                showSeparateCover(selected.body, selected.cover) && (
                  <UploadImage
                    className="draft-cover"
                    src={selected.cover}
                    alt="草稿封面"
                  />
                )}
              <ArticleBody body={selected.body} />
            </article>
          ) : (
            <>
              <ul>
                {history
                  ? current &&
                    [current, ...current.history].map((draft, i) =>
                      row(current, draft, i),
                    )
                  : matches.map((record, i) => row(record, record, i))}
                {history &&
                  earlier.map((record, i) =>
                    row(
                      record,
                      record,
                      i + (current ? current.history.length + 1 : 0),
                      true,
                    ),
                  )}
              </ul>
              {(history
                ? !current?.history.length && !earlier.length
                : !matches.length) && (
                <div className="draft-empty">
                  {history ? <History size={25} /> : <FileText size={25} />}
                  <b>
                    {history
                      ? "还没有更早的版本"
                      : term
                        ? "没有匹配的草稿"
                        : "还没有草稿"}
                  </b>
                  <p>
                    {history
                      ? "继续编辑后，可在这里查看之前保存的内容。"
                      : term
                        ? "试试标题或正文里的其他关键词。"
                        : "开始写作后，稿件会自动保存到这里。"}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="draft-issue">
            {error}
          </p>
        )}
        {confirm && (
          <p className="draft-issue" role="alert">
            删除这篇草稿及全部历史版本？删除后无法恢复。
          </p>
        )}
        {(!history || preview) && (
          <div className="draft-actions">
            {!preview ? (
              <button
                type="button"
                className="draft-primary"
                onClick={() => newDraft()}
              >
                <Plus size={17} />
                新建草稿
              </button>
            ) : confirm ? (
              <>
                <button type="button" onClick={() => setConfirm(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="draft-delete"
                  onClick={() => {
                    const ok = remove(preview.record);
                    setConfirm(false);
                    setPreview(null);
                    if (!ok)
                      setError(
                        "无法删除这篇草稿，其他页面可能刚刚修改了内容。",
                      );
                  }}
                >
                  确认删除
                </button>
              </>
            ) : (
              <>
                {!history && !active && (
                  <button
                    type="button"
                    className="draft-remove"
                    onClick={() => setConfirm(true)}
                  >
                    <Trash2 size={16} />
                    删除
                  </button>
                )}
                <button
                  type="button"
                  className="draft-primary"
                  onClick={choose}
                >
                  {preview.archived ? (
                    <>
                      <RotateCcw size={16} />
                      恢复此版本
                    </>
                  ) : active ? (
                    <>
                      <Check size={17} />
                      返回编辑
                    </>
                  ) : (
                    "继续编辑"
                  )}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
