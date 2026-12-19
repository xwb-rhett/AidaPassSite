import express, { type ErrorRequestHandler } from "express";
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { DB } from "../../database";
import { installErrorHandlers } from "../../middleware/api";
import { HttpError } from "../../middleware/http";
import { registerCatalog } from "../content/catalog";
import { registerArticleReads } from "../content/articles";
import { registerFeed } from "../content/feed";
import { stateFor } from "../user/state";
import { editorialRoutes, sendImage, type Client } from "./routes";
import { initEditorial } from "./store";

const prefix = "/api/editorial/v1";

// Separate entry point. No authentication fallback, browser publishing routes or
// production deployment switch. Only public reads use the main site's handlers.
export function createEditorialLab(db: DB, clients: Client[], webDir?: string) {
  if (process.env.NODE_ENV === "production")
    throw new Error("生产环境禁用前线联调。");
  if (!db.memory && basename(db.name) !== "editorial-local.sqlite")
    throw new Error("前线联调需要独立数据库。");
  const spec = JSON.parse(
    readFileSync(
      new URL(import.meta.resolve("@aidapass/shared/editorial.openapi.json")),
      "utf8",
    ),
  );
  initEditorial(db);
  const app = express();
  app.disable("x-powered-by");
  let reset = 0,
    count = 0;
  app.use((req, res, next) => {
    const host = req.get("host");
    const origin = req.get("origin");
    const port = req.socket.localPort;
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      (host !== "127.0.0.1:" + port && host !== "localhost:" + port) ||
      (origin !== undefined && origin !== "http://" + host) ||
      Object.keys(req.headers).some((k) =>
        /^(forwarded|via|x-real-ip|x-forwarded-.*)$/.test(k),
      ) ||
      req.get("sec-fetch-site") === "cross-site"
    )
      throw new HttpError(403, "前线联调仅允许本机直连。");
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-AidaPass-Mode": "editorial-local",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    const now = Date.now();
    if (now >= reset) {
      count = 0;
      reset = now + 60000;
    }
    if (req.path.startsWith("/api/") && ++count > 180) {
      res.set("Retry-After", String(Math.ceil((reset - now) / 1000)));
      throw new HttpError(429, "请求过多，请稍后重试。");
    }
    next();
  });
  app.get("/openapi.json", (req, res) => {
    res.json({
      ...spec,
      servers: [{ url: "http://127.0.0.1:" + req.socket.localPort + prefix }],
    });
  });
  app.get("/api/health", (_req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok", mode: "editorial-local" });
  });
  registerCatalog(app, db);
  const notify = registerFeed(app, db);
  registerArticleReads(app, db);
  app.get("/api/uploads/:name", (req, res) =>
    sendImage(res, db, req.params.name),
  );
  app.get("/api/me/state", (_req, res) => res.json(stateFor(db, "")));
  app.get("/api/requests", (_req, res) => res.json([]));
  // The news bundle checks login on load. Never use a main-site cookie here.
  app.get("/api/auth/session", (_req, res) => res.json({ user: null }));
  app.use(
    prefix,
    editorialRoutes(db, clients, () => notify("news")),
  );
  const encodingErrors: ErrorRequestHandler = (err, _req, _res, next) =>
    next(err.status === 415 ? new HttpError(415, "请使用 UTF-8 编码。") : err);
  app.use(encodingErrors);
  installErrorHandlers(app);
  if (webDir) {
    // Keep device pairing and any other main-site scripts out of the lab.
    const page = readFileSync(resolve(webDir, "index.html"), "utf8").replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/gi,
      (tag) => (/\bsrc=["']\/assets\//.test(tag) ? tag : ""),
    );
    app.use(
      "/assets",
      express.static(resolve(webDir, "assets"), { cacheControl: false }),
    );
    app.get(["/", "/news", "/news/:id"], (_req, res) =>
      res.type("html").send(page),
    );
  }
  return app;
}
