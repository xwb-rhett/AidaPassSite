import type { Express, RequestHandler } from "express";
import {
  containsModelKey,
  keyProviderMismatch,
} from "@aidapass/shared/modelProviders";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { confirmed } from "../agents/clients";
import { record } from "../agents/security";
import { fields, redactTokens } from "../agents/store";
import { openCredential, sealCredential } from "../auth/credentials";
import type { AdminWrite } from "../operations/routes";
import { imageServices, type ImageProvider } from "./illustration";

type Tool = "search" | "images";
type Config = {
  version: number;
  search: string | null;
  images: string | null;
  imageLimit: number;
};

function settings(db: DB): Config {
  const row = db
    .prepare<[], Config>(
      "SELECT version,search_key AS search,image_key AS images,image_limit AS imageLimit FROM ai_press_tools WHERE id=1",
    )
    .get();
  return row ?? { version: 0, search: null, images: null, imageLimit: 0 };
}

export function imageUsage(db: DB) {
  return db
    .prepare("SELECT count(*) FROM ai_press_calls WHERE kind='image' AND at>=?")
    .pluck()
    .get(new Date().toISOString().slice(0, 10)) as number;
}

// Legacy ciphertext is bare base64 and always belongs to OpenAI. Bind the
// new prefix to the authenticated context so changing it cannot redirect a key.
const seedreamTag = "seedream:";
function providerOf(row: Config): ImageProvider {
  return row.images?.startsWith(seedreamTag) ? "seedream" : "openai";
}

function status(db: DB) {
  const row = settings(db);
  const { version, search, images, imageLimit } = row;
  const imageProvider = providerOf(row);
  return {
    version,
    search: !!search,
    images: !!images,
    imageProvider,
    imageModel: imageServices[imageProvider].model,
    imageLimit,
    imageUsed: imageUsage(db),
  };
}

function scope(tool: Tool, version: number, provider: ImageProvider) {
  const purpose =
    tool === "images" && provider === "seedream" ? "images:seedream" : tool;
  return JSON.stringify(["ai-press", purpose, version]);
}
function open(db: DB, row: Config, tool: Tool) {
  const sealed = row[tool];
  if (!sealed) return;
  const provider = providerOf(row);
  const ciphertext =
    tool === "images" && provider === "seedream"
      ? sealed.slice(seedreamTag.length)
      : sealed;
  return openCredential(
    db,
    scope(tool, row.version, provider),
    ciphertext,
    "采编工具密钥",
  );
}
function saveKey(
  db: DB,
  row: Config,
  tool: Tool,
  input: unknown,
  provider = providerOf(row),
) {
  if (input === null) return null;
  if (tool === "images" && provider !== providerOf(row) && row.images)
    assert(
      typeof input === "string" && input !== open(db, row, tool),
      "切换生图服务商时请填写新服务商的密钥。",
    );
  const key = input === undefined ? open(db, row, tool) : input;
  if (key === undefined) return null;
  assert(
    typeof key === "string" &&
      /^[\x21-\x7e]{8,512}$/.test(key) &&
      redactTokens(key) === key,
    "请输入有效的工具密钥。",
  );
  // Never send an identifiable credential to the other provider.
  if (tool === "search")
    assert(
      /^tvly-/i.test(key) || !containsModelKey(key),
      "检索服务仅使用 Tavily 的密钥。",
    );
  else if (provider === "seedream")
    assert(
      !keyProviderMismatch("doubao", key),
      "请填写火山方舟 Agent Plan 专属 API Key。",
    );
  else
    assert(
      !keyProviderMismatch("openai", key),
      "请填写 OpenAI 图片服务的密钥。",
    );
  const tag = tool === "images" && provider === "seedream" ? seedreamTag : "";
  return tag + sealCredential(db, scope(tool, row.version + 1, provider), key);
}

export function registerPressTools(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
) {
  const path = "/api/operations/ai/tools";
  app.get(path, ...guard, (_req, res) =>
    res.json(
      res.locals.fixtureIdentity
        ? {
            version: 0,
            search: false,
            images: false,
            imageProvider: "openai",
            imageModel: imageServices.openai.model,
            imageLimit: 0,
            imageUsed: 0,
          }
        : status(db),
    ),
  );
  app.put(path, ...guard, (req, res) => {
    if (res.locals.fixtureIdentity || !res.locals.memberId)
      throw new HttpError(403, "仅主站管理员可配置采编工具。");
    res.json(
      confirmed(db, write, req, res, "ai:tools-save", (actorId, body) => {
        fields(body, [
          "version",
          "searchKey",
          "imageKey",
          "imageProvider",
          "imageLimit",
        ]);
        const row = settings(db);
        const { imageLimit, searchKey, imageKey } = body;
        assert(
          typeof body.version === "number" &&
            Number.isSafeInteger(body.version) &&
            body.version >= 0,
          "请提供有效的配置版本。",
        );
        if (body.version !== row.version)
          throw new HttpError(409, "采编工具已更新，请刷新后核对。");
        assert(
          typeof imageLimit === "number" &&
            Number.isInteger(imageLimit) &&
            imageLimit >= 0 &&
            imageLimit <= 50,
          "每日生图上限须为 0 到 50 张。",
        );
        // Unlabelled new keys are from older OpenAI-only clients. Never use
        // such a request to replace an existing Seedream credential.
        const provider =
          body.imageProvider === undefined
            ? providerOf(row)
            : body.imageProvider;
        assert(
          provider === "openai" || provider === "seedream",
          "请选择支持的生图服务商。",
        );
        if (typeof imageKey === "string" && provider === "seedream")
          assert(
            body.imageProvider === provider,
            "提交火山方舟密钥时请选择 Seedream。",
          );
        const search = saveKey(db, row, "search", searchKey),
          images = saveKey(db, row, "images", imageKey, provider);
        const version = row.version + 1;
        db.prepare(
          "INSERT OR REPLACE INTO ai_press_tools(id,version,search_key,image_key,image_limit) VALUES(1,?,?,?,?)",
        ).run(version, search, images, imageLimit);
        record(db, { actorId, action: "ai:tools-save", version });
        return status(db);
      }),
    );
  });
}

function validateToolText(value: string, search?: string, images?: string) {
  if ((search && value.includes(search)) || (images && value.includes(images)))
    throw new HttpError(400, "材料包含工具密钥，已停止执行。");
}

export function validateSavedToolText(db: DB, value: string) {
  const row = settings(db);
  validateToolText(value, open(db, row, "search"), open(db, row, "images"));
}

export function pressTools(db: DB, imagesNeeded: number, preview = false) {
  const row = settings(db);
  const key = open(db, row, "search");
  if (!key) throw new HttpError(409, "请在模型接入中配置 Tavily 搜索密钥。");
  const imageKey = open(db, row, "images");
  if (imagesNeeded && !imageKey)
    throw new HttpError(
      409,
      "请先配置 Seedream 或 OpenAI 生图密钥，或改用图库。",
    );
  if (
    !preview &&
    imagesNeeded &&
    imageUsage(db) + imagesNeeded > row.imageLimit
  )
    throw new HttpError(429, "今日生图额度不足，请减少配图数量或改用图库。");
  return {
    searchKey: key,
    imageProvider: providerOf(row),
    imageKey,
    imageLimit: row.imageLimit,
    checkCurrent() {
      if (settings(db).version !== row.version)
        throw new HttpError(409, "采编工具已变更，本次任务已停止。");
    },
    validate(value: string) {
      validateToolText(value, key, imageKey);
    },
  };
}
