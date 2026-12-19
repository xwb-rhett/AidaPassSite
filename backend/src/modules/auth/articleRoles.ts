import type { Request, RequestHandler, Response } from "express";
import type { DB } from "../../database";
import { confirmMemberSession } from "./accounts";
import type { ArticleSection } from "@aidapass/shared/types";
import { hash, plainObject } from "../../input";
import { HttpError } from "../../middleware/http";

import {
  articleRoles,
  publicationMode,
  type ArticleRole,
} from "@aidapass/shared/articlePolicy";
export type { ArticleRole };

export type ConfirmArticleActor = (
  req: Request,
  res: Response,
) => {
  id: string;
  role: ArticleRole;
};

// Recheck under the same SQLite write lock as the publication or decision.
// A role change in either direction must not silently change a queued action.
export function articleActorGuard(
  db: DB,
  roleFor: (hash: string) => ArticleRole,
): ConfirmArticleActor {
  return (req, res) => {
    const { profile, ownerHash, articleRole, fixtureIdentity } = res.locals;
    if (fixtureIdentity !== true) confirmMemberSession(db, req, profile.id);
    const role = roleFor(ownerHash);
    if (role !== articleRole || role.startsWith("agent-"))
      throw new HttpError(403, "投稿或审核权限已变更，请重新核对。");
    return { id: profile.id, role };
  };
}

// Isolated fixtures can pin roles. Production roles come from the local database.
export function articleRoleMap(config?: Record<string, ArticleRole>) {
  const invalid = () =>
    new Error("演示授权必须是账号 ID 到有效投稿角色的映射。");
  if (config === undefined) return new Map<string, ArticleRole>();
  if (!plainObject(config)) throw invalid();
  const result = new Map<string, ArticleRole>();
  for (const [id, role] of Object.entries(config)) {
    if (!id.trim() || id.trim() !== id || !articleRoles.includes(role))
      throw invalid();
    result.set(hash(id), role);
  }
  return result;
}

export function canReview(role: ArticleRole | undefined) {
  return role === "reviewer" || role === "admin";
}

export const requireReviewer: RequestHandler = (_req, res, next) => {
  if (!canReview(res.locals.articleRole))
    throw new HttpError(403, "没有审核权限。");
  next();
};

export const requireWriter: RequestHandler = (_req, res, next) => {
  if (res.locals.articleRole?.startsWith("agent-"))
    throw new HttpError(403, "机器身份请使用专用接口。");
  next();
};

export const requireCommenter: RequestHandler = (_req, res, next) => {
  if (
    res.locals.articleRole === "agent-reviewer" ||
    res.locals.articleRole === "agent-writer"
  )
    throw new HttpError(403, "Agent 没有评论管理权限。");
  next();
};

export function publicationState(
  role: ArticleRole,
  section: ArticleSection,
  visibility: "public" | "private",
) {
  const mode = publicationMode(section, role);
  if (mode === "blocked") throw new HttpError(403, "该身份不能向此栏目投稿。");
  if (visibility === "private") return "private";
  return mode === "review" ? "pending" : "published";
}
