import { useState } from "react";
import { line, scaleLinear } from "d3";
import { useSite } from "../../App";
import { LiteracyRadarDashboard } from "../components/LiteracyRadarDashboard";
import { computeDimensionMastery } from "@aidapass/shared/catalog";
export const hangar =
  "/assets/products/mecha_cockpit_bay_schematic_1794982546308.jpg";
export const orbital =
  "/assets/products/mecha_orbital_telemetry_deck_1794982547280.jpg";
export const core =
  "/assets/products/mecha_hardware_core_module_1794982547888.jpg";
export function AbilityDashboard() {
  const { catalog, me } = useSite();
  const archetypes = Object.fromEntries(
    catalog.assessment.questions.flatMap((q) => {
      const option = q.options.find(
        (o) => o.id === me.assessment.answers[q.id],
      );
      return option ? [[q.id, option.archetype]] : [];
    }),
  );
  const dimensions = computeDimensionMastery(archetypes, [], []);
  return (
    <section className="restored-dashboard">
      <div className="section-heading">
        <div>
          <h2>你的 AI 探索仪表板</h2>
          <p className="muted small">
            保留五维雷达与机舱仪表交互。图形是选项映射的探索示意，不是实测能力；练习情景为固定示意，不因报名或完成状态增加分数。
          </p>
        </div>
      </div>
      <div className="dashboard-split">
        <div className="radar-restored">
          <LiteracyRadarDashboard
            dimensions={dimensions}
            answeredCount={Object.keys(me.assessment.answers).length}
            totalQuestions={catalog.assessment.questions.length}
            completed={me.assessment.completed}
          />
        </div>
        <figure className="hangar-visual">
          <img
            src={hangar}
            alt="白蓝红黄机甲驾驶舱概念图"
            loading="lazy"
            width="960"
            height="720"
          />
          <figcaption>实践基地 · 机甲驾驶舱概念视觉</figcaption>
          <h3>思考、创造、协作，都有自己的坐标。</h3>
          <p>
            通过场景选择了解偏好，再用真实作品检验方法。你的学习记录与探索结果可在“我的记录”回看。
          </p>
        </figure>
      </div>
    </section>
  );
}
export function ComputeDashboard() {
  const { requests, me } = useSite();
  const [channel, setChannel] = useState("全部");
  const [hour, setHour] = useState(12);
  const channels = ["全部", "FAST", "SMART", "CODE", "VISION"];
  const factor = [1, 0.35, 0.8, 0.6, 0.5][channels.indexOf(channel)];
  const points = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    value:
      Math.round(
        (18 + 14 * Math.sin((hour - 6) / 4) + hour * 0.8) * factor * 10,
      ) / 10,
  }));
  const x = scaleLinear().domain([0, 23]).range([44, 876]),
    y = scaleLinear().domain([0, 60]).range([210, 24]);
  const path =
    line<(typeof points)[number]>()
      .x((d) => x(d.hour))
      .y((d) => y(d.value))(points) || "";
  return (
    <section className="telemetry-dashboard">
      <div className="section-heading">
        <div>
          <h2>算力任务仪表板</h2>
          <p className="small muted">
            曲线为固定教学演示，可切换通道；不是全网实时统计或你的账户用量。
          </p>
        </div>
        <span className="status-badge yellow-badge">演示数据</span>
      </div>
      <div className="telemetry-metrics">
        <div>
          <span>本浏览器算力申请</span>
          <strong>
            {requests.filter((r) => r.kind === "compute").length}
            <small>条</small>
          </strong>
        </div>
        <div>
          <span>个人学习记录</span>
          <strong>
            {Object.keys(me.learning).length}
            <small>项</small>
          </strong>
        </div>
        <div>
          <span>账户剩余额度</span>
          <strong className="no-value">尚未开通</strong>
        </div>
        <div>
          <span>24H 示例峰值</span>
          <strong>
            {Math.max(...points.map((p) => p.value)).toFixed(1)}
            <small>示意单位</small>
          </strong>
        </div>
      </div>
      <div className="filter-row" role="group" aria-label="演示算力曲线通道">
        {channels.map((c) => (
          <button
            key={c}
            className="filter"
            aria-pressed={channel === c}
            onClick={() => setChannel(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="telemetry-chart">
        <svg
          viewBox="0 0 920 260"
          role="img"
          aria-label={`${channel}通道24小时教学曲线，数值见展开数据表`}
        >
          {[0, 20, 40, 60].map((v) => (
            <g key={v}>
              <line
                x1="44"
                x2="876"
                y1={y(v)}
                y2={y(v)}
                stroke="#d8dfe9"
                strokeDasharray="4 5"
              />
              <text x="8" y={y(v) + 4}>
                {v}
              </text>
            </g>
          ))}
          <path d={`${path} L876 210 L44 210 Z`} fill="#1d4ed8" opacity=".08" />
          <path d={path} fill="none" stroke="#1d4ed8" strokeWidth="3" />
          {[0, 6, 12, 18, 23].map((h) => (
            <g key={h}>
              <circle cx={x(h)} cy={y(points[h].value)} r="4" fill="#1d4ed8" />
              <text x={x(h)} y="245" textAnchor="middle">
                {h}:00
              </text>
            </g>
          ))}
          <line
            x1={x(hour)}
            x2={x(hour)}
            y1="24"
            y2="210"
            stroke="#1d4ed8"
            strokeDasharray="3 4"
          />
          <line
            x1="44"
            x2="876"
            y1={y(points[hour].value)}
            y2={y(points[hour].value)}
            stroke="#1d4ed8"
            opacity=".35"
            strokeDasharray="3 4"
          />
          <circle
            cx={x(hour)}
            cy={y(points[hour].value)}
            r="9"
            fill="white"
            stroke="#dc2626"
            strokeWidth="2"
          />
        </svg>
      </div>
      <div className="chart-inspector">
        <label htmlFor="telemetry-hour">
          查看时间点 <strong>{hour}:00</strong>
        </label>
        <input
          id="telemetry-hour"
          type="range"
          min="0"
          max="23"
          value={hour}
          onChange={(e) => setHour(Number(e.target.value))}
        />
        <output htmlFor="telemetry-hour">
          {channel} · {points[hour].value.toFixed(1)} 示意单位
        </output>
      </div>
      <details>
        <summary>查看演示数据表</summary>
        <table>
          <caption>{channel}通道，教学示意，非真实计量</caption>
          <thead>
            <tr>
              <th>时间</th>
              <th>示意用量</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.hour}>
                <th scope="row">{p.hour}:00</th>
                <td>{p.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
