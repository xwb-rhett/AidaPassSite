import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { plainExcerpt } from "@aidapass/shared/articleBlocks";
import type { ManagedDetail } from "../../shared/api/profile";
import { localScope } from "../../shared/auth/localScope";
import { articleEditPrefix } from "./articleEdits";
import { categories } from "@aidapass/shared/sections";
import type { ArticleSection } from "@aidapass/shared/types";

export type Draft = {
  section: ArticleSection;
  title: string;
  body: string;
  tag: string;
  cover: string | null;
  summary: string;
  author: string;
  visibility?: "public" | "private";
  commentsEnabled?: boolean;
  updatedAt?: number;
};

type EditSource = Draft & { id: string; version: number };
type Snapshot = Draft & { updatedAt: number };
type StoredDraft = Snapshot & {
  origin: ArticleSection;
  revision: string;
  history: Snapshot[];
  request?: { payload: string; key: string };
};
export type DraftItem = StoredDraft & { id: string };

const limit = 12;
export const projectBody =
  "## 我做了什么\n\n## 用到的工具\n\n## 关键步骤\n\n## 最后的效果";

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : (n & 3) | 8).toString(16);
  });
}

function isSection(value: unknown): value is ArticleSection {
  return value === "news" || value === "literacy";
}

// Explicitly pick editable fields so version snapshots never contain earlier snapshots.
function snapshot(d: Omit<Draft, "updatedAt">, updatedAt: number): Snapshot {
  const {
    section,
    title,
    body,
    tag,
    cover,
    summary,
    author,
    visibility,
    commentsEnabled,
  } = d;
  return {
    section,
    title,
    body,
    tag,
    cover,
    summary,
    author,
    visibility,
    commentsEnabled,
    updatedAt,
  };
}

function equal(a: Draft, b: Draft) {
  return (
    a.title === b.title &&
    a.body === b.body &&
    a.tag === b.tag &&
    a.author === b.author &&
    a.cover === b.cover &&
    a.section === b.section &&
    (a.visibility ?? "public") === (b.visibility ?? "public") &&
    (a.commentsEnabled !== false) === (b.commentsEnabled !== false) &&
    a.summary === b.summary
  );
}

// The API stores the resolved summary. Compare against the original body once,
// before typing can change the excerpt, and use the editor's empty auto value.
export function editSourceFor(article: ManagedDetail) {
  const draft = snapshot(article, Date.parse(article.updatedAt));
  const generated = (
    plainExcerpt(article.body, 110) || article.title.trim()
  ).slice(0, 160);
  if (draft.summary.trim() === generated) draft.summary = "";
  return { ...draft, id: article.id, version: article.version };
}

function readSnapshot(value: Partial<Draft> | undefined): Snapshot | null {
  if (
    !value ||
    !isSection(value.section) ||
    typeof value.title !== "string" ||
    typeof value.body !== "string"
  )
    return null;
  const section = value.section;
  return {
    section,
    title: value.title,
    body: value.body,
    tag: (categories[section] as readonly string[]).includes(value.tag ?? "")
      ? value.tag!
      : categories[section][0],
    author: typeof value.author === "string" ? value.author : "AidaPass 玩家",
    cover: typeof value.cover === "string" ? value.cover : null,
    summary: typeof value.summary === "string" ? value.summary : "",
    visibility: value.visibility === "private" ? "private" : "public",
    commentsEnabled: value.commentsEnabled !== false,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt! : 0,
  };
}

// The original news/literacy entries remain readable, without a destructive migration.
function decode(id: string, raw: string | null): DraftItem | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const base = readSnapshot(value);
    if (!base) return null;
    if (!value.revision && base.summary === plainExcerpt(base.body, 110))
      base.summary = "";
    return {
      ...base,
      id,
      origin: isSection(value.origin) ? value.origin : base.section,
      revision:
        typeof value.revision === "string"
          ? value.revision
          : "legacy-" + base.updatedAt,
      history: Array.isArray(value.history)
        ? value.history.slice(0, limit).map(readSnapshot).filter(Boolean)
        : [],
      request:
        typeof value.request?.payload === "string" &&
        typeof value.request?.key === "string"
          ? value.request
          : undefined,
    };
  } catch {
    return null;
  }
}

function empty(section: ArticleSection, author: string): Draft {
  return {
    section,
    author,
    title: "",
    body: "",
    tag: categories[section][0],
    summary: "",
    cover: null,
  };
}

function readDrafts(prefix: string) {
  const all: DraftItem[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const item = decode(key.slice(prefix.length), localStorage.getItem(key));
    if (item) all.push(item);
  }
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function listProfileDrafts(userId: string): DraftItem[] {
  if (!userId) return [];
  try {
    return readDrafts(localScope(userId) + "article-draft:");
  } catch {
    return [];
  }
}

export function draftHref(item: DraftItem) {
  return "/write/" + item.origin + "?draft=" + encodeURIComponent(item.id);
}

export class DraftBook {
  current: DraftItem | null = null;
  items: DraftItem[] = [];
  earlier: DraftItem[] = [];
  published = false;
  forked = false;
  private request?: StoredDraft["request"];
  private readonly pointer: string;
  readonly prefix: string;
  constructor(
    readonly origin: ArticleSection,
    readonly userId: string | null = null,
    readonly edit?: EditSource,
  ) {
    const scope = localScope(userId);
    // Edits must never replace a new post or silently overwrite a newer version.
    if (edit) {
      if (!userId) throw new Error("请登录后编辑");
      this.prefix = articleEditPrefix(userId, edit.id) + edit.version + ":";
    } else this.prefix = scope + "article-draft:";
    this.pointer = edit
      ? this.prefix + "open"
      : scope + "article-open:" + origin;
  }

  refresh() {
    if (this.edit && this.userId) {
      const all = readDrafts(articleEditPrefix(this.userId, this.edit.id));
      const currentVersion = this.edit.version;
      const version = currentVersion + ":";
      this.items = all
        .filter((record) => record.id.startsWith(version))
        .map((record) => ({ ...record, id: record.id.slice(version.length) }));
      this.earlier = all
        .filter((record) => Number(record.id.split(":")[0]) < currentVersion)
        .slice(0, limit);
    } else this.items = readDrafts(this.prefix);
  }

  init(target: string | null = null) {
    this.refresh();
    // Explicit links must never fall back to an unrelated draft. An empty
    // target starts a new document while preserving all previous drafts.
    if (!this.edit && target !== null) {
      this.activate(
        target ? (this.items.find((item) => item.id === target) ?? null) : null,
      );
      return this.current;
    }
    let preferred: string | null = null;
    try {
      preferred = sessionStorage.getItem(this.pointer);
    } catch {
      /* Private browsing */
    }
    this.current =
      preferred === ""
        ? null
        : (this.items.find((item) => item.id === preferred) ??
          this.items.find((item) => item.origin === this.origin) ??
          null);
    return this.current;
  }

  activate(item: DraftItem | null) {
    this.current = item;
    this.forked = false;
    this.request = undefined;
    try {
      sessionStorage.setItem(this.pointer, item?.id ?? "");
    } catch {
      /* Draft content is already persisted. */
    }
  }

  read(id: string) {
    return decode(id, localStorage.getItem(this.prefix + id));
  }

  isDirty(draft: Draft) {
    const base = this.current ?? this.edit;
    return base
      ? !equal(base, draft)
      : !!(
          draft.title.trim() ||
          draft.body.trim() ||
          draft.summary.trim() ||
          draft.cover
        );
  }

  // Each draft is written independently. A stale tab creates a copy rather than
  // overwriting another tab's changes or reviving an already published draft.
  write(draft: Draft, checkpoint = false) {
    const prev = this.current;
    if (this.published || !this.isDirty(draft)) return;
    const forked = !!prev && this.read(prev.id)?.revision !== prev.revision;
    const id =
      prev && !forked
        ? prev.id
        : !prev &&
            this.userId === null &&
            localStorage.getItem(this.prefix + this.origin) === null
          ? this.origin
          : uuid();
    const now = Date.now();
    const history = prev?.history.slice() ?? [];
    if (!prev && this.edit)
      history.push(snapshot(this.edit, this.edit.updatedAt ?? now));
    if (
      prev &&
      (checkpoint ||
        !history.length ||
        now - history[0].updatedAt >= 30000 ||
        (!!prev.body.trim() && !draft.body.trim()))
    ) {
      history.unshift(snapshot(prev, prev.updatedAt));
      history.splice(limit);
    }
    const item: DraftItem = {
      ...snapshot(draft, now),
      id,
      origin: prev?.origin ?? this.origin,
      revision: uuid(),
      history,
    };
    localStorage.setItem(this.prefix + id, JSON.stringify(item));
    const alreadyForked = this.forked;
    this.activate(item);
    this.forked = alreadyForked || forked;
    this.items = [item, ...this.items.filter((d) => d.id !== id)];
  }

  requestKey(payload: string) {
    const item = this.current;
    const previous = this.request ?? item?.request;
    if (previous && previous.payload === payload) return previous.key;
    // A saved revision already has a UUID. Reuse it for the first submission
    // so a storage limit reached during publish cannot lose that retry key.
    const request = {
      payload,
      key:
        !previous && item && /^[a-f0-9-]{36}$/.test(item.revision)
          ? item.revision
          : uuid(),
    };
    this.request = request;
    if (item) {
      try {
        const stored = this.read(item.id);
        if (stored?.revision === item.revision) {
          if (stored.request?.payload === payload) {
            this.request = stored.request;
            return stored.request.key;
          }
          localStorage.setItem(
            this.prefix + item.id,
            JSON.stringify({ ...item, request }),
          );
          item.request = request;
        }
      } catch {
        /* Keep the retry key in memory if storage filled up after saving. */
      }
    }
    return request.key;
  }

  remove(record: DraftItem) {
    const raw = localStorage.getItem(this.prefix + record.id);
    if (raw !== null && decode(record.id, raw)?.revision !== record.revision)
      return false;
    localStorage.removeItem(this.prefix + record.id);
    this.items = this.items.filter((item) => item.id !== record.id);
    if (this.current?.id === record.id) this.activate(null);
    return true;
  }
}

export type DraftDrawerProps = {
  mode: "drafts" | "history" | null;
  current: DraftItem | null;
  items: DraftItem[];
  earlier: DraftItem[];
  failed: boolean;
  close: () => void;
  newDraft: () => boolean;
  load: (item: DraftItem) => boolean;
  restore: (version: Snapshot, earlier?: boolean) => boolean;
  remove: (item: DraftItem) => boolean;
};

export function useDrafts(
  section: ArticleSection,
  draft: Draft,
  onLoad: (next: Draft) => void,
  userId: string | null = null,
  edit?: EditSource,
  external?: Draft,
) {
  const book = useMemo(
    () => new DraftBook(section, userId, edit),
    [section, userId, edit],
  );
  const form = useRef(draft);
  const [mode, setMode] = useState<DraftDrawerProps["mode"]>(null);
  const [failed, setFailed] = useState(false);
  const [, render] = useState(0);
  const timer = useRef(0);
  const start = useRef(true);
  const loadRef = useRef(onLoad);
  useLayoutEffect(() => {
    loadRef.current = onLoad;
  });

  const apply = useCallback((next: Draft) => {
    window.clearTimeout(timer.current);
    // Only pass form fields. Extra metadata cannot leak into a publication.
    form.current = snapshot(next, next.updatedAt ?? Date.now());
    loadRef.current(form.current);
    setMode(null);
    setFailed(false);
    render((n) => n + 1);
  }, []);

  const save = useCallback(
    (override?: Draft, checkpoint = true) => {
      if (external) return true;
      window.clearTimeout(timer.current);
      if (book.published) return true;
      if (override) form.current = override;
      try {
        const prev = book.current;
        book.write(form.current, checkpoint);
        if (prev !== book.current) render((n) => n + 1);
        setFailed(false);
        return true;
      } catch {
        setFailed(true);
        return false;
      }
    },
    [book, external],
  );

  useLayoutEffect(() => {
    // Server-owned manuscripts never enter the personal draft book, URL or
    // unload/visibility handlers. Their owner provides a separate save action.
    if (external) {
      apply(external);
      return;
    }
    start.current = true;
    try {
      const url = new URL(window.location.href);
      const params = url.searchParams;
      const project =
        book.origin === "literacy" && params.get("template") === "project";
      const target =
        project || params.get("new") === "1" ? "" : params.get("draft");
      const item = book.init(target);
      if (item) apply(item);
      else if (book.edit) apply(book.edit);
      else if (project) {
        apply({
          ...empty(book.origin, form.current.author),
          body: projectBody,
        });
      } else if (target) setMode("drafts");
      else render((n) => n + 1);
      // Actions are one-shot. A reload now resumes the active document.
      if (target !== null) {
        for (const key of ["template", "new", "draft"]) params.delete(key);
        history.replaceState(history.state, "", url);
      }
    } catch {
      if (book.edit) apply(book.current ?? book.edit);
      setFailed(true);
    }
    const flush = () => save();
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const leave = (event: BeforeUnloadEvent) => {
      if (!flush()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const refresh = (event: StorageEvent) => {
      if (event.key && !event.key.startsWith(book.prefix)) return;
      try {
        book.refresh();
        render((n) => n + 1);
      } catch {
        setFailed(true);
      }
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("storage", refresh);
      try {
        book.write(form.current, true);
      } catch {
        /* Leave guard already handles navigation failures. */
      }
    };
  }, [book, apply, save, external]);

  useLayoutEffect(() => {
    if (external) return;
    if (start.current) {
      start.current = false;
      if (book.current || book.edit) return;
    }
    form.current = draft;
    if (!book.isDirty(draft)) return;
    timer.current = window.setTimeout(() => save(undefined, false), 450);
    return () => window.clearTimeout(timer.current);
  }, [
    book,
    external,
    save,
    draft.section,
    draft.title,
    draft.body,
    draft.tag,
    draft.cover,
    draft.summary,
    draft.author,
    draft.visibility,
    draft.commentsEnabled,
  ]);

  const open = (target: DraftDrawerProps["mode"]) => {
    save();
    try {
      book.refresh();
    } catch {
      setFailed(true);
    }
    setMode(target);
  };
  const newDraft = () => {
    if (book.edit || !save()) return false;
    book.activate(null);
    apply(empty(section, form.current.author));
    return true;
  };
  const drawerProps: DraftDrawerProps = {
    mode,
    failed,
    current: book.current,
    items: book.items,
    earlier: book.earlier,
    newDraft,
    close: () => setMode(null),
    load(item) {
      if (!save()) return false;
      try {
        const latest = book.read(item.id);
        if (!latest || latest.revision !== item.revision) {
          book.refresh();
          render((n) => n + 1);
          return false;
        }
        book.activate(latest);
        apply(latest);
        return true;
      } catch {
        setFailed(true);
        return false;
      }
    },
    restore(version, earlier = false) {
      if (!save()) return false;
      try {
        // An older working copy can recover text and media, never a former
        // privacy or comment policy from before the author's latest change.
        const restored = earlier
          ? {
              ...version,
              author: form.current.author,
              visibility: form.current.visibility,
              commentsEnabled: form.current.commentsEnabled,
            }
          : version;
        book.write(restored, true);
        apply(restored);
        return true;
      } catch {
        setFailed(true);
        return false;
      }
    },
    remove(item) {
      if (item.id === book.current?.id) return false;
      try {
        const removed = book.remove(item);
        book.refresh();
        render((n) => n + 1);
        return removed;
      } catch {
        setFailed(true);
        return false;
      }
    },
  };

  const removePublished = () => {
    window.clearTimeout(timer.current);
    book.published = true;
    try {
      if (book.current) book.remove(book.current);
    } catch {
      /* Publishing already succeeded. */
    }
  };
  const current = book.current;
  const dirty = book.isDirty(draft);
  const changed =
    current &&
    book.items.find((r) => r.id === current.id)?.revision !== current.revision;
  const status = failed
    ? "保存失败"
    : dirty
      ? "正在保存"
      : changed
        ? "其他页面已更改"
        : book.forked
          ? "已另存副本"
          : current
            ? "已存到本机 " +
              new Date(current.updatedAt).toLocaleTimeString("zh-CN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })
            : book.edit
              ? book.earlier.length
                ? "历史中有本机修改"
                : "已载入原文"
              : "自动存到本机";

  return {
    status,
    canRestore: book.edit && !equal(book.edit, draft),
    failed,
    count: book.items.length,
    save,
    newDraft,
    removePublished,
    openDrafts: () => open("drafts"),
    openHistory: () => open("history"),
    requestKey: (payload = JSON.stringify(form.current)) =>
      book.requestKey(payload),
    drawerProps,
  };
}
