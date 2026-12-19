import type { ArticleSection } from "@aidapass/shared/types";
import type { ArticleRole } from "@aidapass/shared/articlePolicy";
import { safeArticleHref } from "@aidapass/shared/articleInlines";
import { api } from "./api";
import type { ManagedArticle } from "./profile";
import { withMemberSession } from "../auth/session";

export type Operator = {
  profileId: string;
  nickname: string;
  role: "admin" | "reviewer";
  owner?: boolean;
};

export type Account = {
  id: string;
  nickname: string;
  role: ArticleRole;
  version: number;
  editable: boolean;
};

export type Article = {
  id: string;
  title: string;
  author: string;
  profileId: string | null;
  section: ArticleSection;
  version: number;
  updatedAt: string;
  status: "published" | "taken_down";
  reason: string | null;
  hasProposal: boolean;
  withdrawalRequested: boolean;
};

export type Detail = Article & {
  body: string;
  tag: string;
  summary: string;
  cover: string | null;
  commentsEnabled: boolean;
};

export type AgentReview = {
  frozen: boolean;
  agentNotes: {
    type: "review" | "withdraw-request";
    historical?: true;
    decision: "approve" | "reject" | null;
    note: string;
    clientId: string;
    at: string;
    version: number;
  }[];
};

export type Event = {
  id: number;
  kind: "review" | "moderation" | "role" | "samples";
  action:
    | "approve"
    | "reject"
    | "take_down"
    | "restore"
    | "set_role"
    | "show_samples"
    | "hide_samples";
  actorId: string;
  actor: string;
  actorRole: ArticleRole;
  targetId: string;
  target: string;
  version: number;
  at: string;
  reason: string | null;
  fromRole: ArticleRole | null;
  toRole: ArticleRole | null;
};

export type Page<T> = { items: T[]; total: number };
export const pageSize = 30;
export function pageUrl(
  table: "users" | "events" | "articles" | "agents/events",
  offset: number,
  filters: Record<string, string>,
) {
  const query = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });
  for (const [key, value] of Object.entries(filters))
    if (value.trim()) query.set(key, value.trim());
  return "/operations/" + table + "?" + query;
}

export function reviewMatches(
  article: ManagedArticle,
  query: string,
  section: string,
) {
  const q = query.trim().toLowerCase();
  return (
    (!section || article.section === section) &&
    [article.id, article.title, article.author, article.profileId].some(
      (value) => value?.toLowerCase().includes(q),
    )
  );
}

export type Decision =
  | {
      action: "approve" | "reject" | "take_down" | "restore";
      target: { id: string; title: string; version: number };
    }
  | { action: "set_role"; target: Account };
export type EditableRole = "admin" | "author" | "creator" | "reviewer";

export function sendOperation<T>(
  userId: string,
  path: string,
  options: Pick<RequestInit, "method" | "body" | "redirect" | "signal"> = {},
  timeout?: number,
) {
  return withMemberSession(userId, (headers) =>
    api<T>(path, { ...options, headers, cache: "no-store" }, timeout),
  );
}

// Drop a superseded read before withMemberSession handles an error. In
// particular, a late 401 must not clear a newly signed-in operator's session.
export function readOperation<T>(
  userId: string,
  path: string,
  receive: (data: T) => void,
  fail: (error: Error) => void,
) {
  let active = true;
  void withMemberSession(userId, async (headers) => {
    try {
      const data = await api<T>(path, { headers, cache: "no-store" });
      if (active) receive(data);
    } catch (error) {
      if (active) throw error;
    }
  }).catch((error) => {
    if (active) fail(error);
  });
  return () => {
    active = false;
  };
}

export function operationRequest<T>(
  userId: string,
  path: string | Decision,
  reason = "",
  role?: EditableRole,
  code?: string,
) {
  const options: RequestInit = {};
  if (typeof path !== "string") {
    const {
      action,
      target: { version, id },
    } = path;
    const changesAdmin =
      path.action === "set_role" &&
      (role === "admin" || path.target.role === "admin");
    const review = action === "approve" || action === "reject";
    const endpoint = review
      ? "/reviews/"
      : action === "set_role"
        ? "/operations/users/"
        : "/operations/articles/";
    path = endpoint + encodeURIComponent(id);
    options.method = action === "set_role" ? "PATCH" : "POST";
    options.body = JSON.stringify(
      review
        ? { version, decision: action, note: reason.trim() || undefined }
        : action === "set_role"
          ? {
              version,
              role,
              code: changesAdmin ? code : undefined,
            }
          : { version, action, reason: reason.trim() },
    );
  }
  return sendOperation<T>(userId, path, options);
}

export type SampleVisibility = { enabled: boolean; version: number };
export const sampleVisibilityPath = "/operations/sample-visibility";

export function setSampleVisibility(
  userId: string,
  { enabled, version }: SampleVisibility,
) {
  return sendOperation<SampleVisibility>(userId, sampleVisibilityPath, {
    method: "PATCH",
    body: JSON.stringify({ enabled, version }),
  });
}

type AgentAccess = {
  actions: string[];
  articleIds: string[];
  articleVersions: number[];
  dailyLimit: number;
  owner: string;
};
export type AgentClient = AgentAccess & {
  internal?: true;
  id: string;
  name: string;
  role: "writer" | "reviewer";
  profileId: string;
  nickname: string;
  createdAt: string;
  createdBy: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  clientFrozen: boolean;
  profileFrozen: boolean;
};
export type AgentDirectory = {
  enabled: boolean;
  items: AgentClient[];
  frozen: boolean;
  alertCount: number;
  notifications: { enabled: boolean; pending: number; failed: number };
};
export type AgentEvent = {
  id: string;
  at: string;
  clientId: string | null;
  profileId: string | null;
  actorId: string | null;
  action: string;
  articleId: string | null;
  version: number | null;
  outcome: "allow" | "deny" | "alert";
  reason: string;
};
export type AgentGrant = Pick<AgentClient, "name" | "role"> &
  Partial<AgentAccess> & {
    days: number;
    profileId?: string;
  };
export type AgentReceipt = { client: AgentClient; token: string };

// The code is supplied only at confirmation. Keep it out of grant settings,
// client records and the isolated demo.
export function issueAgent(userId: string, grant: AgentGrant, code?: string) {
  const {
    name,
    role,
    days,
    profileId,
    owner,
    actions,
    dailyLimit,
    articleIds,
    articleVersions,
  } = grant;
  return sendOperation<AgentReceipt>(userId, "/operations/agents", {
    method: "POST",
    body: JSON.stringify({
      name: name.trim(),
      role,
      days,
      profileId,
      owner: owner?.trim() || undefined,
      actions,
      dailyLimit,
      articleIds,
      articleVersions,
      code: window.__AIDAPASS_DEMO__ ? undefined : code,
    }),
  });
}

export type FreezeTarget =
  { scope: "all" } | { scope: "client" | "profile"; targetId: string };
export function freezeAgent(
  userId: string,
  target: FreezeTarget,
  frozen: boolean,
  reason: string,
  code?: string,
) {
  return sendOperation<{ ok: true }>(userId, "/operations/agents/freeze", {
    method: "POST",
    body: JSON.stringify({
      scope: target.scope,
      targetId: target.scope === "all" ? undefined : target.targetId,
      frozen,
      reason: reason.trim(),
      code: frozen || window.__AIDAPASS_DEMO__ ? undefined : code,
    }),
  });
}

export function revokeAgent(userId: string, id: string) {
  return sendOperation<AgentClient>(
    userId,
    "/operations/agents/" + encodeURIComponent(id) + "/revoke",
    { method: "POST", body: "{}" },
  );
}

// Keep references outside the Markdown body and use the same canonical URL
// for the link label and target, including internationalised host names.
export function reviewSources(sources: string[] | undefined) {
  const links = new Set<string>();
  for (const value of sources ?? []) {
    const href = safeArticleHref(value);
    if (href && /^https:\/\//i.test(href)) links.add(new URL(href).href);
  }
  return Array.from(links);
}
