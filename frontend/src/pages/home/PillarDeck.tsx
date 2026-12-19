import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { ArrowRight } from "lucide-react";
import { Link } from "../../App";
import type { HomeSection } from "./homeSections";
import { useDeckReflection } from "./useDeckReflection";
import "./pillar-deck.css";

// Match --pd-strip and --pd-overlap in pillar-deck.css.
const STRIP = 177;
const OVERLAP = 26;

export function PillarDeck({ sections: items }: { sections: HomeSection[] }) {
  const [open, setOpen] = useState(0);
  const trayRef = useRef<HTMLDivElement>(null);
  const reflectionRef = useDeckReflection();
  const [geo, setGeo] = useState({ cardW: 590, pull: 413 });

  /* 卡片宽度恒定，靠槽位腾位置 —— 与容器宽度同步 */
  const measure = useCallback(() => {
    const el = trayRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const base = items.length * STRIP - (items.length - 1) * OVERLAP;
    const pull = Math.max(0, Math.round(w - base));
    setGeo({ cardW: STRIP + pull, pull });
  }, [items.length]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);
  useEffect(() => {
    const el = trayRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  function expand(index: number) {
    // The collapsed button is replaced by a link. Focus the new title only
    // after React has mounted it, so the next Enter opens that column.
    flushSync(() => setOpen(index));
    trayRef.current
      ?.querySelector<HTMLAnchorElement>(".pd-slot[data-open] .pd-tab-name")
      ?.focus({ preventScroll: true });
  }

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const n = items.length;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      expand((index + (e.key === "ArrowRight" ? 1 : n - 1)) % n);
    } else if (e.key === "Escape") {
      e.preventDefault();
      expand(0);
    }
  };

  return (
    <section className="pd" aria-label="栏目索引">
      <div className="pd-reflection" ref={reflectionRef} aria-hidden="true" />
      <div className="pd-spine" aria-hidden="true">
        <div className="pd-spine-mark" />
        <div className="pd-engrave">
          <p className="pd-engrave-title">
            栏目<em>索引</em>
          </p>
        </div>
        <div className="pd-spine-ticks">
          {Array.from({ length: 18 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </div>

      <div
        className="pd-tray"
        ref={trayRef}
        style={{
          ["--pd-card-w" as string]: `${geo.cardW}px`,
          ["--pd-pull" as string]: `${geo.pull}px`,
        }}
      >
        <div className="pd-rail pd-rail--top" aria-hidden="true" />

        {items.map((it, i) => {
          const isOpen = i === open;
          const picksId = "pd-picks-" + it.code;
          const code = <span className="pd-tab-top" aria-hidden="true">0{i + 1}</span>;
          const ticks = (
            <span className="pd-ticks" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          );
          return (
            <div
              key={it.path}
              className={`pd-slot pd-slot--${it.color}`}
              data-open={isOpen || undefined}
              data-after={i > open || undefined}
              style={{ ["--pd-i" as string]: String(i) }}
            >
              <article className="pd-card" onKeyDown={(e) => onKeyDown(e, i)}>
                {isOpen ? (
                  <div className="pd-tab">
                    {code}
                    <Link to={it.path} className="pd-tab-name">
                      {it.title}
                    </Link>
                    <button
                      type="button"
                      className="pd-preview"
                      aria-controls={picksId}
                      aria-expanded="true"
                      aria-label={"查看" + it.title + "精选"}
                      onClick={() =>
                        document
                          .getElementById(picksId)
                          ?.querySelector("a")
                          ?.focus()
                      }
                    >
                      {ticks}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="pd-tab"
                    aria-controls={picksId}
                    aria-expanded="false"
                    aria-label={"展开" + it.title + "精选"}
                    onClick={() => expand(i)}
                  >
                    {code}
                    <span className="pd-tab-name">{it.title}</span>
                    <span className="pd-preview">{ticks}</span>
                  </button>
                )}
                <div
                  className="pd-face"
                  id={picksId}
                  inert={!isOpen ? true : undefined}
                >
                  <h3 className="sr-only">{it.title}精选</h3>
                  {it.picks.map((pick) => (
                    <Link key={pick.href} to={pick.href} className="pd-pick">
                      <span title={pick.title}>{pick.title}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ))}
                  {it.picks.length === 1 && it.picks[0].summary && (
                    <p className="pd-face-text">{it.picks[0].summary}</p>
                  )}
                  {!it.picks.length && (
                    <p className="pd-face-text">{it.empty}</p>
                  )}
                </div>
              </article>
            </div>
          );
        })}

        <div className="pd-rail pd-rail--bottom" aria-hidden="true" />
      </div>
    </section>
  );
}
