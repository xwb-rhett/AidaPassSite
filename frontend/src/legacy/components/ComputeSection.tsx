import { useSite } from "../../App";
import {useSubmissionKey} from '../../shared/api/idempotency';
import { useEffect, useMemo, useState } from "react";
import * as d3 from "d3";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  Award,
  Check,
  Copy,
  Flame,
  KeyRound,
  Radar,
  Sparkles,
  Ticket,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { COMPUTE_TIERS, ComputeTier } from "@aidapass/shared/catalog";

interface ComputeSectionProps {
  isStandalone?: boolean;
}

type TimeRangeKey = "day" | "week" | "month";
type ChannelFilter = "ALL" | ComputeTier["code"];
type ApplyTrack = "个人极客体验" | "高校实验班" | "Agent 自动化";

interface VoucherCampaign {
  code: string;
  tag: string;
  title: string;
  bonusTokens: number;
  bonusLabel: string;
  detail: string;
  remainingLabel: string;
  accent: "blue" | "amber" | "red";
}

interface LeaderboardEntry {
  rank: string;
  name: string;
  orgType: string;
  tier: ComputeTier["code"];
  tokensM: number;
  trend: string;
  strategyNote: string;
  isVisitor?: boolean;
}

const VOUCHER_CAMPAIGNS: VoucherCampaign[] = [
  {
    code: "AIDA-GEEK-2026",
    tag: "限时活动 · 迎新福利",
    title: "2026 极客算力通行券",
    bonusTokens: 500000,
    bonusLabel: "+500,000 Tokens",
    detail: "支持 FAST / SMART / CODE / VISION 全档位抵扣，申领即刻入账。",
    remainingLabel: "今日余量 318 份",
    accent: "blue",
  },
  {
    code: "CAT-COMPUTE",
    tag: "生态联名 · 满额加赠",
    title: "算力猫日常加餐券",
    bonusTokens: 500000,
    bonusLabel: "+500,000 Tokens",
    detail: "适合日常对话、桌宠 Petti 接入与快速文档摘要实验。",
    remainingLabel: "活动进行中 · 可即时兑换",
    accent: "amber",
  },
  {
    code: "CAMPUS-2026",
    tag: "高校专项 · 教学补贴",
    title: "高校实验班共创大额券",
    bonusTokens: 1000000,
    bonusLabel: "+1,000,000 Tokens",
    detail: "面向金融科技、数字经济及 AI 素养课程班级批量实训发放。",
    remainingLabel: "秋季教学补贴开放中",
    accent: "red",
  },
];

const CHANNEL_MULTIPLIER: Record<ChannelFilter, number> = {
  ALL: 1,
  FAST: 0.36,
  SMART: 0.42,
  CODE: 0.24,
  VISION: 0.14,
};

const RANGE_SERIES: Record<
  TimeRangeKey,
  {
    label: string;
    peakUnit: string;
    peakSub: string;
    buckets: { slot: string; valueM: number; activeUsers: number }[];
  }
> = {
  day: {
    label: "今日 24H",
    peakUnit: "/ 小时",
    peakSub: "20:00 晚间实验高峰达峰",
    buckets: [
      { slot: "02:00", valueM: 3.2, activeUsers: 240 },
      { slot: "06:00", valueM: 2.8, activeUsers: 195 },
      { slot: "09:00", valueM: 8.6, activeUsers: 680 },
      { slot: "11:00", valueM: 12.4, activeUsers: 920 },
      { slot: "14:00", valueM: 14.9, activeUsers: 1090 },
      { slot: "16:00", valueM: 16.2, activeUsers: 1185 },
      { slot: "18:00", valueM: 13.1, activeUsers: 960 },
      { slot: "20:00", valueM: 18.4, activeUsers: 1340 },
      { slot: "22:00", valueM: 15.7, activeUsers: 1284 },
    ],
  },
  week: {
    label: "近 7 日",
    peakUnit: "/ 日",
    peakSub: "周五实训课集中调用达峰",
    buckets: [
      { slot: "周一", valueM: 64.2, activeUsers: 980 },
      { slot: "周二", valueM: 78.5, activeUsers: 1120 },
      { slot: "周三", valueM: 83.0, activeUsers: 1190 },
      { slot: "周四", valueM: 96.4, activeUsers: 1255 },
      { slot: "周五", valueM: 112.5, activeUsers: 1410 },
      { slot: "周六", valueM: 58.9, activeUsers: 840 },
      { slot: "周日", valueM: 74.1, activeUsers: 1045 },
    ],
  },
  month: {
    label: "本月累计",
    peakUnit: "/ 周",
    peakSub: "第 3 周黑客松与量化周达峰",
    buckets: [
      { slot: "第 1 周", valueM: 295.0, activeUsers: 1820 },
      { slot: "第 2 周", valueM: 368.4, activeUsers: 2140 },
      { slot: "第 3 周", valueM: 486.0, activeUsers: 2680 },
      { slot: "第 4 周", valueM: 432.8, activeUsers: 2490 },
    ],
  },
};

const BASE_LEADERBOARD: Omit<LeaderboardEntry, "rank">[] = [
  {
    name: "金融科技 24 级量化实验班",
    orgType: "高校班级池 · 120 席",
    tier: "CODE",
    tokensM: 3.84,
    trend: "+18%",
    strategyNote:
      "采用 CODE 档位编写 Python 回测脚本 + SMART 进行财报归因交叉核验。",
  },
  {
    name: "A2A 多智能体周报协同组",
    orgType: "极客团队",
    tier: "SMART",
    tokensM: 3.12,
    trend: "+24%",
    strategyNote:
      "主节点 SMART 拆解任务拓扑，子 Agent 使用 FAST 并行完成摘要清洗。",
  },
  {
    name: "Petti 桌宠创客开源社",
    orgType: "硬件工坊",
    tier: "FAST",
    tokensM: 2.75,
    trend: "+12%",
    strategyNote:
      "0.35s 低延迟 FAST 档位驱动桌面点阵伴侣语音反馈与构建状态播报。",
  },
  {
    name: "数字经济财报审计实验室",
    orgType: "教研小组",
    tier: "VISION",
    tokensM: 2.18,
    trend: "+9%",
    strategyNote: "VISION 档位直读复杂财报图表截图，生成结构化异常审计提示单。",
  },
];

const TIER_TEXT_COLOR: Record<ComputeTier["code"], string> = {
  FAST: "text-[#D97706]",
  SMART: "text-[#1D4ED8]",
  CODE: "text-[#0F172A]",
  VISION: "text-[#DC2626]",
};

const TIER_HEX: Record<ChannelFilter, string> = {
  ALL: "#1D4ED8",
  FAST: "#D97706",
  SMART: "#1D4ED8",
  CODE: "#0F172A",
  VISION: "#DC2626",
};

const ACCENT_BORDER: Record<VoucherCampaign["accent"], string> = {
  blue: "bg-[#1D4ED8]",
  amber: "bg-[#F59E0B]",
  red: "bg-[#DC2626]",
};

const BOOT_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const QUOTA_SEGMENTS = 16;
const MAX_DISPLAY_POOL = 4500000;

export function ComputeSection(_props: ComputeSectionProps) {
  const { catalog, submit, busy, me } = useSite();
  const COMPUTE_TIERS = catalog.tiers;
  const submissionKey=useSubmissionKey();
  const shouldReduceMotion = useReducedMotion();

  // Core live telemetry state
  const [totalProvided, setTotalProvided] = useState<number>(1482654200);
  const [userBalance, setUserBalance] = useState<number>(2450000);
  const [balanceDeltaAnim, setBalanceDeltaAnim] = useState<{
    key: number;
    amount: string;
  } | null>(null);
  const [activeUsersNow, setActiveUsersNow] = useState<number>(1284);
  const [timeRange, setTimeRange] = useState<TimeRangeKey>("day");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("ALL");
  const [surgeActive, setSurgeActive] = useState(false);
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);
  const [lockedBucketIdx, setLockedBucketIdx] = useState<number | null>(null);

  // Selected tier & leaderboard focus
  const [selectedTierCode, setSelectedTierCode] =
    useState<ComputeTier["code"]>("SMART");
  const [focusedTeamName, setFocusedTeamName] = useState<string>(
    BASE_LEADERBOARD[0].name,
  );

  // Voucher & activity state
  const [claimedCodes, setClaimedCodes] = useState<string[]>([]);
  const [customVoucherInput, setCustomVoucherInput] = useState("");
  const [voucherNotice, setVoucherNotice] = useState<string | null>(null);

  // Fast application state
  const [applyTrack, setApplyTrack] = useState<ApplyTrack>("个人极客体验");
  const [applyEmail, setApplyEmail] = useState("");
  const [applyOrg, setApplyOrg] = useState("");
  const [applyError, setApplyError] = useState<string | null>(null);
  const [issuedKey, setIssuedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Fixed demonstration figures; no random realtime claims.
  const triggerBalanceBoost = (bonus: number) => {
    setUserBalance((prev) => prev + bonus);
    setTotalProvided((prev) => prev + bonus);
    setBalanceDeltaAnim({
      key: Date.now(),
      amount: `+${(bonus / 1000).toLocaleString()}K`,
    });
    window.setTimeout(() => {
      setBalanceDeltaAnim(null);
    }, 1800);
  };

  const baseSeries = RANGE_SERIES[timeRange];
  const channelMult = CHANNEL_MULTIPLIER[channelFilter];
  const surgeMult = surgeActive ? 1.28 : 1;

  const computedBuckets = useMemo(() => {
    return baseSeries.buckets.map((b) => ({
      slot: b.slot,
      valueM: Number((b.valueM * channelMult * surgeMult).toFixed(1)),
      activeUsers: Math.round(b.activeUsers * (surgeActive ? 1.18 : 1)),
    }));
  }, [baseSeries, channelMult, surgeMult, surgeActive]);

  const peakBucket = useMemo(() => {
    return computedBuckets.reduce(
      (best, cur) => (cur.valueM > best.valueM ? cur : best),
      computedBuckets[0],
    );
  }, [computedBuckets]);

  const activeBucketIdx =
    hoveredBucketIdx ??
    lockedBucketIdx ??
    computedBuckets.findIndex((b) => b.slot === peakBucket.slot);
  const activeBucket = computedBuckets[activeBucketIdx] ?? peakBucket;

  // D3 Geometry
  const chartW = 540;
  const chartH = 192;
  const pad = { top: 26, right: 20, bottom: 28, left: 42 };
  const innerW = chartW - pad.left - pad.right;
  const innerH = chartH - pad.top - pad.bottom;

  const { xScale, yScale, areaPath, linePath } = useMemo(() => {
    const slots = computedBuckets.map((b) => b.slot);
    const maxV = d3.max(computedBuckets, (d) => d.valueM) ?? 20;
    const xS = d3
      .scalePoint()
      .domain(slots)
      .range([14, innerW - 14]);
    const yS = d3
      .scaleLinear()
      .domain([0, maxV * 1.24])
      .range([innerH, 0]);

    const areaGen = d3
      .area<{ slot: string; valueM: number }>()
      .x((d) => xS(d.slot) ?? 0)
      .y0(innerH)
      .y1((d) => yS(d.valueM))
      .curve(d3.curveMonotoneX);

    const lineGen = d3
      .line<{ slot: string; valueM: number }>()
      .x((d) => xS(d.slot) ?? 0)
      .y((d) => yS(d.valueM))
      .curve(d3.curveMonotoneX);

    return {
      xScale: xS,
      yScale: yS,
      areaPath: areaGen(computedBuckets) ?? "",
      linePath: lineGen(computedBuckets) ?? "",
    };
  }, [computedBuckets, innerW, innerH]);

  const activeCx = xScale(activeBucket.slot) ?? 0;
  const activeCy = yScale(activeBucket.valueM);
  const activeLineColor = TIER_HEX[channelFilter];

  const quotaPct = Math.min(
    100,
    Math.round((userBalance / MAX_DISPLAY_POOL) * 100),
  );
  const activeSegments = Math.min(
    QUOTA_SEGMENTS,
    Math.max(2, Math.round((userBalance / MAX_DISPLAY_POOL) * QUOTA_SEGMENTS)),
  );

  // Radial gauge math for User Remaining Compute
  const dialR = 26;
  const dialCirc = 2 * Math.PI * dialR;
  const dialOffset = dialCirc * (1 - quotaPct / 100);

  // Dynamic Leaderboard reacting to user balance & voucher boosts
  const leaderboard = useMemo<LeaderboardEntry[]>(() => {
    const visitorTokensM = Number((userBalance / 1000000).toFixed(2));
    const combined: Omit<LeaderboardEntry, "rank">[] = [
      ...BASE_LEADERBOARD,
      {
        name: applyOrg.trim() || "当前访客工作台（你）",
        orgType: issuedKey ? "极速申领已激活" : "实时账户排行",
        tier: selectedTierCode,
        tokensM: visitorTokensM,
        trend: claimedCodes.length > 0 || issuedKey ? "↑ 跃升中" : "在线",
        strategyNote: `当前配置主力档位 ${selectedTierCode}，可通过下方活动算力券继续提升可用池规模。`,
        isVisitor: true,
      },
    ].sort((a, b) => b.tokensM - a.tokensM);

    return combined.map((item, idx) => ({
      ...item,
      rank: `0${idx + 1}`,
    }));
  }, [userBalance, applyOrg, issuedKey, selectedTierCode, claimedCodes.length]);

  const lockedTeam =
    leaderboard.find((t) => t.name === focusedTeamName) ?? leaderboard[0];

  const handleClaimCampaign = (campaign: VoucherCampaign) => {
    if (claimedCodes.includes(campaign.code)) {
      setVoucherNotice(`算力券 ${campaign.code} 已领取入账，无需重复兑换。`);
      return;
    }
    setClaimedCodes((prev) => [...prev, campaign.code]);
    triggerBalanceBoost(campaign.bonusTokens);
    setVoucherNotice(
      `已入账 ${campaign.bonusLabel}（口令 ${campaign.code}），你的剩余算力与排行榜已实时刷新。`,
    );
  };

  const handleRedeemCustomCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = customVoucherInput.trim().toUpperCase();
    if (!code) {
      setVoucherNotice("请输入活动算力券口令，如 AIDA-GEEK-2026。");
      return;
    }
    const matched = VOUCHER_CAMPAIGNS.find((c) => c.code === code);
    if (matched) {
      handleClaimCampaign(matched);
      setCustomVoucherInput("");
      return;
    }
    setVoucherNotice(
      "可尝试口令：AIDA-GEEK-2026、CAT-COMPUTE 或 CAMPUS-2026。",
    );
  };

  const handleFastApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyError(null);
    try {
      const record = await submit("compute", {
        idempotencyKey: submissionKey([applyEmail.trim(),applyOrg,selectedTierCode,applyTrack]),
        email: applyEmail.trim(),
        name: applyOrg,
        tier: selectedTierCode,
        scenario:
          applyTrack === "高校实验班"
            ? "高校实验班"
            : applyTrack === "Agent 自动化"
              ? "Agent 自动化"
              : "个人实践",
        consent: true,
      });
      setIssuedKey(record.id);
    } catch (error) {
      setApplyError((error as Error).message);
    }
  };

  const handleCopyIssuedKey = () => {
    if (!issuedKey) return;
    navigator.clipboard?.writeText(issuedKey);
    setCopiedKey(true);
    window.setTimeout(() => setCopiedKey(false), 1800);
  };

  return (
    <section id="compute" className="border-b border-[#0F172A]/15 bg-white">
      <div className="max-w-[1400px] mx-auto border-x border-[#0F172A]/15">
        {/* Top Cockpit Command Bar + Animated Token Flow Conduit */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: BOOT_EASE }}
          className="relative mecha-grid-deck border-b border-[#0F172A]/15"
        >
          <div className="h-[2px] w-full flex" aria-hidden="true">
            <div className="flex-1 bg-[#1D4ED8]" />
            <div className="w-20 bg-[#F59E0B]" />
            <div className="w-10 bg-[#DC2626]" />
          </div>

          <div className="px-6 sm:px-10 py-6 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-mono font-semibold">
                <span className="text-[#1D4ED8]">
                  04 · COMPUTE HUB · 能量仓
                </span>
                <span className="text-[#0F172A]/25" aria-hidden="true">
                  /
                </span>
                <span className="text-[#D97706]">
                  限时活动：新极客直领 +500K 迎新算力券开放中
                </span>
              </div>
              <h2 className="mt-1.5 font-display text-[28px] sm:text-[34px] font-bold tracking-tight text-[#0F172A]">
                全网算力流动 · 即申即用
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
              {/* Interactive Peak Surge Simulator Switch */}
              <button
                type="button"
                onClick={() => setSurgeActive((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 border text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  surgeActive
                    ? "bg-[#DC2626] border-[#DC2626] text-white"
                    : "bg-white border-[#0F172A]/15 text-[#0F172A] hover:border-[#DC2626] hover:text-[#DC2626]"
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                <span>
                  {surgeActive ? "高峰压测中 · 还原常态" : "模拟晚高峰并发"}
                </span>
              </button>

              {/* Timeframe Switcher */}
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#0F172A]/15 rounded-sm">
                {(Object.keys(RANGE_SERIES) as TimeRangeKey[]).map((key) => {
                  const active = timeRange === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setTimeRange(key);
                        setLockedBucketIdx(null);
                      }}
                      className={`px-3 py-1 text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-[#1D4ED8] text-white"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {RANGE_SERIES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Interactive SVG Live Token Stream Conduit Bar */}
          <div className="px-6 sm:px-10 py-2.5 bg-white/85 border-t border-[#0F172A]/10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap min-w-0 items-center gap-2 text-[11.5px] font-mono text-[#475569]">
              <span className="font-semibold text-[#0F172A]">
                ROUTE TELEMETRY
              </span>
              <span className="text-[#0F172A]/25">|</span>
              <span>点击通道筛选全网曲线：</span>
              <div className="inline-flex flex-wrap items-center gap-1">
                {(
                  ["ALL", "FAST", "SMART", "CODE", "VISION"] as ChannelFilter[]
                ).map((ch) => {
                  const active = channelFilter === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannelFilter(ch)}
                      className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-sm transition-colors cursor-pointer ${
                        active
                          ? "bg-[#0F172A] text-white"
                          : "text-[#475569] hover:text-[#1D4ED8]"
                      }`}
                    >
                      {ch === "ALL" ? "全网汇总" : ch}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animated SVG Vector Pulse Packets */}
            <div
              className="hidden md:flex items-center gap-2 shrink-0"
              aria-hidden="true"
            >
              <span className="font-mono text-[10px] text-[#1D4ED8] font-semibold">
                TOKEN STREAM
              </span>
              <svg viewBox="0 0 180 14" className="w-44 h-3.5">
                <line
                  x1="2"
                  y1="7"
                  x2="178"
                  y2="7"
                  stroke="#0F172A"
                  strokeOpacity={0.14}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {!shouldReduceMotion && (
                  <>
                    <motion.rect
                      y="5"
                      width="10"
                      height="4"
                      rx="1"
                      fill={activeLineColor}
                      initial={{ x: 0, opacity: 0 }}
                      animate={{ x: [0, 170], opacity: [0, 1, 1, 0] }}
                      transition={{
                        duration: surgeActive ? 1.1 : 2.1,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                    />
                    <motion.rect
                      y="5"
                      width="6"
                      height="4"
                      rx="1"
                      fill="#F59E0B"
                      initial={{ x: 0, opacity: 0 }}
                      animate={{ x: [0, 174], opacity: [0, 1, 1, 0] }}
                      transition={{
                        duration: surgeActive ? 1.1 : 2.1,
                        delay: surgeActive ? 0.55 : 1.05,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                    />
                  </>
                )}
              </svg>
            </div>
          </div>
        </motion.div>

        {/* Row 1: 4 Core Real-Time KPIs with Radial Gauge & Floating Delta Pop */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#0F172A]/15 border-b border-[#0F172A]/15 bg-white">
          {/* 1. 已经提供了多少算力 */}
          <div className="p-6 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-mono font-semibold text-[#1D4ED8]">
                01 · 累计已提供算力
              </span>
              <Activity className="w-4 h-4 text-[#1D4ED8]" />
            </div>
            <div className="font-mono text-[24px] sm:text-[26px] font-bold text-[#0F172A] tabular-nums">
              {totalProvided.toLocaleString()}
            </div>
            <div className="text-[12px] text-[#475569] tabular-nums">
              Tokens {surgeActive ? "高峰并发流转中" : "演示数据 · 非真实计量"}
            </div>
          </div>

          {/* 2. 用户还有多少算力 (with SVG Radial Arc + Animated Floating Delta) */}
          <div className="relative p-6 flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-mono font-semibold text-[#0F172A]">
                  02 · 我的剩余算力
                </span>
              </div>
              <div className="relative font-mono text-[23px] sm:text-[25px] font-bold text-[#1D4ED8] tabular-nums">
                {userBalance.toLocaleString()}
                <AnimatePresence>
                  {balanceDeltaAnim && (
                    <motion.span
                      key={balanceDeltaAnim.key}
                      initial={
                        shouldReduceMotion
                          ? { opacity: 1 }
                          : { opacity: 0, y: 6 }
                      }
                      animate={{ opacity: 1, y: -18 }}
                      exit={{ opacity: 0, y: -26 }}
                      transition={{ duration: 0.7, ease: BOOT_EASE }}
                      className="pointer-events-none absolute right-0 top-0 font-mono text-[13px] font-bold text-[#D97706]"
                    >
                      {balanceDeltaAnim.amount}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
              <div
                className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-0.5 pt-0.5"
                aria-hidden="true"
              >
                {Array.from({ length: QUOTA_SEGMENTS }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-[1px] transition-colors duration-200 ${
                      idx < activeSegments ? "bg-[#1D4ED8]" : "bg-[#E2E8F0]"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Compact Futuristic Radial Dial */}
            <div className="relative w-16 h-16 shrink-0">
              <svg
                viewBox="0 0 64 64"
                className="w-full h-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="32"
                  cy="32"
                  r={dialR}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="5"
                />
                <motion.circle
                  cx="32"
                  cy="32"
                  r={dialR}
                  fill="none"
                  stroke="#1D4ED8"
                  strokeWidth="5"
                  strokeDasharray={dialCirc}
                  initial={false}
                  animate={{ strokeDashoffset: dialOffset }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.45, ease: BOOT_EASE }
                  }
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center font-mono text-[12px] font-bold text-[#0F172A] tabular-nums">
                {quotaPct}%
              </div>
            </div>
          </div>

          {/* 3. 当前活跃人数 */}
          <div className="p-6 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-mono font-semibold text-[#D97706]">
                03 · 当前活跃人数
              </span>
              <Users className="w-4 h-4 text-[#D97706]" />
            </div>
            <div className="font-mono text-[24px] sm:text-[26px] font-bold text-[#0F172A] tabular-nums">
              {activeUsersNow.toLocaleString()} 人
            </div>
            <div className="text-[12px] text-[#475569] tabular-nums">
              极客开发者 {Math.round(activeUsersNow * 0.65)} · 高校实验班{" "}
              {activeUsersNow - Math.round(activeUsersNow * 0.65)}
            </div>
          </div>

          {/* 4. 趋势峰值 */}
          <div className="p-6 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-mono font-semibold text-[#DC2626]">
                04 · {baseSeries.label}峰值
              </span>
              <TrendingUp className="w-4 h-4 text-[#DC2626]" />
            </div>
            <div className="font-mono text-[24px] sm:text-[26px] font-bold text-[#0F172A] tabular-nums">
              {peakBucket.valueM}M {baseSeries.peakUnit}
            </div>
            <div className="text-[12px] text-[#475569]">
              {channelFilter === "ALL"
                ? baseSeries.peakSub
                : `${channelFilter} 档位在 ${peakBucket.slot} 达峰`}
            </div>
          </div>
        </div>

        {/* Row 2: 12-Col Cockpit Main Bay — Interactive Trend & Leaderboard (7 cols) | Fast Application Entry (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15 border-b border-[#0F172A]/15">
          {/* Left (7 cols): Morphing D3 Chart with Crosshair Lock + Interactive Leaderboard */}
          <div className="lg:col-span-7 p-6 sm:p-8 bg-white space-y-7">
            {/* Trend & Peak Chart */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <div className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                    INTERACTIVE TELEMETRY · 悬停或点击节点锁定准星
                  </div>
                  <div className="text-[14px] font-semibold text-[#0F172A]">
                    {baseSeries.label}
                    {channelFilter === "ALL"
                      ? "全网"
                      : ` ${channelFilter} 档位`}{" "}
                    Token 吞吐走势
                  </div>
                </div>

                <div className="px-3 py-1.5 bg-[#F8FAFC] border border-[#0F172A]/15 text-[12px] font-mono tabular-nums flex items-center gap-2.5">
                  <span className="text-[#475569]">{activeBucket.slot}</span>
                  <strong style={{ color: activeLineColor }}>
                    {activeBucket.valueM}M Tokens
                  </strong>
                  <span className="text-[#475569]">
                    {activeBucket.activeUsers} 人在线
                  </span>
                </div>
              </div>

              <div className="relative p-4 mecha-grid-deck border border-[#0F172A]/12 mecha-chamfer-sm">
                <span
                  className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l border-[#1D4ED8]/70"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b border-r border-[#DC2626]/70"
                  aria-hidden="true"
                />

                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-auto overflow-visible"
                  role="img"
                  aria-label="AidaPass 交互式算力流动趋势与峰值十字准星图表"
                >
                  <defs>
                    <linearGradient
                      id="tokenFlowArea"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={activeLineColor}
                        stopOpacity="0.26"
                      />
                      <stop
                        offset="100%"
                        stopColor={activeLineColor}
                        stopOpacity="0.02"
                      />
                    </linearGradient>
                  </defs>

                  <g transform={`translate(${pad.left}, ${pad.top})`}>
                    {yScale.ticks(4).map((t) => {
                      const y = yScale(t);
                      return (
                        <g key={t}>
                          <line
                            x1={0}
                            x2={innerW}
                            y1={y}
                            y2={y}
                            stroke="#0F172A"
                            strokeOpacity={0.08}
                            strokeDasharray="2 3"
                          />
                          <text
                            x={-8}
                            y={y}
                            textAnchor="end"
                            dominantBaseline="middle"
                            fill="#475569"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {t}M
                          </text>
                        </g>
                      );
                    })}

                    {/* Morphing Area & Curve */}
                    <motion.path
                      d={areaPath}
                      initial={false}
                      animate={{ d: areaPath }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { duration: 0.4, ease: BOOT_EASE }
                      }
                      fill="url(#tokenFlowArea)"
                    />
                    <motion.path
                      d={linePath}
                      initial={false}
                      animate={{ d: linePath }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { duration: 0.4, ease: BOOT_EASE }
                      }
                      fill="none"
                      stroke={activeLineColor}
                      strokeWidth={2.3}
                    />

                    {/* Dynamic Cockpit Crosshair Reticle tracking Active Node */}
                    <g className="pointer-events-none">
                      <motion.line
                        x1={activeCx}
                        x2={activeCx}
                        y1={0}
                        y2={innerH}
                        initial={false}
                        animate={{ x1: activeCx, x2: activeCx }}
                        transition={{ duration: 0.16, ease: BOOT_EASE }}
                        stroke={activeLineColor}
                        strokeOpacity={0.45}
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                      <motion.line
                        x1={0}
                        x2={innerW}
                        y1={activeCy}
                        y2={activeCy}
                        initial={false}
                        animate={{ y1: activeCy, y2: activeCy }}
                        transition={{ duration: 0.16, ease: BOOT_EASE }}
                        stroke={activeLineColor}
                        strokeOpacity={0.3}
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                      <motion.circle
                        cx={activeCx}
                        cy={activeCy}
                        r={10}
                        initial={false}
                        animate={{ cx: activeCx, cy: activeCy }}
                        transition={{ duration: 0.16, ease: BOOT_EASE }}
                        fill="none"
                        stroke="#DC2626"
                        strokeWidth={1.2}
                        strokeDasharray="2 2"
                      />
                    </g>

                    {/* Data Nodes + Interactive Hit Columns */}
                    {computedBuckets.map((d, idx) => {
                      const cx = xScale(d.slot) ?? 0;
                      const cy = yScale(d.valueM);
                      const isPeak = d.slot === peakBucket.slot;
                      const isTarget = idx === activeBucketIdx;

                      return (
                        <g
                          key={d.slot}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredBucketIdx(idx)}
                          onMouseLeave={() => setHoveredBucketIdx(null)}
                          onClick={() =>
                            setLockedBucketIdx((prev) =>
                              prev === idx ? null : idx,
                            )
                          }
                        >
                          {/* Generous invisible hit column for effortless scrubbing */}
                          <rect
                            x={cx - 18}
                            y={0}
                            width={36}
                            height={innerH + 22}
                            fill="transparent"
                          />

                          {isPeak && (
                            <text
                              x={cx}
                              y={cy - 14}
                              textAnchor="middle"
                              fill="#DC2626"
                              fontSize="9.5"
                              fontWeight="700"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              PEAK {d.valueM}M
                            </text>
                          )}

                          <circle
                            cx={cx}
                            cy={cy}
                            r={isTarget ? 5 : isPeak ? 4.5 : 3.2}
                            fill={isPeak ? "#DC2626" : activeLineColor}
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />

                          <text
                            x={cx}
                            y={innerH + 15}
                            textAnchor="middle"
                            fill={isTarget || isPeak ? "#0F172A" : "#475569"}
                            fontSize="10"
                            fontWeight={isTarget || isPeak ? "700" : "500"}
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {d.slot}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            </div>

            {/* Interactive Compute Leaderboard with Row Lock & Tier Sync */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0F172A]/12">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                  <Award className="w-4 h-4 text-[#D97706]" />
                  <span>全网算力消耗与创造力排行榜</span>
                </div>
                <span className="font-mono text-[11px] text-[#475569]">
                  点击任意团队行可查看其算力路由策略并一键对标
                </span>
              </div>

              <div className="overflow-x-auto border-b border-[#0F172A]/12">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#0F172A]/12 text-[#475569] font-mono text-[11px]">
                      <th className="py-2.5 px-3 font-semibold w-14">名次</th>
                      <th className="py-2.5 px-3 font-semibold">
                        团队 / 工作台
                      </th>
                      <th className="py-2.5 px-3 font-semibold">主力档位</th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        算力规模
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        动态
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F172A]/10">
                    {leaderboard.map((row) => {
                      const isLocked = lockedTeam.name === row.name;
                      return (
                        <motion.tr
                          key={row.name}
                          layout={!shouldReduceMotion}
                          onClick={() => setFocusedTeamName(row.name)}
                          className={`cursor-pointer transition-colors ${
                            isLocked
                              ? "bg-[#EFF4FF]"
                              : row.isVisitor
                                ? "bg-[#F8FAFC] font-medium"
                                : "hover:bg-[#F8FAFC]"
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-[#1D4ED8]">
                            #{row.rank}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="text-[#0F172A] font-medium">
                              {row.name}
                            </div>
                            <div className="text-[11px] text-[#475569]">
                              {row.orgType}
                            </div>
                          </td>
                          <td
                            className={`py-2.5 px-3 font-mono text-[12px] font-bold ${
                              TIER_TEXT_COLOR[row.tier]
                            }`}
                          >
                            {row.tier}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-[#0F172A] tabular-nums font-semibold">
                            {row.tokensM.toFixed(2)}M
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-[12px] text-[#D97706] tabular-nums">
                            {row.trend}
                          </td>
                        </motion.tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Locked Leaderboard Team Tactical Strategy Readout */}
              <div className="mt-3 p-3.5 bg-[#F8FAFC] border border-[#0F172A]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12px]">
                <div className="min-w-0">
                  <span className="font-mono text-[#1D4ED8] font-semibold mr-2">
                    LOCKED #{lockedTeam.rank} · {lockedTeam.name}
                  </span>
                  <span className="text-[#475569]">
                    {lockedTeam.strategyNote}
                  </span>
                </div>
                {!lockedTeam.isVisitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTierCode(lockedTeam.tier);
                      setChannelFilter(lockedTeam.tier);
                    }}
                    className="px-3 py-1.5 bg-white border border-[#0F172A]/15 hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-[#0F172A] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    同步使用 {lockedTeam.tier} 档位 →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right (5 cols): 5. 快速申请入口 (Fast Application Hub) */}
          <div className="lg:col-span-5 p-6 sm:p-8 mecha-grid-deck flex flex-col justify-between gap-6">
            <div className="p-6 bg-white border border-[#0F172A]/15 mecha-chamfer-sm space-y-5">
              <div className="pb-4 border-b border-[#0F172A]/12">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                  <Zap className="w-3.5 h-3.5" />
                  <span>05 · FAST APPLY · 30 秒极速申领</span>
                </div>
                <h3 className="mt-1.5 font-display text-[21px] font-bold text-[#0F172A]">
                  登记算力需求
                </h3>
                <p className="mt-1 text-[13px] text-[#475569]">
                  选择使用场景与档位，提交后保存为待处理记录。不会即时签发密钥、增加真实额度或发送邮件。
                </p>
              </div>

              <form onSubmit={handleFastApply} className="space-y-4">
                <div>
                  <label className="block text-[12px] font-medium text-[#0F172A] mb-1.5">
                    申请场景
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F8FAFC] border border-[#0F172A]/12 rounded-sm">
                    {(
                      [
                        "个人极客体验",
                        "高校实验班",
                        "Agent 自动化",
                      ] as ApplyTrack[]
                    ).map((track) => {
                      const active = applyTrack === track;
                      return (
                        <button
                          key={track}
                          type="button"
                          onClick={() => setApplyTrack(track)}
                          className={`py-1.5 px-2 text-[11.5px] font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? "bg-[#1D4ED8] text-white"
                              : "text-[#475569] hover:text-[#0F172A]"
                          }`}
                        >
                          {track}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#0F172A] mb-1.5">
                    首选能力档位（联动左侧波形）
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {COMPUTE_TIERS.map((tier) => {
                      const active = selectedTierCode === tier.code;
                      return (
                        <button
                          key={tier.code}
                          type="button"
                          onClick={() => {
                            setSelectedTierCode(tier.code);
                            setChannelFilter(tier.code);
                          }}
                          className={`py-2 px-2 border rounded-sm text-center transition-colors cursor-pointer ${
                            active
                              ? "bg-[#0F172A] border-[#0F172A] text-white"
                              : "bg-[#F8FAFC] border-[#0F172A]/12 text-[#0F172A] hover:border-[#1D4ED8]"
                          }`}
                        >
                          <div className="font-mono text-[12px] font-bold">
                            {tier.code}
                          </div>
                          <div
                            className={`font-mono text-[10px] ${
                              active ? "text-white/75" : "text-[#475569]"
                            }`}
                          >
                            {tier.pricePerMillion}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="fast-apply-email"
                    className="block text-[12px] font-medium text-[#0F172A] mb-1"
                  >
                    接收凭证邮箱 *
                  </label>
                  <input
                    id="fast-apply-email"
                    type="email"
                    value={applyEmail}
                    onChange={(e) => setApplyEmail(e.target.value)}
                    placeholder="geek@aidapass.com.cn 或高校邮箱"
                    className="w-full px-3 py-2 text-[13px] bg-[#F8FAFC] border border-[#0F172A]/15 rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fast-apply-org"
                    className="block text-[12px] font-medium text-[#0F172A] mb-1"
                  >
                    你的工作台 / 班级名称（同步进入左侧排行榜）
                  </label>
                  <input
                    id="fast-apply-org"
                    type="text"
                    value={applyOrg}
                    onChange={(e) => setApplyOrg(e.target.value)}
                    placeholder="如：金融科技 3 组 / 个人极客工作台"
                    className="w-full px-3 py-2 text-[13px] bg-[#F8FAFC] border border-[#0F172A]/15 rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                {applyError && (
                  <p className="text-[12px] text-[#DC2626] font-medium">
                    {applyError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-3 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[14px] font-semibold rounded-sm transition-colors cursor-pointer"
                >
                  提交算力需求 →
                </button>
              </form>

              {issuedKey && (
                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: BOOT_EASE }}
                  className="p-4 bg-[#EFF4FF] border border-[#1D4ED8]/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#1D4ED8]">
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>申请已记录 · 待处理</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyIssuedKey}
                      className="inline-flex items-center gap-1 text-[#0F172A] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      {copiedKey ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>复制记录编号</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="font-mono text-[12px] text-[#0F172A] bg-white px-2.5 py-1.5 border border-[#0F172A]/10 break-all">
                    {issuedKey}
                  </div>
                </motion.div>
              )}
            </div>

            <div className="p-4 bg-white border border-[#0F172A]/12 text-[12px] text-[#475569] leading-relaxed">
              <strong className="text-[#0F172A]">
                需求登记不等于服务开通；申请记录可在页面顶部“我的记录”查看。
              </strong>
            </div>
          </div>
        </div>

        {/* Row 3: 6. 当前优惠活动与算力券领取中心 */}
        <div className="bg-[#F8FAFC]">
          <div className="px-6 sm:px-10 py-4 bg-white border-b border-[#0F172A]/12 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#0F172A]">
              <Flame className="w-4 h-4 text-[#DC2626]" />
              <span>06 · 当前优惠活动与算力券专区（点击即领，可叠加累计）</span>
            </div>

            <form
              onSubmit={handleRedeemCustomCode}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={customVoucherInput}
                onChange={(e) => setCustomVoucherInput(e.target.value)}
                placeholder="输入优惠口令兑换"
                className="px-3 py-1.5 text-[12px] font-mono bg-[#F8FAFC] border border-[#0F172A]/15 rounded-sm focus:outline-none focus:border-[#1D4ED8] w-44"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F172A] hover:bg-[#1D4ED8] text-white text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Ticket className="w-3.5 h-3.5" />
                <span>兑换</span>
              </button>
            </form>
          </div>

          {voucherNotice && (
            <div className="px-6 sm:px-10 py-2.5 bg-[#EFF4FF] border-b border-[#1D4ED8]/20 text-[12.5px] font-medium text-[#1D4ED8]">
              {voucherNotice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#0F172A]/15">
            {VOUCHER_CAMPAIGNS.map((camp) => {
              const claimed = claimedCodes.includes(camp.code);
              return (
                <motion.div
                  key={camp.code}
                  whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                  transition={{ duration: 0.16, ease: BOOT_EASE }}
                  className="group relative p-6 sm:p-7 bg-white hover:bg-[#F8FAFC] transition-colors flex flex-col justify-between gap-5"
                >
                  <div
                    className={`absolute top-0 left-0 right-0 h-[2px] ${ACCENT_BORDER[camp.accent]}`}
                    aria-hidden="true"
                  />
                  <span
                    className="pointer-events-none absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b border-r border-[#1D4ED8] opacity-0 group-hover:opacity-75 transition-opacity"
                    aria-hidden="true"
                  />

                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-mono font-semibold text-[#D97706]">
                        {camp.tag}
                      </span>
                      <span className="text-[#475569]">
                        {camp.remainingLabel}
                      </span>
                    </div>

                    <div className="mt-2.5 font-display text-[19px] font-bold text-[#0F172A]">
                      {camp.title}
                    </div>

                    <div className="mt-1 font-mono text-[20px] font-bold text-[#1D4ED8] tabular-nums">
                      {camp.bonusLabel}
                    </div>

                    <p className="mt-2 text-[13px] text-[#475569] leading-relaxed">
                      {camp.detail}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#0F172A]/10 flex items-center justify-between gap-3">
                    <span className="font-mono text-[12px] font-semibold text-[#0F172A]">
                      口令：{camp.code}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleClaimCampaign(camp)}
                      disabled={claimed}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-sm text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        claimed
                          ? "bg-[#EFF4FF] text-[#1D4ED8] border border-[#1D4ED8]/25 cursor-default"
                          : "bg-[#1D4ED8] hover:bg-[#0F172A] text-white cursor-pointer"
                      }`}
                    >
                      {claimed ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>已领入账</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>一键领取</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
