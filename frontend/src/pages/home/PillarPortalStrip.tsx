import { ArrowUpRight, AudioLines, Box, Radio, Zap } from 'lucide-react';
import type { PillarId } from '@aidapass/shared/catalog';
import './pillar-portal.css';

interface PillarPortalStripProps {
  onSelectPillar: (pillar: PillarId) => void;
}

const items = [
  { id: 'news', index: '01', title: '前线', description: '捕捉未来动向', code: 'SIGNAL', color: 'blue', icon: Radio },
  { id: 'literacy', index: '02', title: '基地', description: '集结同频玩家', code: 'BASE', color: 'white', icon: AudioLines },
  { id: 'gear', index: '03', title: '装备', description: '整备未来日常', code: 'HANGAR', color: 'red', icon: Box },
  { id: 'compute', index: '04', title: '能量仓', description: '为探索充能', code: 'ENERGY', color: 'yellow', icon: Zap },
] as const;

export function PillarPortalStrip({ onSelectPillar }: PillarPortalStripProps) {
  return (
    <section id="portal-directory" className="pillar-portals" aria-label="四大栏目导览">
      <div className="pillar-portals-grid">
        {items.map(({id,index,title,description,code,color,icon: Icon}) => (
          <button key={id} type="button" className={`pillar-card pillar-card--${color}`} onClick={() => onSelectPillar(id)}>
            <span className="pillar-card-top" aria-hidden="true"><span>{index} / {code}</span><span className="pillar-card-ticks"><i/><i/><i/></span></span>
            <span className="pillar-card-body"><span><span className="pillar-card-name">{title}</span><span className="pillar-card-description">{description}</span></span><span className="pillar-card-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.6}/></span></span>
            <span className="pillar-card-bottom" aria-hidden="true"><span>进入栏目</span><ArrowUpRight size={17}/></span>
          </button>
        ))}
      </div>
    </section>
  );
}
