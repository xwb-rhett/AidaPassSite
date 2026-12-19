import express, { type Express } from "express";
import { HttpError } from "./http";

export function installApiMiddleware(
  app: Express,
  origin: string,
  options: { production?: boolean; rateLimit?: number; agentApi?: boolean },
) {
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  const buckets = new Map<string, { count: number; end: number }>();
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "same-origin");
    if (req.path === "/health") return next();
    if (!options.agentApi && /^\/agents\/v1(?:\/|$)/i.test(req.path))
      return res.status(404).json({ error: "接口不存在。" });
    const now = Date.now();
    if (buckets.size > 10000) {
      for (const [k, v] of buckets) if (v.end < now) buckets.delete(k);
    }
    if (buckets.size > 20000)
      return res.status(503).json({ error: "服务繁忙，请稍后重试。" });
    const key = req.ip || "unknown";
    let bucket = buckets.get(key);
    if (!bucket || bucket.end < now) {
      bucket = { count: 0, end: now + 60000 };
      buckets.set(key, bucket);
    }
    if (++bucket.count > (options.rateLimit ?? 180)) {
      res.set("Retry-After", "60");
      return res.status(429).json({ error: "请求较多，请一分钟后重试。" });
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (
        /^\/agents\/v1(?:\/|$)/i.test(req.path) &&
        req.get("content-encoding") &&
        req.get("content-encoding") !== "identity"
      )
        return res.status(415).json({ error: "Agent 接口不支持压缩请求。" });
      if (
        (req.get("origin") !== origin &&
          !(
            !options.production &&
            origin === "http://localhost:3000" &&
            req.get("origin") === "http://127.0.0.1:3000"
          )) ||
        req.get("sec-fetch-site") === "cross-site"
      )
        return res.status(403).json({ error: "请从本站页面提交。" });
      const imageUpload =
        (req.path === "/uploads" ||
          req.path === "/agents/v1/assets" ||
          /^\/operations\/ai\/articles\/[\da-f-]{36}\/images$/i.test(
            req.path,
          )) &&
        req.method === "POST" &&
        /^image\/(?:jpeg|png|webp|gif)$/.test(req.get("content-type") || "");
      if (!imageUpload && !req.is("application/json"))
        return res.status(415).json({ error: "请使用 JSON 请求。" });
    }
    next();
  });
  app.use(express.json({ limit: "128kb" }));
}

export function installErrorHandlers(app: Express) {
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "接口不存在。" }),
  );
  app.use(
    (
      error: any,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        error instanceof HttpError
          ? error.status
          : error.type === "entity.too.large"
            ? 413
            : error.type === "entity.parse.failed"
              ? 400
              : 500;
      if (status === 500)
        console.error("API operation failed:", error.code || error.name);
      res.status(status).json({
        error:
          status === 500
            ? "服务暂时无法处理，请稍后重试。"
            : status === 413
              ? "提交内容过大。"
              : status === 400 && !(error instanceof HttpError)
                ? "提交格式无效。"
                : error.message,
      });
    },
  );
}
