import { lazy, Suspense, useEffect } from "react";

import { focusPageHeading, useSite } from "../../App";

import { HeroScene } from "../home/HeroScene";
import { useLiveFeed } from "./useLiveFeed";
import { homeSections } from "../home/homeSections";
import { HomeDirectory } from "../home/HomeDirectory";
import { GearSpotlight } from "../home/GearSpotlight";
import { AbilitySpotlight } from "../base/assessment/AbilitySpotlight";
import { FrontlinePage } from "../frontline/FrontlinePage";
import { BasePage } from "../base/BasePage";
import { Gear } from "../gear/GearPage";
import { LatestNews } from "./Edition";
import { Missing } from "./BrandCommon";
import { PrivateArticleView } from "./ContentViews";
import { MissionConsole } from "./MissionConsole";
import "../../shared/styles/brand.css";
import "../../shared/styles/discovery.css";
const AbilityEngine = lazy(() => import("../base/assessment/AbilityEngine"));
const Energy = lazy(() => import("../energy/EnergyPage"));
const ProfilePage = lazy(() => import("../profile/ProfilePage"));
const AccountPage = lazy(() => import("../account/AccountPage"));
const WritePage = lazy(() =>
  import("../write/WritePage").then((m) => ({ default: m.WritePage })),
);

function Home() {
  const { catalog, go } = useSite();
  const filters = { q: "", tag: "", preview: true };
  const news = useLiveFeed({ section: "news", ...filters });
  const base = useLiveFeed({ section: "literacy", ...filters });
  const sections = homeSections(
    news.page?.items,
    base.page?.items ?? [],
    catalog.gear,
    Boolean(news.error && !news.page),
  );
  return (
    <>
      <HeroScene onSelectPillar={(p) => go(p === "home" ? "/" : `/${p}`)}>
        <HomeDirectory sections={sections} />
      </HeroScene>

      <AbilitySpotlight />

      <GearSpotlight />

      <LatestNews feed={news} />

      <MissionConsole energy />

      <div className="home-return">
        <a className="ap-action" href="#home-index">
          ↑ 返回栏目索引
        </a>
      </div>
    </>
  );
}

export default function BrandViews() {
  const { path } = useSite();
  useEffect(() => {
    const frame = requestAnimationFrame(focusPageHeading);
    return () => cancelAnimationFrame(frame);
  }, [path]);
  const [section, id] = path.slice(1).split("/");
  if (path === "/ability")
    return (
      <Suspense fallback={<p role="status">正在打开…</p>}>
        <AbilityEngine />
      </Suspense>
    );
  if (section === "write")
    return (
      <Suspense
        fallback={
          <div className="ap-state" role="status">
            正在准备编辑器…
          </div>
        }
      >
        <WritePage key={id} section={id === "literacy" ? "literacy" : "news"} />
      </Suspense>
    );
  if (section === "compute")
    return (
      <Suspense
        fallback={
          <div className="ap-state" role="status">
            正在打开能量仓…
          </div>
        }
      >
        <Energy />
      </Suspense>
    );
  return (
    <div className={path === "/" ? "ap-brand ap-home" : "ap-brand"}>
      {path === "/" ? (
        <Home />
      ) : (
        <>
          {section === "account" ? (
            <AccountPage />
          ) : section === "mine" && id && path === "/mine/" + id ? (
            <PrivateArticleView id={id} />
          ) : path === "/profile" || (section === "u" && id && path === "/u/" + id) ? (
            <ProfilePage key={path} publicId={section === "u" ? id : undefined} />
          ) : section === "news" ? (
            <FrontlinePage id={id} />
          ) : section === "literacy" ? (
            <BasePage id={id} />
          ) : section === "gear" ? (
            <Gear id={id} />
          ) : (
            <Missing />
          )}
        </>
      )}
    </div>
  );
}
