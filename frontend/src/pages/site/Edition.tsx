import { useEffect, useState, useRef, useLayoutEffect } from "react";
import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Search,
  MessageCircleQuestion,
  FileText,
} from "lucide-react";
import { Link } from "../../App";
import { AuthorLink } from "../../shared/components/AuthorLink";
import { EditionBar, type FeedView } from "./EditionBar";
import { NewsHeadline } from "./NewsHeadline";
import { NewsCategory } from "../frontline/NewsCategory";
import { newsLayout } from "../frontline/newsLayout";
import { AbilityRadar } from "./AbilityRadar";
import type { ArticleSection } from "@aidapass/shared/types";
import { categories } from "@aidapass/shared/sections";
import { useLiveFeed, type Entry } from "./useLiveFeed";
import "./edition.css";
import "../frontline/frontline.css";
import { rememberCover } from "./coverMotion";

function Published({ date }: { date: string }) {
  const now = new Date();
  const time = new Date(date);
  const stamp = time.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const today = now.toDateString() === time.toDateString();
  const day = time.toLocaleDateString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    ...(time.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  return (
    <time dateTime={date} title={time.toLocaleString("zh-CN")}>
      {today ? stamp : day + " " + stamp}
    </time>
  );
}

function Byline({ item, avatar = false }: { item: Entry; avatar?: boolean }) {
  const num = (item.author.codePointAt(0) ?? 0) % 5;
  return (
    <div className="ed-byline">
      {avatar && !item.profileId && (
        <span className={"ed-initial ed-tone-" + num} aria-hidden="true">
          {Array.from(item.author)[0]}
        </span>
      )}
      <AuthorLink item={item} avatar={avatar} />
      <Published date={item.createdAt} />
    </div>
  );
}

function Cover({
  item,
  priority = false,
  onMissing,
}: {
  item: Entry;
  priority?: boolean;
  onMissing?: () => void;
}) {
  const [ratio, setRatio] = useState("wide");
  if (!item.cover || ratio === "missing") return null;
  return (
    <div className={"ed-media ed-" + ratio}>
      <img
        src={item.cover}
        alt=""
        loading={priority ? "eager" : "lazy"}
        onLoad={(e) => {
          const r =
            e.currentTarget.naturalWidth / e.currentTarget.naturalHeight;
          setRatio(
            r < 0.95
              ? "portrait"
              : r > 1.95
                ? "panoramic"
                : r < 1.28
                  ? "square"
                  : "wide",
          );
        }}
        onError={() => {
          setRatio("missing");
          onMissing?.();
        }}
      />
    </div>
  );
}

function Rows({
  entries,
  compact = false,
  activeTag = "",
}: {
  entries: Entry[];
  compact?: boolean;
  activeTag?: string;
}) {
  return (
    <div className={"ed-rows" + (compact ? " ed-compact" : "")}>
      {entries.map((item) => (
        <article key={item.id} className="ed-row">
          {compact && (
            <div className="ed-stamp">
              <Published date={item.createdAt} />
              {item.tag !== activeTag && <span>{item.tag}</span>}
            </div>
          )}
          <div className="ed-teaser">
            <Link className="ed-read" to={"/" + item.section + "/" + item.id}>
              {item.section === "news" ? (
                <NewsHeadline title={item.title} />
              ) : (
                <h3>{item.title}</h3>
              )}
            </Link>
            {compact ? (
              <span className="ed-writer">
                <AuthorLink item={item} />
              </span>
            ) : (
              <>
                {item.summary && item.summary !== item.title && (
                  <p>{item.summary}</p>
                )}
                <div className="ed-credits">
                  <Published date={item.createdAt} />
                  {item.tag !== activeTag && (
                    <span className="ed-category">{item.tag}</span>
                  )}
                  <AuthorLink item={item} />
                </div>
              </>
            )}
          </div>
          {!compact && <Cover key={item.cover} item={item} />}
        </article>
      ))}
    </div>
  );
}

function NewsLead({
  item,
  onMissing,
}: {
  item: Entry;
  onMissing: (cover: string) => void;
}) {
  return (
    <article className="ed-feature">
      <Cover item={item} priority onMissing={() => onMissing(item.cover!)} />
      <div className="ed-feature-copy">
        <span className="ed-feature-tag">{item.tag}</span>
        <Link className="ed-read" to={"/news/" + item.id}>
          <NewsHeadline as="h2" title={item.title} />
        </Link>
        {item.summary && item.summary !== item.title && <p>{item.summary}</p>}
        <div className="ed-credits">
          <Published date={item.createdAt} />
          <AuthorLink item={item} />
        </div>
      </div>
    </article>
  );
}

function Assessment() {
  return (
    <Link className="ed-assess" to="/ability">
      <div>
        <h2>AI 能力测试</h2>
        <p>10 题免注册快测，登录后可选 46 题完整测试。</p>
      </div>
      <AbilityRadar />
      <strong>
        开始测试 <ArrowRight size={16} />
      </strong>
    </Link>
  );
}

function Community({
  entries,
  activeTag,
  list,
  onAuthor,
}: {
  entries: Entry[];
  activeTag: string;
  list: boolean;
  onAuthor: (name: string) => void;
}) {
  const authors = new Map<string, Entry>();
  for (const entry of entries) {
    const key = entry.profileId
      ? "user:" + entry.profileId
      : "guest:" + entry.author;
    if (!authors.has(key)) authors.set(key, entry);
    if (authors.size === 5) break;
  }
  // Rows keep DOM order. Let each post consume the height it actually needs.
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!grid.current || !window.ResizeObserver) return;
    const wrapper = grid.current;
    const resize = (element: HTMLElement) => {
      const cell = element.parentElement;
      if (!cell) return;
      cell.style.gridRowEnd =
        "span " + Math.ceil((element.getBoundingClientRect().height + 20) / 4);
    };
    const observer = new ResizeObserver((list) =>
      list.forEach(({ target }) => resize(target as HTMLElement)),
    );
    wrapper.querySelectorAll<HTMLElement>(".ed-post").forEach((el) => {
      resize(el);
      observer.observe(el);
    });
    wrapper.classList.add("ed-fit");
    return () => {
      observer.disconnect();
      wrapper.classList.remove("ed-fit");
    };
  }, [entries, list]);
  return (
    <div className="ed-base">
      {entries.length > 0 &&
        (list ? (
          <Rows entries={entries} compact activeTag={activeTag} />
        ) : (
          <div
            className={"ed-gallery" + (entries.length < 3 ? " ed-sparse" : "")}
            ref={grid}
          >
            {entries.map((item, i) => (
              <div className="ed-cell" key={item.id}>
                <article className={"ed-post" + (item.cover ? "" : " ed-text")}>
                  <Cover item={item} priority={i < 3} />
                  <div className="ed-post-body">
                    {item.tag !== activeTag && (
                      <span className="ed-type">
                        {!item.cover &&
                          (item.tag === "提问求助" ? (
                            <MessageCircleQuestion size={19} />
                          ) : (
                            <FileText size={17} />
                          ))}
                        {item.tag}
                      </span>
                    )}
                    <Link className="ed-read" to={"/literacy/" + item.id}>
                      <h3>{item.title}</h3>
                    </Link>
                    {item.summary && item.summary !== item.title && (
                      <p>{item.summary}</p>
                    )}
                    <Byline item={item} avatar />
                  </div>
                </article>
              </div>
            ))}
          </div>
        ))}
      <aside>
        <Assessment />
        {authors.size > 0 && (
          <div className="ed-people">
            <h2>近期作者</h2>
            {Array.from(authors, ([key, item]) =>
              item.profileId ? (
                <AuthorLink key={key} item={item} avatar>
                  <ArrowRight size={15} aria-hidden />
                </AuthorLink>
              ) : (
                <button
                  key={key}
                  onClick={() => {
                    onAuthor(item.author);
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }}
                  type="button"
                >
                  <span
                    className={
                      "ed-initial ed-tone-" +
                      ((item.author.codePointAt(0) ?? 0) % 5)
                    }
                  >
                    {Array.from(item.author)[0]}
                  </span>
                  <span>{item.author}</span>
                  <Search size={15} />
                </button>
              ),
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

function defaultView(): FeedView {
  const { q = "", tag = "", list = false } = history.state?.edition ?? {};
  return { q, tag, list };
}

export function Edition({ section }: { section: ArticleSection }) {
  const base = section === "literacy";
  const [view, setView] = useState(defaultView);
  const [term, setTerm] = useState(view.q);
  const { tag, list } = view;
  const feed = useLiveFeed({
    section,
    tag,
    q: term.trim(),
  });
  const { page } = feed;
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  // Keep the selected category accessible even if its last item is hidden.
  const tags = categories[section].filter(
    (t) => t === tag || availableTags.includes(t),
  );
  const { feature, rows } = newsLayout(
    page?.items ?? [],
    !base && !list && !term.trim() ? feed.leadItems : [],
    unavailable,
  );
  const filtered = !!(view.q || tag);
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(view.q), 190);
    return () => window.clearTimeout(timer);
  }, [view.q]);
  useEffect(() => {
    history.replaceState({ ...history.state, edition: view }, "");
  }, [view]);
  useEffect(() => {
    if (!page) return;
    setAvailableTags(page.tags);
  }, [page]);
  function update(values: Partial<FeedView>) {
    setView((v) => ({ ...v, ...values }));
  }
  const more = page?.next && (
    <div className="ed-bottom">
      <button
        className="ap-secondary"
        disabled={feed.loadingMore}
        onClick={feed.loadMore}
      >
        {feed.loadingMore ? "加载中…" : "加载更多"} <ChevronDown size={16} />
      </button>
    </div>
  );
  return (
    <section
      className={"edition" + (base ? " ed-community" : " ed-frontline")}
      onClickCapture={rememberCover}
    >
      <EditionBar section={section} view={view} tags={tags} update={update} />
      {feed.pending && (
        <div className="ed-alert" role="status">
          <button type="button" onClick={() => feed.showNew()}>
            <ArrowUp size={15} /> 有新{base ? "帖子" : "资讯"}，点击查看
          </button>
        </div>
      )}
      {feed.error && (
        <div className="ed-error" role="alert">
          {feed.error}{" "}
          <button type="button" onClick={feed.reload}>
            重试
          </button>
        </div>
      )}
      <div className="ed-stream" aria-busy={!page && !feed.error}>
        {feature && (
          <NewsLead
            key={feature.id}
            item={feature}
            onMissing={(cover) => setUnavailable((paths) => [...paths, cover])}
          />
        )}
        {!base && (
          <div className="ed-more-heading">
            <h2>更多资讯</h2>
            <NewsCategory
              tags={tags}
              value={tag}
              onChange={(tag) => update({ tag })}
            />
          </div>
        )}
        {!page && !feed.error && (
          <div className="ed-wait" role="status">
            <span className="sr-only">正在加载…</span>
            <i />
            <i />
            <i />
          </div>
        )}
        {page && rows.length === 0 && (
          <div className="ed-empty">
            <h2>
              {feature
                ? tag
                  ? "该分类暂无其他资讯"
                  : "暂无更多资讯"
                : filtered
                  ? "没有匹配的内容"
                  : base
                    ? "还没有玩家发帖"
                    : "暂时没有已发布的资讯"}
            </h2>
            {filtered ? (
              <button
                className="ap-secondary"
                onClick={() => update({ q: "", tag: "" })}
              >
                查看全部
              </button>
            ) : (
              !feature && (
                <Link className="ap-primary" to={"/write/" + section}>
                  {base ? "发第一篇帖子" : "发布首篇资讯"}
                </Link>
              )
            )}
            {base && (
              <Link className="ap-action ed-empty-test" to="/ability">
                参加 AI 能力测试 <ArrowRight size={15} />
              </Link>
            )}
          </div>
        )}
        {rows.length > 0 &&
          (base ? (
            <Community
              entries={rows}
              activeTag={tag}
              list={list}
              onAuthor={(q) => update({ q, tag: "" })}
            />
          ) : (
            <Rows entries={rows} compact={list} activeTag={tag} />
          ))}
        {more}
      </div>
    </section>
  );
}

export function LatestNews({ feed }: { feed: ReturnType<typeof useLiveFeed> }) {
  const entries = feed.page?.items.slice(0, 3);
  return (
    <section className="ap-section" id="home-stories">
      <div className="ed-heading">
        <h2>前线资讯</h2>
        <Link to="/news" className="ap-action">
          全部资讯 <ArrowRight size={15} />
        </Link>
      </div>
      {feed.pending && (
        <button className="ap-secondary" onClick={() => feed.showNew(false)}>
          查看新资讯
        </button>
      )}
      {entries?.length ? (
        <Rows entries={entries} />
      ) : (
        <p className="ap-muted">
          {feed.error || (!feed.page ? "正在加载…" : "暂时没有已发布的资讯")}
        </p>
      )}
      {entries?.some((item) => item.id.startsWith("sample-")) && (
        <small className="ap-muted">当前包含排版样稿</small>
      )}
    </section>
  );
}
