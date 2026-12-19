import {
  lineSegments,
  parseArticle,
  type InlineSegment,
} from "@aidapass/shared/articleBlocks";
import {
  inlineNodes,
  codeFence,
  languageId,
  safeArticleHref,
  type Inline,
} from "@aidapass/shared/articleInlines";
import {
  buildImageMarker,
  imageLayout,
  ratioCss,
  type ArticleImage,
  type ImageAttrs,
  type ImageWrap,
} from "@aidapass/shared/articleImages";
import { sizeImageBox } from "../site/sizeImageBox";
import type { UploadReader } from "../../shared/components/UploadImage";

export function layoutEditorImage(node: HTMLElement, attrs: ImageAttrs) {
  const layout = imageLayout(attrs, node.tagName === "FIGURE");
  const selected = node.classList.contains("is-selected");
  node.className = layout.className;
  if (selected) node.classList.add("is-selected");
  node.style.width = layout.width;
  node.dataset.wrap = attrs.wrap;
  node.dataset.width = String(attrs.width);
  node.dataset.ratio = attrs.ratio;
  const rotation = attrs.rotation ?? Number(node.dataset.rotation || 0);
  node.dataset.rotation = String(rotation);
  const box = node.querySelector<HTMLElement>(".ap-article-img-box");
  const img = box?.querySelector("img");
  if (box && img) {
    box.dataset.ratio = attrs.ratio;
    box.dataset.rotation = String(rotation);
    box.style.aspectRatio = ratioCss(attrs.ratio) ?? "";
    img.dataset.rotation = String(rotation);
    sizeImageBox(img);
  }
}

export function createImageNode(
  image: ArticleImage,
  doc: Document,
  block: boolean,
  read?: UploadReader,
): HTMLElement {
  const node = doc.createElement(block ? "figure" : "span");
  const box = doc.createElement(block ? "div" : "span");
  const img = doc.createElement("img");

  node.dataset.img = "1";
  node.dataset.src = image.src;
  node.dataset.alt = image.alt;
  node.setAttribute("contenteditable", "false");
  node.setAttribute("draggable", "false");
  node.title = "选中图片调整对齐，拖动边角缩放";
  box.className = "ap-article-img-box";
  img.addEventListener("load", () => sizeImageBox(img));
  img.loading = "lazy";
  img.draggable = false;
  img.alt = image.alt;
  if (read) {
    void read(image.src).then((url) => {
      img.src = url;
    });
  } else img.src = image.src;
  box.appendChild(img);
  node.appendChild(box);
  layoutEditorImage(node, image.attrs);

  if (image.alt) {
    const caption = doc.createElement(block ? "figcaption" : "span");
    caption.className = block ? "" : "ap-inline-fig-caption";
    caption.textContent = image.alt;
    node.appendChild(caption);
  }
  return node;
}

function appendInline(el: HTMLElement, parts: Inline[]) {
  const doc = el.ownerDocument;
  for (const part of parts) {
    if (typeof part === "string") {
      el.appendChild(doc.createTextNode(part));
      continue;
    }
    const node = doc.createElement(part.tag);
    if (part.tag === "code") node.textContent = part.text;
    else if (part.tag !== "br") {
      if (part.tag === "a") node.setAttribute("href", part.href);
      appendInline(node, part.children);
    }
    el.append(node);
  }
}

function appendSegments(
  el: HTMLElement,
  segments: InlineSegment[],
  read?: UploadReader,
) {
  for (const segment of segments) {
    if (segment.type === "text") appendInline(el, inlineNodes(segment.text));
    else
      el.append(createImageNode(segment.image, el.ownerDocument, false, read));
  }
}

/** Build native elements without injecting author-provided HTML. */
export function buildEditorFragment(
  body: string,
  doc: Document = document,
  read?: UploadReader,
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  for (const block of parseArticle(body)) {
    if (block.type === "paragraph") {
      const p = doc.createElement("p");
      appendSegments(p, block.segments, read);
      if (!p.hasChildNodes()) p.append(doc.createElement("br"));
      fragment.append(p);
    } else if (block.type === "heading") {
      const h = doc.createElement(block.level === 2 ? "h2" : "h3");
      appendSegments(h, lineSegments(block.text), read);
      fragment.append(h);
    } else if (block.type === "list") {
      const list = doc.createElement(block.ordered ? "ol" : "ul");
      if (block.ordered && block.start !== 1)
        list.setAttribute("start", String(block.start));
      for (const item of block.items) {
        const li = doc.createElement("li");
        appendSegments(li, lineSegments(item), read);
        list.append(li);
      }
      fragment.append(list);
    } else if (block.type === "quote") {
      const quote = doc.createElement("blockquote");
      const p = doc.createElement("p");
      appendSegments(p, lineSegments(block.text), read);
      quote.append(p);
      fragment.append(quote);
    } else if (block.type === "hr") {
      fragment.append(doc.createElement("hr"));
    } else if (block.type === "code") {
      const pre = doc.createElement("pre");
      const code = doc.createElement("code");
      if (block.lang) pre.dataset.lang = block.lang;
      code.textContent = block.text;
      pre.append(code);
      fragment.append(pre);
    } else if (block.type === "gallery") {
      const gallery = doc.createElement("div");
      gallery.className = "ap-article-gallery";
      gallery.dataset.gallery = "1";
      gallery.contentEditable = "false";
      for (const image of block.images)
        gallery.append(createImageNode(image, doc, true, read));
      fragment.append(gallery);
    } else fragment.append(createImageNode(block.image, doc, true, read));
  }
  return fragment;
}

function markerFromElement(el: HTMLElement) {
  try {
    return buildImageMarker(el.dataset.src || "", el.dataset.alt || "", {
      ratio: el.dataset.ratio || "auto",
      wrap: (el.dataset.wrap as ImageWrap) || "center",
      width: Number(el.dataset.width || 42),
      rotation: Number(el.dataset.rotation || 0),
    });
  } catch {
    return "";
  }
}

function wrapMark(text: string, mark: string) {
  const content = text.trim();
  if (!content) return text;
  const start = text.indexOf(content);
  return (
    text.slice(0, start) +
    mark +
    content +
    mark +
    text.slice(start + content.length)
  );
}

function softBreaks(text: string) {
  return text
    .replace(/\u00a0/g, " ")
    .trim()
    .replace(/\n/g, "  \n");
}

function asParagraph(text: string) {
  return softBreaks(text)
    .replace(/^(?=(?:#{1,6}|[+-])\s|>|---|~~~)/, "\\")
    .replace(/^(\d{1,9})\.(?=\s)/, "$1\\.");
}

function inlineText(node: Node): string {
  if (node.nodeType === 3)
    return (node.nodeValue || "").replace(/([\\`*_[\]])/g, "\\$1");
  if (node.nodeType !== 1) return "";
  const el = node as HTMLElement;
  if (el.dataset.img) return markerFromElement(el);
  if (el.tagName === "BR") return "\n";
  if (el.tagName === "CODE") {
    const text = el.textContent ?? "";
    if (!text) return "";
    const ticks = codeFence(text, 1);
    const pad = /^`|`$|^ .* $/.test(text) ? " " : "";
    return ticks + pad + text + pad + ticks;
  }
  let text = Array.from(el.childNodes, inlineText).join("");
  if (
    el.tagName === "B" ||
    el.tagName === "STRONG" ||
    /^(?:bold|[6-9]00)$/.test(el.style.fontWeight)
  )
    text = wrapMark(text, "**");
  if (
    el.tagName === "I" ||
    el.tagName === "EM" ||
    el.style.fontStyle === "italic"
  )
    text = wrapMark(text, "*");
  if (el.tagName === "A") {
    const href = safeArticleHref(el.getAttribute("href") ?? "");
    if (href && text)
      return (
        "[" +
        text +
        "](" +
        href.replace(/\(/g, "%28").replace(/\)/g, "%29") +
        ")"
      );
  }
  if (/^(P|DIV)$/.test(el.tagName) && el.nextSibling) return text + "\n";
  return text;
}

function codeText(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue ?? "";
  const el = node as HTMLElement;
  if (el.tagName === "BR") return "\n";
  const raw = Array.from(node.childNodes, codeText).join("");
  return /^(DIV|P)$/.test(el.tagName) && el.previousSibling ? "\n" + raw : raw;
}

/** Serialize inline siblings as a single paragraph, including bare text or styled nodes at
 * the root that browsers can produce after paste, undo or select-all. */
export function serializeEditor(root: HTMLElement): string {
  const blocks: string[] = [];
  let run = "";
  const flush = () => {
    const text = asParagraph(run);
    if (text) blocks.push(text);
    run = "";
  };
  for (const child of Array.from(root.childNodes)) {
    const el = child as HTMLElement;
    if (
      child.nodeType !== 1 ||
      !/^(?:FIGURE|P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|HR|PRE)$/.test(el.tagName)
    ) {
      run += inlineText(child);
      continue;
    }
    flush();
    if (el.dataset.img) {
      blocks.push(markerFromElement(el));
    } else if (
      el.dataset.gallery ||
      el.classList.contains("ap-article-gallery")
    ) {
      const row = Array.from(
        el.querySelectorAll<HTMLElement>("[data-img]"),
        markerFromElement,
      );
      blocks.push(row.filter(Boolean).join(" "));
    } else if (
      (el.tagName === "P" || el.tagName === "DIV") &&
      el.querySelector(
        ":scope > :is(p,div,ul,ol,hr,blockquote,h1,h2,h3,pre,figure)",
      )
    ) {
      // Chromium sometimes creates <p><ol>…</ol></p> for an editing command.
      blocks.push(serializeEditor(el));
    } else if (el.tagName === "PRE") {
      const code = codeText(el);
      const fence = codeFence(code, 3);
      const lang = languageId(
        el.dataset.lang ?? el.querySelector("code")?.dataset.lang ?? "",
      );
      blocks.push(fence + lang + "\n" + code + "\n" + fence);
    } else if (el.tagName === "HR") {
      blocks.push("---");
    } else if (el.tagName === "OL" || el.tagName === "UL") {
      const start = Number(el.getAttribute("start") ?? 1);
      const items = Array.from(el.querySelectorAll(":scope > li"), (li) =>
        softBreaks(inlineText(li)),
      ).filter(Boolean);
      blocks.push(
        items
          .map(
            (item, index) =>
              (el.tagName === "OL" ? start + index + ". " : "- ") + item,
          )
          .join("\n"),
      );
    } else {
      const text = Array.from(el.childNodes, inlineText).join("");
      if (!text.trim()) continue;
      if (/^H[1-6]$/.test(el.tagName))
        blocks.push(
          (/^H[1-2]$/.test(el.tagName) ? "## " : "### ") + softBreaks(text),
        );
      else if (el.tagName === "BLOCKQUOTE")
        blocks.push("> " + softBreaks(text));
      else blocks.push(asParagraph(text));
    }
  }
  flush();
  return blocks.filter(Boolean).join("\n\n");
}
