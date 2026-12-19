import { randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response, RequestHandler } from "express";
import type { DB } from "../../database";
import { hash, plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import {
  events,
  frozen,
  record,
  setFreeze,
  verificationDenied,
} from "./security";
import { notificationStatus } from "./alerts";
import { consumeCode } from "../auth/credentials";
import type { AdminWrite } from "../operations/routes";
import { fields } from "./store";

export type Agent = {
  id: string;
  name: string;
  role: "writer" | "reviewer";
  profileId: string;
  expiresAt: string;
  actions: string[];
  articleIds: string[];
  articleVersions: number[];
  dailyLimit: number;
};
const columns = `SELECT c.id,c.name,c.role,c.profile_id AS profileId,p.nickname,
  c.created_at AS createdAt,c.expires_at AS expiresAt,c.created_by AS createdBy,c.reason,
  c.revoked_at AS revokedAt,c.revoked_by AS revokedBy,c.revoke_reason AS revokeReason,c.last_used_at AS lastUsedAt
  ,g.owner,g.daily_limit AS dailyLimit,g.actions,c.token_hash='internal:'||c.id AS internal,
  EXISTS(SELECT 1 FROM agent_freezes WHERE scope='client' AND target=c.id) AS clientFrozen,
  EXISTS(SELECT 1 FROM agent_freezes WHERE scope='profile' AND target=c.profile_id) AS profileFrozen,
  (SELECT json_group_array(json_array(article_id,version) ORDER BY rowid)
    FROM agent_assignments WHERE client_id=c.id) AS assignments
  FROM agent_clients c JOIN profiles p ON p.id=c.profile_id
  LEFT JOIN agent_grants g ON g.client_id=c.id`;

type Row = Omit<Agent, "articleIds" | "articleVersions" | "actions"> & {
  actions: string | null;
  assignments: string;
  internal: number;
  clientFrozen: number;
  profileFrozen: number;
  owner: string | null;
  revokedAt: string | null;
  createdBy: string;
};
function decode({ assignments, actions, internal, ...row }: Row) {
  const pairs = JSON.parse(assignments) as [string, number][];
  return {
    ...row,
    ...(internal && { internal: true }),
    owner: row.owner ?? row.createdBy,
    dailyLimit: row.dailyLimit ?? 3,
    actions: JSON.parse(actions ?? "[]") as string[],
    articleIds: pairs.map((pair) => pair[0]),
    articleVersions: pairs.map((pair) => pair[1]),
    clientFrozen: !!row.clientFrozen,
    profileFrozen: !!row.profileFrozen,
  };
}

const writerActions = [
  "upload",
  "create",
  "revise",
  "submit",
  "cancel",
  "withdraw-request",
];

// A machine profile has no interactive login. Its stable id, not a
// token or a changing client name, owns the articles and file references.
export function createClient(
  db: DB,
  actor: string,
  input: unknown,
  internal = false,
) {
  fields(input, [
    "name",
    "role",
    "days",
    "reason", // Accepted from older clients but never persisted.
    "profileId",
    "actions",
    "articleIds",
    "articleVersions",
    "dailyLimit",
    "owner",
  ]);
  const { name, role, days, profileId } = input;
  const {
    actions = [],
    articleIds = [],
    articleVersions = [],
    dailyLimit = 3,
    owner = actor,
  } = input;
  assert(
    Array.isArray(actions) &&
      actions.every((a) =>
        (role === "writer" ? writerActions : ["review"]).includes(a),
      ) &&
      new Set(actions).size === actions.length,
    "操作权限无效。",
  );
  assert(
    Array.isArray(articleIds) &&
      Array.isArray(articleVersions) &&
      articleIds.length === articleVersions.length &&
      articleIds.length <= 50 &&
      new Set(articleIds).size === articleIds.length &&
      articleIds.every(
        (id) => typeof id === "string" && id.length > 0 && id.length <= 64,
      ) &&
      articleVersions.every((v) => Number.isSafeInteger(v) && v > 0) &&
      (role === "reviewer" || !articleIds.length) &&
      (!actions.includes("review") || articleIds.length > 0),
    "请指定有效的待审稿件及对应版本。",
  );
  assert(
    typeof dailyLimit === "number" &&
      Number.isInteger(dailyLimit) &&
      dailyLimit >= 1 &&
      dailyLimit <= 100,
    "每日送审上限为 1–100 篇。",
  );
  assert(
    typeof owner === "string" &&
      owner.trim().length > 0 &&
      owner.trim().length <= 40 &&
      !/[\x00-\x1f\x7f]/.test(owner),
    "请填写 1–40 字的负责人。",
  );
  assert(
    typeof name === "string" &&
      name.trim().length >= 1 &&
      name.trim().length <= 16 &&
      !/[\x00-\x1f\x7f@]/.test(name),
    "请填写 1–16 字的客户端名称，不含邮箱或控制字符。",
  );
  assert(role === "writer" || role === "reviewer", "请选择写稿或审核权限。");
  assert(!internal || role === "writer", "内置 Agent 仅支持采编身份。");
  assert(
    typeof days === "number" &&
      Number.isInteger(days) &&
      days >= 1 &&
      days <= 365,
    "有效期为 1–365 天。",
  );
  assert(
    profileId === undefined ||
      (typeof profileId === "string" && profileId.trim()),
    "接替身份无效。",
  );
  const now = Date.now();
  const at = new Date(now).toISOString();
  const profile = profileId ?? randomUUID();
  if (frozen(db, profile)) throw new HttpError(409, "接入或身份已冻结。");
  if (profileId !== undefined) {
    const previous = db
      .prepare(
        `SELECT id,role,revoked_at,expires_at,token_hash='internal:'||id AS internal
          FROM agent_clients WHERE profile_id=? ORDER BY created_at DESC,rowid DESC`,
      )
      .all(profileId) as {
      id: string;
      role: string;
      internal: number;
      revoked_at: string | null;
      expires_at: string;
    }[];
    if (!previous.length)
      throw new HttpError(404, "未找到可接替的 Agent 身份。");
    if (previous.some((c) => !!c.internal !== internal))
      throw new HttpError(409, "内置与外部 Agent 不能互相接替身份。");
    if (frozen(db, profileId, previous[0].id))
      throw new HttpError(409, "请先核查并解冻当前客户端，再接替授权。");
    if (
      previous.some(
        (c) => c.role !== role || (!c.revoked_at && c.expires_at > at),
      )
    )
      throw new HttpError(409, "接替须使用原角色，且原凭证必须已撤销或到期。");
  } else {
    db.prepare(
      "INSERT INTO profiles (id,owner_hash,nickname) VALUES (?,?,?)",
    ).run(profile, "agent:" + profile, name.trim() + " · AI");
  }
  // A non-digest marker reserves this identity for server-side use only.
  const token = internal ? null : "apagt_" + randomBytes(32).toString("hex");
  const id = randomUUID();
  db.prepare(
    `INSERT INTO agent_clients
      (id,name,role,profile_id,token_hash,created_by,created_at,expires_at,reason)
      VALUES (?,?,?,?,?,?,?,?,'')`,
  ).run(
    id,
    name.trim(),
    role,
    profile,
    token ? hash(token) : "internal:" + id,
    actor,
    at,
    new Date(now + days * 86400000).toISOString(),
  );
  db.prepare(
    "INSERT INTO agent_grants(client_id,actions,owner,daily_limit) VALUES(?,?,?,?)",
  ).run(id, JSON.stringify(actions), owner.trim(), dailyLimit);
  for (const [i, articleId] of articleIds.entries()) {
    const assigned = db
      .prepare(
        `INSERT INTO agent_assignments(client_id,article_id,version)
          SELECT ?,a.id,a.version FROM articles a JOIN article_reviews r ON r.article_id=a.id
          JOIN agent_articles m ON m.article_id=a.id
          WHERE a.id=? AND a.section='news' AND a.version=? AND r.state='pending'
          AND (a.status='published' OR a.hidden_state='draft') AND a.profile_id<>?`,
      )
      .run(id, articleId, articleVersions[i], profile);
    if (!assigned.changes)
      throw new HttpError(409, "待审稿件或版本已变化，请重新选择。");
  }
  const client = decode(db.prepare(columns + " WHERE c.id=?").get(id) as Row);
  record(db, {
    client,
    actorId: actor,
    action: profileId ? "handover" : "grant",
    reason: actions.join(","),
  });
  return { client, token };
}

// Only a server-injected fixture identity may omit the code. A real member
// on the same app (including the local API explorer) still needs a fresh TOTP.
export function confirmed<T>(
  db: DB,
  write: AdminWrite,
  req: Request,
  res: Response,
  action: string,
  apply: (actor: string, body: unknown) => T,
) {
  assert(plainObject(req.body), "请提交有效的操作。");
  const { code, ...body } = req.body;
  if (res.locals.fixtureIdentity === true) {
    assert(
      code === undefined || (typeof code === "string" && /^\d{6}$/.test(code)),
      "请输入六位动态验证码。",
    );
    return write(req, res, (actor) => apply(actor, body));
  }
  const result = write(req, res, (actor) => {
    try {
      consumeCode(db, res.locals.memberId, code);
    } catch (error) {
      if (!(error instanceof HttpError) || ![400, 429].includes(error.status))
        throw error;
      verificationDenied(db, actor, action, error.status);
      return { error };
    }
    // Roll back a conflicted grant or release independently. Once verified,
    // the code cannot be reused on a different operation, even after a 409.
    try {
      return { value: db.transaction(() => apply(actor, body))() };
    } catch (error) {
      return { error };
    }
  });
  // Commit denied events as well, without storing the code or request.
  if ("error" in result) throw result.error;
  return result.value;
}

export function registerAgentClients(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  enabled: boolean,
  write: AdminWrite,
) {
  app.get("/api/operations/agents", ...guard, (_req, res) => {
    res.json({
      enabled,
      frozen: frozen(db),
      notifications: notificationStatus(db),
      alertCount: db
        .prepare("SELECT count(*) FROM agent_events WHERE outcome='alert'")
        .pluck()
        .get(),
      items: (
        db
          .prepare(columns + " ORDER BY c.created_at DESC,c.rowid DESC")
          .all() as Row[]
      ).map(decode),
    });
  });
  app.get("/api/operations/agents/events", ...guard, (req, res) => {
    res.json(events(db, req.query));
  });
  app.post("/api/operations/agents/freeze", ...guard, (req, res) => {
    const apply = (actor: string, input: unknown) =>
      setFreeze(db, actor, input);
    if (req.body?.frozen === false) {
      const scope = req.body.scope;
      assert(["all", "client", "profile"].includes(scope), "冻结操作无效。");
      res.json(confirmed(db, write, req, res, "unfreeze:" + scope, apply));
    } else res.json(write(req, res, (actor) => apply(actor, req.body)));
  });
  app.post("/api/operations/agents", ...guard, (req, res) => {
    if (!enabled) throw new HttpError(403, "服务端尚未启用 Agent 接入。");
    const action = req.body?.profileId === undefined ? "grant" : "handover";
    const result = confirmed(db, write, req, res, action, (actor, input) =>
      createClient(db, actor, input),
    );
    res.status(201).json(result);
  });
  app.post("/api/operations/agents/:id/revoke", ...guard, (req, res) => {
    fields(req.body, ["reason"]);
    const client = write(req, res, (revokedBy) => {
      const row = db.prepare(columns + " WHERE c.id=?").get(req.params.id) as
        Row | undefined;
      if (!row) throw new HttpError(404, "未找到客户端。");
      if (row.revokedAt) throw new HttpError(409, "该凭证已撤销。");
      const revokedAt = new Date().toISOString();
      db.prepare(
        "UPDATE agent_clients SET revoked_at=?,revoked_by=?,revoke_reason='' WHERE id=?",
      ).run(revokedAt, revokedBy, row.id);
      db.prepare(
        "UPDATE agent_sessions SET expires_at=min(expires_at,?) WHERE client_id=?",
      ).run(revokedAt, row.id);
      record(db, { client: row, actorId: revokedBy, action: "revoke" });
      return { ...decode(row), revokedAt, revokedBy, revokeReason: "" };
    });
    res.json(client);
  });
}

export function authenticateAgent(
  db: DB,
  authorization: string | undefined,
  exchange = false,
): Agent {
  const token = (
    exchange
      ? /^Bearer (apagt_[a-f0-9]{64})$/i
      : /^Bearer (apacc_[a-f0-9]{64})$/i
  ).exec(authorization ?? "")?.[1];
  return activeClient(db, exchange ? "token" : "session", token && hash(token));
}

export function activeWriter(db: DB, clientId: string): Agent {
  return activeClient(db, "internal", clientId);
}

const credentials = {
  internal: "c.id=@key AND c.role='writer' AND c.token_hash='internal:'||c.id",
  token: "c.token_hash=@key",
  session: `c.token_hash<>'internal:'||c.id AND c.id=(
    SELECT client_id FROM agent_sessions WHERE digest=@key AND expires_at>@now)`,
};
function activeClient(
  db: DB,
  mode: keyof typeof credentials,
  key?: string,
): Agent {
  const now = new Date().toISOString();
  const row =
    key &&
    (db
      .prepare(
        `${columns} WHERE g.client_id IS NOT NULL AND c.revoked_at IS NULL
          AND c.expires_at>@now AND ${credentials[mode]}`,
      )
      .get({ key, now }) as Row | undefined);
  if (!row || frozen(db, row.profileId, row.id))
    throw new HttpError(401, "Agent 凭证无效、已到期或已撤销。");
  const {
    id,
    name,
    role,
    profileId,
    expiresAt,
    actions,
    articleIds,
    articleVersions,
    dailyLimit,
  } = decode(row);
  db.prepare("UPDATE agent_clients SET last_used_at=? WHERE id=?").run(now, id);
  return {
    id,
    name,
    role,
    profileId,
    expiresAt,
    actions,
    articleIds,
    articleVersions,
    dailyLimit,
  };
}
export function exchangeToken(db: DB, client: Agent, input: unknown) {
  fields(input, []);
  const accessToken = "apacc_" + randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Math.min(Date.now() + 900000, Date.parse(client.expiresAt)),
  ).toISOString();
  db.prepare("DELETE FROM agent_sessions WHERE expires_at<=?").run(
    new Date().toISOString(),
  );
  db.prepare(
    "INSERT INTO agent_sessions(digest,client_id,expires_at) VALUES (?,?,?)",
  ).run(hash(accessToken), client.id, expiresAt);
  return { accessToken, expiresAt };
}
