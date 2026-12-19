import type { RequestHandler } from "express";
import { hash, plainObject } from "../../input";
import { HttpError } from "../../middleware/http";
import type { ArticleRole } from "./articleRoles";

// Isolated test apps inject this in-process resolver. There is no network fallback.
async function verifyOwner(
  authorization: string | undefined,
  request: typeof fetch,
  origin: string,
  expectedAccount: string | undefined,
) {
  const expired = new HttpError(401, "登录状态已失效，请重新登录。");
  if (
    !authorization ||
    !/^Bearer [^\s,]+$/i.test(authorization) ||
    /^Bearer (?:apagt|apacc)_/i.test(authorization)
  )
    throw new HttpError(401, "未收到有效的登录凭证。");
  try {
    const response = await request("https://identity.invalid/fixture", {
      method: "GET",
      headers: {
        Authorization: authorization,
        Origin: origin,
      },
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) {
      // Record only the status. Never print the token, response or account data.
      console.warn("[profile] user verification HTTP", response.status);
      if (response.status === 401) throw expired;
      if (response.status === 403)
        throw new HttpError(403, "登录服务拒绝访问，请检查站点的登录配置。");
      throw new HttpError(503, "暂时无法验证登录状态，请稍后重试。");
    }
    const body: unknown = await response.json();
    if (!plainObject(body))
      throw new HttpError(401, "云端未返回有效的账号信息。");
    const user = body as Record<string, unknown>;
    const id =
      typeof user.sub === "string" && user.sub.trim() ? user.sub : user.uid;
    const anonymous = [user.is_anonymous, user.isAnonymous].some(
      (flag) => !!flag && flag !== "false" && flag !== "0",
    );
    if (anonymous || user.scope === "anonymous") {
      console.warn("[profile] anonymous session");
      throw new HttpError(401, "请使用注册账号登录。");
    }
    if (typeof id !== "string" || !id.trim() || user.error) {
      console.warn("[profile] invalid user response", {
        sub: typeof user.sub,
        uid: typeof user.uid,
        hasError: !!user.error,
      });
      throw new HttpError(401, "云端未返回有效的账号信息。");
    }
    // A stale tab may still hold a different account's local drafts. Only the
    // verified subject establishes ownership. The optional header can veto it.
    if (
      expectedAccount !== undefined &&
      expectedAccount !== encodeURIComponent(id)
    )
      throw new HttpError(401, "登录账号已变化，请刷新页面。");
    return hash(id);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "暂时无法验证登录状态，请稍后重试。");
  }
}

export function fixtureAuth(
  origin: string,
  request: typeof fetch,
  roleFor: (ownerHash: string) => ArticleRole,
): RequestHandler {
  return (req, res, next) => {
    verifyOwner(
      req.get("Authorization"),
      request,
      origin,
      req.get("X-AidaPass-Account"),
    )
      .then((hash) => {
        res.locals.fixtureIdentity = true;
        res.locals.ownerHash = hash;
        res.locals.articleRole = roleFor(hash);
        if (
          res.locals.articleRole.startsWith("agent-") &&
          !(req.method === "GET" && req.path === "/api/profile/card")
        )
          throw new HttpError(403, "旧机器身份已停用，请由管理员重新授权。");
        next();
      })
      .catch(next);
  };
}
