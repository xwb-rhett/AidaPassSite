import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CircleUserRound,
  Database,
  Eye,
  Fingerprint,
  LockKeyhole,
  PencilLine,
  ShieldCheck,
} from "lucide-react";
import { Link, useSite } from "../../App";
import { ApiError } from "../../shared/api/api";
import {
  getMyProfile,
  updateProfile,
  type Profile,
  type ProfileChange,
  type ProfilePageData,
} from "../../shared/api/profile";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { ActiveMarker } from "../../shared/components/ActiveMarker";
import { AccountIssue } from "../../shared/components/AccountIssue";
import { EditProfile, ProfileAvatar } from "../profile/EditProfile";
import { ProfileShare } from "../profile/ProfileShare";
import { PrivateAvatar } from "./PrivateAvatar";
import { SecurityPanel } from "./SecurityPanel";
import { DataPanel } from "./DataPanel";
import "../profile/profile.css";
import "./account.css";

const pages = [
  { path: "/account", title: "个人资料", short: "资料", icon: CircleUserRound },
  {
    path: "/account/security",
    title: "登录与安全",
    short: "安全",
    icon: ShieldCheck,
  },
  {
    path: "/account/privacy",
    title: "隐私设置",
    short: "隐私",
    icon: LockKeyhole,
  },
  { path: "/account/data", title: "数据管理", short: "数据", icon: Database },
] as const;

function Privacy({
  profile,
  busy,
  save,
  edit,
}: {
  profile: Profile;
  busy: boolean;
  save: (change: ProfileChange) => Promise<void>;
  edit: () => void;
}) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const controls = [
    ["bioVisible", "个人介绍", "显示在主页昵称下方。"],
    [
      "plateVisible",
      "极客铭牌",
      profile.plate
        ? "同步显示在个人主页和帖子署名中。"
        : "添加四字母铭牌后，可以选择是否展示。",
    ],
    [
      "listVisible",
      "发布列表与代表作",
      "关闭后，访客仍可在前线和基地看到原帖。",
    ],
  ] as const;
  return (
    <>
      <p className="ac-note">昵称和公开头像始终对访客可见。</p>
      <div className="ac-list">
        {controls.map(([field, title, description]) => {
          const checked = profile[field] !== false;
          return (
            <div className="ac-row" key={field}>
              <div>
                <h3>
                  {title}
                  {field === "plateVisible" && profile.plate && (
                    <span className="ap-plate">{profile.plate}</span>
                  )}
                </h3>
                <p id={field + "-hint"}>{description}</p>
              </div>
              {field === "plateVisible" && !profile.plate ? (
                <button className="ac-link" onClick={edit} disabled={busy}>
                  添加铭牌
                  <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  className="ac-switch"
                  role="switch"
                  aria-label={title}
                  aria-checked={checked}
                  aria-describedby={field + "-hint"}
                  aria-disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setError("");
                    setMessage("");
                    try {
                      await save({ [field]: !checked });
                      setMessage(title + (checked ? "已隐藏" : "已公开"));
                    } catch (err) {
                      setError((err as Error).message);
                    }
                  }}
                >
                  <span />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="ac-foot">
        <span>
          <LockKeyhole size={15} />
          登录邮箱、私人头像、草稿和收藏仅自己可见
        </span>
        <span className="ac-result" role="status">
          {busy ? "保存中…" : message}
        </span>
      </div>
    </>
  );
}

function Identity({
  userId,
  profile,
  edit,
}: {
  userId: string;
  profile: Profile;
  edit: () => void;
}) {
  const [privateEdit, setPrivateEdit] = useState(false);
  const { profile: privateProfile, articleRole, avatarUrl } = useCloudUser();
  const custom = !!(avatarUrl || privateProfile?.avatarColor);
  return (
    <>
      <section className="ac-identity">
        <ProfileAvatar value={profile} />
        <div className="ac-details">
          <h3>
            {profile.nickname}
            {profile.plate && profile.plateVisible && (
              <span className="ap-plate">{profile.plate}</span>
            )}
          </h3>
          <p>
            {profile.bioVisible === false
              ? "已隐藏个人介绍"
              : profile.bio || "还没有填写个人介绍"}
          </p>
        </div>
        <button className="ap-primary" onClick={edit}>
          <PencilLine size={16} />
          编辑资料
        </button>
      </section>
      <div className="ac-list">
        {(articleRole === "admin" || articleRole === "reviewer") && (
          <div className="ac-row">
            <h3>网站运营</h3>
            <a className="ac-link" href="/operations">
              运营后台
              <ArrowRight size={16} />
            </a>
          </div>
        )}
        <div className="ac-row">
          <div>
            <h3>公开主页</h3>
          </div>
          <div className="ac-actions">
            <ProfileShare id={profile.id} />
          </div>
        </div>
        <div className="ac-row">
          <div>
            <h3>私人头像</h3>
            <p>
              {custom
                ? "此浏览器的顶栏已使用私人头像。"
                : "顶栏当前使用公开头像。"}
            </p>
          </div>
          <button
            className="ac-link"
            aria-expanded={privateEdit}
            onClick={() => setPrivateEdit(!privateEdit)}
          >
            {privateEdit ? "收起" : custom ? "更换头像" : "设置头像"}
          </button>
        </div>
        {privateEdit && (
          <PrivateAvatar
            userId={userId}
            publicProfile={profile}
            onClose={() => setPrivateEdit(false)}
          />
        )}
        <div className="ac-row">
          <div>
            <h3>主页可见范围</h3>
          </div>
          <Link className="ac-link" to="/account/privacy">
            隐私设置
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </>
  );
}

function Settings({ userId }: { userId: string }) {
  const { path, notice } = useSite();
  const page = pages.find((p) => p.path === path) || pages[0];
  const [data, setData] = useState<ProfilePageData>();
  const [error, setError] = useState<Error>();
  const [retry, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const profile = data?.profile;

  useEffect(() => {
    let current = true;
    setError(undefined);
    getMyProfile(userId)
      .then((result) => {
        if (current) setData(result);
      })
      .catch((err) => {
        if (current) setError(err);
      });
    return () => {
      current = false;
    };
  }, [userId, retry]);
  useEffect(() => {
    setEditing(false);
  }, [path]);

  async function save(changes: ProfileChange) {
    if (busy) return;
    setBusy(true);
    try {
      setData(await updateProfile(userId, changes));
    } finally {
      setBusy(false);
    }
  }
  function openEdit() {
    previousFocus.current = document.activeElement as HTMLElement;
    setEditing(true);
  }
  function closeEdit() {
    setEditing(false);
    previousFocus.current?.focus({ preventScroll: true });
  }
  const isSecurity = page.path === "/account/security";
  return (
    <div className="pf-page ac-page">
      <div className="ac-heading">
        <Link to="/profile" className="ac-back">
          <ArrowLeft size={16} />
          我的主页
        </Link>
        <h1 tabIndex={-1}>账号设置</h1>
      </div>
      <nav className="ac-nav" aria-label="账号设置">
        {pages.map(({ path: to, title, short, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="ac-tab"
            aria-current={page.path === to ? "page" : undefined}
          >
            <Icon size={19} aria-hidden />
            <span className="ac-full">{title}</span>
            <span className="ac-short">{short}</span>
            {page.path === to && <ActiveMarker group="account-page" />}
          </Link>
        ))}
      </nav>
      <section className="ac-content" aria-labelledby="account-title">
        <div className="ac-title">
          <h2 id="account-title">{page.title}</h2>
          {profile &&
            (page.path === "/account" || page.path === "/account/privacy") && (
              <Link
                className="ac-link"
                to={"/u/" + encodeURIComponent(profile.id)}
              >
                <Eye size={16} />
                访客视角
                <ArrowUpRight size={15} />
              </Link>
            )}
        </div>
        <div key={page.path} className="ac-panel">
          {error && (
            <div className="ac-issue" role="alert">
              <p>{error.message}</p>
              <button
                className="ap-secondary"
                onClick={() => reload((n) => n + 1)}
              >
                重试
              </button>
              {error instanceof ApiError && error.status === 401 && (
                <a className="ac-link" href="/login.html?next=account&reauth=1">
                  重新登录
                </a>
              )}
            </div>
          )}
          {isSecurity ? (
            <SecurityPanel userId={userId} />
          ) : !profile ? (
            !error && (
              <p className="ac-note" role="status">
                正在读取账号资料…
              </p>
            )
          ) : page.path === "/account/privacy" ? (
            <Privacy
              profile={profile}
              busy={busy}
              save={save}
              edit={openEdit}
            />
          ) : page.path === "/account/data" ? (
            <DataPanel userId={userId} count={data.articles.length} />
          ) : (
            <Identity userId={userId} profile={profile} edit={openEdit} />
          )}
        </div>
      </section>
      {editing && profile && (
        <EditProfile
          profile={profile}
          busy={busy}
          close={closeEdit}
          save={async (changes) => {
            await save(changes);
            closeEdit();
            notice("个人资料已更新");
          }}
        />
      )}
    </div>
  );
}

export default function AccountPage() {
  const { ready, user, issue } = useCloudUser();
  if (issue) return <AccountIssue issue={issue} next="account" />;
  if (!ready)
    return (
      <div className="ap-state" role="status">
        正在读取登录状态…
      </div>
    );
  if (!user)
    return (
      <div className="pf-page pf-blank ac-gate">
        <Fingerprint size={36} aria-hidden />
        <h1>账号设置</h1>
        <p>登录后可以管理个人资料、密码和隐私。</p>
        <div className="pf-actions">
          <a className="ap-primary" href="/login.html?next=account">
            登录或注册
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
    );
  return <Settings key={user.id} userId={user.id} />;
}
