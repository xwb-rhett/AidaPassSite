import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { ArticleComments } from "./ArticleComments";
import { motion, useScroll, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Expand,
  Minus,
  PenLine,
  Plus,
  X,
} from "lucide-react";
import { Link } from "../../App";
import { AuthorLink } from "../../shared/components/AuthorLink";
import { UploadImage } from "../../shared/components/UploadImage";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { useArticleBookmarks } from "../../shared/auth/articleBookmarks";
import type { PublishedArticle } from "@aidapass/shared/types";
import { ArticleBody, ImageViewerContext, visibleSummary } from "./ArticleBody";
import { showSeparateCover } from "@aidapass/shared/articleImages";
import { articleText } from "@aidapass/shared/articleBlocks";
import "./reader.css";
import { revealCover } from "./coverMotion";

function ReadingProgress({
  container,
}: {
  container: RefObject<HTMLElement | null>;
}) {
  const { scrollYProgress } = useScroll({
    target: container,
    offset: ["start start", "end end"],
  });
  return (
    <motion.div
      className="reader-progress"
      aria-hidden
      style={{ scaleX: scrollYProgress }}
    />
  );
}
type Gallery = { images: HTMLImageElement[]; index: number };
function Viewer({ gallery, close }: { gallery: Gallery; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  const [index, select] = useState(gallery.index);
  const first = useRef(true);
  const down = useRef<number | null>(null);
  const images = gallery.images;
  const rotation = Number(images[index].dataset.rotation || 0);
  const go = (step: number) =>
    select((i) => (i + images.length + step) % images.length);
  useLayoutEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  function reveal(el: HTMLImageElement) {
    if (reduced || !el.animate) return;
    const before = images[index].getBoundingClientRect();
    const after = el.getBoundingClientRect();
    const dx = before.x + before.width / 2 - after.x - after.width / 2;
    const dy = before.y + before.height / 2 - after.y - after.height / 2;
    const scale = Math.min(1, before.width / (after.width || 1));
    const from = first.current
      ? `translate(${dx}px,${dy}px) scale(${scale})`
      : "scale(.985)";
    el.animate(
      [
        { transform: from, opacity: 0.45 },
        { transform: "none", opacity: 1 },
      ],
      {
        duration: first.current ? 370 : 200,
        easing: "cubic-bezier(.2,.8,.2,1)",
      },
    );
    first.current = false;
  }
  return (
    <dialog
      ref={ref}
      className="reader-viewer"
      onCancel={close}
      aria-label="查看大图"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
    >
      <button className="rv-close" aria-label="关闭大图" onClick={close}>
        <X />
      </button>
      {images.length > 1 && (
        <button className="rv-prev" aria-label="上一张" onClick={() => go(-1)}>
          <ChevronLeft />
        </button>
      )}
      <figure
        onTouchStart={(e) => {
          down.current = e.touches.length === 1 ? e.touches[0].clientX : null;
        }}
        onTouchEnd={(e) => {
          if (down.current === null || images.length < 2) return;
          const diff = e.changedTouches[0].clientX - down.current;
          if (Math.abs(diff) > 60) go(diff > 0 ? -1 : 1);
        }}
      >
        <div className={rotation % 180 ? "rv-turn" : undefined}>
          <img
            key={index}
            src={images[index].src}
            alt={images[index].alt}
            style={{ rotate: rotation + "deg" }}
            onLoad={(e) => reveal(e.currentTarget)}
          />
        </div>
        <figcaption aria-live="polite">
          {images[index].alt}{" "}
          {images.length > 1 && (
            <span>
              {index + 1} / {images.length}
            </span>
          )}
        </figcaption>
      </figure>
      {images.length > 1 && (
        <button className="rv-next" aria-label="下一张" onClick={() => go(1)}>
          <ChevronRight />
        </button>
      )}
    </dialog>
  );
}
const sizeKey = "aidapass:reading-size";
function FontTools({ management }: { management?: ReactNode }) {
  const [scale, setScale] = useState(() => {
    try {
      return Math.max(
        0,
        Math.min(4, Number(localStorage.getItem(sizeKey) ?? 1) || 0),
      );
    } catch {
      return 1;
    }
  });
  const [status, setStatus] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const reader = wrap.current?.closest<HTMLElement>(".reader");
    reader?.style.setProperty(
      "--reader-size",
      [16, 18, 20, 22, 24][scale] + "px",
    );
    try {
      localStorage.setItem(sizeKey, String(scale));
    } catch {}
  }, [scale]);
  useLayoutEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(""), 2000);
    return () => clearTimeout(t);
  }, [status]);
  return (
    <div className="reader-tools" ref={wrap}>
      <div className="reader-type" aria-label="正文字号" role="group">
        <button
          type="button"
          aria-label="缩小字号"
          title="缩小字号"
          disabled={scale === 0}
          onClick={() => setScale((v) => v - 1)}
        >
          <Minus />
        </button>
        <span aria-hidden>Aa</span>
        <button
          type="button"
          aria-label="放大字号"
          title="放大字号"
          disabled={scale === 4}
          onClick={() => setScale((v) => v + 1)}
        >
          <Plus />
        </button>
      </div>
      {management ?? (
        <button
          className="reader-copy"
          aria-label="复制文章链接"
          title="复制文章链接"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                location.origin + location.pathname,
              );
              setStatus("链接已复制");
            } catch {
              setStatus("请从地址栏复制链接");
            }
          }}
        >
          {status === "链接已复制" ? <Check /> : <Copy />}
        </button>
      )}
      {status && <span role="status">{status}</span>}
    </div>
  );
}

export function ArticleBookmark({
  article,
}: {
  article: Omit<PublishedArticle, "body">;
}) {
  const { ready, user } = useCloudUser();
  const { items, toggle } = useArticleBookmarks();
  const saved = items.some((entry) => entry.id === article.id);
  const content = (
    <>
      <Bookmark size={16} aria-hidden fill={saved ? "currentColor" : "none"} />
      {saved ? "已收藏" : "收藏"}
    </>
  );
  if (ready && !user) {
    const path = "/" + article.section + "/" + article.id;
    return (
      <a
        className="reader-save"
        href={"/login.html?next=" + encodeURIComponent(path)}
        aria-label="登录后收藏"
        title="登录后收藏"
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      className="reader-save"
      aria-pressed={saved}
      aria-label="收藏文章"
      title={saved ? "取消收藏" : "收藏到本机个人主页"}
      disabled={!ready}
      onClick={() => toggle(article)}
    >
      {content}
    </button>
  );
}

export function Reader({
  article,
  privatePost,
  management,
  viewerId,
}: {
  article: PublishedArticle;
  privatePost?: boolean;
  management?: ReactNode;
  viewerId?: string;
}) {
  const root = useRef<HTMLElement>(null);
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const show = (el: HTMLImageElement) => {
    const images = Array.from(
      root.current?.querySelectorAll<HTMLImageElement>(
        ".reader-cover img,.ap-article-img-box img",
      ) ?? [],
    );
    const index = images.indexOf(el);
    if (index >= 0) setGallery({ images, index });
  };
  const base = privatePost ? "/profile" : "/" + article.section;
  const name = privatePost
    ? "主页"
    : article.section === "news"
      ? "前线"
      : "基地";
  const sample = article.id.startsWith("sample-");
  const date = new Date(article.createdAt);
  const minutes = Math.max(
    1,
    Math.ceil(
      Array.from(articleText(article.body).replace(/\s/g, "")).length / 400,
    ),
  );
  const summary = visibleSummary(article.body, article.summary);
  return (
    <article className="ap-reading reader" ref={root}>
      <ReadingProgress container={root} />
      <div className="ap-reading-main">
        <div className="reader-bar">
          <Link to={base} className="reader-back">
            <ArrowLeft />
            返回{name}
          </Link>
          <FontTools management={management} />
        </div>
        <header className="reader-intro">
          <div className="reader-label">
            <strong>{article.tag}</strong>
            <span>
              {privatePost ? "仅自己可见" : sample ? "排版样稿" : "玩家投稿"}
            </span>
            {!privatePost && <ArticleBookmark article={article} />}
          </div>
          <h1 tabIndex={-1}>{article.title}</h1>
          {summary && <p>{summary}</p>}
          <div className="reader-by">
            {article.profileId ? (
              <AuthorLink item={article} avatar />
            ) : (
              <>
                <span className="reader-initial" aria-hidden="true">
                  {Array.from(article.author)[0]}
                </span>
                <b>{article.author}</b>
              </>
            )}
            <time dateTime={article.createdAt}>
              {date.toLocaleDateString("zh-CN", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}{" "}
              {date.toLocaleTimeString("zh-CN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })}
            </time>
            <span>
              <Clock3 size={14} />
              {minutes} 分钟阅读
            </span>
          </div>
        </header>
        {article.cover && showSeparateCover(article.body, article.cover) && (
          <button
            type="button"
            className="reader-cover"
            aria-label="查看封面大图"
            onClick={(e) => show(e.currentTarget.querySelector("img")!)}
          >
            <UploadImage
              src={article.cover}
              fetchPriority="high"
              alt=""
              onLoad={(e) => revealCover(e.currentTarget)}
            />
            <span>
              <Expand size={18} />
            </span>
          </button>
        )}
        <ImageViewerContext.Provider value={show}>
          <ArticleBody body={article.body} />
        </ImageViewerContext.Provider>
        {!privatePost && article.profileId && (
          <ArticleComments article={article} viewerId={viewerId} />
        )}
        <footer className="reader-end">
          {!privatePost && (
            <p>
              {sample
                ? "内容与署名均为示例。"
                : "内容由作者提供，观点仅代表作者。"}
            </p>
          )}
          <div>
            <Link to={base} className="reader-back">
              <ArrowLeft />
              返回{name}
            </Link>
            <Link to={"/write/" + article.section} className="ap-primary">
              <PenLine size={16} />
              {article.section === "news" ? "写资讯" : "发帖"}
            </Link>
            <button
              type="button"
              onClick={() => {
                root.current
                  ?.querySelector("h1")
                  ?.focus({ preventScroll: true });
                window.scrollTo({
                  top: 0,
                  behavior: matchMedia("(prefers-reduced-motion:reduce)")
                    .matches
                    ? "instant"
                    : "smooth",
                });
              }}
              aria-label="回到顶部"
              title="回到顶部"
            >
              <ArrowUp />
            </button>
          </div>
        </footer>
      </div>
      {gallery && <Viewer gallery={gallery} close={() => setGallery(null)} />}
    </article>
  );
}
