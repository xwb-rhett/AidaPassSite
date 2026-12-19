import { useLayoutEffect, useRef } from "react";

// Consider only pauses near the middle. Short prefixes such as “快讯：”
// should not occupy a line on their own. The browser decides actual fit.
export function headlinePause(text: string) {
  const middle = text.length / 2;
  let best = -1;
  for (const match of text.matchAll(
    /[，、：；！？。—]+[”’」』）】》]*|[,;:!?] +/gu,
  )) {
    const end = match.index! + match[0].length;
    if (Math.min(end, text.length - end) < Math.max(4, text.length * 0.28))
      continue;
    if (best < 0 || Math.abs(end - middle) < Math.abs(best - middle))
      best = end;
  }
  return best;
}

export function NewsHeadline({
  title,
  as: Heading = "h3",
}: {
  title: string;
  as?: "h2" | "h3";
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const pause = headlinePause(title);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || pause < 0 || !window.ResizeObserver) return;
    const clauses = node.querySelectorAll("span");
    // Inline fragments preserve the real font, letter spacing and mixed scripts.
    // Read both widths before changing the break opportunities.
    function fit() {
      if (!node?.clientWidth) return;
      const width = node.getBoundingClientRect().width;
      const fits = Array.from(clauses).every(
        (part) =>
          Array.from(part.getClientRects()).reduce(
            (sum, r) => sum + r.width,
            0,
          ) <= width,
      );
      node.toggleAttribute("data-phrases", fits);
    }
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
      node.removeAttribute("data-phrases");
    };
  }, [title, pause]);
  return (
    <Heading className="news-headline" ref={ref}>
      {pause < 0 ? (
        title
      ) : (
        <>
          <span>{title.slice(0, pause)}</span>
          <wbr />
          <span>{title.slice(pause)}</span>
        </>
      )}
    </Heading>
  );
}
