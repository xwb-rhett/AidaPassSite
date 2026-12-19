import { api, ApiError } from "../api/api";

export type AccountUser = {
  id: string;
  username: string;
  email: string;
  name: string;
  number: string | null;
  role: "super_admin" | "member";
  mfa: boolean;
};

type Session = { user: AccountUser | null };

// Only the local operations simulator installs this adapter.
declare global {
  interface Window {
    __AIDAPASS_DEMO__?: {
      session: () => Session;
      headers: () => Record<string, string>;
      logout: () => void;
    };
  }
}

export const accountChanged = "aidapass:account-change";
export const rejectedSession = "aidapass:session-rejected";

export async function readSession() {
  const result = window.__AIDAPASS_DEMO__
    ? await window.__AIDAPASS_DEMO__.session()
    : await api<Session>("/auth/session", { cache: "no-store" });
  if (result.user !== null && !result.user?.id)
    throw new ApiError(401, "登录状态已失效，请重新登录。");
  return result.user;
}

export async function confirmAccount(id: string) {
  const user = await readSession();
  if (!id || user?.id !== id)
    throw new ApiError(401, "登录账号已变化，请刷新页面。");
  return user;
}

// An HttpOnly cookie authenticates the request. The account header binds it to
// the identity the user saw, so a write can never silently cross a tab switch.
export async function withMemberSession<T>(
  id: string,
  send: (headers: Record<string, string>) => Promise<T>,
) {
  try {
    const demo = window.__AIDAPASS_DEMO__;
    if (!id || (demo && demo.session().user?.id !== id))
      throw new ApiError(401, "登录账号已变化，请刷新页面。");
    return await send({
      ...demo?.headers(),
      "X-AidaPass-Account": encodeURIComponent(id),
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401)
      window.dispatchEvent(new CustomEvent(rejectedSession, { detail: id }));
    throw err;
  }
}

export function accountRequest<T>(
  userId: string,
  path: string,
  method: "GET" | "POST" | "DELETE" = "GET",
  body?: Record<string, unknown>,
) {
  return withMemberSession(userId, (headers) =>
    api<T>("/auth/" + path, {
      method,
      headers,
      cache: "no-store",
      // The API validates a JSON request even for DELETE. Browsers can omit
      // Content-Length altogether when the body is undefined.
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    }),
  );
}

export function notifyOtherTabs() {
  if (window.__AIDAPASS_DEMO__) return;
  try {
    localStorage.setItem(accountChanged, String(Date.now()));
  } catch {
    // Other tabs also check the cookie on visibility and bfcache restoration.
  }
}
