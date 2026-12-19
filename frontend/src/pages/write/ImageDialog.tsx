import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Crop as CropIcon,
  ImagePlus,
  Images,
  Plus,
  Replace,
  RotateCw,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { uploadArticleImage } from "../../shared/api/api";
import { withMemberSession } from "../../shared/auth/session";
import {
  UploadImage,
  useUploadReader,
} from "../../shared/components/UploadImage";
import {
  IMAGE_RATIOS,
  IMAGE_WRAPS,
  buildImageMarker,
  parseImages,
  widthAfterAlignment,
  type ArticleImage,
  type ImageAttrs,
  type ImageWrap,
} from "@aidapass/shared/articleImages";
import {
  centered,
  clamp,
  cropBounds,
  croppedFile,
  decodePhoto,
  type Crop,
} from "./imageCrop";
import "./image-dialog.css";

type Props = {
  userId: string;
  uploadImage?: (file: File) => Promise<{ url: string }>;
  initial?: ArticleImage;
  files?: File[];
  cover?: boolean;
  galleryItem?: boolean;
  onClose: () => void;
  onConfirm: (images: ArticleImage[], gallery: boolean) => void | Promise<void>;
};
type Picture = {
  src: string;
  file?: File;
  attrs: ImageAttrs & { rotation?: number };
  alt: string;
  crop: Crop;
  manual: boolean;
};
const accepts = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const alignIcon = { left: AlignLeft, center: AlignCenter, right: AlignRight };

function picture(cover: boolean, image?: ArticleImage): Picture {
  return {
    src: image?.src ?? "",
    attrs: cover
      ? { ratio: "16:9", wrap: "center", width: 100 }
      : (image?.attrs ?? { ratio: "4:3", wrap: "center", width: 100 }),
    alt: image?.alt ?? "",
    crop: centered,
    manual: cover,
  };
}

type StageProps = {
  item: Picture;
  gallery: boolean;
  editing: boolean;
  setCrop: (next: Crop) => void;
};

function Stage({ item, gallery, editing, setCrop }: StageProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [loadError, setLoadError] = useState(false);
  const start = useRef<{
    id: number;
    x: number;
    y: number;
    origin: Crop;
  } | null>(null);
  const { attrs, crop } = item;
  useLayoutEffect(() => {
    const el = panel.current!;
    const watch = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = el;
      setBox({ w, h });
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const { w, h, left, top, cropW, cropH } = cropBounds(
    size.w,
    size.h,
    attrs,
    crop,
  );
  const available = Math.min(box.w / cropW, box.h / cropH);
  const scale = available * (editing || gallery ? 1 : attrs.width / 100);
  const anchor =
    editing || gallery || attrs.wrap === "center"
      ? 0.5
      : attrs.wrap === "left"
        ? 0
        : 1;
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const state = start.current;
    if (!state || state.id !== event.pointerId || !editing) return;
    const maxX = scale * (w - cropW),
      maxY = scale * (h - cropH);
    setCrop({
      zoom: state.origin.zoom,
      x:
        maxX < 0.01
          ? 0.5
          : clamp(state.origin.x - (event.clientX - state.x) / maxX),
      y:
        maxY < 0.01
          ? 0.5
          : clamp(state.origin.y - (event.clientY - state.y) / maxY),
    });
  };
  return (
    <div className="ip-stage" ref={panel}>
      {loadError ? (
        <span role="alert">无法显示这张图片，请替换。</span>
      ) : (
        <div
          className="ip-frame"
          style={{
            width: cropW * scale,
            height: cropH * scale,
            left: (box.w - cropW * scale) * anchor,
            top: (box.h - cropH * scale) / 2,
          }}
          data-editing={editing || undefined}
          tabIndex={editing ? 0 : undefined}
          role={editing ? "group" : undefined}
          aria-label={editing ? "拖动图片或按方向键调整裁切范围" : undefined}
          onPointerDown={(e) => {
            if (!editing || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              origin: crop,
            };
          }}
          onPointerMove={move}
          onLostPointerCapture={() => {
            start.current = null;
          }}
          onKeyDown={(e) => {
            if (
              !editing ||
              !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
                e.key,
              )
            )
              return;
            e.preventDefault();
            const dx =
              e.key === "ArrowLeft" ? 0.05 : e.key === "ArrowRight" ? -0.05 : 0;
            const dy =
              e.key === "ArrowUp" ? 0.05 : e.key === "ArrowDown" ? -0.05 : 0;
            setCrop({ ...crop, x: clamp(crop.x + dx), y: clamp(crop.y + dy) });
          }}
        >
          <UploadImage
            src={item.src}
            alt="图片效果"
            draggable={false}
            onLoad={(e) =>
              setSize({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
            onError={() => setLoadError(true)}
            style={{
              width: size.w * scale,
              height: size.h * scale,
              left: (w / 2 - left) * scale,
              top: (h / 2 - top) * scale,
              transform:
                "translate(-50%, -50%) rotate(" +
                (attrs.rotation ?? 0) +
                "deg)",
            }}
          />
          {editing && <span className="ip-grid" aria-hidden />}
        </div>
      )}
    </div>
  );
}

export function ImageDialog({
  userId,
  uploadImage,
  initial,
  files,
  cover = false,
  galleryItem = false,
  onClose,
  onConfirm,
}: Props) {
  const read = useUploadReader();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const replacing = useRef(false);
  const urls = useRef(new Set<string>());
  const uploaded = useRef(new Map<string, string>());
  const active = useRef(false);
  const inFlight = useRef(false);
  const [items, setItems] = useState<Picture[]>(
    initial ? [picture(cover, initial)] : [],
  );
  const [index, setIndex] = useState(0);
  const [isGallery, setGallery] = useState(false);
  const [cropping, setCropping] = useState(cover);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const item = items[index];
  const busy = progress > 0;
  const single = cover || !!initial;
  const gallery = isGallery && items.length > 1;
  const equalWidths = gallery || galleryItem;
  const useCrop = cropping || cover;
  const title = cover ? "调整封面" : initial ? "调整图片" : "插入图片";

  function release(pic: Picture) {
    if (urls.current.delete(pic.src)) URL.revokeObjectURL(pic.src);
  }
  function choose(files: File[], replace = false) {
    if (inFlight.current || !files.length) return;
    const selectOne = single || replace;
    const bad = files.find(
      (f) => !accepts.includes(f.type) || !f.size || f.size > 8 * 1024 * 1024,
    );
    if (bad) {
      setError(
        "「" +
          bad.name +
          "」无法添加，请选择 8 MB 以内的 JPG、PNG、WebP 或 GIF。",
      );
      return;
    }
    if (selectOne && files.length > 1) {
      setError("替换时请只选择一张图片。");
      return;
    }
    const incoming = files.map((f) => {
      const src = URL.createObjectURL(f);
      urls.current.add(src);
      const next = picture(cover);
      if (selectOne && item) {
        next.alt = item.alt;
        next.attrs = { ...item.attrs, rotation: 0 };
      }
      return { ...next, src, file: f };
    });
    if (selectOne && item) {
      release(item);
      setItems(items.map((old, i) => (i === index ? incoming[0] : old)));
    } else {
      setIndex(items.length);
      setItems([...items, ...incoming]);
    }
    setError("");
    setCropping(cover);
  }
  useLayoutEffect(() => {
    const el = dialog.current!;
    active.current = true;
    el.showModal();
    first.current?.focus({ preventScroll: true });
    if (files?.length) choose(files);
    return () => {
      active.current = false;
      el.close();
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    };
  }, []);

  // The empty drop target unmounts as soon as a file is chosen.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (el?.open && !el.contains(document.activeElement))
      first.current?.focus({ preventScroll: true });
  }, [!!item]);

  function patch(change: Partial<Picture>) {
    setItems((list) =>
      list.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
    );
  }
  function setAttrs(change: Partial<Picture["attrs"]>) {
    patch({ attrs: { ...item.attrs, ...change } });
  }
  function align(wrap: ImageWrap) {
    setAttrs({ wrap, width: widthAfterAlignment(item.attrs.width, wrap) });
  }
  function remove() {
    release(item);
    setItems(items.filter((_, i) => i !== index));
    setIndex(Math.max(0, index - 1));
    if (items.length <= 2) setGallery(false);
    setError("");
    setCropping(cover);
  }
  function selectFile(replace = false) {
    if (!input.current) return;
    replacing.current = replace;
    input.current.multiple = !single && !replace;
    input.current.click();
  }
  function cancel() {
    active.current = false;
    dialog.current?.close();
    onClose();
  }

  async function prepare(entry: Picture) {
    const { src, attrs, alt, crop } = entry;
    const angle = attrs.rotation ?? 0;
    const raster =
      entry.manual && (attrs.ratio !== "auto" || crop.zoom > 1 || angle !== 0);
    // Retrying a batch after an upload failed should not upload earlier entries twice.
    const cacheKey = raster
      ? JSON.stringify([src, attrs.ratio, angle, crop])
      : src;
    let url = uploaded.current.get(cacheKey);
    if (!url) {
      url = src;
      if (raster || entry.file) {
        const image = await decodePhoto(read ? await read(src) : src);
        const file = raster
          ? await croppedFile(image, attrs, crop)
          : entry.file!;
        if (!active.current) throw new Error();
        const result = uploadImage
          ? await uploadImage(file)
          : await withMemberSession(userId, (headers) =>
              uploadArticleImage(file, headers),
            );
        url = result.url;
      }
      uploaded.current.set(cacheKey, url);
    }
    const result = { ...attrs };
    if (raster) result.rotation = 0;
    if (equalWidths) {
      result.wrap = "center";
      result.width = 100;
    }
    return parseImages(buildImageMarker(url, alt, result))[0];
  }
  async function confirm() {
    if (inFlight.current || !items.length) return;
    inFlight.current = true;
    setError("");
    let current = 0;
    try {
      const results: ArticleImage[] = [];
      for (const entry of items) {
        setProgress(++current);
        const result = await prepare(entry);
        if (!active.current) return;
        results.push(result);
      }
      // Release the focus trap before the parent restores the caret in contentEditable.
      dialog.current?.close();
      await onConfirm(results, gallery);
    } catch (e) {
      if (!active.current) return;
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
      setIndex(Math.max(0, current - 1));
      setError(
        (items.length > 1 ? "第 " + current + " 张 · " : "") +
          ((e as Error).message || "操作失败，请重试。"),
      );
    } finally {
      inFlight.current = false;
      if (active.current) setProgress(0);
    }
  }
  return (
    <dialog
      className="write-dialog ip-dialog"
      ref={dialog}
      aria-labelledby="ip-title"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) cancel();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault();
          e.stopPropagation();
          choose(Array.from(e.clipboardData.files));
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (
          !(e.relatedTarget instanceof Node) ||
          !e.currentTarget.contains(e.relatedTarget)
        )
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        choose(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="ip-panel" data-dragging={dragging || undefined}>
        <div className="ip-head">
          <h2 id="ip-title">{title}</h2>
          {items.length > 1 && (
            <span>
              {index + 1} / {items.length}
            </span>
          )}
          <button
            type="button"
            className="ip-icon"
            aria-label="关闭图片窗口"
            onClick={cancel}
          >
            <X size={20} />
          </button>
        </div>
        <input
          ref={input}
          type="file"
          multiple={!single}
          hidden
          accept={accepts.join(",")}
          onChange={(e) => {
            choose(Array.from(e.target.files ?? []), replacing.current);
            e.target.value = "";
          }}
        />
        <fieldset className="ip-scroll" disabled={busy}>
          {!item ? (
            <button
              ref={first}
              type="button"
              className="ip-drop"
              onClick={() => selectFile()}
            >
              <span>
                <ImagePlus size={28} />
              </span>
              <strong>{cover ? "选择封面" : "选择图片"}</strong>
              <span>
                {single ? "拖入或粘贴一张图片" : "可多选，也可以拖入或直接粘贴"}
              </span>
              <small>JPG、PNG、WebP、GIF · 每张不超过 8 MB</small>
            </button>
          ) : (
            <>
              <div className="ip-layout">
                <div className="ip-media">
                  <div className="ip-mat">
                    <Stage
                      key={item.src}
                      item={item}
                      gallery={equalWidths}
                      editing={useCrop}
                      setCrop={(crop) => patch({ manual: true, crop })}
                    />
                  </div>
                  <div className="ip-actions">
                    <button
                      type="button"
                      ref={first}
                      onClick={() => selectFile(true)}
                    >
                      <Replace size={16} /> 更换
                      <span className="ip-suffix">图片</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          attrs: {
                            ...item.attrs,
                            rotation: ((item.attrs.rotation ?? 0) + 90) % 360,
                          },
                          crop: {
                            x: 1 - item.crop.y,
                            y: item.crop.x,
                            zoom: item.crop.zoom,
                          },
                        })
                      }
                    >
                      <RotateCw size={16} /> 旋转
                    </button>
                    {!cover && (
                      <button
                        type="button"
                        aria-pressed={cropping}
                        onClick={() => {
                          setCropping(!cropping);
                          if (!cropping) patch({ manual: true });
                        }}
                      >
                        {cropping ? (
                          <Check size={16} />
                        ) : (
                          <CropIcon size={16} />
                        )}
                        {cropping ? "完成裁切" : "裁切"}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="还原调整"
                      title="还原调整"
                      className="ip-icon"
                      onClick={() => {
                        const original = picture(cover, initial);
                        patch({
                          attrs: original.attrs,
                          crop: centered,
                          manual: cover,
                        });
                        setCropping(cover);
                      }}
                    >
                      <RotateCcw size={16} />
                    </button>
                    {!single && items.length === 1 && (
                      <button
                        type="button"
                        className="ip-icon"
                        onClick={() => selectFile()}
                        aria-label="继续添加图片"
                        title="继续添加图片"
                      >
                        <Plus size={17} />
                      </button>
                    )}
                    {!single && (
                      <button
                        type="button"
                        className="ip-icon"
                        aria-label="移除此图"
                        title="移除此图"
                        onClick={remove}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {useCrop && (
                    <div className="ip-zoom">
                      <ZoomOut size={16} />
                      <input
                        type="range"
                        min="1"
                        max="4"
                        step=".01"
                        aria-label="裁切缩放"
                        value={item.crop.zoom}
                        onChange={(e) =>
                          patch({
                            crop: { ...item.crop, zoom: +e.target.value },
                            manual: true,
                          })
                        }
                      />
                      <ZoomIn size={16} />
                      <span>{Math.round(item.crop.zoom * 100)}%</span>
                    </div>
                  )}
                  {items.length > 1 && (
                    <div
                      className="ip-strip"
                      role="group"
                      aria-label="选择要调整的图片"
                    >
                      {items.map((entry, i) => (
                        <button
                          type="button"
                          key={entry.src}
                          aria-pressed={index === i}
                          aria-label={"编辑第 " + (i + 1) + " 张图片"}
                          onClick={() => {
                            setIndex(i);
                            setCropping(false);
                          }}
                        >
                          <UploadImage src={entry.src} alt="" />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => selectFile()}
                        aria-label="继续添加图片"
                        title="继续添加图片"
                      >
                        <Plus size={19} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="ip-options">
                  {items.length > 1 && (
                    <div>
                      <h3>多图布局</h3>
                      <div className="ip-row">
                        <button
                          type="button"
                          aria-pressed={!gallery}
                          onClick={() => setGallery(false)}
                        >
                          逐张排列
                        </button>
                        <button
                          type="button"
                          aria-pressed={gallery}
                          onClick={() => setGallery(true)}
                        >
                          <Images size={15} />
                          并排图组
                        </button>
                      </div>
                    </div>
                  )}
                  <div>
                    <h3>{cover ? "封面比例" : "图片比例"}</h3>
                    <div className="ip-row ip-ratios">
                      {IMAGE_RATIOS.map((ratio) => (
                        <button
                          type="button"
                          key={ratio}
                          aria-pressed={item.attrs.ratio === ratio}
                          onClick={() =>
                            patch({
                              attrs: { ...item.attrs, ratio },
                              crop: centered,
                            })
                          }
                        >
                          {ratio === "auto" ? "原图" : ratio}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!cover && !equalWidths && (
                    <>
                      <div>
                        <h3>图片对齐</h3>
                        <div className="ip-row">
                          {IMAGE_WRAPS.map(({ id, label }) => {
                            const Icon = alignIcon[id];
                            return (
                              <button
                                type="button"
                                key={id}
                                aria-pressed={id === item.attrs.wrap}
                                onClick={() => align(id)}
                              >
                                <Icon size={15} />
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <label className="ip-width">
                        <span>
                          图片宽度 <b>{item.attrs.width}%</b>
                        </span>
                        <input
                          type="range"
                          className="write-range"
                          min={20}
                          max={item.attrs.wrap === "center" ? 100 : 70}
                          step="1"
                          aria-label="图片宽度"
                          value={item.attrs.width}
                          onChange={(e) => setAttrs({ width: +e.target.value })}
                        />
                      </label>
                    </>
                  )}
                  {!cover && (
                    <label className="ip-caption">
                      <span>
                        图注 <small>可选</small>
                      </span>
                      <input
                        className="write-input"
                        maxLength={60}
                        value={item.alt}
                        placeholder="为这张图片补充说明"
                        onChange={(e) => patch({ alt: e.target.value })}
                      />
                    </label>
                  )}
                  {(useCrop || item.manual || gallery) && (
                    <div className="ip-hint">
                      {useCrop ? "拖动画面调整位置，用滑杆放大细节。" : ""}
                      {item.manual ? "裁切将保存为副本，原图不变。" : ""}
                      {gallery ? "并排时各图等宽，点击缩略图可单独调整。" : ""}
                      {item.manual &&
                        (item.file?.type === "image/gif" ||
                          /\.gif$/i.test(item.src)) &&
                        "裁切 GIF 会得到静态图片。"}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </fieldset>
        {error && (
          <div className="ip-error" role="alert">
            {error}
          </div>
        )}
        <div className="write-dialog-actions ip-foot">
          <span role="status" aria-live="polite">
            {busy
              ? "正在处理 " + progress + " / " + items.length + " 张"
              : items.length > 1
                ? "已选 " + items.length + " 张"
                : ""}
          </span>
          <button type="button" className="ap-secondary" onClick={cancel}>
            {busy ? "停止并关闭" : "取消"}
          </button>
          <button
            type="button"
            className="ap-primary"
            disabled={busy || !item}
            onClick={() => void confirm()}
          >
            {busy
              ? "处理中…"
              : cover
                ? "使用封面"
                : initial
                  ? "保存修改"
                  : "插入到正文"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
