import {
  lineSegments,
  parseArticle,
  type InlineSegment,
} from "@aidapass/shared/articleBlocks";
import { articleUploadName } from "@aidapass/shared/articleImages";
import type { DB } from "../../database";
import { assert } from "../../middleware/http";
import { visibleArticle } from "../operations/sampleVisibility";

type Copy = { id: string; cover: string | null; body: string };

// Follow the renderer. A filename in a link, inline code or a code block
// must never grant public access to an attachment.
function uploadNames({ cover, body }: Copy, legacy = false) {
  const names = new Set<string>();
  function add(src: string) {
    if (!src.startsWith("/api/uploads/")) return;
    const name = articleUploadName(src);
    if (name) names.add(name);
    else assert(legacy, "图片地址无效。");
  }
  function inline(parts: InlineSegment[]) {
    for (const part of parts) if (part.type === "img") add(part.image.src);
  }
  if (cover) add(cover);
  if (body?.includes("/api/uploads/")) {
    for (const block of parseArticle(body)) {
      switch (block.type) {
        case "image":
          add(block.image.src);
          break;
        case "gallery":
          for (const image of block.images) add(image.src);
          break;
        case "paragraph":
          inline(block.segments);
          break;
        case "heading":
        case "quote":
          inline(lineSegments(block.text));
          break;
        case "list":
          for (const item of block.items) inline(lineSegments(item));
          break;
      }
    }
  }
  return names;
}

export function migrateAttachments(db: DB, articleColumns: Set<string>) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS uploads_filename ON uploads(filename);
    CREATE TABLE IF NOT EXISTS article_uploads (
      article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
      PRIMARY KEY(article_id,upload_id)
    );
    CREATE INDEX IF NOT EXISTS article_uploads_file ON article_uploads(upload_id,article_id);
  `);
  if (
    db
      .prepare(
        "SELECT 1 FROM pragma_table_info('uploads') WHERE name='attached'",
      )
      .get()
  )
    return;
  // Older uploads have no reliable indication of prior use. They must never
  // revert to guest previews, even when the last article has been deleted.
  db.exec(`
    ALTER TABLE uploads ADD COLUMN profile_id TEXT REFERENCES profiles(id);
    ALTER TABLE uploads ADD COLUMN attached INTEGER NOT NULL DEFAULT 0 CHECK(attached IN (0,1));
    UPDATE uploads SET attached=1;
  `);
  if (!articleColumns.has("cover") && !articleColumns.has("body")) return;

  const link = db.prepare(`
    INSERT INTO article_uploads(article_id,upload_id)
    SELECT ?,id FROM uploads WHERE filename=? AND visitor_id=?
      AND (SELECT count(*) FROM uploads WHERE filename=?)=1
  `);
  // Finish each read before writing links on the same SQLite connection.
  const page = db.prepare(`
    SELECT id,visitor_id,${articleColumns.has("cover") ? "cover" : "NULL AS cover"},
      ${articleColumns.has("body") ? "body" : "'' AS body"}
    FROM articles a WHERE a.id>? AND a.visitor_id IS NOT NULL
      AND (a.profile_id IS NULL OR EXISTS(SELECT 1 FROM profiles p WHERE p.id=a.profile_id))
    ORDER BY a.id LIMIT 100
  `);
  let last = "";
  for (;;) {
    const rows = page.all(last) as (Copy & { visitor_id: string })[];
    if (!rows.length) break;
    for (const row of rows) {
      for (const name of uploadNames(row, true))
        link.run(row.id, name, row.visitor_id, name);
      last = row.id;
    }
  }
  // A shared visitor cookie cannot resolve conflicting historical authors.
  db.exec(`
    DELETE FROM article_uploads WHERE upload_id IN (
      SELECT u.upload_id FROM article_uploads u JOIN articles a ON a.id=u.article_id
      GROUP BY u.upload_id HAVING count(DISTINCT coalesce(a.profile_id,''))>1
    );
    UPDATE uploads SET profile_id=(
      SELECT a.profile_id FROM article_uploads u JOIN articles a ON a.id=u.article_id
      WHERE u.upload_id=uploads.id LIMIT 1
    );
  `);
}

type Upload = {
  id: string;
  profile_id: string | null;
  visitor_id: string | null;
  attached: number;
  referenced: number;
  proposed: number;
  pending: number;
  published: number;
  held: number;
  working: number;
  owner_hash: string | null;
};

function lookup(db: DB, includeHeld = false) {
  const query = db.prepare(`
    SELECT f.id,f.profile_id,f.visitor_id,f.attached,p.owner_hash,
      EXISTS(SELECT 1 FROM agent_draft_uploads u JOIN articles a ON a.id=u.article_id
        WHERE u.upload_id=f.id AND a.profile_id=f.profile_id
          AND (a.status='published' OR a.hidden_state='draft')) AS working,
      EXISTS(SELECT 1 FROM article_uploads u JOIN articles a ON a.id=u.article_id
        JOIN article_takedowns t ON t.article_id=a.id AND t.version=a.version
        WHERE u.upload_id=f.id AND a.profile_id IS f.profile_id
          AND a.status='hidden' AND a.visibility='public' AND a.hidden_state IS NULL) AS held,
      EXISTS(SELECT 1 FROM article_uploads u JOIN articles a ON a.id=u.article_id
        WHERE u.upload_id=f.id AND a.profile_id IS f.profile_id
          AND (a.status='published' OR a.hidden_state IS NOT NULL)) AS referenced,
      EXISTS(SELECT 1 FROM review_uploads u JOIN articles a ON a.id=u.article_id
        WHERE u.upload_id=f.id AND a.profile_id=f.profile_id
          AND (a.status='published' OR a.hidden_state='draft')) AS proposed,
      EXISTS(SELECT 1 FROM review_uploads u JOIN article_reviews r ON r.article_id=u.article_id
        JOIN articles a ON a.id=u.article_id WHERE u.upload_id=f.id AND r.state='pending'
          AND a.profile_id=f.profile_id AND (a.status='published' OR a.hidden_state='draft')) AS pending,
      EXISTS(SELECT 1 FROM article_uploads u JOIN articles a ON a.id=u.article_id
        WHERE u.upload_id=f.id AND a.profile_id IS f.profile_id
          AND ${visibleArticle}) AS published
    FROM uploads f LEFT JOIN profiles p ON p.id=f.profile_id WHERE f.filename=? LIMIT 2
  `);
  return (name: string) => {
    const rows = query.all(name) as Upload[];
    const file = rows[0];
    if (
      rows.length === 1 &&
      (!file.attached ||
        file.working ||
        file.referenced ||
        file.proposed ||
        (includeHeld && file.held))
    )
      return file;
  };
}

export function canReadUpload(
  db: DB,
  name: string,
  visitor: string | null,
  ownerHash?: string,
  reviewer = false,
  admin = false,
  internalWriterId?: string,
) {
  const file = lookup(db, admin)(name);
  if (!file) return false;
  if (admin && file.held) return true;
  if (file.published) return true;
  if (file.pending && reviewer) return true;
  if (admin && internalWriterId && file.profile_id === internalWriterId)
    return true;
  if (file.profile_id) return !!ownerHash && file.owner_hash === ownerHash;
  return !file.attached && !!visitor && file.visitor_id === visitor;
}

// Run inside the article write transaction. Validate every reference before
// replacing the old set so a retained image never becomes an orphan mid-edit.
export function syncAttachments(
  db: DB,
  article: Copy,
  visitor: string,
  profile: string | null,
  review: boolean | "agent-draft" = false,
) {
  const names = uploadNames(article);
  const find = lookup(db);
  const files = Array.from(names, (name) => {
    const file = find(name);
    assert(
      file &&
        (file.profile_id
          ? file.profile_id === profile
          : file.visitor_id === visitor && (!file.attached || !profile)),
      "请使用自己上传的封面和插图，失效图片请重新上传。",
    );
    return file;
  });
  const links =
    review === "agent-draft"
      ? "agent_draft_uploads"
      : review
        ? "review_uploads"
        : "article_uploads";
  db.prepare(`DELETE FROM ${links} WHERE article_id=?`).run(article.id);
  const attach = db.prepare(
    "UPDATE uploads SET profile_id=?,attached=1 WHERE id=?",
  );
  const link = db.prepare(
    `INSERT INTO ${links}(article_id,upload_id) VALUES (?,?)`,
  );
  for (const file of files) {
    if (!file.attached) attach.run(profile, file.id);
    link.run(article.id, file.id);
  }
}
