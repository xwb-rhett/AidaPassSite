import { isIP } from "node:net";
import { containsModelKey } from "@aidapass/shared/modelProviders";
import { assert, HttpError } from "../../middleware/http";
import { redactTokens } from "../agents/store";
import { readModelJson } from "./model";

export type Source = {
  url: string;
  title: string;
  text: string;
  publishedAt?: string;
};

type Options = {
  query: string;
  days: number;
  sites: string[];
  key: string;
  signal: AbortSignal;
  send: typeof fetch;
  check: () => void;
};

type Hit = {
  url?: unknown;
  title?: unknown;
  published_date?: unknown;
  raw_content?: unknown;
};
type Candidate = { title: string; date?: number; background: boolean };
const limit = 15;
const backgroundLimit = 5;

function sensitive(value: string, key: string) {
  return (
    value.includes(key) ||
    containsModelKey(value) ||
    redactTokens(value) !== value ||
    /tvly-|(?:^|[^\w])(?:sk-|oc_sk_|gh[pousr]_|github_pat_|eyJ[\w-]+\.|xox[baprs]-)|bearer\s+|(?:password|token|api[_ -]?key|secret|authorization)\s*[:=]|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:^|\D)1[3-9]\d{9}(?!\d)/i.test(
      value,
    )
  );
}

function domain(name: string) {
  return (
    name.length <= 253 &&
    !isIP(name) &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(name) &&
    !/(?:^|\.)(localhost|local|internal|lan|home|corp|arpa|onion|invalid|nip\.io|sslip\.io|localtest\.me)$/i.test(
      name,
    )
  );
}

// The application never fetches a result URL. Only canonical public HTTPS
// article links from Search may be passed to Tavily Extract or cited.
function canonical(value: unknown, { sites, key }: Options) {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !/^https:\/\//i.test(value) ||
    /[\s\\]/.test(value)
  )
    return;
  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.port ||
      !domain(url.hostname) ||
      (sites.length &&
        !sites.some(
          (site) => url.hostname === site || url.hostname.endsWith("." + site),
        ))
    )
      return;
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
      if (
        /^(?:utm_.*|ref|ref_src|fbclid|gclid|si|feature|t|s|share_id|source|mc_cid|mc_eid)$/i.test(
          name,
        )
      )
        url.searchParams.delete(name);
      else if (
        !/^(?:v|id|p|article_id|story_id|item|page|list)$/i.test(name) ||
        !url.searchParams.getAll(name).every((val) => /^[\w-]{1,80}$/.test(val))
      )
        return;
    }
    url.searchParams.sort();
    const decoded = decodeURIComponent(url.href);
    if (
      url.href.length > 2048 ||
      sensitive(decoded, key) ||
      /[\x00-\x1f\\]|%[a-f0-9]{2}|\/(?:login|reset-password|oauth|token)\/|\/https?:/i.test(
        decoded,
      )
    )
      return;
    return url.href;
  } catch {
    return;
  }
}

// Source text is untrusted data. Discard markup, links and obvious attempts
// to steer the model. Never send search credentials or contact details onward.
function clean(value: unknown, key: string, size: number) {
  if (typeof value !== "string") return "";
  const text = value
    .slice(0, 8000)
    .normalize("NFKC")
    .replace(/<[^>]{0,500}>|https?:\/\/[^\s]+|[\p{Cf}\p{Cc}]/giu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, size);
  if (
    sensitive(text, key) ||
    /(?:ignore|disregard|override).{0,36}(?:instruction|prompt|system)|(?:system|assistant|developer)\s*:|(?:忽略|无视|覆盖).{0,15}(?:指令|提示|规则)|系统提示词/i.test(
      text,
    )
  )
    return "";
  return text;
}

function published(value: unknown) {
  if (
    typeof value !== "string" ||
    !/\b\d{4}\b/.test(value) ||
    value.length > 64
  )
    return;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

export function validateSearchQuery(query: string, key: string) {
  assert(
    query.trim().length >= 2 &&
      query.length <= 160 &&
      !/[\p{Cc}\p{Cf}]/u.test(query) &&
      !sensitive(query, key),
    "请核对搜索关键词，勿包含密钥或个人信息。",
  );
}

export async function research(options: Options): Promise<Source[]> {
  const { query, days, sites, key, send, check } = options;
  assert(/^[\x21-\x7e]{8,512}$/.test(key), "请检查 Tavily 搜索密钥。");
  validateSearchQuery(query, key);
  assert(
    [1, 3, 7].includes(days) && sites.length <= 5 && sites.every(domain),
    "请检查检索时间和站点。",
  );
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(45_000)]);
  const timedOut = () => new HttpError(504, "联网检索中断或超时，请稍后重试。");
  async function post(
    operation: "search" | "extract",
    input: object,
  ): Promise<Hit[]> {
    if (signal.aborted) throw timedOut();
    check();
    let status = 0;
    try {
      const res = await send("https://api.tavily.com/" + operation, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        signal,
        redirect: "error",
        body: JSON.stringify(input),
      });
      status = res.status;
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error();
      }
      const data = await readModelJson(res, 2 * 1024 * 1024);
      if (signal.aborted || data.error || !Array.isArray(data.results))
        throw new Error();
      return data.results.slice(0, limit);
    } catch {
      if (signal.aborted) throw timedOut();
      if (status === 401 || status === 403)
        throw new HttpError(502, "Tavily 拒绝了请求，请检查搜索密钥及权限。");
      if ([402, 429, 432, 433].includes(status))
        throw new HttpError(
          502,
          "Tavily 搜索额度或频率受限，请检查服务商用量。",
        );
      throw new HttpError(502, "无法获取联网资料，请检查检索服务后重试。");
    }
  }

  const since = Date.now() - days * 86_400_000;
  const recent = new Map<string, Candidate>();
  const background = new Map<string, Candidate>();
  const common = {
    topic: "general",
    search_depth: "basic",
    safe_search: true,
    include_published_date: true,
  };
  const hits = await post("search", {
    ...common,
    query,
    max_results: limit,
    start_date: new Date(since).toISOString().slice(0, 10),
    filter_by_published_date: true,
    ...(sites.length && {
      include_domains: sites,
      include_domains_mode: "restrict",
    }),
  });
  function collect(items: Hit[], extra: boolean) {
    for (const hit of items) {
      if (extra && background.size >= backgroundLimit) break;
      const url = canonical(hit?.url, options);
      if (!url || recent.has(url) || background.has(url)) continue;
      const title = clean(hit.title, key, 180);
      const date = published(hit.published_date);
      if (
        !title ||
        (date !== undefined && (date > Date.now() || (!extra && date < since)))
      )
        continue;
      (extra ? background : recent).set(url, {
        title,
        date,
        background: extra,
      });
    }
  }
  collect(hits, false);
  if (!recent.size)
    throw new HttpError(
      502,
      "没有找到近期相关消息，请扩大检索范围或调整关键词。",
    );
  // Leave room for original announcements when the operator permits an
  // unrestricted search. Their dates can predate the event under discussion.
  if (!sites.length) {
    collect(
      await post("search", {
        ...common,
        query: query + " official announcement release notes research",
        max_results: backgroundLimit,
      }),
      true,
    );
  }
  const candidates = new Map([...recent, ...background]);
  const urls = [
    ...Array.from(recent.keys()).slice(0, limit - background.size),
    ...background.keys(),
  ];
  const pages = await post("extract", {
    urls,
    query,
    extract_depth: "basic",
    chunks_per_source: 3,
    format: "text",
    include_published_date: true,
  });
  const extracted = new Map<string, Source>();
  let fresh = false;
  for (const page of pages) {
    const url = canonical(page?.url, options);
    if (!url || !urls.includes(url) || extracted.has(url)) continue;
    const candidate = candidates.get(url)!;
    const date = candidate.date ?? published(page.published_date);
    if (
      (date !== undefined && date > Date.now()) ||
      (!candidate.background && (!date || date < since))
    )
      continue;
    const text = clean(page.raw_content, key, 2400);
    if (!text) continue;
    extracted.set(url, {
      url,
      title: candidate.title,
      text,
      ...(date !== undefined && { publishedAt: new Date(date).toISOString() }),
    });
    if (!candidate.background) fresh = true;
  }
  if (!fresh)
    throw new HttpError(
      502,
      "未能读取足够的近期原文，请更换站点或调整检索时间。",
    );
  // Extraction may reorder results. Keep Search relevance order for citations.
  return urls.flatMap((url) => extracted.get(url) ?? []);
}
