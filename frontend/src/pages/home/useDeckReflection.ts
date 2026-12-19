import { useEffect, useRef } from "react";

// 与面板的 116° 斜光带一致。
const LIGHT_SLOPE = Math.tan((26 * Math.PI) / 180);

// 面板外按页面余量缩短行程，让宽幅反光在指针越过边缘时平滑移动。
function lightOffset(position: number, start: number, size: number, viewport: number, reach: number) {
  const end = start + size;
  const inside = Math.max(start, Math.min(end, position));
  const margin = position < start ? start : viewport - end;
  const outside = (position - inside) * (reach / Math.max(reach, margin));
  return inside - start - size / 2 + outside;
}

export function useDeckReflection() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const light = ref.current;
    if (!light) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    let pointer: { x: number; y: number } | undefined;
    let frame = 0;

    function paint() {
      frame = 0;
      if (!pointer) return;
      const { left, top, width, height } = light.getBoundingClientRect();
      if (!width || !height) return;
      const x = lightOffset(pointer.x, left, width, window.innerWidth, width * 0.05);
      const y = lightOffset(pointer.y, top, height, window.innerHeight, height);
      light.style.setProperty("--pd-light", `${x + y * LIGHT_SLOPE}px`);
      light.toggleAttribute("data-active", true);
    }

    function schedule() {
      if (pointer && !frame) frame = requestAnimationFrame(paint);
    }

    function reset() {
      pointer = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      light.removeAttribute("data-active");
    }

    window.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || !motion.matches) return;
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    }, { ...options, capture: true });
    window.addEventListener("scroll", schedule, options);
    window.addEventListener("resize", schedule, options);
    document.documentElement.addEventListener("pointerleave", reset, options);
    window.addEventListener("pointercancel", reset, options);
    window.addEventListener("blur", reset, options);
    motion.addEventListener("change", reset, options);

    return () => {
      controller.abort();
      reset();
    };
  }, []);

  return ref;
}
