import { useEffect, useRef, useState } from "react";

export const protocols = ["OpenAI", "Anthropic"] as const;
export type Protocol = (typeof protocols)[number];
export type Profile = { url: string; model: string };
export const defaults: Record<Protocol, Profile> = {
  OpenAI: { url: "https://api.aidapass.example/v1", model: "demo-chat" },
  Anthropic: {
    url: "https://api.aidapass.example/anthropic",
    model: "demo-reasoner",
  },
};
export type DemoKey = {
  id: string;
  name: string;
  project: string;
  enabled: boolean;
  last: number | null;
  created: number;
};
export type Project = { id: string; name: string };
type Payment = { amount: number; at: number };
export type Usage = {
  at: number;
  project: string;
  cents: number;
  tokens: number;
  requests: number;
};
type DemoState = {
  keys: DemoKey[];
  projects: Project[];
  credits: Payment[];
  profile: Protocol;
  profiles: Record<Protocol, Profile>;
  started: number;
};

export const amount = (cents: number) =>
  (cents / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const number = (n: number) => n.toLocaleString("zh-CN");
const pad = (n: number) => String(n).padStart(2, "0");
export function dateAt(at: number, time = false) {
  const d = new Date(at);
  return (
    d.getFullYear() +
    "-" +
    pad(d.getMonth() + 1) +
    "-" +
    pad(d.getDate()) +
    (time ? " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) : "")
  );
}
export function relative(at: number | null) {
  if (at === null) return "从未使用";
  const elapsed = Math.floor((Date.now() - at) / 60000);
  if (elapsed < 1) return "刚刚";
  if (elapsed < 60) return elapsed + " 分钟前";
  if (elapsed < 1440) return Math.floor(elapsed / 60) + " 小时前";
  if (elapsed < 10080) return Math.floor(elapsed / 1440) + " 天前";
  return dateAt(at);
}
const day = 86400000;
// A preview key is a display string built from a public ID. No credential is issued or stored.
export function demoKey(id: string) {
  return "ap-demo-" + id.replaceAll("-", "");
}
export const shortKey = (id: string) => "ap-••••••••" + id.slice(-4);
export const newId = () => crypto.randomUUID();

function seed(): DemoState {
  const now = Date.now();
  return {
    started: now,
    profile: "OpenAI",
    profiles: defaults,
    projects: [
      { id: "default", name: "默认项目" },
      { id: "lab", name: "实验室" },
    ],
    keys: [
      {
        id: "b32452fc-cee5-4630-bfd3-89009d3e48fa",
        name: "个人助手",
        project: "default",
        enabled: true,
        last: now - 5 * 60000,
        created: now - 19 * day,
      },
      {
        id: "742238dd-165d-4865-9cff-1eda46b03a7b",
        name: "代码编辑器",
        project: "lab",
        enabled: true,
        last: now - 2 * 3600000,
        created: now - 29 * day,
      },
      {
        id: "91d23384-76e1-49ed-a1c2-60ca69f2c06e",
        name: "本地测试",
        project: "default",
        enabled: false,
        last: now - 3 * day,
        created: now - 30 * day,
      },
    ],
    credits: [{ amount: 20000, at: now - 30 * day }],
  };
}
// Integer cents are shared by the chart, balance, project summaries and ledger.
export function historyFor(start: number) {
  const dates = [
    124, 188, 163, 96, 182, 220, 130, 107, 165, 109, 175, 146, 188, 242, 119,
    97, 132, 156, 205, 117, 180, 101, 212, 245, 432, 367, 583, 315, 494, 724,
  ];
  return dates.flatMap((cents, i) => {
    const at = start - (dates.length - i - 1) * day;
    const split = Math.round(cents * (0.58 + (i % 4) * 0.06));
    return [split, cents - split].map((value, j) => ({
      at,
      project: j === 0 ? "default" : "lab",
      cents: value,
      tokens: value * (364 + ((i * 17 + j * 23) % 95)),
      requests: Math.floor(value / (j ? 2.9 : 2.45)),
    }));
  });
}
export function totals(rows: Pick<Usage, "cents" | "tokens" | "requests">[]) {
  return rows.reduce(
    (all, row) => ({
      cents: all.cents + row.cents,
      tokens: all.tokens + row.tokens,
      requests: all.requests + row.requests,
    }),
    { cents: 0, tokens: 0, requests: 0 },
  );
}
export function daily(rows: Usage[], days: number, end: number) {
  return Array.from({ length: days }, (_, n) => {
    const at = end - (days - 1 - n) * day;
    return {
      at,
      ...totals(rows.filter((row) => dateAt(row.at) === dateAt(at))),
    };
  });
}

export function validateProfile(url: string, model: string) {
  try {
    const u = new URL(url);
    if (
      !["https:", "http:"].includes(u.protocol) ||
      !/^https?:\/\//i.test(url) ||
      /\s/.test(url)
    )
      return "请输入以 https:// 或 http:// 开头的完整地址。";
    if (u.username || u.password || url.includes("?") || url.includes("#"))
      return "仅填写基础地址，请去掉账号、密码、查询参数和片段。";
  } catch {
    return "请填写有效的 Base URL。";
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9./_:@-]{0,95}$/.test(model))
    return "请填写模型 ID，例如 demo-chat。";
  return "";
}
const legacyKey = "aidapass.energy.local-preview.v1";
function keyFor(owner: string) {
  return owner ? legacyKey + ".user." + owner : legacyKey;
}
function load(key: string): DemoState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (
      saved &&
      saved.started &&
      Array.isArray(saved.keys) &&
      Array.isArray(saved.projects) &&
      saved.projects.length &&
      Array.isArray(saved.credits) &&
      protocols.includes(saved.profile) &&
      protocols.every((p) => saved.profiles[p]?.url && saved.profiles[p]?.model)
    )
      return saved;
  } catch {}
  return null;
}

function balanceFor(state: DemoState, history: Usage[]) {
  return state.credits.reduce((sum, p) => sum + p.amount, 0) - totals(history).cents;
}

// Read at send time. An older tab must not publish a balance from before a top-up.
export function desktopSummary(owner: string) {
  const current = load(keyFor(owner));
  if (!owner || !current) throw new Error("请刷新能量仓。");
  const history = historyFor(current.started);
  return {
    balanceCents: balanceFor(current, history),
    days: daily(history, 30, Date.now()).map(({ at, cents, tokens, requests }) => ({
      date: dateAt(at), cents, tokens, requests,
    })),
  };
}

export function useEnergy(owner: string) {
  const storageKey = keyFor(owner);
  const [state, setState] = useState(() => {
    const existing = load(storageKey);
    if (existing) return existing;
    // Only the first account inherits the existing browser demo. Keep guest data intact.
    try {
      if (owner && !localStorage.getItem(legacyKey + ".imported")) return load(legacyKey) ?? seed();
    } catch {}
    return seed();
  });
  const fromStorage = useRef<DemoState | null>(null);
  const [message, tell] = useState("");
  const [volatile, setVolatile] = useState(false);
  const change = (patch: Partial<DemoState>) =>
    setState((prev) => ({ ...prev, ...patch }));
  useEffect(() => {
    if (state === fromStorage.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      if (owner) localStorage.setItem(legacyKey + ".imported", "yes");
      setVolatile(false);
    } catch {
      setVolatile(true);
    }
  }, [state, storageKey, owner]);
  useEffect(() => {
    function reload(event: StorageEvent) {
      if (event.key !== storageKey) return;
      const latest = load(storageKey);
      if (latest) {
        fromStorage.current = latest;
        setState(latest);
      }
    }
    window.addEventListener("storage", reload);
    return () => window.removeEventListener("storage", reload);
  }, [storageKey]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => tell(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);
  const history = historyFor(state.started);
  const balance = balanceFor(state, history);
  const projectName = (id: string) =>
    state.projects.find((p) => p.id === id)?.name ?? "未分配";
  return {
    state,
    change,
    tell,
    message,
    volatile,
    history,
    balance,
    projectName,
    reset: () => setState(seed()),
  };
}
export type ConsoleState = ReturnType<typeof useEnergy>;
