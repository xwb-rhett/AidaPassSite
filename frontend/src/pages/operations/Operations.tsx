import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Bot,
  ClipboardCheck,
  History,
  LogOut,
  NotebookPen,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import { BrandMark } from "../../shared/components/BrandMark";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { signOutAccount } from "../../shared/auth/signOut";
import { ApiError } from "../../shared/api/api";
import type { Decision, Operator } from "../../shared/api/operations";
import { observeOperator } from "./observeOperator";
import { DecisionDialog } from "./DecisionDialog";
import { Agents } from "./Agents";
import { AiCenter } from "./ai/AiCenter";
import { Manuscripts } from "./Manuscripts";
import { Register } from "./Register";
import { DeskContext, roles } from "./desk";
import "./operations.css";
import "./ai/center.css";

function Heading({ children }: { children?: ReactNode }) {
  return (
    <header className="op-header">
      <a className="op-home" href="/" aria-label="返回 AidaPass 首页">
        <BrandMark interactive={false} />
      </a>
      <h1>运营后台</h1>
      {children}
    </header>
  );
}

function Logout({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await signOutAccount(userId);
      location.replace("/operations");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="op-icon"
        aria-label="退出登录"
        title="退出登录"
        disabled={busy}
        onClick={logout}
      >
        <LogOut size={18} />
      </button>
      {error && (
        <p className="op-notice op-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function Gate({
  message,
  userId,
  loading = false,
  error = false,
}: {
  message: string;
  userId?: string;
  loading?: boolean;
  error?: boolean;
}) {
  return (
    <>
      <Heading>{userId && <Logout userId={userId} />}</Heading>
      <main className="op-empty">
        <ShieldCheck size={38} aria-hidden />
        <p role={loading ? "status" : "alert"}>{message}</p>
        {!loading && (
          <div className="op-buttons">
            {error || userId ? (
              <button className="op-button" onClick={() => location.reload()}>
                重新验证
              </button>
            ) : (
              <a className="op-button" href="/">
                返回首页
              </a>
            )}
            <a
              className="op-button op-primary"
              href={
                "/login.html?next=operations" +
                (error || userId ? "&reauth=1" : "")
              }
            >
              {userId ? "切换账号" : error ? "重新登录" : "登录"}
            </a>
          </div>
        )}
      </main>
    </>
  );
}

function Session({ userId }: { userId: string }) {
  const [operator, setOperator] = useState<Operator>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    if (!error) return observeOperator(userId, setOperator, setError);
  }, [userId, error]);
  const denied = useCallback((err: Error) => {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403))
      setError(err);
  }, []);
  if (error) return <Gate userId={userId} error message={error.message} />;
  if (!operator) return <Gate message="正在验证运营权限…" loading />;
  return (
    <Workspace
      key={JSON.stringify([operator.profileId, operator.role, operator.owner])}
      userId={userId}
      operator={operator}
      denied={denied}
    />
  );
}

export default function Operations() {
  const { user, ready, issue, articleRole } = useCloudUser();
  useEffect(() => {
    document.title = "运营后台 · AidaPass";
  }, []);
  return (
    <div className="op">
      {!ready ? (
        <Gate message="正在验证登录状态…" loading />
      ) : !user ? (
        <Gate
          message={issue || "请使用审核员或管理员账号登录。"}
          error={!!issue}
        />
      ) : articleRole !== "admin" && articleRole !== "reviewer" ? (
        <Gate userId={user.id} message="当前账号没有运营后台访问权限。" />
      ) : (
        <Session
          key={JSON.stringify([user.id, articleRole])}
          userId={user.id}
        />
      )}
    </div>
  );
}

const pages = [
  ["review", "投稿审核", ClipboardCheck],
  ["articles", "文章管理", BookOpen],
  ["users", "账号权限", UsersRound],
  ["ai", "AI 运营中心", NotebookPen],
  ["agents", "Agent 管理", Bot],
  ["events", "操作日志", History],
] as const;
type Tab = (typeof pages)[number][0];

function Workspace({
  userId,
  operator,
  denied,
}: {
  userId: string;
  operator: Operator;
  denied: (err: Error) => void;
}) {
  const admin = operator.role === "admin";
  const [page, setPage] = useState<Tab>(
    admin && !window.__AIDAPASS_DEMO__ ? "ai" : "review",
  );
  const [target, setTarget] = useState<{ id: string; title: string }>();
  const [decision, decide] = useState<Decision>();
  const [notice, setNotice] = useState<{ message: string; stale?: boolean }>();
  const [revision, refresh] = useState(0);
  function open(tab: Tab, article?: { id: string; title: string }) {
    setNotice(undefined);
    setPage(tab);
    setTarget(article);
  }
  function reload() {
    refresh((n) => n + 1);
  }
  useEffect(() => {
    if (!notice || notice.stale) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <DeskContext.Provider
      value={{
        userId,
        operator,
        revision,
        reload,
        decide,
        denied,
        historyFor: (article) => open("events", article),
      }}
    >
      <Heading>
        <nav aria-label="网站运营">
          {pages.map(([key, label, Icon]) =>
            (key === "users" || key === "agents" || key === "ai") &&
            !admin ? null : (
              <button
                key={key}
                aria-label={key === "agents" ? label : undefined}
                aria-current={page === key ? "page" : undefined}
                onClick={() => open(key)}
              >
                <Icon size={17} />
                {key === "events" && !admin ? (
                  "审核日志"
                ) : key === "agents" ? (
                  <span>
                    Agent<span className="op-agent-label"> 管理</span>
                  </span>
                ) : (
                  label
                )}
              </button>
            ),
          )}
        </nav>
        <a
          className="op-person"
          href="/account"
          title={operator.nickname + " · 账号设置"}
        >
          <strong>{operator.nickname}</strong>
          <span>{operator.owner ? "超级管理员" : roles[operator.role]}</span>
        </a>
        <Logout userId={userId} />
      </Heading>
      <main className="op-main">
        {page === "review" || page === "articles" ? (
          <Manuscripts key={page} review={page === "review"} />
        ) : page === "ai" && admin ? (
          <AiCenter />
        ) : page === "agents" && admin ? (
          <Agents connectModel={() => open("ai")} />
        ) : (
          <Register
            key={page + ":" + target?.id}
            users={page === "users"}
            target={target}
            clear={() => open("events")}
          />
        )}
      </main>
      {decision && (
        <DecisionDialog
          decision={decision}
          close={() => decide(undefined)}
          finish={(message, stale) => {
            decide(undefined);
            setNotice({ message, stale });
            reload();
          }}
        />
      )}
      {notice && (
        <div
          className={"op-notice" + (notice.stale ? " op-error" : "")}
          role={notice.stale ? "alert" : "status"}
        >
          {notice.message}
          <button
            className="op-icon"
            aria-label="关闭提示"
            onClick={() => setNotice(undefined)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </DeskContext.Provider>
  );
}
