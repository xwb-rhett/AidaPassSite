import { useLayoutEffect, useRef, useState } from "react";
import { Smartphone, PanelsTopLeft, X, Clock3 } from "lucide-react";
import { ArticleBody, visibleSummary } from "../site/ArticleBody";
import { UploadImage } from "../../shared/components/UploadImage";
import { showSeparateCover } from "@aidapass/shared/articleImages";
import { NewsHeadline } from "../site/NewsHeadline";
import type { Draft } from "./useDrafts";

type Props = Draft & {
  byline?: string;
  listLabel?: string;
  open: boolean;
  onClose: () => void;
  count: number;
  minutes: number;
  focusIndex: number | null;
  paragraph: number;
  publish: boolean;
  compact: boolean;
};

function EmptyPreview({ card }: { card: boolean }) {
  return (
    <div className="wp-guide">
      {card ? (
        <PanelsTopLeft
          size={80}
          strokeWidth={1}
          color="#a2b6d2"
          aria-hidden="true"
        />
      ) : (
        <svg viewBox="0 0 100 123" fill="none" aria-hidden="true">
          <rect
            x="14"
            y="2"
            width="72"
            height="118"
            rx="15"
            fill="var(--plate)"
            stroke="#a2b6d2"
            strokeWidth="1.6"
          />
          <path
            d="M42 10h16M43 112h14"
            stroke="#a2b6d2"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect x="23" y="20" width="31" height="5" rx="2.5" fill="#7193d8" />
          <rect
            x="23"
            y="32"
            width="54"
            height="31"
            rx="4"
            fill="var(--blue-soft)"
          />
          <path
            d="M30 56l12-13 9 10 7-6 11 9"
            stroke="#859fcc"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle cx="62" cy="40" r="3" fill="var(--yellow)" />
          <path
            d="M24 75h51m-51 8h50m-50 8h32"
            stroke="#c4d0e3"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span>{card ? "暂无卡片内容" : "暂无正文"}</span>
    </div>
  );
}

export function ArticlePreview({
  byline = "玩家投稿",
  listLabel,
  title,
  body,
  author,
  tag,
  section,
  summary,
  cover,
  open,
  onClose,
  count,
  minutes,
  focusIndex,
  paragraph,
  publish,
  compact,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState(publish);
  const [follow, setFollow] = useState(true);
  useLayoutEffect(() => {
    setCard(publish);
    setFollow(true);
  }, [publish]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    return () => dialog.close();
  }, [open, compact]);
  useLayoutEffect(() => {
    const pane = reader.current;
    if (!pane || card || publish || !follow || (compact && !open)) return;
    const blocks = pane.querySelector(".ap-article-body");
    const dest =
      focusIndex !== null
        ? blocks?.querySelectorAll("figure")[focusIndex]
        : blocks?.children[paragraph];
    if (!dest) return;
    const reveal = () => {
      const view = pane.getBoundingClientRect(),
        box = dest.getBoundingClientRect();
      if (paragraph === 0 && focusIndex === null && box.bottom < view.bottom) {
        pane.scrollTop = 0;
        return;
      }
      if (box.top < view.top + 4 || box.bottom > view.bottom - 4)
        pane.scrollTop +=
          box.top - view.top - Math.max(8, (view.height - box.height) / 2);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(dest);
    if (blocks) observer.observe(blocks);
    return () => observer.disconnect();
  }, [focusIndex, paragraph, body, card, follow, open, compact, publish]);
  const name = author.trim();
  const heading = title.trim();
  const hasBody = !!body.trim();
  const base = section === "literacy";
  const cardLabel = listLabel ?? (base ? "基地卡片" : "前线列表");
  const empty = !heading && !summary.trim() && !cover && (card || !hasBody);
  const by = name && hasBody && (
    <div className="wc-row wp-by">
      <span>{Array.from(name)[0]}</span>
      {name}
      {!card && count > 0 && (
        <small>
          <Clock3 size={13} />
          {minutes} 分钟阅读
        </small>
      )}
    </div>
  );
  const content = (
    <div className={"write-preview" + (card ? " wp-card" : "")}>
      <div className="wc-row wp-tabs">
        <button aria-pressed={!card} onClick={() => setCard(false)}>
          <Smartphone size={17} />
          手机正文
        </button>
        <button aria-pressed={card} onClick={() => setCard(true)}>
          <PanelsTopLeft size={17} />
          {cardLabel}
        </button>
        {(!publish || compact) && (
          <button onClick={onClose} aria-label="关闭预览">
            <X size={18} />
          </button>
        )}
      </div>
      {empty ? (
        <EmptyPreview card={card} />
      ) : card ? (
        <div className="wp-card-stage">
          <div
            className={
              "wp-post " +
              (base ? "wp-base" : "wp-news") +
              (cover ? "" : " wp-plain")
            }
          >
            {cover && <UploadImage src={cover} alt="卡片封面" />}
            <div className="wp-card-text">
              <b>{tag}</b>
              {heading &&
                (base ? <h3>{heading}</h3> : <NewsHeadline title={heading} />)}
              {summary.trim() && <p>{summary}</p>}
              {by}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="write-phone">
            <div
              className="write-phone-body"
              ref={reader}
              tabIndex={0}
              role="region"
              aria-label="手机预览正文"
              onWheel={() => setFollow(false)}
              onTouchMove={() => setFollow(false)}
              onKeyDown={(e) => {
                if (
                  [
                    "ArrowDown",
                    "ArrowUp",
                    "PageDown",
                    "PageUp",
                    "Home",
                    "End",
                  ].includes(e.key)
                )
                  setFollow(false);
              }}
            >
              <div className="wp-top">
                <b>{tag}</b>
                <span>{byline}</span>
              </div>
              {heading && <h3>{heading}</h3>}
              {visibleSummary(body, summary) && (
                <p className="wp-abstract">{summary}</p>
              )}
              {by}
              {cover && showSeparateCover(body, cover) && (
                <UploadImage className="wp-cover" src={cover} alt="封面" />
              )}
              {hasBody ? (
                <div className="write-phone-article">
                  <ArticleBody body={body} />
                </div>
              ) : (
                <p className="wp-empty">暂无正文</p>
              )}
              {count > 0 && <div className="wp-meta">{count} 字</div>}
            </div>
          </div>
          {hasBody && !publish && !compact && (
            <button
              className="wp-follow"
              role="switch"
              aria-checked={follow}
              onClick={() => setFollow(!follow)}
            >
              <span className="wc-toggle" />
              跟随当前段落
            </button>
          )}
        </>
      )}
    </div>
  );
  return compact ? (
    <dialog
      className="write-preview-dialog"
      ref={ref}
      aria-label="发布预览"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {content}
    </dialog>
  ) : (
    <aside className="wp-wrap" aria-label="发布预览">
      {content}
    </aside>
  );
}
