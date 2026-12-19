import express, { type Express, type RequestHandler } from "express";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { containsModelKey } from "@aidapass/shared/modelProviders";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { runWriterTool, permitted } from "../agents/execution";
import { budget, record } from "../agents/security";
import { fields, redactTokens } from "../agents/store";
import { current, validateSources } from "../agents/submissions";
import { imageTypes, saveUpload } from "../content/uploads";
import type { AdminWrite } from "../operations/routes";
import { changeVersion } from "../operations/store";
import { writerArticle } from "./editorial";
import type { Model } from "./model";
import { writer } from "./store";

function editable(db: DB, id: string) {
  const client = writer(db);
  permitted(client, "revise");
  const row = current(db, id, client);
  if (row.status !== "draft" && row.status !== "rejected")
    throw new HttpError(409, "仅可编辑草稿和已退回稿件，请刷新后核对。");
  return client;
}

function save(
  db: DB,
  id: string,
  actorId: string,
  input: unknown,
  model?: Model,
) {
  fields(input, [
    "requestId",
    "title",
    "summary",
    "tag",
    "body",
    "sources",
    "cover",
    "version",
  ]);
  const { requestId, ...content } = input;
  assert(
    typeof requestId === "string" &&
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(requestId),
    "请提供任务 UUID。",
  );
  changeVersion(content.version, 1);
  validateSources(content.sources);
  assert(
    content.cover === null || typeof content.cover === "string",
    "请指定封面或清除封面。",
  );
  for (const value of [
    content.title,
    content.summary,
    content.tag,
    content.body,
    ...content.sources,
  ]) {
    assert(
      typeof value === "string" &&
        !containsModelKey(value) &&
        redactTokens(value) === value,
      "请核对稿件字段，勿填写凭证。",
    );
    model?.validate?.(value);
  }
  const client = editable(db, id);
  const result = runWriterTool(
    db,
    client.id,
    "",
    "revise",
    content,
    "edit:" + requestId,
    id,
  );
  const article = writerArticle(db, client, id);
  if (result.version !== article.version)
    throw new HttpError(409, "稿件已有更新，请刷新后核对。");
  if (!result.replayed)
    record(db, {
      actorId,
      action: "ai:draft-edit",
      articleId: id,
      version: result.version,
    });
  return article;
}

export function registerManuscripts(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
  uploadDir: string,
  model: (demo: boolean) => Model | undefined,
) {
  const path = "/api/operations/ai/articles/:id";
  app.put(path, ...guard, (req, res) => {
    res.json(
      write(req, res, (actor) =>
        save(
          db,
          req.params.id,
          actor,
          req.body,
          model(!!res.locals.fixtureIdentity),
        ),
      ),
    );
  });
  app.post(
    path + "/images",
    ...guard,
    express.raw({ type: Object.keys(imageTypes), limit: "8mb" }),
    (req, res) => {
      // Upload as the internal author. Never reassign the operator's personal files.
      let created: string | undefined;
      let result;
      try {
        result = write(req, res, (actorId) => {
          const client = editable(db, req.params.id);
          assert(Buffer.isBuffer(req.body), "请上传图片文件。");
          budget(db, client, "upload", req.body.length);
          const saved = saveUpload(
            db,
            uploadDir,
            req.body,
            client.profileId,
            null,
            (name) => {
              created = name;
            },
          );
          assert(
            req.get("content-type") === saved.mime,
            "图片内容与文件类型不匹配。",
          );
          record(db, {
            actorId,
            action: "ai:draft-image",
            articleId: req.params.id,
          });
          return saved;
        });
      } catch (error) {
        if (created) unlinkSync(join(uploadDir, created));
        throw error;
      }
      res.status(201).json(result);
    },
  );
}
