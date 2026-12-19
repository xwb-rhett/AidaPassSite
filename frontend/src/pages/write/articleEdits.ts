import { localScope } from "../../shared/auth/localScope";

export function articleEditPrefix(userId: string, id: string) {
  return localScope(userId) + "article-edit:" + encodeURIComponent(id) + ":";
}

// A permanent deletion applies to all saved versions of this post on this device.
export function clearArticleEdits(userId: string, id: string) {
  if (!userId || !id) return;
  const prefix = articleEditPrefix(userId, id);
  for (const getStorage of [() => localStorage, () => sessionStorage]) {
    try {
      const storage = getStorage();
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (key?.startsWith(prefix)) storage.removeItem(key);
      }
    } catch {
      // The post has already been deleted even if device storage is unavailable.
    }
  }
}
