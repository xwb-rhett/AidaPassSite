import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArchiveRestore,
  Ellipsis,
  Eye,
  FilePenLine,
  Link2,
  LockKeyhole,
  MessageCircle,
  MessageCircleOff,
  PencilLine,
  Pin,
  PinOff,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useSite } from "../../App";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { hasPublicCopy, inReview, publicationMode } from "./articlePolicy";
import { ApiError } from "../../shared/api/api";
import {
  changeManagedArticle,
  deleteManagedArticle,
  updateProfile,
  type ManagedArticle,
  type ManagedDetail,
  type ArticleChange,
} from "../../shared/api/profile";
import "./articleMenu.css";

type Props = {
  item: ManagedArticle;
  userId: string;
  pinned: boolean;
  onChanged: (result?: ManagedDetail | null) => void | Promise<void>;
};
type Action = Exclude<ArticleChange["action"], "edit"> | "pin" | "purge";
const states = {
  published: "公开",
  pending: "审核中",
  rejected: "已退回",
  private: "仅自己可见",
  draft: "已撤回",
  trashed: "回收站",
};
function choices(item: ManagedArticle, pinned: boolean, review: boolean) {
  const isPublic = hasPublicCopy(item);
  const privateDraft = item.visibility === "private";
  const reviewMessage = item.hasPublishedVersion
    ? "审核通过后替换公开版本，审核期间原版仍可见。"
    : "审核通过后公开。可在「我的发布」查看进度。";
  return {
    private: {
      label: "设为仅自己可见",
      message:
        "这篇内容及评论将从栏目和公开主页隐藏。其他公开稿件共用的图片仍可见，已下载或缓存的副本无法收回。",
      done: "已设为仅自己可见",
    },
    public: {
      label: review ? "提交公开审核" : "设为公开",
      message: review
        ? reviewMessage
        : "所有人将可以从栏目或原链接查看这篇内容及已有评论。",
      done: "已设为公开",
    },
    pin: {
      label: pinned ? "取消代表作" : "设为代表作",
      message: "",
      done: pinned ? "已取消代表作" : "已设为代表作",
    },
    withdraw: {
      label: "撤回至草稿",
      message: item.hasPublishedVersion
        ? "原公开版本将一起撤下。最新稿件保存在「我的主页 → 草稿」，访客无法再打开原链接。"
        : "撤回后，请在「我的主页 → 草稿」中继续编辑。重新发布前，访客无法打开这篇内容。",
      done: "已撤回至草稿",
    },
    comments: {
      label: item.commentsEnabled ? "关闭评论" : "开启评论",
      message: "",
      done: item.commentsEnabled ? "已关闭新评论，已有评论保留" : "已开启评论",
    },
    republish: {
      label: review && !privateDraft ? "重新送审" : "重新发布",
      message: privateDraft
        ? "重新发布后仍仅自己可见。"
        : review
          ? reviewMessage
          : "重新发布后，所有人都能查看这篇内容和已有评论。",
      done: privateDraft ? "已重新发布，仅自己可见" : "已重新发布",
    },
    trash: {
      label: "移入回收站",
      message:
        (isPublic ? "原链接将无法访问。" : "") +
        "你可以在「我的主页 → 回收站」中恢复这篇内容和评论。",
      done: "已移入回收站",
    },
    restore: {
      label:
        review && item.previousState === "published" ? "恢复并送审" : "恢复",
      message:
        item.previousState === "published"
          ? review
            ? reviewMessage
            : "恢复后，这篇内容和已有评论将重新公开。"
          : item.previousState === "draft"
            ? "将恢复到已撤回的草稿，访客不可见。"
            : "恢复后仍仅自己可见。",
      done: "已恢复",
    },
    purge: {
      label: "永久删除",
      message: "这篇内容和全部评论会被永久删除，无法恢复。",
      done: "已永久删除",
    },
  };
}

export function ArticleMenu(props: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [host, setHost] = useState<Element | null>(null);
  const { articleRole } = useCloudUser();
  if (publicationMode(props.item.section, articleRole) === "blocked")
    return null;
  const label = props.item.section === "news" ? "管理资讯" : "管理帖子";
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="am-trigger"
        aria-label={label + "「" + props.item.title + "」"}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={!!host}
        onClick={(e) =>
          setHost(e.currentTarget.closest(".ap-brand") || document.body)
        }
      >
        <Ellipsis size={21} aria-hidden />
      </button>
      {host &&
        createPortal(
          <Actions
            {...props}
            anchor={trigger.current!}
            close={() => setHost(null)}
          />,
          host,
        )}
    </>
  );
}

function Actions({
  item,
  userId,
  pinned,
  onChanged,
  anchor,
  close,
}: Props & { anchor: HTMLButtonElement; close: () => void }) {
  const { go, notice } = useSite();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, confirm] = useState<Action>();
  const [manual, showLink] = useState("");
  const [busy, working] = useState(false);
  const [error, fail] = useState("");
  const [stale, setStale] = useState(false);
  const { articleRole } = useCloudUser();
  const mode = publicationMode(item.section, articleRole);
  // A profile refresh must never retarget a confirmation to a new revision.
  const [opened] = useState({ id: item.id, version: item.version, mode });
  const changed =
    opened.id !== item.id ||
    opened.version !== item.version ||
    opened.mode !== mode;
  const actions = choices(item, pinned, mode === "review");
  const isPublic = item.state === "published";
  const isTrash = item.state === "trashed";
  const isDraft = item.state === "draft";
  const id = encodeURIComponent(item.id);
  const url = "/" + item.section + "/" + id;
  const edit = "/write/" + item.section + "?edit=" + id;

  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    function place() {
      if (window.innerWidth <= 640) {
        panel.style.removeProperty("top");
        panel.style.removeProperty("left");
        return;
      }
      const r = anchor.getBoundingClientRect();
      panel.style.left =
        Math.max(
          12,
          Math.min(
            innerWidth - panel.offsetWidth - 12,
            r.right - panel.offsetWidth,
          ),
        ) + "px";
      const y =
        r.bottom + 5 + panel.offsetHeight <= innerHeight - 12
          ? r.bottom + 5
          : r.top - 5 - panel.offsetHeight;
      panel.style.top =
        Math.max(
          12,
          Math.min(y < 12 ? r.top : y, innerHeight - panel.offsetHeight - 12),
        ) + "px";
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    window.addEventListener("resize", place);
    panel
      .querySelector<HTMLElement>(
        ".am-cancel, .am-options button, .am-link-input",
      )
      ?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor, step, manual, stale, changed]);

  async function apply(action: Action) {
    if (busy || changed || stale) return;
    working(true);
    fail("");
    let result: ManagedDetail | null | undefined;
    try {
      if (action === "pin")
        await updateProfile(userId, { pinnedId: pinned ? null : item.id });
      else if (action === "purge") {
        await deleteManagedArticle(userId, item.id, item.version);
        result = null;
      } else
        result = await changeManagedArticle(
          userId,
          item.id,
          action === "comments"
            ? {
                action,
                version: item.version,
                commentsEnabled: !item.commentsEnabled,
              }
            : { action, version: item.version },
        );
    } catch (e) {
      working(false);
      if (e instanceof ApiError && (e.status === 409 || e.status === 404))
        setStale(true);
      fail((e as Error).message);
      return;
    }
    if (!dialog.current?.isConnected) return;
    close();
    notice(
      result?.state === "pending"
        ? "已提交审核，可在「我的发布」查看进度"
        : actions[action].done,
    );
    await onChanged(result);
  }
  function choose(action: Action) {
    if (busy) return;
    fail("");
    if (actions[action].message) confirm(action);
    else void apply(action);
  }
  async function copy() {
    const link = location.origin + url;
    try {
      await navigator.clipboard.writeText(link);
      close();
      notice("链接已复制");
    } catch {
      showLink(link);
    }
  }
  function option(icon: ReactNode, action: Action) {
    return (
      <button
        type="button"
        className={
          action === "trash" || action === "purge" ? "am-danger" : undefined
        }
        disabled={busy}
        onClick={() => choose(action)}
      >
        {icon}
        {actions[action].label}
      </button>
    );
  }
  return (
    <dialog
      className="am-popup"
      ref={dialog}
      aria-labelledby="am-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <div className="am-inner">
        <header>
          <div>
            <small>
              {item.section === "news" ? "前线资讯" : "基地帖子"} ·{" "}
              {states[item.state]}
            </small>
            <h2 id="am-title">{item.title}</h2>
          </div>
          <button
            className="am-close"
            type="button"
            aria-label="关闭管理菜单"
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>
        {stale || changed ? (
          <div className="am-confirm">
            <p role="alert">
              {changed ? "稿件或发布权限已更新，请重新核对。" : error}
            </p>
            <button
              className="ap-primary am-cancel"
              onClick={() => {
                close();
                void onChanged();
              }}
            >
              刷新内容
            </button>
          </div>
        ) : manual ? (
          <div className="am-confirm">
            <label>
              复制链接
              <input
                className="am-link-input"
                readOnly
                value={manual}
                onFocus={(e) => e.target.select()}
              />
            </label>
          </div>
        ) : step ? (
          <div className="am-confirm">
            <h3>{actions[step].label}？</h3>
            <p>{actions[step].message}</p>
            {error && <p role="alert">{error}</p>}
            <div>
              <button
                type="button"
                className="ap-secondary am-cancel"
                disabled={busy}
                onClick={() => {
                  confirm(undefined);
                  fail("");
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="ap-primary"
                data-danger={step === "trash" || step === "purge"}
                disabled={busy}
                onClick={() => apply(step)}
              >
                {busy
                  ? "处理中…"
                  : step === "purge"
                    ? "确认永久删除"
                    : actions[step].label}
              </button>
            </div>
          </div>
        ) : (
          <div className="am-options">
            {!isTrash && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  close();
                  go(edit);
                }}
              >
                <PencilLine />
                {isDraft
                  ? "继续编辑"
                  : inReview(item)
                    ? "修改投稿"
                    : "编辑内容与设置"}
              </button>
            )}
            {isPublic && option(pinned ? <PinOff /> : <Pin />, "pin")}
            {isPublic && (
              <button type="button" disabled={busy} onClick={copy}>
                <Link2 />
                复制链接
              </button>
            )}
            {isPublic && <hr />}
            {!isTrash &&
              !isDraft &&
              !inReview(item) &&
              option(
                isPublic ? <LockKeyhole /> : <Eye />,
                isPublic ? "private" : "public",
              )}
            {isPublic &&
              option(
                item.commentsEnabled ? <MessageCircleOff /> : <MessageCircle />,
                "comments",
              )}
            {!isTrash && !isDraft && option(<FilePenLine />, "withdraw")}
            {(isDraft || item.state === "rejected") &&
              option(<Send />, "republish")}
            {isTrash && option(<ArchiveRestore />, "restore")}
            <hr />
            {option(<Trash2 />, isTrash ? "purge" : "trash")}
            {error && <p role="alert">{error}</p>}
          </div>
        )}
      </div>
    </dialog>
  );
}
