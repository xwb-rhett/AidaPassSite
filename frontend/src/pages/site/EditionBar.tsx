import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Ellipsis,
  LayoutGrid,
  List,
  PenLine,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Link } from "../../App";
import { ActiveMarker } from "../../shared/components/ActiveMarker";
import type { ArticleSection } from "@aidapass/shared/types";
import "./editionBar.css";

export type FeedView = {
  q: string;
  tag: string;
  list: boolean;
};
type Change = (next: Partial<FeedView>) => void;
type BarProps = {
  section: ArticleSection | "gear";
  action?: ReactNode;
  view: FeedView;
  tags: string[];
  displayOption?: ReactNode;
  update: Change;
};

const labels = {
  news: {
    title: "前线资讯",
    search: "搜索资讯",
    placeholder: "搜索资讯、作者",
    grid: "图文版",
  },
  literacy: {
    title: "玩家基地",
    search: "搜索帖子",
    placeholder: "搜索帖子、作者",
    grid: "作品墙",
  },
  gear: {
    title: "装备机库",
    search: "搜索装备",
    placeholder: "搜索装备、功能",
    grid: "装备网格",
  },
};

function DisplayTools({
  section,
  displayOption,
  view,
  update,
}: Pick<BarProps, "section" | "displayOption" | "view" | "update">) {
  const [open, setOpen] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const filtered = !!(view.q || view.tag);
  const tiles = labels[section].grid;
  function dismiss() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    const closeOutside = (e: Event) => {
      if (!tools.current?.contains(e.target as Node)) setOpen(false);
    };
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      }
    };
    const narrow = matchMedia("(max-width: 767px)");
    const close = () => setOpen(false);
    narrow.addEventListener("change", close);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", keyboard);
    return () => {
      narrow.removeEventListener("change", close);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", keyboard);
    };
  }, [open]);

  function layouts(inPanel: boolean) {
    return (
      <div className="ed-layout" role="group" aria-label="显示方式">
        {[tiles, "紧凑列表"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={view.list === (i === 1)}
            onClick={() => {
              update({ list: i === 1 });
              if (inPanel) dismiss();
              else setOpen(false);
            }}
          >
            {i === 0 ? <LayoutGrid size={17} /> : <List size={19} />}
            {inPanel && label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="ed-tools" ref={tools}>
      {layouts(false)}
      <button
        type="button"
        className={
          "ed-icon ed-settings" +
          (!displayOption && !filtered ? " ed-narrow-only" : "")
        }
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label="显示选项"
        title="显示选项"
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={19} />
        <SlidersHorizontal size={20} />
      </button>
      {open && (
        <div className="ed-options" id={id} role="group" aria-label="显示选项">
          {layouts(true)}
          {displayOption}
          {filtered && (
            <button
              type="button"
              className="ed-clear"
              onClick={() => {
                dismiss();
                update({ q: "", tag: "" });
              }}
            >
              <X size={16} />
              清除筛选
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function EditionBar({
  section,
  action,
  view,
  update,
  tags,
  displayOption,
}: BarProps) {
  const base = section === "literacy";
  const [searchOpen, setSearchOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const searchId = useId();
  const expanded = searchOpen || !!view.q;
  const { title, placeholder, search } = labels[section];
  const switchLayout = view.list ? "切换到图文版" : "切换到紧凑列表";
  function closeSearch() {
    setSearchOpen(false);
    if (view.q) update({ q: "" });
    if (toggle.current?.offsetWidth)
      toggle.current.focus({ preventScroll: true });
    else input.current?.focus({ preventScroll: true });
  }
  return (
    <div className="ed-bar">
      <h1 tabIndex={-1}>{title}</h1>
      {section !== "news" && (
        <div className="ed-tags" role="group" aria-label="按分类浏览">
          {["", ...tags].map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={view.tag === tag}
              onClick={() => update({ tag })}
            >
              {tag || "全部"}
              {view.tag === tag && <ActiveMarker group={"filter-" + section} />}
            </button>
          ))}
        </div>
      )}
      {base && (
        <Link className="ed-test-short" to="/ability">
          AI 能力测试 <ArrowRight size={15} />
        </Link>
      )}
      <button
        type="button"
        className="ed-icon ed-search-toggle"
        ref={toggle}
        aria-expanded={expanded}
        aria-controls={searchId}
        aria-label={
          expanded ? (view.q ? "清除并关闭搜索" : "关闭搜索") : search
        }
        onClick={() => {
          if (expanded) return closeSearch();
          setSearchOpen(true);
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        {expanded ? <X size={20} /> : <Search size={21} />}
      </button>
      <div
        className={"ed-search" + (expanded ? " is-open" : "")}
        role="search"
        id={searchId}
      >
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          ref={input}
          aria-label={section === "gear" ? placeholder : "搜索标题、摘要或作者"}
          value={view.q}
          maxLength={100}
          placeholder={placeholder}
          enterKeyHint="search"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              closeSearch();
            }
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onChange={(e) => update({ q: e.target.value })}
        />
        {view.q && (
          <button
            type="button"
            className="ed-erase"
            aria-label="清空搜索"
            onClick={() => {
              setSearchOpen(true);
              update({ q: "" });
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {section === "news" ? (
        <button
          type="button"
          className="ed-icon"
          aria-label={switchLayout}
          title={switchLayout}
          onClick={() => update({ list: !view.list })}
        >
          {view.list ? <LayoutGrid size={17} /> : <List size={19} />}
        </button>
      ) : (
        <DisplayTools
          section={section}
          displayOption={displayOption}
          update={update}
          view={view}
        />
      )}
      {section === "gear" ? (
        action
      ) : (
        <Link className="ap-primary" to={"/write/" + section}>
          <PenLine size={16} />
          {base ? "发帖" : <span className="max-[460px]:sr-only">写资讯</span>}
        </Link>
      )}
    </div>
  );
}
