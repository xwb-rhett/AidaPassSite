import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "../api/api";
import { getMyCard, type ArticleRole, type Profile } from "../api/profile";
import { localScope } from "./localScope";
import {
  readSession,
  accountChanged,
  rejectedSession,
  type AccountUser as CloudUser,
} from "./session";

export type { CloudUser };
type CloudProfile = { avatarColor: string };

export function avatarKey(userId: string) {
  return localScope(userId) + "private-avatar";
}

function readAvatar(userId: string) {
  try {
    const value = localStorage.getItem(avatarKey(userId));
    if (value && PALETTE.includes(value))
      return { profile: { avatarColor: value } };
    if (value && /^data:image\/(png|jpeg|webp);base64,/.test(value))
      return { avatarUrl: value };
  } catch {
    // Storage may be disabled. Fall back to the public profile.
  }
  return {};
}

export type CloudUserState = {
  ready: boolean;
  card?: Profile | null;
  articleRole?: ArticleRole;
  issue?: string;
  user: CloudUser | null;
  profile: CloudProfile | null;
  avatarUrl: string | null;
};

/** 默认纯色头像：按用户 id 取一个稳定的品牌色，不随机跳 */
export const PALETTE = [
  "#1D4ED8",
  "#0F172A",
  "#B4232A",
  "#B7791F",
  "#2F6F62",
  "#5B3FA8",
];

export function defaultAvatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1)
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function avatarInitial(user: CloudUser | null): string {
  if (!user) return "";
  const src = (user.name || user.email || "").trim();
  return src ? src[0].toUpperCase() : "?";
}

const EMPTY: CloudUserState = {
  ready: false,
  user: null,
  profile: null,
  avatarUrl: null,
};

const CloudContext = createContext<CloudUserState>(EMPTY);
const cloudProfileEvent = "aidapass:cloud-profile";
export function refreshCloudProfile() {
  window.dispatchEvent(new Event(cloudProfileEvent));
}

export function useCloudUser() {
  return useContext(CloudContext);
}

// Verify the account before exposing even browser-local member data. Ignore
// slow responses from an earlier sign-in, including private avatar lookups.
export function observeAccount(update: (state: CloudUserState) => void) {
  const guest = { ...EMPTY, ready: true };
  const expired = "登录状态已失效，请重新登录。";
  let generation = 0;
  let currentId: string | undefined;
  function detach(state: CloudUserState) {
    generation++;
    currentId = undefined;
    update(state);
  }
  async function refresh(clear: boolean) {
    if (clear) detach(EMPTY);
    const request = ++generation;
    try {
      const user = await readSession();
      if (request !== generation) return;
      if (!user) return detach(guest);
      if (currentId && currentId !== user.id) {
        currentId = undefined;
        update(EMPTY);
      }
      const { profile: card, articleRole } = await getMyCard(user.id);
      if (request !== generation) return;
      currentId = user.id;
      update({ ...guest, user, card, articleRole, ...readAvatar(user.id) });
    } catch (error) {
      if (request !== generation) return;
      if (error instanceof ApiError && error.status === 401)
        detach({ ...guest, issue: expired });
      else if (!currentId)
        detach({ ...guest, issue: "暂时无法核验账号，请检查网络后重试。" });
    }
  }

  const storageChanged = (e: StorageEvent) => {
    if (e.key === null || e.key === accountChanged) void refresh(true);
    else if (currentId && e.key === avatarKey(currentId)) void refresh(false);
  };
  const restored = (e: PageTransitionEvent) => {
    if (e.persisted) void refresh(true);
  };
  const recheck = () => void refresh(false);
  const visible = () => {
    if (!document.hidden) recheck();
  };
  const reject = (event: Event) => {
    if (currentId && currentId === (event as CustomEvent<string>).detail)
      detach({ ...guest, issue: expired });
  };
  window.addEventListener("storage", storageChanged);
  window.addEventListener("pageshow", restored);
  window.addEventListener(cloudProfileEvent, recheck);
  window.addEventListener(rejectedSession, reject);
  document.addEventListener("visibilitychange", visible);
  const timer = setInterval(() => {
    if (currentId && !document.hidden) recheck();
  }, 60_000);
  void refresh(false);
  return () => {
    generation++;
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener("pageshow", restored);
    window.removeEventListener(cloudProfileEvent, recheck);
    window.removeEventListener(rejectedSession, reject);
    document.removeEventListener("visibilitychange", visible);
    clearInterval(timer);
  };
}

export function CloudUserProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CloudUserState>(EMPTY);
  useEffect(() => observeAccount(setState), []);
  return createElement(CloudContext.Provider, { value: state }, children);
}
