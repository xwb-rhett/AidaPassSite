import { useState } from "react";
import { line, scaleLinear } from "d3";
import { Link, PageHeader, useSite } from "../../App";
import RequestForm from "./RequestForm";
import { ComputeDashboard } from "./Dashboards";
const examples = [
  { task: "资料摘要", amount: 8 },
  { task: "代码练习", amount: 24 },
  { task: "多轮研究", amount: 36 },
  { task: "Agent 实验", amount: 52 },
];
export default function Compute() {
  const { catalog } = useSite();
  const [tier, setTier] = useState(catalog.tiers[0]?.code || "FAST");
  const x = scaleLinear().domain([0, 3]).range([32, 608]),
    y = scaleLinear().domain([0, 60]).range([164, 20]);
  const curve = line<(typeof examples)[number]>()
    .x((_, i) => x(i))
    .y((d) => y(d.amount))(examples);
  return (
    <>
      <PageHeader
        title="能量仓"
        description="先想清楚要做什么，再为项目选择合适的资源。"
      />
      <div className="container section">
        <ComputeDashboard />
        <div className="compute-intro">
          <div>
            <h2>给你的下一步实践，补一份动力</h2>
            <p className="lead">
              日常问答、代码原型、视觉理解与 Agent
              实验，按任务选能力，不必从复杂参数开始。
            </p>
            <p className="muted">
              当前开放需求登记。尚未提供账户余额、实时计费、优惠券兑换或密钥签发。
            </p>
            <Link to="/requests">查看已提交的申请</Link>
          </div>
          <aside className="compute-status">
            <span className="status-badge yellow-badge">需求登记开放</span>
            <h3>记录需求，再确认资源</h3>
            <p>
              申请后可在本浏览器查看记录。额度、有效期、服务时间与实际费用均待确认，不发生扣款。
            </p>
          </aside>
        </div>
        <section className="section compact">
          <h2>哪一档适合你的任务？</h2>
          <p className="muted">
            以下为初始示例档位和参考价格，不代表已开放的服务承诺。
          </p>
          <fieldset className="tier-grid">
            <legend className="sr-only">选择算力档位</legend>
            {catalog.tiers.map((t) => (
              <label
                className={
                  tier === t.code ? "tier-option selected" : "tier-option"
                }
                key={t.code}
              >
                <div>
                  <strong>{t.code}</strong>
                  <input
                    type="radio"
                    name="tier"
                    value={t.code}
                    checked={tier === t.code}
                    onChange={() => setTier(t.code)}
                  />
                </div>
                <h3>{t.title}</h3>
                <p>{t.bestFor}</p>
                <span className="tier-price">
                  {t.pricePerMillion}
                  <small>参考价，实际费用待确认</small>
                </span>
                <details>
                  <summary>查看参数参考</summary>
                  <p>{t.subtitle}</p>
                  <p>上下文：{t.contextWindow}</p>
                  <p>
                    模型与延迟为示例：{t.models} · {t.latency}
                  </p>
                </details>
              </label>
            ))}
          </fieldset>
        </section>
        <div className="compute-bottom">
          <section className="form-panel">
            <RequestForm kind="compute" tier={tier} />
          </section>
          <section className="usage-example">
            <h2>理解不同任务的用量</h2>
            <p className="muted">
              教学示意：任务越复杂、对话越长，通常需要更多资源。以下不是账户数据，也不是报价依据。
            </p>
            <svg
              className="usage-chart"
              viewBox="0 0 640 210"
              role="img"
              aria-label="教学用量示例：从资料摘要到 Agent 实验的相对用量，具体值见下表"
            >
              <line x1="32" y1="164" x2="608" y2="164" stroke="var(--line)" />
              <path
                d={curve || ""}
                fill="none"
                stroke="var(--blue)"
                strokeWidth="3"
              />
              {examples.map((d, i) => (
                <g key={d.task}>
                  <circle cx={x(i)} cy={y(d.amount)} r="5" fill="var(--blue)" />
                  <text
                    x={x(i)}
                    y="195"
                    textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"}
                  >
                    {d.task}
                  </text>
                </g>
              ))}
            </svg>
            <table>
              <caption>教学示例，相对用量单位，无真实计量含义</caption>
              <thead>
                <tr>
                  <th>任务</th>
                  <th>相对用量</th>
                </tr>
              </thead>
              <tbody>
                {examples.map((d) => (
                  <tr key={d.task}>
                    <th scope="row">{d.task}</th>
                    <td>{d.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
