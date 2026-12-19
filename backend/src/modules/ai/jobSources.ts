import type { ComputeTier } from "@aidapass/shared/catalog";
import { gearInventory } from "@aidapass/shared/gearInventory";
import { containsModelKey } from "@aidapass/shared/modelProviders";
import { listContent, type DB } from "../../database";
import { redactTokens } from "../agents/store";
import { visibleArticle } from "../operations/sampleVisibility";

export const areas = ["news", "community", "gear", "energy"] as const;
export type Area = (typeof areas)[number];
export type Permission = "catalog" | "metrics";

type Item = { title: string; summary: string; category?: string };
type Metrics = { total: number; categories?: number };
const limit = 10;

// Public text can still contain pasted credentials, contacts or signed URLs.
// Mask the whole field before clipping to avoid sending partial secrets.
function excerpt(value: string, length: number) {
  if (typeof value !== "string") return "";
  if (
    redactTokens(value) !== value ||
    containsModelKey(value) ||
    /@|https?:\/\/|1[3-9]\d{9}|bearer\s+|(?:api[ _-]?key|token|password)\s*[:=]|sk-[\w-]{8,}|[\w-]{32,}/i.test(
      value,
    )
  )
    return "[已隐藏]";
  return value.slice(0, length);
}

function item(title: string, summary: string, category?: string): Item {
  return {
    title: excerpt(title, 80),
    summary: excerpt(summary, 160),
    ...(category && { category: excerpt(category, 32) }),
  };
}

export function jobContext(db: DB, area: Area, permissions: Permission[]) {
  const result: { catalog?: Item[]; metrics?: Metrics } = {};
  const catalog = permissions.includes("catalog");
  const metrics = permissions.includes("metrics");
  if (!catalog && !metrics) return result;

  switch (area) {
    case "news":
    case "community": {
      const section = area === "news" ? "news" : "literacy";
      const scope = `FROM articles a WHERE a.section=? AND ${visibleArticle}
        AND a.id NOT LIKE 'sample-%'`;
      if (catalog)
        result.catalog = db
          .prepare<[string, number], Item>(
            `SELECT title,summary,tag AS category ${scope}
             ORDER BY a.created_at DESC,a.id DESC LIMIT ?`,
          )
          .all(section, limit)
          .map(({ title, summary, category }) =>
            item(title, summary, category),
          );
      if (metrics)
        result.metrics = db
          .prepare<[string], Metrics>(
            `SELECT count(*) AS total,count(DISTINCT tag) AS categories ${scope}`,
          )
          .get(section);
      break;
    }
    case "gear": {
      const products = gearInventory(listContent(db, "gear")).filter(
        (row) => !row.sample,
      );
      if (catalog)
        result.catalog = products
          .slice(0, limit)
          .map((row) =>
            item(row.name, row.description || row.subtitle, row.category),
          );
      if (metrics)
        result.metrics = {
          total: products.length,
          categories: new Set(products.map((row) => row.category)).size,
        };
      break;
    }
    case "energy": {
      // Public demo tiers only. Usage and billing live in the browser.
      const tiers: ComputeTier[] = listContent(db, "tiers");
      if (catalog)
        result.catalog = tiers
          .slice(0, limit)
          .map((row) => item(row.title, row.bestFor));
      if (metrics) result.metrics = { total: tiers.length };
      break;
    }
  }
  return result;
}
