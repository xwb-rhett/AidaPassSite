import type { Express } from "express";
import { type DB, getContent, listContent } from "../../database";
import { HttpError } from "../../middleware/http";

export function registerCatalog(app: Express, db: DB) {
  app.get("/api/content/catalog", (_req, res) =>
    res.json({
      news: listContent(db, "news"),
      courses: listContent(db, "courses"),
      gear: listContent(db, "gear"),
      tiers: listContent(db, "tiers"),
      assessment: getContent(db, "config", "assessment"),
    }),
  );
  app.get("/api/content/:kind/:id", (req, res) => {
    if (!["news", "courses", "gear", "tiers"].includes(req.params.kind))
      throw new HttpError(404, "内容不存在。");
    const item = getContent(db, req.params.kind, req.params.id);
    if (!item) throw new HttpError(404, "内容不存在。");
    res.json(item);
  });
  app.get("/api/content/:kind", (req, res) => {
    if (!["news", "courses", "gear", "tiers"].includes(req.params.kind))
      throw new HttpError(404, "内容不存在。");
    res.json(listContent(db, req.params.kind));
  });
}
