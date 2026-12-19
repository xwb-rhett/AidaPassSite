import { useEffect, useRef, useState } from "react";

// Keep the value in the input only. Consume it once, before waiting for the
// server, and never bring it back when restoring a cached operations page.
export function useVerificationCode() {
  const verification = useRef<HTMLInputElement>(null);
  const [validCode, setValidCode] = useState(false);
  function takeCode() {
    const field = verification.current;
    if (!field) return;
    const value = field.value;
    field.value = "";
    setValidCode(false);
    return value;
  }
  useEffect(() => {
    window.addEventListener("pagehide", takeCode);
    return () => window.removeEventListener("pagehide", takeCode);
  }, []);
  return { verification, validCode, setValidCode, takeCode };
}

export function VerificationCode({
  control,
  busy,
  owner = false,
}: {
  control: ReturnType<typeof useVerificationCode>;
  busy: boolean;
  owner?: boolean;
}) {
  return (
    <label>
      {owner ? "超级管理员动态码" : "管理员动态码"}
      <input
        ref={control.verification}
        type="password"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        disabled={busy}
        placeholder="输入新的 6 位动态码"
        onChange={(e) => control.setValidCode(e.currentTarget.validity.valid)}
      />
    </label>
  );
}
