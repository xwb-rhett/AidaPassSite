/**
 * 文章图片标记：
 *   ![说明](/api/uploads/xxx.jpg){4:3 right 42}
 *   ![说明](/assets/products/xxx.jpg){auto center 100}
 *
 * 标记直接写在正文里，随正文一起保存；渲染时按比例与对齐方式排版。
 * 旧标记中的 block 会按居中处理。
 */

export type ImageWrap = "center" | "left" | "right";

export const imageNamePattern = /^[a-f0-9]{32}\.(?:jpg|png|webp|gif)$/;
const uploadPrefix = "/api/uploads/";

export function articleUploadName(src: string) {
  if (!src.startsWith(uploadPrefix)) return null;
  const name = src.slice(uploadPrefix.length);
  return imageNamePattern.test(name) ? name : null;
}

export type ImageAttrs = {
  ratio: string;
  wrap: ImageWrap;
  width: number;
  rotation?: number;
};

export type ArticleImage = {
  raw: string;
  alt: string;
  src: string;
  attrs: ImageAttrs;
  index: number;
  start: number;
};

export const IMAGE_RATIOS = [
  "auto",
  "1:1",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
  "2:3",
];
export const IMAGE_WRAPS: { id: ImageWrap; label: string }[] = [
  { id: "left", label: "靠左" },
  { id: "center", label: "居中" },
  { id: "right", label: "靠右" },
];

const SRC_PATTERN =
  "(?:\\/api\\/uploads\\/[a-zA-Z0-9._-]+|\\/assets\\/[a-zA-Z0-9._\\/-]+)";

const markerSource = `!\\[([^\\]\\[\\n]*)\\]\\((${SRC_PATTERN})\\)(?:\\{([^}\\n]{0,100})\\})?`;

export function imageMarkerRegex() {
  return new RegExp(markerSource, "g");
}

export function isSafeImageSrc(src: string) {
  return (
    !src.split("/").includes("..") && new RegExp(`^${SRC_PATTERN}$`).test(src)
  );
}

export function parseImageAttrs(raw = ""): ImageAttrs {
  let ratio = "auto";
  let wrap: ImageWrap = "center";
  let width: number | null = null;
  let rotation = 0;
  for (const token of raw.trim().split(/\s+/)) {
    if (!token) continue;
    if (IMAGE_RATIOS.includes(token)) ratio = token;
    else if (/^rot(?:90|180|270)$/.test(token))
      rotation = Number(token.slice(3));
    /* 兼容旧标记：block 视为居中 */
    else if (token === "block") wrap = "center";
    else if (IMAGE_WRAPS.some((w) => w.id === token)) wrap = token as ImageWrap;
    else if (/^\d{1,3}$/.test(token))
      width = Math.min(100, Math.max(20, Number(token)));
  }
  return {
    ratio,
    wrap,
    width: width ?? (wrap === "left" || wrap === "right" ? 42 : 100),
    ...(rotation ? { rotation } : {}),
  };
}

export function buildImageMarker(src: string, alt: string, attrs: ImageAttrs) {
  if (!isSafeImageSrc(src)) throw new Error("图片地址无效。");
  const caption = alt
    .replace(/[[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  const rotation = [90, 180, 270].includes(attrs.rotation ?? 0)
    ? " rot" + attrs.rotation
    : "";
  return `![${caption}](${src}){${attrs.ratio} ${attrs.wrap} ${attrs.width}${rotation}}`;
}

// Keep indices stable while ignoring marker examples inside fenced or inline code.
function imageSource(body: string) {
  if (!body.includes("`") && !body.includes("~~~")) return body;
  let fence = "";
  return body
    .split("\n")
    .map((line) => {
      const trim = line.trim();
      if (fence) {
        if (trim.startsWith(fence) && [...trim].every((c) => c === fence[0]))
          fence = "";
        return " ".repeat(line.length);
      }
      const opening = trim.match(/^(`{3,}|~{3,})\s*([^\s]*)\s*$/);
      if (opening) {
        fence = opening[1];
        return " ".repeat(line.length);
      }
      if (!line.includes("![")) return line;
      const ticks = /(?<!\\)`+/g;
      let start = 0,
        output = "",
        match;
      while ((match = ticks.exec(line))) {
        const end = line.indexOf(match[0], ticks.lastIndex);
        if (end === -1) continue;
        output += line.slice(start, match.index);
        ticks.lastIndex = start = end + match[0].length;
        output += " ".repeat(start - match.index);
      }
      return output + line.slice(start);
    })
    .join("\n");
}

export function parseImages(body: string): ArticleImage[] {
  const images: ArticleImage[] = [];
  if (!body.includes("![")) return [];
  const source = imageSource(body);
  const regex = imageMarkerRegex();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body))) {
    if (source[match.index] !== "!" || !isSafeImageSrc(match[2])) continue;
    images.push({
      raw: match[0],
      alt: match[1],
      src: match[2],
      attrs: parseImageAttrs(match[3]),
      index: images.length,
      start: match.index,
    });
  }
  return images;
}

export function stripImageMarkers(text: string) {
  let cursor = 0,
    plain = "";
  for (const image of parseImages(text)) {
    plain += text.slice(cursor, image.start) + " ";
    cursor = image.start + image.raw.length;
  }
  return plain + text.slice(cursor);
}

/** 替换第 index 个图片标记；不存在时返回原文。 */
export function replaceImageAt(body: string, index: number, marker: string) {
  const image = parseImages(body)[index];
  return image
    ? body.slice(0, image.start) +
        marker +
        body.slice(image.start + image.raw.length)
    : body;
}

export function removeImageAt(body: string, index: number) {
  return replaceImageAt(body, index, "");
}

export function ratioCss(ratio: string) {
  return ratio === "auto" ? undefined : ratio.replace(":", " / ");
}

// One layout contract for contentEditable, the small-screen preview and the published article.
export function imageLayout(attrs: ImageAttrs, standalone: boolean) {
  const base =
    standalone || attrs.wrap === "center" ? "ap-article-img" : "ap-inline-fig";
  return {
    className: base + " " + base + "--" + attrs.wrap,
    width: attrs.width + "%",
  };
}

export function widthAfterAlignment(width: number, wrap: ImageWrap) {
  return wrap !== "center" && width > 70 ? 42 : width;
}

export function showSeparateCover(
  body: string,
  cover: string | null | undefined,
) {
  return !!cover && !parseImages(body).some((image) => image.src === cover);
}
