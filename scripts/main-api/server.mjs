import express from "express";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tsImport } from "tsx/esm/api";
import { sandboxCookies } from "../sandbox-cookies.mjs";
import { spec } from "./contract.mjs";

const { createApp, bootstrapOwner } = await tsImport(
  "../../backend/src/app.ts",
  import.meta.url,
);
const { openDatabase } = await tsImport(
  "../../backend/src/database/index.ts",
  import.meta.url,
);
const host = "127.0.0.1";
const uiDir = fileURLToPath(new URL("./ui/", import.meta.url));
// Leave demo-a unmapped to exercise the default author role.
const articleRoles = {
  "demo-b": "reviewer",
  "demo-admin": "admin",
  "demo-creator": "creator",
  "demo-writer": "agent-writer",
  "demo-reviewer": "agent-reviewer",
};

export async function startDocs(
  port = 3137,
  { owner, aiModel, modelFetch } = {},
) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("API_DOCS_PORT 必须是有效端口。");
  const server = createServer().listen(port, host);
  await once(server, "listening");
  const authority = host + ":" + server.address().port;
  const origin = "http://" + authority;
  let db, api, dir;
  async function close() {
    api?.emit("shutdown");
    const done = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await done;
    db?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
  try {
    db = openDatabase(":memory:");
    // The contract test can supply fresh credentials. No owner on CLI startup.
    if (owner) await bootstrapOwner(db, owner);
    db.prepare(
      `
      INSERT INTO articles (id,idempotency_key,payload_hash,section,title,summary,body,tag,author,created_at)
      VALUES ('sample-news-docs','sample-news-docs','sample','news','前线排版样稿',
        '用于验证样稿展示设置。','本篇仅供本机接口调试。','产品发布','演示编辑部',?)
    `,
    ).run(new Date().toISOString());
    dir = mkdtempSync(join(tmpdir(), "aidapass-docs-"));
    let mail = null;
    api = createApp(db, {
      origin,
      articleRoles,
      aiModel,
      // Local docs never forward credentials to a real provider.
      modelFetch:
        modelFetch ?? (async () => new Response(null, { status: 403 })),
      agentApi: true,
      uploadDir: dir,
      profileFetch: async (_url, options) => {
        const token = new Headers(options.headers).get("authorization");
        const sub = token?.startsWith("Bearer ") && token.slice(7);
        if (sub && (sub === "demo-a" || Object.hasOwn(articleRoles, sub)))
          return Response.json({ sub });
        return new Response(null, { status: 401 });
      },
      sendMail: async (_to, url, kind) => {
        const link = new URL(url);
        // Login links hold the token in the fragment. The ability app uses a query.
        const fragment = new URLSearchParams(link.hash.slice(1));
        mail = {
          kind,
          source: fragment.has(kind) ? "member" : "ability",
          token: fragment.get(kind) ?? link.searchParams.get(kind),
        };
      },
    });
    const app = express();
    app.disable("x-powered-by");
    app.use((req, res, next) => {
      const openingDocs =
        req.method === "GET" &&
        req.get("sec-fetch-mode") === "navigate" &&
        ["/", "/openapi.json"].includes(req.path);
      if (
        req.get("host") !== authority ||
        (req.get("origin") && req.get("origin") !== origin) ||
        (!openingDocs &&
          ["cross-site", "same-site"].includes(req.get("sec-fetch-site")))
      )
        return res.status(403).json({ error: "仅限本机同源访问。" });
      res.set({
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      });
      next();
    });
    app.get("/openapi.json", (_req, res) => res.json(spec));
    app.get("/__docs/mail", (_req, res) => res.json({ mail }));
    for (const asset of ["swagger-ui.css", "swagger-ui-bundle.js"]) {
      const path = fileURLToPath(
        import.meta.resolve("swagger-ui-dist/" + asset),
      );
      app.get("/" + asset, (_req, res) => res.sendFile(path));
    }
    app.use(
      express.static(uiDir, { index: "index.html", cacheControl: false }),
    );
    app.use(sandboxCookies(server.address().port, "docs"), api);
    server.on("request", app);
    return { origin, api, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (import.meta.main) {
  const { origin, close } = await startDocs(
    Number(process.env.API_DOCS_PORT || 3137),
  );
  console.log("AidaPass 主站 Swagger UI  " + origin + "/");
  console.log("本机临时数据库 · 模拟账号和邮件 · Ctrl+C 停止并清除本次数据");
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, close);
}
