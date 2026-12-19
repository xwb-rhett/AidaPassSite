// The return location is a small list of routes, never an arbitrary redirect.
export function destinationFor(next, origin, reset) {
  if (reset) return "/account/security";
  if (next === "cat" && origin === "http://127.0.0.1:3107") return "/compute";
  if (["operations", "account", "profile", "ability"].includes(next))
    return "/" + next;
  if (
    /^\/(?:news|literacy)\/[a-zA-Z0-9_-]+$/.test(next) ||
    next === "/write/news" ||
    next === "/write/literacy"
  )
    return next;
  return "/";
}

export function mailLink(hash) {
  const match = /^#(verify|reset)=([a-f0-9]{64})$/.exec(hash);
  return match ? { action: match[1], token: match[2] } : null;
}

export async function authRequest(action, body, expectedAccount) {
  const headers = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (expectedAccount)
    headers["X-AidaPass-Account"] = encodeURIComponent(expectedAccount);
  let response, data;
  try {
    response = await fetch("/api/auth/" + action, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15000),
    });
    data = await response.json();
  } catch {
    throw new Error("暂时无法连接登录服务，请检查网络后重试。");
  }
  if (!response.ok) {
    throw new Error(
      typeof data?.error === "string" ? data.error : "操作未完成，请稍后重试。",
    );
  }
  const hasUser = typeof data?.user?.id === "string" && data.user.id.length > 0;
  const valid =
    action === "session"
      ? data?.user === null || hasUser
      : action === "login"
        ? data?.mfaRequired === true || hasUser
        : data?.ok === true;
  if (!valid) throw new Error("登录服务响应异常，请稍后重试。");
  return data;
}

// The desktop link is restricted to its local preview. It never receives site credentials.
export async function syncCat(id) {
  if (location.origin !== "http://127.0.0.1:3107" || window.top !== window)
    return;
  try {
    if (
      !localStorage.getItem("aidapass.cat.link") &&
      !localStorage.getItem("aidapass.cat.revoked")
    )
      return;
    const cat = await import("/cat-link.js");
    await cat.reconcile(id);
  } catch {
    // An offline desktop must not block signing in.
  }
}

export const accountChange = "aidapass:account-change";
export function notifyAccountChange() {
  try {
    localStorage.setItem(accountChange, String(Date.now()));
  } catch {
    // The session cookie also works when page storage is unavailable.
  }
}
