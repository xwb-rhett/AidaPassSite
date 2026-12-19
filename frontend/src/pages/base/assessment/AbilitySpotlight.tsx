import { useEffect, useRef, useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { Link } from "../../../App";
import "./ability-spotlight.css";

// The names follow the five dimensions in backend/src/modules/assessment/ability-bank.ts.
const dimensions = [
  { id: "D1", title: "原理与边界认知", short: "认知", description: "了解 AI 能做什么，识别模型的局限与不确定性。" },
  { id: "D2", title: "人机委派与任务判断", short: "委派", description: "判断任务如何拆分，决定哪些环节交给 AI 或由人把关。" },
  { id: "D3", title: "上下文设计与迭代", short: "设计", description: "清楚表达目标、材料与约束，根据结果持续调整。" },
  { id: "D4", title: "批判校验与证据判断", short: "校验", description: "检验输出与证据，分清可靠结论和待验证的信息。" },
  { id: "D5", title: "安全、责任与透明使用", short: "责任", description: "关注数据安全、使用边界与最终责任。" },
] as const;

const points = [[140, 34], [218, 91], [188, 182], [92, 182], [62, 91]];
const polygon = (scale: number) => points.map(([x, y]) => `${140 + (x - 140) * scale},${116 + (y - 116) * scale}`).join(" ");

export function AbilitySpotlight() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(() => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState(false);
  const consoleRef = useRef<HTMLDivElement>(null);
  const current = dimensions[selected];

  useEffect(() => {
    const target = consoleRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => { if (preference.matches) setPlaying(false); };
    preference.addEventListener("change", onChange);
    return () => preference.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setSelected((index) => (index + 1) % dimensions.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [playing, visible]);

  return (
    <section id="home-ability" className="ability-spotlight" aria-labelledby="ability-spotlight-title">
      <div className="ability-spotlight-intro">
        <div className="ap-kicker">10 题快测 · 约 2 分钟</div>
        <h2 id="ability-spotlight-title">五维 <span>AI 能力测试</span></h2>
        <p>从拆解任务到核查答案，看看你最擅长哪一步。</p>
        <div className="ability-spotlight-actions">
          <Link to="/ability" className="ap-primary">
            选择测试 <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <span>免注册看简版画像，登录后可选 46 题完整测试。</span>
        </div>
      </div>
      <div className="ability-spotlight-console" ref={consoleRef}>
        <div className="ability-console-head">
          <span>五维示意图 · 非测评结果</span>
          <button className="ability-radar-toggle" type="button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "暂停维度轮动" : "播放维度轮动"}>
            {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
        </div>
        <div className="ability-console-content">
          <div className="ability-radar">
            <div className="ability-radar-visual" onFocus={() => setPlaying(false)}>
              <svg viewBox="0 0 280 230" focusable="false" aria-hidden="true" data-scanning={playing && visible}>
                <defs>
                  <pattern id="ability-preview-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--blue)" strokeOpacity=".12" /></pattern>
                  <linearGradient id="ability-scan-gradient" x1="75" y1="0" x2="140" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="var(--blue)" stopOpacity="0" />
                    <stop offset="1" stopColor="var(--blue)" stopOpacity=".16" />
                  </linearGradient>
                </defs>
                <rect width="280" height="230" fill="url(#ability-preview-grid)" />
                <g className="ability-radar-sweep">
                  <path d="M140 116 L75 43 A98 98 0 0 1 140 18 Z" fill="url(#ability-scan-gradient)" />
                  <line x1="140" y1="116" x2="140" y2="18" stroke="var(--blue)" strokeOpacity=".5" strokeWidth=".8" />
                </g>
                <circle cx="140" cy="116" r="98" fill="none" stroke="var(--blue)" strokeOpacity=".3" strokeDasharray="3 8" />
                {[0.25, 0.5, 0.75, 1].map((s) => <polygon key={s} points={polygon(s)} fill="none" stroke="var(--blue)" strokeOpacity={s === 1 ? 0.62 : 0.28} />)}
                {points.map(([x, y], i) => <line key={i} x1="140" y1="116" x2={x} y2={y} stroke="var(--blue)" strokeOpacity={selected === i ? 0.9 : 0.3} strokeWidth={selected === i ? 1.4 : 1} />)}
                <polygon points={polygon(0.62)} fill="var(--blue)" fillOpacity=".14" stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="4 3" />
                {points.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="3" fill={selected === i ? "var(--yellow)" : "var(--blue)"} /><text x={140 + (x - 140) * 1.23} y={116 + (y - 116) * 1.23 + 4} textAnchor="middle" fill={selected === i ? "var(--blue)" : "var(--body-text)"} fontSize="10" fontWeight={selected === i ? "700" : "500"}>{dimensions[i].short}</text></g>)}
                <circle cx="140" cy="116" r="4" fill="var(--yellow)" /><circle cx="140" cy="116" r="8" fill="none" stroke="var(--yellow)" strokeOpacity=".5" />
              </svg>
              {points.map(([x, y], i) => <button type="button" className="ability-radar-node" key={dimensions[i].id} style={{ left: `${x / 280 * 100}%`, top: `${y / 230 * 100}%` }} aria-label={`${dimensions[i].id} ${dimensions[i].title}`} aria-pressed={selected === i} onClick={() => { setPlaying(false); setSelected(i); }}><span /></button>)}
            </div>
          </div>
        </div>
        <div className="ability-console-detail" aria-live={playing ? "off" : "polite"}>
          <div>
            <strong>{current.title}</strong>
            <p>{current.description}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
