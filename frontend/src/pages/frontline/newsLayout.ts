import type { Entry } from "../site/useLiveFeed";

export const NEWS_LEAD_LIMIT = 5;

// Categories filter only the rows. Keep each article exactly once, in feed order.
export function newsLayout(
  entries: Entry[],
  candidates: Entry[],
  unavailable: string[],
) {
  const feature = candidates
    .slice(0, NEWS_LEAD_LIMIT)
    .find((item) => item.cover && !unavailable.includes(item.cover));
  const rows = feature
    ? entries.filter((item) => item.id !== feature.id)
    : entries;
  return { feature, rows };
}
