import { ArrowRight, ChevronRight } from "lucide-react";
import { Link } from "../../App";
import { PillarDeck } from "./PillarDeck";
import type { HomeSection } from "./homeSections";

export function HomeDirectory({ sections }: { sections: HomeSection[] }) {
  return (
    <>
      <div className="home-deck--wide">
        <PillarDeck sections={sections} />
      </div>
      <nav className="home-deck--compact home-directory" aria-label="栏目索引">
        <h2>栏目索引</h2>
        <div>
          {sections.map(({ path, title, picks, empty }, i) => (
            <div key={path} className="home-directory-section">
              <Link to={path} className="home-directory-title">
                <small aria-hidden="true">0{i + 1}</small>
                <strong>{title}</strong>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {picks.length ? (
                <Link to={picks[0].href} className="home-directory-pick">
                  <span>{picks[0].title}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              ) : (
                <p>{empty}</p>
              )}
            </div>
          ))}
        </div>
      </nav>
    </>
  );
}
