// A quarter turn exchanges the natural dimensions before the chosen crop is applied.
export function sizeImageBox(img: HTMLImageElement) {
  const box = img.parentElement;
  if (!box) return;
  const quarterTurn =
    img.dataset.rotation === "90" || img.dataset.rotation === "270";
  if (box.dataset.ratio === "auto") {
    box.style.aspectRatio =
      quarterTurn && img.naturalWidth
        ? img.naturalHeight + " / " + img.naturalWidth
        : "";
  }
}
