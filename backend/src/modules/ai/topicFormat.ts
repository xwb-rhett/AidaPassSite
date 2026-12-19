import { plainExcerpt } from "@aidapass/shared/articleBlocks";
import { stripImageMarkers } from "@aidapass/shared/articleImages";
import { containsModelKey } from "@aidapass/shared/modelProviders";
import { categories } from "@aidapass/shared/sections";
import { HttpError } from "../../middleware/http";
import { redactTokens } from "../agents/store";
import type { Area } from "./jobSources";
import type { Model } from "./model";

export type Topic = {
  title: string;
  body: string;
  summary: string;
  tag: string;
};

function numberOf(value: string) {
  if (/^\d+$/.test(value)) return Number(value);
  if (value.length === 1)
    return " 一二三四五".indexOf(value.replace("两", "二"));
  return ["", "one", "two", "three", "four", "five"].indexOf(
    value.toLowerCase(),
  );
}

// Only count deliverables, not dates, word limits, steps or facts to verify.
function countIn(text: string) {
  const normalized = text
    .normalize("NFKC")
    .trim()
    .replace(/[1-9一二三四五]\s*[-~至到]\s*[1-9一二三四五]/g, "")
    .replace(
      /[1-5一二三四五两]\s*个\s*(?:工作日|月|季度|小时|步骤|要点|事实|案例|来源)/g,
      "",
    );
  const match =
    normalized.match(
      /(?<![0-9.第十百千万一二三四五六七八九两])([1-5一二三四五两])\s*(?:篇|(?:[个份条则组][\p{L} ]{0,16}?)?(?:选题|话题|稿件|文章|资讯|帖子|内容|提案|初稿|草稿|新闻|报道|指南|建议|方案|短文|产品介绍)|[个条份则](?=$|[。!?]))/u,
    ) ??
    normalized.match(
      /(?<!\.)\b([1-5]|one|two|three|four|five)\s+(?:(?!(?:days?|weeks?|months?|steps?)\b)[a-z]+\s+){0,3}(?:topics?|articles?|drafts?|posts?|stories|ideas?|proposals?)\b/i,
    );
  return match ? numberOf(match[1]) : undefined;
}

export function requestedCount(
  instruction = "",
  prompt = "",
): number | undefined {
  return countIn(prompt) ?? countIn(instruction);
}

export function topicFormat(area: Area, count?: number) {
  return (
    "按岗位和本次补充要求输出" +
    (count ? "恰好 " + count : " 1 至 5") +
    ' 个独立稿件。只返回 JSON {"topics":[{"title":"标题","summary":"摘要","body":"稿件正文","tag":"分类"}]}。' +
    "多篇时优先保证每篇完整，未指定篇幅时每篇正文以 200 至 300 字为宜。" +
    "每个选题单独占一项，不得把多个选题塞进同一篇。单篇内部的步骤和核实事项留在该篇正文。标题不超过 80 字，摘要不超过 160 字。资料不足时注明局限，保留待核实事项。禁止生成图片、虚构来源或执行发布。" +
    (area === "news"
      ? "分类可选：" + categories.news.join("、")
      : "保留当前栏目，分类留空。")
  );
}

const clean = (value: unknown) =>
  typeof value === "string"
    ? stripImageMarkers(value)
        .replace(/!\[[^\]\n]*\]\([^\n)]*\)/g, "")
        .trim()
    : "";

function topic(item: unknown): Topic {
  const fields: Record<string, unknown> | null =
    typeof item === "string"
      ? { title: item }
      : (item as Record<string, unknown> | null);
  const first = (...names: string[]) =>
    names.map((name) => clean(fields?.[name])).find(Boolean) || "";
  const summary = first("summary", "摘要", "简介");
  const body = first(
    "body",
    "content",
    "text",
    "description",
    "正文",
    "内容",
    "描述",
  );
  const title = first(
    "title",
    "headline",
    "topic",
    "标题",
    "选题",
    "题目",
  ).replace(/[\r\n]+/g, " ");
  const tag = first("tag", "category", "分类");
  if (!title && !body && !summary)
    throw new HttpError(400, "选题缺少可用的文字内容，未存稿。");
  return {
    title: (
      title || plainExcerpt((body || summary).split("\n", 1)[0], 79)
    ).slice(0, 80),
    body: body || summary || title,
    summary: summary.slice(0, 160),
    tag: categories.news.find((t) => t === tag) ?? "深度观察",
  };
}

function readJson(text: string): Topic[] | undefined {
  const json =
    text.match(/```(?:json)?\s*([\[{][\s\S]*?)```/i)?.[1] ??
    text.match(/(?:^|\n|[:：])\s*([\[{][\s\S]*[\]}])\s*$/)?.[1] ??
    text;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== "object") return;
  const rows = Array.isArray(parsed)
    ? parsed
    : (parsed.topics ?? parsed.选题 ?? [parsed]);
  if (!Array.isArray(rows) || !rows.length || rows.length > 5)
    throw new HttpError(400, "一次运行需返回 1 至 5 个独立稿件。");
  return rows.map(topic);
}

// Older job reports have a caveat paragraph followed by "1. **标题**".
function fromReport(text: string, count?: number) {
  const single = () => [topic({ body: text })];
  if (count === 1) return single();
  const numbered = [
    ...text.matchAll(
      /^(?:#{1,6}[ \t]+)?(?:\*\*)?((?:选题|话题|稿件|topic|article)[ \t]*)?[（(]?(\d{1,2}|[一二三四五六七八九十])[.．、:：)）](?!\d)[ \t]*(.+)$/gim,
    ),
  ];
  const ordered =
    numbered.length && numbered.every((m, i) => numberOf(m[2]) === i + 1);
  const parts = ordered
    ? numbered
    : [...text.matchAll(/^(#{1,6})[ \t]+(.+)$/gm)];
  if (!ordered && parts.length > 2 && parts[0][1].length < parts[1][1].length)
    parts.shift();
  if (parts.length < 2 || parts.length > 5) return single();
  const intro = text.slice(0, parts[0].index);
  const labels = parts.map((m) =>
    (ordered ? m[3] : m[2]).replace(/^\*\*|\*\*$/g, "").trim(),
  );
  if (
    /步骤|操作流程|操作方法|如何操作|steps|instructions/i.test(intro) ||
    labels.every((label) =>
      /^(?:打开|点击|输入|选择|确认|保存|返回|关闭|提交|退出|安装|启动|open\b|click\b|select\b|save\b)/i.test(
        label,
      ),
    ) ||
    labels.some((label) =>
      /^(?:背景|步骤|方法|结论|待核实|总结|参考资料|step\b)/i.test(label),
    )
  )
    return single();
  if (
    !/选题|话题|topics?|articles?/i.test(intro) &&
    !parts.every((m) => m[1] || m[0].startsWith("#") || m[0].includes("**")) &&
    (!count || intro.trim())
  )
    return single();
  return parts.map((part, i) => {
    const label = labels[i].match(/^(.+?)\*\*[：: \t]*(.*)$/);
    const title = label?.[1] ?? labels[i];
    const inline = label?.[2];
    const details = text
      .slice(part.index + part[0].length, parts[i + 1]?.index)
      .trim();
    return topic({
      title: plainExcerpt(title, 79),
      body: [inline, details].filter(Boolean).join("\n") || labels[i],
    });
  });
}

export function newsResult(
  text: string,
  model?: Model,
  count?: number,
): { topics: Topic[]; output: string } {
  function validate(value: string) {
    if (
      redactTokens(value) !== value ||
      containsModelKey(value) ||
      /\bBearer\s+\S+/i.test(value)
    )
      throw new HttpError(400, "选题包含疑似凭证，未存稿。");
    model?.validate?.(value);
  }
  validate(text);
  const structured = readJson(text);
  let topics = structured ?? fromReport(text, count);
  // Some providers wrap the entire numbered report in a single JSON item.
  if (count && count > 1 && structured?.length === 1) {
    const parts = fromReport(structured[0].body, count);
    if (parts.length === count) topics = parts;
  }
  for (const item of topics)
    for (const value of Object.values(item)) validate(value);
  const output = structured
    ? topics.map((t, i) => i + 1 + ". " + t.title + "\n" + t.body).join("\n\n")
    : text;
  return { topics, output };
}
