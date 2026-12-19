import { PillarId } from '@aidapass/shared/catalog';
import { BrandMark } from './BrandMark';

interface FooterProps {
  onSelectPillar: (pillar: PillarId) => void;
}

const LINKS: { id: PillarId; num: string; label: string }[] = [
  { id: 'home', num: '00', label: '首页' },
  { id: 'news', num: '01', label: '前线' },
  { id: 'literacy', num: '02', label: '基地' },
  { id: 'gear', num: '03', label: '装备' },
  { id: 'compute', num: '04', label: '能量仓' },
];

export function Footer({ onSelectPillar }: FooterProps) {
  return (
    <footer className="site-footer">
      <div className="footer-rail" aria-hidden="true">
        <i /><i /><i />
      </div>
      <div className="footer-inner">
        <div className="footer-main">
          <div className="footer-brand">
            <div className="footer-mark">
              <BrandMark interactive={false} showWordmark={false} size="md" />
            </div>
            <div>
              <div className="footer-wordmark">
                AIDA<i aria-hidden="true" /><b>PASS</b>
                <span style={{ marginLeft: '0.7rem', color: 'var(--text)', fontWeight: 500, fontSize: '0.9rem' }}>
                  · 未来 AI 极客潮流
                </span>
              </div>
              <p className="footer-tagline">
                发现新鲜科技，探索极客玩法，整备你的未来日常。
              </p>
              <p className="footer-domain">aidapass.com.cn</p>
            </div>
          </div>

          <nav className="footer-nav" aria-label="页脚导航">
            {LINKS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPillar(item.id)}
              >
                <span aria-hidden="true">{item.num}</span>
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="footer-base">
          <div>
            <span>Powered by DigQuant Technology</span>
          </div>
          <div className="footer-colors" aria-hidden="true">
            <i /><i /><i />
          </div>
        </div>
      </div>
    </footer>
  );
}
