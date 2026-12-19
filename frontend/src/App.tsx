import {
  Component,
  Suspense,
  createContext,
  lazy,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import { BrandMark } from "./shared/components/BrandMark";
import { api } from "./shared/api/api";
import type { Catalog, ServiceRequest, VisitorState } from "@aidapass/shared/types";
import "./shared/styles/original.css";
import { Header } from "./shared/components/Header";
import { Footer } from "./shared/components/Footer";
const OriginalViews = lazy(() => import("./pages/site/BrandViews"));
const Records = lazy(() => import("./pages/records/Records"));
const Operations = lazy(() => import("./pages/operations/Operations"));
export const navigation = [
  { path: "/news", name: "前线" },
  { path: "/literacy", name: "基地" },
  { path: "/gear", name: "装备" },
  { path: "/compute", name: "能量仓" },
];
type Site = {
  catalog: Catalog;
  me: VisitorState;
  requests: ServiceRequest[];
  busy: boolean;
  path: string;
  save: (change: (current: VisitorState) => VisitorState) => Promise<boolean>;
  submit: (
    kind: "compute" | "inquiry",
    input: Record<string, unknown>,
  ) => Promise<ServiceRequest>;
  go: (path: string) => void;
  notice: (message: string, undo?: () => void) => void;
};
const SiteContext = createContext<Site>(null!);
export const useSite = () => useContext(SiteContext);
function initialPath() {
  const old = location.hash.slice(1);
  if (["home", "news", "literacy", "gear", "compute"].includes(old)) {
    const next = old === "home" ? "/" : `/${old}`;
    history.replaceState(null, "", next);
    return next;
  }
  return location.pathname;
}
class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="container empty" role="alert">
        <h1>页面暂时无法显示</h1>
        <p>已保存的记录不受影响，请重新加载。</p>
        <button className="button" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function focusRouteTarget(target: HTMLElement) {
  target.tabIndex = -1;
  // A slow route may finish after the user has already opened a header menu.
  if (!document.querySelector('.site-header [aria-expanded="true"]'))
    target.focus({ preventScroll: true });
}

export function focusPageHeading() {
  const title = document.querySelector<HTMLElement>("main h1");
  if (title && !location.hash) focusRouteTarget(title);
}

// The target can appear after a lazy route (or its console) finishes loading.
function useSectionTarget(path: string, loading: boolean) {
  useEffect(() => {
    if (loading) return;
    let observer: MutationObserver | undefined;
    let timer: number;
    function stop() {
      observer?.disconnect();
      window.clearTimeout(timer);
    }
    function locate() {
      stop();
      const id = location.hash.slice(1);
      if (!id) return;
      function reveal() {
        const target = document.getElementById(id);
        if (!target) return false;
        stop();
        target.closest("details")?.setAttribute("open", "");
        focusRouteTarget(target);
        target.scrollIntoView({ block: "start", behavior: "instant" });
        return true;
      }
      if (!reveal()) {
        observer = new MutationObserver(reveal);
        observer.observe(document.getElementById("main")!, { childList: true, subtree: true });
        timer = window.setTimeout(stop, 5000);
      }
    }
    locate();
    window.addEventListener("hashchange", locate);
    return () => {
      stop();
      window.removeEventListener("hashchange", locate);
    };
  }, [path, loading]);
}

export default function App() {
  // The desk has its own navigation and does not need visitor records or the catalog.
  if (location.pathname === "/operations" || location.pathname === "/operations/") {
    return (
      <Boundary>
        <Suspense fallback={<div className="ap-state" role="status">正在打开运营后台…</div>}>
          <Operations />
        </Suspense>
      </Boundary>
    );
  }
  return <Site />;
}

function Site() {
  const [path, setPath] = useState(initialPath),
    [catalog, setCatalog] = useState<Catalog | null>(null),
    [me, setMe] = useState<VisitorState | null>(null),
    [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(
      null,
    );
  const meRef = useRef<VisitorState | null>(null),
    lock = useRef(false);
  async function load() {
    setLoading(true);
    setError("");
    try {
      const [c, s] = await Promise.all([
        api<Catalog>("/content/catalog"),
        api<VisitorState>("/me/state"),
      ]);
      const r = await api<ServiceRequest[]>("/requests");
      setCatalog(c);
      setMe(s);
      meRef.current = s;
      setRequests(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    const pop = () => {
      const target=initialPath();
      if (target !== path && path.startsWith("/write/") &&
          !window.dispatchEvent(new Event("aidapass:leave-editor",{cancelable:true}))) {
        history.pushState(null,"",path);
        return;
      }
      setPath(target);
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", pop);
    };
  }, [path]);
  useEffect(() => {
    if (!toast || toast.undo) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    document.title = `${(path.startsWith("/account") ? "账号设置" : path === "/profile" ? "我的主页" : path.startsWith("/u/") ? "玩家主页" : ["/gear/cybersight-z1", "/gear/cybersignZ1"].includes(path) ? "CYBERSIGHT Z1 音频运动墨镜" : path.startsWith("/ability") ? "五维 AI 能力测试" : path.startsWith("/write") ? "写长文 · 玩家投稿" : navigation.find((n) => path.startsWith(n.path))?.name) || (path.startsWith("/requests") ? "我的记录" : "未来 AI 极客潮流的阵地")} · AidaPass`;
    if (!loading && !location.hash) {
      const frame = requestAnimationFrame(focusPageHeading);
      return () => cancelAnimationFrame(frame);
    }
  }, [path, loading]);
  useSectionTarget(path, loading);
  function go(next: string) {
    const target = new URL(next, location.href);
    if (target.pathname === path && target.hash) {
      if (location.hash !== target.hash) location.hash = target.hash;
      else document.getElementById(target.hash.slice(1))?.scrollIntoView();
      return;
    }
    if (path === next && !location.hash) return;
    const fromFeed = ["/news", "/literacy", "/gear"].includes(path) &&
      (target.pathname.startsWith(path + "/") || target.pathname.startsWith("/u/"));
    if (history.state?.returnToFeed === next) {
      history.back();
      return;
    }
    if (fromFeed) history.replaceState({ ...history.state, scrollTop: window.scrollY }, "");
    const clearingHash = target.pathname === path && location.hash && !target.hash;
    history.pushState(fromFeed ? { returnToFeed: path } : null, "", next);
    // A same-path pushState that clears a legacy section does not fire hashchange.
    if (clearingHash) window.dispatchEvent(new HashChangeEvent("hashchange"));
    setPath(target.pathname);
    setError("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function save(change: (current: VisitorState) => VisitorState) {
    if (lock.current || !meRef.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const s = await api<VisitorState>("/me/state", {
        method: "PUT",
        body: JSON.stringify(change(meRef.current)),
      });
      setMe(s);
      meRef.current = s;
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function submit(
    kind: "compute" | "inquiry",
    input: Record<string, unknown>,
  ) {
    if (lock.current) throw new Error("上一项操作正在保存，请稍后重试。");
    lock.current = true;
    setBusy(true);
    try {
      const r = await api<ServiceRequest>(`/requests/${kind}`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      setRequests((prev) => [r, ...prev.filter((x) => x.id !== r.id)]);
      return r;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Boundary>
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white" href="#main">
        跳到主要内容
      </a>
      {!path.startsWith("/write/") && <Header
        activePillar={(path.split("/")[1] || "home") as any}
        onSelectPillar={(p) => go(p === "home" ? "/" : `/${p}`)}
      />}
      <main id="main" className="site-main">
        {loading ? (
          <div className="ap-state ap-state--loading" role="status">
            <div className="ap-skeleton" />
            <p>正在准备你的探索空间…</p>
          </div>
        ) : !catalog || !me ? (
          <div className="ap-state" role="alert">
            <h1 tabIndex={-1}>暂时无法打开站点</h1>
            <p>{error}</p>
            <button className="ap-primary" onClick={load}>
              重新加载
            </button>
          </div>
        ) : (
          <SiteContext.Provider
            value={{
              catalog,
              me,
              requests,
              busy,
              path,
              save,
              submit,
              go,
              notice: (message, undo) => setToast({ message, undo }),
            }}
          >
            {error && (
              <div className="ap-brand" style={{ padding: "1.25rem var(--gutter) 0" }}>
                <div className="ap-alert" role="alert">
                  <p>
                    {error} 未保存的操作请重试；如记录有冲突，请先重新加载。
                  </p>
                  <button className="ap-secondary" onClick={load}>
                    重新加载记录
                  </button>
                  <button
                    className="ap-icon-btn"
                    aria-label="关闭错误提示"
                    onClick={() => setError("")}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
            )}
            <Suspense
              fallback={
                <div className="ap-state" role="status">
                  正在打开栏目…
                </div>
              }
            >
              {!path.startsWith("/requests") ? (
                <OriginalViews />
              ) : path.startsWith("/requests") ? (
                <div className="service-extension"><Records /></div>
              ) : (
                <div className="container empty">
                  <h1 tabIndex={-1}>这个页面还没有着陆</h1>
                  <Link to="/">返回首页</Link>
                </div>
              )}
            </Suspense>
          </SiteContext.Provider>
        )}
      </main>
      {path.split("/")[1] !== "compute" && !path.startsWith("/write/") && <Footer onSelectPillar={(p) => go(p === "home" ? "/" : `/${p}`)} />}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              撤销
            </button>
          )}
          <button
            className="icon-button"
            aria-label="关闭提示"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Boundary>
  );
}
export function Link({
  to,
  children,
  className = "text-link",
  "aria-current": ariaCurrent,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  "aria-current"?: React.AriaAttributes["aria-current"];
}) {
  const { go } = useSite();
  return (
    <a
      href={to}
      className={className}
      aria-current={ariaCurrent}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="container">
        <Link to="/" className="back-link">
          返回首页
        </Link>
        <div className="page-heading">
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p>{description}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
function DeckStatus() {
  const { path, me, requests } = useSite();
  const section = navigation.find((n) => path.startsWith(n.path));
  return (
    <div className="deck-status">
      <div className="container">
        <span className="deck-location">
          <i aria-hidden="true" />
          {section
            ? section.name
            : path.startsWith("/requests")
              ? "个人记录"
              : "AidaPass 探索基地"}
        </span>
        <div>
          <span>
            测评进度 <b>{Object.keys(me.assessment.answers).length}/4</b>
          </span>
          <span>
            配置 <b>{me.bag.reduce((n, i) => n + i.quantity, 0)}</b>
          </span>
          <span>
            申请记录 <b>{requests.length}</b>
          </span>
        </div>
      </div>
    </div>
  );
}
export const SampleNotice = () => (
  <p className="sample-note">
    当前文章、课程、装备与价格为初始示例内容；实际开放信息以确认结果为准。
  </p>
);
