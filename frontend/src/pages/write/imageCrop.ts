import type { ImageAttrs } from "@aidapass/shared/articleImages";

export type Crop = { x: number; y: number; zoom: number };
export const centered: Crop = { x: 0.5, y: 0.5, zoom: 1 };
export const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** All coordinates refer to the rotated image. Both the CSS view and canvas use this rectangle. */
export function cropBounds(
  width: number,
  height: number,
  attrs: ImageAttrs & { rotation?: number },
  crop: Crop,
) {
  const quarterTurn = (attrs.rotation ?? 0) % 180 !== 0;
  const w = quarterTurn ? height : width;
  const h = quarterTurn ? width : height;
  const [x, y] = attrs.ratio.split(":").map(Number);
  const aspect = x / y || w / h;
  const cropW = Math.min(w, h * aspect) / crop.zoom;
  const cropH = Math.min(h, w / aspect) / crop.zoom;
  return {
    w,
    h,
    cropW,
    cropH,
    left: (w - cropW) * clamp(crop.x),
    top: (h - cropH) * clamp(crop.y),
  };
}

export async function decodePhoto(src: string) {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    throw new Error("图片未能加载，请检查文件或换一张。");
  }
  if (!image.naturalWidth || !image.naturalHeight)
    throw new Error("图片内容为空，请换一张。");
  return image;
}

/** Save manual adjustments in a new file. The source file is never overwritten. */
export function croppedFile(
  image: HTMLImageElement,
  attrs: ImageAttrs & { rotation?: number },
  crop: Crop,
) {
  const width = image.naturalWidth,
    height = image.naturalHeight;
  const { w, h, cropW, cropH, left, top } = cropBounds(
    width,
    height,
    attrs,
    crop,
  );
  const canvas = document.createElement("canvas");
  // Avoid allocating a second full-resolution camera image on mobile.
  const scale = Math.min(
    1,
    4096 / Math.max(cropW, cropH),
    Math.sqrt(12_000_000 / (cropW * cropH)),
  );
  canvas.width = Math.max(1, Math.round(cropW * scale));
  canvas.height = Math.max(1, Math.round(cropH * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法裁切，试试原图。");
  context.imageSmoothingQuality = "high";
  context.scale(canvas.width / cropW, canvas.height / cropH);
  context.translate(w / 2 - left, h / 2 - top);
  context.rotate(((attrs.rotation ?? 0) * Math.PI) / 180);
  context.drawImage(image, -width / 2, -height / 2);
  return new Promise<File>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = canvas.height = 0;
        if (!blob) return reject(new Error("裁切失败，请换用原图。"));
        const extension = blob.type === "image/webp" ? "webp" : "png";
        resolve(new File([blob], "crop." + extension, { type: blob.type }));
      },
      "image/webp",
      0.92,
    );
  });
}
