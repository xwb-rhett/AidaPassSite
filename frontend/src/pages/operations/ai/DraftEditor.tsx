import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Send } from "lucide-react";
import { showSeparateCover } from "@aidapass/shared/articleImages";
import type { Draft } from "../../../shared/api/ai";
import type { Job, PrivateDraft } from "../../../shared/api/aiJobs";
import { templates } from "./JobForm";
import {
  AuthorImages,
  UploadImage,
} from "../../../shared/components/UploadImage";
import { ArticleBody, visibleSummary } from "../../site/ArticleBody";
import { Writer, type EditorialSession } from "../../write/WritePage";
import { parseSources } from "./Composer";
import { PressReport } from "./PressReport";
import "./draft-editor.css";

type Props = {
  userId: string;
  draft: Draft;
  close: () => void;
  save: (draft: Draft, requestId: string) => Promise<Draft>;
  submit: (draft: Draft, requestId: string) => Promise<number>;
  upload: NonNullable<EditorialSession["upload"]>;
};

function Reader({ draft, close }: Pick<Props, "draft" | "close">) {
  return (
    <article className="ap-brand write-page">
      <div className="wc-bar">
        <div className="wc-accent" />
        <header className="wc-row wc-header">
          <button
            className="write-back"
            onClick={close}
            aria-label="返回运营中心"
          >
            <ChevronLeft size={18} />
            返回
          </button>
          <b>稿件预览</b>
          <div className="wc-spacer" />
          <span>{draft.status === "pending" ? "待审" : "已发布"} · 只读</span>
        </header>
      </div>
      <div className="write-publish">
        <h1>{draft.title}</h1>
        <p className="wc-doc-title">
          {draft.author} · {draft.tag} · v{draft.version}
        </p>
        {visibleSummary(draft.body, draft.summary) && <p>{draft.summary}</p>}
        {draft.cover && showSeparateCover(draft.body, draft.cover) && (
          <UploadImage src={draft.cover} alt="封面" />
        )}
        <ArticleBody body={draft.body} />
        <PressReport report={draft.report} />
        {!!draft.sources.length && (
          <div className="wc-field">
            <b>稿件来源</b>
            <div>
              {draft.sources.map((link, i) => (
                <p key={i}>{link}</p>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// An operator edits a fixed snapshot. Only a successful save advances its
// version. Replaying a lost response must reuse the original request UUID.
export function DraftEditor({
  userId,
  draft,
  close,
  save,
  submit,
  upload,
}: Props) {
  const [saved, setSaved] = useState(draft);
  const [links, setLinks] = useState(draft.sources.join("\n"));
  const [confirmed, confirm] = useState(false);
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const initial = useMemo(
    () => ({
      section: "news" as const,
      title: draft.title,
      body: draft.body,
      summary: draft.summary,
      cover: draft.cover,
      tag: draft.tag,
      author: draft.author,
    }),
    [draft],
  );
  const readonly = saved.status === "published" || saved.status === "pending";

  function requestId(action: string, value: Draft) {
    const payload = JSON.stringify([action, value]);
    if (retry.current?.payload !== payload)
      retry.current = { payload, id: crypto.randomUUID() };
    return retry.current.id;
  }
  const sources = links.trim() ? parseSources(links) : [];
  const editorial: Session = {
    initial,
    version: saved.version,
    upload,
    close,
    dirty: (form) =>
      form.title.trim() !== saved.title ||
      form.body.trim() !== saved.body ||
      form.summary.trim() !== saved.summary ||
      form.tag !== saved.tag ||
      form.cover !== saved.cover ||
      !sources ||
      sources.join("\n") !== saved.sources.join("\n"),
    async save({ title, body, summary, tag, cover }) {
      if (!sources)
        throw new Error("请检查稿件来源，最多 10 个 HTTPS 链接，每行一个。");
      const next = {
        ...saved,
        title: title.trim(),
        body: body.trim(),
        summary: summary.trim(),
        tag,
        cover,
        sources,
      };
      const row = await save(next, requestId("save", next));
      setSaved(row);
      confirm(false);
      retry.current = null;
      return row;
    },
    async submit() {
      if (!confirmed || saved.status !== "draft" || !saved.sources.length)
        return;
      const version = await submit(saved, requestId("submit", saved));
      setSaved({ ...saved, version, status: "pending" });
    },
    settings(dirty, onSave, onSubmit) {
      const ready = !dirty && saved.status === "draft" && !!sources?.length;
      return (
        <>
          <PressReport report={saved.report} />
          <div className="wc-field">
            <label htmlFor="ai-manuscript-links">
              <b>稿件来源</b>
            </label>
            <div>
              <textarea
                id="ai-manuscript-links"
                className="write-summary"
                rows={3}
                value={links}
                placeholder="https://"
                aria-invalid={!sources}
                onChange={(e) => {
                  setLinks(e.target.value);
                  confirm(false);
                }}
              />
              <p className="wc-setting-note">
                {sources
                  ? "草稿可留空。送审需 1–10 个 HTTPS 链接，每行一个。"
                  : "请检查链接格式和数量，勿包含账号或密码。"}
              </p>
            </div>
          </div>
          <div className="wc-field">
            <b>投稿信息</b>
            <span className="wc-row">前线资讯 · {saved.author}</span>
          </div>
          {saved.status === "rejected" && !dirty && (
            <p className="wc-review-note">
              这篇稿件已退回，请修改并保存后重新送审。
            </p>
          )}
          <label className="write-consent">
            <input
              type="checkbox"
              checked={ready && confirmed}
              disabled={!ready}
              onChange={(e) => confirm(e.target.checked)}
            />
            <span>
              我已核对稿件内容、来源和图片授权。
              <small>仅将已保存的版本提交人工审核，审核通过后公开。</small>
            </span>
          </label>
          <div className="wc-actions wc-row">
            <button
              className="wc-btn"
              onClick={onSave}
              disabled={!dirty || !sources}
            >
              保存草稿
            </button>
            <button
              className="wc-btn prime"
              onClick={onSubmit}
              disabled={!ready || !confirmed}
            >
              <Send size={15} />
              提交审核
            </button>
          </div>
        </>
      );
    },
  };
  return (
    <Manuscript
      userId={userId}
      session={editorial}
      reader={readonly ? saved : undefined}
    />
  );
}

type Session = Omit<EditorialSession, "viewport">;

export function TextDraftEditor({
  userId,
  job,
  draft,
  save,
  close,
}: Pick<Props, "userId" | "close"> & {
  job: Job;
  draft: PrivateDraft;
  save: (draft: PrivateDraft) => Promise<PrivateDraft>;
}) {
  const [saved, setSaved] = useState(draft);
  // Keep the initial snapshot stable so a save does not reset the undo stack.
  const [initial] = useState<Session["initial"]>(() => ({
    section: draft.area === "community" ? "literacy" : "news",
    title: draft.title,
    body: draft.body,
    summary: draft.summary,
    author: job.name,
    tag: templates[draft.area].label,
    cover: null,
  }));
  const session: Session = {
    initial,
    close,
    version: saved.version,
    textOnly: true,
    listLabel:
      draft.area === "news" || draft.area === "community"
        ? undefined
        : initial.tag + "卡片",
    dirty: ({ title, body, summary }) =>
      title.trim() !== saved.title ||
      body.trim() !== saved.body ||
      summary.trim() !== saved.summary,
    async save({ title, body, summary }) {
      const row = await save({ ...saved, title, body, summary });
      setSaved(row);
      return row;
    },
    settings(dirty, onSave) {
      return (
        <>
          <div className="wc-field">
            <b>所属岗位</b>
            <span>
              {job.name} · 文字草稿 v{saved.version}
            </span>
          </div>
          {job.area === "news" && draft.area === "news" && (
            <p className="wc-setting-note">
              如需配图或送审，请先保存，返回岗位将本次稿件转为采编草稿。
            </p>
          )}
          <div className="wc-actions wc-row">
            <button className="wc-btn prime" onClick={onSave} disabled={!dirty}>
              保存草稿
            </button>
          </div>
        </>
      );
    },
  };
  return <Manuscript userId={userId} session={session} />;
}

function Manuscript({
  userId,
  session,
  reader,
}: {
  userId: string;
  session: Session;
  reader?: Draft;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useLayoutEffect(() => {
    if (reader) ref.current?.scrollTo(0, 0);
  }, [reader]);
  return createPortal(
    <dialog
      ref={ref}
      className="site-main ai-manuscript"
      aria-label="稿件预览"
      onCancel={(e) => {
        e.preventDefault();
        if (reader) session.close();
      }}
    >
      <AuthorImages userId={userId}>
        {reader ? (
          <Reader draft={reader} close={session.close} />
        ) : (
          <Writer
            origin={session.initial.section}
            userId={userId}
            editorial={{ ...session, viewport: () => ref.current }}
          />
        )}
      </AuthorImages>
    </dialog>,
    document.body,
  );
}
