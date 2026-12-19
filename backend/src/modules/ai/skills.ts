import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { record } from "../agents/security";
import { fields, redactTokens } from "../agents/store";
import type { AdminWrite } from "../operations/routes";

type Skill = { name: string; version: number; markdown: string };
type Row = Skill & { description: string; createdAt: string; active: number };

export function migrateSkills(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_skills (
      name TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
      description TEXT NOT NULL, markdown TEXT NOT NULL, created_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
      PRIMARY KEY(name,version)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ai_skill_active ON ai_skills(name) WHERE active=1;
  `);
}

function validName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    /^[a-z]+(?:-[a-z]+)*$/.test(value)
  );
}

function validVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Accept only the two metadata lines. Never interpret YAML, files or code.
function parse(markdown: unknown) {
  assert(
    typeof markdown === "string" &&
      markdown.length <= 12000 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(markdown),
    "SKILL.md 最多 12000 字，请使用纯文本。",
  );
  assert(redactTokens(markdown) === markdown, "技能中不能包含 Agent 凭证。");
  const text = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const header = /^---\nname:([^\r\n]+)\ndescription:([^\r\n]+)\n---\n/.exec(
    text,
  );
  assert(header, "请按顺序填写 SKILL.md 的 name 和 description。");
  const name = header[1].trim();
  const description = header[2].trim();
  assert(
    validName(name),
    "技能名最多 64 字，只能用小写英文字母和单个连字符分隔。",
  );
  assert(
    description && description.length <= 300,
    "请填写 1–300 字的单行描述。",
  );
  assert(text.slice(header[0].length).trim(), "请填写技能正文。");
  return { name, description, markdown };
}

function save(
  db: DB,
  actorId: string,
  input: unknown,
  validate?: (text: string) => void,
) {
  fields(input, ["markdown", "baseVersion"]);
  const { baseVersion } = input;
  assert(validVersion(baseVersion), "请提供有效的编辑基准版本。");
  const parsed = parse(input.markdown);
  validate?.(parsed.markdown);
  const latest = db
    .prepare("SELECT coalesce(max(version),0) FROM ai_skills WHERE name=?")
    .pluck()
    .get(parsed.name);
  if (latest !== baseVersion)
    throw new HttpError(409, "技能已有新版本，请核对最新内容。");
  // Bound the history returned by the management API, never prune pinned versions.
  if (
    (db.prepare("SELECT count(*) FROM ai_skills").pluck().get() as number) >=
    256
  )
    throw new HttpError(409, "技能库已达到 256 个版本上限。");
  const row = {
    ...parsed,
    version: baseVersion + 1,
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO ai_skills(name,version,description,markdown,created_at)
    VALUES(@name,@version,@description,@markdown,@createdAt)`,
  ).run(row);
  record(db, {
    actorId,
    action: "skill:save",
    reason: row.name,
    version: row.version,
  });
  return { ...row, active: false };
}

const select =
  "SELECT name,version,description,markdown,created_at AS createdAt,active FROM ai_skills";

function setActive(db: DB, actorId: string, input: unknown) {
  fields(input, ["name", "version", "active", "currentVersion"]);
  const { name, version, active, currentVersion } = input;
  assert(
    validName(name) &&
      validVersion(version) &&
      version > 0 &&
      typeof active === "boolean" &&
      validVersion(currentVersion),
    "请指定技能、版本及启用状态。",
  );
  const target = db
    .prepare<[string, number], Row>(select + " WHERE name=? AND version=?")
    .get(name, version);
  if (!target) throw new HttpError(404, "未找到指定技能版本。");
  const current =
    db
      .prepare("SELECT version FROM ai_skills WHERE name=? AND active=1")
      .pluck()
      .get(name) ?? 0;
  if (current !== currentVersion || (!active && version !== current))
    throw new HttpError(409, "启用版本已变化，请刷新后核对。");
  if (active && current === version) return { ...target, active };
  db.prepare("UPDATE ai_skills SET active=0 WHERE name=? AND active=1").run(
    name,
  );
  if (active)
    db.prepare("UPDATE ai_skills SET active=1 WHERE name=? AND version=?").run(
      name,
      version,
    );
  record(db, {
    actorId,
    action: active ? "skill:enable" : "skill:disable",
    reason: name,
    version,
  });
  return { ...target, active };
}

// Read all selected versions in the task's start transaction. Subsequent
// activation changes must not alter the model input for that run.
export function loadSkills(db: DB, names: unknown = []): Skill[] {
  assert(
    Array.isArray(names) &&
      names.length <= 3 &&
      names.every(validName) &&
      new Set(names).size === names.length,
    "请选择最多 3 个不同的技能。",
  );
  const read = db.prepare<[string], Skill>(
    "SELECT name,version,markdown FROM ai_skills WHERE name=? AND active=1",
  );
  return names.map((name) => {
    const skill = read.get(name);
    if (!skill) throw new HttpError(409, "所选技能未启用，请刷新后重试。");
    return skill;
  });
}

export function registerSkills(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
  validate?: (text: string) => void,
) {
  const path = "/api/operations/ai/skills";
  app.get(path, ...guard, (_req, res) => {
    const rows = db.prepare<[], Row>(select + " ORDER BY rowid DESC").all();
    res.json({ items: rows.map((row) => ({ ...row, active: !!row.active })) });
  });
  app.post(path, ...guard, (req, res) => {
    const skill = write(req, res, (actor) =>
      save(db, actor, req.body, validate),
    );
    res.status(201).json(skill);
  });
  app.patch(path, ...guard, (req, res) => {
    res.json(write(req, res, (actor) => setActive(db, actor, req.body)));
  });
}
