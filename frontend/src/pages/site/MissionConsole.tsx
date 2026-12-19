import { useState } from "react";
import { ArrowRight, Crosshair, SlidersHorizontal } from "lucide-react";
import { Link } from "../../App";
import { art, tools } from "../../data/brandContent";
import { Illustration } from "./BrandCommon";
export function MissionConsole({ energy = false }: { energy?: boolean }) {
  const [mode, setMode] = useState(0);
  const modes = [
    {
      name: "桌面玩家",
      title: "让你的桌面，有自己的坐标",
      desc: "从键盘配列与桌面布局开始，先把每天使用的装备搭配好。",
      href: "/literacy/desk-loadout",
      cta: "打开桌面整备手册",
      steps: ["布局", "手感", "配色"],
    },
    {
      name: "动手创客",
      title: "把好奇心，装进一台小机器",
      desc: "选定一个小项目，再安排开发板、外设和工具。",
      href: "/news/small-board-big-ideas",
      cta: "查看开发板探索方向",
      steps: ["想法", "接口", "组装"],
    },
    {
      name: "数字游民",
      title: "轻装出发，随时进入创作状态",
      desc: "整理随身设备，给移动工作站补齐 AI 工具。",
      href: "/literacy/nomad-kit",
      cta: "打开随身整备手册",
      steps: ["便携", "连接", "创作"],
    },
  ];
  const current = modes[mode];
  return (
    <section id={energy ? "home-tools" : undefined} className="ap-console">
      <div className="ap-console-visual">
        <Illustration
          src={
            energy ? "/assets/products/energy-charge-mecha.png" : art.cockpit
          }
          alt={energy ? "机甲驾驶舱充能仪表概念插画" : undefined}
          caption={!energy}
          charging={energy}
        />
        {!energy && (
          <div className="ap-console-overlay">
            <Crosshair size={24} />
            <span>探索导航 / 0{mode + 1}</span>
          </div>
        )}
      </div>
      {energy ? (
        <div className="ap-console-body ap-energy-preview">
          <h2>AI 工具下载</h2>
          <div className="home-tool-list">
            {tools.map((tool) => (
              <Link
                key={tool.id}
                to={"/compute/tools#" + tool.id}
                className="home-tool"
              >
                <strong>{tool.name}</strong>
                <span>{tool.type}</span>
                <ArrowRight size={16} />
              </Link>
            ))}
          </div>
          <div className="ap-energy-preview-footer">
            <Link to="/compute/tools" className="ap-action">
              查看全部工具 <ArrowRight size={16} />
            </Link>
            <span>本站 API 与充值暂未开放</span>
          </div>
        </div>
      ) : (
        <div className="ap-console-body">
          <div className="ap-kicker">
            <SlidersHorizontal size={15} />
            整备面板 · 按兴趣选择路线
          </div>
          <div className="ap-filters">
            {modes.map((m, i) => (
              <button
                key={m.name}
                aria-pressed={mode === i}
                onClick={() => setMode(i)}
              >
                {m.name}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <h2>{current.title}</h2>
            <p>{current.desc}</p>
            <div className="ap-indicators">
              {current.steps.map((s, i) => (
                <div key={s}>
                  <span className="ap-indicator-index">0{i + 1}</span>
                  <span>{s}</span>
                  <div className="ap-indicator-track">
                    <i style={{ width: `${[40, 70, 100][i]}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="ap-caption">路线示意 · 非性能、能力或实时监测数据</p>
            <Link to={current.href} className="ap-action">
              {current.cta}
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
