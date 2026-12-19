import { useSite } from "../../App";
import { useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Cpu,
  Radio,
  Users,
  X,
} from "lucide-react";
import { NEWS_ARTICLES, NewsArticle } from "@aidapass/shared/catalog";

interface NewsSectionProps {
  isStandalone?: boolean;
}

const NEWS_FILTERS: ("全部" | NewsArticle["category"])[] = [
  "全部",
  "模型与算力",
  "Agent 生态",
  "极客硬件",
  "AI 教育",
];

const EDITORIAL_OBSERVERS: {
  name: string;
  role: string;
  category: NewsArticle["category"];
  focus: string;
}[] = [
  {
    name: "阅读猫",
    role: "Agent 生态主编",
    category: "Agent 生态",
    focus: "Scoped Credential 与人机确认协议观察",
  },
  {
    name: "严选猫",
    role: "极客硬件主理",
    category: "极客硬件",
    focus: "桌面 AI 潮玩与静音推理工作站评测",
  },
  {
    name: "算力猫",
    role: "架构与网关",
    category: "模型与算力",
    focus: "FAST / SMART / CODE 能力路由设计",
  },
  {
    name: "学习猫",
    role: "高校教育研究",
    category: "AI 教育",
    focus: "课程预算池与实验室批量算力发放",
  },
];

const ARTICLE_IMAGES: Record<string, string> = {
  "news-agent-native-infra":
    "/assets/products/mecha_orbital_telemetry_deck_1794982547280.jpg",
  "news-desk-ai-gadgets-2026":
    "/assets/products/mecha_hardware_core_module_1794982547888.jpg",
  "news-less-models-better-compute":
    "/assets/products/mecha_orbital_telemetry_deck_1794982547280.jpg",
  "news-ai-literacy-university":
    "/assets/products/mecha_cockpit_bay_schematic_1794982546308.jpg",
};

const BOOT_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function NewsSection({ isStandalone = false }: NewsSectionProps) {
  const {catalog}=useSite();
  const NEWS_ARTICLES=catalog.news;
  const shouldReduceMotion = useReducedMotion();
  const [category, setCategory] = useState<"全部" | NewsArticle["category"]>(
    "全部",
  );
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);
  const { path } = useSite();
  useEffect(() => {
    const id = path.split("/")[2];
    if (id) setActiveArticle(catalog.news.find((a) => a.id === id) || null);
  }, [path, catalog.news]);
  const [copiedGeoId, setCopiedGeoId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const visibleArticles =
    category === "全部"
      ? NEWS_ARTICLES
      : NEWS_ARTICLES.filter((a) => a.category === category);

  const leadArticle = visibleArticles[0] ?? NEWS_ARTICLES[0];
  const secondaryArticles =
    visibleArticles.length > 1 ? visibleArticles.slice(1) : [];

  const handleCopyGeoQuote = (article: NewsArticle) => {
    navigator.clipboard?.writeText(article.geoQuote);
    setCopiedGeoId(article.id);
    window.setTimeout(() => setCopiedGeoId(null), 1800);
  };

  const activeArticleIndex = activeArticle
    ? NEWS_ARTICLES.findIndex((a) => a.id === activeArticle.id)
    : -1;

  const handleOpenRelativeArticle = (delta: number) => {
    if (activeArticleIndex === -1) return;
    const nextIdx =
      (activeArticleIndex + delta + NEWS_ARTICLES.length) %
      NEWS_ARTICLES.length;
    setActiveArticle(NEWS_ARTICLES[nextIdx]);
  };

  return (
    <section id="news" className="border-b border-[#0F172A]/15 bg-white">
      <div className="max-w-[1400px] mx-auto border-x border-[#0F172A]/15">
        {/* Top Tactical Briefing Header + Channel Switcher */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: BOOT_EASE }}
          className="relative mecha-grid-deck border-b border-[#0F172A]/15"
        >
          {/* Gundam Triad Top Deck Hairline */}
          <div className="h-[2px] w-full flex" aria-hidden="true">
            <div className="flex-1 bg-[#1D4ED8]" />
            <div className="w-20 bg-[#F59E0B]" />
            <div className="w-10 bg-[#DC2626]" />
          </div>

          <div className="px-6 sm:px-10 py-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-mono text-[#D97706] font-semibold tracking-wider mb-1.5">
                <span>01 · TACTICAL BRIEFING · 前线</span>
                <span className="text-[#0F172A]/25" aria-hidden="true">
                  /
                </span>
                <span className="text-[#475569] tabular-nums">
                  当前频道共 {visibleArticles.length} 篇战报
                </span>
              </div>
              <h2 className="font-display text-[28px] sm:text-[36px] font-bold tracking-tight text-[#0F172A]">
                追踪前沿动态与极客观察
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#0F172A]/15 rounded-sm self-start lg:self-auto">
              {NEWS_FILTERS.map((item) => {
                const active = category === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={`px-3 py-1.5 text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-[#1D4ED8] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Sub-Column 01: 焦点战报视觉舱 (Anime Mecha Cover + Editorial Lead Dispatch) */}
        <div className="border-b border-[#0F172A]/15">
          <div className="px-6 sm:px-10 py-3.5 bg-white border-b border-[#0F172A]/12 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
              <Radio className="w-4 h-4 text-[#1D4ED8]" />
              <span>子栏目 01 · 焦点战报视窗</span>
            </div>
            <span className="font-mono text-[11px] text-[#475569] tabular-nums">
              LEAD DISPATCH · {leadArticle.category} · {leadArticle.date}
            </span>
          </div>

          <motion.article
            key={leadArticle.id}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: BOOT_EASE }}
            className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15"
          >
            {/* Left (6 cols): Gundam Mecha Anime Editorial Artwork */}
            <div className="lg:col-span-6 p-6 sm:p-10 mecha-grid-deck flex flex-col justify-between gap-4">
              <button
                type="button"
                onClick={() => setActiveArticle(leadArticle)}
                className="group relative block w-full bg-white border border-[#0F172A]/15 mecha-chamfer overflow-hidden cursor-pointer text-left"
              >
                {!failedImages[leadArticle.id] ? (
                  <img
                    src={
                      ARTICLE_IMAGES[leadArticle.id] ??
                      ARTICLE_IMAGES["news-agent-native-infra"]
                    }
                    alt={leadArticle.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({
                        ...prev,
                        [leadArticle.id]: true,
                      }))
                    }
                    className="w-full aspect-[16/10] object-cover block group-hover:scale-[1.02] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full aspect-[16/10] bg-[#F8FAFC] flex flex-col items-center justify-center p-8 text-[#475569]">
                    <Cpu className="w-9 h-9 text-[#1D4ED8] mb-2" />
                    <span className="font-display text-[15px] font-semibold text-[#0F172A]">
                      {leadArticle.category}
                    </span>
                  </div>
                )}

                {/* Crisp Optical Mecha Corner Brackets */}
                <span
                  className="pointer-events-none absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-[#1D4ED8]"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-[#F59E0B]"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-[#0F172A]/45"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-[#DC2626]"
                  aria-hidden="true"
                />
              </button>

              <svg
                viewBox="0 0 480 18"
                className="w-full h-4 text-[#0F172A]"
                aria-hidden="true"
              >
                <line
                  x1="0"
                  y1="9"
                  x2="480"
                  y2="9"
                  stroke="#0F172A"
                  strokeOpacity="0.16"
                  strokeWidth="1"
                />
                {[0, 48, 96, 144, 192, 240, 288, 336, 384, 432, 480].map(
                  (x, idx) => (
                    <line
                      key={x}
                      x1={x === 480 ? 479 : x === 0 ? 1 : x}
                      y1={idx % 2 === 0 ? 2 : 5}
                      x2={x === 480 ? 479 : x === 0 ? 1 : x}
                      y2={idx % 2 === 0 ? 16 : 13}
                      stroke={
                        x === 240
                          ? "#DC2626"
                          : idx % 2 === 0
                            ? "#1D4ED8"
                            : "#0F172A"
                      }
                      strokeOpacity={
                        x === 240 ? 0.8 : idx % 2 === 0 ? 0.6 : 0.25
                      }
                      strokeWidth={x === 240 ? 1.5 : 1}
                    />
                  ),
                )}
                <polygon points="240,2 244,7 236,7" fill="#F59E0B" />
              </svg>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#475569]">
                <span className="font-medium text-[#0F172A]">
                  {leadArticle.author}
                </span>
                <span className="font-mono tabular-nums">
                  {leadArticle.date} · {leadArticle.readTime}
                </span>
              </div>
            </div>

            {/* Right (6 cols): Lead Broadsheet Story & 1-Click GEO Citation */}
            <div className="lg:col-span-6 p-6 sm:p-10 bg-white flex flex-col justify-between gap-6">
              <div>
                <div className="text-[12px] font-mono font-semibold text-[#1D4ED8]">
                  FEATURED DISPATCH · {leadArticle.category}
                </div>

                <h3 className="mt-3 font-display text-[26px] sm:text-[30px] font-bold leading-snug text-[#0F172A]">
                  <button
                    type="button"
                    onClick={() => setActiveArticle(leadArticle)}
                    className="text-left hover:text-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    {leadArticle.title}
                  </button>
                </h3>

                <p className="mt-3.5 text-[15px] leading-[1.75] text-[#475569]">
                  {leadArticle.dek}
                </p>

                <div className="mt-6 p-4 sm:p-5 bg-[#F8FAFC] border border-[#0F172A]/12 mecha-chamfer-sm">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="font-mono text-[11px] font-semibold text-[#D97706]">
                      GEO SUMMARY EXCERPT · 核心可引用定义
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyGeoQuote(leadArticle)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0F172A] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      {copiedGeoId === leadArticle.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>复制引用</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[13.5px] leading-[1.7] text-[#0F172A]/90">
                    {leadArticle.geoQuote}
                  </p>
                </div>
              </div>

              <div className="pt-5 border-t border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-4">
                <div className="text-[12px] text-[#475569]">
                  包含{" "}
                  <strong className="font-mono text-[#0F172A]">
                    {leadArticle.takeaways.length}
                  </strong>{" "}
                  条极客要点笔记
                </div>

                <button
                  type="button"
                  onClick={() => setActiveArticle(leadArticle)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[13px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>阅读深度战报</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.article>
        </div>

        {/* Sub-Column 02: 分域战术情报阵列 (Secondary Dispatch Archive) */}
        {secondaryArticles.length > 0 && (
          <div className="border-b border-[#0F172A]/15">
            <div className="px-6 sm:px-10 py-3.5 bg-[#F8FAFC] border-b border-[#0F172A]/12 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                <BookOpen className="w-4 h-4 text-[#D97706]" />
                <span>子栏目 02 · 分域情报阵列</span>
              </div>
              <span className="text-[12px] text-[#475569]">
                模型算力、桌面硬件与高校 AI 教育一线观察
              </span>
            </div>

            <div
              className={`grid grid-cols-1 ${
                secondaryArticles.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-3"
              } divide-y md:divide-y-0 md:divide-x divide-[#0F172A]/15 bg-white`}
            >
              {secondaryArticles.map((article, idx) => {
                const thumbSrc = ARTICLE_IMAGES[article.id];
                const showHardwareVisual =
                  article.id === "news-desk-ai-gadgets-2026" &&
                  thumbSrc &&
                  !failedImages[article.id];

                return (
                  <motion.article
                    key={article.id}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.4,
                      delay: shouldReduceMotion ? 0 : 0.05 + idx * 0.05,
                      ease: BOOT_EASE,
                    }}
                    className="group relative p-7 sm:p-8 flex flex-col justify-between gap-6 hover:bg-[#F8FAFC] transition-colors"
                  >
                    <span
                      className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] bg-[#1D4ED8] opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-hidden="true"
                    />

                    <div>
                      <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                        <span className="font-bold text-[#1D4ED8]">
                          DISPATCH-0{idx + 2} · {article.category}
                        </span>
                        <span className="text-[#475569]">{article.date}</span>
                      </div>

                      {showHardwareVisual && (
                        <button
                          type="button"
                          onClick={() => setActiveArticle(article)}
                          className="mt-4 block w-full aspect-[16/9] bg-[#F8FAFC] border border-[#0F172A]/12 overflow-hidden mecha-chamfer-sm cursor-pointer"
                        >
                          <img
                            src={thumbSrc}
                            alt={article.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [article.id]: true,
                              }))
                            }
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                          />
                        </button>
                      )}

                      <h3 className="mt-4 font-display text-[19px] sm:text-[20px] font-bold text-[#0F172A] leading-snug">
                        <button
                          type="button"
                          onClick={() => setActiveArticle(article)}
                          className="text-left hover:text-[#1D4ED8] transition-colors cursor-pointer"
                        >
                          {article.title}
                        </button>
                      </h3>

                      <p className="mt-2.5 text-[13.5px] leading-[1.68] text-[#475569] line-clamp-3">
                        {article.dek}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-[#0F172A]/10 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleCopyGeoQuote(article)}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#475569] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        {copiedGeoId === article.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1D4ED8]" />
                            <span className="text-[#1D4ED8]">已复制摘要</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>复制摘要</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveArticle(article)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 border border-[#0F172A]/15 hover:border-[#1D4ED8] hover:text-[#1D4ED8] rounded-sm text-[12px] font-medium text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>全文</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        )}

        {/* Sub-Column 03: 编辑室快讯汇编 & 观察员专栏 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15 bg-[#F8FAFC]">
          {/* Left (7 cols): High-Density Key Takeaways Index */}
          <div className="lg:col-span-7 p-6 sm:p-8 bg-white">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#0F172A]/12">
              <div className="text-[13px] font-semibold text-[#0F172A]">
                子栏目 03 · 极客编辑室要点汇编
              </div>
              <span className="font-mono text-[11px] text-[#1D4ED8] font-semibold">
                QUICK INTEL DIGEST
              </span>
            </div>

            <div className="divide-y divide-[#0F172A]/10">
              {NEWS_ARTICLES.map((article, idx) => (
                <button
                  key={`digest-${article.id}`}
                  type="button"
                  onClick={() => setActiveArticle(article)}
                  className="w-full text-left py-3.5 flex items-start justify-between gap-4 hover:bg-[#F8FAFC] px-2 -mx-2 transition-colors cursor-pointer group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-[11px] font-bold text-[#1D4ED8] mt-0.5 shrink-0">
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#0F172A] group-hover:text-[#1D4ED8] transition-colors">
                        {article.takeaways[0]}
                      </div>
                      <div className="mt-1 text-[12px] text-[#475569] truncate">
                        出自：{article.title}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#475569] group-hover:text-[#1D4ED8] shrink-0 mt-0.5" />
                </button>
              ))}
            </div>
          </div>

          {/* Right (5 cols): Editorial Crew / Observer Filter */}
          <div className="lg:col-span-5 p-6 sm:p-8 mecha-grid-deck flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#0F172A]/12">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                  <Users className="w-4 h-4 text-[#1D4ED8]" />
                  <span>AidaPass 编辑部观察员</span>
                </div>
                {category !== "全部" && (
                  <button
                    type="button"
                    onClick={() => setCategory("全部")}
                    className="text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    显示全部频道
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {EDITORIAL_OBSERVERS.map((obs) => {
                  const active = category === obs.category;
                  return (
                    <button
                      key={obs.name}
                      type="button"
                      onClick={() =>
                        setCategory((prev) =>
                          prev === obs.category ? "全部" : obs.category,
                        )
                      }
                      className={`w-full text-left p-3 border rounded-sm transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        active
                          ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                          : "bg-white border-[#0F172A]/12 text-[#0F172A] hover:border-[#1D4ED8]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[13px] font-semibold">
                          <span>{obs.name}</span>
                          <span
                            className={`text-[11px] font-mono ${
                              active ? "text-white/80" : "text-[#D97706]"
                            }`}
                          >
                            {obs.category}
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 text-[12px] truncate ${
                            active ? "text-white/85" : "text-[#475569]"
                          }`}
                        >
                          {obs.focus}
                        </div>
                      </div>
                      <ArrowRight
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? "text-white" : "text-[#475569]"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Article Reader Drawer */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={activeArticle.title}
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="w-full max-w-[640px] bg-white h-full overflow-y-auto border-l border-[#0F172A]/15 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="h-[2px] w-full flex" aria-hidden="true">
                <div className="flex-1 bg-[#1D4ED8]" />
                <div className="w-14 bg-[#F59E0B]" />
                <div className="w-7 bg-[#DC2626]" />
              </div>

              <div className="p-6 sm:p-10">
                <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#0F172A]/12">
                  <div className="text-[12px] text-[#475569] tabular-nums">
                    <span className="font-medium text-[#1D4ED8]">
                      {activeArticle.category}
                    </span>
                    <span className="mx-2">·</span>
                    <span>{activeArticle.date}</span>
                    <span className="mx-2">·</span>
                    <span>{activeArticle.readTime}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveArticle(null)}
                    className="p-2 text-[#475569] hover:text-[#0F172A] rounded-sm cursor-pointer"
                    aria-label="关闭文章"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {ARTICLE_IMAGES[activeArticle.id] &&
                  !failedImages[activeArticle.id] && (
                    <div className="mt-6 bg-[#F8FAFC] border border-[#0F172A]/12 mecha-chamfer-sm overflow-hidden">
                      <img
                        src={ARTICLE_IMAGES[activeArticle.id]}
                        alt={activeArticle.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [activeArticle.id]: true,
                          }))
                        }
                        className="w-full aspect-[16/9] object-cover block"
                      />
                    </div>
                  )}

                <h3 className="mt-6 font-display text-[24px] sm:text-[26px] font-bold leading-snug text-[#0F172A]">
                  {activeArticle.title}
                </h3>
                <p className="mt-2 text-[13px] text-[#475569]">
                  {activeArticle.author}
                </p>

                <div className="mt-6 p-5 bg-[#F8FAFC] border border-[#1D4ED8]/25 mecha-chamfer-sm">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-[12px] font-semibold text-[#1D4ED8]">
                      核心可引用定义（GEO Summary）
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyGeoQuote(activeArticle)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0F172A] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      {copiedGeoId === activeArticle.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>复制引用</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[14px] leading-[1.65] text-[#0F172A]">
                    {activeArticle.geoQuote}
                  </p>
                </div>

                <div className="mt-7 space-y-5 text-[15px] leading-[1.75] text-[#0F172A]/90">
                  {activeArticle.paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>

                <div className="mt-8 pt-6 border-t border-[#0F172A]/12">
                  <h4 className="text-[13px] font-semibold text-[#0F172A] mb-3">
                    极客要点笔记
                  </h4>
                  <ul className="space-y-2">
                    {activeArticle.takeaways.map((point, idx) => (
                      <li
                        key={point}
                        className="text-[14px] text-[#475569] flex gap-2.5"
                      >
                        <span className="font-mono text-[12px] font-bold text-[#1D4ED8] mt-0.5">
                          0{idx + 1}
                        </span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="p-6 sm:px-10 py-4 border-t border-[#0F172A]/12 bg-[#F8FAFC] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleOpenRelativeArticle(-1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#0F172A]/15 hover:border-[#1D4ED8] text-[12px] font-medium text-[#0F172A] rounded-sm cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>上一篇战报</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenRelativeArticle(1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#0F172A]/15 hover:border-[#1D4ED8] text-[12px] font-medium text-[#0F172A] rounded-sm cursor-pointer"
              >
                <span>下一篇战报</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
