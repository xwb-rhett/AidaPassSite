import { createHash } from "node:crypto";
import express, { type Request, type Response } from "express";
import { categories } from "@aidapass/shared/sections";
import type { DB } from "../../database";
import { hash, plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import { imageTypes } from "../content/uploads";
import {
  type Actor,
  type Transition,
  detail,
  getImage,
  listStories,
  saveDraft,
  saveImage,
  statuses,
  transition,
} from "./store";

export type Client = Actor & { token: string };
const actions = {
  upload: "writer",
  create: "writer",
  revise: "writer",
  submit: "writer",
  review: "reviewer",
  publish: "publisher",
  withdraw: "publisher",
} as const;
type Action = keyof typeof actions;

function numberParam(
  value: unknown,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
) {
  assert(
    typeof value === "string" &&
      /^\d+$/.test(value) &&
      Number(value) >= min &&
      Number(value) <= max,
    "数字参数超出范围。",
  );
  return Number(value);
}

function fingerprint(req: Request, action: Action) {
  const digest = createHash("sha256").update(
    JSON.stringify([action, req.params.id ?? null]),
  );
  if (Buffer.isBuffer(req.body))
    return digest
      .update(req.get("Content-Type") ?? "")
      .update(req.body)
      .digest("hex");
  // All fields are scalar values except for the ordered list of source URLs.
  return digest
    .update(
      JSON.stringify(
        Object.keys(req.body)
          .sort()
          .map((k) => [k, req.body[k]]),
      ),
    )
    .digest("hex");
}

function runWrite(
  db: DB,
  actor: Actor,
  req: Request,
  action: Action,
  now: string,
) {
  switch (action) {
    case "upload":
      return saveImage(db, actor, req.body, req.get("Content-Type") ?? "");
    case "create":
      return saveDraft(db, actor, req.body, now);
    case "revise":
      return saveDraft(db, actor, req.body, now, req.params.id);
    default:
      return transition(db, actor, req.params.id, action, req.body, now);
  }
}

export function sendImage(res: Response, db: DB, name: string, actor?: Actor) {
  const { mime, image } = getImage(db, name, actor);
  res.type(mime).send(image);
}

export function editorialRoutes(db: DB, clients: Client[], notify: () => void) {
  const actors = new Map<string, Actor>();
  const ids = new Set<string>();
  for (const { id, role, token } of clients) {
    if (
      !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
      !["writer", "reviewer", "publisher"].includes(role) ||
      !/^[a-f0-9]{64}$/.test(token) ||
      actors.has(hash(token)) ||
      ids.has(id)
    )
      throw new Error("请检查联调身份、角色及独立密钥。");
    ids.add(id);
    actors.set(hash(token), { id, role });
  }

  const router = express.Router();
  router.use((req, res, next) => {
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(
      req.get("authorization") ?? "",
    )?.[1];
    const actor = token && actors.get(hash(token));
    if (!actor) {
      res.set("WWW-Authenticate", 'Bearer realm="editorial"');
      throw new HttpError(401, "请提供有效的运营凭证。");
    }
    res.locals.actor = actor;
    next();
  });
  router.get("/capabilities", (_req, res) => {
    const actor: Actor = res.locals.actor;
    res.json({
      ...actor,
      section: "news",
      tags: categories.news,
      statuses,
      actions: Object.keys(actions).filter(
        (key) => actions[key as Action] === actor.role,
      ),
    });
  });
  router.get("/submissions", (req, res) => {
    const { status, limit = "20", offset = "0" } = req.query;
    assert(
      status === undefined ||
        (typeof status === "string" && statuses.some((s) => s === status)),
      "稿件状态无效。",
    );
    res.json(
      listStories(
        db,
        res.locals.actor,
        status,
        numberParam(limit, 1, 100),
        numberParam(offset, 0),
      ),
    );
  });
  router.get("/submissions/:id", (req, res) => {
    const version = req.query.version;
    res.json(
      detail(
        db,
        res.locals.actor,
        req.params.id,
        version === undefined ? undefined : numberParam(version, 1),
      ),
    );
  });
  router.get("/assets/:name", (req, res) => {
    sendImage(res, db, req.params.name, res.locals.actor);
  });
  const json = express.json({ limit: "128kb", inflate: false });
  const raw = express.raw({
    type: Object.keys(imageTypes),
    limit: "8mb",
    inflate: false,
  });
  function write(action: Action) {
    const isImage = action === "upload";
    const status = isImage || action === "create" ? 201 : 200;
    return [
      ((req, res, next) => {
        if (res.locals.actor.role !== actions[action])
          throw new HttpError(403, "当前身份无权执行此操作。");
        if (
          req.get("content-encoding") &&
          req.get("content-encoding") !== "identity"
        )
          throw new HttpError(415, "不支持压缩请求。");
        if (
          isImage
            ? !Object.keys(imageTypes).includes(req.get("content-type") ?? "")
            : !req.is("application/json")
        )
          throw new HttpError(
            415,
            isImage ? "请发送 JPG、PNG、WebP 或 GIF 文件。" : "请提交 JSON。",
          );
        next();
      }) as express.RequestHandler,
      isImage ? raw : json,
      ((req, res) => {
        const actor: Actor = res.locals.actor;
        const key = req.get("Idempotency-Key");
        assert(
          key && /^[A-Za-z0-9._:-]{1,96}$/.test(key),
          "请提供有效的 Idempotency-Key。",
        );
        assert(
          isImage ? Buffer.isBuffer(req.body) : plainObject(req.body),
          "请求体无效。",
        );
        if (action !== "create" && !isImage)
          assert(
            Number.isSafeInteger(req.body.version) && req.body.version > 0,
            "请提供正整数版本号。",
          );
        const digest = fingerprint(req, action);
        const receipt = db
          .transaction(() => {
            const prior = db
              .prepare(
                "SELECT fingerprint,result FROM editorial_actions WHERE actor=? AND requestKey=?",
              )
              .get(actor.id, key) as
              { fingerprint: string; result: string } | undefined;
            if (prior) {
              if (digest !== prior.fingerprint)
                throw new HttpError(409, "该幂等键已用于其他请求。");
              return { replay: true, result: JSON.parse(prior.result) };
            }
            const now = new Date().toISOString();
            const result = runWrite(db, actor, req, action, now);
            db.prepare(
              `INSERT INTO editorial_actions(actor,requestKey,fingerprint,action,story,version,note,at,result)
            VALUES(?,?,?,?,?,?,?,?,?)`,
            ).run(
              actor.id,
              key,
              digest,
              action === "review" ? req.body.decision : action,
              "id" in result ? result.id : null,
              "version" in result ? result.version : null,
              req.body.note ?? null,
              now,
              JSON.stringify(result),
            );
            return { replay: false, result };
          })
          .immediate();
        if (receipt.replay) res.set("Idempotency-Replayed", "true");
        else if (action === "publish" || action === "withdraw") notify();
        res.status(status).json(receipt.result);
      }) as express.RequestHandler,
    ];
  }
  router.post("/assets", ...write("upload"));
  router.post("/submissions", ...write("create"));
  router.put("/submissions/:id", ...write("revise"));
  for (const action of [
    "submit",
    "review",
    "publish",
    "withdraw",
  ] as Transition[])
    router.post("/submissions/:id/" + action, ...write(action));
  router.use((_req, _res) => {
    throw new HttpError(404, "运营接口不存在。");
  });
  return router;
}
