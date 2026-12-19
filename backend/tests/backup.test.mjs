import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { SCHEMA_VERSION } from "../dist/database.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

const version = (db) => db.pragma("user_version", { simple: true });

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filename = join(dir, "site.sqlite");
  const backups = join(dir, "snapshots");
  const run = (...args) =>
    execFileSync(process.execPath, [cli, ...args], {
      env: { ...process.env, DATABASE_PATH: filename },
      encoding: "utf8",
    });
  return { filename, backups, run };
}

test("v18 升级保留模型设置，不默认创建或启用计费岗位", (t) => {
  const { filename, run } = fixture(t);
  run("migrate");
  const old = new Database(filename);
  old.exec(`DROP TABLE ai_job_drafts; DROP TABLE ai_job_runs; DROP TABLE ai_jobs; PRAGMA user_version=18;
    INSERT INTO ai_model_settings VALUES (1,2,'deepseek','model-a','test-sealed-value')`);
  old.close();
  run("migrate");
  run("migrate");
  const db = new Database(filename, { readonly: true });
  try {
    assert.equal(version(db), SCHEMA_VERSION);
    assert.equal(
      db
        .prepare("SELECT sealed FROM ai_model_settings WHERE version=2")
        .pluck()
        .get(),
      "test-sealed-value",
    );
    assert.equal(db.prepare("SELECT count(*) FROM ai_jobs").pluck().get(), 0);
    assert.equal(
      db.prepare("SELECT count(*) FROM ai_job_runs").pluck().get(),
      0,
    );
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally {
    db.close();
  }
});

test("v16 升级到 v17 可重复执行，保留访客与旧测评答卷，主站和测评账号归属互斥", (t) => {
  const { filename, run } = fixture(t);
  run("migrate");
  const old = new Database(filename);
  const attempts = (db) =>
    db.prepare("SELECT * FROM ability_attempts ORDER BY id").all();
  let before;
  try {
    old.exec(`
      DROP INDEX ability_attempt_site_owner;
      ALTER TABLE ability_attempts DROP COLUMN site_account_id;
      PRAGMA user_version=16;
      INSERT INTO profiles(id,owner_hash,nickname) VALUES ('p','owner','用户');
      INSERT INTO site_accounts(id,username,email,password,verified,profile_id,created_at)
        VALUES ('member','user','same@example.test','digest',1,'p',1);
      INSERT INTO ability_accounts VALUES ('exam','same@example.test','digest',1,'2026-01-01');
      INSERT INTO ability_attempts(id,visitor_id,account_id,mode,answers,questions,versions,created_at,updated_at)
        VALUES ('guest','browser',NULL,'quick','{"q1":1}','[]','{}','2026-01-01','2026-01-02'),
               ('legacy','browser','exam','full','{"q2":2}','[]','{}','2026-01-01','2026-01-03');
    `);
    before = attempts(old);
  } finally {
    old.close();
  }
  run("migrate");
  run("migrate");
  const current = new Database(filename);
  try {
    assert.equal(version(current), SCHEMA_VERSION);
    assert.deepEqual(
      attempts(current),
      before.map((row) => ({ ...row, site_account_id: null })),
    );
    assert.equal(
      current.pragma("index_info(ability_attempt_site_owner)")[0]?.name,
      "site_account_id",
    );
    const assign = current.prepare(
      "UPDATE ability_attempts SET site_account_id=? WHERE id=?",
    );
    assert.throws(() => assign.run("member", "legacy"), {
      code: "SQLITE_CONSTRAINT_CHECK",
    });
    assert.throws(() => assign.run("missing", "guest"), {
      code: "SQLITE_CONSTRAINT_FOREIGNKEY",
    });
    assert.equal(assign.run("member", "guest").changes, 1);
    assert.deepEqual(current.pragma("foreign_key_check"), []);
  } finally {
    current.close();
  }
});

test("v15 升级可重复执行，保留原授权状态且不会自动启用 AI，旧快照可独立还原", (t) => {
  const { filename, backups, run } = fixture(t);
  run("migrate");
  const old = new Database(filename);
  old.exec(`DROP TABLE ai_runs; DROP TABLE ai_skills; PRAGMA user_version=15;
    INSERT INTO agent_freezes(scope,target) VALUES('all','');`);
  old.close();
  run("backup", backups);
  run("migrate");
  run("migrate");
  const current = new Database(filename, { readonly: true });
  try {
    assert.equal(version(current), SCHEMA_VERSION);
    assert.equal(
      current.prepare("SELECT scope FROM agent_freezes").pluck().get(),
      "all",
    );
    for (const table of ["ai_runs", "ai_skills", "agent_clients"])
      assert.equal(
        current
          .prepare("SELECT count(*) FROM " + table)
          .pluck()
          .get(),
        0,
      );
  } finally {
    current.close();
  }
  const file = readdirSync(backups).find((name) => name.endsWith(".sqlite"));
  copyFileSync(join(backups, file), filename);
  const restored = new Database(filename, { readonly: true });
  try {
    assert.equal(version(restored), 15);
    assert.equal(
      restored
        .prepare("SELECT name FROM sqlite_master WHERE name='ai_runs'")
        .get(),
      undefined,
    );
    assert.equal(restored.pragma("integrity_check", { simple: true }), "ok");
  } finally {
    restored.close();
  }
});

test("freeze-agents quarantines a restored copy and invalidates all saved credentials across restarts", (t) => {
  const { filename, backups, run } = fixture(t);
  run("migrate");
  const live = new Database(filename);
  try {
    live.exec(`INSERT INTO profiles(id,owner_hash,nickname) VALUES ('p','agent:p','采编'),('a','admin','管理员');
      INSERT INTO agent_clients(id,name,token_hash,profile_id,role,created_at,expires_at,created_by,reason)
        VALUES ('c','采编','digest','p','writer','2026-01-01','2099-01-01','a','演练');
      INSERT INTO agent_grants(client_id,actions,owner,daily_limit) VALUES ('c','[]','a',3);
      INSERT INTO agent_sessions VALUES ('short-digest','c','2099-01-01');`);
    run("backup", backups);
    live.exec("UPDATE agent_clients SET revoked_at='2026-02-01'");
  } finally {
    live.close();
  }
  const [file] = readdirSync(backups).filter((f) => f.endsWith(".sqlite"));
  copyFileSync(join(backups, file), filename);
  run("freeze-agents");
  run("migrate");
  const restored = new Database(filename, { readonly: true });
  try {
    assert.ok(
      restored
        .prepare("SELECT revoked_at FROM agent_clients WHERE id='c'")
        .pluck()
        .get(),
    );
    assert.equal(
      restored.prepare("SELECT count(*) FROM agent_sessions").pluck().get(),
      0,
    );
    assert.equal(
      restored.prepare("SELECT scope FROM agent_freezes").pluck().get(),
      "all",
    );
    assert.equal(
      restored.prepare("SELECT outcome FROM agent_events").pluck().get(),
      "alert",
    );
  } finally {
    restored.close();
  }
});

test("backup captures committed v4 data before migration and leaves a restorable v4 snapshot", (t) => {
  const { filename, backups, run } = fixture(t);
  const legacy = new Database(filename);
  try {
    // Keep the original connection open so the backup has to include WAL data.
    legacy.pragma("journal_mode = WAL");
    legacy.exec(`
      PRAGMA user_version = 4;
      CREATE TABLE visitors (
        id TEXT PRIMARY KEY, created_at TEXT NOT NULL, last_seen TEXT NOT NULL
      );
      INSERT INTO visitors VALUES ('visitor', '2026-01-01', '2026-01-02');
    `);
    run("backup", backups);
    assert.equal(version(legacy), 4);
    run("check");
    assert.equal(version(legacy), 4);
  } finally {
    legacy.close();
  }
  run("migrate");
  const files = readdirSync(backups).filter((name) => name.endsWith(".sqlite"));
  assert.equal(files.length, 1);
  for (const [path, expectedVersion] of [
    [filename, SCHEMA_VERSION],
    [join(backups, files[0]), 4],
  ]) {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(version(db), expectedVersion);
      assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
      assert.equal(
        db
          .prepare("SELECT last_seen FROM visitors WHERE id = 'visitor'")
          .pluck()
          .get(),
        "2026-01-02",
      );
    } finally {
      db.close();
    }
  }
});

test("v8 news, bylines, comments and attachment links survive the review migration and its rollback snapshot", (t) => {
  const { filename, backups, run } = fixture(t);
  const legacy = new Database(filename);
  const readRows = (db) =>
    db
      .prepare(
        `
      SELECT a.id, a.author, a.profile_id, a.status, a.hidden_state, a.visibility,
             a.version, a.body, a.cover, c.body AS comment, f.filename, p.pinned_id
      FROM articles a LEFT JOIN profiles p ON p.id=a.profile_id
      LEFT JOIN article_comments c ON c.article_id=a.id
      LEFT JOIN article_uploads u ON u.article_id=a.id
      LEFT JOIN uploads f ON f.id=u.upload_id
      ORDER BY a.id
    `,
      )
      .all();
  let expected;
  try {
    legacy.exec(`
      PRAGMA user_version = 8;
      CREATE TABLE visitors(id TEXT PRIMARY KEY, created_at TEXT, last_seen TEXT);
      INSERT INTO visitors VALUES ('browser','2026-01-01','2026-01-04');
      CREATE TABLE profiles(id TEXT PRIMARY KEY, owner_hash TEXT, nickname TEXT, pinned_id TEXT,
                            bio TEXT, avatar BLOB, avatar_version TEXT, avatar_color TEXT, plate TEXT, plate_visible INTEGER,
                            bio_visible INTEGER, list_visible INTEGER);
      CREATE TABLE articles(
        id TEXT PRIMARY KEY, visitor_id TEXT, idempotency_key TEXT, payload_hash TEXT, section TEXT,
        title TEXT, summary TEXT, body TEXT, tag TEXT, cover TEXT, author TEXT, status TEXT,
        created_at TEXT, profile_id TEXT REFERENCES profiles(id), hidden_state TEXT,
        previous_state TEXT, visibility TEXT, comments_enabled INTEGER, version INTEGER, updated_at TEXT
      );
      CREATE TABLE uploads(id TEXT PRIMARY KEY, visitor_id TEXT REFERENCES visitors(id), filename TEXT, mime TEXT,
                           bytes INTEGER, created_at TEXT, profile_id TEXT REFERENCES profiles(id), attached INTEGER);
      CREATE TABLE article_uploads(article_id TEXT REFERENCES articles(id), upload_id TEXT REFERENCES uploads(id),
                                   PRIMARY KEY(article_id,upload_id));
      CREATE TABLE article_comments(id TEXT PRIMARY KEY, article_id TEXT REFERENCES articles(id),
                                    profile_id TEXT REFERENCES profiles(id), body TEXT, created_at TEXT);
      INSERT INTO profiles(id,owner_hash,nickname,pinned_id,bio_visible,list_visible)
        VALUES ('author','hash','同名','public',1,1);
      INSERT INTO articles(id,idempotency_key,section,body,author,status,created_at,profile_id,hidden_state,visibility,comments_enabled,version)
        VALUES ('public','a','news','已公开原文','同名','published','2026-01-01','author',NULL,'public',1,4),
               ('private','b','news','私密原文','同名','hidden','2026-01-02','author','private','private',0,3),
               ('guest','c','news','游客原文','同名','published','2026-01-03',NULL,NULL,'public',0,1);
      INSERT INTO uploads VALUES ('img','browser','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png','image/png',70,'2026-01-02','author',1);
      UPDATE articles SET cover='/api/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png' WHERE id='private';
      INSERT INTO article_uploads VALUES ('private','img');
      INSERT INTO article_comments VALUES ('reply','public','author','保留留言','2026-01-04');
    `);
    expected = readRows(legacy);
    assert.equal(expected.length, 3);
  } finally {
    legacy.close();
  }
  run("backup", backups);
  run("migrate");
  run("migrate");
  const files = readdirSync(backups).filter((name) => name.endsWith(".sqlite"));
  assert.equal(files.length, 1);
  for (const [path, schema] of [
    [filename, SCHEMA_VERSION],
    [join(backups, files[0]), 8],
  ]) {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(version(db), schema);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
      assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
      assert.deepEqual(readRows(db), expected);
      const tables = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='table'
        AND name IN ('article_reviews','review_uploads','article_history') ORDER BY name
      `,
        )
        .pluck()
        .all();
      assert.deepEqual(
        tables,
        path === filename
          ? ["article_history", "article_reviews", "review_uploads"]
          : [],
      );
      if (path === filename) {
        assert.ok(schema >= 9);
        for (const table of tables)
          assert.equal(
            db
              .prepare("SELECT count(*) FROM " + table)
              .pluck()
              .get(),
            0,
          );
      }
    } finally {
      db.close();
    }
  }
});

test("v9 review history, pending replacements and legacy hidden rows survive operations migration and rollback", (t) => {
  const { filename, backups, run } = fixture(t);
  const legacy = new Database(filename);
  const rows = (db) =>
    db
      .prepare(
        `
      SELECT a.id, a.status, a.hidden_state, a.title, a.version, p.nickname,
             r.state, r.title AS proposal, h.actor_profile_id, h.action, h.note, h.snapshot
      FROM articles a JOIN profiles p ON p.id=a.profile_id
      LEFT JOIN article_reviews r ON r.article_id=a.id
      LEFT JOIN article_history h ON h.article_id=a.id
      ORDER BY a.id
    `,
      )
      .all();
  let before;
  try {
    legacy.exec(`
      PRAGMA user_version = 9;
      CREATE TABLE profiles(id TEXT PRIMARY KEY, owner_hash TEXT, nickname TEXT);
      CREATE TABLE articles(
        id TEXT PRIMARY KEY, profile_id TEXT REFERENCES profiles(id), section TEXT, title TEXT,
        idempotency_key TEXT, status TEXT, hidden_state TEXT, version INTEGER, created_at TEXT
      );
      CREATE TABLE article_reviews(
        article_id TEXT PRIMARY KEY REFERENCES articles(id), state TEXT, title TEXT, updated_at TEXT
      );
      CREATE TABLE article_history(
        article_id TEXT, version INTEGER, actor_profile_id TEXT REFERENCES profiles(id),
        role TEXT, action TEXT, at TEXT, note TEXT, snapshot TEXT, PRIMARY KEY(article_id,version)
      );
      INSERT INTO profiles VALUES ('a','hash-a','管理员'), ('b','hash-b','审核员');
      INSERT INTO articles VALUES
        ('live','a','news','已通过','key1','published',NULL,3,'2026-01-01'),
        ('hidden','a','news','旧隐藏稿','key2','hidden',NULL,1,'2026-01-02');
      INSERT INTO article_reviews VALUES ('live','pending','待审新版本','2026-01-03');
      INSERT INTO article_history VALUES
        ('live',2,'b','reviewer','approve','2026-01-01','已核实','{"title":"已通过"}');
    `);
    before = rows(legacy);
    assert.equal(before.length, 2);
  } finally {
    legacy.close();
  }
  run("backup", backups);
  run("migrate");
  run("migrate");
  const [snapshot] = readdirSync(backups).filter((f) => f.endsWith(".sqlite"));
  assert.ok(SCHEMA_VERSION >= 10);
  for (const [path, schema] of [
    [filename, SCHEMA_VERSION],
    [join(backups, snapshot), 9],
  ]) {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(version(db), schema);
      assert.deepEqual(rows(db), before);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
      assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
      const tables = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='table'
        AND name IN ('article_takedowns','profile_role_history') ORDER BY name
      `,
        )
        .pluck()
        .all();
      assert.deepEqual(
        tables,
        schema === 9 ? [] : ["article_takedowns", "profile_role_history"],
      );
      for (const table of tables)
        assert.equal(
          db
            .prepare("SELECT count(*) FROM " + table)
            .pluck()
            .get(),
          0,
        );
    } finally {
      db.close();
    }
  }
});

test("v11 broad write and review credentials are revoked exactly once, retaining old revocation evidence and receipts", (t) => {
  const { filename, backups, run } = fixture(t);
  const legacy = new Database(filename);
  try {
    legacy.exec(`
      PRAGMA user_version=11;
      CREATE TABLE profiles(id TEXT PRIMARY KEY,owner_hash TEXT,nickname TEXT);
      INSERT INTO profiles VALUES ('a','human','管理员'),('w','agent:w','采编'),('r','agent:r','审核');
      CREATE TABLE agent_clients (
        id TEXT PRIMARY KEY, name TEXT, token_hash TEXT, profile_id TEXT REFERENCES profiles(id),
        role TEXT, created_at TEXT, expires_at TEXT, created_by TEXT REFERENCES profiles(id),
        reason TEXT, revoked_at TEXT, revoked_by TEXT REFERENCES profiles(id), revoke_reason TEXT, last_used_at TEXT);
      INSERT INTO agent_clients VALUES
        ('writer','甲','w','w','writer','2026-01-01','2999-01-01','a','采编',NULL,NULL,NULL,NULL),
        ('reviewer','乙','r','r','reviewer','2026-01-01','2999-01-01','a','审核',NULL,NULL,NULL,NULL),
        ('previous','丙','p','w','writer','2026-01-01','2999-01-01','a','交接','2026-02-02','a','离职',NULL);
      CREATE TABLE agent_receipts (
        client_id TEXT REFERENCES agent_clients(id), request_key TEXT, fingerprint TEXT, action TEXT,
        article_id TEXT, version INTEGER, at TEXT, result TEXT, PRIMARY KEY(client_id,request_key));
      INSERT INTO agent_receipts VALUES ('writer','key','sum','submit','story',2,'2026-02-01','{}');
    `);
  } finally {
    legacy.close();
  }
  run("backup", backups);
  const [file] = readdirSync(backups).filter((f) => f.endsWith(".sqlite"));
  const read = (path, expected) => {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(version(db), expected);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
      assert.equal(
        db
          .prepare(
            "SELECT count(*) FROM agent_receipts WHERE action='submit' AND version=2",
          )
          .pluck()
          .get(),
        1,
      );
      return db
        .prepare(
          "SELECT id,revoked_at,revoked_by,revoke_reason FROM agent_clients ORDER BY id",
        )
        .all();
    } finally {
      db.close();
    }
  };
  run("migrate");
  const original = read(join(backups, file), 11);
  const upgraded = read(filename, SCHEMA_VERSION);
  assert.equal(original.length, 3);
  assert.deepEqual(upgraded[0], original[0]);
  for (const i of [1, 2]) {
    assert.equal(original[i].revoked_at, null);
    assert.ok(upgraded[i].revoked_at && upgraded[i].revoke_reason);
  }
  run("migrate");
  assert.deepEqual(read(filename, SCHEMA_VERSION), upgraded);
});

test("v10 authorizations and takedowns survive Agent migration, and the original snapshot can be restored", (t) => {
  const { filename, backups, run } = fixture(t);
  const legacy = new Database(filename);
  const rows = (db) =>
    db
      .prepare(
        `
    SELECT a.id,a.status,a.version,t.version AS held,h.action,h.note,
      r.profile_id,r.to_role,r.reason,r.actor_profile_id
    FROM articles a JOIN article_takedowns t ON a.id=t.article_id
    JOIN article_history h ON h.article_id=a.id AND h.version=t.version
    JOIN profile_role_history r ON r.profile_id=a.profile_id
  `,
      )
      .all();
  let before;
  try {
    legacy.exec(`
      PRAGMA user_version=10;
      CREATE TABLE profiles(id TEXT PRIMARY KEY,owner_hash TEXT,nickname TEXT);
      CREATE TABLE articles(id TEXT PRIMARY KEY,profile_id TEXT REFERENCES profiles(id),
        section TEXT,idempotency_key TEXT,status TEXT,version INTEGER,created_at TEXT);
      CREATE TABLE article_history(article_id TEXT,version INTEGER,actor_profile_id TEXT REFERENCES profiles(id),
        role TEXT,action TEXT,at TEXT,note TEXT,snapshot TEXT,PRIMARY KEY(article_id,version));
      CREATE TABLE article_takedowns(article_id TEXT PRIMARY KEY REFERENCES articles(id),version INTEGER,
        FOREIGN KEY(article_id,version) REFERENCES article_history(article_id,version));
      CREATE TABLE profile_role_history(id INTEGER PRIMARY KEY,profile_id TEXT REFERENCES profiles(id),version INTEGER,
        actor_profile_id TEXT REFERENCES profiles(id),from_role TEXT,to_role TEXT,reason TEXT,at TEXT,
        UNIQUE(profile_id,version));
      INSERT INTO profiles VALUES ('a','hash-a','管理员'),('b','hash-b','人工审核员');
      INSERT INTO articles VALUES ('story','b','news','key','hidden',3,'2026-01-01');
      INSERT INTO article_history VALUES ('story',3,'a','admin','take_down','2026-01-03','核对来源',NULL);
      INSERT INTO article_takedowns VALUES ('story',3);
      INSERT INTO profile_role_history VALUES (1,'b',1,'a','author','reviewer','值班','2026-01-02');
    `);
    before = rows(legacy);
    assert.equal(before.length, 1);
  } finally {
    legacy.close();
  }
  run("backup", backups);
  run("migrate");
  run("migrate");
  const [snapshot] = readdirSync(backups).filter((f) => f.endsWith(".sqlite"));
  const restored = join(backups, "restored.sqlite");
  copyFileSync(join(backups, snapshot), restored);
  const tables = [
    "agent_alert_outbox",
    "agent_articles",
    "agent_assignments",
    "agent_checks",
    "agent_clients",
    "agent_draft_uploads",
    "agent_events",
    "agent_freezes",
    "agent_grants",
    "agent_notes",
    "agent_receipts",
    "agent_sessions",
  ];
  assert.ok(SCHEMA_VERSION >= 12);
  for (const [path, schema] of [
    [filename, SCHEMA_VERSION],
    [restored, 10],
  ]) {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(version(db), schema);
      assert.deepEqual(db.pragma("foreign_key_check"), []);
      assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
      assert.deepEqual(rows(db), before);
      const found = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'agent_*' ORDER BY name",
        )
        .pluck()
        .all();
      assert.deepEqual(found, schema === 10 ? [] : tables);
      for (const table of found)
        assert.equal(
          db
            .prepare("SELECT count(*) FROM " + table)
            .pluck()
            .get(),
          0,
        );
    } finally {
      db.close();
    }
  }
});
