import { useState } from "react";
import { curveMonotoneX, line } from "d3";
import {
  Activity,
  ArrowRight,
  Ticket,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import "./original-energy.css";
const series = [
  [3.2, 2.8, 8.6, 12.4, 15, 16.2, 13, 18.4, 15.8],
  [18, 24, 21, 32, 28, 38, 34],
  [42, 58, 50, 76, 64, 85, 72, 94],
];
const channels = ["全部", "FAST", "SMART", "CODE", "VISION"];
export default function OriginalEnergyDeck() {
  const [range, setRange] = useState(0),
    [channel, setChannel] = useState(0),
    [point, setPoint] = useState(0),
    [amount, setAmount] = useState("100");
  const values = series[range].map(
    (v) => v * [1, 0.36, 0.42, 0.24, 0.14][channel],
  );
  const active = Math.min(point, values.length - 1);
  const x = (i: number) => 40 + (i / (values.length - 1)) * 490;
  const y = (v: number) => 190 - (v / Math.max(...values)) * 145;
  const path =
    line<number>()
      .x((_, i) => x(i))
      .y(y)
      .curve(curveMonotoneX)(values) || "";
  return (
    <section className="oe-deck">
      <header className="oe-command">
        <div>
          <div className="ap-kicker">04 · COMPUTE HUB · AIDAPASS API</div>
          <h2>算力台演示</h2>
          <p>体验用量图和充值流程，演示数据不代表账户实际用量。</p>
        </div>
        <div className="oe-command-controls">
          <span className="oe-status">服务接入中</span>
          <div className="ap-filters" aria-label="走势时间范围">
            {["今日 24H", "近 7 日", "本月累计"].map((r, i) => (
              <button
                key={r}
                aria-pressed={range === i}
                onClick={() => {
                  setRange(i);
                  setPoint(0);
                }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="oe-route">
        <div>
          <span className="ap-kicker">ROUTE TELEMETRY</span>
          <span>演示通道</span>
          <div className="oe-channel" role="group" aria-label="演示通道">
            {channels.map((c, i) => (
              <button
                key={c}
                aria-pressed={channel === i}
                onClick={() => setChannel(i)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <div className="oe-stream" aria-hidden="true">
          <span>TOKEN STREAM</span>
          <i />
        </div>
      </div>
      <div className="oe-metrics">
        {[
          ["01 · 累计使用量", "—", "API 服务开放后显示", Activity],
          ["02 · 我的剩余算力", "—", "登录后查看可用权益", Wallet],
          ["03 · 我的算力券", "—", "当前暂无可领取活动", Ticket],
          ["04 · 服务状态", "待开放", "注册、充值与 API 接入中", TrendingUp],
        ].map(([label, value, note, Icon], i) => {
          const Symbol = Icon as typeof Activity;
          return (
            <div key={i}>
              <div className="oe-metric-label">
                <span>{label as string}</span>
                <Symbol size={16} />
              </div>
              <strong>{value as string}</strong>
              <span>{note as string}</span>
              {i === 1 && (
                <div className="oe-mini-gauge" aria-hidden="true">
                  {Array.from({ length: 16 }, (_, j) => (
                    <i key={j} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="oe-main">
        <div className="oe-chart">
          <div className="oe-chart-title">
            <div>
              <div className="ap-kicker">INTERACTIVE TELEMETRY</div>
              <h2>
                Token 吞吐走势 <span>交互演示</span>
              </h2>
            </div>
            <output aria-live="polite">
              节点 {active + 1} · {values[active].toFixed(1)}M
            </output>
          </div>
          <p className="ap-muted">
            固定示例数据，展示原版曲线交互；非全网或账户实际用量。
          </p>
          <svg
            viewBox="0 0 560 230"
            role="img"
            aria-label={`${channels[channel]}通道示例曲线，当前节点${active + 1}，${values[active].toFixed(1)}M Token`}
          >
            <defs>
              <pattern
                id="oe-grid"
                width="25"
                height="25"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M25 0H0V25"
                  fill="none"
                  stroke="#0F172A"
                  strokeOpacity=".06"
                />
              </pattern>
              <linearGradient id="oe-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1D4ED8" stopOpacity=".16" />
                <stop offset="1" stopColor="#1D4ED8" stopOpacity="0" />
              </linearGradient>
            </defs>
            <rect x="40" y="25" width="490" height="165" fill="url(#oe-grid)" />
            {[0, 0.5, 1].map((v) => (
              <line
                key={v}
                x1="40"
                x2="530"
                y1={190 - v * 145}
                y2={190 - v * 145}
                stroke="#0F172A"
                strokeOpacity=".1"
                strokeDasharray="3 4"
              />
            ))}
            <path d={`${path}L530 190H40Z`} fill="url(#oe-area)" />
            <path d={path} fill="none" stroke="#1D4ED8" strokeOpacity=".16" strokeWidth="7" />
            <path d={path} fill="none" stroke="#1D4ED8" strokeWidth="2.5" />
            <line
              x1={x(active)}
              x2={x(active)}
              y1="25"
              y2="190"
              stroke="#64748B"
              strokeDasharray="3 4"
            />
            {values.map((v, i) => (
              <circle
                key={i}
                cx={x(i)}
                cy={y(v)}
                r={i === active ? 6 : 4}
                fill={i === active ? "#F59E0B" : "#1D4ED8"}
                stroke="#fff"
                strokeWidth="2"
              />
            ))}
            <text x="40" y="216" fill="#475569" fontSize="11">
              {range === 0 ? "02:00" : range === 1 ? "第 1 日" : "月初"}
            </text>
            <text x="530" y="216" fill="#475569" fontSize="11" textAnchor="end">
              {range === 0 ? "23:00" : range === 1 ? "第 7 日" : "月末"}
            </text>
          </svg>
          <div
            className="oe-node-controls"
            role="group"
            aria-label="选择曲线节点"
          >
            {values.map((v, i) => (
              <button
                key={i}
                onMouseEnter={() => setPoint(i)}
                onFocus={() => setPoint(i)}
                onClick={() => setPoint(i)}
                aria-pressed={active === i}
              >
                节点 {i + 1}
                <span>{v.toFixed(1)}M</span>
              </button>
            ))}
          </div>
        </div>
        <aside id="recharge" className="oe-recharge">
          <div className="ap-kicker">
            <Zap size={15} />
            FAST RECHARGE / 快捷补给
          </div>
          <h2>充值 AidaPass 算力</h2>
          <p>登录账号，选择金额与可用算力券，确认后充值。</p>
          <div className="oe-recharge-status">
            <span>当前状态</span>
            <strong>注册与充值暂未开放</strong>
          </div>
          <div className="oe-amounts" role="group" aria-label="计划充值金额">
            {["50", "100", "200", "500"].map((a) => (
              <button
                key={a}
                aria-pressed={amount === a}
                onClick={() => setAmount(a)}
              >
                ¥{a}
              </button>
            ))}
          </div>
          <div className="oe-selected" aria-live="polite">
            <span>计划充值</span>
            <strong>¥{amount}.00</strong>
          </div>
          <p className="ap-caption">
            金额仅为流程预览；到账 Token、单价与有效期以正式规则为准。
          </p>
          <button disabled className="ap-primary">
            注册 / 充值 · 即将开放
          </button>
          <a href="#coupons" className="ap-action">
            查看算力券与活动 <ArrowRight size={15} />
          </a>
        </aside>
      </div>
    </section>
  );
}
