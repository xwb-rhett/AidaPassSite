import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, LogOut } from "lucide-react";
import { accountRequest } from "../../shared/auth/session";
import {
  refreshCloudProfile,
  useCloudUser,
} from "../../shared/auth/useCloudUser";
import { signOutAccount } from "../../shared/auth/signOut";
import { PasswordPanel } from "./PasswordPanel";

function SignOut({ userId }: { userId: string }) {
  const confirm = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await signOutAccount(userId);
      location.replace("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="ac-row">
        <div>
          <h3>当前浏览器</h3>
          <p>退出后，本机草稿和收藏会保留。</p>
        </div>
        <button
          className="ap-secondary"
          onClick={() => {
            setError("");
            confirm.current?.showModal();
          }}
        >
          <LogOut size={16} />
          退出登录
        </button>
      </div>
      <dialog
        ref={confirm}
        className="pf-dialog ac-confirm"
        aria-labelledby="ac-logout-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 id="ac-logout-title">退出当前账号？</h2>
        <p>
          再次登录这个账号，可继续编辑本机草稿、查看收藏。退出后，使用此浏览器的人仍能查看清单和申请记录中的联系邮箱。
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="ac-actions">
          <button
            className="ap-secondary"
            disabled={busy}
            onClick={() => confirm.current?.close()}
          >
            取消
          </button>
          <button className="ap-primary" disabled={busy} onClick={logout}>
            {busy ? "退出中…" : "确认退出"}
          </button>
        </div>
      </dialog>
    </>
  );
}

function MfaSetup({
  userId,
  onClose,
}: {
  userId: string;
  onClose: () => void;
}) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    try {
      if (!secret) {
        const data = await accountRequest<{ secret: string }>(
          userId,
          "mfa/setup",
          "POST",
          {
            password: values.get("password"),
          },
        );
        form.reset();
        setSecret(data.secret);
      } else {
        await accountRequest(userId, "mfa/confirm", "POST", {
          code: values.get("code"),
        });
        refreshCloudProfile();
        onClose();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      method="post"
      className="ac-password"
      onSubmit={submit}
      aria-busy={busy}
    >
      {secret ? (
        <>
          <p>
            在验证器中选择手动添加，输入以下密钥并选择基于时间的动态码。请勿分享密钥。
          </p>
          <code className="ac-mfa-key">{secret}</code>
          <label className="ac-password-field">
            验证器动态码
            <span className="ac-password-input">
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="输入 6 位动态码"
                required
                disabled={busy}
              />
            </span>
          </label>
        </>
      ) : (
        <label className="ac-password-field">
          当前密码
          <span className="ac-password-input">
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={busy}
            />
          </span>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ac-password-actions">
        <button
          type="button"
          className="ap-secondary"
          disabled={busy}
          onClick={onClose}
        >
          取消
        </button>
        <button type="submit" className="ap-primary" disabled={busy}>
          {busy ? "验证中…" : secret ? "确认绑定" : "下一步"}
        </button>
      </div>
    </form>
  );
}

type Device = {
  id: string;
  current: boolean;
  createdAt: string;
  expiresAt: string;
  device: string;
};
const time = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "short",
  timeStyle: "short",
});

function deviceLabel(agent: string) {
  const browser = /Edg\w*\//.test(agent)
    ? "Edge"
    : /Firefox|FxiOS/.test(agent)
      ? "Firefox"
      : /Chrome|CriOS/.test(agent)
        ? "Chrome"
        : /Safari/.test(agent)
          ? "Safari"
          : "";
  const platform = /iPhone|iPad|Android|Windows|Macintosh|Linux/.exec(
    agent,
  )?.[0];
  if (!browser) return agent || "未知设备";
  return platform
    ? browser + " · " + (platform === "Macintosh" ? "macOS" : platform)
    : browser;
}

function Devices({ userId }: { userId: string }) {
  const [sessions, setSessions] = useState<Device[]>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    accountRequest<{ items: Device[] }>(userId, "sessions").then(
      (result) => {
        if (active) setSessions(result.items);
      },
      (err) => {
        if (active) setError(err.message);
      },
    );
    return () => {
      active = false;
    };
  }, [userId, revision]);

  async function revoke(id: string) {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      await accountRequest(
        userId,
        "sessions/" + encodeURIComponent(id),
        "DELETE",
      );
      setSessions((list) => list?.filter((item) => item.id !== id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="ac-devices" aria-label="登录设备">
      <h3>登录设备</h3>
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="ac-link" onClick={() => reload((n) => n + 1)}>
            重新读取
          </button>
        </p>
      )}
      {!sessions && !error && <p role="status">正在读取登录设备…</p>}
      {sessions?.map(({ id, current, createdAt, expiresAt, device }) => (
        <div className="ac-row" key={id}>
          <div>
            <strong title={device}>{deviceLabel(device)}</strong>
            <p>
              {time.format(new Date(createdAt))} 登录 ·{" "}
              {time.format(new Date(expiresAt))} 到期
            </p>
          </div>
          {current ? (
            <span>当前设备</span>
          ) : (
            <button
              type="button"
              className="ac-link"
              disabled={!!busy}
              onClick={() => void revoke(id)}
            >
              {busy === id ? "退出中…" : "退出设备"}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export function SecurityPanel({ userId }: { userId: string }) {
  const { user } = useCloudUser();
  const [reveal, setReveal] = useState(false);
  const [editing, edit] = useState<"password" | "mfa" | null>(null);
  if (!user || user.id !== userId) return null;
  const { username, email, number, role, mfa } = user;
  const close = () => edit(null);
  return (
    <div className="ac-list">
      <div className="ac-row">
        <div>
          <h3>登录账号</h3>
          <p>
            {username}
            {number != null && " · " + number}
            {role === "super_admin" && " · 超级管理员"}
          </p>
        </div>
      </div>
      {email && (
        <div className="ac-row">
          <div>
            <h3>登录邮箱</h3>
            <p>
              {reveal
                ? email
                : email.slice(0, 1) +
                  "••••" +
                  email.slice(email.lastIndexOf("@"))}
            </p>
          </div>
          <button className="ac-link" onClick={() => setReveal(!reveal)}>
            {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
            {reveal ? "隐藏邮箱" : "查看邮箱"}
          </button>
        </div>
      )}
      {!window.__AIDAPASS_DEMO__ && (
        <>
          <div className="ac-row">
            <div>
              <h3>登录密码</h3>
              <p>修改成功后，所有设备都需要重新登录。</p>
            </div>
            {!editing && (
              <button className="ac-link" onClick={() => edit("password")}>
                修改密码
              </button>
            )}
          </div>
          {editing === "password" && (
            <PasswordPanel
              userId={userId}
              username={username || email}
              mfa={mfa}
              onClose={close}
            />
          )}
          <div className="ac-row">
            <div>
              <h3>两步验证</h3>
              <p>
                {mfa
                  ? "已绑定验证器，登录时需输入动态码。"
                  : "绑定后，其他设备将退出，登录时需输入动态码。"}
              </p>
            </div>
            {!mfa && !editing && (
              <button className="ac-link" onClick={() => edit("mfa")}>
                绑定验证器
              </button>
            )}
          </div>
          {editing === "mfa" && !mfa && (
            <MfaSetup userId={userId} onClose={close} />
          )}
          <Devices key={String(mfa)} userId={userId} />
        </>
      )}
      <SignOut userId={userId} />
    </div>
  );
}
