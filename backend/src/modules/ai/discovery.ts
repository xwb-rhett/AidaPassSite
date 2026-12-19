import { modelNamePattern } from "@aidapass/shared/modelProviders";
import { HttpError } from "../../middleware/http";
import { redactTokens } from "../agents/store";
import { claudeVersion, readModelJson } from "./model";

const valid = new RegExp("^" + modelNamePattern + "$", "v");

export function validModelId(value: unknown, key?: string): value is string {
  return (
    typeof value === "string" &&
    value.length <= 100 &&
    valid.test(value) &&
    (!key || !value.includes(key)) &&
    redactTokens(value) === value
  );
}

// Paths are relative to the fixed inference URL. No browser-supplied host,
// upstream next-link or redirect is ever used, including during pagination.
const listPaths: Record<string, string> = {
  qwen: "/api/v1/models/permissions?authorization_scope=AUTHORIZED&action=INFERENCE&page_no=1&page_size=200",
  anthropic: "/v1/models?limit=1000",
  xai: "/v1/language-models",
  cohere: "/v1/models?endpoint=chat&page_size=1000",
  siliconflow: "/v1/models?sub_type=chat",
  "opencode-go": "/inference/go/v1/models",
  fireworks:
    "/v1/accounts/fireworks/models?filter=supports_serverless%3Dtrue&pageSize=200&readMask=name,kind",
};

const notChat =
  /(?:^|[./:_-])(?:embeddings?|embed|rerank(?:er)?|whisper|tts|asr|speech|transcribe|realtime|moderation|guard|image|video|audio|dall-e|sora|ocr|imagen|veo|bge|flux|wanx)(?:[./:_-]|$)/i;

type Entry = {
  id?: string;
  model?: string;
  name?: string;
  status?: string;
  type?: string;
  task_type?: string | string[];
  active?: boolean;
  archived?: boolean;
  deprecated?: boolean;
  is_deprecated?: boolean;
  permissions?: { inference?: boolean };
  capabilities?: { completion_chat?: boolean };
  endpoints?: string[] | string;
  api?: Record<string, unknown>;
  architecture?: { output_modalities?: string[] };
  modalities?: { output_modalities?: string[]; output?: string[] };
  output_modalities?: string[];
};

function chatId(provider: string, item: Entry, key?: string) {
  if (!item || typeof item !== "object") return;
  const name =
    provider === "qwen"
      ? item.model
      : provider === "cohere" || provider === "fireworks"
        ? item.name
        : item.id;
  if (typeof name !== "string") return;
  const id = provider === "gemini" ? name.replace(/^models\//, "") : name;
  if (!validModelId(id, key) || id.includes("..") || notChat.test(id)) return;
  if (
    item.archived ||
    item.deprecated === true ||
    item.is_deprecated ||
    item.active === false ||
    item.permissions?.inference === false ||
    item.capabilities?.completion_chat === false ||
    /^(?:offline|disabled|deleted|retired)$/i.test(item.status ?? "")
  )
    return;
  const outputs =
    item.architecture?.output_modalities ??
    item.modalities?.output_modalities ??
    item.modalities?.output ??
    item.output_modalities;
  if (
    Array.isArray(outputs) &&
    outputs.length &&
    !outputs.some((v) => /^text$/i.test(v))
  )
    return;
  if (
    provider === "doubao" &&
    !outputs &&
    item.task_type &&
    !/TextGeneration/i.test(String(item.task_type))
  )
    return;
  if (provider === "opencode-go" && item.api && !item.api["chat-completions"])
    return;
  if (provider === "together" && item.type && item.type !== "chat") return;
  if (
    item.endpoints &&
    (provider === "openrouter" || provider === "qianfan") &&
    !/chat\/completions/.test(String(item.endpoints))
  )
    return;
  return id;
}

type Page = {
  output?: { total?: number; page_size?: number };
  nextPageToken?: string;
  next_page_token?: string;
  has_more?: boolean;
  last_id?: string;
};

function nextPage(
  provider: string,
  data: Page,
  page: number,
): [string, string | undefined] | undefined {
  if (
    provider === "qwen" &&
    (data.output?.total ?? 0) > page * (data.output?.page_size || 200)
  )
    return ["page_no", String(page + 1)];
  if (provider === "anthropic" && data.has_more)
    return ["after_id", data.last_id];
  if (provider === "fireworks" && data.nextPageToken)
    return ["pageToken", data.nextPageToken];
  if (provider === "cohere" && data.next_page_token)
    return ["page_token", data.next_page_token];
}

export async function discoverModels(
  provider: string,
  endpoint: string,
  key: string | undefined,
  cancelled: AbortSignal,
  send = fetch,
) {
  const url = new URL(listPaths[provider] ?? "../models", endpoint);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key) headers.Authorization = "Bearer " + key;
  if (provider === "anthropic") headers["anthropic-version"] = claudeVersion;
  const ids = new Set<string>();
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(12000)]);
  let more = false;
  try {
    for (let page = 1; page <= 5; page++) {
      const response = await send(new URL(url), {
        method: "GET",
        headers,
        redirect: "error",
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (key && [401, 403].includes(response.status))
          throw new HttpError(
            502,
            "服务商拒绝读取列表，请核对密钥和模型查询权限，或手动填写模型 ID。",
          );
        if (response.status === 429)
          throw new HttpError(502, "服务商限制了查询频率，请稍后重试。");
        throw new Error();
      }
      const data = await readModelJson(response, 4 * 1024 * 1024);
      const rows = Array.isArray(data)
        ? data
        : (data.data ?? data.models ?? data.output?.permissions);
      if (data.error || data.success === false || !Array.isArray(rows))
        throw new Error();
      more = false;
      for (const row of rows) {
        const id = chatId(provider, row, key);
        if (!id || ids.has(id)) continue;
        if (ids.size >= 1000) {
          more = true;
          break;
        }
        ids.add(id);
      }
      if (more) break;
      const cursor = nextPage(provider, data, page);
      if (!cursor) {
        more =
          !!data.has_more || !!data.nextPageToken || !!data.next_page_token;
        break;
      }
      const [param, next] = cursor;
      more = true;
      if (
        typeof next !== "string" ||
        !next ||
        next.length > 2048 ||
        url.searchParams.get(param) === next ||
        (key && next.includes(key)) ||
        ids.size >= 1000
      )
        break;
      url.searchParams.set(param, next);
    }
    return { ids: [...ids].sort(), truncated: more };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (signal.aborted)
      throw new HttpError(504, "模型列表查询超时，请重试或手动填写模型 ID。");
    throw new HttpError(
      502,
      "无法获取服务商的模型列表，请重试或手动填写模型 ID。",
    );
  }
}
