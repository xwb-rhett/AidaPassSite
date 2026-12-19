import { PillarId } from "@aidapass/shared/catalog";
import { BrandMark } from "./BrandMark";
import { AvatarButton } from "./AvatarButton";
import { ActiveMarker } from "./ActiveMarker";
import { ThemePicker } from "./ThemePicker";

interface HeaderProps {
  activePillar: PillarId;
  onSelectPillar: (pillar: PillarId) => void;
}

const NAV_ITEMS: {
  id: Exclude<PillarId, "home">;
  num: string;
  label: string;
}[] = [
  { id: "news", num: "01", label: "前线" },
  { id: "literacy", num: "02", label: "基地" },
  { id: "gear", num: "03", label: "装备" },
  { id: "compute", num: "04", label: "能量仓" },
];

export function Header({ activePillar, onSelectPillar }: HeaderProps) {
  return (
    <header className="site-header">
      <div className="header-rail" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div className="header-inner">
        <a
          href="/"
          className="header-home"
          aria-label="返回 AidaPass 首页"
          aria-current={activePillar === "home" ? "page" : undefined}
          onClick={(event) => {
            event.preventDefault();
            onSelectPillar("home");
          }}
        >
          <BrandMark interactive={false} />
          <span className="header-home-label">首页</span>
        </a>

        <nav className="header-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const isActive = activePillar === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "location" : undefined}
                onClick={() => onSelectPillar(item.id)}
              >
                <span className="nav-index" aria-hidden="true">
                  {item.num}
                </span>
                {item.label}
                {isActive && <ActiveMarker group="main-nav" />}
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          {typeof window !== "undefined" && window.aidaTheme && <ThemePicker />}
          <AvatarButton />
        </div>
      </div>

      <nav className="header-mobile" aria-label="栏目切换">
        {NAV_ITEMS.map((item) => {
          const isActive = activePillar === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? "location" : undefined}
              onClick={() => onSelectPillar(item.id)}
            >
              <em aria-hidden="true">{item.num}</em>
              {item.label}
              {isActive && <ActiveMarker group="phone-nav" />}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
