// Generation has a longer deadline than a lightweight connection probe.
export const modelGenerationMs = 180_000;

// The server accepts only these IDs. Console links and hints stay local to the UI.
type Provider = {
  id: string;
  label: string;
  group: "国内服务商" | "海外服务商" | "聚合服务";
  url: string;
  suggestedModel: string;
  keyPage: string;
  hint?: string;
};

export const modelProviders: readonly Provider[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    group: "国内服务商",
    url: "https://api.deepseek.com/chat/completions",
    suggestedModel: "deepseek-flash",
    keyPage: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "qwen",
    label: "阿里云百炼 · 通义千问",
    group: "国内服务商",
    url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    suggestedModel: "qwen3.8-flash",
    keyPage:
      "https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key",
    hint: "使用北京地域的百炼 API Key，其他地域的密钥不能混用。",
  },
  {
    id: "zhipu",
    label: "智谱 · GLM",
    group: "国内服务商",
    url: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    suggestedModel: "glm-4.7-flash",
    keyPage: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    hint: "使用智谱开放平台的通用 API Key。Coding 套餐有独立的接入地址。",
  },
  {
    id: "moonshot",
    label: "月之暗面 · Kimi",
    group: "国内服务商",
    url: "https://api.moonshot.cn/v1/chat/completions",
    suggestedModel: "kimi-k3.1-pro",
    keyPage: "https://platform.kimi.com/console/api-keys",
    hint: "使用 Kimi 开放平台的国内 API Key。",
  },
  {
    id: "minimax",
    label: "MiniMax",
    group: "国内服务商",
    url: "https://api.minimax.cn/v1/chat/completions",
    suggestedModel: "MiniMax-M3",
    keyPage: "https://platform.minimax.cn/console/keys",
    hint: "使用国内开放平台按量付费的 API Key。",
  },
  {
    id: "doubao",
    label: "火山方舟 · 豆包",
    group: "国内服务商",
    url: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    suggestedModel: "doubao-seed-2-1-lite-260915",
    keyPage: "https://ark.volcengine.com/region:cn-beijing/apikey",
    hint: "在北京地域开通模型并创建方舟 API Key。也可填写已开通的推理接入点 ID。",
  },
  {
    id: "hunyuan",
    label: "腾讯混元 · TokenHub",
    group: "国内服务商",
    url: "https://tokenhub.tencentmaas.com/v1/chat/completions",
    suggestedModel: "hy4-flash",
    keyPage: "https://console.cloud.tencent.com/tokenhub/apikey?regionId=1",
    hint: "使用腾讯云 TokenHub 的通用 API Key。",
  },
  {
    id: "qianfan",
    label: "百度千帆 · 文心",
    group: "国内服务商",
    url: "https://qianfan.baidubce.com/v2/chat/completions",
    suggestedModel: "ernie-light-dt-1.0",
    keyPage: "https://console.bce.baidu.com/iam/#/iam/apikey/list",
    hint: "选择千帆 ModelBuilder 并为 V2 应用创建 API Key。",
  },
  {
    id: "spark",
    label: "讯飞星火",
    group: "国内服务商",
    url: "https://spark-api-open.xf-yun.com/v1/chat/completions",
    suggestedModel: "4.0Ultra",
    keyPage: "https://console.xfyun.cn/services/cbm",
    hint: "请在密钥框填写与所选模型对应的 HTTP APIPassword，默认使用 4.0Ultra。",
  },
  {
    id: "mimo",
    label: "小米 · MiMo",
    group: "国内服务商",
    url: "https://api.xiaomimimo.com/v1/chat/completions",
    suggestedModel: "mimo-v2.6-flash",
    keyPage: "https://mimo.mi.com/platform/console/api-keys",
    hint: "请使用按量付费的 API Key。Token Plan 的 tp- 密钥使用独立端点。",
  },
  {
    id: "stepfun",
    label: "阶跃星辰 · StepFun",
    group: "国内服务商",
    url: "https://api.stepfun.com/v1/chat/completions",
    suggestedModel: "step-5-preview",
    keyPage: "https://platform.stepfun.com/",
    hint: "在中国站点击「获取 API Key」。如未开通 Step 5 预览版，可改用账号支持的文本模型。",
  },
  {
    id: "openai",
    label: "OpenAI",
    group: "海外服务商",
    url: "https://api.openai.com/v1/chat/completions",
    suggestedModel: "gpt-5.4-mini",
    keyPage: "https://platform.openai.com/api-keys",
    hint: "请选择支持 Chat Completions 的模型。",
  },
  {
    id: "anthropic",
    label: "Anthropic · Claude",
    group: "海外服务商",
    url: "https://api.anthropic.com/v1/messages",
    suggestedModel: "claude-haiku-5-5",
    keyPage: "https://platform.claude.com/keys/api-keys",
    hint: "创建限定到单个工作区的开发者密钥。组织级密钥还需要工作区 ID。",
  },
  {
    id: "gemini",
    label: "Google · Gemini",
    group: "海外服务商",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    suggestedModel: "gemini-3.5-flash-lite",
    keyPage: "https://aistudio.google.com/apikey",
    hint: "在 Google AI Studio 项目下创建可访问 Gemini API 的密钥。",
  },
  {
    id: "xai",
    label: "xAI · Grok",
    group: "海外服务商",
    url: "https://api.x.ai/v1/chat/completions",
    suggestedModel: "grok-4.3",
    keyPage: "https://console.x.ai/team/default/api-keys",
  },
  {
    id: "mistral",
    label: "Mistral AI",
    group: "海外服务商",
    url: "https://api.mistral.ai/v1/chat/completions",
    suggestedModel: "mistral-small-latest",
    keyPage: "https://console.mistral.ai/api-keys/",
  },
  {
    id: "cohere",
    label: "Cohere",
    group: "海外服务商",
    url: "https://api.cohere.ai/compatibility/v1/chat/completions",
    suggestedModel: "command-a-03-2025",
    keyPage: "https://dashboard.cohere.com/api-keys",
  },
  {
    id: "siliconflow",
    label: "硅基流动 · SiliconFlow",
    group: "聚合服务",
    url: "https://api.siliconflow.cn/v1/chat/completions",
    suggestedModel: "deepseek-ai/DeepSeek-V4-Flash",
    keyPage: "https://cloud.siliconflow.cn/me/account/ak",
    hint: "使用硅基流动中国站的密钥，模型 ID 需保留组织名前缀。",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    group: "聚合服务",
    url: "https://openrouter.ai/api/v1/chat/completions",
    suggestedModel: "openai/gpt-5.4-mini",
    keyPage: "https://openrouter.ai/settings/keys",
    hint: "使用 OpenRouter 的密钥，模型 ID 需保留厂商前缀。",
  },
  {
    id: "opencode-go",
    label: "OpenCode Go",
    group: "聚合服务",
    url: "https://opencode.ai/inference/go/openai/v1/chat/completions",
    suggestedModel: "kimi-k3",
    keyPage: "https://opencode.ai/console",
    hint: "打开 Account → Personal API keys，选择已订阅 Go 的工作区并创建密钥。Go 主要面向编程 Agent，采编请求可能受限。",
  },
  {
    id: "groq",
    label: "Groq",
    group: "聚合服务",
    url: "https://api.groq.com/openai/v1/chat/completions",
    suggestedModel: "openai/gpt-oss-20b",
    keyPage: "https://console.groq.com/keys",
  },
  {
    id: "together",
    label: "Together AI",
    group: "聚合服务",
    url: "https://api.together.ai/v1/chat/completions",
    suggestedModel: "Qwen/Qwen3.5-9B",
    keyPage: "https://api.together.ai/settings/projects/~current/api-keys",
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    group: "聚合服务",
    url: "https://api.fireworks.ai/inference/v1/chat/completions",
    suggestedModel: "accounts/fireworks/models/glm-5p3-flash",
    keyPage: "https://app.fireworks.ai/settings/users/api-keys",
    hint: "模型 ID 需包含完整的 accounts/…/models/… 路径。",
  },
  {
    id: "cerebras",
    label: "Cerebras",
    group: "聚合服务",
    url: "https://api.cerebras.ai/v1/chat/completions",
    suggestedModel: "qwen-3.8-27b",
    keyPage: "https://cloud.cerebras.ai/platform/keys",
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    group: "聚合服务",
    url: "https://integrate.api.nvidia.com/v1/chat/completions",
    suggestedModel: "google/gemma-3-12b-it",
    keyPage: "https://build.nvidia.com/settings/api-keys",
    hint: "请核对模型的授权范围和试用额度。",
  },
];

export const providerOptions = modelProviders.map(
  ({ id, label, url, suggestedModel }) => ({ id, label, url, suggestedModel }),
);

// Unlisted providers keep manual entry. Public catalogs never receive a key.
export const modelDiscovery: Readonly<
  Record<string, "key" | "public" | undefined>
> = {
  deepseek: "key",
  qwen: "key",
  zhipu: "key",
  moonshot: "key",
  minimax: "key",
  doubao: "key",
  hunyuan: "key",
  qianfan: "key",
  mimo: "key",
  stepfun: "key",
  openai: "key",
  anthropic: "key",
  gemini: "key",
  xai: "key",
  mistral: "key",
  cohere: "key",
  siliconflow: "key",
  openrouter: "public",
  "opencode-go": "public",
  groq: "key",
  together: "key",
  fireworks: "key",
  cerebras: "key",
  nvidia: "public",
};

// Only distinctive prefixes identify a provider. Many unrelated APIs share sk-.
const keyOwners: [RegExp, string][] = [
  [/^oc_sk_/i, "opencode-go"],
  [/^sk-ant-/i, "anthropic"],
  [/^sk-(?:proj|svcacct)-/i, "openai"],
  [/^sk-or-v1-/i, "openrouter"],
  [/^gsk_/i, "groq"],
  [/^xai-/i, "xai"],
  [/^nvapi-/i, "nvidia"],
  [/^(?:AIza|AQ\.)/, "gemini"],
  [/^bce-v3\//i, "qianfan"],
];

// Also protect saved instructions before any provider has been connected.
export function containsModelKey(text: string) {
  return (text.match(/[\w.\/-]{8,}/g) ?? []).some(
    (word) =>
      /^(?:sk-|tvly-)/i.test(word) ||
      keyOwners.some(([pattern]) => pattern.test(word)),
  );
}

export function keyProviderMismatch(id: string, key: string) {
  if (/^tvly-/i.test(key)) return "Tavily";
  const owner = keyOwners.find(([pattern]) => pattern.test(key))?.[1];
  if (owner && owner !== id)
    return modelProviders.find((item) => item.id === owner)?.label;
}

// Shared by the browser's pattern attribute, backend and OpenAPI.
export const modelNamePattern = String.raw`(?!(?:.*\/)?(?:[sS][kK]-|[oO][cC]_[sS][kK]_|gsk_|xai-|nvapi-|AIza|AQ\.|bce-v3\/))[A-Za-z0-9][A-Za-z0-9._\/:\-]{0,99}`;
