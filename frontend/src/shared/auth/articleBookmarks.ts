import { useMemo, useSyncExternalStore } from "react";
import { useSite } from "../../App";
import type { PublishedArticle } from "@aidapass/shared/types";
import { useCloudUser } from "./useCloudUser";
import { localScope } from "./localScope";

type Article = Omit<PublishedArticle, "body">;
export type ArticleBookmark = Article & { savedAt: string };
const changed = "aidapass:article-bookmarks";

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(changed, update);
  };
}

function decode(raw: string | null): ArticleBookmark[] {
  if (!raw) return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("收藏数据异常");
  return rows.filter(
    (item) =>
      item &&
      (item.section === "news" || item.section === "literacy") &&
      typeof item.id === "string" &&
      /^[a-zA-Z0-9_-]+$/.test(item.id) &&
      typeof item.title === "string" &&
      typeof item.author === "string" &&
      typeof item.tag === "string" &&
      typeof item.summary === "string" &&
      typeof item.createdAt === "string" &&
      typeof item.savedAt === "string" &&
      (item.cover === null ||
        (typeof item.cover === "string" &&
          /^\/(api\/uploads|assets)\//.test(item.cover))),
  );
}

export function useArticleBookmarks() {
  const { ready, user } = useCloudUser();
  const { notice } = useSite();
  const key = ready && user?.id ? localScope(user.id) + "articles" : null;
  const snapshot = useSyncExternalStore(subscribe, () => {
    try {
      return key ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  });
  const items = useMemo(() => {
    try {
      return decode(snapshot);
    } catch {
      return [];
    }
  }, [snapshot]);

  function toggle(article: Article) {
    if (!key) return;
    try {
      // Only keep the list metadata, never the full post or its author's badge.
      const { id, section, title, summary, author, tag, cover, createdAt } =
        article;
      const current = decode(localStorage.getItem(key));
      // A post can move between 前线 and 基地 without changing its ID.
      const next = current.filter((item) => item.id !== id);
      const saving = next.length === current.length;
      if (saving) {
        next.unshift({
          id,
          section,
          title,
          summary,
          author,
          tag,
          cover,
          createdAt,
          savedAt: new Date().toISOString(),
        });
      }
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event(changed));
      notice(saving ? "已收藏，可在本机个人主页查看" : "已取消收藏");
    } catch {
      notice("无法更新收藏，请检查浏览器存储空间");
    }
  }
  return { items, toggle };
}
