import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { ApiError } from "../../shared/api/api";
import {
  type AgentClient,
  type AgentReceipt,
  type FreezeTarget,
  freezeAgent,
  issueAgent,
  revokeAgent,
} from "../../shared/api/operations";
import {
  GrantEditor,
  GrantPreview,
  grantSettings,
  initialSettings,
  permissionText,
  validSettings,
} from "./AgentGrant";
import { useDesk, When } from "./desk";
import { useVerificationCode, VerificationCode } from "./VerificationCode";

export type AgentAction =
  | { kind: "issue"; client?: AgentClient }
  | { kind: "revoke"; client: AgentClient }
  | { kind: "freeze"; scope: "all"; frozen: boolean; client?: never }
  | {
      kind: "freeze";
      scope: "client" | "profile";
      frozen: boolean;
      client: AgentClient;
    };

const scopeLabel = { client: "客户端", profile: "站内身份", all: "全部 Agent" };

export function AgentDialog({
  action,
  close,
}: {
  action: AgentAction;
  close: (result?: string) => void;
}) {
  const { userId, denied } = useDesk();
  const { client } = action;
  const issue = action.kind === "issue";
  const freeze = action.kind === "freeze";
  const danger = action.kind === "revoke" || (freeze && action.frozen);
  const verb = freeze
    ? action.frozen
      ? "冻结"
      : "解冻"
    : issue
      ? "授权"
      : "撤销";
  const title = freeze
    ? verb + scopeLabel[action.scope]
    : !issue
      ? "撤销授权"
      : client
        ? "接替授权"
        : "新建授权";
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, update] = useState(() =>
    initialSettings(client?.role ?? "writer"),
  );
  const [preview, setPreview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [freezeReason, setFreezeReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [receipt, setReceipt] = useState<AgentReceipt>();
  const control = useVerificationCode();
  const { verification, validCode, takeCode } = control;
  const verify =
    !window.__AIDAPASS_DEMO__ &&
    !uncertain &&
    (issue ? preview : freeze && !action.frozen);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      element.close();
    };
  }, []);
  useEffect(() => {
    if (error && !busy && verification.current) {
      const element = dialog.current!;
      element.scrollTop = element.scrollHeight;
      verification.current.focus();
    }
  }, [error, busy]);
  function showPreview(next: boolean) {
    takeCode();
    setPreview(next);
    setError("");
    dialog.current?.scrollTo({ top: 0 });
    heading.current?.focus();
  }
  function cancel() {
    if (busy) return;
    takeCode();
    if (receipt) close("已授权给“" + receipt.client.name + "”。");
    else if (uncertain) close("请核对最新的授权记录。");
    else close();
  }
  const disabled =
    busy ||
    uncertain ||
    (freeze && !freezeReason.trim()) ||
    (issue && !validSettings(settings)) ||
    (verify && !validCode);
  async function submit() {
    if (disabled) return;
    if (issue && !preview) {
      showPreview(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (action.kind === "revoke") {
        await revokeAgent(userId, action.client.id);
        close("已撤销“" + action.client.name + "”的授权。");
      } else if (action.kind === "freeze") {
        const target: FreezeTarget =
          action.scope === "all"
            ? { scope: "all" }
            : {
                scope: action.scope,
                targetId:
                  action.scope === "client"
                    ? action.client.id
                    : action.client.profileId,
              };
        await freezeAgent(
          userId,
          target,
          action.frozen,
          freezeReason,
          takeCode(),
        );
        close("已" + title + "。原凭证已失效。");
      } else {
        const issued = await issueAgent(
          userId,
          grantSettings(settings, client?.profileId),
          takeCode(),
        );
        setReceipt(issued);
      }
    } catch (e) {
      denied(e as Error);
      // A lost response can mean a grant exists with an unrecoverable secret.
      if (!(e instanceof ApiError) || e.status >= 500) {
        setUncertain(true);
        setError(
          issue
            ? "授权结果未确认，请关闭后核对授权记录。如已签发但未收到凭证，请先撤销，再接替授权。"
            : verb + "结果未确认，请关闭后核对授权状态。",
        );
      } else {
        setUncertain(e.status === 409 || e.status === 404);
        setError(verify ? e.message.replace(/\d{6}/g, "******") : e.message);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="op-dialog op-agent-dialog"
      aria-labelledby="op-agent-title"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      {receipt ? (
        <Credential receipt={receipt} close={cancel} />
      ) : (
        <form
          method="post"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 id="op-agent-title" tabIndex={-1} ref={heading}>
            {preview ? "核对授权范围" : title}
          </h2>
          {preview ? (
            <GrantPreview value={settings} client={client} />
          ) : (
            <>
              {client && (
                <>
                  <p className="op-target">
                    {client.name} ·{" "}
                    {client.role === "writer" ? "采编" : "AI 辅审"}
                  </p>
                  <p className="op-meta">客户端 ID　{client.id}</p>
                  <p className="op-meta">站内身份　{client.nickname}</p>
                  <p className="op-meta">站内身份 ID　{client.profileId}</p>
                  {issue && (
                    <p className="op-help op-held">
                      {client.role === "writer"
                        ? "新客户端将沿用原署名，接管该身份的全部稿件、历史和素材。请重新选择操作权限。"
                        : "新客户端将沿用原辅审身份。请重新指派稿件和选择操作权限。"}
                    </p>
                  )}
                </>
              )}
              {issue && (
                <GrantEditor
                  value={settings}
                  update={update}
                  handover={!!client}
                  busy={busy}
                />
              )}
              {freeze && (
                <p className="op-help op-held">
                  {action.frozen
                    ? "将立即撤销" +
                      (action.scope === "profile"
                        ? "该身份下的全部"
                        : action.scope === "all"
                          ? "所有 Agent 的"
                          : "该客户端的") +
                      "凭证，关联待审稿暂停发布。已发布稿件仍可见。"
                    : "解冻不会恢复已撤销的凭证。请核查受影响的稿件，再重新授权。"}
                </p>
              )}
              {action.kind === "revoke" && (
                <p className="op-help">
                  凭证立即失效，已发布的稿件仍公开，待审稿保留。如怀疑泄露，请使用冻结。
                </p>
              )}
              {freeze && (
                <label>
                  {verb}原因
                  <textarea
                    rows={2}
                    maxLength={500}
                    required
                    disabled={busy}
                    value={freezeReason}
                    onChange={(e) => setFreezeReason(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          {verify && <VerificationCode control={control} busy={busy} />}
          {error && (
            <p role="alert" className="op-error">
              {error}
            </p>
          )}
          <div className="op-buttons">
            <button
              type="button"
              className="op-button"
              disabled={busy}
              onClick={cancel}
            >
              {uncertain ? "关闭并刷新" : "取消"}
            </button>
            {preview && !uncertain && (
              <button
                type="button"
                className="op-button"
                disabled={busy}
                onClick={() => showPreview(false)}
              >
                返回修改
              </button>
            )}
            {!uncertain && (
              <button
                className={"op-button " + (danger ? "op-danger" : "op-primary")}
                disabled={disabled}
              >
                {busy
                  ? "保存中…"
                  : issue && !preview
                    ? "预览授权"
                    : "确认" + verb}
              </button>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}

function Credential({
  receipt: { client, token },
  close,
}: {
  receipt: AgentReceipt;
  close: () => void;
}) {
  const [message, setMessage] = useState("");
  const copyButton = useRef<HTMLButtonElement>(null);
  const secret = useRef<HTMLElement>(null);
  useEffect(() => {
    copyButton.current?.focus();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setMessage("凭证已复制。");
    } catch {
      if (secret.current)
        window.getSelection()?.selectAllChildren(secret.current);
      setMessage("浏览器未允许复制，请手动复制凭证。");
    }
  }
  return (
    <>
      <h2 id="op-agent-title">授权凭证</h2>
      <p className="op-target">
        {client.name} · {permissionText(client.actions)}
      </p>
      <p className="op-meta">
        有效期至 <When value={client.expiresAt} />
      </p>
      <p className="op-reason">
        凭证只显示一次。请交由客户端的密钥管理器保存，勿填入对话。调用前须换取最长
        15 分钟有效的访问令牌。
      </p>
      <code ref={secret} dir="ltr">
        {token}
      </code>
      {message && <p role="status">{message}</p>}
      <div className="op-buttons">
        <button className="op-button" onClick={close}>
          关闭
        </button>
        <button
          ref={copyButton}
          className="op-button op-primary"
          onClick={copy}
        >
          <Copy size={16} />
          复制凭证
        </button>
      </div>
    </>
  );
}
