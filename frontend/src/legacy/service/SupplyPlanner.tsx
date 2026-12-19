import { useState } from "react";
import { line, scaleLinear } from "d3";

/** A local calculator: no provider prices, balances, telemetry or account claims. */
export default function SupplyPlanner() {
  const [calls, setCalls] = useState(30);
  const [tokens, setTokens] = useState(2000);
  const [rate, setRate] = useState(0);
  const [days, setDays] = useState(7);
  const totalTokens = calls * tokens * days;
  const estimatedCost = (totalTokens / 1_000_000) * rate;
  const points = Array.from({ length: days + 1 }, (_, day) => ({
    day,
    value: (calls * tokens * day) / 1000,
  }));
  const maximum = Math.max(1, totalTokens / 1000);
  const x = scaleLinear().domain([0, days]).range([50, 850]);
  const y = scaleLinear().domain([0, maximum]).range([190, 20]);
  const curve =
    line<(typeof points)[number]>()
      .x((p) => x(p.day))
      .y((p) => y(p.value))(points) || "";
  return (
    <section className="ap-section ap-planner">
      <div className="ap-section-head">
        <div>
          <span className="ap-kicker">补给仪表 / 本地估算</span>
          <h2>给你的探索，划一条预算线</h2>
        </div>
        <div className="ap-filters" aria-label="估算周期">
          {[7, 30].map((d) => (
            <button
              key={d}
              aria-pressed={days === d}
              onClick={() => setDays(d)}
            >
              {d} 天
            </button>
          ))}
        </div>
      </div>
      <div className="ap-planner-controls">
        <label>
          每天调用次数
          <input
            type="number"
            min="0"
            max="100000"
            step="1"
            value={calls}
            onChange={(e) =>
              setCalls(
                Math.min(
                  100000,
                  Math.max(0, Math.floor(Number(e.target.value) || 0)),
                ),
              )
            }
          />
        </label>
        <label>
          每次总 Token 数
          <input
            type="number"
            min="0"
            max="1000000"
            step="100"
            value={tokens}
            onChange={(e) =>
              setTokens(
                Math.min(
                  1000000,
                  Math.max(0, Math.floor(Number(e.target.value) || 0)),
                ),
              )
            }
          />
        </label>
        <label>
          综合单价（元 / 百万 Token）
          <input
            type="number"
            min="0"
            max="100000"
            step="0.1"
            value={rate}
            onChange={(e) =>
              setRate(
                Math.min(100000, Math.max(0, Number(e.target.value) || 0)),
              )
            }
          />
        </label>
      </div>
      <div className="ap-planner-metrics" aria-live="polite">
        <div>
          <span>规划周期</span>
          <strong>
            {days}
            <small>天</small>
          </strong>
        </div>
        <div>
          <span>预计调用</span>
          <strong>
            {(calls * days).toLocaleString()}
            <small>次</small>
          </strong>
        </div>
        <div>
          <span>预计总量</span>
          <strong>
            {(totalTokens / 1_000_000).toLocaleString(undefined, {
              maximumFractionDigits: 3,
            })}
            <small>M Token</small>
          </strong>
        </div>
        <div>
          <span>按填写单价估算</span>
          <strong>
            {rate > 0
              ? `¥${estimatedCost.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
              : "待填单价"}
          </strong>
        </div>
      </div>
      <svg
        className="ap-budget-chart"
        viewBox="0 0 900 230"
        role="img"
        aria-label={`${days} 天累计用量估算，共 ${totalTokens.toLocaleString()} Token；不是实际消费数据`}
      >
        <defs>
          <pattern
            id="budget-grid"
            width="40"
            height="34"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M40 0H0V34"
              fill="none"
              stroke="#0F172A"
              strokeOpacity=".06"
            />
          </pattern>
        </defs>
        <rect x="50" y="20" width="800" height="170" fill="url(#budget-grid)" />
        {[0, 0.5, 1].map((n) => (
          <g key={n}>
            <line
              x1="50"
              x2="850"
              y1={y(maximum * n)}
              y2={y(maximum * n)}
              stroke="#0F172A"
              strokeOpacity=".15"
            />
            <text
              x="44"
              y={y(maximum * n) + 4}
              textAnchor="end"
              fontSize="10"
              fill="#475569"
            >
              {Math.round(maximum * n)}
            </text>
          </g>
        ))}
        <path d={curve} fill="none" stroke="#1D4ED8" strokeWidth="2" />
        <circle cx="850" cy={y(totalTokens / 1000)} r="4" fill="#DC2626" />
        <text x="50" y="213" fontSize="11" fill="#475569">
          第 0 天
        </text>
        <text x="850" y="213" textAnchor="end" fontSize="11" fill="#475569">
          第 {days} 天 / 累计千 Token
        </text>
      </svg>
      <p className="ap-caption">
        按每天相同用量进行线性估算。初始次数和 Token
        数为可修改的示例，不是你的真实用量。单价由你填写，不代表报价；输入、输出、缓存等可能分别计费，最终以供应商账单为准。
      </p>
    </section>
  );
}
