import { createHash } from "node:crypto";
import type { DB } from "../../database";
import { hash, plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import { activeWriter, authenticateAgent, type Agent } from "./clients";
import {
  budget,
  checkSubmissions,
  checkTraffic,
  denied,
  record,
} from "./security";
import { change, current, type Action } from "./submissions";
import type { Input } from "./store";

type Context = { action: string; articleId?: string; version?: unknown } & (
  { clientId: string } | { authorization?: string }
);

// One snapshot covers the fresh grant, usage limits, change, receipt and audit.
// A failed write rolls back before the denial is logged.
export function agentOperation<T>(
  db: DB,
  context: Context,
  execute: (client: Agent) => T,
) {
  const { action } = context;
  const articleId =
    context.articleId && /^[a-f0-9-]{36}$/i.test(context.articleId)
      ? context.articleId
      : undefined;
  const version =
    typeof context.version === "number" && Number.isSafeInteger(context.version)
      ? context.version
      : undefined;
  let client: Agent | undefined;
  try {
    return db
      .transaction(() => {
        client =
          "clientId" in context
            ? activeWriter(db, context.clientId)
            : authenticateAgent(db, context.authorization, action === "token");
        checkTraffic(db, client);
        const value = execute(client);
        const result = value as {
          id?: string;
          version?: number;
          replayed?: boolean;
        };
        const requestId = record(db, {
          client,
          action,
          articleId: result.version ? result.id : articleId,
          version: result.version ?? version,
          reason: result.replayed ? "幂等重放" : "",
        });
        return { value, requestId };
      })
      .immediate();
  } catch (error) {
    const requestId = denied(
      db,
      { client, action, articleId, version },
      error,
      "clientId" in context ? context : context.authorization,
    );
    return { error, requestId };
  }
}

type Submission = { action: Action; articleId?: string; body: Input };
type Upload = { action: "upload"; body: Buffer; mime?: string; bytes: number };

export function permitted(client: Agent, action: Action | "upload") {
  if (!client.actions.includes(action))
    throw new HttpError(403, "当前客户端无权执行此操作。");
}

function digest(input: Submission | Upload) {
  const sha = createHash("sha256").update(
    JSON.stringify([
      input.action,
      input.action === "upload" ? null : (input.articleId ?? null),
    ]),
  );
  if (input.action === "upload") {
    assert(Buffer.isBuffer(input.body) && input.body.length, "请上传图片。");
    sha.update(input.mime ?? "").update(input.body);
  } else {
    const { body } = input;
    assert(plainObject(body), "请提交 JSON 对象。");
    sha.update(
      JSON.stringify(
        Object.keys(body)
          .sort()
          .map((k) => [k, body[k]]),
      ),
    );
  }
  return sha.digest("hex");
}

// Called only inside agentOperation. Replays still check today's permissions
// and the article scope, without spending a second submission allowance.
export function withReceipt<T extends object>(
  db: DB,
  client: Agent,
  key: string | undefined,
  input: Submission | Upload,
  apply: () => T,
) {
  const { action } = input;
  permitted(client, action);
  assert(
    key && /^[A-Za-z0-9._:-]{1,96}$/.test(key),
    "请提供有效的 Idempotency-Key。",
  );
  const requestKey = hash(key);
  const fingerprint = digest(input);
  const previous = db
    .prepare(
      "SELECT fingerprint,result FROM agent_receipts WHERE client_id=? AND request_key=?",
    )
    .get(client.id, requestKey) as
    { fingerprint: string; result: string } | undefined;
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      throw new HttpError(409, "该幂等键已用于其他请求。");
    const result = JSON.parse(previous.result) as T;
    if ("id" in result && typeof result.id === "string")
      current(db, result.id, client);
    return { ...result, replayed: true };
  }
  budget(db, client, action, input.action === "upload" ? input.bytes : 0);
  const result = apply();
  db.prepare(
    `INSERT INTO agent_receipts
    (client_id,request_key,fingerprint,action,article_id,version,at,result)
    VALUES(?,?,?,?,?,?,?,?)`,
  ).run(
    client.id,
    requestKey,
    fingerprint,
    action,
    "id" in result ? result.id : null,
    "version" in result ? result.version : null,
    new Date().toISOString(),
    JSON.stringify(result),
  );
  if (action === "submit") checkSubmissions(db, client);
  return { ...result, replayed: false };
}

export function writeSubmission(
  db: DB,
  client: Agent,
  uploadDir: string,
  key: string | undefined,
  input: Submission,
) {
  return withReceipt(db, client, key, input, () =>
    change(db, client, input.action, input.body, uploadDir, input.articleId),
  );
}

export function runWriterTool(
  db: DB,
  clientId: string,
  uploadDir: string,
  action: "create" | "revise" | "submit",
  body: Input,
  key: string,
  articleId?: string,
) {
  const result = agentOperation(
    db,
    { clientId, action, articleId, version: body.version },
    (client) => {
      if (!["create", "revise", "submit"].includes(action))
        throw new HttpError(403, "内置采编没有此工具。");
      assert(
        action === "create" ? articleId === undefined : !!articleId,
        "稿件目标无效。",
      );
      return writeSubmission(db, client, uploadDir, key, {
        action,
        body,
        articleId,
      });
    },
  );
  if ("error" in result) throw result.error;
  return result.value;
}
