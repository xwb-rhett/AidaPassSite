import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/api";
import {
  type Decision,
  type EditableRole,
  operationRequest,
} from "../../shared/api/operations";
import { actions, roles, useDesk } from "./desk";
import { useVerificationCode, VerificationCode } from "./VerificationCode";

const prompts = {
  approve: "通过后立即公开此版本。",
  reject: "退回理由会告知作者。已有的公开版本继续保留。",
  take_down: "文章和评论将不再公开，未完成的审核会暂停。",
  restore: "恢复下架前的公开内容，未通过审核的修改仍需审核。",
  set_role: "新权限在该用户下次请求时生效。",
};
const results = {
  approve: "审核通过，文章已发布",
  reject: "已退回给作者",
  take_down: "文章已下架",
  restore: "文章已恢复发布",
  set_role: "账号角色已更新",
};

export function decisionConflict(
  action: Decision["action"],
  status: number,
  message: string,
) {
  const fallback = "内容或权限已变更，本次操作未生效。请重新核对。";
  // A review can also be blocked by a freeze or a missing submission check.
  // Refresh the queue, but keep the server's instructions for the reviewer.
  const review = action === "approve" || action === "reject";
  return review && status === 409 ? fallback + message.trim() : fallback;
}

export function DecisionDialog({
  decision,
  close,
  finish,
}: {
  decision: Decision;
  close: () => void;
  finish: (message: string, stale?: boolean) => void;
}) {
  const { userId, denied, operator } = useDesk();
  const { action, target } = decision;
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [role, setRole] = useState<EditableRole>();
  const control = useVerificationCode();
  const changesAdmin =
    action === "set_role" && (target.role === "admin" || role === "admin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const danger = action === "take_down" || action === "reject";
  const disabled =
    busy ||
    (action !== "set_role" && action !== "approve" && !reason.trim()) ||
    (changesAdmin && (!operator.owner || !control.validCode)) ||
    (action === "set_role" && !role);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  async function save() {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      await operationRequest(
        userId,
        decision,
        reason,
        role,
        changesAdmin ? control.takeCode() : undefined,
      );
      finish(results[action]);
    } catch (err) {
      denied(err as Error);
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.status === 404)
      ) {
        finish(decisionConflict(action, err.status, err.message), true);
        return;
      }
      const message = (err as Error).message;
      setError(changesAdmin ? message.replace(/\d{6}/g, "******") : message);
      setBusy(false);
    }
  }
  return (
    <dialog
      className="op-dialog"
      ref={dialog}
      aria-labelledby="op-confirm"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        method="post"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 id="op-confirm">{actions[action]}</h2>
        <p className="op-target">
          {action === "set_role"
            ? target.nickname + " · " + roles[target.role]
            : target.title}
        </p>
        <p className="op-meta">
          {target.id} <span>v{target.version}</span>
        </p>
        {action === "set_role" ? (
          <label>
            新角色
            <select
              required
              value={role || ""}
              onChange={(e) => {
                setRole(e.target.value as EditableRole);
                control.takeCode();
                setError("");
              }}
              disabled={busy}
            >
              <option disabled value="">
                选择新角色
              </option>
              {(["author", "creator", "reviewer", "admin"] as const)
                .filter(
                  (r) => r !== target.role && (r !== "admin" || operator.owner),
                )
                .map((r) => (
                  <option key={r} value={r}>
                    {roles[r]}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label>
            {action === "approve"
              ? "审核意见（选填）"
              : actions[action] + "理由"}
            <textarea
              rows={3}
              maxLength={500}
              required={action !== "approve"}
              disabled={busy}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        {changesAdmin && operator.owner && (
          <>
            <VerificationCode control={control} busy={busy} owner />
            {role === "admin" && (
              <p className="op-help">对方需先在「登录与安全」绑定验证器。</p>
            )}
          </>
        )}
        <p className="op-help">{prompts[action]}</p>
        {error && (
          <p className="op-error" role="alert">
            {error}
          </p>
        )}
        <div className="op-buttons">
          <button
            className="op-button"
            type="button"
            onClick={close}
            disabled={busy}
          >
            取消
          </button>
          <button
            className={"op-button " + (danger ? "op-danger" : "op-primary")}
            disabled={disabled}
          >
            {busy
              ? "保存中…"
              : action === "approve"
                ? "确认通过并发布"
                : action === "set_role"
                  ? "确认调整"
                  : "确认" + actions[action]}
          </button>
        </div>
      </form>
    </dialog>
  );
}
