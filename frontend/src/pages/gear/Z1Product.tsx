import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  AudioLines,
  ChevronDown,
  Glasses,
  Mic,
  Play,
} from "lucide-react";
import type { MouseEvent } from "react";
import { GearBookmark, type GearBookmarks } from "./GearBookmark";
import { z1Item } from "./gearInventory";
import "./z1.css";
import "./project.css";

const root = "/assets/products/cybersight-z1/";
export const z1 = {
  ...z1Item,
  highlights: [
    {
      icon: AudioLines,
      title: "开放式听音",
      text: "镜腿内置定向扬声器，不堵耳道。",
    },
    {
      icon: Mic,
      title: "AI 通话降噪",
      text: "在户外通话时，降低背景噪声。",
    },
    {
      icon: Glasses,
      title: "近视镜片可选",
      text: "可配处方镜片或可拆卸近视内框。",
    },
  ],
  references: [
    { label: "品牌产品说明", url: "https://cybersight.sg/pages/z1" },
    {
      label: "历史众筹记录",
      url: "https://www.kickstarter.com/projects/cybersight/cybersight-z1-audio-sunglasses-built-for-sports/description",
    },
  ],
};
const photos = [
  ["lifestyle.jpg", "品牌影片"],
  ["white-side.jpg", "白色镜框侧面"],
  ["white-rear.jpg", "白色镜框与 Z 型镜腿"],
  ["black-front.jpg", "黑色镜框正面"],
  ["black-angle.jpg", "黑色镜框斜侧面"],
  ["open-ear.jpg", "开放式音频设计示意"],
  ["temple-detail.jpg", "镜腿内部结构示意"],
];
const features = [
  ["Z 型几何镜腿", "将声学部件融入镜腿结构，兼顾运动佩戴与开放式听音。"],
  [
    "SpeedSync Audio",
    "通过配套应用随运动速度调节音量与均衡器。可用条件以品牌说明为准。",
  ],
  [
    "开放式听音与通话",
    "不堵塞耳道，音乐、通话与兼容应用的语音提示随行。运动时仍需控制音量并留意环境。",
  ],
  [
    "近视方案可选",
    "品牌提供一体式处方运动镜片与可拆卸近视内框方案，配镜范围、费用与适配需单独确认。",
  ],
];

const faq = [
  [
    "现在可以在 AidaPass 购买吗？",
    "AidaPass 目前仅展示这款产品。本地售价、配置、发货日期和售后政策待确认。",
  ],
  [
    "运动时可以听到环境声吗？",
    "扬声器位于镜腿，采用开放式听音。实际听感与佩戴位置、音量和周围环境有关。",
  ],
  [
    "可以同时连接手机和运动手表吗？",
    "品牌资料列出蓝牙 Multipoint 双设备连接，手机和手表均须支持蓝牙音频。",
  ],
  [
    "近视用户有哪些选择？",
    "品牌提供一体式处方镜片和近视内框两种方案。度数适配、费用与可选镜片需要单独确认。",
  ],
  [
    "它能独立运行 AI 教练吗？",
    "品牌资料介绍的是通过蓝牙接收兼容运动应用的语音指导。运动提示的内容和可用性取决于手机或手表上的应用。",
  ],
];
// Navigating between product sections must not add extra steps on the way back to the catalog.
function jumpToSection(event: MouseEvent<HTMLAnchorElement>) {
  if (
    history.state?.returnToFeed !== "/gear" ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  history.replaceState(history.state, "", event.currentTarget.hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function ProductOverview({ bookmarks }: { bookmarks: GearBookmarks }) {
  return (
    <aside className="project-panel" aria-label="产品概览">
      <dl className="project-facts">
        <div>
          <dt>最长播放时间</dt>
          <dd>
            6 <span>小时</span>
          </dd>
        </div>
        <div>
          <dt>防尘防泼溅</dt>
          <dd>IP54</dd>
        </div>
        <div>
          <dt>双设备连接</dt>
          <dd>
            <span>蓝牙</span> 6.1
          </dd>
        </div>
      </dl>
      <ul className="project-highlights">
        {z1.highlights.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Icon size={22} strokeWidth={1.8} aria-hidden="true" />
            <div>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="project-purchase">
        <p>
          <strong>本站尚未开售</strong>
          <span>售价和交付时间待公布</span>
        </p>
        <div>
          <a href="#z1-specs" onClick={jumpToSection} className="ap-primary">
            查看完整参数
          </a>
          <GearBookmark item={z1Item} bookmarks={bookmarks} />
        </div>
        <small role="status">
          {bookmarks.saved.has(z1.id) && "已保存在此浏览器"}
        </small>
      </div>
    </aside>
  );
}
export default function Z1Product({ bookmarks }: { bookmarks: GearBookmarks }) {
  const [active, setActive] = useState("z1-story");
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>(".project-nav");
    const sections = [
      ...document.querySelectorAll<HTMLElement>(".project > section[id]"),
    ];
    function sync() {
      const cut = (nav?.getBoundingClientRect().bottom ?? 0) + 28;
      const end =
        innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const current = end
        ? sections.at(-1)
        : sections.filter((el) => el.getBoundingClientRect().top <= cut).at(-1);
      setActive(current?.id ?? "z1-story");
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);
  const [photo, setPhoto] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  return (
    <article className="z1-product project">
      <header className="project-head">
        <h1 tabIndex={-1}>
          {z1.name} <span>{z1.subtitle}</span>
        </h1>
        <p>跑步骑行时，听音乐、接电话、听配速提醒。</p>
      </header>
      <div className="project-hero">
        <div id="z1-video" className="project-media">
          <div className="project-stage">
            {photo === 0 && playing ? (
              <video
                controls
                autoPlay
                playsInline
                onError={() => setVideoError(true)}
                poster={root + "lifestyle.jpg"}
                src={root + "z1-introduction.mp4"}
                aria-label="CYBERSIGHT Z1 官方介绍影片"
              />
            ) : (
              <img
                key={photo}
                src={root + photos[photo][0]}
                alt={photo === 0 ? "户外运动时佩戴 Z1" : photos[photo][1]}
                className={photo === 0 ? "project-poster" : ""}
                fetchPriority="high"
              />
            )}
            {!photo && !playing && (
              <button
                type="button"
                className="project-play"
                onClick={() => setPlaying(true)}
                aria-label="播放品牌影片"
              >
                <Play size={20} fill="currentColor" /> 播放影片{" "}
                <small>01:15</small>
              </button>
            )}
          </div>
          {videoError && photo === 0 && (
            <p role="alert">
              浏览器无法播放该视频。{" "}
              <a href={root + "z1-introduction.mov"} download>
                下载品牌原片
              </a>
            </p>
          )}
          <div className="project-strip" role="group" aria-label="影片与产品图">
            {photos.map(([file, label], i) => (
              <button
                key={file}
                aria-pressed={i === photo}
                aria-label={label}
                onClick={() => {
                  setPhoto(i);
                  setPlaying(false);
                  setVideoError(false);
                }}
              >
                <img alt="" src={root + file} />
                {i === 0 && <Play size={17} color="white" fill="white" />}
              </button>
            ))}
          </div>
        </div>
        <ProductOverview bookmarks={bookmarks} />
      </div>
      <nav className="project-nav" aria-label="产品详情">
        {Object.entries({
          "z1-story": "产品介绍",
          "z1-specs": "规格参数",
          "z1-faq": "常见问题",
        }).map(([id, title]) => (
          <a
            href={"#" + id}
            onClick={jumpToSection}
            key={id}
            aria-current={id === active ? "location" : undefined}
          >
            {title}
          </a>
        ))}
      </nav>
      <section id="z1-story" className="ap-section">
        <div className="project-story">
          <div>
            <h2>镜腿里藏着一对扬声器</h2>
            <p>
              跑步时想听配速，骑行时需要留意身边的声音。Z1
              把定向扬声器装在两侧镜腿，保留开放的耳道。手机或手表连上蓝牙后，可以把训练提示传到耳边。
            </p>
            <p>品牌介绍的 AI 功能用于通话降噪，训练提示来自配套运动应用。</p>
            <a
              className="ap-action"
              href={root + "z1-introduction.mov"}
              download
            >
              下载品牌原片（MOV，约 15 MB）
            </a>
          </div>
          <img
            src={root + "open-ear.jpg"}
            alt="Z1 镜腿定向听音示意"
            loading="lazy"
          />
        </div>
        <div className="z1-features">
          {features.map(([title, text]) => (
            <article key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="z1-specs" className="ap-section z1-specs">
        <div className="ap-kicker">Z1 / 产品速览</div>
        <h2>Z1 产品参数</h2>
        <dl>
          {[{ label: "产品型号", value: z1.name }, ...z1.specs].map(
            ({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
          )}
        </dl>
        <p className="ap-muted">
          参数来自 CYBERSIGHT 的产品资料，AidaPass 尚未独立实测。
        </p>
        <div className="project-references">
          {z1.references.map(({ label, url }) => (
            <a href={url} key={url} target="_blank" rel="noopener noreferrer">
              {label} <ArrowUpRight size={14} aria-hidden="true" />
              <span className="sr-only">（新窗口）</span>
            </a>
          ))}
        </div>
      </section>

      <section id="z1-faq" className="ap-section">
        <h2>常见问题</h2>
        {faq.map(([question, answer]) => (
          <details key={question}>
            <summary>
              {question}
              <ChevronDown size={17} aria-hidden="true" />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </article>
  );
}
