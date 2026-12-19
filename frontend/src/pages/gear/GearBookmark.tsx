import { useEffect, useMemo, useReducer } from "react";
import { Bookmark } from "lucide-react";
import { useSite } from "../../App";
import { localScope } from "../../shared/auth/localScope";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import type { GearItem } from "./gearInventory";

function readSaved(prefix: string) {
  const ids = new Set<string>();
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && localStorage.getItem(key) === "1")
        ids.add(key.slice(prefix.length));
    }
  } catch {}
  return ids;
}

export function useGearBookmarks() {
  const { ready: loaded, user, issue } = useCloudUser();
  const ready = loaded && !issue;
  const prefix = localScope(user?.id ?? null) + "saved:";
  const [revision, refresh] = useReducer((n) => n + 1, 0);
  const saved = useMemo(
    () => (ready ? readSaved(prefix) : new Set<string>()),
    [ready, prefix, revision],
  );
  const { notice } = useSite();
  useEffect(() => {
    function update(event: StorageEvent) {
      if (!event.key || event.key.startsWith(prefix)) refresh();
    }
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [prefix]);
  function toggle(id: string) {
    if (!ready) return;
    const remove = saved.has(id);
    try {
      if (remove) localStorage.removeItem(prefix + id);
      else localStorage.setItem(prefix + id, "1");
      refresh();
    } catch {
      notice("浏览器无法保存收藏");
    }
  }
  return { ready, saved, toggle };
}

export type GearBookmarks = ReturnType<typeof useGearBookmarks>;

export function GearBookmark({
  item,
  bookmarks,
}: {
  item: GearItem;
  bookmarks: GearBookmarks;
}) {
  const saved = bookmarks.saved.has(item.id);
  return (
    <button
      className="ap-secondary"
      type="button"
      aria-label="收藏装备"
      title={saved ? "取消收藏" : "收藏装备"}
      aria-pressed={saved}
      disabled={!bookmarks.ready}
      onClick={() => bookmarks.toggle(item.id)}
    >
      <Bookmark
        size={17}
        aria-hidden="true"
        fill={saved ? "currentColor" : "none"}
      />
      {saved ? "已收藏" : "收藏装备"}
    </button>
  );
}
