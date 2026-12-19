import { accountRequest, confirmAccount, notifyOtherTabs } from "./session";

async function disconnectDesktop() {
  if (location.origin !== "http://127.0.0.1:3107" || window.top !== window)
    return;
  try {
    if (
      !localStorage.getItem("aidapass.cat.link") &&
      !localStorage.getItem("aidapass.cat.revoked")
    )
      return;
    const path = "/cat-link.js";
    const cat = await import(/* @vite-ignore */ path);
    await cat.reconcile("");
  } catch {
    // The desktop app may be offline. It retries revocation on reconnect.
  }
}

export async function signOutAccount(userId: string) {
  if (window.__AIDAPASS_DEMO__) {
    await confirmAccount(userId);
    window.__AIDAPASS_DEMO__.logout();
    return;
  }
  await accountRequest(userId, "logout", "POST", {});
  await finishSignOut();
}

export async function finishSignOut() {
  notifyOtherTabs();
  await disconnectDesktop();
}
