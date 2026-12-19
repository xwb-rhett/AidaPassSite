import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Link } from "../../App";

const root = "/assets/products/cybersight-z1/";

const specs = [
  ["Z 型几何镜腿", "声学部件融入镜腿结构"],
  ["开放式听音", "不堵塞耳道，保留环境声"],
  ["约 6 小时播放", "品牌标示，实际因使用而异"],
];

export function GearSpotlight() {
  return (
    <section id="home-z1" className="home-gear" aria-labelledby="home-gear-title">
      <div className="home-gear-copy">
        <h2 id="home-gear-title">
          CYBERSIGHT <span>Z1</span>
        </h2>
        <p className="home-gear-sub">音频运动墨镜</p>
        <p className="home-gear-desc">跑步听配速，骑行听导航，沿途的声音也听得见。</p>

        <ul className="home-gear-specs">
          {specs.map(([title, note]) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{note}</span>
            </li>
          ))}
        </ul>

        <div className="home-gear-actions">
          <Link to="/gear/cybersight-z1" className="ap-primary">
            探索 Z1
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <span className="home-gear-price">尚未开售 · 售价待公布</span>
          <Link to="/gear" className="ap-action">
            全部装备
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="home-gear-visual">
        <img
          src={root + "black-angle.jpg"}
          alt="CYBERSIGHT Z1 黑色镜框音频运动墨镜"
          loading="lazy"
        />
      </div>
    </section>
  );
}
