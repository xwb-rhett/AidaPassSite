import type { ArticleSection } from "./types";

export const articleRoles = [
  "author",
  "creator",
  "reviewer",
  "admin",
  "agent-writer",
  "agent-reviewer",
] as const;
export type ArticleRole = (typeof articleRoles)[number];

// The editor predicts the result. The server enforces it using its own role.
export function publicationMode(
  section: ArticleSection,
  role: ArticleRole = "author",
) {
  if (role === "agent-reviewer" || role === "agent-writer") return "blocked";
  return section === "news" && role !== "admin" ? "review" : "direct";
}
