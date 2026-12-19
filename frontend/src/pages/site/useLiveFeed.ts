import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../shared/api/api";
import { NEWS_LEAD_LIMIT } from "../frontline/newsLayout";
import type { ArticleSection, PublishedArticle } from "@aidapass/shared/types";

export type Entry = Omit<PublishedArticle, "body">;
type Page = {
  items: Entry[];
  // A category page has its own cursor, but shares the unfiltered news lead.
  leadItems?: Entry[];
  next: string | null;
  tags: string[];
  hasSamples: boolean;
};
type Filters = {
  section: ArticleSection;
  tag: string;
  q: string;
  preview?: boolean;
};

const snapshots = new Map<ArticleSection, { key: string; page: Page }>();
if (typeof window !== "undefined") {
  window.addEventListener("aidapass:articles-changed", () => snapshots.clear());
}

// Re-read the whole visible range on invalidation, including older pages.
// Hold only rows newer than the reader's anchor in the server's sort order.
export async function refreshFeedWindow(
  current: Page | undefined,
  hold: boolean,
  read: (before: string | null, limit: number) => Promise<Page>,
) {
  const count = Math.max(12, current?.items.length ?? 0);
  const head = await read(null, Math.min(60, count));
  // A change to the sample setting replaces the visible selection immediately.
  const anchor =
    hold && current?.hasSamples === head.hasSamples && current?.items[0];
  const visible = (item: Entry) =>
    !anchor ||
    item.createdAt < anchor.createdAt ||
    (item.createdAt === anchor.createdAt && item.id <= anchor.id);
  const items = head.items.filter(visible);
  let next = head.next;
  while (next && items.length < count) {
    const batch = await read(next, Math.min(60, count - items.length));
    items.push(...batch.items.filter(visible));
    next = batch.next;
  }
  if (!items.length) return { page: head, deferred: undefined };
  return {
    page: { ...head, items, next },
    deferred: items[0].id !== head.items[0]?.id ? head : undefined,
  };
}

export function useArticleUpdates(
  section: ArticleSection | undefined,
  invalidate: () => void,
) {
  // Filtering changes the query, not the subscription. On reconnect, fetch
  // the newest page even if some events were missed while offline.
  useEffect(() => {
    let source: EventSource | undefined;
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(invalidate, 110);
    };
    if (section && window.EventSource) {
      source = new EventSource("/api/feed/events?section=" + section);
      source.onopen = refresh;
      source.onmessage = refresh;
    }
    const check = () => {
      if (!document.hidden) refresh();
    };
    const fallback = window.setInterval(() => {
      if (section && source?.readyState !== 1) check();
    }, 15000);
    window.addEventListener("online", check);
    if (section) window.addEventListener("aidapass:articles-changed", refresh);
    document.addEventListener("visibilitychange", check);
    return () => {
      source?.close();
      window.clearTimeout(timer);
      window.clearInterval(fallback);
      window.removeEventListener("online", check);
      window.removeEventListener("aidapass:articles-changed", refresh);
      document.removeEventListener("visibilitychange", check);
    };
  }, [section, invalidate]);
}

export function useLiveFeed({ section, tag, q, preview = false }: Filters) {
  const key = new URLSearchParams({
    section,
    tag,
    q,
    // The server decides whether sample articles are public.
    samples: "1",
  }).toString();
  const news = !preview && section === "news" && !q;
  const needsLead = news && !!tag;
  const [page, setPage] = useState<Page>();
  const [leadItems, setLeadItems] = useState<Entry[]>([]);
  const [pending, setPending] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [change, setChange] = useState(0);
  const more = useRef<() => void>(() => {});
  const accept = useRef<(jump: boolean) => void>(() => {});
  const [restore] = useState<number | undefined>(
    () => history.state?.scrollTop,
  );
  const first = useRef(true);
  const invalidate = useCallback(() => setChange((n) => n + 1), []);

  useArticleUpdates(section, invalidate);

  const refreshPage = useRef<() => void>(() => {});
  useEffect(() => {
    let alive = true,
      loading = false,
      queued = false,
      queuedAppend = false;
    let deferred: Page | undefined;
    const cached = snapshots.get(section);
    // Reuse the lead on category changes, revalidate it on live updates.
    const pinned = !first.current && news ? cached?.page.leadItems : undefined;
    const readLead = async (initial: boolean) => {
      if (!needsLead) return;
      if (initial && pinned) return pinned;
      const query = new URLSearchParams({
        section,
        limit: String(NEWS_LEAD_LIMIT),
        samples: "1",
      });
      // A failed lead request must not prevent access to the category itself.
      return api<Page>("/feed?" + query).then(
        (data) => data.items,
        () => [],
      );
    };
    const scroll = first.current ? restore : undefined;
    first.current = false;
    let current =
      scroll !== undefined && cached?.key === key ? cached.page : undefined;
    const restoreScroll = () => {
      if (alive && scroll !== undefined)
        window.scrollTo({ top: scroll, behavior: "instant" });
    };
    setPage(current);
    setLeadItems(current?.leadItems ?? pinned ?? []);
    setError("");
    setPending(false);
    setLoadingMore(false);
    if (current) requestAnimationFrame(restoreScroll);
    const display = (data: Page) => {
      current = data;
      setPage(data);
      if (data.leadItems) setLeadItems(data.leadItems);
      if (!preview) snapshots.set(section, { key, page: data });
    };
    const load = async (append = false) => {
      if (loading) {
        if (append) queuedAppend = true;
        else queued = true;
        return;
      }
      if (append && !current?.next) return;
      loading = true;
      if (append) setLoadingMore(true);
      try {
        const start = current;
        const read = (before: string | null, limit: number) =>
          api<Page>(
            "/feed?" +
              key +
              "&limit=" +
              limit +
              (before ? "&before=" + encodeURIComponent(before) : ""),
          );
        if (append && start?.next) {
          const data = await read(start.next, 12);
          if (!alive || start !== current) return;
          const ids = new Set(start.items.map((i) => i.id));
          display({
            ...start,
            items: start.items.concat(data.items.filter((i) => !ids.has(i.id))),
            next: data.next,
          });
        } else {
          const hold =
            !preview &&
            (window.scrollY > 100 ||
              (start?.items.length ?? 0) > 12 ||
              !!document.activeElement?.closest(".ed-stream"));
          const [result, lead] = await Promise.all([
            refreshFeedWindow(start, hold, read),
            readLead(!start),
          ]);
          if (!alive) return;
          if (start !== current) {
            queued = true;
            return;
          }
          deferred = result.deferred;
          if (news) {
            // A cached category lead may predate the administrator's change.
            const candidates = result.page.hasSamples
              ? lead
              : lead?.filter((item) => !item.id.startsWith("sample-"));
            result.page.leadItems =
              candidates ?? result.page.items.slice(0, NEWS_LEAD_LIMIT);
            if (deferred)
              deferred.leadItems =
                candidates ?? deferred.items.slice(0, NEWS_LEAD_LIMIT);
          }
          setPending(!!deferred);
          display(result.page);
          if (!start) requestAnimationFrame(restoreScroll);
        }
        setError("");
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        loading = false;
        if (alive) {
          setLoadingMore(false);
          if (queuedAppend) {
            queuedAppend = false;
            void load(true);
          } else if (queued) {
            queued = false;
            void load();
          }
        }
      }
    };
    more.current = () => void load(true);
    accept.current = (jump) => {
      if (!deferred) return;
      display(deferred);
      setPending(false);
      deferred = undefined;
      if (jump) window.scrollTo({ top: 0, behavior: "instant" });
    };
    refreshPage.current = () => void load();
    void load();
    return () => {
      alive = false;
    };
  }, [section, key, restore, retry, preview, news, needsLead]);

  useEffect(() => {
    if (change) refreshPage.current();
  }, [change]);
  return {
    page,
    leadItems,
    pending,
    loadingMore,
    error,
    loadMore: () => more.current(),
    showNew: (jump = true) => accept.current(jump),
    reload: () => setRetry((n) => n + 1),
  };
}
