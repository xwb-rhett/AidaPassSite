import { randomUUID } from "node:crypto";
import { articleUploadName, parseImages } from "@aidapass/shared/articleImages";
import { safeArticleHref } from "@aidapass/shared/articleInlines";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import {
  articleTextInput,
  managedArticle,
  type Detail,
} from "../content/articleManagement";
import { syncAttachments } from "../content/attachments";
import { logArticle, submitRevision, type Actor } from "../content/reviewStore";
import { frozenReview, seal, reviewInfo } from "./review";
import { quota } from "./security";
import { page, selectPage } from "../operations/store";
import type { Agent } from "./clients";
import { fields, reason, type Input } from "./store";

type Row = {
  id: string;
  profileId: string;
  author: string;
  title: string;
  version: number;
  status: "pending" | "rejected" | "draft" | "published";
  hasPublishedVersion: number;
  updatedAt: string;
};
const columns = `a.id,a.profile_id AS profileId,p.nickname AS author,a.version,
    coalesce(json_extract(m.draft,'$.title'),r.title,a.title) AS title,
    CASE WHEN m.draft IS NOT NULL THEN 'draft'
      ELSE coalesce(r.state,a.hidden_state,'published') END AS status,
    a.status='published' AS hasPublishedVersion,h.at AS updatedAt`;
const articleSource = `FROM agent_articles m JOIN articles a ON a.id=m.article_id
    JOIN profiles p ON p.id=a.profile_id
    JOIN article_history h ON h.article_id=a.id AND h.version=a.version
    LEFT JOIN article_reviews r ON r.article_id=a.id
    WHERE a.section='news'`;
const visible = "(a.status='published' OR a.hidden_state='draft')";
const source = articleSource + " AND " + visible;
function summary(row: Row) {
  return { ...row, hasPublishedVersion: !!row.hasPublishedVersion };
}
function get(db: DB, id: string) {
  const row = db
    .prepare("SELECT " + columns + " " + source + " AND a.id=?")
    .get(id) as Row | undefined;
  if (!row) throw new HttpError(404, "稿件不存在或无法访问。");
  return summary(row);
}

const scoped = `SELECT * FROM (SELECT ${columns} ${source}) visible
    WHERE ((@writer=1 AND profileId=@profile) OR (@writer=0 AND status='pending' AND profileId<>@profile
    AND (id,version) IN (SELECT article_id,version FROM agent_assignments WHERE client_id=@client)
    AND NOT ${frozenReview}))`;
function scope(client: Agent) {
  return {
    client: client.id,
    profile: client.profileId,
    writer: Number(client.role === "writer"),
  };
}
export function reviewerAsset(db: DB, client: Agent, name: string) {
  return !!db
    .prepare(
      `SELECT 1 FROM uploads f JOIN review_uploads u ON u.upload_id=f.id
    JOIN (${scoped}) v ON v.id=u.article_id AND v.profileId=f.profile_id
    WHERE f.filename=@name`,
    )
    .get({ ...scope(client), name });
}
export function activeScope(db: DB, client: Agent) {
  if (client.role === "writer") return client;
  const rows = db
    .prepare(`SELECT id,version FROM (${scoped}) ORDER BY id`)
    .all(scope(client)) as Pick<Row, "id" | "version">[];
  return {
    ...client,
    articleIds: rows.map((r) => r.id),
    articleVersions: rows.map((r) => r.version),
  };
}
export function overview(db: DB, client: Agent) {
  const counts = { draft: 0, pending: 0, rejected: 0, published: 0 };
  let latestAt: string | null = null;
  const groups = db
    .prepare(
      `SELECT status,count(*) AS total,max(updatedAt) AS at FROM (${scoped}) GROUP BY status`,
    )
    .all(scope(client)) as {
    status: Row["status"];
    total: number;
    at: string;
  }[];
  for (const row of groups) {
    counts[row.status] = row.total;
    if (!latestAt || row.at > latestAt) latestAt = row.at;
  }
  return { counts, latestAt, quota: quota(db, client) };
}

export function list(db: DB, client: Agent, query: Input) {
  fields(query, ["status", "limit", "offset"]);
  const { status } = query;
  assert(
    status === undefined ||
      ["pending", "rejected", "draft", "published"].some((v) => v === status),
    "稿件状态无效。",
  );
  const { items, total } = selectPage<Row>(
    db,
    `${scoped} AND (@status IS NULL OR status=@status)`,
    "updatedAt DESC,id DESC",
    {
      ...page(query),
      ...scope(client),
      status: status ?? null,
    },
  );
  return { items: items.map(summary), total };
}

export function current(db: DB, id: string, client: Agent) {
  const row = db
    .prepare(scoped + " AND id=@id")
    .get({ ...scope(client), id }) as Row | undefined;
  if (!row) throw new HttpError(404, "稿件不存在或无法访问。");
  return summary(row);
}

// Both the run history and the job's manuscript list show the current
// revision and decision for the active writer, never a stale model snapshot.
export const jobArticleSql = `SELECT ${columns},a.hidden_state IS 'trashed' AS inTrash
    ${articleSource} AND a.profile_id=@writerProfile
    AND (${visible} OR (a.hidden_state='trashed' AND a.previous_state='draft'))`;
const writerSummarySql = `SELECT id,title,status,version FROM
   (SELECT ${columns} ${source} AND a.profile_id=@writerProfile)`;
export function writerSummaries(db: DB, profileId: string, ids: string[]) {
  return db
    .prepare<
      [{ writerProfile: string; ids: string }],
      Pick<Row, "id" | "title" | "status" | "version">
    >(writerSummarySql + " WHERE id IN (SELECT value FROM json_each(@ids))")
    .all({ writerProfile: profileId, ids: JSON.stringify(ids) });
}

function working(db: DB, id: string, profileId: string) {
  const meta = db
    .prepare("SELECT draft,sources FROM agent_articles WHERE article_id=?")
    .get(id) as { draft: string | null; sources: string };
  const article = managedArticle(db, profileId, id);
  if (meta.draft)
    Object.assign(article, JSON.parse(meta.draft), { state: "draft" });
  return { article, sources: JSON.parse(meta.sources) as string[] };
}

export function detail(db: DB, client: Agent, id: string) {
  return db.transaction(() => {
    const row = current(db, id, client);
    const { article, sources } = working(db, id, row.profileId);
    const history = db
      .prepare(
        `SELECT version,action,role,at,note FROM article_history
      WHERE article_id=? AND (? OR version=?) ORDER BY version`,
      )
      .all(id, Number(client.role === "writer"), row.version);
    return {
      ...row,
      body: article.body,
      summary: article.summary,
      tag: article.tag,
      cover: article.cover,
      sources,
      note: article.reviewNote ?? null,
      history,
    };
  })();
}

function copy(input: Input) {
  const text = articleTextInput({ ...input, section: "news" });
  const { cover = null, sources = [] } = input;
  assert(
    input.summary === undefined ||
      (typeof input.summary === "string" && input.summary.length <= 160),
    "摘要最多 160 字。",
  );
  assert(
    cover === null || (typeof cover === "string" && articleUploadName(cover)),
    "请使用本身份上传的封面。",
  );
  assert(
    parseImages(text.body).every((image) => articleUploadName(image.src)),
    "请使用本身份上传的插图。",
  );
  validateSources(sources);
  return { content: { ...text, cover, commentsEnabled: false }, sources };
}

export function validateSources(sources: unknown): asserts sources is string[] {
  assert(
    Array.isArray(sources) &&
      sources.length <= 10 &&
      sources.every(
        (url) =>
          typeof url === "string" &&
          url.length <= 2048 &&
          /^https:\/\//i.test(url) &&
          safeArticleHref(url) === url &&
          URL.canParse(url) &&
          !new URL(url).username &&
          !new URL(url).password,
      ),
    "最多提供 10 个 HTTPS 来源链接，请勿包含账号或密码。",
  );
}

// Determine the writer from its server-issued credential, never request fields.
function isInternalWriter(db: DB, client: Agent) {
  return !!db
    .prepare(
      "SELECT 1 FROM agent_clients WHERE id=? AND role='writer' AND token_hash='internal:'||id",
    )
    .get(client.id);
}

function checkExternalCreationQuota(db: DB, profileId: string) {
  const recent = db
    .prepare(
      `SELECT (SELECT count(*) FROM articles WHERE profile_id=@profileId AND created_at>@since)
        + (SELECT count(*) FROM deleted_publications WHERE profile_id=@profileId AND created_at>@since)`,
    )
    .pluck()
    .get({
      profileId,
      since: new Date(Date.now() - 3600000).toISOString(),
    }) as number;
  if (recent >= 5)
    throw new HttpError(429, "外部写稿身份每小时最多新建 5 篇稿件。");
}

function save(
  db: DB,
  actor: Actor,
  input: Input,
  id: string,
  create: boolean,
  cancel?: string | null,
) {
  const { content, sources } = copy(input);
  const profileId = actor.id;
  if (create) {
    const at = new Date().toISOString();
    db.prepare(
      `INSERT INTO articles
      (id,profile_id,author,idempotency_key,payload_hash,section,title,summary,body,tag,cover,created_at,status,hidden_state,comments_enabled)
      SELECT @id,id,nickname,@id,'','news',@title,@summary,@body,@tag,@cover,@at,'hidden','draft',0 FROM profiles WHERE id=@profileId`,
    ).run({ id, profileId, at, ...content });
    db.prepare("INSERT INTO agent_articles(article_id) VALUES (?)").run(id);
  } else {
    db.prepare("UPDATE articles SET version=version+1 WHERE id=?").run(id);
  }
  db.prepare(
    "UPDATE agent_articles SET draft=?,sources=? WHERE article_id=?",
  ).run(JSON.stringify(content), JSON.stringify(sources), id);
  // Link the draft first, so a revision can retain a previously reviewed image.
  syncAttachments(db, { ...content, id }, "", profileId, "agent-draft");
  db.prepare("DELETE FROM article_reviews WHERE article_id=?").run(id);
  db.prepare(
    "DELETE FROM article_uploads WHERE article_id=? AND NOT EXISTS (SELECT 1 FROM articles WHERE id=? AND status='published')",
  ).run(id, id);
  const { article } = working(db, id, profileId);
  logArticle(
    db,
    actor,
    article,
    create ? "create" : cancel !== undefined ? "cancel" : "revise",
    cancel ?? null,
  );
}

function releaseDraft(db: DB, id: string) {
  db.prepare("UPDATE agent_articles SET draft=NULL WHERE article_id=?").run(id);
  db.prepare("DELETE FROM agent_draft_uploads WHERE article_id=?").run(id);
}

function submit(db: DB, actor: Actor, article: Detail) {
  db.prepare("UPDATE articles SET version=version+1 WHERE id=?").run(
    article.id,
  );
  submitRevision(db, article, "", new Date().toISOString());
  releaseDraft(db, article.id);
  logArticle(db, actor, managedArticle(db, actor.id, article.id), "submit");
}

export type Action =
  "create" | "revise" | "submit" | "review" | "withdraw-request" | "cancel";
const articleFields = ["title", "tag", "body", "summary", "cover", "sources"];
const allowed = {
  create: articleFields,
  revise: [...articleFields, "version"],
  submit: ["version"],
  review: ["version", "decision", "note"],
  "withdraw-request": ["version", "note"],
  cancel: ["version", "note"],
};

// Called inside the same immediate transaction as the client's receipt.
export function change(
  db: DB,
  client: Agent,
  action: Action,
  input: Input,
  uploadDir: string,
  articleId?: string,
) {
  fields(input, allowed[action]);
  const actor: Actor = {
    id: client.profileId,
    role: client.role === "writer" ? "agent-writer" : "agent-reviewer",
  };
  const id = articleId ?? randomUUID();
  if (action === "create") {
    if (!isInternalWriter(db, client))
      checkExternalCreationQuota(db, client.profileId);
    save(db, actor, input, id, true);
  } else {
    assert(
      typeof input.version === "number" &&
        Number.isSafeInteger(input.version) &&
        input.version > 0,
      "请提供稿件版本。",
    );
    const before = current(db, id, client);
    if (before.version !== input.version)
      throw new HttpError(409, "版本已变化，请重新读取稿件。");
    if (
      before.status === "pending" &&
      reviewInfo(db, id, before.version, false).frozen
    )
      throw new HttpError(409, "稿件已隔离，请联系管理员。");
    switch (action) {
      case "revise":
        if (before.status === "pending" && !client.actions.includes("cancel"))
          throw new HttpError(403, "修改待审稿还需取消送审权限。");
        save(db, actor, input, id, false);
        break;
      case "submit":
        if (before.status !== "draft")
          throw new HttpError(409, "只有草稿可送审。");
        const draft = working(db, id, actor.id);
        if (!draft.sources.length && isInternalWriter(db, client))
          throw new HttpError(400, "送审前请补充至少一个已核实的 HTTPS 来源。");
        submit(db, actor, draft.article);
        seal(db, id, client, uploadDir);
        break;
      case "cancel": {
        if (before.status !== "pending")
          throw new HttpError(409, "只有待审稿可取消送审。");
        const { article, sources } = working(db, id, actor.id);
        save(
          db,
          actor,
          { ...article, sources },
          id,
          false,
          input.note === undefined ? null : reason(input.note),
        );
        break;
      }
      case "review":
      case "withdraw-request": {
        if (action === "review")
          assert(
            input.decision === "approve" || input.decision === "reject",
            "请选择审核意见。",
          );
        else if (!before.hasPublishedVersion)
          throw new HttpError(409, "当前没有可申请撤下的公开版本。");
        const info = db
          .prepare(
            `INSERT OR IGNORE INTO agent_notes
          (article_id,version,client_id,type,decision,note,at) VALUES(?,?,?,?,?,?,?)`,
          )
          .run(
            id,
            before.version,
            client.id,
            action,
            input.decision ?? null,
            reason(input.note),
            new Date().toISOString(),
          );
        if (!info.changes) throw new HttpError(409, "已为该版本提交过意见。");
        break;
      }
    }
  }
  return get(db, id);
}
