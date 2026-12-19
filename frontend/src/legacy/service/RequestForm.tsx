import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, CheckCircle } from "lucide-react";
import { Link, useSite } from "../../App";
import type { ServiceRequest } from "@aidapass/shared/types";
export default function RequestForm({
  kind,
  tier,
}: {
  kind: "compute" | "inquiry";
  tier?: string;
}) {
  const { busy, submit, me } = useSite();
  const [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [scenario, setScenario] = useState("个人实践"),
    [consent, setConsent] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<ServiceRequest | null>(null);
  const identity = useRef({ fingerprint: "", key: "" });
  async function send(e: FormEvent) {
    e.preventDefault();
    setError("");
    const fingerprint = JSON.stringify({
      email,
      name,
      scenario,
      tier,
      kind,
      bag: kind === "inquiry" ? me.bag : null,
    });
    if (identity.current.fingerprint !== fingerprint)
      identity.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const r = await submit(kind, {
        email,
        name,
        scenario,
        tier,
        consent,
        idempotencyKey: identity.current.key,
      });
      setResult(r);
    } catch (e) {
      setError((e as Error).message);
      requestAnimationFrame(() =>
        document.getElementById(`${kind}-error`)?.focus(),
      );
    }
  }
  if (result)
    return (
      <div className="request-success" role="status">
        <CheckCircle size={28} />
        <h3>申请已记录，待处理</h3>
        <p>
          记录编号：<span className="record-id">{result.id}</span>
        </p>
        <p>
          {kind === "compute"
            ? "尚未开通算力，也未签发接入密钥。"
            : "这是一份装备咨询，不是已支付订单。"}
          本次没有发送邮件。
        </p>
        <div className="actions">
          <Link to={`/requests/${result.id}`} className="button">
            查看申请记录
            <ArrowRight size={16} />
          </Link>
          <button
            className="button secondary"
            onClick={() => {
              setResult(null);
              identity.current = { fingerprint: "", key: "" };
            }}
          >
            填写另一份申请
          </button>
        </div>
      </div>
    );
  return (
    <form onSubmit={send} className="request-form">
      <h3>{kind === "compute" ? "记录算力需求" : "提交装备咨询"}</h3>
      <p className="muted">
        提交后可在“我的记录”查看。邮箱仅用于记录联系信息，当前不会自动发信。
      </p>
      {error && (
        <p
          id={`${kind}-error`}
          tabIndex={-1}
          className="field-error"
          role="alert"
        >
          {error} 填写内容已保留。
        </p>
      )}
      <fieldset disabled={busy}>
        {kind === "compute" && (
          <>
            <label htmlFor="scenario">使用场景</label>
            <select
              id="scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {["个人实践", "高校实验班", "Agent 自动化"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <p className="small">
              已选档位：<strong>{tier}</strong>
              。示例报价不是扣费承诺，实际额度、有效期和价格待确认。
            </p>
          </>
        )}
        <label htmlFor={`${kind}-email`}>
          联系邮箱 <span>（必填）</span>
        </label>
        <input
          id={`${kind}-email`}
          name="email"
          type="email"
          maxLength={254}
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby={`${kind}-privacy`}
        />
        <label htmlFor={`${kind}-name`}>
          工作台、班级或团队名称 <span>（选填）</span>
        </label>
        <input
          id={`${kind}-name`}
          name="organization"
          autoComplete="organization"
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <p className="small muted" id={`${kind}-privacy`}>
          申请与联系信息保存到本站，仅本浏览器可回看。清除浏览器数据后无法找回；请勿填写密码或密钥。
        </p>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={consent}
            required
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>我理解这是需求登记，尚不提供即时开通、支付或邮件通知。</span>
        </label>
        <button
          className="button"
          type="submit"
          disabled={busy || !consent || (kind === "inquiry" && !me.bag.length)}
        >
          {busy ? "正在保存申请…" : "提交申请"}
          <ArrowRight size={16} />
        </button>
      </fieldset>
    </form>
  );
}
