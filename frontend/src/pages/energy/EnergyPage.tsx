import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Boxes,
  ChartColumn,
  CircleHelp,
  CreditCard,
  Ellipsis,
  FolderClosed,
  KeyRound,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Tags,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Link, useSite } from "../../App";
import { tools } from "../../data/brandContent";
import {
  amount,
  daily,
  number,
  totals,
  useEnergy,
  type ConsoleState,
} from "./energyData";
import { Config, Dialog, EnergyMenu, Title } from "./ConsoleUI";
import CatPair, { useEnergyOwner } from "./CatPair";
import KeyList from "./KeyList";
import { Bills, Projects, Recharge, UsageDetail } from "./EnergyDetails";
import { Docs, Help, Pricing, Tools } from "./EnergyResources";
import "./energy.css";

const mainLinks: [string, string, LucideIcon][] = [
  ["", "概览", LayoutDashboard],
  ["usage", "用量信息", ChartColumn],
  ["keys", "API Keys", KeyRound],
  ["projects", "项目", FolderClosed],
  ["recharge", "充值", CreditCard],
  ["bills", "账单", ReceiptText],
];
const resources: [string, string, LucideIcon][] = [
  ["docs", "接口文档", BookOpen],
  ["tools", "工具下载", Boxes],
  ["pricing", "产品定价", Tags],
  ["help", "使用帮助", CircleHelp],
];
function Side({
  active,
  compact,
  toggle,
  close,
  onAccount,
}: {
  active: string;
  compact: boolean;
  toggle: () => void;
  close?: () => void;
  onAccount: () => void;
}) {
  function navigation(items: typeof mainLinks, label: string) {
    return (
      <nav
        aria-label={label}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) close?.();
        }}
      >
        {items.map(([path, title, Icon]) => (
          <Link
            key={path}
            to={path ? "/compute/" + path : "/compute"}
            className="ec-nav-item"
            aria-current={active === path ? "page" : undefined}
          >
            <Icon size={21} aria-hidden="true" />
            <span>{title}</span>
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <>
      <div className="ec-brand">
        <div>
          <Zap size={23} fill="currentColor" strokeWidth={1.6} />
          能量仓
        </div>
        {close ? (
          <button aria-label="关闭栏目" className="ec-icon" onClick={close}>
            <X />
          </button>
        ) : (
          <button
            aria-label={compact ? "展开侧栏" : "收起侧栏"}
            title={compact ? "展开侧栏" : "收起侧栏"}
            className="ec-icon"
            onClick={toggle}
          >
            {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        )}
      </div>
      {navigation(mainLinks, "能量仓导航")}
      <div className="ec-extras">{navigation(resources, "资源与帮助")}</div>
      <button
        className="ec-account"
        onClick={() => {
          close?.();
          onAccount();
        }}
        aria-label="演示账户设置"
      >
        <span className="ec-avatar">AP</span>
        <span>演示账户</span>
        <Ellipsis size={19} />
      </button>
    </>
  );
}

function Trend({ values }: { values: number[] }) {
  const floor = Math.min(...values) * 0.74;
  const range = Math.max(...values) - floor || 1;
  const pts = values.map((v, i) => [
    4 + (i * 144) / (values.length - 1),
    42 - ((v - floor) * 36) / range,
  ]);
  const line = pts.slice(1).reduce(
    (path, [x, y], i) => {
      const [left, prev] = pts[i],
        mid = (x + left) / 2;
      return (
        path + " C" + mid + " " + prev + " " + mid + " " + y + " " + x + " " + y
      );
    },
    "M" + pts[0].join(" "),
  );
  return (
    <svg className="ec-spark" viewBox="0 0 154 48" aria-hidden="true">
      <defs>
        <linearGradient id="ec-shade" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".23" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + " L148 48 H4 Z"} fill="url(#ec-shade)" />
      <path
        pathLength={1}
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx={148} cy={pts.at(-1)![1]} r={3.3} fill="currentColor" />
    </svg>
  );
}
function Overview({ store }: { store: ConsoleState }) {
  const series = daily(store.history, 7, Date.now());
  const total = totals(series);
  return (
    <>
      <Title
        actions={
          <Link className="ec-link" to="/compute/usage">
            用量明细 <ArrowRight size={16} />
          </Link>
        }
      >
        账户概览
      </Title>
      <section className="ec-metrics" aria-label="用量摘要">
        <div>
          <span>可用余额</span>
          <div className="ec-value">
            <strong>
              <small>¥</small>
              {amount(store.balance)}
            </strong>
            <Link to="/compute/recharge" className="ec-button primary ec-topup">
              充值
            </Link>
          </div>
        </div>
        <div>
          <span>近 7 天消费</span>
          <div className="ec-value">
            <strong>
              <small>¥</small>
              {amount(total.cents)}
            </strong>
          </div>
        </div>
        <div className="ec-token">
          <div>
            <span>近 7 天用量</span>
            <div className="ec-value">
              <strong>{number(total.tokens)}</strong>
              <span>Tokens</span>
            </div>
          </div>
          <Trend values={series.map((row) => row.tokens)} />
        </div>
      </section>
      <Config store={store} />
      <KeyList store={store} overview />
    </>
  );
}
const redirects: Record<string, string> = {
  coupons: "recharge",
  recharge: "recharge",
  "energy-tools": "tools",
  "energy-faq": "help",
  "energy-console": "usage",
  "energy-demo": "usage",
};
export default function EnergyPage() {
  const owner = useEnergyOwner();
  return owner === null ? null : <EnergyConsole key={owner} owner={owner} />;
}
function EnergyConsole({ owner }: { owner: string }) {
  const { path, go } = useSite();
  const [, , requested = "", filter] = path.split("/");
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const [compact, setCompact] = useState(false);
  const [settings, setSettings] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const store = useEnergy(owner);
  const legacy = tools.some((t) => t.id === hash) ? "tools" : redirects[hash];
  const active = requested || legacy || "";
  const project = store.state.projects.some((p) => p.id === filter)
    ? filter
    : "";
  const close = () => drawer.current?.close();
  useEffect(() => {
    const sync = () => setHash(location.hash.slice(1));
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [path]);
  useEffect(() => {
    const media = matchMedia("(min-width: 801px)");
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  useEffect(() => {
    close();
    setSettings(false);
    if (!location.hash)
      document
        .querySelector<HTMLElement>(".ec-page h1")
        ?.focus({ preventScroll: true });
  }, [path]);
  const side = {
    active,
    compact,
    toggle: () => setCompact(!compact),
    onAccount: () => setSettings(true),
  };
  function page() {
    switch (active) {
      case "usage":
        return <UsageDetail store={store} initialProject={project} />;
      case "keys":
        return <KeyList store={store} initialProject={project} />;
      case "projects":
        return <Projects store={store} />;
      case "recharge":
        return <Recharge store={store} />;
      case "bills":
        return <Bills store={store} />;
      case "docs":
        return <Docs store={store} />;
      case "pricing":
        return <Pricing />;
      case "tools":
        return <Tools />;
      case "help":
        return <Help />;
      default:
        return <Overview store={store} />;
    }
  }
  return (
    <div className={"ec-shell" + (compact ? " ec-compact" : "")}>
      <aside className="ec-side">
        <Side {...side} />
      </aside>
      <dialog
        className="ec-drawer"
        ref={drawer}
        aria-label="能量仓栏目"
        onClick={(e) => {
          if (e.target === drawer.current) close();
        }}
      >
        <div className="ec-side">
          <Side {...side} compact={false} close={close} />
        </div>
      </dialog>
      <div className="ec-page" key={path}>
        {store.volatile && (
          <p role="alert">浏览器未允许保存，刷新后将恢复演示数据。</p>
        )}
        <EnergyMenu.Provider value={() => drawer.current?.showModal()}>
          {page()}
        </EnergyMenu.Provider>
      </div>
      <CatPair owner={owner} store={store} />
      {store.message && (
        <div className="ec-toast" role="status">
          {store.message}
        </div>
      )}
      {settings && (
        <Dialog title="演示账户" close={() => setSettings(false)}>
          <p>
            用量、账单和密钥仅供演示，充值不会扣款。配置只保存在本浏览器。
          </p>
          <p className="ec-note">
            恢复初始数据会清除本地自定义地址、新增项目、密钥和模拟充值记录。
          </p>
          <footer>
            <button
              className="ec-subtle red"
              onClick={() => {
                store.reset();
                setSettings(false);
                go("/compute");
                store.tell("已恢复初始演示数据");
              }}
            >
              恢复初始数据
            </button>
            <button
              className="ec-button primary"
              onClick={() => setSettings(false)}
            >
              知道了
            </button>
          </footer>
        </Dialog>
      )}
    </div>
  );
}
