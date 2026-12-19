import { articleRoles, type ArticleRole } from "@aidapass/shared/articlePolicy";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { changeVersion, page, selectPage } from "./store";
import { consumeCode } from "../auth/credentials";
import { revokeAll } from "../auth/accountStore";

type Config = ReadonlyMap<string, ArticleRole>;
type Member = {
  id: string;
  nickname: string;
  role: ArticleRole;
  version: number;
  editable: number;
};

const latest = `LEFT JOIN profile_role_history h ON h.id=(
  SELECT id FROM profile_role_history WHERE profile_id=p.id ORDER BY version DESC LIMIT 1
)`;

// Re-read the current grant for each verified request, including existing
// sessions, pending-image requests and the original review API.
export function resolveRole(db: DB, configured: Config) {
  const read = db
    .prepare(
      `SELECT CASE WHEN u.number='000000' THEN 'admin' ELSE h.to_role END
      FROM profiles p ${latest} LEFT JOIN site_accounts u ON u.profile_id=p.id WHERE p.owner_hash=?`,
    )
    .pluck();
  return (hash: string) =>
    configured.get(hash) ??
    (read.get(hash) as ArticleRole | null | undefined) ??
    "author";
}

const memberSql = `SELECT p.id,p.nickname,
  CASE WHEN u.number='000000' THEN 'admin' ELSE coalesce('agent-'||agent.role,c.value,h.to_role,'author') END AS role,
  coalesce(h.version,0) AS version,(agent.role IS NULL AND c.key IS NULL AND p.id<>@actor
    AND u.number IS NULL AND (coalesce(h.to_role,'')<>'admin' OR EXISTS(
      SELECT 1 FROM site_accounts WHERE profile_id=@actor AND number='000000'))) AS editable
  FROM profiles p ${latest}
  LEFT JOIN site_accounts u ON u.profile_id=p.id
  LEFT JOIN (SELECT DISTINCT profile_id,role FROM agent_clients) agent ON agent.profile_id=p.id
  LEFT JOIN json_each(@configured) c ON c.key=p.owner_hash`;

function asMember(row: Member) {
  return { ...row, editable: !!row.editable };
}

export function listUsers(
  db: DB,
  configured: Config,
  actor: string,
  query: Record<string, unknown>,
) {
  assert(
    query.role === undefined ||
      articleRoles.some((role) => role === query.role),
    "角色筛选无效。",
  );
  const { items, total } = selectPage<Member>(
    db,
    `
    SELECT * FROM (${memberSql})
    WHERE (@role IS NULL OR role=@role)
      AND (@q='' OR instr(lower(nickname||' '||id),lower(@q))>0)`,
    "nickname,id",
    {
      ...page(query),
      actor,
      configured: JSON.stringify(Object.fromEntries(configured)),
      role: query.role ?? null,
    },
  );
  return { items: items.map(asMember), total };
}

// The caller holds the administrator write transaction.
export function changeRole(
  db: DB,
  configured: Config,
  actor: string,
  id: string,
  body: Record<string, unknown>,
) {
  const version = changeVersion(body?.version, 0);
  const { role } = body;
  assert(
    articleRoles.some((value) => value === role),
    "角色无效。",
  );
  if (
    role !== "author" &&
    role !== "creator" &&
    role !== "reviewer" &&
    role !== "admin"
  )
    throw new HttpError(403, "请在 Agent 管理中维护机器授权。");
  const owner = db
    .prepare(
      "SELECT id FROM site_accounts WHERE number='000000' AND profile_id=?",
    )
    .pluck()
    .get(actor) as string | undefined;
  if (role === "admin" && !owner)
    throw new HttpError(403, "仅 0 号管理员可以授予管理员权限。");
  const current = db.prepare(memberSql + " WHERE p.id=@id").get({
    actor,
    id,
    configured: JSON.stringify(Object.fromEntries(configured)),
  }) as Member | undefined;
  if (!current) throw new HttpError(404, "账号不存在。");
  if (!current.editable)
    throw new HttpError(403, "不能修改自己或服务端指定的角色。");
  if (version !== current.version)
    throw new HttpError(409, "角色已变化，请刷新后再操作。");
  if (role === current.role) throw new HttpError(409, "该账号已是所选角色。");
  if (role === "admin" || current.role === "admin") {
    if (!owner) throw new HttpError(403, "仅 0 号管理员可以调整管理员权限。");
    const target = db
      .prepare(
        "SELECT id,mfa FROM site_accounts WHERE profile_id=? AND verified=1",
      )
      .get(id) as { id: string; mfa: string | null } | undefined;
    assert(
      target && (role !== "admin" || target.mfa),
      "请先让目标账号完成本站注册并绑定验证器。",
    );
    consumeCode(db, owner, body.code);
    revokeAll(db, target.id);
  }
  db.prepare(
    `INSERT INTO profile_role_history
      (profile_id,version,actor_profile_id,from_role,to_role,reason,at)
      VALUES (?,?,?,?,?,'',?)`,
  ).run(id, version + 1, actor, current.role, role, new Date().toISOString());
  return asMember({ ...current, role, version: version + 1 });
}
