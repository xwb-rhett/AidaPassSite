import { randomUUID } from "node:crypto";
import { imageNamePattern, parseImages } from "@aidapass/shared/articleImages";
import { safeArticleHref } from "@aidapass/shared/articleInlines";
import type { DB } from "../../database";
import { hash, plainObject } from "../../input";
import { assert, HttpError } from "../../middleware/http";
import { articleTextInput } from "../content/articleManagement";
import { detectImage, imageTypes } from "../content/uploads";

export const statuses = [
  "draft",
  "pending",
  "rejected",
  "approved",
  "published",
  "withdrawn",
] as const;
export type Actor = { id: string; role: "writer" | "reviewer" | "publisher" };
type Input = Record<string, unknown>;
type Status = (typeof statuses)[number];
type Story = {
  id: string;
  owner: string;
  version: number;
  status: Status;
  publishedVersion: number | null;
  updatedAt: string;
};
type Copy = Omit<ReturnType<typeof articleTextInput>, "section"> & {
  cover: string | null;
  sources: string[];
};

// Only the standalone local service installs these tables. Never migrate a site DB here.
export function initEditorial(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS editorial_stories (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, version INTEGER NOT NULL,
      status TEXT NOT NULL, publishedVersion INTEGER, updatedAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS editorial_queue ON editorial_stories(updatedAt DESC, id);
    CREATE TABLE IF NOT EXISTS editorial_revisions (
      id TEXT NOT NULL REFERENCES editorial_stories, version INTEGER NOT NULL,
      payload TEXT NOT NULL, PRIMARY KEY(id,version)
    );
    CREATE TABLE IF NOT EXISTS editorial_assets (
      name TEXT PRIMARY KEY, owner TEXT NOT NULL, mime TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS editorial_links (
      id TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL REFERENCES editorial_assets,
      PRIMARY KEY(id,version,name), FOREIGN KEY(id,version) REFERENCES editorial_revisions
    );
    CREATE INDEX IF NOT EXISTS editorial_asset_refs ON editorial_links(name);
    CREATE TABLE IF NOT EXISTS editorial_actions (
      seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, requestKey TEXT NOT NULL,
      fingerprint TEXT NOT NULL, action TEXT NOT NULL, story TEXT, version INTEGER,
      note TEXT, at TEXT NOT NULL, result TEXT NOT NULL, UNIQUE(actor,requestKey)
    );
    CREATE INDEX IF NOT EXISTS editorial_history ON editorial_actions(story,seq);
  `);
}

export function fields(
  value: unknown,
  allowed: string[],
): asserts value is Input {
  assert(
    plainObject(value) &&
      Object.keys(value as Input).every((k) => allowed.includes(k)),
    "请求包含不支持的字段。",
  );
}

function checkState(ok: unknown) {
  if (!ok)
    throw new HttpError(409, "稿件版本或状态已变化，请重新读取后再操作。");
}

export function storyFor(db: DB, actor: Actor, id: string) {
  const item = db
    .prepare("SELECT * FROM editorial_stories WHERE id=?")
    .get(id) as Story | undefined;
  if (!item || (actor.role === "writer" && item.owner !== actor.id))
    throw new HttpError(404, "找不到该稿件。");
  return item;
}

function readCopy(db: DB, id: string, version: number): Copy {
  const payload = db
    .prepare("SELECT payload FROM editorial_revisions WHERE id=? AND version=?")
    .pluck()
    .get(id, version) as string | undefined;
  if (!payload) throw new HttpError(404, "找不到该版本。");
  return JSON.parse(payload);
}

export function detail(db: DB, actor: Actor, id: string, version?: number) {
  const story = storyFor(db, actor, id);
  const contentVersion = version ?? story.version;
  const history = db
    .prepare(
      "SELECT actor,action,version,note,at FROM editorial_actions WHERE story=? ORDER BY seq",
    )
    .all(id);
  return {
    ...story,
    contentVersion,
    content: readCopy(db, id, contentVersion),
    history,
  };
}

export function listStories(
  db: DB,
  actor: Actor,
  status: string | undefined,
  limit: number,
  offset: number,
) {
  const items = db
    .prepare(
      `
    SELECT s.*,json_extract(r.payload,'$.title') AS title
    FROM editorial_stories s JOIN editorial_revisions r USING(id,version)
    WHERE (@owner IS NULL OR s.owner=@owner) AND (@status IS NULL OR s.status=@status)
    ORDER BY s.updatedAt DESC,s.id LIMIT @limit OFFSET @offset
  `,
    )
    .all({
      owner: actor.role === "writer" ? actor.id : null,
      status: status ?? null,
      limit,
      offset,
    });
  return { items };
}

function copyFrom(db: DB, owner: string, input: Input) {
  const { section: _section, ...text } = articleTextInput({
    ...input,
    section: "news",
  });
  assert(
    input.summary === undefined ||
      (typeof input.summary === "string" && input.summary.length <= 160),
    "摘要最多 160 字。",
  );
  const { cover = null, sources = [] } = input;
  assert(cover === null || typeof cover === "string", "封面地址无效。");
  assert(
    Array.isArray(sources) &&
      sources.length <= 10 &&
      sources.every(
        (url) =>
          typeof url === "string" &&
          url.length <= 2048 &&
          /^https:\/\//i.test(url) &&
          safeArticleHref(url) === url,
      ),
    "来源最多 10 个，请填写有效的 HTTPS 链接。",
  );
  const images = parseImages(text.body);
  const paths = new Set(images.map((image) => image.src));
  if (cover !== null) paths.add(cover);
  const owned = db.prepare(
    "SELECT 1 FROM editorial_assets WHERE name=? AND owner=?",
  );
  const names: string[] = [];
  for (const path of paths) {
    const name = path.slice("/api/uploads/".length);
    assert(
      path.startsWith("/api/uploads/") &&
        imageNamePattern.test(name) &&
        owned.get(name, owner),
      "封面和插图必须先用当前写稿身份上传。",
    );
    names.push(name);
  }
  return { copy: { ...text, cover, sources }, names };
}

export function saveDraft(
  db: DB,
  actor: Actor,
  input: Input,
  now: string,
  id?: string,
): Story {
  const allowed = ["title", "body", "summary", "tag", "cover", "sources"];
  fields(input, id ? [...allowed, "version"] : allowed);
  const { copy, names } = copyFrom(db, actor.id, input);
  const item: Story = id
    ? storyFor(db, actor, id)
    : {
        id: randomUUID(),
        owner: actor.id,
        version: 0,
        status: "draft",
        publishedVersion: null,
        updatedAt: now,
      };
  if (id) {
    checkState(item.version === input.version);
    db.prepare(
      "UPDATE editorial_stories SET version=version+1, status='draft', updatedAt=? WHERE id=?",
    ).run(now, id);
  } else {
    db.prepare(
      "INSERT INTO editorial_stories(id,owner,version,status,updatedAt) VALUES(?,?,1,'draft',?)",
    ).run(item.id, item.owner, now);
  }
  const version = item.version + 1;
  db.prepare(
    "INSERT INTO editorial_revisions(id,version,payload) VALUES(?,?,?)",
  ).run(item.id, version, JSON.stringify(copy));
  const link = db.prepare(
    "INSERT INTO editorial_links(id,version,name) VALUES(?,?,?)",
  );
  for (const name of names) link.run(item.id, version, name);
  return storyFor(db, actor, item.id);
}

// The public feed reads only articles. Drafts never overwrite that published snapshot.
function publish(db: DB, story: Story, now: string) {
  const copy = readCopy(db, story.id, story.version);
  const values = {
    id: story.id,
    version: story.version,
    title: copy.title,
    summary: copy.summary,
    body: copy.body,
    cover: copy.cover,
    tag: copy.tag,
    now,
    digest: hash(JSON.stringify(copy)),
  };
  const result = db
    .prepare(
      `
    INSERT INTO articles(id,idempotency_key,payload_hash,section,title,summary,body,tag,cover,
      author,status,comments_enabled,version,created_at,updated_at)
    VALUES(@id,@id,@digest,'news',@title,@summary,@body,@tag,@cover,
      'AidaPass · AI 辅助','published',0,@version,@now,@now)
    ON CONFLICT(id) DO UPDATE SET title=@title,summary=@summary,body=@body,tag=@tag,
      cover=@cover,version=@version,updated_at=@now,payload_hash=@digest,status='published'
    WHERE articles.idempotency_key=@id AND articles.section='news' AND articles.profile_id IS NULL
      AND articles.visitor_id IS NULL AND articles.version < @version
  `,
    )
    .run(values);
  checkState(result.changes === 1);
}

export type Transition = "submit" | "review" | "publish" | "withdraw";
export function transition(
  db: DB,
  actor: Actor,
  id: string,
  action: Transition,
  input: Input,
  now: string,
) {
  const item = storyFor(db, actor, id);
  fields(
    input,
    action === "review"
      ? ["version", "decision", "note"]
      : action === "withdraw"
        ? ["version", "note"]
        : ["version"],
  );
  checkState(input.version === item.version);
  if ("note" in input)
    assert(
      typeof input.note === "string" &&
        input.note.trim().length > 0 &&
        input.note.length <= 500,
      "说明应为 1 至 500 字。",
    );
  switch (action) {
    case "submit":
      checkState(item.status === "draft");
      item.status = "pending";
      break;
    case "review":
      checkState(item.status === "pending");
      if (item.owner === actor.id)
        throw new HttpError(403, "不能审核自己的稿件。");
      assert(
        input.decision === "approve" || input.decision === "reject",
        "请选择通过或退回。",
      );
      assert(input.decision !== "reject" || input.note, "退回时请填写原因。");
      item.status = input.decision === "approve" ? "approved" : "rejected";
      break;
    case "publish":
      checkState(item.status === "approved");
      publish(db, item, now);
      item.status = "published";
      item.publishedVersion = item.version;
      break;
    case "withdraw":
      assert(input.note, "撤稿时请填写原因。");
      checkState(item.publishedVersion !== null);
      checkState(
        db
          .prepare(
            "UPDATE articles SET status='hidden',updated_at=? WHERE id=? AND status='published' AND version=?",
          )
          .run(now, id, item.publishedVersion).changes === 1,
      );
      item.status = "withdrawn";
      item.publishedVersion = null;
      break;
  }
  db.prepare(
    "UPDATE editorial_stories SET status=?,publishedVersion=?,updatedAt=? WHERE id=?",
  ).run(item.status, item.publishedVersion, now, id);
  return { ...item, updatedAt: now };
}

export function saveImage(
  db: DB,
  actor: Actor,
  buffer: Buffer,
  contentType: string,
) {
  assert(Buffer.isBuffer(buffer), "请提交图片文件。");
  const mime = detectImage(buffer);
  assert(mime && mime === contentType, "图片格式与文件头不符。");
  const name = randomUUID().replaceAll("-", "") + "." + imageTypes[mime];
  db.prepare(
    "INSERT INTO editorial_assets(name,owner,mime,image) VALUES(?,?,?,?)",
  ).run(name, actor.id, mime, buffer);
  return { name, url: "/api/uploads/" + name, mime, bytes: buffer.length };
}

export function getImage(db: DB, name: string, actor?: Actor) {
  const row = (
    actor
      ? db
          .prepare(
            "SELECT mime,image FROM editorial_assets WHERE name=? AND (? IS NULL OR owner=?)",
          )
          .get(name, actor.role === "writer" ? actor.id : null, actor.id)
      : db
          .prepare(
            `
        SELECT a.mime,a.image FROM editorial_assets a JOIN editorial_links l ON l.name=a.name
        JOIN editorial_stories s ON s.id=l.id AND s.publishedVersion=l.version
        JOIN articles p ON p.id=s.id AND p.status='published' AND p.version=l.version
        WHERE a.name=? LIMIT 1`,
          )
          .get(name)
  ) as { mime: string; image: Buffer } | undefined;
  if (!row) throw new HttpError(404, "图片不存在。");
  return row;
}
