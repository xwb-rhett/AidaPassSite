import type { ManagedArticle } from "../../shared/api/profile";
export { publicationMode } from "@aidapass/shared/articlePolicy";

export function inReview(item: ManagedArticle) {
  return item.state === "pending" || item.state === "rejected";
}

export function hasPublicCopy(item: ManagedArticle) {
  return (
    item.state === "published" || (inReview(item) && !!item.hasPublishedVersion)
  );
}

export function articlePath(row: ManagedArticle) {
  if (inReview(row)) return "/profile";
  if (row.state === "draft") return "/profile?tab=drafts";
  if (row.state === "trashed") return "/profile?tab=trash";
  return (
    (row.state === "private" ? "/mine/" : "/" + row.section + "/") +
    encodeURIComponent(row.id)
  );
}
