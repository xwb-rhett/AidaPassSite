import express, {
  type Express,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { categories } from "@aidapass/shared/sections";
import { imageNamePattern } from "@aidapass/shared/articleImages";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { canReadUpload } from "../content/attachments";
import {
  detectImage,
  imageTypes,
  saveUpload,
  sendUpload,
} from "../content/uploads";
import { authenticateAgent, exchangeToken, type Agent } from "./clients";
import {
  detail,
  list,
  overview,
  reviewerAsset,
  activeScope,
  type Action,
} from "./submissions";
import { denied } from "./security";
import {
  agentOperation,
  permitted,
  withReceipt,
  writeSubmission,
} from "./execution";
import sharp from "sharp";
type Write = Action | "upload";

function canView(db: DB, client: Agent, name: string) {
  if (!imageNamePattern.test(name)) return false;
  if (client.role === "writer") {
    const owner = db
      .prepare("SELECT owner_hash FROM profiles WHERE id=?")
      .pluck()
      .get(client.profileId) as string;
    return (
      !!db
        .prepare("SELECT 1 FROM uploads WHERE filename=? AND profile_id=?")
        .get(name, client.profileId) && canReadUpload(db, name, null, owner)
    );
  }
  return reviewerAsset(db, client, name);
}

async function sanitize(input: Buffer, mime: string | undefined) {
  assert(
    Buffer.isBuffer(input) && detectImage(input) === mime,
    "图片格式与声明不一致。",
  );
  try {
    const decoder = sharp(input, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const meta = await decoder.metadata();
    if (
      !meta.width ||
      !meta.height ||
      meta.width > 8192 ||
      meta.height > 8192 ||
      (meta.pages ?? 1) > 1
    )
      throw new Error();
    if (meta.format !== mime?.slice(6)) throw new Error();
    const file = await decoder.rotate().toBuffer();
    if (file.length > 8 * 1024 * 1024 || detectImage(file) !== mime)
      throw new Error();
    return file;
  } catch {
    throw new HttpError(
      400,
      "请上传可完整解码的单帧图片，最长边 8192，最多 1600 万像素。",
    );
  }
}

export function registerAgentApi(app: Express, db: DB, uploadDir: string) {
  const capabilities = (client: Agent) => ({
    ...activeScope(db, client),
    section: "news",
    tags: categories.news,
  });
  function operation(
    action: string,
    execute: (client: Agent, req: Request, res: Response) => unknown,
  ): RequestHandler {
    return (req, res) => {
      try {
        const result = agentOperation(
          db,
          {
            authorization: req.get("authorization"),
            action,
            articleId: req.params.id,
            version: req.body?.version,
          },
          (client) => execute(client, req, res),
        );
        res.set("X-Request-Id", result.requestId);
        if ("error" in result) throw result.error;
        const { value } = result;
        delete res.locals.written;
        if (action === "asset") {
          res.set("Cache-Control", "private, no-store").vary("Authorization");
          sendUpload(res, uploadDir, req.params.name);
        } else if (value && typeof value === "object" && "replayed" in value) {
          const { replayed, ...body } = value;
          if (replayed) res.set("Idempotency-Replayed", "true");
          res
            .status(action === "create" || action === "upload" ? 201 : 200)
            .json(body);
        } else res.json(value);
      } catch (error) {
        if (res.locals.written) unlinkSync(join(uploadDir, res.locals.written));
        throw error;
      }
    };
  }
  app.post(
    "/api/agents/v1/token",
    operation("token", (client, req) => exchangeToken(db, client, req.body)),
  );
  app.get(
    "/api/agents/v1/capabilities",
    operation("capabilities", capabilities),
  );
  app.get(
    "/api/agents/v1/status",
    operation("status", (client) => ({
      ...capabilities(client),
      ...overview(db, client),
    })),
  );
  app.get(
    "/api/agents/v1/submissions",
    operation("list", (client, req) => list(db, client, req.query)),
  );
  app.get(
    "/api/agents/v1/submissions/:id",
    operation("detail", (client, req) => detail(db, client, req.params.id)),
  );
  app.get(
    "/api/agents/v1/assets/:name",
    operation("asset", (client, req) => {
      if (!canView(db, client, req.params.name))
        throw new HttpError(404, "图片不存在或无法访问。");
      return {};
    }),
  );

  function write(action: Write): RequestHandler {
    return operation(action, (client, req, res) => {
      const key = req.get("Idempotency-Key");
      if (action !== "upload")
        return writeSubmission(db, client, uploadDir, key, {
          action,
          articleId: req.params.id,
          body: req.body,
        });
      return withReceipt(
        db,
        client,
        key,
        {
          action,
          body: req.body,
          mime: req.get("content-type"),
          bytes: res.locals.cleaned.length,
        },
        () =>
          saveUpload(
            db,
            uploadDir,
            res.locals.cleaned,
            client.profileId,
            null,
            (name) => {
              res.locals.written = name;
            },
          ),
      );
    });
  }
  app.post(
    "/api/agents/v1/assets",
    (req, res, next) => {
      let client: Agent | undefined;
      try {
        client = authenticateAgent(db, req.get("authorization"));
        permitted(client, "upload");
        if (!Object.hasOwn(imageTypes, req.get("content-type") ?? ""))
          throw new HttpError(415, "请上传原始图片。");
        res.locals.client = client;
        next();
      } catch (error) {
        res.set(
          "X-Request-Id",
          denied(
            db,
            { client, action: "upload" },
            error,
            req.get("authorization"),
          ),
        );
        next(error);
      }
    },
    express.raw({
      type: Object.keys(imageTypes),
      limit: "8mb",
      inflate: false,
    }),
    (req, res, next) => {
      sanitize(req.body, req.get("content-type"))
        .then((cleaned) => {
          res.locals.cleaned = cleaned;
          next();
        })
        .catch((error) => {
          try {
            res.set(
              "X-Request-Id",
              denied(
                db,
                { client: res.locals.client, action: "upload" },
                error,
              ),
            );
          } catch (e) {
            return next(e);
          }
          next(error);
        });
    },
    write("upload"),
  );
  app.post("/api/agents/v1/submissions", write("create"));
  app.put("/api/agents/v1/submissions/:id", write("revise"));
  app.post("/api/agents/v1/submissions/:id/submit", write("submit"));
  app.post("/api/agents/v1/submissions/:id/review", write("review"));
  app.post("/api/agents/v1/submissions/:id/cancel", write("cancel"));
  app.post(
    "/api/agents/v1/submissions/:id/withdraw-request",
    write("withdraw-request"),
  );
}
