import express from "express";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApp, verifyEmail } from "../backend/dist/app.js";
import { registerColumnMotion } from "./column-motion.mjs";
import { sandboxCookies } from "./sandbox-cookies.mjs";

export function createColumnApp(db, { port, webRoot, uploadDir, localSignup }) {
  const host = "127.0.0.1:" + port;
  const origin = "http://" + host;
  const app = express();
  if (localSignup) {
    if (
      process.env.NODE_ENV === "production" ||
      process.env.EMAIL_API_URL ||
      process.env.EMAIL_API_KEY ||
      process.env.EMAIL_FROM
    )
      throw new Error("本机注册仅可用于未配置发信服务的独立栏目预览。");
    app.use((req, res, next) => {
      if (req.get("host") !== host || req.socket.remoteAddress !== "127.0.0.1")
        return res.sendStatus(403);
      next();
    });
    app.use(sandboxCookies(port, "columns"));
    app.get("/login.html", (_req, res) => {
      const html = readFileSync(join(webRoot, "login.html"), "utf8");
      res
        .set("Cache-Control", "no-store")
        .type("html")
        .send(html.replace("<body>", "<body data-local-signup>"));
    });
  }
  const api = createApp(db, {
    origin,
    uploadDir,
    // Consume the freshly issued link once. The browser never receives the token.
    sendRegistrationMail: localSignup
      ? async (_to, url, kind) => {
          const link = new URL(url);
          if (
            kind !== "verify" ||
            link.origin !== origin ||
            !link.hash.startsWith("#verify=")
          )
            throw new Error("仅支持本机新账号验证。");
          verifyEmail(db, link.hash.slice("#verify=".length));
        }
      : undefined,
  });
  app.once("shutdown", () => api.emit("shutdown"));
  app.use(api);
  if (process.env.PREVIEW_MOTION !== "system")
    registerColumnMotion(app, webRoot);
  app.use(express.static(webRoot));
  app.get("*", (_req, res) => res.sendFile(join(webRoot, "index.html")));
  return app;
}
