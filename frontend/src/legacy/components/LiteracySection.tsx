import { useSite } from "../../App";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Compass,
  Cpu,
  Layers,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  CourseModule,
  LITERACY_COURSES,
  ROLE_ARCHETYPES,
  RoleArchetype,
} from "@aidapass/shared/catalog";

interface LiteracySectionProps {
  isStandalone?: boolean;
  enrolledIds: string[];
  onToggleEnroll: (courseId: string) => void;
  onJumpToCompute?: () => void;
  recommendedCourseIds?: string[];
  inspectedCourse?: CourseModule | null;
  onInspectCourse?: (course: CourseModule | null) => void;
}

const BOOT_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const TRACK_FILTERS: ("全部课程" | CourseModule["track"])[] = [
  "全部课程",
  "高校实验室",
  "Agent 实战",
  "素养基础",
  "创造力工坊",
];

const ROLE_META: Record<
  RoleArchetype["id"],
  { code: string; badge: string; accent: string; segments: number[] }
> = {
  thinker: {
    code: "UNIT-01",
    badge: "思辨与事实核查",
    accent: "#1D4ED8",
    segments: [14, 15, 13],
  },
  creator: {
    code: "UNIT-02",
    badge: "原型造物与多模态",
    accent: "#D97706",
    segments: [15, 14, 15],
  },
  organizer: {
    code: "UNIT-03",
    badge: "多 Agent 与预算治理",
    accent: "#DC2626",
    segments: [16, 15, 14],
  },
};

const HANGAR_IMAGE =
  "/assets/products/mecha_cockpit_bay_schematic_1794982546308.jpg";

export function LiteracySection({
  enrolledIds,
  onToggleEnroll,
  onJumpToCompute,
  recommendedCourseIds = [],
  inspectedCourse,
  onInspectCourse,
}: LiteracySectionProps) {
  const { catalog, submit, busy, me } = useSite();
  const LITERACY_COURSES = catalog.courses;
  const shouldReduceMotion = useReducedMotion();
  const [selectedRoleId, setSelectedRoleId] =
    useState<RoleArchetype["id"]>("thinker");
  const [trackFilter, setTrackFilter] = useState<
    "全部课程" | CourseModule["track"]
  >("全部课程");
  const [focusedCourseId, setFocusedCourseId] = useState<string>(
    LITERACY_COURSES[0].id,
  );
  const [selectedSyllabusIdx, setSelectedSyllabusIdx] = useState(0);
  const [internalCourse, setInternalCourse] = useState<CourseModule | null>(
    null,
  );
  const [hangarImgError, setHangarImgError] = useState(false);

  const activeCourseModal =
    inspectedCourse !== undefined ? inspectedCourse : internalCourse;
  const setActiveCourseModal = onInspectCourse ?? setInternalCourse;

  const selectedRole =
    ROLE_ARCHETYPES.find((r) => r.id === selectedRoleId) ?? ROLE_ARCHETYPES[0];
  const roleMeta = ROLE_META[selectedRole.id];

  const filteredCourses =
    trackFilter === "全部课程"
      ? LITERACY_COURSES
      : LITERACY_COURSES.filter((c) => c.track === trackFilter);

  const lockedCourse =
    filteredCourses.find((c) => c.id === focusedCourseId) ??
    filteredCourses[0] ??
    LITERACY_COURSES[0];

  useEffect(() => {
    setSelectedSyllabusIdx(0);
  }, [lockedCourse.id]);

  const activeSyllabusItem =
    lockedCourse.syllabus[selectedSyllabusIdx] ?? lockedCourse.syllabus[0];

  return (
    <section id="literacy" className="border-b border-[#0F172A]/15 bg-white">
      <div className="max-w-[1400px] mx-auto border-x border-[#0F172A]/15">
        {/* Top Command Hangar Split: Role Telemetry + Non-Figurative Mecha Cockpit Bay Visual */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: BOOT_EASE }}
          className="relative grid grid-cols-1 lg:grid-cols-12 border-b border-[#0F172A]/15 mecha-grid-deck"
        >
          {/* Gundam Triad Top Deck Hairline */}
          <div
            className="lg:col-span-12 h-[2px] w-full flex"
            aria-hidden="true"
          >
            <div className="flex-1 bg-[#1D4ED8]" />
            <div className="w-20 bg-[#F59E0B]" />
            <div className="w-10 bg-[#DC2626]" />
          </div>

          <div className="lg:col-span-7 px-6 sm:px-10 py-8 sm:py-10 flex flex-col justify-between gap-7 border-b lg:border-b-0 lg:border-r border-[#0F172A]/15">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-mono text-[#1D4ED8] font-semibold tracking-wider">
                <span>02 · PILOT ACADEMY · 基地</span>
                <span className="text-[#0F172A]/25" aria-hidden="true">
                  /
                </span>
                <span className="text-[#475569] tabular-nums">
                  已选整备课程 {enrolledIds.length} / {LITERACY_COURSES.length}
                </span>
              </div>

              <h2 className="mt-2.5 font-display text-[28px] sm:text-[36px] font-bold tracking-tight text-[#0F172A] leading-[1.18] [text-wrap:balance]">
                从思考者跃迁为智能组织者
              </h2>

              <p className="mt-3 text-[15px] leading-[1.7] text-[#475569] max-w-[640px]">
                <span className="font-semibold text-[#0F172A]">
                  {selectedRole.title}：
                </span>
                {selectedRole.definition}
              </p>
            </div>

            {/* Pilot Class Segmented Switcher */}
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-semibold text-[#475569] tracking-wider">
                驾驶员职阶切换 · PILOT CLASS SELECTOR
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {ROLE_ARCHETYPES.map((role, idx) => {
                  const active = role.id === selectedRole.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setSelectedRoleId(role.id)}
                      className={`group relative px-4 py-3 text-left border transition-colors cursor-pointer mecha-chamfer-sm ${
                        active
                          ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                          : "bg-white border-[#0F172A]/15 text-[#0F172A] hover:border-[#1D4ED8]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span
                          className={
                            active
                              ? "text-white/85"
                              : "text-[#1D4ED8] font-semibold"
                          }
                        >
                          0{idx + 1} · {role.enTitle}
                        </span>
                        <span
                          className={
                            active
                              ? "text-[#FDE68A]"
                              : "text-[#D97706] font-semibold"
                          }
                        >
                          {role.recommendedCapability}
                        </span>
                      </div>
                      <div className="mt-1 font-display text-[15px] font-bold">
                        {role.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Mecha Cockpit Calibration Bay Viewport */}
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-4 bg-white/80">
            <div className="relative group bg-[#F8FAFC] border border-[#0F172A]/15 mecha-chamfer overflow-hidden">
              {!hangarImgError ? (
                <img
                  src={HANGAR_IMAGE}
                  alt="AidaPass 未来感装甲校准舱与全息实训控制台"
                  referrerPolicy="no-referrer"
                  onError={() => setHangarImgError(true)}
                  className="w-full aspect-[16/10] object-cover block group-hover:scale-[1.015] transition-transform duration-300"
                />
              ) : (
                <div className="w-full aspect-[16/10] flex flex-col items-center justify-center p-6 text-[#475569]">
                  <Cpu className="w-8 h-8 text-[#1D4ED8] mb-2" />
                  <span className="font-display text-[14px] font-semibold text-[#0F172A]">
                    AidaPass Pilot Academy Hangar
                  </span>
                </div>
              )}

              {/* Subtle Optical Cockpit Corner Brackets */}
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
            </div>

            {/* Futuristic Optical Alignment Calibration Scale */}
            <svg
              viewBox="0 0 400 18"
              className="w-full h-4 text-[#0F172A]"
              aria-hidden="true"
            >
              <line
                x1="0"
                y1="9"
                x2="400"
                y2="9"
                stroke="#0F172A"
                strokeOpacity="0.16"
                strokeWidth="1"
              />
              {[0, 40, 80, 120, 160, 200, 240, 280, 320, 360, 400].map(
                (x, idx) => (
                  <line
                    key={x}
                    x1={x === 400 ? 399 : x === 0 ? 1 : x}
                    y1={idx % 2 === 0 ? 2 : 5}
                    x2={x === 400 ? 399 : x === 0 ? 1 : x}
                    y2={idx % 2 === 0 ? 16 : 13}
                    stroke={
                      x === 200
                        ? "#DC2626"
                        : idx % 2 === 0
                          ? "#1D4ED8"
                          : "#0F172A"
                    }
                    strokeOpacity={x === 200 ? 0.8 : idx % 2 === 0 ? 0.6 : 0.25}
                    strokeWidth={x === 200 ? 1.5 : 1}
                  />
                ),
              )}
              <polygon points="200,2 204,7 196,7" fill="#F59E0B" />
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-3 text-[12px]">
              <span className="font-mono text-[#0F172A] font-semibold">
                {roleMeta.code} · {selectedRole.catPersona}
              </span>
              <span className="text-[#475569]">
                推荐算力档位：
                <strong className="font-mono text-[#1D4ED8]">
                  {selectedRole.recommendedCapability}
                </strong>
              </span>
            </div>
          </div>
        </motion.div>

        {/* Sub-Column A: 驾驶员职阶能力蓝图与三阶航路图 */}
        <div className="border-b border-[#0F172A]/15">
          <div className="px-6 sm:px-10 py-4 bg-white border-b border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#0F172A]">
              <Compass className="w-4 h-4 text-[#1D4ED8]" />
              <span>子栏目 01 · 驾驶员职阶能力矩阵</span>
            </div>
            <span className="text-[12px] text-[#475569]">
              点击下方航路节点或能力维度切换查看各阶段核心素养与毕业产物
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15">
            {/* Interactive 3-Stage Mecha Progression SVG Schematic */}
            <div className="lg:col-span-5 p-6 sm:p-8 mecha-grid-deck flex flex-col justify-between gap-5">
              <div className="text-[12px] font-mono text-[#1D4ED8] font-semibold">
                EVOLUTION PATH · 三阶同步演进拓扑
              </div>

              <svg
                viewBox="0 0 420 230"
                className="w-full h-auto"
                role="img"
                aria-label="思考者到创造者再到智能组织者的三阶演进机甲拓扑图"
              >
                {/* Structural Grid Frame */}
                <rect
                  x="8"
                  y="8"
                  width="404"
                  height="214"
                  fill="#FFFFFF"
                  fillOpacity="0.88"
                  stroke="#0F172A"
                  strokeOpacity="0.14"
                  strokeWidth="1"
                />
                {/* Connecting Energy Conduits */}
                <line
                  x1="78"
                  y1="115"
                  x2="210"
                  y2="115"
                  stroke={selectedRoleId === "thinker" ? "#1D4ED8" : "#0F172A"}
                  strokeOpacity={selectedRoleId === "thinker" ? 0.8 : 0.25}
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                <line
                  x1="210"
                  y1="115"
                  x2="342"
                  y2="115"
                  stroke={
                    selectedRoleId === "organizer" ? "#DC2626" : "#1D4ED8"
                  }
                  strokeOpacity={selectedRoleId === "thinker" ? 0.25 : 0.75}
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />

                {/* Top Technical Alignment Line */}
                <path
                  d="M 24 38 L 110 38 L 122 48 L 396 48"
                  fill="none"
                  stroke="#1D4ED8"
                  strokeOpacity="0.25"
                  strokeWidth="1"
                />
                <text
                  x="26"
                  y="30"
                  fill="#475569"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  PILOT SYNC ARCHITECTURE · STAGE 01 → 03
                </text>

                {ROLE_ARCHETYPES.map((role, idx) => {
                  const cx = 78 + idx * 132;
                  const cy = 115;
                  const active = role.id === selectedRoleId;
                  const accentColor = ROLE_META[role.id].accent;
                  const hexPts = `${cx},${cy - 38} ${cx + 34},${cy - 19} ${cx + 34},${
                    cy + 19
                  } ${cx},${cy + 38} ${cx - 34},${cy + 19} ${cx - 34},${cy - 19}`;

                  return (
                    <g
                      key={role.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedRoleId(role.id)}
                    >
                      {active && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={48}
                          fill="none"
                          stroke={accentColor}
                          strokeOpacity="0.45"
                          strokeWidth="1.2"
                          strokeDasharray="4 3"
                        />
                      )}
                      <polygon
                        points={hexPts}
                        fill={active ? accentColor : "#F8FAFC"}
                        stroke={active ? "#0F172A" : "#0F172A"}
                        strokeOpacity={active ? 0.9 : 0.25}
                        strokeWidth={active ? 1.5 : 1}
                      />
                      <text
                        x={cx}
                        y={cy - 6}
                        textAnchor="middle"
                        fill={active ? "#FFFFFF" : "#1D4ED8"}
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        0{idx + 1}
                      </text>
                      <text
                        x={cx}
                        y={cy + 10}
                        textAnchor="middle"
                        fill={active ? "#FFFFFF" : "#0F172A"}
                        fontSize="12"
                        fontWeight="700"
                        fontFamily="DM Sans, PingFang SC, sans-serif"
                      >
                        {role.title}
                      </text>
                      <text
                        x={cx}
                        y={cy + 58}
                        textAnchor="middle"
                        fill={active ? accentColor : "#475569"}
                        fontSize="10"
                        fontWeight={active ? "700" : "500"}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {role.recommendedCapability}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="p-3.5 bg-white border border-[#0F172A]/12 text-[13px] text-[#475569]">
                <span className="font-mono text-[11px] font-semibold text-[#D97706] block mb-1">
                  CORE QUESTION · 核心追问
                </span>
                <span className="text-[#0F172A] font-medium">
                  “{selectedRole.coreQuestion}”
                </span>
              </div>
            </div>

            {/* Active Pilot Specification & Deliverable Bay */}
            <div className="lg:col-span-7 p-6 sm:p-8 bg-white flex flex-col justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#0F172A]/12">
                  <div>
                    <div className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                      {roleMeta.code} · {selectedRole.enTitle.toUpperCase()} ·{" "}
                      {roleMeta.badge}
                    </div>
                    <h3 className="mt-1 font-display text-[22px] font-bold text-[#0F172A]">
                      {selectedRole.title}核心能力规格
                    </h3>
                  </div>
                  <span className="font-mono text-[12px] font-semibold text-[#0F172A] tabular-nums">
                    算力协同档位：{selectedRole.recommendedCapability}
                  </span>
                </div>

                {/* 3 Competency Modules with Segmented LED Gauges */}
                <div className="mt-5 space-y-3">
                  {selectedRole.competencies.map((comp, idx) => {
                    const segActive = roleMeta.segments[idx] ?? 14;
                    return (
                      <div
                        key={comp}
                        className="p-3.5 bg-[#F8FAFC] border border-[#0F172A]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <span className="font-mono text-[11px] font-bold text-[#1D4ED8] mt-0.5 shrink-0">
                            MOD-0{idx + 1}
                          </span>
                          <span className="text-[14px] font-medium text-[#0F172A]">
                            {comp}
                          </span>
                        </div>

                        <div
                          className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-0.5 w-28 shrink-0"
                          aria-hidden="true"
                        >
                          {Array.from({ length: 16 }).map((_, cellIdx) => (
                            <span
                              key={cellIdx}
                              className={`h-1.5 rounded-[1px] ${
                                cellIdx < segActive
                                  ? "bg-[#1D4ED8]"
                                  : "bg-[#E2E8F0]"
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-[#EFF4FF]/65 border border-[#1D4ED8]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                    MISSION DELIVERABLE · 阶段实训产物
                  </div>
                  <div className="mt-1 text-[14px] font-medium text-[#0F172A]">
                    {selectedRole.sampleOutcome}
                  </div>
                </div>
                {onJumpToCompute && (
                  <button
                    type="button"
                    onClick={onJumpToCompute}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] hover:bg-[#1D4ED8] text-white text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>查看 {selectedRole.recommendedCapability} 算力</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-Column B: 模块化课程整备舱 (Filter + Hangar Roster + Briefing Deck) */}
        <div className="border-b border-[#0F172A]/15">
          <div className="px-6 sm:px-10 py-4 bg-[#F8FAFC] border-b border-[#0F172A]/15 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#0F172A]">
              <Layers className="w-4 h-4 text-[#D97706]" />
              <span>子栏目 02 · 模块化实训整备舱</span>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#0F172A]/12 rounded-sm self-start md:self-auto">
              {TRACK_FILTERS.map((track) => {
                const active = trackFilter === track;
                return (
                  <button
                    key={track}
                    type="button"
                    onClick={() => setTrackFilter(track)}
                    className={`px-3 py-1 text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15">
            {/* Left (5 cols): Interactive Course Selector Roster */}
            <div className="lg:col-span-5 divide-y divide-[#0F172A]/12 bg-white">
              {filteredCourses.map((course) => {
                const isSelected = lockedCourse.id === course.id;
                const enrolled = enrolledIds.includes(course.id);
                const isRecommended = recommendedCourseIds.includes(course.id);

                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => setFocusedCourseId(course.id)}
                    className={`relative w-full text-left p-6 transition-colors cursor-pointer block ${
                      isSelected
                        ? "bg-[#EFF4FF]/70"
                        : "bg-white hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {isSelected && (
                      <div
                        className="absolute top-0 left-0 right-0 h-[2px] flex"
                        aria-hidden="true"
                      >
                        <div className="flex-1 bg-[#1D4ED8]" />
                        <div className="w-10 bg-[#F59E0B]" />
                        <div className="w-5 bg-[#DC2626]" />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono">
                        <span className="font-bold text-[#1D4ED8] mr-2">
                          CRS-{course.index}
                        </span>
                        <span className="font-sans text-[#475569]">
                          {course.track} · {course.duration}
                        </span>
                      </span>
                      <span className="font-mono font-bold text-[#0F172A]">
                        {course.capabilityTier}
                      </span>
                    </div>

                    <div className="mt-2 font-display text-[17px] font-bold text-[#0F172A] leading-snug">
                      {course.title}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-[#475569] truncate">
                        {course.audience}
                      </span>
                      <span
                        className={`font-mono font-semibold shrink-0 ${
                          enrolled
                            ? "text-[#1D4ED8]"
                            : isRecommended
                              ? "text-[#D97706]"
                              : "text-[#475569]"
                        }`}
                      >
                        {enrolled
                          ? "● 已整备"
                          : isRecommended
                            ? "★ 测评推荐"
                            : "点击预览"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right (7 cols): Locked Course Tactical Briefing Bay */}
            <div className="lg:col-span-7 p-6 sm:p-10 bg-[#F8FAFC]/55 flex flex-col justify-between gap-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#0F172A]/12">
                  <div className="text-[12px] font-mono text-[#1D4ED8] font-semibold">
                    CRS-{lockedCourse.index} · {lockedCourse.track} ·{" "}
                    {lockedCourse.duration}
                  </div>
                  <div className="font-mono text-[12px] text-[#0F172A] tabular-nums">
                    算力配额：{lockedCourse.tokenQuotaHint} · 档位{" "}
                    {lockedCourse.capabilityTier}
                  </div>
                </div>

                <h3 className="mt-4 font-display text-[23px] sm:text-[26px] font-bold text-[#0F172A] leading-snug">
                  {lockedCourse.title}
                </h3>

                <p className="mt-2.5 text-[14px] leading-[1.7] text-[#475569]">
                  {lockedCourse.summary}
                </p>

                {/* Objectives + Interactive Week/Lab Stepper */}
                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="p-4 bg-white border border-[#0F172A]/12">
                    <div className="text-[12px] font-mono font-semibold text-[#1D4ED8] mb-2.5">
                      OBJECTIVES · 核心培养目标
                    </div>
                    <ul className="space-y-2">
                      {lockedCourse.objectives.map((obj) => (
                        <li
                          key={obj}
                          className="text-[13px] text-[#475569] leading-relaxed flex gap-2"
                        >
                          <span className="text-[#1D4ED8] font-bold shrink-0">
                            ◆
                          </span>
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 bg-white border border-[#0F172A]/12 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-[12px] font-mono font-semibold text-[#D97706] mb-2.5">
                        LAB STEPPER · 实验单元切换
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {lockedCourse.syllabus.map((item, sIdx) => {
                          const active = sIdx === selectedSyllabusIdx;
                          return (
                            <button
                              key={item.step}
                              type="button"
                              onClick={() => setSelectedSyllabusIdx(sIdx)}
                              className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-sm transition-colors cursor-pointer ${
                                active
                                  ? "bg-[#0F172A] text-white"
                                  : "bg-[#F4F6FA] text-[#475569] hover:text-[#0F172A]"
                              }`}
                            >
                              {item.step}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {activeSyllabusItem && (
                      <div className="pt-3 border-t border-[#0F172A]/10">
                        <div className="text-[13px] font-semibold text-[#0F172A]">
                          {activeSyllabusItem.topic}
                        </div>
                        <div className="mt-1 text-[13px] text-[#475569] leading-relaxed">
                          实验内容：{activeSyllabusItem.lab}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleEnroll(lockedCourse.id)}
                    className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-sm text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      enrolledIds.includes(lockedCourse.id)
                        ? "bg-[#EFF4FF] text-[#1D4ED8] border border-[#1D4ED8]/30"
                        : "bg-[#1D4ED8] text-white hover:bg-[#0F172A]"
                    }`}
                  >
                    {enrolledIds.includes(lockedCourse.id) && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {enrolledIds.includes(lockedCourse.id)
                        ? "已在学习路径中"
                        : "加入学习路径"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCourseModal(lockedCourse)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-[#0F172A]/20 hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-[13px] font-medium text-[#0F172A] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>展开完整大纲</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>

                {onJumpToCompute && (
                  <button
                    type="button"
                    onClick={onJumpToCompute}
                    className="text-[13px] font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    分配课程算力预算 →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-Column C: 端云协同实训闭环 */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#0F172A]/15 bg-[#F8FAFC]">
          <div className="p-6 sm:p-7 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] font-mono font-semibold text-[#1D4ED8]">
              <ShieldCheck className="w-4 h-4" />
              <span>STEP 01 · 班级预算隔离</span>
            </div>
            <p className="text-[13px] leading-relaxed text-[#475569]">
              教师可在实验开课前一键为 120 人班级签发受限 Scoped Key 与单人 500K
              Token 上限，避免账单失控。
            </p>
          </div>

          <div className="p-6 sm:p-7 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] font-mono font-semibold text-[#D97706]">
              <Cpu className="w-4 h-4" />
              <span>STEP 02 · 潮玩硬件联动</span>
            </div>
            <p className="text-[13px] leading-relaxed text-[#475569]">
              在「桌面电子潮玩工坊」中把学习成果烧录进 Petti 点阵桌宠，通过真实
              MQTT 触发构建与余额提醒。
            </p>
          </div>

          <div className="p-6 sm:p-7 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] font-mono font-semibold text-[#DC2626]">
              <Compass className="w-4 h-4" />
              <span>STEP 03 · 实时算力接驳</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] leading-relaxed text-[#475569]">
                完成课程整备后，直接进入算力控制台领取体验算力券。
              </p>
              {onJumpToCompute && (
                <button
                  type="button"
                  onClick={onJumpToCompute}
                  className="px-3.5 py-2 bg-[#0F172A] hover:bg-[#1D4ED8] text-white text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  算力台 →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Course Syllabus Slide-over Drawer */}
      {activeCourseModal && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={activeCourseModal.title}
          onClick={() => setActiveCourseModal(null)}
        >
          <div
            className="w-full max-w-[540px] bg-white h-full overflow-y-auto border-l border-[#0F172A]/15 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="h-[2px] w-full flex" aria-hidden="true">
                <div className="flex-1 bg-[#1D4ED8]" />
                <div className="w-14 bg-[#F59E0B]" />
                <div className="w-7 bg-[#DC2626]" />
              </div>

              <div className="p-6 sm:p-8">
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#0F172A]/12">
                  <div>
                    <div className="text-[12px] font-mono text-[#1D4ED8]">
                      CRS-{activeCourseModal.index} · {activeCourseModal.track}{" "}
                      · {activeCourseModal.duration} ·{" "}
                      {activeCourseModal.tokenQuotaHint}
                    </div>
                    <h3 className="mt-2 font-display text-[22px] font-bold text-[#0F172A]">
                      {activeCourseModal.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveCourseModal(null)}
                    className="p-2 text-[#475569] hover:text-[#0F172A] rounded-sm cursor-pointer"
                    aria-label="关闭课程大纲"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-6 space-y-6">
                  <div>
                    <h4 className="text-[13px] font-semibold text-[#0F172A] mb-2">
                      课程目标
                    </h4>
                    <ul className="space-y-2">
                      {activeCourseModal.objectives.map((obj) => (
                        <li
                          key={obj}
                          className="text-[14px] text-[#475569] leading-relaxed flex gap-2"
                        >
                          <span className="text-[#1D4ED8] font-semibold">
                            ◆
                          </span>
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-[13px] font-semibold text-[#0F172A] mb-3">
                      实验单元安排
                    </h4>
                    <div className="divide-y divide-[#0F172A]/[0.08] border border-[#0F172A]/15 bg-[#F8FAFC]/60">
                      {activeCourseModal.syllabus.map((item) => (
                        <div key={item.step} className="p-4">
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-mono font-semibold text-[#1D4ED8]">
                              {item.step}
                            </span>
                            <span className="text-[#475569]">{item.topic}</span>
                          </div>
                          <div className="mt-1.5 text-[14px] text-[#0F172A]">
                            {item.lab}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8 pt-5 border-t border-[#0F172A]/12 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onToggleEnroll(activeCourseModal.id)}
                className="px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[13px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {enrolledIds.includes(activeCourseModal.id)
                  ? "移出学习路径"
                  : "加入我的学习路径"}
              </button>

              {onJumpToCompute && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveCourseModal(null);
                    onJumpToCompute();
                  }}
                  className="px-4 py-2.5 text-[13px] font-medium text-[#1D4ED8] hover:bg-[#EFF4FF] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  分配课程算力预算 →
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
