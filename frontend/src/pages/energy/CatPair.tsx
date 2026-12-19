import { useEffect, useState } from "react";
import { Cat } from "lucide-react";
import { readSession } from "../../shared/auth/session";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { Dialog } from "./ConsoleUI";
import { desktopSummary, type ConsoleState } from "./energyData";

const local =
  location.origin === "http://127.0.0.1:3107" && window.top === window;
const pendingKey = "aidapass.cat.pending";
const linkKey = "aidapass.cat.link";
const revokedKey = "aidapass.cat.revoked";
const script = "/cat-link.js";
const bridge = () =>
  import(/* @vite-ignore */ script) as Promise<
    typeof import("../../../public/cat-link.js")
  >;
type Pending = {
  port: number;
  secret: string;
  expires: number;
  redirected?: boolean;
};
type User = {
  id: string;
  name?: string;
  email?: string;
};

function pending(): Pending | null {
  try {
    return local
      ? JSON.parse(sessionStorage.getItem(pendingKey) || "null")
      : null;
  } catch {
    return null;
  }
}

async function sessionOwner() {
  return (await readSession())?.id ?? "";
}

export function useEnergyOwner() {
  const { ready, user } = useCloudUser();
  return ready ? user?.id ?? "" : null;
}

async function publish(owner: string, grant?: Pending, name = "") {
  if (
    !local ||
    (!grant &&
      !localStorage.getItem(linkKey) &&
      !localStorage.getItem(revokedKey))
  )
    return;
  const send = () => publishLatest(owner, grant, name);
  // Serialise writes across tabs. A slow earlier request must not undo a top-up.
  return navigator.locks
    ? navigator.locks.request("aidapass.cat.publish", send)
    : send();
}

async function publishLatest(owner: string, grant?: Pending, name = "") {
  const cat = await bridge();
  const current = await sessionOwner();
  await cat.reconcile(current);
  const link = grant
    ? { port: grant.port, secret: grant.secret, accountId: owner, name }
    : cat.linked();
  if (!owner || current !== owner || !link || link.accountId !== owner) {
    if (grant) throw new Error("登录状态已改变，请刷新后重试。");
    return;
  }
  await cat.publish(link, !!grant, async () => {
    if ((await sessionOwner()) !== owner) throw new Error();
    if (
      grant &&
      (pending()?.secret !== grant.secret || grant.expires <= Date.now())
    )
      throw new Error();
    return { accountId: owner, name: link.name, ...desktopSummary(owner) };
  });
}

export default function CatPair({
  owner,
  store,
}: {
  owner: string;
  store: ConsoleState;
}) {
  const [grant, setGrant] = useState(pending);
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const { state, tell } = store;
  function close() {
    if (busy) return;
    sessionStorage.removeItem(pendingKey);
    setGrant(null);
    if (grant)
      void bridge()
        .then((cat) => cat.cancel(grant))
        .catch(() => {});
  }

  useEffect(() => {
    if (!local) return;
    if ((window as any).catStorageBlocked) tell("请先允许浏览器保存登录请求。");
    const start = () => setGrant(pending());
    window.addEventListener("aidapass:cat-login", start);
    return () => window.removeEventListener("aidapass:cat-login", start);
  }, [tell]);

  useEffect(() => {
    if (!local || grant) return;
    const sync = () => {
      void publish(owner).catch(() => {});
    };
    sync();
    const timer = setInterval(sync, 30000);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, [owner, grant, state]);

  useEffect(() => {
    if (!grant) return;
    let active = true;
    setUser(null);
    setError("");
    const expire = () => {
      sessionStorage.removeItem(pendingKey);
      setGrant(null);
      tell("登录请求已过期，请从算力猫重新登录。");
    };
    if (grant.expires <= Date.now()) {
      expire();
      return;
    }
    const timer = setTimeout(expire, grant.expires - Date.now());
    (async () => {
      const id = await sessionOwner();
      if (!active) return;
      if (!id) {
        if (grant.redirected && retry === 0) {
          setError("未能恢复登录，请允许本站保存登录状态后重试。");
          return;
        }
        sessionStorage.setItem(
          pendingKey,
          JSON.stringify({ ...grant, redirected: true }),
        );
        location.replace("/login.html?next=cat");
        return;
      }
      const current = await readSession();
      if (!active) return;
      if (!current || current.id !== id || id !== owner) throw new Error();
      setUser(current);
    })().catch(() => {
      if (active) setError("暂时无法验证网站账号，请检查网络后重试。");
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [owner, grant, retry, tell]);

  if (!grant) return null;
  async function approve() {
    if (!grant || !user || busy) return;
    setBusy(true);
    setError("");
    try {
      const name = (user.name || user.email?.split("@")[0] || "AidaPass 用户")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 64);
      await publish(owner, grant, name);
      sessionStorage.removeItem(pendingKey);
      setGrant(null);
      tell("已登录算力猫，能量仓概览已同步");
    } catch (e) {
      setError(
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message
          : "暂时无法连接算力猫，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="登录算力猫" close={close}>
      {user ? (
        <>
          <div className="ec-cat-user">
            <Cat size={28} aria-hidden />
            <div>
              <strong>{user.name || user.email || "AidaPass 用户"}</strong>
              {user.name && user.email && <span>{user.email}</span>}
            </div>
          </div>
          <p>
            允许本机的算力猫查看这个账号的能量仓演示余额、近 30 天的 Token
            用量、消费和请求数吗？
          </p>
          <p className="ec-note">
            仅同步本浏览器的演示概览，不传递密码或 API
            密钥。可随时从算力猫退出登录。
          </p>
        </>
      ) : (
        !error && <p role="status">正在验证网站账号…</p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="ec-button" onClick={close} disabled={busy}>
          取消
        </button>
        {user ? (
          <button
            className="ec-button primary"
            onClick={approve}
            disabled={busy}
          >
            {busy ? "正在连接…" : "确认登录"}
          </button>
        ) : (
          error && (
            <button
              className="ec-button primary"
              onClick={() => setRetry((n) => n + 1)}
            >
              重试
            </button>
          )
        )}
      </footer>
    </Dialog>
  );
}
