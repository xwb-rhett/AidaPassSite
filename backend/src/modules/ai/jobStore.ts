import { randomUUID } from "node:crypto";
import {
  artStyles,
  artTextLimit,
  type ArtDirection,
  type ArtStyle,
} from "@aidapass/shared/artDirection";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { frozen, record } from "../agents/security";
import { containsModelKey } from "@aidapass/shared/modelProviders";
import { fields, redactTokens } from "../agents/store";
import { changeVersion } from "../operations/store";
import { areas, type Area, type Permission } from "./jobSources";
import { sensitivePictureText } from "./illustration";
import type { Model } from "./model";
import { preparePress } from "./pressRuntime";
import { validateSavedToolText } from "./pressTools";
import { loadSkills } from "./skills";

// Store an absolute deadline. Editing or enabling a job never backfills a past slot.
export function nextDeadline(time: string, now: number) {
  const day = 86_400_000;
  const offset = 8 * 3600_000;
  const [hour, minute] = time.split(":").map(Number);
  const today = Math.floor((now + offset) / day) * day - offset;
  const due = today + (hour * 60 + minute) * 60_000;
  return due > now ? due : due + day;
}

type Row = {
  press: string | null;
  id: string;
  name: string;
  area: Area;
  instruction: string;
  permissions: string;
  skills: string;
  dailyLimit: number;
  dailyAt: string | null;
  enabled: number;
  used: number;
  version: number;
  updatedAt: string;
};

const select = `SELECT id,name,area,instruction,permissions,skills,daily_limit AS dailyLimit,
  (SELECT options FROM ai_press_jobs WHERE job_id=j.id) AS press,
  daily_at AS dailyAt,enabled,version,updated_at AS updatedAt,
  (SELECT count(*) FROM ai_job_runs WHERE job_id=j.id AND model IS NOT NULL AND created_at>=@today) AS used
  FROM ai_jobs j WHERE demo=@demo`;

function decode({ press, ...row }: Row) {
  return {
    ...row,
    ...(press && { press: JSON.parse(press) as Press }),
    enabled: !!row.enabled,
    skills: JSON.parse(row.skills) as string[],
    permissions: JSON.parse(row.permissions) as Permission[],
  };
}
const scope = (demo: boolean) => ({
  demo: Number(demo),
  today: new Date().toISOString().slice(0, 10),
});

export function jobs(db: DB, demo: boolean) {
  return db
    .prepare<[ReturnType<typeof scope>], Row>(
      select + " ORDER BY updated_at DESC,rowid DESC",
    )
    .all(scope(demo))
    .map(decode);
}

export function job(db: DB, demo: boolean, id: string, version?: number) {
  const row = db
    .prepare<[object], Row>(select + " AND id=@id")
    .get({ ...scope(demo), id });
  if (!row) throw new HttpError(404, "未找到运营岗位。");
  if (version !== undefined && row.version !== version)
    throw new HttpError(409, "岗位设置已变更，请刷新后核对。");
  return decode(row);
}

export function cleanText(text: unknown, limit: number, required = true) {
  assert(
    typeof text === "string" &&
      (!required || text.trim()) &&
      text.trim().length <= limit &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text),
    "请核对输入内容的长度与格式。",
  );
  assert(
    redactTokens(text) === text &&
      !containsModelKey(text) &&
      !/\bBearer\s+\S+/i.test(text),
    "请从任务材料中移除凭证。",
  );
  return text.trim();
}

export type Press = {
  query: string;
  sites: string[];
  days: 1 | 3 | 7;
  count: number;
  length: "brief" | "standard" | "deep";
  images: "none" | "commons" | "generate" | "auto";
  imageCount: 1 | 2 | 3;
  art?: ArtDirection;
};

function parseArt(input: unknown): ArtDirection {
  const keys = ["prompt", "negative", "cover", "inline"] as const;
  fields(input, ["style", ...keys]);
  const art: ArtDirection = {};
  if (input.style !== undefined) {
    assert(
      typeof input.style === "string" && Object.hasOwn(artStyles, input.style),
      "请选择有效的图片风格。",
    );
    art.style = input.style as ArtStyle;
  }
  for (const key of keys) {
    if (input[key] === undefined) continue;
    const text = cleanText(input[key], artTextLimit, false);
    assert(!sensitivePictureText(text), "请从生图要求中移除链接、邮箱或凭证。");
    art[key] = text;
  }
  return art;
}
const sites = [
  "github.com",
  "reddit.com",
  "x.com",
  "youtube.com",
  "kickstarter.com",
];
function parsePress(
  input: unknown,
  area: unknown,
  demo: boolean,
  model?: Model,
): Press {
  if (demo) throw new HttpError(403, "演示身份不能使用联网采编。");
  assert(area === "news", "仅前线岗位可以联网成稿。");
  fields(input, [
    "query",
    "days",
    "sites",
    "count",
    "length",
    "images",
    "imageCount",
    "art",
  ]);
  const query = cleanText(input.query, 160);
  assert(
    query.length >= 2 && !/[\r\n\t@]|https?:\/\//i.test(query),
    "请填写 2–160 字的公开搜索词，不要粘贴链接或邮箱。",
  );
  model?.validate?.(query);
  const { days, count, sites: domains, length, images, imageCount } = input;
  assert(days === 1 || days === 3 || days === 7, "检索范围须为 1、3 或 7 天。");
  assert(
    Array.isArray(domains) &&
      domains.length <= sites.length &&
      domains.every((s) => sites.includes(s)) &&
      new Set(domains).size === domains.length,
    "请从支持的站点中选择。",
  );
  assert(
    typeof count === "number" &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= 5,
    "每次可撰写 1–5 篇文章。",
  );
  assert(
    length === "brief" || length === "standard" || length === "deep",
    "请选择文章篇幅。",
  );
  assert(
    images === "none" ||
      images === "commons" ||
      images === "generate" ||
      images === "auto",
    "请选择配图方式。",
  );
  assert(
    imageCount === 1 || imageCount === 2 || imageCount === 3,
    "每篇最多配 3 张图片。",
  );
  return {
    query,
    sites: domains,
    days,
    count,
    length,
    images,
    imageCount,
    ...(input.art !== undefined && { art: parseArt(input.art) }),
  };
}

export function pressForRun(
  item: ReturnType<typeof job>,
  input: unknown,
  demo: boolean,
) {
  if (input === undefined) return item.press;
  assert(item.press, "仅联网成稿岗位支持临时调整成稿设置。");
  fields(input, ["query", "count", "length", "images", "imageCount", "art"]);
  assert(Object.keys(input).length, "请填写本次成稿设置。");
  // Replace art as a whole so an empty object clears the saved direction for this run.
  return parsePress({ ...item.press, ...input }, item.area, demo);
}

export function saveJob(
  db: DB,
  actorId: string,
  demo: boolean,
  input: unknown,
  model?: Model,
  id?: string,
) {
  const keys = [
    "name",
    "area",
    "instruction",
    "permissions",
    "skills",
    "dailyLimit",
    "press",
    "dailyAt",
    "enabled",
  ];
  fields(input, id ? [...keys, "version"] : keys);
  const old = id
    ? job(db, demo, id, changeVersion(input.version, 1))
    : undefined;
  const { area, permissions, skills, dailyLimit, dailyAt, enabled } = input;
  const press =
    input.press === undefined
      ? area === "news"
        ? old?.press
        : undefined
      : input.press === null
        ? undefined
        : parsePress(input.press, area, demo, model);
  const name = cleanText(input.name, 32);
  const instruction = cleanText(input.instruction, 2000);
  assert(!/[\r\n\t]/.test(name), "岗位名称请使用单行文字。");
  assert(
    areas.some((a) => a === area),
    "请选择有效栏目。",
  );
  assert(
    Array.isArray(permissions) &&
      permissions.every((p) => p === "catalog" || p === "metrics") &&
      new Set(permissions).size === permissions.length,
    "请选择有效的栏目读取范围。",
  );
  assert(
    typeof dailyLimit === "number" &&
      Number.isInteger(dailyLimit) &&
      dailyLimit >= 1 &&
      dailyLimit <= 100,
    "岗位每日次数须为 1 到 100 的整数。",
  );
  assert(
    dailyAt === null ||
      (typeof dailyAt === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(dailyAt)),
    "请按北京时间 HH:mm 指定执行时间。",
  );
  assert(
    typeof enabled === "boolean" && Array.isArray(skills),
    "请指定岗位状态和技能。",
  );
  loadSkills(db, skills);
  if (enabled && frozen(db))
    throw new HttpError(409, "Agent 已全局冻结，暂时无法启用岗位。");
  if (enabled && !model) throw new HttpError(503, "请先接入模型，再启用岗位。");
  if (enabled && press && model) preparePress(db, press, model, true);
  else if (press?.art) {
    // A paused job can be saved before the search or image service is configured.
    const text = Object.values(press.art).join("\n");
    model?.validate?.(text);
    validateSavedToolText(db, text);
  }
  model?.validate?.(name);
  model?.validate?.(instruction);
  const key = id ?? randomUUID();
  if (
    db
      .prepare("SELECT 1 FROM ai_jobs WHERE demo=? AND name=? AND id<>?")
      .get(+demo, name, key)
  )
    throw new HttpError(409, "岗位名称已存在。");
  if (
    !id &&
    (db
      .prepare("SELECT count(*) FROM ai_jobs WHERE demo=?")
      .pluck()
      .get(+demo) as number) >= 64
  )
    throw new HttpError(409, "最多可创建 64 个岗位。");

  const version = (old?.version ?? 0) + 1;
  const now = Date.now();
  db.prepare(
    `INSERT INTO ai_jobs(id,demo,name,area,instruction,permissions,skills,
      daily_limit,daily_at,enabled,version,owner_id,updated_at,next_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,area=excluded.area,instruction=excluded.instruction,
      permissions=excluded.permissions,skills=excluded.skills,daily_limit=excluded.daily_limit,
      daily_at=excluded.daily_at,enabled=excluded.enabled,version=excluded.version,
      owner_id=excluded.owner_id,updated_at=excluded.updated_at,next_at=excluded.next_at`,
  ).run(
    key,
    +demo,
    name,
    area,
    instruction,
    JSON.stringify(permissions),
    JSON.stringify(skills),
    dailyLimit,
    dailyAt,
    +enabled,
    version,
    actorId,
    new Date(now).toISOString(),
    enabled && dailyAt ? nextDeadline(dailyAt, now) : null,
  );
  if (press)
    db.prepare(
      "INSERT OR REPLACE INTO ai_press_jobs(job_id,options) VALUES(?,?)",
    ).run(key, JSON.stringify(press));
  else if (old?.press)
    db.prepare("DELETE FROM ai_press_jobs WHERE job_id=?").run(key);
  record(db, {
    actorId,
    action: id ? "ai:job-edit" : "ai:job-create",
    reason: key,
    version,
  });
  return job(db, demo, key);
}

export function pauseJob(
  db: DB,
  actorId: string,
  demo: boolean,
  id: string,
  input: unknown,
) {
  fields(input, ["version", "enabled"]);
  assert(input.enabled === false, "快捷操作仅可暂停岗位。");
  const current = job(db, demo, id, changeVersion(input.version, 1));
  if (!current.enabled) return current;
  db.prepare(
    "UPDATE ai_jobs SET enabled=0,next_at=NULL,version=version+1,updated_at=? WHERE id=?",
  ).run(new Date().toISOString(), id);
  record(db, {
    actorId,
    action: "ai:job-pause",
    reason: id,
    version: current.version + 1,
  });
  return job(db, demo, id);
}
