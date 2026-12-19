import {
  openDatabase,
  initialContent,
  importContent,
  contentKinds,
  SCHEMA_VERSION,
} from "./database";
import { freezeAfterRestore } from "./modules/agents/security";
import { accountCli } from "./modules/auth/accountCli";
import { resolve, dirname, join } from "node:path";
import Database from "better-sqlite3";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  existsSync,
} from "node:fs";
const [command, argument] = process.argv.slice(2);
const filename = resolve(process.env.DATABASE_PATH || "data/aidapass.sqlite");
const maintenanceCommand = [
  "freeze-agents",
  "retry-agent-alerts",
  "expire-sessions",
  "init-owner",
  "recover-owner",
  "invite-profile",
].includes(command);
if (
  maintenanceCommand &&
  (!process.env.DATABASE_PATH?.trim() ||
    argument !== undefined ||
    !existsSync(filename))
)
  throw new Error(
    "请用 DATABASE_PATH 明确指定已迁移的数据库。此命令不接受位置参数，账号凭证只能通过交互终端或标准输入提供。",
  );
if (
  ["backup", "check", "export-requests", "import"].includes(command) &&
  !existsSync(filename)
)
  throw new Error(
    "Database does not exist. Check DATABASE_PATH; run migrate for a new installation.",
  );
// The deployer takes its rollback snapshot with the new CLI before migration.
// Opening through openDatabase() here would already upgrade the source file.
const db = ["backup", "check", "export-requests"].includes(command)
  ? new Database(filename, { readonly: true, fileMustExist: true })
  : maintenanceCommand
    ? new Database(filename, { fileMustExist: true })
    : openDatabase(filename);
try {
  if (maintenanceCommand) {
    if (db.pragma("user_version", { simple: true }) !== SCHEMA_VERSION)
      throw new Error("请先备份并迁移数据库。");
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 5000");
    if (command === "freeze-agents") {
      freezeAfterRestore(db);
      console.log("Agent access frozen. All existing credentials revoked.");
    } else if (command === "retry-agent-alerts") {
      const changed = db
        .prepare(
          `UPDATE agent_alert_outbox SET attempts=0,next_at=?,lease=NULL
        WHERE next_at IS NULL`,
        )
        .run(Date.now()).changes;
      console.log("已将失败的 Agent 告警重新排队。", changed);
    } else if (command === "expire-sessions") {
      db.transaction(() => {
        db.exec(
          "DELETE FROM site_sessions; DELETE FROM site_tokens; DELETE FROM ability_sessions; DELETE FROM ability_tokens;",
        );
      }).immediate();
      console.log("已撤销主站和测评账号会话及邮件链接。");
    } else await accountCli(db, command);
  } else if (command === "migrate") console.log("Schema is ready.");
  else if (command === "seed-export")
    writeFileSync(
      argument || "content.json",
      JSON.stringify(initialContent(), null, 2),
      { mode: 0o600 },
    );
  else if (command === "import") {
    if (!argument) throw new Error("Usage: cli import content.json");
    const records = JSON.parse(readFileSync(argument, "utf8"));
    if (!Array.isArray(records) || records.length > 10000)
      throw new Error("Expected content array (maximum 10000 records).");
    for (const r of records) {
      if (
        !contentKinds.includes(r.kind) ||
        typeof r.id !== "string" ||
        !r.id ||
        !Number.isInteger(r.position) ||
        !r.body ||
        typeof r.body !== "object"
      )
        throw new Error("Invalid content record.");
      if (r.kind === "config") {
        if (
          r.id !== "assessment" ||
          !Array.isArray(r.body.questions) ||
          !r.body.questions.length ||
          !r.body.recommendations
        )
          throw new Error("Invalid assessment configuration.");
        for (const q of r.body.questions)
          if (
            !q.id ||
            !q.question ||
            !Array.isArray(q.options) ||
            !q.options.length ||
            q.options.some(
              (o: any) =>
                !o.id ||
                !o.label ||
                !["thinker", "creator", "organizer"].includes(o.archetype),
            )
          )
            throw new Error("Invalid question.");
      } else if (r.kind === "tiers") {
        if (r.id !== r.body.code || !r.body.bestFor || !r.body.title)
          throw new Error("Invalid tier.");
      } else {
        if (r.id !== r.body.id)
          throw new Error("Record ID does not match content ID.");
        if (
          r.kind === "gear" &&
          (!r.body.name ||
            !Number.isFinite(r.body.price) ||
            r.body.price < 0 ||
            !Array.isArray(r.body.specs) ||
            !/^\/(?!\/)/.test(r.body.image))
        )
          throw new Error("Invalid gear.");
        if (
          r.kind === "news" &&
          (!r.body.title ||
            !Array.isArray(r.body.paragraphs) ||
            !Array.isArray(r.body.takeaways))
        )
          throw new Error("Invalid article.");
        if (
          r.kind === "courses" &&
          (!r.body.title ||
            !Array.isArray(r.body.objectives) ||
            !Array.isArray(r.body.syllabus))
        )
          throw new Error("Invalid course.");
      }
    }
    // A backup is mandatory before changing production content.
    const backup = join(
      dirname(filename),
      "backups",
      `aidapass-pre-import-${Date.now()}.sqlite`,
    );
    mkdirSync(dirname(backup), { recursive: true, mode: 0o700 });
    await db.backup(backup);
    db.transaction(() => importContent(db, records, true))();
    console.log("Content imported. Backup:", backup);
  } else if (command === "export-requests") {
    if (!argument)
      throw new Error(
        "Specify an export filename (contains contact information).",
      );
    if (existsSync(argument)) throw new Error("Export target already exists.");
    const rows = db
      .prepare(
        "SELECT id,kind,status,body,created_at FROM requests ORDER BY created_at",
      )
      .all();
    writeFileSync(argument, JSON.stringify(rows, null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    console.log("Requests exported. Keep this file private.");
  } else if (command === "backup") {
    const dir = resolve(argument || join(dirname(filename), "backups"));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const target = join(
      dir,
      `aidapass-daily-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`,
    );
    await db.backup(target);
    const snapshots = readdirSync(dir)
      .filter((n) => /^aidapass-daily-[\dTZ-]+\.sqlite$/.test(n))
      .sort()
      .reverse();
    for (const name of snapshots.slice(7)) unlinkSync(join(dir, name));
    console.log("Backup complete:", target);
  } else if (command === "check") {
    console.log(db.pragma("integrity_check"));
    console.log("schema", db.pragma("user_version", { simple: true }));
  } else
    throw new Error(
      "Commands: migrate | init-owner | recover-owner | invite-profile | expire-sessions | seed-export [file] | import file | export-requests file | backup [directory] | check | freeze-agents | retry-agent-alerts",
    );
} finally {
  db.close();
}
