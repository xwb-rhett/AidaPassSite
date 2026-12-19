import express, { type ErrorRequestHandler, type Request } from "express";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import { initSandbox, productImages } from "./catalog";
import { shopRoutes } from "./routes";
import type { Actor } from "./types";

// This entry point is not imported by the main website or its release bundle.
function sandboxActor(req: Request): Actor {
  switch (req.get("Authorization")) {
    case "Bearer demo-buyer":
      return { role: "buyer", id: "buyer" };
    case "Bearer demo-other":
      return { role: "buyer", id: "other" };
    case "Bearer demo-operator":
      return { role: "operator", id: "operator" };
    default:
      throw new HttpError(401, "请选择联调身份。");
  }
}
export function createSandbox(
  db: DB,
  clock: () => number = Date.now,
  paths?: { consoleDir: string; imageDir: string },
) {
  if (process.env.NODE_ENV === "production")
    throw new Error("生产环境不启用交易联调。");
  if (
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT IN ('shop_skus','shop_orders','shop_retries') AND name NOT GLOB 'sqlite_*' LIMIT 1",
      )
      .get()
  )
    throw new Error("交易联调只允许使用独立的测试数据库。");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  initSandbox(db);
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const host = req.get("host") || "";
    const origin = req.get("origin");
    if (
      !/^(127\.0\.0\.1|localhost):[0-9]+$/.test(host) ||
      (origin && origin !== "http://" + host) ||
      req.get("sec-fetch-site") === "cross-site"
    )
      throw new HttpError(403, "仅限本机同源联调。");
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      "X-AidaPass-Mode": "sandbox",
    });
    next();
  });
  app.use(
    "/api/shop",
    (req, _res, next) => {
      if (req.method === "POST" && !req.is("application/json"))
        throw new HttpError(415, "请使用 application/json 提交请求体。");
      next();
    },
    express.json({ limit: "24kb" }),
    shopRoutes(db, sandboxActor, clock),
  );
  const spec = fileURLToPath(
    import.meta.resolve("@aidapass/shared/openapi.json"),
  );
  app.get("/openapi.json", (_req, res) =>
    res.sendFile(spec, { cacheControl: false }),
  );
  if (paths) {
    for (const [file, route] of Object.entries(productImages)) {
      app.get(route, (_req, res) =>
        res.sendFile(resolve(paths.imageDir, file)),
      );
    }
    app.use(
      express.static(paths.consoleDir, {
        cacheControl: false,
        etag: false,
      }),
    );
  }
  app.use((_req, res) => res.status(404).json({ error: "联调接口不存在。" }));
  const handle: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "请求体应为 JSON。" });
    if (err.type === "entity.too.large")
      return res.status(413).json({ error: "请求体过大。" });
    if (err.status === 415)
      return res.status(415).json({ error: "请求编码不受支持。" });
    console.error("shop sandbox:", err.code ?? err.name);
    return res.status(500).json({ error: "联调服务发生错误。" });
  };
  app.use(handle);
  return app;
}
