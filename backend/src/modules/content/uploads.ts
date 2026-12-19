import express, {
  type Express,
  type RequestHandler,
  type Response,
} from "express";
import { imageNamePattern } from "@aidapass/shared/articleImages";
import { randomBytes, randomUUID } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { visitorIdFromCookie } from "../auth/visitor";
import { confirmMemberSession } from "../auth/accounts";
import { canReadUpload } from "./attachments";
import { availableWriter } from "../ai/store";
import { canReview } from "../auth/articleRoles";

export const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

/** 按文件头判断真实图片类型，不信任客户端声明的 Content-Type。 */
export function detectImage(buffer: Buffer): keyof typeof imageTypes | null {
  if (
    buffer.length > 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  )
    return "image/jpeg";
  if (
    buffer.length > 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "image/png";
  if (
    buffer.length > 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  if (buffer.length > 6 && /^GIF8[79]a$/.test(buffer.toString("ascii", 0, 6)))
    return "image/gif";
  return null;
}

export function registerImageReads(
  app: Express,
  db: DB,
  uploadDir: string,
  authenticate: RequestHandler,
) {
  app.get(
    "/api/uploads/:name",
    (req, res, next) => {
      res
        .set("Cache-Control", "private, no-store")
        .vary("Cookie")
        .vary("Authorization")
        .vary("X-AidaPass-Account");
      if (!imageNamePattern.test(req.params.name))
        throw new HttpError(404, "图片不存在。");
      if (!req.get("Authorization") && !req.get("X-AidaPass-Account"))
        return next();
      authenticate(req, res, next);
    },
    (req, res) => {
      const name = req.params.name;
      if (
        !canReadUpload(
          db,
          name,
          visitorIdFromCookie(req.get("cookie")),
          res.locals.ownerHash,
          canReview(res.locals.articleRole),
          res.locals.articleRole === "admin",
          res.locals.articleRole === "admin"
            ? availableWriter(db)?.profileId
            : undefined,
        )
      )
        throw new HttpError(404, "图片不存在。");
      sendUpload(res, uploadDir, name);
    },
  );
}

export function registerImageUploads(
  app: Express,
  db: DB,
  uploadDir: string,
  writer: RequestHandler[],
) {
  app.post(
    "/api/uploads",
    ...writer,
    express.raw({ type: Object.keys(imageTypes), limit: "8mb" }),
    (req, res) => {
      // The body can arrive long after the first guard ran. Check the same
      // account again under the write lock before creating the file.
      let written: string | undefined;
      let result;
      try {
        result = db
          .transaction(() => {
            if (res.locals.fixtureIdentity !== true)
              confirmMemberSession(db, req, res.locals.profile.id);
            return saveUpload(
              db,
              uploadDir,
              req.body,
              res.locals.profile.id,
              res.locals.visitorId,
              (name) => {
                written = name;
              },
            );
          })
          .immediate();
      } catch (error) {
        if (written) unlinkSync(join(uploadDir, written));
        throw error;
      }
      res.status(201).json(result);
    },
  );
}
export function sendUpload(res: Response, uploadDir: string, name: string) {
  res.type(name.endsWith(".jpg") ? "jpeg" : name.split(".").pop() || "png");
  res.sendFile(
    name,
    {
      root: uploadDir,
      dotfiles: "deny",
      cacheControl: false,
      lastModified: false,
      etag: false,
    },
    (error) => {
      if (!error || res.headersSent) return;
      res.removeHeader("Content-Range");
      res.removeHeader("Accept-Ranges");
      res.status(404).type("json").json({ error: "图片不存在。" });
    },
  );
}

export function saveUpload(
  db: DB,
  uploadDir: string,
  buffer: unknown,
  profile: string,
  visitor: string | null,
  onCreated: (name: string) => void,
) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0, "请选择图片文件。");
  const mime = detectImage(buffer);
  assert(mime, "只支持 JPG、PNG、WebP 或 GIF 图片。");
  const recent = db
    .prepare(
      visitor === null
        ? "SELECT count(*) AS n FROM uploads WHERE profile_id=? AND created_at>?"
        : "SELECT count(*) AS n FROM uploads WHERE visitor_id=? AND created_at>?",
    )
    .get(
      visitor ?? profile,
      new Date(Date.now() - 3600000).toISOString(),
    ) as any;
  if (recent.n >= 20)
    throw new HttpError(429, "每小时最多上传 20 张图片，请稍后再试。");
  const ext = imageTypes[mime];
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  mkdirSync(uploadDir, { recursive: true, mode: 0o700 });
  const file = openSync(join(uploadDir, name), "wx", 0o600);
  try {
    // Register rollback only for a file we successfully created. Partial
    // writes and SQLite commit errors must not leave untracked uploads.
    onCreated(name);
    writeFileSync(file, buffer);
  } finally {
    closeSync(file);
  }
  db.prepare(
    "INSERT INTO uploads (id,visitor_id,filename,mime,bytes,created_at,profile_id) VALUES (?,?,?,?,?,?,?)",
  ).run(
    randomUUID(),
    visitor,
    name,
    mime,
    buffer.length,
    new Date().toISOString(),
    profile,
  );
  return {
    url: `/api/uploads/${name}`,
    mime,
    bytes: buffer.length,
  };
}
