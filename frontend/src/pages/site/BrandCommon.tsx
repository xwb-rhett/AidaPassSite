import { ArrowUpRight, Crosshair } from "lucide-react";
import { Link } from "../../App";
export function Outbound({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className="ap-action"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
      <span className="sr-only">（第三方官网，新窗口）</span>
    </a>
  );
}

export function Illustration({
  src,
  alt = "AidaPass 未来机甲风概念插画",
  caption = true,
  className = "ap-media ap-illustration",
  charging = false,
  eager = false,
}: {
  src: string;
  alt?: string;
  caption?: boolean;
  className?: string;
  charging?: boolean;
  eager?: boolean;
}) {
  return (
    <figure className={className}>
      <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} />
      {charging && (
        <svg
          className="ap-charging-overlay"
          viewBox="0 0 1672 941"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          focusable="false"
        >
          <g className="ap-charging-ring">
            <circle
              cx="836"
              cy="450"
              r="346"
              fill="none"
              stroke="#b7faff"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray="170 530 100 1400"
            />
            <circle
              cx="836"
              cy="450"
              r="358"
              fill="none"
              stroke="#57d7ff"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="50 580 90 1600"
            />
          </g>
        </svg>
      )}
      {caption && <figcaption>概念视觉 · 非商品实拍</figcaption>}
    </figure>
  );
}

export function Missing() {
  return (
    <div className="ap-state">
      <span className="ap-kicker ap-kicker--plain">404 / NOT FOUND</span>
      <h1 tabIndex={-1}>这个坐标暂未收录</h1>
      <p>栏目内容已更新，可以从新的入口继续探索。</p>
      <Link to="/" className="ap-primary">
        返回首页
      </Link>
    </div>
  );
}

export function CatGuide({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="cat-guide">
      <span className="guide-cat" aria-hidden="true" />
      <span>
        <small>算力猫推荐</small>
        <strong>{label}</strong>
      </span>
      <ArrowUpRight size={21} aria-hidden="true" />
    </Link>
  );
}
