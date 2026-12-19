import { articleText, plainExcerpt } from "./articleBlocks";
import { parseImages } from "./articleImages";
export const WORD_LIMIT = 12000;
// Text, image references and Markdown are transmitted together within the API's JSON limit.
export function articleStats(body: string) {
  const text = articleText(body);
  const count = Array.from(text.replace(/\s/g, "")).length;
  return {
    count,
    minutes: Math.max(1, Math.ceil(count / 400)),
    excerpt: plainExcerpt(body, 110),
    error:
      !count && !parseImages(body).length
        ? "请先输入正文或插入图片。"
        : count > WORD_LIMIT
          ? "正文最多 12000 字，请删减 " + (count - WORD_LIMIT) + " 字。"
          : new TextEncoder().encode(JSON.stringify(body)).length > 120 * 1024
            ? "图片和排版信息过多，请拆成两篇发布。"
            : "",
  };
}
