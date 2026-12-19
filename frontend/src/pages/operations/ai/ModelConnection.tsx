import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  modelDiscovery,
  modelNamePattern,
  modelProviders,
} from "@aidapass/shared/modelProviders";
import {
  canReuseKey,
  updateModel,
  type ModelConfig,
} from "../../../shared/api/ai";
import { accountChanged, rejectedSession } from "../../../shared/auth/session";
import { useVerificationCode, VerificationCode } from "../VerificationCode";
import { ModelResults, useModelIds } from "./ModelIds";
import { useAction } from "./useAction";

// Only the bundled catalog can direct an operator to a key management page.
const catalog = new Map(modelProviders.map((p) => [p.id, p]));
const unlistedGroup = "其他服务商";
const groups = [...new Set(modelProviders.map((p) => p.group)), unlistedGroup];

function providerChoices(providers: ModelConfig["providers"]) {
  const mock = providers.find((p) => p.id === "mock");
  return (
    <>
      {mock && <option value={mock.id}>{mock.label}</option>}
      {groups.map((group) => {
        const items = providers.filter(
          (p) =>
            p.id !== "mock" &&
            (catalog.get(p.id)?.group ?? unlistedGroup) === group,
        );
        return items.length ? (
          <optgroup key={group} label={group}>
            {items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </>
  );
}

type Props = {
  config: ModelConfig;
  ready: (message?: string) => void;
  disconnected: () => void;
};

export function ModelConnection(props: Props) {
  const { config, ready } = props;
  const demo = !!window.__AIDAPASS_DEMO__ || config.source === "demo";
  const [remove, setRemove] = useState(false);
  const managed = config.source === "environment";
  const current = config.providers.find((p) => p.id === config.provider);
  if (!demo && !managed && window.isSecureContext === false)
    return (
      <p role="alert">
        请通过主站 HTTPS 地址打开运营后台，再接入模型 API Key。
      </p>
    );
  if (!demo && managed)
    return (
      <div className="ai-columns">
        <div className="ai-stack">
          <h3>当前模型</h3>
          <dl className="op-terms">
            {current && (
              <>
                <dt>服务商</dt>
                <dd>{current.label}</dd>
              </>
            )}
            <dt>模型 ID</dt>
            <dd>{config.name}</dd>
            <dt>API Key</dt>
            <dd>由服务器管理</dd>
            <dt>每日调用上限</dt>
            <dd>{config.dailyLimit} 次</dd>
          </dl>
          <p className="op-help">
            模型已由服务器指定。如需更换，请联系部署人员更新模型配置。
          </p>
        </div>
        <div className="op-buttons">
          <button className="op-button op-primary" onClick={() => ready()}>
            进入岗位管理
          </button>
        </div>
      </div>
    );
  return (
    <ModelForm
      key={remove ? "disconnect" : "connect"}
      {...props}
      demo={demo}
      remove={remove}
      setRemove={setRemove}
    />
  );
}

function ModelForm({
  config,
  demo,
  remove,
  setRemove,
  ready,
  disconnected,
}: Props & {
  demo: boolean;
  remove: boolean;
  setRemove: (remove: boolean) => void;
}) {
  const { busy, error, setError, perform } = useAction();
  const control = useVerificationCode();
  const keyInput = useRef<HTMLInputElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const { result, clear, load } = useModelIds();
  const saved = !demo && config.source === "saved";
  const [id, select] = useState(config.provider);
  const providers = config.providers.filter((p) => demo || p.id !== "mock");
  const provider = providers.find((p) => p.id === id) ?? providers[0];
  const help = catalog.get(provider?.id);
  const reuse = canReuseKey(config, provider?.id);
  const mode = help && modelDiscovery[provider.id];

  useEffect(() => {
    const clearKey = () => {
      if (keyInput.current) keyInput.current.value = "";
      clear();
    };
    const changed = (event: StorageEvent) => {
      if (event.key === accountChanged) clearKey();
    };
    window.addEventListener("pagehide", clearKey);
    window.addEventListener(rejectedSession, clearKey);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("pagehide", clearKey);
      window.removeEventListener(rejectedSession, clearKey);
      window.removeEventListener("storage", changed);
    };
  }, [clear]);

  function fetchIds() {
    setError("");
    const useKey = !demo && mode === "key";
    if (useKey && !keyInput.current!.reportValidity()) return;
    void load(
      config,
      provider,
      demo,
      useKey ? keyInput.current!.value : undefined,
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demo) return ready("模拟接入成功，未调用外部模型。");
    const form = event.currentTarget;
    const code = control.takeCode();
    if (!code) return;
    clear();
    const connection = remove
      ? null
      : {
          provider: provider.id,
          name: String(new FormData(form).get("model")),
          key: keyInput.current!.value,
        };
    if (keyInput.current) keyInput.current.value = "";
    void perform(
      (userId) => updateModel(userId, config, code, connection),
      () => {
        if (!form.isConnected) return;
        if (remove) disconnected();
        else ready("模型连接成功，API Key 已加密保存。");
      },
    );
  }

  if (!remove && !provider)
    return <p role="alert">暂无可用服务商，请联系站点维护人员。</p>;

  return (
    <div className="ai-columns">
      <form
        method="post"
        autoComplete="off"
        className="ai-stack"
        onSubmit={submit}
      >
        {remove ? (
          <>
            <h3>断开 {config.name}？</h3>
            <p>
              将删除本站保存的 API
              Key，岗位运行、试写和生成稿件将不可用。重新接入后，已启用的定时岗位会继续执行。
            </p>
          </>
        ) : (
          <>
            <h3>{saved ? "更换模型或 API Key" : "接入模型 API Key"}</h3>
            {demo && <p className="ai-demo">隔离演示环境，不接收真实密钥。</p>}
            <label>
              模型服务商
              <select
                disabled={busy}
                value={provider.id}
                onChange={(e) => {
                  clear();
                  setError("");
                  select(e.currentTarget.value);
                }}
              >
                {providerChoices(providers)}
              </select>
            </label>
            <label>
              API Key
              <input
                key={provider.id}
                type="password"
                ref={keyInput}
                autoComplete="off"
                disabled={busy || demo}
                required={!reuse}
                onChange={clear}
                minLength={8}
                maxLength={512}
                pattern="[\x21-\x7e]{8,512}"
                title="请输入 8–512 个半角可见字符，不含空格"
                placeholder={
                  demo
                    ? "已禁用密钥输入"
                    : reuse
                      ? "留空使用已保存的 API Key"
                      : "粘贴 " + provider.label + " 的 API Key"
                }
              />
            </label>
            {reuse && (
              <p className="op-help">
                留空沿用当前密钥。填写新密钥后，测试成功才会替换。
              </p>
            )}
            {mode || demo ? (
              <div className="ai-model-lookup">
                <button
                  type="button"
                  className="op-button"
                  disabled={busy || result === "loading"}
                  onClick={fetchIds}
                >
                  {demo
                    ? "查看演示模型"
                    : result === "loading"
                      ? "正在获取…"
                      : "获取模型列表"}
                </button>
                <p className="op-help">
                  {demo
                    ? "仅用于演示，不访问服务商。"
                    : mode === "public"
                      ? "查询公开目录，不发送 API Key。"
                      : "用该密钥查询，不保存更改。"}
                </p>
              </div>
            ) : (
              <p className="op-help">暂不支持自动查询，请手动填写模型 ID。</p>
            )}
            {result &&
              result !== "loading" &&
              ("error" in result ? (
                <p role="alert" className="op-error">
                  {result.error}
                </p>
              ) : (
                <>
                  <ModelResults
                    result={result}
                    choose={(id) => {
                      const field = modelInput.current!;
                      if (id) field.value = id;
                      field.focus();
                    }}
                  />
                  {!demo && result.ids.length > 0 && (
                    <p className="op-help">
                      列表仅供参考，实际调用权限以测试结果为准。
                    </p>
                  )}
                </>
              ))}
            <label>
              模型 ID
              <input
                key={provider.id}
                ref={modelInput}
                name="model"
                defaultValue={
                  demo
                    ? provider.suggestedModel
                    : reuse && config.name
                      ? config.name
                      : ""
                }
                placeholder={mode ? "从模型列表选择或手动填写" : "填写模型 ID"}
                pattern={modelNamePattern}
                title="请填写服务商提供的模型 ID，请勿粘贴 API Key"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                required
                maxLength={100}
                disabled={busy || demo}
              />
            </label>
            {!demo && (
              <p className="op-help">
                仅在服务器加密保存，不再显示原文。测试会发送一条短消息，可能产生费用。
              </p>
            )}
          </>
        )}
        {!demo && <VerificationCode busy={busy} control={control} />}
        {error && (
          <p className="op-error" role="alert">
            {error}
          </p>
        )}
        <div className="op-buttons">
          {remove && (
            <button
              type="button"
              disabled={busy}
              className="op-button"
              onClick={() => setRemove(false)}
            >
              取消
            </button>
          )}
          <button
            className={"op-button " + (remove ? "op-danger" : "op-primary")}
            disabled={busy || (!demo && !control.validCode)}
          >
            {remove
              ? busy
                ? "正在断开…"
                : "确认断开"
              : demo
                ? "模拟接入"
                : busy
                  ? "正在测试连接…"
                  : "测试并保存"}
          </button>
        </div>
      </form>
      {!remove && (
        <aside className="ai-stack">
          {saved && (
            <div className="ai-stack ai-current-model">
              <h3 className="op-status">API Key 已加密保存</h3>
              <p>
                当前使用 {config.name}，可直接进入岗位管理，无需重新填写密钥。
              </p>
              <div className="op-toolbar">
                <button
                  className="op-button op-primary"
                  disabled={busy}
                  onClick={() => ready()}
                >
                  进入岗位管理
                </button>
                <button
                  className="op-link op-warn"
                  disabled={busy}
                  onClick={() => setRemove(true)}
                >
                  断开连接
                </button>
              </div>
            </div>
          )}
          <div className="ai-stack ai-model-help">
            <h3>{demo ? "如何接入真实模型？" : "在哪里获取 API Key？"}</h3>
            {demo ? (
              <p>
                用管理员账号登录主站运营后台（/operations），打开「AI 运营中心 →
                模型接入」。演示站不会保存密钥或请求外部模型。
              </p>
            ) : (
              <>
                <p>
                  {help?.hint ??
                    "在服务商控制台创建密钥，确认它有权调用所选模型。"}
                </p>
                {help?.keyPage && (
                  <a
                    className="op-link op-column ai-link"
                    href={help.keyPage}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    前往 {provider.label} 创建 API Key
                    <ArrowUpRight size={16} aria-hidden />
                  </a>
                )}
                <div>
                  <p className="op-help">请求地址</p>
                  <code>{provider.url}</code>
                </div>
              </>
            )}
            <p className="op-help">
              各岗位共用本站模型，更换后下次运行生效。前线写稿需单独授权，稿件仍需人工终审。
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}
