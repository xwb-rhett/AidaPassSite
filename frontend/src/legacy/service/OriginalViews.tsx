import AbilityEngine from "../../pages/base/assessment/AbilityEngine";
import { useState } from "react";
import { useSite, Link } from "../../App";
import { HeroScene } from "../../pages/home/HeroScene";
import { PillarPortalStrip } from "../../pages/home/PillarPortalStrip";
import { AssessmentSection } from "../components/AssessmentSection";
import { GeekTerminal } from "../components/GeekTerminal";
import { NewsSection } from "../components/NewsSection";
import { LiteracySection } from "../components/LiteracySection";
import { GearSection } from "../components/GearSection";
import { ComputeSection } from "../components/ComputeSection";
import type { CourseModule, PillarId } from "@aidapass/shared/catalog";
import {ArrowLeft} from 'lucide-react';
export default function OriginalViews() {
  const { catalog, me, path, save, go, busy } = useSite();
  const [inspected, setInspected] = useState<CourseModule | null>(null);
  const select = (p: PillarId) => go(p === "home" ? "/" : `/${p}`);
  const enrolled = Object.keys(me.learning);
  const enroll = (id: string) => {
    void save((s) => {
      const learning = { ...s.learning };
      if (learning[id]) delete learning[id];
      else learning[id] = "selected";
      return { ...s, learning };
    });
  };
  const inspect = (c: CourseModule | null) => {
    setInspected(c);
    if (c) go(`/literacy/${c.id}`);
  };
  const course =
    catalog.courses.find((c) => c.id === path.split("/")[2]) || null;
  if (path.startsWith("/ability")) return <AbilityEngine />;
  return (
    <div className="bg-white text-[#0F172A]">
      {path === "/" ? (
        <>
          <HeroScene onSelectPillar={select} />
          <PillarPortalStrip onSelectPillar={select} />
          <div className="max-w-[1400px] mx-auto px-6 sm:px-10 py-8 border-x border-b border-[#0F172A]/15 bg-[#EFF4FF]"><h2 className="text-2xl font-bold mb-3">AI 能力分析引擎</h2><p className="mb-4 text-[#475569]">五项核心能力，独立成长诊断。选择匿名探索或完整测评，了解本次表现与下一步实践。</p><Link to="/ability">开始能力测评 →</Link></div>
          <AssessmentSection
            enrolledIds={enrolled}
            onToggleEnroll={enroll}
            onSelectCourseDetail={inspect}
            onOpenLiteracy={() => go("/literacy")}
          />
          <GeekTerminal onOpenCompute={() => go("/compute")} />
        </>
      ) : (
        <>
          <div className="max-w-[1400px] mx-auto border-x border-b border-[#0F172A]/15 px-6 sm:px-10 py-3.5 bg-[#F8FAFC] flex items-center justify-between gap-4" style={{backgroundImage:'linear-gradient(to right, rgba(15,23,42,.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,.035) 1px, transparent 1px)',backgroundSize:'24px 24px'}}>
            <button type="button" onClick={()=>go('/')} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#475569] hover:text-[#1D4ED8] transition-colors cursor-pointer"><ArrowLeft className="w-4 h-4"/><span>返回 AidaPass 首页门户</span></button>
            <div className="hidden sm:flex items-center gap-2 font-mono text-[11px] text-[#475569]"><span className="w-3 h-[2px] bg-[#1D4ED8]"/><span className="w-2 h-[2px] bg-[#F59E0B]"/><span className="w-1.5 h-[2px] bg-[#DC2626]"/><span className="ml-1 tracking-wider uppercase text-[#0F172A]/75">DECK · {path.split('/')[1]}</span></div>
          </div>
          {path.startsWith("/news") && <NewsSection isStandalone />}
          {path === "/literacy" && <div className="max-w-[1400px] mx-auto px-6 sm:px-10 py-6 border-b border-[#0F172A]/15"><Link to="/ability">AI 能力分析引擎 · 探索你的能力画像 →</Link></div>}
          {path.startsWith("/literacy") && (
            <LiteracySection
              isStandalone
              enrolledIds={enrolled}
              onToggleEnroll={enroll}
              onJumpToCompute={() => go("/compute")}
              recommendedCourseIds={
                me.recommendation?.recommendedCourseIds || []
              }
              inspectedCourse={course || inspected}
              onInspectCourse={(c) => {
                setInspected(c);
                if (!c) go("/literacy");
                else inspect(c);
              }}
            />
          )}
          {path.startsWith("/gear") && (
            <GearSection
              isStandalone
              bag={me.bag.flatMap((i) => {
                const p = catalog.gear.find((p) => p.id === i.productId);
                return p ? [{ product: p, quantity: i.quantity }] : [];
              })}
              onAddToBag={(p) => {
                void save((s) => {
                  const old = s.bag.find((i) => i.productId === p.id);
                  return {
                    ...s,
                    bag: old
                      ? s.bag.map((i) =>
                          i.productId === p.id
                            ? { ...i, quantity: Math.min(99, i.quantity + 1) }
                            : i,
                        )
                      : [...s.bag, { productId: p.id, quantity: 1 }],
                  };
                });
              }}
              onUpdateQty={(id, delta) => {
                void save((s) => ({
                  ...s,
                  bag: s.bag
                    .map((i) =>
                      i.productId === id
                        ? { ...i, quantity: Math.min(99, i.quantity + delta) }
                        : i,
                    )
                    .filter((i) => i.quantity > 0),
                }));
              }}
              onRemoveFromBag={(id) => {
                void save((s) => ({
                  ...s,
                  bag: s.bag.filter((i) => i.productId !== id),
                }));
              }}
              onClearBag={() => {
                void save((s) => ({ ...s, bag: [] }));
              }}
            />
          )}
          {path.startsWith("/compute") && (
            <>
              <ComputeSection isStandalone />
            </>
          )}
        </>
      )}
    </div>
  );
}
