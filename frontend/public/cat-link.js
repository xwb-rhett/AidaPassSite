// Shared by the React console and the standalone account / login pages.
// This local device key has no authority over an AidaPass account.
const active = "aidapass.cat.link";
const revoked = "aidapass.cat.revoked";
const origin = "http://127.0.0.1:3107";
const bytes = new TextEncoder();
const hex = (v) =>
  Array.from(new Uint8Array(v), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );

export function linked(key = active) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null");
    return data?.secret && (key === revoked || data.accountId) ? data : null;
  } catch {
    return null;
  }
}

class Expired extends Error {
  constructor() {
    super("连接已失效，请从算力猫重新登录。");
  }
}

async function request(url, init) {
  const response = await fetch(url, {
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(3000),
    ...init,
  });
  if ([401, 403, 409, 410].includes(response.status)) throw new Expired();
  if (!response.ok) throw new Error();
  return response.json();
}

async function send(link, action, payload) {
  const { port, secret } = link;
  if (
    location.origin !== origin ||
    window.top !== window ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !/^[a-f0-9]{64}$/.test(secret)
  )
    throw new Expired();
  const base = "http://127.0.0.1:" + port + "/cat/";
  // A different process could now own the old port. Verify it before disclosing anything.
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(
    await crypto.subtle.sign("HMAC", key, bytes.encode(nonce)),
  );
  const { proof } = await request(base + "verify?nonce=" + nonce);
  if (proof !== expected) throw new Expired();
  const result = await request(base + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + secret,
    },
    body: JSON.stringify(await payload()),
  });
  if (result?.ok !== true) throw new Error();
}

function forget(slot, link) {
  if (linked(slot)?.secret === link.secret) localStorage.removeItem(slot);
}

export async function reconcile(accountId) {
  const old = linked();
  if (old && old.accountId !== accountId) {
    forget(active, old);
    // When the cat is closed, keep only the key needed to deliver a logout later.
    localStorage.setItem(
      revoked,
      JSON.stringify({ port: old.port, secret: old.secret }),
    );
  }
  await retryLogout();
}

export async function retryLogout() {
  const item = linked(revoked);
  if (!item) return;
  try {
    await send(item, "logout", () => ({}));
  } catch (e) {
    if (!(e instanceof Expired)) return;
  }
  forget(revoked, item);
}

export async function cancel(link) {
  await send(link, "cancel", () => ({}));
}

export async function publish(link, approve, summary) {
  try {
    await send(link, approve ? "approve" : "sync", async () => {
      const data = await summary();
      if (!approve && linked()?.secret !== link.secret) throw new Expired();
      return data;
    });
    if (approve) localStorage.setItem(active, JSON.stringify(link));
  } catch (e) {
    if (e instanceof Expired) {
      forget(active, link);
      throw e;
    }
    throw new Error("未能同步，请保持算力猫运行并重试。");
  }
}
