import { randomBytes } from "node:crypto";
import type { Express } from "express";
import type { DB } from "../../database";
import { hash } from "../../input";

const cookieName = "aidapass_visitor";

export function visitorIdFromCookie(cookie = "") {
  const token = cookie.match(
    /(?:^|;\s*)aidapass_visitor=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
  return token ? hash(token) : null;
}

// Mount after public reads so browsing a feed does not create a visitor record.
export function registerVisitor(app: Express, db: DB, production = false) {
  app.use(
    [
      "/api/me",
      "/api/requests",
      "/api/ability",
      "/api/articles",
      "/api/uploads",
      "/api/profile/articles",
    ],
    (req, res, next) => {
      let id = visitorIdFromCookie(req.get("cookie"));
      const exists =
        id && db.prepare("SELECT id FROM visitors WHERE id=?").get(id);
      const now = new Date().toISOString();
      if (!exists) {
        const token = randomBytes(32).toString("hex");
        id = hash(token);
        db.prepare("INSERT INTO visitors VALUES (?,?,?)").run(id, now, now);
        res.cookie(cookieName, token, {
          httpOnly: true,
          secure: production,
          sameSite: "lax",
          maxAge: 365 * 86400000,
          path: "/",
        });
      } else {
        db.prepare(
          "UPDATE visitors SET last_seen=? WHERE id=? AND last_seen<?",
        ).run(now, id, new Date(Date.now() - 86400000).toISOString());
      }
      res.locals.visitorId = id;
      next();
    },
  );
}
