import { sizeImageBox } from "./sizeImageBox";
import { UploadImage } from "../../shared/components/UploadImage";
import { createContext, useContext, type ReactNode } from "react";
import {
  parseArticle,
  lineSegments,
  plainExcerpt,
  type ArticleBlock,
  type InlineSegment,
} from "@aidapass/shared/articleBlocks";
import { codeParts, inlineNodes, type Inline } from "@aidapass/shared/articleInlines";
import {
  isSafeImageSrc,
  imageLayout,
  ratioCss,
  stripImageMarkers,
  type ArticleImage,
} from "@aidapass/shared/articleImages";

export { plainExcerpt };
export const ImageViewerContext = createContext<
  ((image: HTMLImageElement) => void) | null
>(null);

function ImageFigure({
  image,
  block,
}: {
  image: ArticleImage;
  block: boolean;
}) {
  const { attrs, src, alt } = image;
  const open = useContext(ImageViewerContext);
  if (!isSafeImageSrc(src)) return null;
  const layout = imageLayout(attrs, block);
  const rotation = attrs.rotation || 0;
  const box = {
    className: "ap-article-img-box",
    "data-rotation": rotation,
    "data-ratio": attrs.ratio,
    style: { aspectRatio: ratioCss(attrs.ratio) },
  };
  const img = (
    <UploadImage
      src={src}
      alt={alt}
      loading="lazy"
      data-rotation={rotation}
      ref={(el) => {
        if (el?.complete) sizeImageBox(el);
      }}
      onLoad={(e) => sizeImageBox(e.currentTarget)}
    />
  );
  return (
    <figure
      className={layout.className}
      style={{ width: layout.width }}
      data-wrap={attrs.wrap}
      data-rotation={rotation}
    >
      {open ? (
        <button
          {...box}
          type="button"
          aria-label={"查看大图 " + alt}
          onClick={(e) => open(e.currentTarget.querySelector("img")!)}
        >
          {img}
        </button>
      ) : (
        <div {...box}>{img}</div>
      )}
      {alt && <figcaption>{alt}</figcaption>}
    </figure>
  );
}

function formatInline(parts: Inline[]): ReactNode[] {
  return parts.map((token, i) => {
    if (typeof token === "string") return token;
    if (token.tag === "br") return <br key={i} />;
    if (token.tag === "code") return <code key={i}>{token.text}</code>;
    if (token.tag === "a")
      return (
        <a
          key={i}
          href={token.href}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
        >
          {formatInline(token.children)}
        </a>
      );
    const Tag = token.tag;
    return <Tag key={i}>{formatInline(token.children)}</Tag>;
  });
}

function RichLine({
  segments,
  tag,
}: {
  segments: InlineSegment[];
  tag: "p" | "h2" | "h3" | "li";
}) {
  const Tag = tag;
  if (!segments.some((s) => s.type === "img")) {
    return (
      <Tag>
        {formatInline(
          inlineNodes(
            segments.map((s) => (s.type === "text" ? s.text : "")).join(""),
          ),
        )}
      </Tag>
    );
  }
  const content = segments.map((part, i) =>
    part.type === "img" ? (
      <ImageFigure key={"img" + i} image={part.image} block={false} />
    ) : (
      <span key={"text" + i}>{formatInline(inlineNodes(part.text))}</span>
    ),
  );
  // Keep native figures (and their zoom buttons) out of paragraph and heading content models.
  if (tag === "li") return <li className="ap-img-wrap">{content}</li>;
  if (tag === "p") return <div className="ap-img-wrap">{content}</div>;
  const level = tag === "h2" ? 2 : 3;
  return (
    <div className="ap-img-wrap" role="heading" aria-level={level}>
      {content}
    </div>
  );
}

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "paragraph":
      return <RichLine segments={block.segments} tag="p" />;
    case "heading":
      return (
        <RichLine
          segments={lineSegments(block.text)}
          tag={block.level === 2 ? "h2" : "h3"}
        />
      );
    case "list": {
      const items = block.items.map((item, index) => (
        <RichLine key={index} segments={lineSegments(item)} tag="li" />
      ));
      return block.ordered ? (
        <ol start={block.start === 1 ? undefined : block.start}>{items}</ol>
      ) : (
        <ul>{items}</ul>
      );
    }
    case "quote":
      return (
        <blockquote>
          <RichLine segments={lineSegments(block.text)} tag="p" />
        </blockquote>
      );
    case "hr":
      return <hr />;
    case "image":
      return <ImageFigure image={block.image} block />;
    case "gallery":
      return (
        <div className="ap-article-gallery" data-gallery="1">
          {block.images.map((img, i) => (
            <ImageFigure key={i} image={img} block />
          ))}
        </div>
      );
    case "code":
      return (
        <pre
          data-lang={block.lang || undefined}
          tabIndex={0}
          aria-label={block.lang ? block.lang + " 代码" : "代码"}
        >
          <code>
            {codeParts(block.text, block.lang).map(({ kind, text }, i) =>
              kind ? (
                <span className={"ap-token-" + kind} key={i}>
                  {text}
                </span>
              ) : (
                text
              ),
            )}
          </code>
        </pre>
      );
  }
}

export function ArticleBody({ body }: { body: string }) {
  const blocks = parseArticle(body);
  return (
    <div className="ap-article-body">
      {blocks.length ? (
        blocks.map((block, i) => <Block key={i} block={block} />)
      ) : (
        <p className="ap-muted">这篇文章还没有正文。</p>
      )}
    </div>
  );
}

export function visibleSummary(body: string, summary: string) {
  const text = summary.trim();
  if (
    !text ||
    text === plainExcerpt(body, 110) ||
    stripImageMarkers(text).trim() === ""
  )
    return "";
  return text;
}
