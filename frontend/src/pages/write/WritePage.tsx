import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronLeft,
  ChevronDown,
  CloudOff,
  Eye,
  Files,
  History,
  Images,
  Keyboard,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Undo2,
  FileDown,
  FileUp,
  X,
} from "lucide-react";
import { useSite } from "../../App";
import { BrandMark } from "../../shared/components/BrandMark";
import { AccountIssue } from "../../shared/components/AccountIssue";
import {
  AuthorImages,
  UploadImage,
  useUploadReader,
} from "../../shared/components/UploadImage";
import { ApiError } from "../../shared/api/api";
import {
  changeManagedArticle,
  getManagedArticle,
  getMyProfile,
  memberApi,
  type ManagedDetail,
} from "../../shared/api/profile";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import {
  articlePath,
  hasPublicCopy,
  inReview,
  publicationMode,
} from "../site/articlePolicy";
import { categories } from "@aidapass/shared/sections";
import type { ArticleSection } from "@aidapass/shared/types";
import { createImageNode } from "./editorDom";
import { safeArticleHref } from "@aidapass/shared/articleInlines";
import {
  parseImages,
  buildImageMarker,
  type ArticleImage,
} from "@aidapass/shared/articleImages";
import { articleStats, WORD_LIMIT } from "@aidapass/shared/articleLimits";
import { ArticlePreview } from "./ArticlePreview";
import { PublishPanel } from "./PublishPanel";
import { editSourceFor, projectBody, useDrafts, type Draft } from "./useDrafts";
import { DraftDrawer } from "./DraftDrawer";
import { ImageDialog } from "./ImageDialog";
import {
  ComposerTools,
  LinkDialog,
  CodeDialog,
  ShortcutDialog,
  type Command,
} from "./ComposerTools";
import { useFigures, pointerRange } from "./useFigures";
import { useBodyHistory, refreshPlaceholder } from "./useBodyHistory";
import "../../shared/styles/write.css";

type Upload = {
  initial?: ArticleImage;
  files?: File[];
  cover?: boolean;
  el?: HTMLElement;
};
type Popup = {
  type: "link" | "pre";
  text: string;
  value: string;
  node?: HTMLElement | null;
};
function useScreen(query: string) {
  const [matches, set] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const update = () => set(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, [query]);
  return matches;
}
function imageFromElement(el: HTMLElement) {
  return parseImages(
    buildImageMarker(el.dataset.src!, el.dataset.alt ?? "", {
      wrap: el.dataset.wrap as ArticleImage["attrs"]["wrap"],
      ratio: el.dataset.ratio || "auto",
      width: Number(el.dataset.width ?? 100),
      rotation: Number(el.dataset.rotation) || 0,
    }),
  )[0];
}

export function WritePage({ section }: { section: ArticleSection }) {
  const { ready, user, issue, articleRole } = useCloudUser();
  if (issue) return <AccountIssue issue={issue} />;
  if (!ready)
    return (
      <div className="ap-state" role="status">
        正在准备编辑器…
      </div>
    );
  if (publicationMode(section, articleRole) === "blocked")
    return (
      <div className="ap-brand ap-state">
        <h2>Agent 仅可通过获授权的客户端投稿</h2>
        <a className="ap-primary" href="/news">
          浏览前线
        </a>
      </div>
    );
  // Changing identity must flush the old draft book, including its timer,
  // and discard selection, preview and undo history before the next one opens.
  const editId = new URLSearchParams(window.location.search).get("edit");
  const userId = user?.id ?? null;
  return (
    <AuthorImages key={JSON.stringify([userId, editId])} userId={userId}>
      {editId !== null ? (
        <EditExisting userId={userId} id={editId} />
      ) : (
        <Writer origin={section} userId={userId} />
      )}
    </AuthorImages>
  );
}

function EditExisting({ userId, id }: { userId: string | null; id: string }) {
  const [article, setArticle] = useState<ManagedDetail | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, retry] = useState(0);
  const valid = /^[a-zA-Z0-9_-]+$/.test(id);
  useEffect(() => {
    if (!userId || !valid) return;
    let active = true;
    setError(null);
    getManagedArticle(userId, id)
      .then((row) => {
        if (active) setArticle(row);
      })
      .catch((e) => {
        if (active) setError(e);
      });
    return () => {
      active = false;
    };
  }, [userId, id, valid, attempt]);

  const login = !userId || (error instanceof ApiError && error.status === 401);
  const trashed = article?.state === "trashed";
  if (login || !valid || error || trashed)
    return (
      <div className="ap-brand ap-state">
        <h2 role="alert">
          {login
            ? "请用发布这篇内容的账号登录"
            : trashed
              ? "请先在回收站恢复这篇内容"
              : error?.message || "编辑链接无效"}
        </h2>
        {login ? (
          <a
            className="ap-primary"
            href={
              userId
                ? "/login.html?next=profile&reauth=1"
                : "/login.html?next=profile"
            }
          >
            登录后前往个人主页
          </a>
        ) : (
          <>
            {error && (
              <button
                className="ap-secondary"
                onClick={() => retry((n) => n + 1)}
              >
                重试
              </button>
            )}
            <a
              className="ap-primary"
              href={trashed ? "/profile?tab=trash" : "/profile"}
            >
              {trashed ? "前往回收站" : "返回个人主页"}
            </a>
          </>
        )}
      </div>
    );
  if (!article)
    return (
      <div className="ap-state" role="status">
        正在读取原文…
      </div>
    );
  return <Writer origin={article.section} userId={userId} editing={article} />;
}

const textDraftLimit = 24000;
function textDraftError(body: string) {
  const size = body.trim().length;
  if (!size) return "请填写正文。";
  if (size > textDraftLimit) return "文字草稿含排版标记最多 24000 个字符。";
  return "";
}

// The operations desk owns the remote version, user permissions and media.
// Only the composition surface is shared with the personal writer.
export type EditorialSession = {
  initial: Draft;
  version: number;
  textOnly?: boolean;
  listLabel?: string;
  dirty: (draft: Draft) => boolean;
  save: (draft: Draft) => Promise<Pick<Draft, "title" | "summary">>;
  upload?: (file: File) => Promise<{ url: string }>;
  settings: (dirty: boolean, save: () => void, submit: () => void) => ReactNode;
  submit?: () => Promise<void>;
  close: () => void;
  viewport: () => HTMLDialogElement | null;
};

export function Writer({
  origin,
  userId,
  editing,
  editorial,
}: {
  origin: ArticleSection;
  userId: string | null;
  editing?: ManagedDetail;
  editorial?: EditorialSession;
}) {
  const site = useSite();
  const existing = !!(editing || editorial);
  const textOnly = !!editorial?.textOnly;
  const { articleRole } = useCloudUser();
  const readImage = useUploadReader();
  const [publicName, setPublicName] = useState<string | null>(
    editorial?.initial.author ?? editing?.author ?? null,
  );
  const [attempt, retry] = useState(0);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (userId === null || existing) return;
    let active = true;
    setPublicName(null);
    getMyProfile(userId)
      .then(({ profile }) => {
        if (active) setPublicName(profile.nickname);
      })
      .catch(() => {
        if (active) setPublicName("");
      });
    return () => {
      active = false;
    };
  }, [userId, attempt, existing]);
  const member =
    userId !== null
      ? { name: publicName, retry: () => retry((n) => n + 1) }
      : undefined;
  const [fields, setFields] = useState<Omit<Draft, "body">>(() => ({
    section: origin,
    tag: categories[origin][0],
    title: "",
    summary: "",
    cover: null,
    author: "AidaPass 玩家",
  }));
  const { section, title, summary, cover } = fields;
  const base = section === "literacy",
    name = base ? "基地" : "前线";
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [publishing, setPublishing] = useState(false),
    [saveDraft, setSaveDraft] = useState(false),
    [consent, confirm] = useState(false);
  const isPrivate = !!userId && fields.visibility === "private";
  const withdrawn = editing?.state === "draft";
  const mode = publicationMode(section, articleRole);
  const review = mode === "review" && !isPrivate && !saveDraft;
  const editorTitle = editorial
    ? "稿件预览"
    : withdrawn
      ? "编辑草稿"
      : (editing ? "编辑" : "写") + (base ? "帖子" : "资讯");
  const returnLabel = editorial
    ? "运营中心"
    : editing
      ? withdrawn
        ? "我的草稿"
        : inReview(editing)
          ? "我的发布"
          : "原文"
      : origin === "literacy"
        ? "玩家基地"
        : "前线资讯";
  const submitLabel = busy
    ? "提交中…"
    : review
      ? editing && inReview(editing)
        ? "重新送审"
        : "提交审核"
      : withdrawn
        ? saveDraft
          ? "保存草稿"
          : "重新发布"
        : editing
          ? "保存修改"
          : isPrivate
            ? "私密发布"
            : "发布到" + name;
  const [panel, setPanel] = useState<"outline" | "photos">("outline"),
    [rail, setRail] = useState(true);
  const [drawer, setDrawer] = useState(false),
    [preview, setPreview] = useState(true),
    [previewOpen, setPreviewOpen] = useState(false),
    [focus, setFocus] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null),
    [upload, setUpload] = useState<Upload | null>(null),
    [shortcuts, setShortcuts] = useState(false);
  const [paragraph, setParagraph] = useState(-1),
    [active, setActive] = useState<string[]>([]),
    [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  const [dropping, setDropping] = useState(false),
    [undoDelete, deleted] = useState(false);
  const compact = useScreen("(max-width: 1199px)"),
    mobile = useScreen("(max-width: 767px)");
  const titleRef = useRef<HTMLTextAreaElement>(null),
    editorRef = useRef<HTMLDivElement>(null),
    savedRange = useRef<Range | null>(null),
    file = useRef<HTMLInputElement>(null);
  const returnScroll = useRef(0);
  const hist = useBodyHistory(
    editorRef,
    () => {
      fig.clearSelection();
      savedRange.current = null;
      setBubble(null);
      fig.lastFigure.current = null;
    },
    textOnly,
  );
  const fig = useFigures(
    editorRef,
    hist.sync,
    (el) => openImage({ el, initial: imageFromElement(el) }),
    () => deleted(true),
  );
  const { body } = hist;
  const form: Draft = { ...fields, body, author: publicName || fields.author };
  const {
    excerpt,
    count,
    minutes,
    error: bodyError,
  } = useMemo(() => articleStats(body), [body]);
  const overLimit = textOnly
    ? body.trim().length > textDraftLimit
    : count > WORD_LIMIT;
  const photos = useMemo(() => parseImages(body), [body]);
  const view = {
    ...form,
    summary: summary.trim() || excerpt || (editorial ? title.trim() : ""),
  };
  const editSource = useMemo(
    () => (editing ? editSourceFor(editing) : undefined),
    [editing],
  );
  const drafts = useDrafts(
    origin,
    form,
    load,
    userId,
    editSource,
    editorial?.initial,
  );
  // A blank summary is meaningful for a job draft. Generate its excerpt
  // only for the preview, never as a side effect of opening or saving it.
  const manuscript = textOnly ? form : view;
  const unsaved = !!editorial?.dirty(manuscript);
  const viewport = () => editorial?.viewport() ?? window;
  const hasDrawer = !!drafts.drawerProps.mode;
  const visible = publishing || (!focus && preview);
  const modal = !!(popup || upload || shortcuts || hasDrawer || previewOpen);
  const update = (next: Partial<Draft>) => {
    setFields((old) => ({ ...old, ...next }));
    setError("");
  };
  function load(d: Draft) {
    const { body: text, updatedAt: _, ...data } = d;
    setFields(data);
    hist.reset(text);
    setPublishing(false);
    setPanel("outline");
    setDrawer(false);
    setPreviewOpen(false);
    setError("");
    confirm(false);
    deleted(false);
    setParagraph(-1);
    viewport().scrollTo({ top: 0, behavior: "instant" });
  }
  useLayoutEffect(() => {
    const el = editorRef.current!;
    if (!el.hasChildNodes()) {
      const p = document.createElement("p");
      p.append(document.createElement("br"));
      el.append(p);
      refreshPlaceholder(el);
    }
  }, []);
  useLayoutEffect(() => {
    const el = titleRef.current!;
    if (publishing) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement!);
    return () => observer.disconnect();
  }, [title, publishing]);
  useEffect(() => {
    if (!undoDelete) return;
    const t = setTimeout(() => deleted(false), 4200);
    return () => clearTimeout(t);
  }, [undoDelete]);
  useEffect(() => {
    if (editorial) {
      if (!busy && !unsaved) return;
      const protect = (event: BeforeUnloadEvent) => {
        event.preventDefault();
        event.returnValue = true;
      };
      window.addEventListener("beforeunload", protect);
      return () => window.removeEventListener("beforeunload", protect);
    }
    const guard = (e: Event) => {
      if (busy || !drafts.save()) e.preventDefault();
    };
    window.addEventListener("aidapass:leave-editor", guard);
    return () => window.removeEventListener("aidapass:leave-editor", guard);
  }, [drafts.save, busy, unsaved, editorial]);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      document.documentElement.style.setProperty(
        "--wc-keyboard",
        Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px",
      );
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--wc-keyboard");
    };
  }, []);
  function leave(home = false) {
    if (editorial) {
      if (
        !busy &&
        (!unsaved || window.confirm("当前修改还未保存，确定放弃并返回吗？"))
      )
        editorial.close();
      return;
    }
    if (busy || !drafts.save()) return;
    site.go(home ? "/" : editing ? articlePath(editing) : "/" + origin);
  }
  async function editManuscript(submit = false) {
    if (!editorial || busy) return;
    const issue = textOnly ? textDraftError(body) : bodyError;
    if (issue || !title.trim()) {
      setError(!title.trim() ? "请填写标题。" : issue);
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (submit) {
        if (!unsaved) await editorial.submit?.();
      } else if (unsaved) {
        const stored = await editorial.save(manuscript);
        // Don't reload the document or reset the selection/undo stack. An
        // empty summary keeps tracking the body when its preview matches.
        if (mounted.current)
          setFields((current) => ({
            ...current,
            title: current.title === title ? stored.title : current.title,
            summary:
              current.summary === summary &&
              (summary || stored.summary !== view.summary)
                ? stored.summary
                : current.summary,
          }));
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function save() {
    if (editorial) {
      void editManuscript();
      return;
    }
    if (!drafts.drawerProps.current && !title.trim() && !body.trim()) {
      site.notice("先写点内容再保存");
      return;
    }
    if (drafts.save())
      site.notice(editing ? "修改已暂存到本机" : "草稿已保存到本机");
  }
  function backup() {
    const url = URL.createObjectURL(
      new Blob([(title ? "# " + title + "\n\n" : "") + body], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      (title.trim() || "AidaPass 草稿").replace(/[\\/:*?"<>|]/g, "-") + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function importText(f: File) {
    if (existing) {
      setError("请在新建草稿时导入 Markdown。");
      return;
    }
    if (f.size > 128 * 1024) {
      setError("Markdown 文件太大，请拆成几篇导入。");
      return;
    }
    try {
      const raw = (await f.text())
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n");
      const head = /^#\s+([^\n]+)\n/.exec(raw);
      const imported = (head ? raw.slice(head[0].length) : raw).trim();
      if (!imported) {
        setError("没有找到可导入的正文。");
        return;
      }
      if (!drafts.newDraft()) return;
      setFields((o) => ({
        ...o,
        title: (head?.[1] || f.name.replace(/\.[^.]+$/, ""))
          .trim()
          .slice(0, 80),
      }));
      hist.reset(imported);
      setDrawer(false);
      site.notice("已导入为新草稿。外部图片请另行上传。");
    } catch {
      setError("无法读取文件，请使用 UTF-8 编码的 Markdown。");
    }
  }
  function nextStep() {
    fig.clearSelection();
    setBubble(null);
    fig.lastFigure.current = null;
    const current = hist.sync();
    if (userId && !title.trim()) {
      setError("请填写标题。");
      titleRef.current?.focus();
      return;
    }
    const issue = textOnly
      ? textDraftError(current)
      : current === projectBody
        ? "请先在作品模板中添加文字或图片。"
        : articleStats(current).error;
    if (userId && issue) {
      setError(issue);
      editorRef.current?.focus();
      return;
    }
    if (!drafts.save({ ...form, body: current })) return;
    returnScroll.current = editorial?.viewport()?.scrollTop ?? window.scrollY;
    setPublishing(true);
    setDrawer(false);
    setError("");
    viewport().scrollTo({ top: 0, behavior: "instant" });
  }
  function back() {
    setPublishing(false);
    confirm(false);
    setError("");
    requestAnimationFrame(() => {
      restoreSelection();
      viewport().scrollTo({ top: returnScroll.current, behavior: "instant" });
    });
  }
  async function publish() {
    if (editorial) return;
    if (busy || !consent || !member?.name || !userId || mode === "blocked")
      return;
    if (bodyError || !title.trim()) {
      back();
      return;
    }
    if (!drafts.save()) return;
    const payload = {
      section,
      title: title.trim(),
      body,
      tag: form.tag,
      summary: view.summary,
      cover,
      visibility: form.visibility ?? "public",
      commentsEnabled: form.commentsEnabled !== false,
      consent: true,
    };
    setBusy(true);
    setError("");
    try {
      if (!mounted.current) return;
      if (editing) {
        const row = await changeManagedArticle(userId, editing.id, {
          ...payload,
          action: "edit",
          version: editing.version,
          publish: !(withdrawn && saveDraft),
        });
        drafts.removePublished();
        if (!mounted.current) return;
        site.notice(
          row.state === "pending"
            ? row.hasPublishedVersion
              ? "修改已送审，原版继续公开"
              : "已提交审核"
            : row.state === "draft"
              ? "草稿已保存"
              : withdrawn
                ? "已重新发布"
                : "修改已保存",
        );
        site.go(articlePath(row));
        return;
      }
      const request = {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          idempotencyKey: drafts.requestKey(JSON.stringify(payload)),
        }),
      };
      const row = await memberApi<ManagedDetail>(userId, "/articles", request);
      drafts.removePublished();
      if (!mounted.current) return;
      site.notice(
        row.state === "pending"
          ? "已提交审核"
          : row.state === "private"
            ? "已发布，仅自己可见"
            : "已发布到" + name,
      );
      site.go(articlePath(row));
    } catch (e) {
      setError(
        editing && e instanceof ApiError && e.status === 409
          ? "原文已更新。请先导出这次修改，再刷新页面查看最新版本。"
          : (e as Error).message,
      );
      setBusy(false);
    }
  }
  function saveSelection() {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const container =
      range.commonAncestorContainer instanceof Element
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    if (container?.closest("[data-img]")) return;
    if (el.contains(range.commonAncestorContainer))
      savedRange.current = range.cloneRange();
  }

  function restoreSelection() {
    const el = editorRef.current;
    const range = savedRange.current;
    if (!el || !range || !el.contains(range.commonAncestorContainer))
      return false;
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    el.focus({ preventScroll: true });
    return true;
  }

  function placeCaret(node: Node) {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function rangeAtCursor() {
    const el = editorRef.current!;
    const sel = getSelection();
    if (
      sel?.rangeCount &&
      el.contains(sel.anchorNode) &&
      el.contains(sel.focusNode)
    )
      return sel.getRangeAt(0);
    if (restoreSelection()) return getSelection()!.getRangeAt(0);
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    return range;
  }
  function focusAfter(el: Node) {
    const r = document.createRange();
    r.setStartAfter(el);
    r.collapse(true);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    savedRange.current = r;
  }
  function insertBlock(nodes: HTMLElement[], range: Range) {
    const el = editorRef.current!;
    const anchor = fig.topLevelBlock(range.startContainer);
    const p = document.createElement("p");
    p.append(document.createElement("br"));
    if (
      anchor &&
      /^(P|DIV)$/.test(anchor.tagName) &&
      !anchor.dataset.gallery &&
      anchor.contains(range.endContainer)
    ) {
      const right = range.cloneRange();
      right.collapse(false);
      right.setEndAfter(anchor.lastChild ?? anchor);
      if (anchor.lastChild) {
        const tail = right.extractContents();
        if (tail.textContent || tail.querySelector("[data-img]"))
          p.replaceChildren(tail);
      }
      anchor.after(...nodes, p);
      if (!anchor.textContent && !anchor.querySelector("[data-img]"))
        anchor.remove();
    } else if (anchor && anchor.nodeType === Node.ELEMENT_NODE)
      anchor.after(...nodes, p);
    else {
      const frag = document.createDocumentFragment();
      frag.append(...nodes, p);
      range.collapse(false);
      range.insertNode(frag);
    }
    placeCaret(p);
  }
  function insertPhotos(images: ArticleImage[], group: boolean) {
    const edit = upload?.el;
    setUpload(null);
    if (!images.length) return;
    if (upload?.cover) {
      update({ cover: images[0].src });
      return;
    }
    const root = editorRef.current!;
    root.focus({ preventScroll: true });
    let selected: HTMLElement;
    if (edit && root.contains(edit)) {
      selected = createImageNode(
        images[0],
        document,
        edit.tagName === "FIGURE",
        readImage,
      );
      edit.replaceWith(selected);
      if (cover === edit.dataset.src && edit.dataset.src !== images[0].src)
        update({ cover: images[0].src });
    } else {
      restoreSelection();
      const range = rangeAtCursor();
      const anchor = fig.topLevelBlock(range.startContainer);
      const inline =
        images.length === 1 &&
        images[0].attrs.wrap !== "center" &&
        !!anchor?.textContent &&
        /^(P|DIV)$/.test(anchor.tagName) &&
        !anchor.dataset.gallery;
      const nodes = images.map((im) =>
        createImageNode(im, document, !inline, readImage),
      );
      selected = nodes[0];
      if (inline) {
        range.collapse(false);
        range.insertNode(selected);
        focusAfter(selected);
      } else if (group && images.length > 1) {
        const gallery = document.createElement("div");
        gallery.className = "ap-article-gallery";
        gallery.dataset.gallery = "1";
        gallery.contentEditable = "false";
        gallery.append(...nodes);
        insertBlock([gallery], range);
      } else insertBlock(nodes, range);
    }
    hist.sync();
    fig.selectImage(selected);
    requestAnimationFrame(() => {
      if (selected.isConnected) {
        const rect = selected.getBoundingClientRect();
        if (rect.top < 130 || rect.top > innerHeight - 160)
          selected.scrollIntoView({ block: "center", behavior: "instant" });
        fig.updateSelectedRect();
      }
    });
  }
  function openImage(info: Upload) {
    if (editorial && !editorial.upload) {
      setError("文字草稿仅支持文字排版，不能上传图片。");
      return;
    }
    if (!userId) {
      setError("登录后才能上传图片。");
      return;
    }
    setUpload(info);
  }
  function addFiles(files: File[]) {
    saveSelection();
    setDropping(false);
    setDrawer(false);
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length) openImage({ files: images });
    else if (files[0] && /\.(md|markdown)$/i.test(files[0].name))
      void importText(files[0]);
    else setError("请拖入图片或 Markdown 文件。");
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropping(false);
    if (!e.dataTransfer.files.length) return;
    const r = pointerRange(e.clientX, e.clientY);
    if (r && editorRef.current?.contains(r.startContainer)) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(r);
    }
    addFiles(Array.from(e.dataTransfer.files));
  }
  function paste(e: React.ClipboardEvent) {
    e.preventDefault();
    if (e.clipboardData.files.length) {
      addFiles(Array.from(e.clipboardData.files));
      return;
    }
    const text = e.clipboardData.getData("text/plain");
    if (text) document.execCommand("insertText", false, text);
    hist.sync();
  }
  function finishInline(text: string, value: string) {
    if (!popup) return;
    setPopup(null);
    restoreSelection();
    const r = rangeAtCursor();
    if (popup.type === "pre") {
      const pre = document.createElement("pre"),
        code = document.createElement("code");
      pre.dataset.lang = value;
      code.textContent = text;
      pre.append(code);
      if (popup.node) popup.node.replaceWith(pre);
      else {
        r.deleteContents();
        insertBlock([pre], r);
      }
    } else {
      const anchor = document.createElement("a");
      const link = safeArticleHref(value);
      if (link) anchor.setAttribute("href", link);
      anchor.textContent = text;
      const result = link ? anchor : document.createTextNode(text);
      if (popup.node) popup.node.replaceWith(result);
      else {
        r.deleteContents();
        r.insertNode(result);
      }
      focusAfter(result);
    }
    hist.sync();
  }
  function run(cmd: Command) {
    if (busy) return;
    setBubble(null);
    deleted(false);
    if (cmd === "undo" || cmd === "redo") {
      hist[cmd]();
      return;
    }
    if (cmd === "focus") {
      setFocus(!focus);
      return;
    }
    if (cmd === "shortcuts") {
      setShortcuts(true);
      return;
    }
    if (cmd === "import") {
      file.current?.click();
      return;
    }
    if (cmd === "export") {
      backup();
      return;
    }
    saveSelection();
    fig.clearSelection();
    setError("");
    if (cmd === "photo") {
      openImage({});
      return;
    }
    const el = editorRef.current!;
    el.focus({ preventScroll: true });
    restoreSelection();
    const range = rangeAtCursor();
    const selected = range.toString();
    const parent =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    if (cmd === "link" || cmd === "pre") {
      const node = parent?.closest<HTMLElement>(cmd === "link" ? "a" : "pre");
      if (
        !node &&
        fig.topLevelBlock(range.startContainer) !==
          fig.topLevelBlock(range.endContainer)
      ) {
        setError("请选择同一段中的文字。");
        return;
      }
      setPopup({
        type: cmd,
        text: node?.textContent || selected,
        value: node?.getAttribute("href") || node?.dataset.lang || "",
        node,
      });
      return;
    }
    if (cmd === "code") {
      const existing = parent?.closest("code");
      if (existing && !existing.closest("pre")) {
        existing.replaceWith(...existing.childNodes);
      } else if (
        selected &&
        !parent?.closest("pre") &&
        fig.topLevelBlock(range.startContainer) ===
          fig.topLevelBlock(range.endContainer)
      ) {
        const code = document.createElement("code");
        code.textContent = selected;
        range.deleteContents();
        range.insertNode(code);
        focusAfter(code);
      } else {
        setError("请先选中一段要标为行内代码的文字。");
        return;
      }
    } else {
      document.execCommand("defaultParagraphSeparator", false, "p");
      if (["p", "h2", "h3", "quote"].includes(cmd)) {
        const format = cmd === "quote" ? "blockquote" : cmd;
        const prev = fig.topLevelBlock(range.startContainer);
        const to = parent?.closest(format) ? "p" : format;
        if (
          prev &&
          prev === fig.topLevelBlock(range.endContainer) &&
          /^(P|H2|H3|BLOCKQUOTE)$/.test(prev.tagName) &&
          prev.querySelector("[data-img]")
        ) {
          const block = document.createElement(to);
          block.append(...prev.childNodes);
          prev.replaceWith(block);
          placeCaret(block);
        } else document.execCommand("formatBlock", false, to);
      } else if (cmd === "removeFormat") {
        document.execCommand("removeFormat");
        document.execCommand("unlink");
        document.execCommand("formatBlock", false, "p");
      } else document.execCommand(cmd);
    }
    hist.sync();
  }
  useEffect(() => {
    const selection = () => {
      const root = editorRef.current,
        sel = getSelection();
      if (
        !root ||
        !sel?.rangeCount ||
        !root.contains(sel.anchorNode) ||
        !root.contains(sel.focusNode) ||
        publishing ||
        modal
      ) {
        setBubble(null);
        return;
      }
      const r = sel.getRangeAt(0);
      const node =
        r.startContainer instanceof Element
          ? r.startContainer
          : r.startContainer.parentElement;
      if (node?.closest("[data-img]")) return;
      saveSelection();
      const block = fig.topLevelBlock(sel.focusNode);
      const idx = block ? Array.from(root.children).indexOf(block) : 0;
      setParagraph(Math.max(0, idx));
      const current = [
        "bold",
        "italic",
        "insertUnorderedList",
        "insertOrderedList",
      ].filter((k) => document.queryCommandState(k));
      for (const [key, selector] of Object.entries({
        link: "a",
        code: "code",
        pre: "pre",
        quote: "blockquote",
        h2: "h2",
        h3: "h3",
      }))
        if (node?.closest(selector)) current.push(key);
      setActive((old) => (old.join() === current.join() ? old : current));
      if (
        sel.isCollapsed ||
        mobile ||
        !sel.toString().trim() ||
        r.cloneContents().querySelector("[data-img]")
      ) {
        setBubble(null);
        return;
      }
      const b = r.getBoundingClientRect();
      setBubble(
        b.bottom < 130 || b.top > innerHeight
          ? null
          : {
              x: Math.max(
                110,
                Math.min(innerWidth - 110, b.left + b.width / 2),
              ),
              y: b.top > 196 ? b.top - 53 : b.bottom + 9,
            },
      );
    };
    const hide = () => setBubble(null);
    document.addEventListener("selectionchange", selection);
    window.addEventListener("scroll", hide, !!editorial);
    return () => {
      document.removeEventListener("selectionchange", selection);
      window.removeEventListener("scroll", hide, !!editorial);
    };
  }, [mobile, publishing, modal]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal || busy || e.isComposing || e.keyCode === 229) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
        return;
      }
      if (
        editorial &&
        e.key === "Escape" &&
        !focus &&
        !drawer &&
        !bubble &&
        !fig.selectedImage
      ) {
        e.preventDefault();
        if (publishing) back();
        else leave();
        return;
      }
      if (publishing) return;
      if (e.key === "Escape") {
        fig.clearSelection();
        setFocus(false);
        setDrawer(false);
        setBubble(null);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (fig.selectedImage && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        fig.deleteSelectedImage();
        return;
      }
      if (!mod || e.altKey) return;
      const action = (
        {
          z: e.shiftKey ? "redo" : "undo",
          y: "redo",
          b: "bold",
          i: "italic",
          k: "link",
        } as Record<string, Command>
      )[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        run(action);
      }
    }
    const nativeHistory = (e: InputEvent) => {
      if (
        !modal &&
        !publishing &&
        (e.inputType === "historyUndo" || e.inputType === "historyRedo")
      ) {
        e.preventDefault();
        run(e.inputType === "historyUndo" ? "undo" : "redo");
      }
    };
    const root = editorRef.current!;
    root.addEventListener("beforeinput", nativeHistory);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      root.removeEventListener("beforeinput", nativeHistory);
    };
  });
  function jump(el?: HTMLElement | null) {
    if (!el) return;
    setDrawer(false);
    el.scrollIntoView({ block: "center", behavior: "instant" });
    if (el.dataset.img) {
      fig.selectImage(el);
      return;
    }
    if (el === titleRef.current) {
      el.focus({ preventScroll: true });
      return;
    }
    editorRef.current?.focus({ preventScroll: true });
    placeCaret(el);
  }
  const headings = useMemo(
    () =>
      Array.from(editorRef.current?.children ?? [])
        .map((el, i) => ({ el: el as HTMLElement, title: el.textContent, i }))
        .filter((x) => /^H[23]$/.test(x.el.tagName) && x.title),
    [body],
  );
  const currentHeading = headings.filter((h) => h.i <= paragraph).at(-1);
  const showRail = !focus && !publishing && (!compact ? rail : drawer);
  function togglePreview() {
    if (compact) {
      setPreviewOpen(true);
      return;
    }
    if (focus) {
      setFocus(false);
      setPreview(true);
    } else setPreview(!preview);
  }
  const saving = (
    <span
      className={"wc-row write-save" + (drafts.failed ? " failed" : "")}
      role="status"
    >
      {drafts.failed ? (
        <CloudOff size={16} />
      ) : (
        !unsaved && <CheckCheck size={16} />
      )}{" "}
      {editorial
        ? busy
          ? "处理中…"
          : unsaved
            ? "有未保存的修改"
            : "已保存 v" + editorial.version
        : drafts.status}
    </span>
  );
  const tools = (
    <ComposerTools
      canImport={!existing}
      textOnly={textOnly}
      run={run}
      active={active}
      canUndo={hist.canUndo}
      canRedo={hist.canRedo}
      focus={focus}
      bubble={modal || publishing ? null : bubble}
    />
  );
  return (
    <div
      inert={!!editorial && busy}
      className={
        "ap-brand write-page" +
        (publishing ? " is-publish" : "") +
        (showRail ? " has-rail" : "") +
        (!compact && visible ? " has-preview" : "") +
        (focus ? " is-focus" : "")
      }
    >
      <div className="wc-bar">
        <div className="wc-accent" />
        <header className="wc-row wc-header">
          <button
            className="wc-brand"
            aria-label={editorial ? "返回 AI 运营中心" : "暂存到本机并返回首页"}
            onClick={() => leave(true)}
          >
            <BrandMark interactive={false} />
          </button>
          <i />
          <button
            className="write-back"
            aria-label={
              publishing ? "返回编辑" : editorial ? "返回运营中心" : "暂存离开"
            }
            title={
              publishing
                ? "返回编辑"
                : editorial
                  ? "返回运营中心"
                  : "暂存到本机并返回" + returnLabel
            }
            disabled={busy}
            onClick={() => (publishing ? back() : leave())}
          >
            <ChevronLeft size={18} />
            <span>{publishing ? "返回编辑" : returnLabel}</span>
          </button>
          {!publishing && (
            <>
              <span className="wc-slash">/</span>
              <b>{editorTitle}</b>
            </>
          )}
          {!publishing && !showRail && (
            <button
              className="wc-side-open"
              aria-label="展开写作工具"
              onClick={() => {
                setFocus(false);
                compact ? setDrawer(true) : setRail(true);
              }}
            >
              <PanelLeftOpen size={17} />
            </button>
          )}
          <div className="wc-spacer" />
          {!mobile && saving}
          {!publishing && (
            <button
              className="wc-mobile-undo"
              title="撤销"
              aria-label="撤销"
              disabled={!hist.canUndo}
              onClick={() => run("undo")}
            >
              <Undo2 size={18} />
            </button>
          )}
          {!publishing && !mobile && !editorial && (
            <button
              className="wc-history"
              title="历史版本"
              onClick={drafts.openHistory}
            >
              <History size={17} />
              <span>历史版本</span>
            </button>
          )}
          {(!publishing || compact) && (
            <button
              className="write-preview-toggle"
              aria-pressed={compact ? previewOpen : visible}
              onClick={togglePreview}
            >
              {compact ? <Eye size={17} /> : <PanelRight size={17} />}预览
            </button>
          )}
          {editorial && !publishing && (
            <button
              className="wc-btn"
              disabled={!unsaved || busy}
              onClick={save}
            >
              保存草稿
            </button>
          )}
          {publishing && member && !compact && !editorial && (
            <button
              className="wc-btn prime"
              disabled={busy || !consent || !member.name || mode === "blocked"}
              onClick={publish}
            >
              {submitLabel}
              <ArrowUpRight size={17} />
            </button>
          )}
          {!publishing && (
            <button className="wc-btn prime wc-next" onClick={nextStep}>
              {editorial ? "稿件设置" : userId ? "发布设置" : "登录投稿"}
              <ArrowRight size={16} />
            </button>
          )}
        </header>
        {mobile && !publishing && (
          <div className="wc-row wc-sub">
            <button
              onClick={() => {
                setFocus(false);
                setDrawer(true);
              }}
            >
              <ListTree size={15} />
              <span>
                {currentHeading?.title ||
                  (editorial
                    ? "文章大纲"
                    : editing
                      ? "大纲与历史"
                      : "大纲与草稿")}
              </span>
              <ChevronDown size={14} />
            </button>
            {saving}
          </div>
        )}
        {(drafts.failed || error) && (
          <div className="write-error" role="alert">
            {drafts.failed ? (
              <>
                <span>未能保存，请保留本页并导出备份。</span>
                <button onClick={() => save()}>重试</button>
                <button onClick={backup}>导出</button>
              </>
            ) : (
              <>
                {error}
                {(editorial || (editing && publishing)) && (
                  <button onClick={backup}>导出备份</button>
                )}
                <button aria-label="关闭提示" onClick={() => setError("")}>
                  <X size={17} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <input
        type="file"
        hidden
        ref={file}
        aria-label="选择 Markdown 文件"
        accept=".md,.markdown,text/markdown"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importText(f);
        }}
      />
      <div className="write-shell">
        {showRail && (
          <>
            {compact && (
              <button
                className="wc-shade"
                aria-label="收起侧栏"
                onClick={() => setDrawer(false)}
              />
            )}
            <aside className="write-rail" aria-label="写作工具">
              <div className="wc-row wc-new">
                {editorial ? (
                  <b>写作工具</b>
                ) : editSource ? (
                  <button
                    disabled={!drafts.canRestore}
                    onClick={() => {
                      if (drafts.drawerProps.restore(editSource))
                        site.notice("已恢复原文，之前的修改保留在历史版本中");
                    }}
                  >
                    <Undo2 size={17} />
                    恢复原文
                  </button>
                ) : (
                  <button onClick={() => drafts.newDraft()}>
                    <Plus size={17} />
                    新建草稿
                  </button>
                )}
                <button
                  aria-label="收起侧栏"
                  onClick={() => (compact ? setDrawer(false) : setRail(false))}
                >
                  <PanelLeftClose size={17} />
                </button>
              </div>
              {!existing && (
                <button
                  className="write-rail-btn"
                  onClick={() => {
                    setDrawer(false);
                    drafts.openDrafts();
                  }}
                >
                  <Files size={17} />
                  草稿箱<small>{drafts.count}</small>
                </button>
              )}
              {editorial && (
                <button className="write-rail-btn" onClick={() => leave()}>
                  <Files size={17} />
                  返回稿件列表
                </button>
              )}
              <button
                className="write-rail-btn"
                disabled={textOnly}
                title={textOnly ? "文字草稿不支持上传图片" : undefined}
                aria-pressed={panel === "photos"}
                onClick={() =>
                  setPanel(panel === "photos" ? "outline" : "photos")
                }
              >
                <Images size={17} />
                本文图片<small>{photos.length}</small>
              </button>
              {mobile && !editorial && (
                <button
                  className="write-rail-btn"
                  onClick={() => {
                    setDrawer(false);
                    drafts.openHistory();
                  }}
                >
                  <History size={17} />
                  历史版本
                </button>
              )}
              <div className="wc-rail-body">
                {panel === "photos" ? (
                  <>
                    <div className="wc-rail-label">
                      <button onClick={() => setPanel("outline")}>
                        <ListTree size={15} />
                        返回大纲
                      </button>
                    </div>
                    <div className="wc-photos">
                      {photos.map((item, i) => (
                        <button
                          key={i}
                          title={item.alt || "查看正文图 " + (i + 1)}
                          onClick={() =>
                            jump(
                              editorRef.current?.querySelectorAll<HTMLElement>(
                                "[data-img]",
                              )[i],
                            )
                          }
                        >
                          <UploadImage
                            src={item.src}
                            alt={item.alt || "正文图 " + (i + 1)}
                          />
                        </button>
                      ))}
                      <button
                        aria-label="插入图片"
                        onClick={() => {
                          setDrawer(false);
                          run("photo");
                        }}
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="wc-rail-label">文章大纲</div>
                    <button
                      className="wc-heading"
                      aria-current={!currentHeading ? "location" : undefined}
                      onClick={() => {
                        setDrawer(false);
                        viewport().scrollTo({ top: 0, behavior: "instant" });
                        titleRef.current?.focus({ preventScroll: true });
                        setParagraph(-1);
                      }}
                    >
                      文章开头
                    </button>
                    {headings.map((h) => (
                      <button
                        key={h.i}
                        className={"wc-heading " + h.el.tagName}
                        aria-current={
                          currentHeading === h ? "location" : undefined
                        }
                        onClick={() => jump(h.el)}
                      >
                        {h.title}
                      </button>
                    ))}
                  </>
                )}
              </div>
              <div className="wc-rail-end">
                {!existing && (
                  <button onClick={() => run("import")}>
                    <FileUp size={16} />
                    导入 Markdown
                  </button>
                )}
                <button disabled={!body && !title} onClick={backup}>
                  <FileDown size={16} />
                  导出 Markdown
                </button>
              </div>
            </aside>
          </>
        )}
        <div className="write-canvas">
          <div className="wc-work" hidden={publishing}>
            {tools}
            <div
              className={"wc-paper" + (dropping ? " is-dropping" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                if (!textOnly && e.dataTransfer.types.includes("Files"))
                  setDropping(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                  setDropping(false);
              }}
              onDrop={onDrop}
            >
              <textarea
                className="write-title"
                ref={titleRef}
                placeholder={base ? "给帖子起个标题" : "输入资讯标题"}
                aria-label="文章标题"
                value={title}
                rows={1}
                maxLength={80}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    editorRef.current?.focus();
                  }
                }}
                onChange={(e) => update({ title: e.target.value })}
              />
              <div
                ref={editorRef}
                className="write-body"
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="文章正文"
                aria-multiline="true"
                data-placeholder={
                  base ? "写下你的想法…" : "从最值得关注的新消息开始…"
                }
                onFocus={() =>
                  document.execCommand("defaultParagraphSeparator", false, "p")
                }
                onInput={(e) => {
                  const type = (e.nativeEvent as InputEvent).inputType;
                  deleted(false);
                  if (error) setError("");
                  hist.sync(
                    type === "insertText" || type === "insertCompositionText"
                      ? "typing"
                      : type?.startsWith("delete")
                        ? "deleting"
                        : "command",
                  );
                }}
                onClick={(e) => {
                  const target = (e.target as Element).closest<HTMLElement>(
                    "[data-img]",
                  );
                  if (target) fig.selectImage(target);
                }}
                onBlur={() => hist.sync()}
                onPaste={paste}
                onPointerDown={fig.startImageDrag}
                onDragStart={(e) => {
                  if ((e.target as Element).closest("[data-img]"))
                    e.preventDefault();
                }}
              />
              {dropping && (
                <div className="wc-drop">
                  {!userId
                    ? "可导入 Markdown，上传图片需登录"
                    : existing
                      ? "松开以插入图片"
                      : "松开以插入图片或导入 Markdown"}
                </div>
              )}
            </div>
            <div className="write-foot">
              <span className={"write-count" + (overLimit ? " over" : "")}>
                {count} 字
                {!textOnly && count > 10000
                  ? " / 12000"
                  : count
                    ? "　·　约 " + minutes + " 分钟读完"
                    : ""}
              </span>
              <button className="wc-shortcuts" onClick={() => run("shortcuts")}>
                <Keyboard size={17} />
                快捷键
              </button>
            </div>
          </div>
          {publishing && (
            <div inert={busy}>
              <PublishPanel
                textOnly={textOnly}
                editorial={editorial?.settings(
                  unsaved,
                  save,
                  () => void editManuscript(true),
                )}
                draft={form}
                member={member}
                articleRole={articleRole}
                hasPublishedVersion={editing && hasPublicCopy(editing)}
                reviewNote={editing?.reviewNote}
                onExport={backup}
                saveDraft={saveDraft}
                setSaveDraft={withdrawn ? setSaveDraft : undefined}
                submitLabel={submitLabel}
                change={update}
                excerpt={excerpt || title.trim()}
                consent={consent}
                confirm={confirm}
                busy={busy}
                onCover={(src) =>
                  openImage({
                    cover: true,
                    initial: src
                      ? parseImages(
                          buildImageMarker(src, "", {
                            wrap: "center",
                            ratio: "16:9",
                            width: 100,
                          }),
                        )[0]
                      : undefined,
                  })
                }
                onSubmit={publish}
              />
            </div>
          )}
        </div>
        {(compact || visible) && (
          <ArticlePreview
            {...view}
            byline={textOnly ? "文字草稿" : editorial ? "前线采编" : undefined}
            listLabel={editorial?.listLabel}
            compact={compact}
            publish={publishing}
            minutes={minutes}
            count={count}
            open={previewOpen}
            onClose={() => {
              if (compact) setPreviewOpen(false);
              else if (!publishing) setPreview(false);
            }}
            paragraph={paragraph}
            focusIndex={
              fig.selectedImage?.index ??
              (previewOpen ? fig.lastFigure.current : null)
            }
          />
        )}
      </div>
      {!modal && !publishing && fig.controls}
      {undoDelete && !publishing && (
        <div className="wc-undo" role="status">
          已删除图片 <button onClick={() => run("undo")}>撤销</button>
        </div>
      )}
      {userId && upload && (!editorial || editorial.upload) && (
        <ImageDialog
          userId={userId}
          uploadImage={editorial?.upload}
          files={upload.files}
          initial={upload.initial}
          galleryItem={!!upload.el?.closest("[data-gallery]")}
          cover={upload.cover}
          onConfirm={insertPhotos}
          onClose={() => setUpload(null)}
        />
      )}
      {popup?.type === "link" && (
        <LinkDialog
          text={popup.text}
          url={popup.value}
          done={finishInline}
          close={() => setPopup(null)}
        />
      )}
      {popup?.type === "pre" && (
        <CodeDialog
          text={popup.text}
          language={popup.value}
          done={finishInline}
          close={() => setPopup(null)}
        />
      )}
      {shortcuts && <ShortcutDialog close={() => setShortcuts(false)} />}
      {!editorial && <DraftDrawer {...drafts.drawerProps} />}
    </div>
  );
}
