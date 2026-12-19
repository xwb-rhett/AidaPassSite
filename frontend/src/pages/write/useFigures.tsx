import { useState, useRef, useEffect, type RefObject } from "react";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  PenLine,
  Trash2,
} from "lucide-react";
import {
  IMAGE_WRAPS,
  widthAfterAlignment,
  type ImageWrap,
} from "@aidapass/shared/articleImages";
import { layoutEditorImage } from "./editorDom";

type SelectedImage = {
  group: boolean;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
  };
  width: number;
  wrap: ImageWrap;
  ratio: string;
  alt: string;
  src: string;
  index: number;
};

type DropCaret = { left: number; top: number; height: number };

type HandleDir = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const HANDLE_DIRS: HandleDir[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

export function pointerRange(x: number, y: number) {
  if (typeof document.caretRangeFromPoint === "function")
    return document.caretRangeFromPoint(x, y);
  const pos = document.caretPositionFromPoint?.(x, y);
  if (!pos) return null;
  const range = document.createRange();
  range.setStart(pos.offsetNode, pos.offset);
  range.collapse(true);
  return range;
}

export function useFigures(
  editorRef: RefObject<HTMLDivElement | null>,
  syncFromEditor: (kind?: string) => string,
  edit: (el: HTMLElement) => void,
  removed: (el: HTMLElement) => void,
) {
  const [selectedImage, setSelectedImage] = useState<SelectedImage | null>(
    null,
  );
  const [dropCaret, setDropCaret] = useState<DropCaret | null>(null);
  const selectedElRef = useRef<HTMLElement | null>(null),
    lastFigure = useRef<number | null>(null);
  const selectedImageActive = !!selectedImage;
  /* 图片工具条跟随滚动与尺寸变化 */
  useEffect(() => {
    if (!selectedImageActive) return;
    let frame = 0;
    const update = () => {
      if (selectedElRef.current?.isConnected)
        setSelectedFromEl(selectedElRef.current);
      else clearSelection();
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    if (selectedElRef.current) observer.observe(selectedElRef.current);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedImageActive, selectedImage?.index, selectedImage?.src]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(".write-img-frame, .write-img-tools, .write-dialog"))
        return;
      if (target.closest("[data-img],dialog,.write-preview-toggle")) return;
      clearSelection();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- 图片选中、拖动与缩放 ---------- */
  function setSelectedFromEl(el: HTMLElement) {
    const root = editorRef.current;
    if (!root) return;
    const box = el.querySelector<HTMLElement>(".ap-article-img-box") ?? el;
    const rect = box.getBoundingClientRect();
    const index = Array.from(
      root.querySelectorAll<HTMLElement>("[data-img]"),
    ).indexOf(el);
    if (index < 0) return;
    lastFigure.current = index;
    setSelectedImage({
      group: !!el.closest("[data-gallery]"),
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        right: rect.right,
        bottom: rect.bottom,
      },
      width: Number(el.dataset.width || 100),
      wrap: (el.dataset.wrap as ImageWrap) || "center",
      ratio: el.dataset.ratio || "auto",
      alt: el.dataset.alt || "",
      src: el.dataset.src || "",
      index: index >= 0 ? index : 0,
    });
  }

  function selectImage(el: HTMLElement) {
    const root = editorRef.current;
    if (!root) return;
    root
      .querySelectorAll<HTMLElement>("[data-img].is-selected")
      .forEach((node) => node.classList.remove("is-selected"));
    el.classList.add("is-selected");
    selectedElRef.current = el;
    setSelectedFromEl(el);
  }

  function updateSelectedRect() {
    if (selectedElRef.current) setSelectedFromEl(selectedElRef.current);
  }

  function clearSelection() {
    selectedElRef.current?.classList.remove("is-selected");
    selectedElRef.current = null;
    setSelectedImage(null);
    setDropCaret(null);
  }

  function deleteSelectedImage() {
    const el = selectedElRef.current;
    if (!el) return;
    const group = el.closest("[data-gallery]");
    el.remove();
    if (group?.children.length === 1)
      group.replaceWith(group.firstElementChild!);
    removed(el);
    lastFigure.current = null;
    clearSelection();
    syncFromEditor();
  }

  function startImageDrag(event: React.PointerEvent<HTMLDivElement>) {
    const target = (event.target as HTMLElement).closest(
      "[data-img]",
    ) as HTMLElement | null;
    if (!target || event.button !== 0) return;
    event.preventDefault();
    selectImage(target);
    if (target.closest("[data-gallery]") || event.pointerType === "touch")
      return;

    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const el = target;

    const onMove = (moveEvent: PointerEvent) => {
      if (
        !dragging &&
        (Math.abs(moveEvent.clientX - startX) > 4 ||
          Math.abs(moveEvent.clientY - startY) > 4)
      ) {
        dragging = true;
        el.classList.add("is-dragging");
        document.body.classList.add("write-is-dragging");
      }
      if (!dragging) return;
      moveEvent.preventDefault();
      const range = pointerRange(moveEvent.clientX, moveEvent.clientY);
      const root = editorRef.current;
      if (
        range &&
        root?.contains(range.startContainer) &&
        !el.contains(range.startContainer)
      ) {
        const rect = range.getBoundingClientRect();
        setDropCaret({
          left: rect.left,
          top: rect.top,
          height: Math.max(18, rect.height),
        });
      } else {
        setDropCaret(null);
      }
    };

    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("write-is-dragging");
      el.classList.remove("is-dragging");
      setDropCaret(null);
      window.removeEventListener("pointercancel", onUp);
      if (!dragging || upEvent.type === "pointercancel") return;
      const root = editorRef.current;
      const range = pointerRange(upEvent.clientX, upEvent.clientY);
      if (
        !root ||
        !range ||
        !root.contains(range.startContainer) ||
        el.contains(range.startContainer)
      )
        return;
      const container =
        range.startContainer instanceof Element
          ? range.startContainer
          : range.startContainer.parentElement;
      if (
        el.tagName === "FIGURE" ||
        container?.closest(
          "h1,h2,h3,li,blockquote,pre,[data-gallery],[data-img]",
        )
      ) {
        /* 标题/列表/引用里放图片会破坏结构：移到该块之后 */
        const block = topLevelBlock(range.startContainer);
        if (block) block.after(el);
        else root.appendChild(el);
      } else {
        range.deleteContents();
        range.insertNode(el);
      }
      syncFromEditor();
      clearSelection();
    };

    window.addEventListener("pointercancel", onUp);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
  }

  function startImageResize(
    event: React.PointerEvent<HTMLSpanElement>,
    dir: HandleDir,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const el = selectedElRef.current;
    const root = editorRef.current;
    if (!el || !root) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const box = el.querySelector<HTMLElement>(".ap-article-img-box") ?? el;
    const rect = box.getBoundingClientRect();
    const gesture = "resize-" + event.timeStamp;
    const startW = Math.max(40, rect.width);
    const startH = Math.max(20, rect.height);
    const contentW = root.clientWidth || startW;
    const wrap = (el.dataset.wrap as ImageWrap) || "center";
    const isFloat = wrap === "left" || wrap === "right";
    const maxPct = isFloat ? 70 : 100;

    let frame = 0;
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      let delta: number;
      if (dir.length === 1) {
        if (dir === "e") delta = dx;
        else if (dir === "w") delta = -dx;
        else if (dir === "s") delta = dy * (startW / startH);
        else delta = -dy * (startW / startH);
      } else {
        const dxs = dir.includes("e") ? dx : -dx;
        const dys = (dir.includes("s") ? dy : -dy) * (startW / startH);
        delta = Math.abs(dxs) >= Math.abs(dys) ? dxs : dys;
      }
      const minPx = contentW * 0.2;
      const maxPx = (contentW * maxPct) / 100;
      const width = Math.min(maxPx, Math.max(minPx, startW + delta));
      const pct = Math.max(
        20,
        Math.min(maxPct, Math.round((width / contentW) * 100)),
      );
      el.style.width = `${pct}%`;
      el.dataset.width = String(pct);
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncFromEditor(gesture);
          updateSelectedRect();
        });
    };

    const onUp = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      syncFromEditor(gesture);
      updateSelectedRect();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function topLevelBlock(node: Node | null): HTMLElement | null {
    const root = editorRef.current;
    let element =
      node instanceof Element ? node : (node?.parentElement ?? null);
    if (!root) return null;
    while (element && element.parentElement && element.parentElement !== root)
      element = element.parentElement;
    return element instanceof HTMLElement && element.parentElement === root
      ? element
      : null;
  }

  function setSelectedWrap(wrap: ImageWrap) {
    const el = selectedElRef.current;
    if (!el || !editorRef.current?.contains(el)) return;
    // Change the current DOM node directly, keeping the selection and any pending input.
    layoutEditorImage(el, {
      ratio: el.dataset.ratio || "auto",
      rotation: Number(el.dataset.rotation) || 0,
      wrap,
      width: widthAfterAlignment(Number(el.dataset.width || 100), wrap),
    });
    syncFromEditor();
    setSelectedFromEl(el);
  }

  const controls = (
    <>
      {selectedImage && (
        <>
          <div
            className="write-img-frame"
            style={{
              left: selectedImage.rect.left,
              top: selectedImage.rect.top,
              width: selectedImage.rect.width,
              height: selectedImage.rect.height,
            }}
            aria-hidden="true"
          >
            {!selectedImage.group &&
              HANDLE_DIRS.map((dir) => (
                <span
                  key={dir}
                  className={`write-img-handle write-img-handle--${dir}`}
                  role="presentation"
                  title="拖动缩放"
                  onPointerDown={(event) => startImageResize(event, dir)}
                />
              ))}
          </div>
          <div
            className="write-img-tools"
            style={(() => {
              const { rect } = selectedImage;
              const width = Math.min(276, window.innerWidth - 20);
              const inset = window.innerWidth < 768 ? 104 : 134;
              const left = Math.max(
                10,
                Math.min(
                  rect.left + rect.width / 2 - width / 2,
                  window.innerWidth - width - 10,
                ),
              );
              const top =
                rect.top - 63 >= inset
                  ? rect.top - 63
                  : rect.bottom + 61 < window.innerHeight
                    ? rect.bottom + 10
                    : Math.min(
                        window.innerHeight - 61,
                        Math.max(inset, rect.top + 10),
                      );
              if (rect.bottom < inset || rect.top > window.innerHeight)
                return { display: "none" };
              return { left, top };
            })()}
            onMouseDown={(e) => e.preventDefault()}
            role="toolbar"
            aria-label="图片工具"
          >
            {selectedImage.group ? (
              <span className="wc-group-label">并排图组</span>
            ) : (
              <>
                <span className="write-img-tools-width">
                  {selectedImage.width}%
                </span>
                <div className="write-img-align-row">
                  {IMAGE_WRAPS.map((wrap) => (
                    <button
                      key={wrap.id}
                      type="button"
                      className={`write-img-align ${
                        selectedImage.wrap === wrap.id ? "is-active" : ""
                      }`}
                      title={
                        wrap.id === "center"
                          ? "居中"
                          : `${wrap.label}（文字绕排）`
                      }
                      aria-label={
                        wrap.id === "center"
                          ? "居中"
                          : `${wrap.label}（文字绕排）`
                      }
                      aria-pressed={selectedImage.wrap === wrap.id}
                      onClick={() => setSelectedWrap(wrap.id)}
                    >
                      {wrap.id === "left" ? (
                        <AlignLeft size={15} aria-hidden="true" />
                      ) : wrap.id === "center" ? (
                        <AlignCenter size={15} aria-hidden="true" />
                      ) : (
                        <AlignRight size={15} aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="write-img-actions">
              <button
                type="button"
                className="write-img-tool"
                title="修改图片"
                aria-label="修改图片"
                onClick={() => {
                  if (selectedElRef.current) edit(selectedElRef.current);
                }}
              >
                <PenLine size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="write-img-tool write-img-tool--danger"
                title="删除图片"
                aria-label="删除图片"
                onClick={deleteSelectedImage}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          {dropCaret && (
            <div
              className="write-drop-caret"
              style={{
                left: dropCaret.left,
                top: dropCaret.top,
                height: dropCaret.height,
              }}
              aria-hidden="true"
            />
          )}
        </>
      )}
    </>
  );
  return {
    selectedImage,
    selectImage,
    startImageDrag,
    clearSelection,
    deleteSelectedImage,
    controls,
    lastFigure,
    updateSelectedRect,
    topLevelBlock,
  };
}
