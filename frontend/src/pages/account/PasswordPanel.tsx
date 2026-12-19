import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountRequest, confirmAccount } from "../../shared/auth/session";
import { ApiError } from "../../shared/api/api";
import { finishSignOut } from "../../shared/auth/signOut";

type PasswordPanelProps = {
  userId: string;
  username: string;
  mfa: boolean;
  onClose: () => void;
};

const fields = {
  oldPassword: "当前密码",
  newPassword: "新密码",
  confirmation: "确认新密码",
};
type Field = keyof typeof fields;
type PasswordIssue = { field?: Field; message: string };

export async function changePassword(
  userId: string,
  {
    oldPassword,
    newPassword,
    confirmation,
    code,
  }: Record<Field, string> & { code?: string },
  isActive: () => boolean,
): Promise<PasswordIssue | null> {
  if (!oldPassword)
    return { field: "oldPassword", message: "请输入当前密码。" };
  if (
    !newPassword.trim() ||
    newPassword.length < 12 ||
    newPassword.length > 128
  )
    return { field: "newPassword", message: "新密码应为 12–128 位。" };
  if (newPassword === oldPassword)
    return { field: "newPassword", message: "新密码不能与当前密码相同。" };
  if (newPassword !== confirmation)
    return { field: "confirmation", message: "两次输入的新密码不一致。" };

  try {
    const user = await confirmAccount(userId);
    if (!isActive()) return { message: "已取消修改密码。" };
    if (user.mfa && !/^\d{6}$/.test(code ?? ""))
      return { message: "请输入验证器的 6 位动态码。" };
    const result = await accountRequest<{ ok: true }>(
      userId,
      "password",
      "POST",
      {
        currentPassword: oldPassword,
        newPassword,
        code: user.mfa ? code : undefined,
      },
    );
    if (!result.ok) throw new Error();
    await finishSignOut();
    return null;
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429)
        return { message: "操作过于频繁，请稍后再试。" };
      if (error.status === 401)
        return { message: "登录状态已变化，请重新登录。" };
      if (error.status === 400)
        return {
          message: code
            ? "请检查当前密码，并使用新的动态码。"
            : "请检查当前密码。",
        };
    }
    return { message: "无法确认修改结果，请检查网络后重新登录。" };
  }
}

function PasswordField({
  name,
  invalid,
  disabled,
}: {
  name: Field;
  invalid: boolean;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = "ac-password-" + name;
  const current = name === "oldPassword";

  return (
    <div className="ac-password-field">
      <label htmlFor={id}>{fields[name]}</label>
      <div className="ac-password-input">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={current ? "current-password" : "new-password"}
          placeholder={
            current
              ? "输入当前密码"
              : name === "newPassword"
                ? "12–128 位，与当前密码不同"
                : "再次输入新密码"
          }
          spellCheck={false}
          autoCapitalize="none"
          minLength={current ? undefined : 12}
          maxLength={128}
          required
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={invalid ? "ac-password-error" : undefined}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label={(visible ? "隐藏" : "显示") + fields[name]}
          onClick={() => setVisible(!visible)}
        >
          {visible ? (
            <EyeOff size={18} aria-hidden />
          ) : (
            <Eye size={18} aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}

export function PasswordPanel(props: PasswordPanelProps) {
  return <PasswordForm key={props.userId} {...props} />;
}

function PasswordForm({ userId, username, mfa, onClose }: PasswordPanelProps) {
  const form = useRef<HTMLFormElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<PasswordIssue | null>(null);

  useEffect(() => {
    if (issue?.field) {
      const field = form.current?.elements.namedItem(issue.field);
      if (field instanceof HTMLInputElement) field.focus();
    }
  }, [issue]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const target = event.currentTarget;
    const values = new FormData(target);
    lock.current = true;
    setBusy(true);
    setIssue(null);
    const error = await changePassword(
      userId,
      {
        code: String(values.get("code") ?? ""),
        oldPassword: String(values.get("oldPassword") ?? ""),
        newPassword: String(values.get("newPassword") ?? ""),
        confirmation: String(values.get("confirmation") ?? ""),
      },
      () => form.current === target,
    );
    lock.current = false;
    if (form.current !== target) return;
    setBusy(false);
    if (error) return setIssue(error);
    target.reset();
    location.replace("/login.html?next=account&reauth=1");
  }

  return (
    <form
      className="ac-password"
      ref={form}
      method="post"
      onSubmit={submit}
      onInput={() => setIssue(null)}
      noValidate
      aria-busy={busy}
    >
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={username}
        readOnly
        hidden
      />
      {(Object.keys(fields) as Field[]).map((name) => (
        <PasswordField
          key={name}
          name={name}
          disabled={busy}
          invalid={issue?.field === name}
        />
      ))}
      {mfa && (
        <label className="ac-password-field">
          验证器动态码
          <span className="ac-password-input">
            <input
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              placeholder="输入 6 位动态码"
              disabled={busy}
            />
          </span>
        </label>
      )}
      {issue && (
        <p id="ac-password-error" role="alert" className="ac-password-error">
          {issue.message}
        </p>
      )}
      <div className="ac-password-actions">
        <button
          type="button"
          className="ap-secondary"
          onClick={onClose}
          disabled={busy}
        >
          取消
        </button>
        <button type="submit" className="ap-primary" disabled={busy}>
          {busy ? "正在修改…" : "确认修改"}
        </button>
      </div>
    </form>
  );
}
