import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, useSite } from '../../App';
import { PillarId } from '@aidapass/shared/catalog';
import './hero.css';

interface HeroSceneProps {
  onSelectPillar: (pillar: PillarId) => void;
  children?: React.ReactNode;
}

const CAT_QUIPS: { text: string; target: PillarId; hint: string }[] = [
  { text: '想看 API 用量？', target: 'compute', hint: '打开能量仓' },
  { text: '试试给键盘换个手感', target: 'gear', hint: '看看选购要点' },
  { text: '今天想动手做点什么？', target: 'literacy', hint: '探索玩家基地' },
  { text: 'Agent 能帮你做什么？', target: 'news', hint: '前往前线' },
];

export function HeroScene({ onSelectPillar, children }: HeroSceneProps) {
  const { go } = useSite();
  const [catClicks, setCatClicks] = useState(0);
  const [showBubble, setShowBubble] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);

  const triggerCatInteraction = (advance: boolean) => {
    if (advance && showBubble) setCatClicks((c) => (c + 1) % CAT_QUIPS.length);
    setShowBubble(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setShowBubble(false), 8500);
  };

  useEffect(
    () => () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    },
    [],
  );

  const currentQuip = CAT_QUIPS[catClicks];

  return (
    <section className="home-stage">
      <div className="hero-grid">
        <div className="hero-copy">
          <h1 className="hero-title">
            <span>AI 时代的</span>
            <em>极客据点</em>
          </h1>
          <p className="hero-lead">从一个想法开始</p>
          <div className="hero-actions">
            <Link to="/literacy" className="ap-primary">
              去基地看玩法
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/ability" className="ap-action">
              测测 AI 能力
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-visual-inner">
            {!imgError ? (
              <img
                ref={imgRef}
                src="/assets/aistudio/hero1_58b99b1e.png"
                alt="AidaPass 四位年轻极客与趴卧的算力猫"
                referrerPolicy="no-referrer"
                fetchPriority="high"
                onLoad={() => setLoaded(true)}
                onError={() => setImgError(true)}
                style={{
                  opacity: loaded ? 1 : 0,
                  transition: 'opacity 500ms ease',
                }}
              />
            ) : (
              <div
                style={{
                  aspectRatio: '16 / 10',
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--surface)',
                  color: 'var(--mute)',
                  fontSize: 13,
                }}
              >
                AidaPass Manga Hero Scene
              </div>
            )}

            <div
              className="hero-cat"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setShowBubble(false);
              }}
            >
              <button
                type="button"
                aria-expanded={showBubble}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse')
                    triggerCatInteraction(false);
                }}
                onClick={() => triggerCatInteraction(true)}
                aria-label="与算力猫互动"
                title="摸摸算力猫"
              />
              {showBubble && (
                <button
                  type="button"
                  className="hero-cat-bubble"
                  onClick={() =>
                    currentQuip.target === 'gear'
                      ? go('/gear/mechanical-keyboard')
                      : onSelectPillar(currentQuip.target)
                  }
                >
                  <strong>{currentQuip.text}</strong>
                  <span>{currentQuip.hint} →</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {children ? (
        <div id="home-index" className="home-deck-stage">
          {children}
        </div>
      ) : null}
    </section>
  );
}
