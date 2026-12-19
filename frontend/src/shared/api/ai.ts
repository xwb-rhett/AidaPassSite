import {
  keyProviderMismatch,
  modelDiscovery,
  modelGenerationMs,
  modelNamePattern,
  type providerOptions,
} from "@aidapass/shared/modelProviders";
import { ApiError, uploadArticleImage } from "./api";
import { sendOperation } from "./operations";
import { withMemberSession } from "../auth/session";

export const aiPath = "/operations/ai";
// Leave time for the server to return its own failure or saved result.
export const generationRequestMs = modelGenerationMs + 20_000;
export const modelPath = aiPath + "/model";
export const toolsPath = aiPath + "/tools";
export const articlesPath = aiPath + "/articles";
export const skillsPath = aiPath + "/skills";

export type ModelConfig = {
  source: "none" | "saved" | "environment" | "demo";
  version: number;
  provider: string | null;
  name: string | null;
  dailyLimit: number;
  providers: typeof providerOptions;
};

export const imageProviders = {
  seedream: {
    name: "火山方舟 Agent Plan",
    model: "Seedream 5.5",
    service: "doubao",
  },
  openai: { name: "OpenAI", model: "GPT Image", service: "openai" },
} as const;

export type ToolConfig = {
  version: number;
  search: boolean;
  images: boolean;
  imageProvider: keyof typeof imageProviders;
  imageModel: string;
  imageLimit: number;
  imageUsed: number;
};

// Keep an omitted key unchanged. Only an explicit removal sends null.
export function updateTools(
  userId: string,
  { version, imageProvider: current, images }: ToolConfig,
  {
    searchKey,
    imageProvider,
    imageKey,
    imageLimit,
  }: {
    searchKey?: string | null;
    imageProvider?: ToolConfig["imageProvider"];
    imageKey?: string | null;
    imageLimit: number;
  },
  code: string,
) {
  if (window.__AIDAPASS_DEMO__ || window.isSecureContext === false)
    throw new Error("当前环境不支持配置采编工具。");
  if (images && imageProvider && imageProvider !== current && !imageKey)
    throw new Error("切换生图服务商时，请填写新服务商的 API Key。");
  if (imageKey) {
    const provider = imageProviders[imageProvider ?? current];
    if (keyProviderMismatch(provider.service, imageKey))
      throw new Error("请填写" + provider.name + "的生图 API Key。");
  }
  return sendOperation<ToolConfig>(userId, toolsPath, {
    method: "PUT",
    redirect: "error",
    body: JSON.stringify({
      version,
      searchKey,
      imageProvider,
      imageKey,
      imageLimit,
      code,
    }),
  });
}

function checkAccess(config: ModelConfig) {
  if (
    window.__AIDAPASS_DEMO__ ||
    window.isSecureContext === false ||
    (config.source !== "none" && config.source !== "saved")
  )
    throw new Error("当前环境不支持修改模型。");
}

export function canReuseKey(config: ModelConfig, provider: string) {
  return config.source === "saved" && config.provider === provider;
}

function modelKey(config: ModelConfig, provider: string, key?: string) {
  if (!key) {
    if (canReuseKey(config, provider)) return;
    throw new Error("请先填写该服务商的 API Key。");
  }
  if (!/^[\x21-\x7e]{8,512}$/.test(key))
    throw new Error("API Key 应为 8–512 个半角可见字符，不含空格。");
  const mismatch = keyProviderMismatch(provider, key);
  if (mismatch)
    throw new Error(
      "密钥与服务商不匹配，请先将模型服务商切换为 " + mismatch + "。",
    );
  return key;
}

export type ModelIds = { ids: string[]; truncated: boolean };
const validId = new RegExp("^" + modelNamePattern + "$");

export async function getModelIds(
  userId: string,
  config: ModelConfig,
  provider: string,
  key?: string,
  signal?: AbortSignal,
) {
  checkAccess(config);
  const mode = modelDiscovery[provider];
  if (
    (mode !== "key" && mode !== "public") ||
    !config.providers.some((p) => p.id === provider)
  )
    throw new Error("该服务商不支持查询，请手动填写模型 ID。");
  const secret = mode === "key" ? modelKey(config, provider, key) : undefined;
  const result = await sendOperation<ModelIds>(
    userId,
    modelPath + "/ids",
    {
      method: "POST",
      redirect: "error",
      signal,
      body: JSON.stringify({ version: config.version, provider, key: secret }),
    },
    16_000,
  );
  if (
    !Array.isArray(result.ids) ||
    typeof result.truncated !== "boolean" ||
    !result.ids.every(
      (id) =>
        typeof id === "string" &&
        validId.test(id) &&
        (!secret || !id.includes(secret)),
    )
  )
    throw new Error("模型列表格式异常，请手动填写模型 ID。");
  return { ids: result.ids, truncated: result.truncated };
}

export function updateModel(
  userId: string,
  config: ModelConfig,
  code: string,
  connection: { provider: string; name: string; key?: string } | null,
) {
  checkAccess(config);
  const body = { version: config.version, code };
  return sendOperation<ModelConfig>(
    userId,
    modelPath,
    {
      method: connection ? "PUT" : "DELETE",
      redirect: "error",
      body: JSON.stringify(
        connection
          ? {
              ...body,
              provider: connection.provider,
              name: connection.name.trim(),
              key: modelKey(config, connection.provider, connection.key),
            }
          : body,
      ),
    },
    40_000,
  ).catch((error) => {
    if (error instanceof ApiError) throw error;
    throw new Error(
      "未收到服务器确认。请先刷新并核对模型接入状态，避免重复操作。",
    );
  });
}

export type Skill = {
  name: string;
  version: number;
  description: string;
  active: boolean;
  markdown: string;
  createdAt: string;
};

export function saveSkill(
  userId: string,
  markdown: string,
  baseVersion: number,
) {
  return sendOperation<Skill>(userId, skillsPath, {
    method: "POST",
    body: JSON.stringify({ markdown, baseVersion }),
  });
}

export function switchSkill(
  userId: string,
  { name, version, active }: Skill,
  currentVersion: number,
) {
  return sendOperation<Skill>(userId, skillsPath, {
    method: "PATCH",
    body: JSON.stringify({ name, version, active: !active, currentVersion }),
  });
}

export type Run = {
  id: string;
  action: "ask" | "create" | "revise" | "submit";
  model: string | null;
  skills: { name: string; version: number }[];
  status: "running" | "done" | "failed";
  output: string;
  createdAt: string;
  articleId: string | null;
  version: number | null;
};

export type AiStatus = {
  model: string | null;
  dailyLimit: number;
  used: number;
  writer: {
    id: string;
    expiresAt: string;
    active: boolean;
    revoked: boolean;
  } | null;
  runs: Run[];
};

export function grantWriter(userId: string, form: FormData, code?: string) {
  return sendOperation<AiStatus>(userId, aiPath + "/grant", {
    method: "POST",
    body: JSON.stringify({
      days: Number(form.get("days")),
      dailyLimit: Number(form.get("dailyLimit")),
      code: window.__AIDAPASS_DEMO__ ? undefined : code,
    }),
  });
}

export type Article = {
  id: string;
  title: string;
  status: "draft" | "pending" | "rejected" | "published";
  version: number;
};
export type Draft = Article & {
  author: string;
  cover: string | null;
  tag: string;
  summary: string;
  body: string;
  sources: string[];
  report?: {
    checks: string[];
    sources: {
      url: string;
      title: string;
      publishedAt?: string;
      quote?: string;
    }[];
    images: {
      credit: string;
      source?: string;
      license?: string;
      creator?: string;
    }[];
  };
};

export const draftPath = (id: string) =>
  articlesPath + "/" + encodeURIComponent(id);

export function saveDraft(
  userId: string,
  { id, version, title, tag, summary, body, cover, sources }: Draft,
  requestId: string,
) {
  return sendOperation<Draft>(userId, draftPath(id), {
    method: "PUT",
    redirect: "error",
    body: JSON.stringify({
      requestId,
      version,
      title,
      tag,
      summary,
      body,
      cover,
      sources,
    }),
  });
}

export function uploadDraftImage(userId: string, id: string, file: File) {
  return withMemberSession(userId, (headers) =>
    uploadArticleImage(file, headers, draftPath(id) + "/images"),
  );
}

type Target = { articleId: string; version: number };
type Instructions = { prompt: string; skills: string[] };
export type Task =
  | ({ action: "ask" } & Instructions)
  | ({ action: "create"; sources: string[] } & Instructions)
  | ({ action: "revise"; sources: string[] } & Instructions & Target)
  | ({ action: "submit" } & Target);

export function executeTask(userId: string, task: Task, requestId: string) {
  return sendOperation<Run>(
    userId,
    aiPath + "/runs",
    { method: "POST", body: JSON.stringify({ ...task, requestId }) },
    task.action === "submit" ? 40_000 : generationRequestMs,
  );
}
