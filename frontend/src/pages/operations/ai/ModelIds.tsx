import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../../shared/api/api";
import {
  getModelIds,
  type ModelConfig,
  type ModelIds,
} from "../../../shared/api/ai";
import { useDesk } from "../desk";

export function useModelIds() {
  const { userId, denied, reload } = useDesk();
  const request = useRef<AbortController>(null);
  const [result, setResult] = useState<
    ModelIds | "loading" | { error: string }
  >();
  const clear = useCallback(() => {
    request.current?.abort();
    setResult(undefined);
  }, []);
  useEffect(() => () => request.current?.abort(), []);

  async function load(
    config: ModelConfig,
    provider: ModelConfig["providers"][number],
    demo: boolean,
    key?: string,
  ) {
    clear();
    if (demo)
      return setResult({ ids: [provider.suggestedModel], truncated: false });
    const controller = new AbortController();
    request.current = controller;
    setResult("loading");
    try {
      const data = await getModelIds(
        userId,
        config,
        provider.id,
        key,
        controller.signal,
      );
      if (!controller.signal.aborted) setResult(data);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = (error as Error).message;
      const safeMessage =
        key && message.includes(key)
          ? "无法获取列表，请核对 API Key。"
          : message;
      if (error instanceof ApiError) {
        denied(new ApiError(error.status, safeMessage));
        if (error.status === 409) reload();
      }
      setResult({ error: safeMessage });
    }
  }
  return { result, clear, load };
}

export function ModelResults({
  result: { ids, truncated },
  choose,
}: {
  result: ModelIds;
  choose: (id?: string) => void;
}) {
  const listId = useId();
  const [search, setSearch] = useState("");
  const [index, setIndex] = useState(0);
  const panel = useRef<HTMLDetailsElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const query = search.trim().toLowerCase();
  const matches = ids.filter((id) => id.toLowerCase().includes(query));
  const current = matches[index];

  useEffect(() => {
    if (panel.current) panel.current.open = true;
    setSearch("");
    setIndex(0);
  }, [ids]);

  function filter(value: string) {
    setSearch(value);
    setIndex(0);
    list.current!.scrollTop = 0;
  }

  function select(id?: string) {
    panel.current!.open = false;
    filter("");
    choose(id);
  }
  if (!ids.length)
    return (
      <p role="status" className="op-help">
        没有查到模型，请手动填写模型 ID。
      </p>
    );
  return (
    <details open ref={panel} className="ai-model-results">
      <summary>
        <span role="status">
          {truncated
            ? "仅显示前 " + ids.length + " 个模型"
            : "找到 " + ids.length + " 个模型"}
          {query && "，匹配 " + matches.length + " 个"}
        </span>
      </summary>
      <input
        type="search"
        role="combobox"
        aria-label="搜索模型 ID"
        placeholder="搜索模型 ID"
        aria-autocomplete="list"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={current ? listId + "-" + index : undefined}
        value={search}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => filter(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            if (current) select(current);
          } else if (event.key === "Escape") {
            event.preventDefault();
            select();
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const next = index + (event.key === "ArrowUp" ? -1 : 1);
            if (matches[next]) {
              setIndex(next);
              list.current!.children[next].scrollIntoView({ block: "nearest" });
            }
          }
        }}
      />
      <div ref={list} id={listId} role="listbox" aria-label="模型列表">
        {matches.map((id, i) => (
          <div
            key={id}
            role="option"
            id={listId + "-" + i}
            aria-selected={index === i}
            onClick={() => select(id)}
          >
            {id}
          </div>
        ))}
      </div>
      {!matches.length && (
        <p role="status" className="op-help">
          没有匹配的模型，可直接手填。
        </p>
      )}
    </details>
  );
}
