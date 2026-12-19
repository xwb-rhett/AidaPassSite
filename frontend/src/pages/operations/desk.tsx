import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from "lucide-react";
import {
  type Decision,
  type Operator,
  readOperation,
  pageSize,
} from "../../shared/api/operations";
import type { ArticleRole } from "@aidapass/shared/articlePolicy";

export const roles: Record<ArticleRole, string> = {
  author: "普通作者",
  creator: "认证创作者",
  reviewer: "审核员",
  admin: "管理员",
  "agent-writer": "写稿 Agent",
  "agent-reviewer": "辅审 Agent",
};
export const actions = {
  approve: "通过",
  reject: "退回",
  take_down: "下架",
  restore: "恢复发布",
  set_role: "调整角色",
  show_samples: "显示样稿",
  hide_samples: "隐藏样稿",
};

export const DeskContext = createContext<{
  userId: string;
  operator: Operator;
  revision: number;
  reload: () => void;
  denied: (error: Error) => void;
  decide: (action: Decision) => void;
  historyFor: (target: { id: string; title: string }) => void;
}>(null!);
export const useDesk = () => useContext(DeskContext);

// Keep a form mounted during refresh only for the same record and operator.
export function useResource<T>(
  path: string,
  keepOnRefresh = false,
  pollWhile?: (data: T) => boolean,
): { data?: T; error?: Error } {
  const { userId, revision, denied } = useDesk();
  const [result, setResult] = useState<{
    path: string;
    revision: number;
    data?: T;
    error?: Error;
  }>();
  useEffect(() => {
    let timer: number | undefined;
    let cancel: () => void;
    function read() {
      cancel = readOperation<T>(
        userId,
        path,
        (data) => {
          setResult({ path, revision, data });
          if (pollWhile?.(data)) timer = window.setTimeout(read, 3000);
        },
        (error) => {
          denied(error);
          setResult({ path, revision, error });
        },
      );
    }
    read();
    return () => {
      cancel();
      window.clearTimeout(timer);
    };
  }, [userId, path, revision, denied, pollWhile]);
  return result?.path === path &&
    ((keepOnRefresh && result.data) || result.revision === revision)
    ? result
    : {};
}

export function Pending({ error }: { error?: Error }) {
  const { reload } = useDesk();
  return error ? (
    <div className="op-empty" role="alert">
      <p>{error.message}</p>
      <button className="op-button" onClick={reload}>
        <RefreshCw size={16} />
        重新加载
      </button>
    </div>
  ) : (
    <div className="op-empty" role="status">
      正在加载…
    </div>
  );
}

export function Toolbar({ label, total }: { label: string; total?: number }) {
  const { reload } = useDesk();
  return (
    <div className="op-toolbar">
      <h2>
        {label}
        {total !== undefined && <span>{total}</span>}
      </h2>
      <button
        className="op-icon"
        title="刷新列表"
        aria-label="刷新列表"
        onClick={reload}
      >
        <RefreshCw size={17} />
      </button>
    </div>
  );
}

export function SearchBox({
  label,
  search,
  initialQuery = "",
}: {
  label: string;
  search: (q: string) => void;
  initialQuery?: string;
}) {
  const [text, setText] = useState(initialQuery);
  const applied = useRef(initialQuery);
  const apply = (value: string) => {
    applied.current = value.trim();
    search(applied.current);
  };
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (text.trim() !== applied.current) apply(text);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, search]);
  return (
    <form
      className="op-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        apply(text);
      }}
    >
      <button title="搜索" aria-label="搜索">
        <Search size={17} />
      </button>
      <input
        aria-label={label}
        placeholder={label}
        maxLength={80}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText("");
            apply("");
          }}
          aria-label="清除搜索"
        >
          <X size={16} />
        </button>
      )}
    </form>
  );
}

export function Pager({
  total,
  offset,
  change,
}: {
  total: number;
  offset: number;
  change: (offset: number) => void;
}) {
  if (!offset && total <= pageSize) return null;
  return (
    <div className="op-pager">
      <button
        className="op-icon"
        aria-label="上一页"
        disabled={!offset}
        onClick={() => change(Math.max(0, offset - pageSize))}
      >
        <ChevronLeft size={18} />
      </button>
      <span>
        {1 + offset / pageSize} / {Math.max(1, Math.ceil(total / pageSize))}
      </span>
      <button
        className="op-icon"
        aria-label="下一页"
        disabled={offset + pageSize >= total}
        onClick={() => change(offset + pageSize)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

const date = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function When({
  value,
  short = false,
}: {
  value: string;
  short?: boolean;
}) {
  const formatted = date.format(new Date(value));
  return (
    <time title={formatted} dateTime={value}>
      {short ? formatted.slice(5) : formatted}
    </time>
  );
}
