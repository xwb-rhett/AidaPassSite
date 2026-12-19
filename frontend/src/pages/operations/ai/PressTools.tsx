import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  imageProviders,
  updateTools,
  type ToolConfig,
} from "../../../shared/api/ai";
import { accountChanged, rejectedSession } from "../../../shared/auth/session";
import { useVerificationCode, VerificationCode } from "../VerificationCode";
import { useAction } from "./useAction";

const planConsole =
  "https://ark.volcengine.com/region:cn-beijing/openManagement?LLM=%7B%7D&OpenModelVisible=false&advancedActiveKey=";

function useSecret() {
  const input = useRef<HTMLInputElement>(null);
  const [remove, mark] = useState(false);
  const [changed, setChanged] = useState(false);
  function take() {
    const key = input.current?.value;
    if (input.current) input.current.value = "";
    setChanged(false);
    return remove ? null : key || undefined;
  }
  function clear() {
    take();
    mark(false);
  }
  useEffect(() => {
    const changedAccount = (e: StorageEvent) => {
      if (e.key === accountChanged) clear();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener(rejectedSession, clear);
    window.addEventListener("storage", changedAccount);
    return () => {
      window.removeEventListener("pagehide", clear);
      window.removeEventListener(rejectedSession, clear);
      window.removeEventListener("storage", changedAccount);
    };
  }, []);
  return {
    take,
    clear,
    changed: changed || remove,
    field(label: string, saved: boolean, required = false) {
      const id = label.replaceAll(" ", "-") + "-secret";
      return (
        <div className="ai-stack">
          <div className="op-toolbar">
            <label htmlFor={id}>{label} API Key</label>
            {saved && (
              <button
                type="button"
                className="op-link op-warn"
                onClick={() => {
                  take();
                  mark(!remove);
                }}
              >
                {remove ? "撤销移除" : "移除 " + label + " Key"}
              </button>
            )}
          </div>
          {remove ? (
            <p className="op-held">
              保存后将移除 {label} Key，所有使用它的岗位都会受影响。
            </p>
          ) : (
            <input
              key={label}
              id={id}
              ref={input}
              type="password"
              required={required}
              autoComplete="new-password"
              spellCheck={false}
              autoCapitalize="none"
              minLength={8}
              maxLength={512}
              pattern="[!-~]{8,512}"
              title="输入 8–512 个半角可见字符，不含空格"
              placeholder={
                saved ? "已保存，留空保留原密钥" : "粘贴 " + label + " API Key"
              }
              onChange={(e) => setChanged(!!e.target.value)}
            />
          )}
        </div>
      );
    },
  };
}

export function PressTools({
  config,
  ready,
}: {
  config: ToolConfig;
  ready: (config: ToolConfig) => void;
}) {
  const search = useSecret(),
    images = useSecret();
  const [provider, select] = useState<ToolConfig["imageProvider"]>(
    config.images ? config.imageProvider : "seedream",
  );
  const { name, model } = imageProviders[provider];
  const switching = config.images && provider !== config.imageProvider;
  const [limit, setLimit] = useState(String(config.imageLimit));
  const control = useVerificationCode();
  const { busy, error, setError, perform } = useAction();
  if (window.__AIDAPASS_DEMO__)
    return (
      <p className="op-help">
        演示环境不接收采编工具密钥，也不会访问站外服务。
      </p>
    );
  if (window.isSecureContext === false)
    return (
      <p role="alert" className="op-error">
        请通过 HTTPS 或本机管理员站配置采编工具。
      </p>
    );
  return (
    <form
      className="ai-columns ai-job-form"
      method="post"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const code = control.takeCode();
        if (!code || busy) return;
        const imageKey = images.take();
        const input = {
          searchKey: search.take(),
          imageKey,
          imageProvider: imageKey ? provider : undefined,
          imageLimit: Number(limit),
        };
        void perform((user) => updateTools(user, config, input, code), ready);
      }}
    >
      <fieldset className="ai-stack" disabled={busy}>
        <h3>联网检索与网页读取</h3>
        {search.field("Tavily", config.search)}
        <p className="op-help">
          前线岗位开启「联网成稿」后，Tavily 会收到搜索词和待查网页地址。
        </p>
        <h3>文章配图</h3>
        <p className="op-help">
          Wikimedia Commons
          可按图片关键词查找素材，无需密钥。送审前请核对来源、署名和许可。
        </p>
        <label>
          生图服务商
          <select
            value={provider}
            onChange={(e) => {
              images.clear();
              setError("");
              select(e.target.value as ToolConfig["imageProvider"]);
            }}
          >
            {Object.entries(imageProviders).map(([id, item]) => (
              <option key={id} value={id}>
                {item.name} · {item.model}
              </option>
            ))}
          </select>
        </label>
        {switching && (
          <p className="op-held" role="status">
            请填写新的 {name} API Key。保存后将替换已存的{" "}
            {imageProviders[config.imageProvider].name}{" "}
            Key，所有生图岗位都会改用 {model}。
          </p>
        )}
        {images.field(
          provider === "seedream" ? "Agent Plan 专属" : name,
          config.images && !switching,
          switching,
        )}
        {provider === "seedream" && (
          <>
            <div className="op-buttons">
              {Object.entries({
                agentPlan: "个人版",
                agentEnterprise: "企业版",
              }).map(([plan, label]) => (
                <a
                  className="op-link op-column ai-link"
                  key={plan}
                  href={planConsole + plan}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  获取{label} Key <ArrowUpRight size={16} aria-hidden />
                </a>
              ))}
            </div>
            <p className="op-help">
              仅使用 Agent Plan 订阅专属接口，不支持普通方舟或 Coding Plan
              Key。本站不会切换到按量接口。为避免额外扣费，请在方舟关闭「超额后付费」。
            </p>
          </>
        )}
        <p className="op-help">
          在前线岗位的「配图方式」选择「AI 生图」，即可设置画风和提示词。
          {name} 生成的 16:9 横图会标注为 AI 生成示意图。
        </p>
      </fieldset>
      <fieldset className="ai-stack" disabled={busy}>
        <h3>用量与验证</h3>
        <div className="op-grant">
          <label>
            每日生图上限（张）
            <input
              type="number"
              min={0}
              max={50}
              required
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
          <p className="op-help ai-tool-usage">
            今日已用 {config.imageUsed} / {config.imageLimit} 张<br />
            {Number(limit) === 0
              ? "当前停用生图，填 1–50 张可启用"
              : "设为 0 可停用生图"}
          </p>
        </div>
        <p className="op-help">
          各岗位共用工具配置，生图与文本模型的 Key
          独立保存。保存时只加密存储，不调用付费接口。实际检索、生成可能产生费用。
        </p>
        <VerificationCode control={control} busy={busy} />
        {error && (
          <p className="op-error" role="alert">
            {error}
          </p>
        )}
        <div className="op-buttons">
          <button
            className="op-button op-primary"
            disabled={
              !control.validCode ||
              (switching && !images.changed) ||
              (!search.changed &&
                !images.changed &&
                Number(limit) === config.imageLimit)
            }
          >
            {busy ? "正在保存…" : "保存采编工具"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
