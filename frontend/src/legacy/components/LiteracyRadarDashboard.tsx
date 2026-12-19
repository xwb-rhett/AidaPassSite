import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import * as d3 from 'd3';
import { DimensionMasteryItem, LiteracyDimensionId } from '@aidapass/shared/catalog';

interface LiteracyRadarDashboardProps {
  dimensions: DimensionMasteryItem[];
  answeredCount: number;
  totalQuestions: number;
  completed: boolean;
}

const RADAR_SIZE = 300;
const RADAR_CENTER = RADAR_SIZE / 2;
const RADAR_RADIUS = 92;
const RING_LEVELS = [25, 50, 75, 100];
const AZIMUTH_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);
const GAUGE_SEGMENTS = 16;

const DIM_CODE: Record<LiteracyDimensionId, string> = {
  prompt: 'PRM-01',
  cognition: 'COG-02',
  ethics: 'ETH-03',
  engineering: 'ENG-04',
  orchestration: 'ORC-05',
};

export function LiteracyRadarDashboard({
  dimensions,
  answeredCount,
  totalQuestions,
  completed,
}: LiteracyRadarDashboardProps) {
  const shouldReduceMotion = useReducedMotion();
  const [focusedDimId, setFocusedDimId] = useState<LiteracyDimensionId>('prompt');
  const [showProjected, setShowProjected] = useState(true);

  const focusedDim =
    dimensions.find((d) => d.id === focusedDimId) ?? dimensions[0];

  const overallCurrent = useMemo(() => {
    const sum = dimensions.reduce((acc, d) => acc + d.currentScore, 0);
    return Math.round(sum / dimensions.length);
  }, [dimensions]);

  const overallProjected = useMemo(() => {
    const sum = dimensions.reduce((acc, d) => acc + d.projectedScore, 0);
    return Math.round(sum / dimensions.length);
  }, [dimensions]);

  const radiusScale = useMemo(
    () => d3.scaleLinear().domain([0, 100]).range([0, RADAR_RADIUS]),
    []
  );

  const angleSlice = (Math.PI * 2) / dimensions.length;

  const currentRadarPath = useMemo(() => {
    const generator = d3
      .lineRadial<DimensionMasteryItem>()
      .radius((d) => radiusScale(d.currentScore))
      .angle((_, i) => i * angleSlice)
      .curve(d3.curveLinearClosed);
    return generator(dimensions) ?? '';
  }, [dimensions, radiusScale, angleSlice]);

  const projectedRadarPath = useMemo(() => {
    const generator = d3
      .lineRadial<DimensionMasteryItem>()
      .radius((d) => radiusScale(d.projectedScore))
      .angle((_, i) => i * angleSlice)
      .curve(d3.curveLinearClosed);
    return generator(dimensions) ?? '';
  }, [dimensions, radiusScale, angleSlice]);

  const getPoint = (value: number, index: number) => {
    const angle = index * angleSlice - Math.PI / 2;
    const r = radiusScale(value);
    return {
      x: RADAR_CENTER + r * Math.cos(angle),
      y: RADAR_CENTER + r * Math.sin(angle),
    };
  };

  const getPolarPoint = (radius: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: RADAR_CENTER + radius * Math.cos(rad),
      y: RADAR_CENTER + radius * Math.sin(rad),
    };
  };

  return (
    <div
      className="relative flex flex-col h-full bg-[#F8FAFC] text-[#0F172A] overflow-hidden"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(15, 23, 42, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.045) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Gundam Triad Top Deck Hairline */}
      <div className="h-[2px] w-full flex shrink-0" aria-hidden="true">
        <div className="flex-1 bg-[#1D4ED8]" />
        <div className="w-16 bg-[#F59E0B]" />
        <div className="w-8 bg-[#DC2626]" />
      </div>

      {/* Light Cockpit HUD Header Strip */}
      <div className="px-6 sm:px-8 py-3.5 bg-white/95 border-b border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-[12px] font-mono">
          <span className="text-[#1D4ED8] font-semibold tracking-wider">
            COCKPIT HUD · 素养战术仪
          </span>
          <span className="text-[#0F172A]/20">|</span>
          <span className="text-[#0F172A] tabular-nums">
            SYNC <strong className="text-[#1D4ED8]">{overallCurrent}%</strong>
            {showProjected && (
              <span className="text-[#D97706] ml-1.5">→ {overallProjected}%</span>
            )}
          </span>
          <span className="text-[#0F172A]/20 hidden sm:inline">|</span>
          <span className="text-[11px] text-[#475569] tabular-nums hidden sm:inline">
            {completed ? 'LOCKED' : `STEP 0${answeredCount}/0${totalQuestions}`}
          </span>
        </div>

        <div className="inline-flex items-center gap-1 p-0.5 bg-[#F4F6FA] border border-[#0F172A]/12 rounded-sm">
          <button
            type="button"
            onClick={() => setShowProjected(false)}
            className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !showProjected
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            实测矢量
          </button>
          <button
            type="button"
            onClick={() => setShowProjected(true)}
            className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showProjected
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            修课增幅
          </button>
        </div>
      </div>

      {/* Main Light Panoramic Cockpit Instrument Bay */}
      <div className="relative flex-1 p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-7 items-center">
        {/* Corner Deck Bracket Marks */}
        <span
          className="pointer-events-none absolute top-3 left-3 w-3.5 h-3.5 border-t border-l border-[#1D4ED8]/60"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute top-3 right-3 w-3.5 h-3.5 border-t border-r border-[#F59E0B]/80"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-3 left-3 w-3.5 h-3.5 border-b border-l border-[#1D4ED8]/60"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-3 right-3 w-3.5 h-3.5 border-b border-r border-[#DC2626]/75"
          aria-hidden="true"
        />

        {/* Left: Light Azimuth D3 Tactical Radar Scope */}
        <div className="md:col-span-6 flex flex-col items-center">
          <div className="relative w-full max-w-[290px]">
            <svg
              viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="浅色高达机舱风格 AI 素质五维战术雷达"
            >
              <defs>
                <radialGradient id="hudLightFill" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.08" />
                </radialGradient>
                <linearGradient id="hudLightSweep" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Outer Cockpit Azimuth Compass Ring */}
              <circle
                cx={RADAR_CENTER}
                cy={RADAR_CENTER}
                r={RADAR_RADIUS + 20}
                fill="none"
                stroke="#1D4ED8"
                strokeOpacity={0.28}
                strokeWidth={1}
                strokeDasharray="3 5"
              />
              <circle
                cx={RADAR_CENTER}
                cy={RADAR_CENTER}
                r={RADAR_RADIUS + 11}
                fill="#FFFFFF"
                fillOpacity={0.78}
                stroke="#0F172A"
                strokeOpacity={0.14}
                strokeWidth={1}
              />

              {/* Azimuth Degree Tick Marks */}
              {AZIMUTH_TICKS.map((deg) => {
                const isMajor = deg % 90 === 0;
                const isMid = deg % 45 === 0;
                const innerR = isMajor ? RADAR_RADIUS + 11 : RADAR_RADIUS + 14;
                const outerR = RADAR_RADIUS + (isMajor ? 22 : isMid ? 20 : 17);
                const p1 = getPolarPoint(innerR, deg);
                const p2 = getPolarPoint(outerR, deg);
                return (
                  <line
                    key={deg}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={isMajor ? '#D97706' : '#1D4ED8'}
                    strokeOpacity={isMajor ? 0.9 : isMid ? 0.55 : 0.28}
                    strokeWidth={isMajor ? 1.5 : 1}
                  />
                );
              })}

              {/* Animated Radar Sweep Sector Arc */}
              <g
                className={shouldReduceMotion ? '' : 'animate-hud-rotate'}
                style={{ transformOrigin: `${RADAR_CENTER}px ${RADAR_CENTER}px` }}
              >
                <path
                  d={`M ${RADAR_CENTER} ${RADAR_CENTER} L ${RADAR_CENTER} ${
                    RADAR_CENTER - RADAR_RADIUS - 10
                  } A ${RADAR_RADIUS + 10} ${RADAR_RADIUS + 10} 0 0 1 ${
                    RADAR_CENTER + (RADAR_RADIUS + 10) * Math.sin(Math.PI / 4)
                  } ${RADAR_CENTER - (RADAR_RADIUS + 10) * Math.cos(Math.PI / 4)} Z`}
                  fill="url(#hudLightSweep)"
                />
              </g>

              {/* Concentric Range Rings */}
              {RING_LEVELS.map((lvl) => {
                const pts = dimensions
                  .map((_, idx) => {
                    const pt = getPoint(lvl, idx);
                    return `${pt.x},${pt.y}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={lvl}
                    points={pts}
                    fill="none"
                    stroke="#0F172A"
                    strokeOpacity={lvl === 100 ? 0.24 : 0.1}
                    strokeWidth={lvl === 100 ? 1.2 : 0.8}
                  />
                );
              })}

              {/* Center Target Reticle Crosshair */}
              <line
                x1={RADAR_CENTER - 8}
                y1={RADAR_CENTER}
                x2={RADAR_CENTER + 8}
                y2={RADAR_CENTER}
                stroke="#D97706"
                strokeOpacity={0.8}
                strokeWidth={1.2}
              />
              <line
                x1={RADAR_CENTER}
                y1={RADAR_CENTER - 8}
                x2={RADAR_CENTER}
                y2={RADAR_CENTER + 8}
                stroke="#D97706"
                strokeOpacity={0.8}
                strokeWidth={1.2}
              />

              {/* Axes + Tactical Labels */}
              {dimensions.map((dim, idx) => {
                const endPt = getPoint(100, idx);
                const labelPt = getPoint(132, idx);
                const isFocused = dim.id === focusedDim.id;

                return (
                  <g key={dim.id}>
                    <line
                      x1={RADAR_CENTER}
                      y1={RADAR_CENTER}
                      x2={endPt.x}
                      y2={endPt.y}
                      stroke={isFocused ? '#1D4ED8' : '#0F172A'}
                      strokeOpacity={isFocused ? 0.65 : 0.14}
                      strokeWidth={isFocused ? 1.25 : 0.9}
                    />
                    <text
                      x={labelPt.x}
                      y={labelPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      onClick={() => setFocusedDimId(dim.id)}
                      className="cursor-pointer select-none"
                      fill={isFocused ? '#1D4ED8' : '#0F172A'}
                      fontSize="11"
                      fontWeight={isFocused ? '700' : '500'}
                      fontFamily="DM Sans, PingFang SC, sans-serif"
                    >
                      {dim.label}
                    </text>
                  </g>
                );
              })}

              {/* Projected Course Boost Envelope */}
              {showProjected && (
                <g transform={`translate(${RADAR_CENTER}, ${RADAR_CENTER})`}>
                  <motion.path
                    d={projectedRadarPath}
                    initial={false}
                    animate={{ d: projectedRadarPath }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { duration: 0.45, ease: [0.16, 1, 0.3, 1] }
                    }
                    fill="#F59E0B"
                    fillOpacity={0.11}
                    stroke="#D97706"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                </g>
              )}

              {/* Current Tactical Polygon */}
              <g transform={`translate(${RADAR_CENTER}, ${RADAR_CENTER})`}>
                <motion.path
                  d={currentRadarPath}
                  initial={false}
                  animate={{ d: currentRadarPath }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.45, ease: [0.16, 1, 0.3, 1] }
                  }
                  fill="url(#hudLightFill)"
                  stroke="#1D4ED8"
                  strokeWidth={2}
                />
              </g>

              {/* Diamond Target Markers on Vertices */}
              {dimensions.map((dim, idx) => {
                const pt = getPoint(dim.currentScore, idx);
                const isFocused = dim.id === focusedDim.id;
                const r = isFocused ? 5.5 : 4;
                const diamond = `${pt.x},${pt.y - r} ${pt.x + r},${pt.y} ${pt.x},${
                  pt.y + r
                } ${pt.x - r},${pt.y}`;
                return (
                  <g
                    key={`node-${dim.id}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setFocusedDimId(dim.id)}
                    onClick={() => setFocusedDimId(dim.id)}
                  >
                    {isFocused && (
                      <motion.circle
                        cx={pt.x}
                        cy={pt.y}
                        r={10}
                        initial={shouldReduceMotion ? false : { scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 0.85 }}
                        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                        fill="none"
                        stroke="#DC2626"
                        strokeWidth={1.1}
                        strokeDasharray="2 2"
                      />
                    )}
                    <polygon
                      points={diamond}
                      fill={isFocused ? '#DC2626' : '#1D4ED8'}
                      stroke="#FFFFFF"
                      strokeWidth={1.4}
                      className="transition-all duration-200"
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Light Segmented Cockpit Deck Gauges */}
        <div className="md:col-span-6 space-y-3.5">
          <div className="space-y-2.5">
            {dimensions.map((dim) => {
              const isFocused = dim.id === focusedDim.id;
              const delta = dim.projectedScore - dim.currentScore;
              const activeCells = Math.round((dim.currentScore / 100) * GAUGE_SEGMENTS);
              const projectedCells = Math.round((dim.projectedScore / 100) * GAUGE_SEGMENTS);

              return (
                <button
                  key={dim.id}
                  type="button"
                  onClick={() => setFocusedDimId(dim.id)}
                  className={`w-full text-left p-2.5 rounded-sm border transition-colors cursor-pointer ${
                    isFocused
                      ? 'bg-white border-[#1D4ED8] shadow-xs'
                      : 'bg-white/75 border-[#0F172A]/12 hover:border-[#1D4ED8]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px] mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-semibold text-[#1D4ED8]">
                        {DIM_CODE[dim.id]}
                      </span>
                      <span
                        className={
                          isFocused ? 'font-bold text-[#0F172A]' : 'font-medium text-[#0F172A]/85'
                        }
                      >
                        {dim.label}
                      </span>
                    </div>

                    <div className="font-mono text-[12px] tabular-nums flex items-center gap-1.5">
                      <span className="font-bold text-[#0F172A]">{dim.currentScore}%</span>
                      {showProjected && delta > 0 && (
                        <span className="text-[#D97706] text-[11px]">+{delta}%</span>
                      )}
                    </div>
                  </div>

                  {/* Discrete Light Cockpit LED Segment Bar */}
                  <div
                    className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1"
                    aria-hidden="true"
                  >
                    {Array.from({ length: GAUGE_SEGMENTS }).map((_, cellIdx) => {
                      const isCurrent = cellIdx < activeCells;
                      const isBoost = showProjected && !isCurrent && cellIdx < projectedCells;
                      let cellColor = 'bg-[#E2E8F0]';
                      if (isCurrent) {
                        cellColor = isFocused ? 'bg-[#1D4ED8]' : 'bg-[#0F172A]';
                      } else if (isBoost) {
                        cellColor = 'bg-[#F59E0B]/60';
                      }
                      return (
                        <motion.span
                          key={cellIdx}
                          initial={shouldReduceMotion ? false : { opacity: 0.25, scaleY: 0.6 }}
                          animate={{ opacity: 1, scaleY: 1 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : {
                                  duration: 0.24,
                                  delay: cellIdx * 0.015,
                                  ease: [0.16, 1, 0.3, 1],
                                }
                          }
                          className={`h-2 rounded-[1px] transition-colors duration-200 origin-bottom ${cellColor}`}
                        />
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Light Recessed Visor Target Readout */}
          <div className="p-3.5 bg-white border border-[#0F172A]/15 rounded-sm text-[12px] leading-relaxed">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#D97706] font-semibold mb-1">
              <span>TARGET LOCK · {DIM_CODE[focusedDim.id]}</span>
              <span className="tabular-nums text-[#1D4ED8]">
                {focusedDim.currentScore}% → {focusedDim.projectedScore}%
              </span>
            </div>
            <p className="text-[#475569]">
              <span className="font-semibold text-[#0F172A]">{focusedDim.label}：</span>
              {focusedDim.summary}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
