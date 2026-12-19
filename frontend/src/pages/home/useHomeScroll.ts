import { useEffect, useRef } from "react";

export function useHomeScroll() {
  const hero = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = hero.current;
    const target = section?.nextElementSibling;
    const header = document.querySelector(".site-header");
    if (!section || !(target instanceof HTMLElement) || !header) return;

    const desktop = matchMedia("(min-width: 80rem) and (min-height: 45rem) and (hover: hover) and (pointer: fine)");
    let lastWheel = -Infinity;
    let moving = false;
    let distance = 0;
    function onWheel(event: WheelEvent) {
      if (!desktop.matches || !event.cancelable || event.defaultPrevented ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          event.deltaY <= 0 || Math.abs(event.deltaX) >= event.deltaY) {
        moving = false;
        distance = 0;
        return;
      }
      if (!(event.target instanceof Element) || event.target.closest(
        "input, textarea, select, button, a, [contenteditable=true], [role=slider], [role=dialog]"
      )) return;
      for (let el: Element | null = event.target; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
      }
      const now = performance.now();
      if (now - lastWheel > 180) {
        moving = false;
        distance = 0;
      }
      lastWheel = now;
      if (moving) {
        event.preventDefault();
        return;
      }
      const top = section!.getBoundingClientRect().bottom + window.scrollY;
      if (window.scrollY > 24 || Math.abs(top - innerHeight) > 2) return;
      distance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
      if (distance < 10) return;
      event.preventDefault();
      moving = true;
      window.scrollTo({
        top: top - header!.getBoundingClientRect().height,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  return hero;
}
