import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, RefreshCw, Terminal, X } from 'lucide-react';

interface GeekTerminalProps {
  onOpenCompute: () => void;
}

interface ModelTelemetryRow {
  code: 'FAST' | 'SMART' | 'CODE' | 'VISION';
  route: string;
  baseMs: number;
  latencyMs: number;
  tps: number;
}

const INITIAL_MODELS: ModelTelemetryRow[] = [
  { code: 'FAST', route: 'aidapass-fast', baseMs: 38, latencyMs: 38, tps: 164 },
  { code: 'SMART', route: 'aidapass-smart', baseMs: 142, latencyMs: 142, tps: 78 },
  { code: 'CODE', route: 'aidapass-code', baseMs: 118, latencyMs: 118, tps: 92 },
  { code: 'VISION', route: 'aidapass-vision', baseMs: 186, latencyMs: 186, tps: 54 },
];

const CODE_BADGE_COLOR: Record<ModelTelemetryRow['code'], string> = {
  FAST: 'text-[#F59E0B]',
  SMART: 'text-[#60A5FA]',
  CODE: 'text-[#E2E8F0]',
  VISION: 'text-[#F87171]',
};

function jitter(base: number, span: number): number {
  return Math.max(18, Math.round(base + (Math.random() - 0.5) * span));
}

function formatClock(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

export function GeekTerminal({ onOpenCompute }: GeekTerminalProps) {
  const shouldReduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<ModelTelemetryRow[]>(INITIAL_MODELS);
  const [lastPing, setLastPing] = useState<string>(() => formatClock(new Date()));
  const [pingCount, setPingCount] = useState(1);
  const [isProbing, setIsProbing] = useState(false);

  const sampleLatency = () => {
    setModels((prev) =>
      prev.map((m) => ({
        ...m,
        latencyMs: jitter(m.baseMs, m.code === 'FAST' ? 10 : 24),
        tps: jitter(m.tps, 8),
      }))
    );
    setLastPing(formatClock(new Date()));
  };

  useEffect(() => {
    const interval = window.setInterval(() => {
      sampleLatency();
    }, open ? 2400 : 5000);
    return () => window.clearInterval(interval);
  }, [open]);

  const handleManualPing = () => {
    setIsProbing(true);
    sampleLatency();
    setPingCount((c) => c + 1);
    window.setTimeout(() => setIsProbing(false), 320);
  };

  const avgLatency = Math.round(
    models.reduce((sum, item) => sum + item.latencyMs, 0) / models.length
  );

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-label="AidaPass 极客终端"
            className="w-[calc(100vw-2.5rem)] sm:w-[372px] bg-[#0F172A] text-[#E2E8F0] border border-[#0F172A] shadow-xl rounded-sm overflow-hidden"
          >
            {/* Mecha Triad Top Hairline */}
            <div className="h-[2px] w-full flex" aria-hidden="true">
              <div className="flex-1 bg-[#1D4ED8]" />
              <div className="w-14 bg-[#F59E0B]" />
              <div className="w-6 bg-[#DC2626]" />
            </div>

            {/* Terminal Title Bar */}
            <div className="px-4 py-2.5 border-b border-white/12 flex items-center justify-between gap-2 bg-black/25">
              <div className="flex items-center gap-2 min-w-0">
                <Terminal className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                <span className="font-mono text-[11px] font-semibold tracking-wider text-white truncate inline-flex items-center">
                  <span>AIDA</span>
                  <span
                    className="mx-1 w-1.5 h-1.5 rounded-full bg-[#DC2626] shrink-0"
                    aria-hidden="true"
                  />
                  <span>PASS · 极客终端</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleManualPing}
                  aria-label="刷新延迟测速"
                  title="重新测速"
                  className="p-1 text-white/65 hover:text-white rounded-sm transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭极客终端"
                  className="p-1 text-white/65 hover:text-white rounded-sm transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Model API Latency & Throughput Rows */}
            <div className="p-4 space-y-3 font-mono text-[12px]">
              <div className="flex items-center justify-between text-[11px] text-white/55">
                <span>$ aidapass ping --models</span>
                <span className="tabular-nums">AVG {avgLatency}ms</span>
              </div>

              <div className="border border-white/12 divide-y divide-white/10 bg-black/25">
                {models.map((item) => {
                  const barWidth = Math.min(100, Math.max(16, Math.round((item.latencyMs / 240) * 100)));
                  return (
                    <div
                      key={item.code}
                      className="px-3 py-2 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-12 text-[11px] font-bold shrink-0 ${CODE_BADGE_COLOR[item.code]}`}>
                          {item.code}
                        </span>
                        <span className="text-[11px] text-white/75 truncate">
                          {item.route}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        <span className="hidden sm:inline-block w-12 h-1 bg-white/10 overflow-hidden">
                          <span
                            className="block h-full bg-[#1D4ED8] transition-all duration-300"
                            style={{ width: `${barWidth}%` }}
                          />
                        </span>
                        <span className="text-[11px] text-white/55 w-14 text-right">
                          {item.tps} t/s
                        </span>
                        <span className="text-[12px] font-semibold text-white w-11 text-right">
                          {item.latencyMs}ms
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Compact Compute State Summary */}
              <div className="pt-1 flex items-center justify-between text-[11px] text-white/60 tabular-nums">
                <span>算力池 2.45M Tokens · 探测 #{pingCount} · {lastPing}</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenCompute();
                  }}
                  className="inline-flex items-center gap-1 text-[#60A5FA] hover:text-white transition-colors cursor-pointer"
                >
                  <span>算力控制台</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? '收起极客终端' : '打开极客终端'}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border text-[12px] font-mono font-medium shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 ${
          open
            ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
            : 'bg-[#0F172A] border-[#0F172A] text-white hover:bg-[#1D4ED8] hover:border-[#1D4ED8]'
        }`}
      >
        <Terminal className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
        <span>极客终端</span>
      </button>
    </div>
  );
}
