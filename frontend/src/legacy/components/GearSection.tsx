import { useSite } from "../../App";
import {useSubmissionKey} from '../../shared/api/idempotency';
import { useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Cpu,
  Flame,
  Layers,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  DESKTOP_COMPUTE_TIERS,
  GEAR_PRODUCTS,
  GearProduct,
} from "@aidapass/shared/catalog";

export interface GearBagItem {
  product: GearProduct;
  quantity: number;
}

interface GearSectionProps {
  isStandalone?: boolean;
  bag: GearBagItem[];
  onAddToBag: (product: GearProduct) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveFromBag: (productId: string) => void;
  onClearBag: () => void;
}

const GEAR_FILTERS: ("全部好物" | GearProduct["category"])[] = [
  "全部好物",
  "电子潮玩",
  "桌面算力",
  "创作者外设",
];

const PROMOTED_IDS = [
  "gear-petti",
  "gear-aidacube-studio",
  "gear-ap75-keyboard",
];

const PROMOTION_BADGES: Record<string, { code: string; headlineNote: string }> =
  {
    "gear-petti": {
      code: "HOT-01 · 桌面伴侣主推",
      headlineNote: "限时附赠 500K FAST 算力券 · 即插即用桌面工作流状态终端",
    },
    "gear-aidacube-studio": {
      code: "HOT-02 · 私有算力旗舰",
      headlineNote: "64GB 统一内存 · 书房级 <32dBA 静音本地大模型工作站",
    },
    "gear-ap75-keyboard": {
      code: "HOT-03 · 极客外设限定",
      headlineNote: "F12 一键唤起终端 Agent · 75% Gasket 客制化机械结构",
    },
  };

const TIER_POWER_SEGMENTS: Record<
  string,
  { segs: number; barColor: string; topColor: string }
> = {
  Mini: { segs: 6, barColor: "bg-[#1D4ED8]", topColor: "bg-[#1D4ED8]" },
  Studio: { segs: 11, barColor: "bg-[#F59E0B]", topColor: "bg-[#F59E0B]" },
  Max: { segs: 16, barColor: "bg-[#DC2626]", topColor: "bg-[#DC2626]" },
};

const BOOT_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function GearSection({
  bag,
  onAddToBag,
  onUpdateQty,
  onRemoveFromBag,
  onClearBag,
}: GearSectionProps) {
  const { catalog, submit, busy, me } = useSite();
  const GEAR_PRODUCTS = catalog.gear;
  const submissionKey=useSubmissionKey();
  const shouldReduceMotion = useReducedMotion();
  const [category, setCategory] = useState<
    "全部好物" | GearProduct["category"]
  >("全部好物");
  const [heroPromoId, setHeroPromoId] = useState<string>(PROMOTED_IDS[0]);
  const [selectedProduct, setSelectedProduct] = useState<GearProduct | null>(
    null,
  );
  const { path } = useSite();
  useEffect(() => {
    const id = path.split("/")[2];
    if (id === "bag") setBagOpen(true);
    else if (id)
      setSelectedProduct(catalog.gear.find((p) => p.id === id) || null);
  }, [path, catalog.gear]);
  const [bagOpen, setBagOpen] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [contactEmail, setContactEmail] = useState("");
  const [contactOrg, setContactOrg] = useState("");
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const promotedProducts = PROMOTED_IDS.map((id) =>
    GEAR_PRODUCTS.find((p) => p.id === id),
  ).filter((p): p is GearProduct => Boolean(p));

  const heroProduct =
    promotedProducts.find((p) => p.id === heroPromoId) ?? GEAR_PRODUCTS[0];
  const heroPromoMeta = PROMOTION_BADGES[heroProduct.id] ?? {
    code: "FEATURED · 热门推荐",
    headlineNote: heroProduct.computeSynergy,
  };

  const visibleProducts =
    category === "全部好物"
      ? GEAR_PRODUCTS
      : GEAR_PRODUCTS.filter((p) => p.category === category);

  const bagCount = bag.reduce((sum, item) => sum + item.quantity, 0);
  const bagTotal = bag.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0,
  );

  const handleQuickAdd = (product: GearProduct) => {
    onAddToBag(product);
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((cur) => (cur === product.id ? null : cur));
    }, 1200);
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedEmail = contactEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError("请输入有效的联系邮箱，用于保存咨询联系信息。");
      return;
    }
    try {
      const record = await submit("inquiry", {
        idempotencyKey: submissionKey([trimmedEmail,contactOrg,bag.map(i=>[i.product.id,i.quantity])]),
        email: trimmedEmail,
        name: contactOrg,
        consent: true,
      });
      setOrderNotice(
        "咨询已保存，待处理。记录编号：" +
          record.id +
          "。未发送邮件，未创建支付订单。",
      );
    } catch (error) {
      setFormError((error as Error).message);
    }
  };

  return (
    <section id="gear" className="border-b border-[#0F172A]/15 bg-white">
      <div className="max-w-[1400px] mx-auto border-x border-[#0F172A]/15">
        {/* Top Command Header Bay */}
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

          <div className="px-6 sm:px-10 py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-[12px] font-mono text-[#DC2626] font-semibold tracking-wider mb-1">
                03 · MECHA HARDWARE BAY · 装备
              </div>
              <h2 className="font-display text-[28px] sm:text-[34px] font-bold tracking-tight text-[#0F172A]">
                严选极客电子潮玩与桌面算力
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#0F172A]/15 rounded-sm">
                {GEAR_FILTERS.map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3 py-1.5 text-[12px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-[#1D4ED8] text-white"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOrderNotice(null);
                  setBagOpen(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#0F172A]/20 hover:border-[#1D4ED8] rounded-sm text-[12px] font-medium text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 text-[#1D4ED8]" />
                <span>配置袋</span>
                <span className="font-mono text-[#1D4ED8] font-bold tabular-nums">
                  ({bagCount})
                </span>
              </button>
            </div>
          </div>
        </motion.div>

        {/* Hero 宣传栏目：当前热门主推产品机甲展示舱 */}
        <div className="border-b border-[#0F172A]/15">
          {/* Sub-bar: Flagship Spotlight Selector */}
          <div className="px-6 sm:px-10 py-3.5 bg-white border-b border-[#0F172A]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
              <Flame className="w-4 h-4 text-[#DC2626]" />
              <span>当前热门主推宣传栏 · FLAGSHIP SPOTLIGHT</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {promotedProducts.map((item, idx) => {
                const active = item.id === heroProduct.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHeroPromoId(item.id)}
                    className={`px-3 py-1 text-[12px] font-mono font-semibold border rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-[#0F172A] border-[#0F172A] text-white"
                        : "bg-[#F8FAFC] border-[#0F172A]/12 text-[#475569] hover:text-[#0F172A] hover:border-[#1D4ED8]"
                    }`}
                  >
                    0{idx + 1} · {item.name.split(" ")[0]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 12-Col Light Gundam Mecha Showcase Split */}
          <motion.div
            key={heroProduct.id}
            initial={shouldReduceMotion ? false : { opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: BOOT_EASE }}
            className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#0F172A]/15"
          >
            {/* Left (6 cols): Chamfered Mecha Product Visual Frame + Optical Calibration Scale */}
            <div className="lg:col-span-6 p-6 sm:p-10 mecha-grid-deck flex flex-col justify-between gap-4">
              <button
                type="button"
                onClick={() => setSelectedProduct(heroProduct)}
                className="group relative block w-full bg-white border border-[#0F172A]/15 mecha-chamfer overflow-hidden cursor-pointer text-left"
              >
                {!failedImages[heroProduct.id] ? (
                  <img
                    src={heroProduct.image}
                    alt={heroProduct.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({
                        ...prev,
                        [heroProduct.id]: true,
                      }))
                    }
                    className="w-full aspect-[16/10] object-cover block group-hover:scale-[1.02] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full aspect-[16/10] bg-[#F8FAFC] flex flex-col items-center justify-center p-8 text-[#475569]">
                    <Cpu className="w-9 h-9 text-[#1D4ED8] mb-2" />
                    <span className="font-display text-[15px] font-semibold text-[#0F172A]">
                      {heroProduct.name}
                    </span>
                  </div>
                )}

                {/* Gundam Optical HUD Corner Reticles */}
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

              {/* Optical Scale Ruler + Unit Readout */}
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
                        x === 240 ? 0.85 : idx % 2 === 0 ? 0.6 : 0.25
                      }
                      strokeWidth={x === 240 ? 1.5 : 1}
                    />
                  ),
                )}
                <polygon points="240,2 244,7 236,7" fill="#F59E0B" />
              </svg>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="font-mono font-semibold text-[#1D4ED8]">
                  {heroPromoMeta.code}
                </span>
                <span className="text-[#475569]">
                  {heroPromoMeta.headlineNote}
                </span>
              </div>
            </div>

            {/* Right (6 cols): Featured Hardware Briefing, 2x2 Armor Spec Grid & Instant Purchase */}
            <div className="lg:col-span-6 p-6 sm:p-10 bg-white flex flex-col justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-mono font-semibold text-[#DC2626]">
                    FEATURED LAUNCH · {heroProduct.category} ·{" "}
                    {heroProduct.tierTag}
                  </span>
                  <span className="font-mono text-[#475569]">
                    IN STOCK · 即刻配置
                  </span>
                </div>

                <h3 className="mt-3 font-display text-[26px] sm:text-[32px] font-bold text-[#0F172A] leading-tight">
                  {heroProduct.name}
                </h3>

                <p className="mt-2 text-[14px] font-medium text-[#1D4ED8]">
                  {heroProduct.subtitle}
                </p>

                <p className="mt-3 text-[14.5px] leading-[1.7] text-[#475569]">
                  {heroProduct.description}
                </p>

                {/* 2x2 Hardware Specification Telemetry Matrix */}
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-px bg-[#0F172A]/12 border border-[#0F172A]/15">
                  {heroProduct.specs.map((spec) => (
                    <div key={spec.label} className="p-3 bg-[#F8FAFC]">
                      <div className="font-mono text-[10.5px] font-semibold text-[#475569]">
                        {spec.label}
                      </div>
                      <div className="mt-0.5 text-[13px] font-medium text-[#0F172A]">
                        {spec.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Compute Synergy Tray */}
                <div className="mt-4 p-3.5 bg-[#EFF4FF]/70 border border-[#1D4ED8]/25 mecha-chamfer-sm flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[12.5px] text-[#0F172A]">
                    <Sparkles className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                    <span>
                      <strong>算力协同权益：</strong>
                      {heroProduct.computeSynergy}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-mono text-[#475569]">
                    严选官方配置价
                  </div>
                  <div className="font-mono text-[26px] font-bold text-[#0F172A] tabular-nums">
                    ¥{heroProduct.price.toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(heroProduct)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-[#0F172A]/20 hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-[13px] font-medium text-[#0F172A] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>详细参数</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleQuickAdd(heroProduct);
                      setBagOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[13px] font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>立即配置加购</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Sub-Column 01: 装备陈列整备阵列 (High-Impact 2x2 Mecha Showcase Grid) */}
        <div className="border-b border-[#0F172A]/15">
          <div className="px-6 sm:px-10 py-3.5 bg-[#F8FAFC] border-b border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
              <Layers className="w-4 h-4 text-[#1D4ED8]" />
              <span>子栏目 01 · 全系机甲桌面装备阵列</span>
            </div>
            <span className="font-mono text-[11px] text-[#475569] tabular-nums">
              ARSENAL UNITS · 共 {visibleProducts.length} 款可配置装备
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-[#0F172A]/12">
            {visibleProducts.map((product, idx) => {
              const inBag = bag.some((b) => b.product.id === product.id);
              const isJustAdded = justAddedId === product.id;
              const hasFailed = failedImages[product.id];
              const isHeroActive = heroProduct.id === product.id;

              return (
                <motion.article
                  key={product.id}
                  whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                  transition={{ duration: 0.16, ease: BOOT_EASE }}
                  className="group relative bg-white flex flex-col justify-between"
                >
                  {isHeroActive && (
                    <div className="h-[2px] w-full flex" aria-hidden="true">
                      <div className="flex-1 bg-[#1D4ED8]" />
                      <div className="w-12 bg-[#F59E0B]" />
                      <div className="w-6 bg-[#DC2626]" />
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(product)}
                      className="relative block w-full aspect-[16/10] bg-[#F8FAFC] overflow-hidden border-b border-[#0F172A]/10 cursor-pointer"
                    >
                      {!hasFailed ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [product.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-[#475569]">
                          <Cpu className="w-8 h-8 text-[#1D4ED8] mb-2" />
                          <span className="text-[13px] font-medium text-[#0F172A]">
                            {product.name}
                          </span>
                        </div>
                      )}

                      {/* Optical Mecha Corner Reticles */}
                      <span
                        className="pointer-events-none absolute top-3 left-3 w-3.5 h-3.5 border-t-2 border-l-2 border-[#1D4ED8]/80 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                      <span
                        className="pointer-events-none absolute top-3 right-3 w-3.5 h-3.5 border-t-2 border-r-2 border-[#F59E0B]/85 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                      <span
                        className="pointer-events-none absolute bottom-3 left-3 w-3.5 h-3.5 border-b-2 border-l-2 border-[#0F172A]/45 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                      <span
                        className="pointer-events-none absolute bottom-3 right-3 w-3.5 h-3.5 border-b-2 border-r-2 border-[#DC2626]/80 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                    </button>

                    <div className="p-7 sm:p-8">
                      <div className="flex items-center justify-between text-[12px] text-[#475569]">
                        <span className="font-mono">
                          <span className="text-[#1D4ED8] font-bold mr-2">
                            UNIT-0{idx + 1}
                          </span>
                          <span className="font-sans">
                            {product.category} · {product.tierTag}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-[#0F172A] tabular-nums text-[15px]">
                          ¥{product.price.toLocaleString()}
                        </span>
                      </div>

                      <h3 className="mt-2.5 font-display text-[21px] font-bold text-[#0F172A]">
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(product)}
                          className="text-left hover:text-[#1D4ED8] transition-colors cursor-pointer"
                        >
                          {product.name}
                        </button>
                      </h3>

                      <p className="mt-2 text-[14px] text-[#475569] leading-relaxed">
                        {product.subtitle}
                      </p>

                      <div className="mt-4 pt-3 border-t border-[#0F172A]/8 flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-[#1D4ED8] font-medium truncate">
                          {product.computeSynergy}
                        </span>
                        <span className="font-mono text-[#475569] shrink-0">
                          {product.specs[0]?.value}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-7 sm:px-8 pb-7 pt-4 border-t border-[#0F172A]/[0.07] flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(product)}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#0F172A] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      <span>查看规格</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickAdd(product)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-sm text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        inBag
                          ? "bg-[#EFF4FF] text-[#1D4ED8] border border-[#1D4ED8]/25"
                          : "bg-[#0F172A] text-white hover:bg-[#1D4ED8]"
                      }`}
                    >
                      {inBag && <Check className="w-3.5 h-3.5" />}
                      <span>
                        {isJustAdded
                          ? "已添加 +1"
                          : inBag
                            ? "再添一件"
                            : "加入清单"}
                      </span>
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>

        {/* Sub-Column 02: 桌面私有算力核心分级矩阵 (OWN COMPUTE 机甲算力阶梯) */}
        <div className="mecha-grid-deck">
          <div className="px-6 sm:px-10 py-3.5 bg-white border-b border-[#0F172A]/12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
              <Cpu className="w-4 h-4 text-[#D97706]" />
              <span>子栏目 02 · OWN COMPUTE 桌面私有算力分级</span>
            </div>
            <span className="text-[12px] text-[#475569]">
              点击任一算力阶梯查看 AidaCube Studio 模块规格与配额方案
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#0F172A]/15">
            {DESKTOP_COMPUTE_TIERS.map((item) => {
              const meter =
                TIER_POWER_SEGMENTS[item.tier] ?? TIER_POWER_SEGMENTS.Studio;
              const studioProduct =
                GEAR_PRODUCTS.find((g) => g.id === "gear-aidacube-studio") ??
                GEAR_PRODUCTS[1];

              return (
                <div
                  key={item.tier}
                  className="relative p-6 sm:p-8 bg-white/85 hover:bg-white transition-colors flex flex-col justify-between gap-5"
                >
                  <div
                    className={`absolute top-0 left-0 right-0 h-[2px] ${meter.topColor}`}
                    aria-hidden="true"
                  />

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-[20px] font-bold text-[#0F172A]">
                          {item.tier}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                          {item.tag}
                        </span>
                      </div>
                      <span className="font-mono text-[15px] font-bold text-[#0F172A] tabular-nums">
                        {item.price}
                      </span>
                    </div>

                    <p className="mt-2.5 text-[13px] font-medium text-[#0F172A]">
                      {item.spec}
                    </p>
                    <p className="mt-1 text-[12px] text-[#475569] leading-relaxed">
                      适用对象：{item.audience}
                    </p>

                    {/* 16-Segment Local Compute Power Gauge */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between font-mono text-[10.5px] text-[#475569] mb-1">
                        <span>LOCAL INFERENCE CAPACITY</span>
                        <span className="tabular-nums">
                          {Math.round((meter.segs / 16) * 100)}%
                        </span>
                      </div>
                      <div
                        className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-0.5"
                        aria-hidden="true"
                      >
                        {Array.from({ length: 16 }).map((_, cellIdx) => (
                          <span
                            key={cellIdx}
                            className={`h-1.5 rounded-[1px] ${
                              cellIdx < meter.segs
                                ? meter.barColor
                                : "bg-[#E2E8F0]"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#0F172A]/10 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(studioProduct)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      <span>查看 {item.tier} 级硬件规格</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Product Detail Drawer */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={selectedProduct.name}
          onClick={() => setSelectedProduct(null)}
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
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#0F172A]/12">
                  <span className="text-[12px] font-mono text-[#1D4ED8]">
                    {selectedProduct.category} · {selectedProduct.tierTag}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(null)}
                    className="p-2 text-[#475569] hover:text-[#0F172A] rounded-sm cursor-pointer"
                    aria-label="关闭好物详情"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-5 aspect-[4/3] overflow-hidden bg-[#F8FAFC] border border-[#0F172A]/10 mecha-chamfer-sm">
                  <img
                    src={selectedProduct.image}
                    alt={selectedProduct.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="mt-5 flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-[22px] font-bold text-[#0F172A]">
                    {selectedProduct.name}
                  </h3>
                  <span className="font-mono text-[20px] font-bold text-[#1D4ED8] tabular-nums">
                    ¥{selectedProduct.price.toLocaleString()}
                  </span>
                </div>

                <p className="mt-2 text-[14px] text-[#475569] leading-[1.65]">
                  {selectedProduct.description}
                </p>

                <div className="mt-5 p-4 bg-[#F8FAFC] border border-[#1D4ED8]/25">
                  <div className="text-[12px] font-semibold text-[#1D4ED8]">
                    算力协同权益
                  </div>
                  <div className="mt-1 text-[14px] text-[#0F172A]">
                    {selectedProduct.computeSynergy}
                  </div>
                </div>

                <div className="mt-6">
                  <h4 className="text-[13px] font-semibold text-[#0F172A] mb-2.5">
                    硬件与接口规格
                  </h4>
                  <div className="divide-y divide-[#0F172A]/[0.08] border border-[#0F172A]/15">
                    {selectedProduct.specs.map((s) => (
                      <div
                        key={s.label}
                        className="px-4 py-2.5 flex items-center justify-between gap-4 text-[13px]"
                      >
                        <span className="text-[#475569]">{s.label}</span>
                        <span className="text-[#0F172A] font-medium text-right">
                          {s.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8 pt-4 border-t border-[#0F172A]/12 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => {
                  onAddToBag(selectedProduct);
                  setSelectedProduct(null);
                  setBagOpen(true);
                }}
                className="w-full py-3 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[14px] font-medium rounded-sm transition-colors cursor-pointer"
              >
                加入严选清单 · ¥{selectedProduct.price.toLocaleString()}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Curated Gear Bag Drawer */}
      {bagOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="严选配置袋"
          onClick={() => setBagOpen(false)}
        >
          <div
            className="w-full max-w-[460px] bg-white h-full overflow-y-auto border-l border-[#0F172A]/15 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="h-[2px] w-full flex" aria-hidden="true">
                <div className="flex-1 bg-[#1D4ED8]" />
                <div className="w-14 bg-[#F59E0B]" />
                <div className="w-7 bg-[#DC2626]" />
              </div>

              <div className="p-6 sm:p-8">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#0F172A]/12">
                  <div>
                    <h3 className="font-display text-[20px] font-bold text-[#0F172A]">
                      严选配置袋
                    </h3>
                    <p className="text-[12px] text-[#475569] mt-0.5">
                      支持个人极客采购与高校实验室批量配置单导出
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBagOpen(false)}
                    className="p-2 text-[#475569] hover:text-[#0F172A] rounded-sm cursor-pointer"
                    aria-label="关闭配置袋"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {orderNotice && (
                  <div className="mt-5 p-4 bg-[#EFF4FF] border border-[#1D4ED8]/25 text-[13px] text-[#0F172A] leading-relaxed">
                    {orderNotice}
                  </div>
                )}

                {bag.length === 0 ? (
                  <div className="py-16 text-center text-[#475569] text-[14px]">
                    配置袋还是空的，去挑选 Petti 桌宠或桌面算力盒吧。
                  </div>
                ) : (
                  <div className="mt-5 divide-y divide-[#0F172A]/[0.08]">
                    {bag.map(({ product, quantity }) => (
                      <div
                        key={product.id}
                        className="py-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[#0F172A] truncate">
                            {product.name}
                          </div>
                          <div className="font-mono text-[13px] text-[#475569] tabular-nums mt-0.5">
                            ¥{product.price.toLocaleString()} × {quantity}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, -1)}
                            aria-label="减少数量"
                            className="w-7 h-7 flex items-center justify-center border border-[#0F172A]/15 rounded-sm hover:border-[#0F172A] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center font-mono text-[13px] tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, 1)}
                            aria-label="增加数量"
                            className="w-7 h-7 flex items-center justify-center border border-[#0F172A]/15 rounded-sm hover:border-[#0F172A] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFromBag(product.id)}
                            aria-label="移除该项"
                            className="ml-1 p-1.5 text-[#475569] hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {bag.length > 0 && (
              <form
                onSubmit={handleSubmitInquiry}
                className="p-6 sm:p-8 pt-5 border-t border-[#0F172A]/12 bg-[#F8FAFC] space-y-3"
              >
                <div className="flex items-center justify-between text-[15px] font-semibold text-[#0F172A]">
                  <span>预估硬件总计</span>
                  <span className="font-mono text-[18px] text-[#1D4ED8] tabular-nums">
                    ¥{bagTotal.toLocaleString()}
                  </span>
                </div>

                <div>
                  <label className="block text-[12px] text-[#475569] mb-1">
                    接收配置单邮箱 *
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@university.edu.cn"
                    className="w-full px-3 py-2 text-[14px] bg-white border border-[#0F172A]/15 rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-[12px] text-[#475569] mb-1">
                    学校 / 实验室 / 个人备注（选填）
                  </label>
                  <input
                    type="text"
                    value={contactOrg}
                    onChange={(e) => setContactOrg(e.target.value)}
                    placeholder="如：金融科技实验教学中心"
                    className="w-full px-3 py-2 text-[14px] bg-white border border-[#0F172A]/15 rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                {formError && (
                  <p className="text-[12px] text-[#DC2626]">{formError}</p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#1D4ED8] hover:bg-[#0F172A] text-white text-[14px] font-medium rounded-sm transition-colors cursor-pointer"
                >
                  生成严选配置单并领取附赠算力券
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
