interface BrandMarkProps {
  onClick?: () => void;
  showWordmark?: boolean;
  size?: 'sm' | 'md';
  /** false 时只渲染图形，不生成 <button> —— 供外层把 logo 和「首页」合成一个点击区 */
  interactive?: boolean;
}

export function BrandMark({ onClick, showWordmark = true, size = 'sm', interactive = true }: BrandMarkProps) {
  const svgWidth = size === 'md' ? 88 : 64;
  const svgHeight = size === 'md' ? 43 : 31;

  const body = (
    <>
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox="22 12 244 118"
        fill="none"
        className="shrink-0"
        aria-hidden="true"
      >
        <use href="/assets/aidapass-mark.svg#mark" />
      </svg>

      {showWordmark && (
        <span className="font-display text-[17px] font-bold tracking-[0.07em] leading-none inline-flex items-center">
          <span style={{ color: "var(--brand-ink)" }}>AIDA</span>
          <span
            className="mx-1 w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: "var(--brand-dot)" }}
            aria-hidden="true"
          />
          <span style={{ color: "var(--brand-purple)" }}>PASS</span>
        </span>
      )}
    </>
  );

  if (!interactive) {
    return <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">{body}</span>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-md px-1 py-0.5 transition-opacity hover:opacity-90 cursor-pointer"
      aria-label="返回 AidaPass 首页"
    >
      {body}
    </button>
  );
}
