import { parseImages, type ArticleImage } from "./articleImages";
import {
  inlineNodes,
  plainInline,
  languageId,
  safeArticleHref,
} from "./articleInlines";

export { safeArticleHref };

export type InlineSegment =
  { type: "text"; text: string } | { type: "img"; image: ArticleImage };

export type ArticleBlock =
  | { type: "paragraph"; segments: InlineSegment[] }
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "list"; items: string[]; ordered: boolean; start: number }
  | { type: "quote"; text: string }
  | { type: "hr" }
  | { type: "image"; image: ArticleImage }
  | { type: "gallery"; images: ArticleImage[] }
  | { type: "code"; text: string; lang: string };

export function lineSegments(line: string): InlineSegment[] {
  const result: InlineSegment[] = [];
  let cursor = 0;
  for (const image of parseImages(line)) {
    if (image.start > cursor)
      result.push({ type: "text", text: line.slice(cursor, image.start) });
    result.push({ type: "img", image });
    cursor = image.start + image.raw.length;
  }
  if (cursor < line.length)
    result.push({ type: "text", text: line.slice(cursor) });
  return result;
}

/** Shared block model for imported Markdown, contentEditable, the preview and published pages. */
export function parseArticle(body: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const paragraph: string[] = [];
  let list: Extract<ArticleBlock, { type: "list" }> | undefined;
  function flush() {
    if (paragraph.length)
      blocks.push({
        type: "paragraph",
        segments: lineSegments(paragraph.join(" ").trim()),
      });
    paragraph.length = 0;
    list = undefined;
  }
  for (let n = 0; n < lines.length; n++) {
    let raw = lines[n];
    const fence = raw.match(/^\s*(`{3,}|~{3,})\s*([^\s]*)\s*$/);
    if (fence) {
      flush();
      const code = [];
      while (++n < lines.length) {
        const end = lines[n].trim();
        if (
          end.startsWith(fence[1]) &&
          [...end].every((c) => c === fence[1][0])
        )
          break;
        code.push(lines[n]);
      }
      blocks.push({
        type: "code",
        lang: languageId(fence[2]),
        text: code.join("\n"),
      });
      continue;
    }
    if (!raw.trim()) {
      flush();
      continue;
    }
    // A double trailing space represents a soft line break inside one editable block.
    while (n + 1 < lines.length && raw.endsWith("  ") && lines[n + 1] !== "") {
      raw = raw.slice(0, -2) + "\n" + lines[++n];
    }
    const line = raw.trim();
    const item = line.match(/^(?:[*+-]|(\d{1,9})[.)])\s+([\s\S]+)/);
    if (item) {
      const ordered = !!item[1];
      if (!list || list.ordered !== ordered) {
        flush();
        list = {
          type: "list",
          ordered,
          start: Number(item[1] || 1),
          items: [],
        };
        blocks.push(list);
      }
      list.items.push(item[2]);
      continue;
    }
    list = undefined;
    const heading = line.match(/^(#{1,6})\s+([\s\S]+)/);
    if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: heading[1].length <= 2 ? 2 : 3,
        text: heading[2],
      });
    } else if (/^([-*_])\1{2,}$/.test(line)) {
      flush();
      blocks.push({ type: "hr" });
    } else if (line.startsWith(">")) {
      flush();
      blocks.push({ type: "quote", text: line.replace(/^>\s?/, "") });
    } else if (line.includes("![")) {
      const segments = lineSegments(line);
      const pictures = segments.flatMap((part) =>
        part.type === "img" ? [part.image] : [],
      );
      if (!pictures.length) {
        paragraph.push(line);
        continue;
      }
      flush();
      if (segments.some((part) => part.type === "text" && part.text.trim())) {
        blocks.push({ type: "paragraph", segments });
      } else if (pictures.length === 1 || line.includes("\n")) {
        for (const image of pictures) blocks.push({ type: "image", image });
      } else blocks.push({ type: "gallery", images: pictures });
    } else paragraph.push(line);
  }
  flush();
  return blocks;
}

function plainSegments(segments: InlineSegment[]) {
  return segments
    .map((s) => (s.type === "text" ? plainInline(inlineNodes(s.text)) : " "))
    .join("")
    .trim();
}

function blockText(block: ArticleBlock): string {
  switch (block.type) {
    case "paragraph":
      return plainSegments(block.segments);
    case "heading":
    case "quote":
      return plainSegments(lineSegments(block.text));
    case "list":
      return block.items
        .map((text) => plainSegments(lineSegments(text)))
        .join("\n");
    case "code":
      return block.text;
    default:
      return "";
  }
}

/** No DOM or browser globals are needed by these functions. Shared with server-side validation. */
export function articleText(body: string) {
  return parseArticle(body).map(blockText).filter(Boolean).join("\n").trim();
}

export function plainExcerpt(body: string, max = 120) {
  const blocks = parseArticle(body);
  const paragraphs = blocks
    .filter((block) => block.type === "paragraph")
    .map(blockText)
    .filter(Boolean);
  const text = (paragraphs.length ? paragraphs : blocks.map(blockText))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") + "…" : text;
}
