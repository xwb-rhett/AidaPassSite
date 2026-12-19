import { createHash, randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { publishedArticles } from "../content/feed";
import { visibleArticle } from "../operations/sampleVisibility";
import { managedArticles } from "../content/articleManagement";
import { assert, HttpError } from "../../middleware/http";

type Profile = {
  id: string;
  nickname: string;
  bio: string;
  bio_visible: number;
  list_visible: number;
  plate: string | null;
  plate_visible: number;
  avatar: Buffer | null;
  avatar_version: string | null;
  avatar_color: string | null;
  pinned_id: string | null;
};

const jpegPrefix = "data:image/jpeg;base64,";

// The editor sends a small square JPEG from canvas, never a cloud storage
// path or short-lived signed URL. Check the frame size before serving it.
function avatarBytes(input: unknown) {
  if (input === null) return null;
  const message = "请上传 64 KB 以内的正方形 JPEG 头像。";
  assert(typeof input === "string" && input.startsWith(jpegPrefix), message);
  const data = input.slice(jpegPrefix.length);
  const bytes = Buffer.from(data, "base64");
  assert(
    bytes.length <= 65536 &&
      bytes.length > 16 &&
      bytes.toString("base64") === data &&
      bytes.readUInt16BE(0) === 0xffd8 &&
      bytes.readUInt16BE(bytes.length - 2) === 0xffd9,
    message,
  );
  let frame = false;
  for (let offset = 2; offset + 4 < bytes.length;) {
    assert(bytes[offset] === 0xff, message);
    const marker = bytes[offset + 1],
      length = bytes.readUInt16BE(offset + 2);
    assert(length >= 2 && offset + length + 2 < bytes.length, message);
    if (marker >= 0xc0 && marker <= 0xc2) {
      assert(length >= 8, message);
      const height = bytes.readUInt16BE(offset + 5),
        width = bytes.readUInt16BE(offset + 7);
      assert(height > 0 && height <= 1024 && height === width, message);
      frame = true;
    }
    if (marker === 0xda && frame) return bytes;
    offset += length + 2;
  }
  throw new HttpError(400, message);
}

function profileView(row: Profile, owner: boolean) {
  return {
    id: row.id,
    nickname: row.nickname,
    bio: owner || row.bio_visible ? row.bio : "",
    listVisible: !!row.list_visible,
    plate: owner || row.plate_visible ? row.plate : null,
    ...(owner
      ? { bioVisible: !!row.bio_visible, plateVisible: !!row.plate_visible }
      : {}),
    avatarColor: row.avatar_color,
    avatar: row.avatar ? jpegPrefix + row.avatar.toString("base64") : null,
    pinnedId: row.pinned_id,
  };
}

function profilePage(
  db: DB,
  row: Profile,
  view: "owner" | "visitor" | "export",
) {
  const owner = view !== "visitor";
  const articles =
    owner || row.list_visible
      ? publishedArticles(
          db,
          "WHERE profileId=? ORDER BY createdAt DESC,id DESC",
          [row.id],
          view === "export",
        )
      : [];
  const profile = profileView(row, owner);
  if (!articles.some((item) => item.id === profile.pinnedId))
    profile.pinnedId = null;
  return view === "owner"
    ? { profile, articles, managed: managedArticles(db, row.id) }
    : { profile, articles };
}

function updateProfile(
  db: DB,
  previous: Profile,
  input: Record<string, unknown>,
) {
  assert(
    input && typeof input === "object" && !Array.isArray(input),
    "资料格式无效。",
  );
  const next = { ...previous };
  const {
    nickname,
    bio,
    bioVisible,
    listVisible,
    avatar,
    avatarColor,
    plate,
    plateVisible,
    pinnedId,
  } = input;
  if (nickname !== undefined) {
    assert(
      typeof nickname === "string" &&
        nickname.trim() &&
        nickname.trim().length <= 20 &&
        !/[\u0000-\u001f\u007f]/.test(nickname),
      "昵称需要 1–20 个字。",
    );
    assert(!/\S+@\S+/.test(nickname), "请不要使用邮箱作为公开昵称。");
    next.nickname = nickname.trim();
  }
  if (bio !== undefined) {
    assert(typeof bio === "string" && bio.length <= 100, "介绍最多 100 字。");
    next.bio = bio.trim();
  }
  if (bioVisible !== undefined) {
    assert(typeof bioVisible === "boolean", "请选择是否展示个人介绍。");
    next.bio_visible = Number(bioVisible);
  }
  if (listVisible !== undefined) {
    assert(typeof listVisible === "boolean", "请选择是否在主页展示发布列表。");
    next.list_visible = Number(listVisible);
  }
  if (avatar !== undefined) {
    next.avatar = avatarBytes(avatar);
    next.avatar_version = next.avatar
      ? createHash("sha256").update(next.avatar).digest("hex").slice(0, 16)
      : null;
  }
  if (avatarColor !== undefined) {
    assert(
      avatarColor === null ||
        (typeof avatarColor === "string" &&
          /^#[a-f0-9]{6}$/i.test(avatarColor)),
      "头像颜色无效。",
    );
    next.avatar_color = avatarColor;
  }
  if (plate !== undefined) {
    assert(
      plate === null ||
        (typeof plate === "string" && /^[IC][AD][TV][EW]$/.test(plate)),
      "铭牌组合无效。",
    );
    next.plate = plate;
  }
  if (plateVisible !== undefined) {
    assert(typeof plateVisible === "boolean", "请选择是否展示铭牌。");
    next.plate_visible = Number(plateVisible);
  }
  if (!next.plate) next.plate_visible = 0;
  if (pinnedId !== undefined) {
    assert(
      pinnedId === null ||
        (typeof pinnedId === "string" &&
          db
            .prepare(
              `SELECT 1 FROM articles a WHERE a.id=? AND a.profile_id=? AND ${visibleArticle}`,
            )
            .get(pinnedId, next.id)),
      "只能选择自己已公开的发布作为代表作。",
    );
    next.pinned_id = pinnedId;
  }
  db.prepare(
    "UPDATE profiles SET nickname=@nickname, bio=@bio, avatar=@avatar, avatar_version=@avatar_version, avatar_color=@avatar_color, " +
      "bio_visible=@bio_visible, list_visible=@list_visible, " +
      "plate=@plate, plate_visible=@plate_visible, pinned_id=@pinned_id WHERE id=@id",
  ).run(next);
  return next;
}

export function registerProfiles(
  app: Express,
  db: DB,
  notify: (section: "news" | "literacy") => void,
  authenticate: RequestHandler,
) {
  const byOwner = db.prepare(
    "SELECT id,nickname,bio,bio_visible,list_visible,avatar,avatar_version,avatar_color,plate,plate_visible,pinned_id FROM profiles WHERE owner_hash=?",
  );
  const load: RequestHandler = (_req, res, next) => {
    const hash = res.locals.ownerHash;
    let row = byOwner.get(hash);
    if (!row) {
      const id = randomUUID();
      db.prepare(
        "INSERT INTO profiles(id,owner_hash,nickname) VALUES(?,?,?) ON CONFLICT(owner_hash) DO NOTHING",
      ).run(id, hash, "玩家" + id.slice(0, 6));
      row = byOwner.get(hash);
    }
    res.locals.profile = row;
    next();
  };
  app.get("/api/profile/card", authenticate, (_req, res) => {
    const row = byOwner.get(res.locals.ownerHash) as Profile | undefined;
    res.json({
      profile: row ? profileView(row, true) : null,
      articleRole: res.locals.articleRole,
    });
  });
  app.get("/api/profile", authenticate, load, (_req, res) => {
    res.json(profilePage(db, res.locals.profile, "owner"));
  });
  app.get("/api/profile/export", authenticate, load, (_req, res) => {
    res.json(profilePage(db, res.locals.profile, "export"));
  });
  app.put("/api/profile", authenticate, load, (req, res) => {
    const before: Profile = res.locals.profile;
    const row = updateProfile(db, before, req.body);
    if (
      before.nickname !== row.nickname ||
      before.avatar_version !== row.avatar_version ||
      before.avatar_color !== row.avatar_color ||
      (before.plate_visible ? before.plate : null) !==
        (row.plate_visible ? row.plate : null)
    ) {
      for (const section of ["news", "literacy"] as const) {
        if (
          db
            .prepare(
              `SELECT 1 FROM articles a WHERE a.profile_id=? AND a.section=? AND ${visibleArticle} LIMIT 1`,
            )
            .get(row.id, section)
        )
          notify(section);
      }
    }
    res.json(profilePage(db, row, "owner"));
  });
  app.get("/api/profiles/:id", (req, res) => {
    const row = db
      .prepare("SELECT * FROM profiles WHERE id=?")
      .get(req.params.id) as Profile | undefined;
    if (!row) throw new HttpError(404, "没有找到这个主页。");
    res.json(profilePage(db, row, "visitor"));
  });
  app.get("/api/profiles/:id/avatar", (req, res) => {
    const row = db
      .prepare("SELECT avatar FROM profiles WHERE id=?")
      .get(req.params.id) as { avatar: Buffer | null } | undefined;
    if (!row) throw new HttpError(404, "没有找到这个主页。");
    if (!row.avatar) return res.status(204).end();
    res.type("image/jpeg").send(row.avatar);
  });

  return load;
}
