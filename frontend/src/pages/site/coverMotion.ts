import type { MouseEvent } from "react";

type Origin = { href: string; src: string; rect: DOMRect; time: number };
let origin: Origin | undefined;

// Keep geometry only for a direct trip from a visible card. Never hold up navigation for an image.
export function rememberCover(event: MouseEvent<HTMLElement>) {
  origin = undefined;
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const card = event.target.closest("a");
  const media = card?.classList.contains("ed-read")
    ? card.closest("article")?.querySelector<HTMLElement>(".ed-media")
    : card?.querySelector<HTMLElement>(".ed-media");
  const img = media?.querySelector("img");
  if (!card || !media || !img?.naturalWidth) return;
  const rect = media.getBoundingClientRect();
  if (rect.bottom < 100 || rect.top > innerHeight - 40) return;
  origin = {
    href: card.href,
    src: img.currentSrc,
    rect,
    time: performance.now(),
  };
}

export function revealCover(img: HTMLImageElement) {
  const source = origin;
  origin = undefined;
  const el = img.parentElement;
  if (
    !el?.animate ||
    !source ||
    location.href !== source.href ||
    img.currentSrc !== source.src ||
    performance.now() - source.time > 480 ||
    window.scrollY > 5 ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  el.dataset.fromFeed = "";
  const a = source.rect,
    b = el.getBoundingClientRect();
  if (!b.width || !b.height || b.top > innerHeight) return;
  // Match the thumbnail's object-fit:cover crop without stretching its pixels.
  const scale = Math.max(a.width / b.width, a.height / b.height);
  const dx = a.left + a.width / 2 - b.left - b.width / 2;
  const dy = a.top + a.height / 2 - b.top - b.height / 2;
  const x = Math.max(0, (b.width - a.width / scale) / 2);
  const y = Math.max(0, (b.height - a.height / scale) / 2);
  el.animate(
    [
      {
        transform: `translate(${dx}px,${dy}px) scale(${scale})`,
        clipPath: `inset(${y}px ${x}px round ${12 / scale}px)`,
      },
      { transform: "none", clipPath: "inset(0px 0px round 12px)" },
    ],
    { duration: 460, easing: "cubic-bezier(.22,1,.36,1)" },
  );
}
