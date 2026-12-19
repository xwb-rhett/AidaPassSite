import { useState } from "react";
import { Crosshair, RotateCcw } from "lucide-react";
import "./energy-console.css";

/** Planning instruments only. Values are derived from inputs, never account telemetry. */
export default function EnergyConsole({ budget }: { budget: number | null }) {
  const [daily, setDaily] = useState(5);
  const [days, setDays] = useState(7);
  const [cursor, setCursor] = useState(3);
  const planned = daily * days;
  const available = budget ?? 0;
  const ratio = available > 0 ? Math.min(1, planned / available) : 0;
  const exceeded = available > 0 && planned > available;
  const coverage =
    daily > 0 && budget !== null ? Math.floor(available / daily) : null;
  const inspected = Math.min(cursor, days);
  const x = 44 + (inspected / days) * 472;
  const max = Math.max(available, planned, 1);
  const y = (n: number) => 164 - (n / max) * 130;
  return (
    <section
      id="energy-console"
      className="ap-section ap-flight-console"
      aria-label="能量整备仪表板"
    >
      <div className="ap-section-head">
        <div>
          <div className="ap-kicker">
            <Crosshair size={16} />
            ENERGY CONTROL / 能量整备
          </div>
          <h2>给下一次探索，设定能量航程</h2>
          <p className="ap-muted">
            与上方选择的充值预算联动。调整周期与每日预算，查看计划消耗和预算覆盖。
          </p>
        </div>
        <span className="ap-energy-status">规划模式 · 非账户数据</span>
      </div>
      <div className="ap-flight-layout">
        <div className="ap-reactor">
          <div className="ap-console-corners" aria-hidden="true" />
          <div className="ap-reactor-label">
            <span>01 / BUDGET CORE</span>
            <span className={exceeded ? "ap-alert-text" : ""}>
              {budget === null
                ? "待输入预算"
                : exceeded
                  ? "预算需补给"
                  : "规划可覆盖"}
            </span>
          </div>
          <svg
            viewBox="0 0 320 300"
            role="img"
            aria-label={`计划支出 ${planned} 元，所选预算 ${budget ?? "尚未填写"}，${budget === null ? "请先选择预算" : `占预算 ${Math.round((planned / Math.max(available, 1)) * 100)}%`}`}
          >
            <circle
              cx="160"
              cy="145"
              r="112"
              fill="none"
              stroke="#0F172A"
              strokeOpacity=".1"
            />
            {Array.from({ length: 48 }, (_, i) => {
              const a = ((i * 7.5 - 90) * Math.PI) / 180;
              return (
                <line
                  key={i}
                  x1={160 + Math.cos(a) * 119}
                  y1={145 + Math.sin(a) * 119}
                  x2={160 + Math.cos(a) * (i % 4 === 0 ? 130 : 124)}
                  y2={145 + Math.sin(a) * (i % 4 === 0 ? 130 : 124)}
                  stroke={i % 12 === 0 ? "#1D4ED8" : "#94A3B8"}
                  strokeWidth={i % 4 === 0 ? 2 : 1}
                />
              );
            })}
            <circle
              cx="160"
              cy="145"
              r="96"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="13"
            />
            <circle
              className="ap-reactor-arc"
              cx="160"
              cy="145"
              r="96"
              fill="none"
              stroke={exceeded ? "#DC2626" : "#1D4ED8"}
              strokeWidth="13"
              strokeDasharray={`${ratio * 603.19} 603.19`}
              transform="rotate(-90 160 145)"
            />
            <path
              d="M134 78L160 63L186 78M134 212L160 227L186 212"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="3"
            />
            <path d="M68 145H91M229 145H252" stroke="#1D4ED8" />
            <text
              x="160"
              y="124"
              textAnchor="middle"
              fill="#475569"
              fontSize="11"
            >
              所选充值预算 / 元
            </text>
            <text
              x="160"
              y="164"
              textAnchor="middle"
              fill="#0F172A"
              fontSize={available >= 1000 ? 30 : 39}
              fontFamily="JetBrains Mono,monospace"
            >
              {budget === null ? "—" : available.toLocaleString()}
            </text>
            <text
              x="160"
              y="188"
              textAnchor="middle"
              fill="#475569"
              fontSize="11"
            >
              计划支出 ¥{planned.toFixed(0)}
            </text>
            <text
              x="160"
              y="285"
              textAnchor="middle"
              fill="#475569"
              fontSize="10"
            >
              环形刻度 = 计划支出 / 所选预算（上限 100%）
            </text>
          </svg>
          <div className="ap-segment-strip" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i
                key={i}
                style={{
                  background:
                    i < ratio * 24
                      ? exceeded
                        ? "#DC2626"
                        : i > 18
                          ? "#F59E0B"
                          : "#1D4ED8"
                      : "#E2E8F0",
                }}
              />
            ))}
          </div>
          <div className="ap-core-readout" aria-live="polite">
            <span>
              预计覆盖 <strong>{coverage === null ? "—" : coverage} 天</strong>
            </span>
            <span>
              预算差额{" "}
              <strong className={exceeded ? "ap-alert-text" : ""}>
                {budget === null ? "—" : `¥${(available - planned).toFixed(2)}`}
              </strong>
            </span>
          </div>
        </div>
        <div className="ap-flight-controls">
          <div className="ap-flight-toolbar">
            <div className="ap-filters" role="group" aria-label="航程周期">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  aria-pressed={days === d}
                  onClick={() => {
                    setDays(d);
                    setCursor(Math.min(cursor, d));
                  }}
                >
                  {d} 天
                </button>
              ))}
            </div>
            <button
              className="ap-action"
              onClick={() => {
                setDaily(5);
                setDays(7);
                setCursor(3);
              }}
            >
              <RotateCcw size={14} />
              重置规划
            </button>
          </div>
          <label className="ap-flight-range">
            每日预算 <output>¥{daily} / 天</output>
            <input
              type="range"
              min="1"
              max="50"
              value={daily}
              onChange={(e) => setDaily(Number(e.target.value))}
            />
            <span className="ap-range-labels">
              <span>¥1</span>
              <span>¥50</span>
            </span>
          </label>
          <div className="ap-trajectory">
            <div className="ap-kicker">02 / 累计支出航迹 · 元</div>
            <svg
              viewBox="0 0 560 200"
              role="img"
              aria-label={`${days}天计划支出${planned}元，第${inspected}天累计${daily * inspected}元`}
            >
              <defs>
                <pattern
                  id="flight-grid"
                  width="29.5"
                  height="26"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M29.5 0H0V26"
                    fill="none"
                    stroke="#0F172A"
                    strokeOpacity=".07"
                  />
                </pattern>
              </defs>
              <rect
                x="44"
                y="22"
                width="472"
                height="142"
                fill="url(#flight-grid)"
              />
              {budget !== null && (
                <>
                  <line
                    x1="44"
                    x2="516"
                    y1={y(available)}
                    y2={y(available)}
                    stroke="#F59E0B"
                    strokeDasharray="5 4"
                  />
                  <text
                    x="516"
                    y={y(available) - 7}
                    textAnchor="end"
                    fill="#475569"
                    fontSize="10"
                  >
                    预算 ¥{available}
                  </text>
                </>
              )}
              <path
                d={`M44 164L516 ${y(planned)}`}
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="2"
              />
              <path
                d={`M44 164L516 ${y(planned)}V164Z`}
                fill="#1D4ED8"
                fillOpacity=".05"
              />
              <line
                x1={x}
                x2={x}
                y1="22"
                y2="164"
                stroke="#475569"
                strokeDasharray="3 4"
              />
              <circle
                cx={x}
                cy={y(daily * inspected)}
                r="5"
                fill="#DC2626"
                stroke="white"
                strokeWidth="2"
              />
              <text x="44" y="187" fill="#475569" fontSize="11">
                起航
              </text>
              <text
                x="516"
                y="187"
                fill="#475569"
                textAnchor="end"
                fontSize="11"
              >
                第 {days} 天
              </text>
            </svg>
            <label className="ap-flight-range ap-day-selector">
              查看航程节点{" "}
              <output>
                第 {inspected} 天 · ¥{daily * inspected}
              </output>
              <input
                type="range"
                min="0"
                max={days}
                value={inspected}
                onChange={(e) => setCursor(Number(e.target.value))}
              />
            </label>
          </div>
          <p className="ap-caption">
            每日 ¥5 是可修改的规划示例。结果仅按金额计算，不表示 Token
            报价、实际消耗或到账权益。
          </p>
        </div>
      </div>
    </section>
  );
}
