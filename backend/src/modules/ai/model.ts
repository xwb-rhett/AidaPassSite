import { randomUUID } from "node:crypto";
import {
  modelGenerationMs,
  providerOptions,
} from "@aidapass/shared/modelProviders";
import { hash } from "../../input";
import { HttpError } from "../../middleware/http";
import { redactTokens } from "../agents/store";

export const claudeVersion = "2026-10-21";

// Bound decoded bytes, including compressed and chunked upstream responses.
export async function readModelJson(response: Response, limit: number) {
  if (!response.body) throw new Error();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error();
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

// Use non-streaming output for the recommended models. Only send optional
// reasoning controls to model IDs that explicitly support them.
function modelOptions(id: string, probe: boolean) {
  switch (id) {
    case "deepseek":
      return probe ? { thinking: { type: "disabled" } } : undefined;
    case "zhipu":
    case "doubao":
    case "hunyuan":
    case "qianfan":
    case "mimo":
    case "minimax":
      return { thinking: { type: "disabled" } };
    case "qwen":
    case "siliconflow":
      return { enable_thinking: false };
    case "together":
      return { reasoning: { enabled: false } };
    case "cerebras":
    case "xai":
      return { reasoning_effort: "none" };
    case "groq":
    case "moonshot":
    case "stepfun":
      return { reasoning_effort: "low" };
  }
}

// Claude separates text, thinking and tool calls into different blocks.
function claudeText(blocks: unknown, stop: unknown) {
  if (
    !Array.isArray(blocks) ||
    (stop !== "end_turn" && stop !== "stop_sequence")
  )
    throw new Error();
  const visible: string[] = [];
  for (const block of blocks) {
    if (block?.type === "thinking" || block?.type === "redacted_thinking")
      continue;
    if (block?.type !== "text" || typeof block.text !== "string")
      throw new Error();
    visible.push(block.text);
  }
  return visible.join("\n");
}

// Leave room for reasoning, evidence and image briefs in each writing call.
// Other endpoints may reject limits above the existing 4096 tokens.
const goPressTokens = { plan: 4096, brief: 8192, standard: 12288, deep: 16384 };
type PressStep = keyof typeof goPressTokens;

function truncatedOutput(step?: PressStep) {
  if (step === "plan")
    return "选题时模型输出达到长度上限，尚未开始写稿。请缩小选题范围后重试。";
  if (step)
    return "写稿时模型输出达到长度上限，本篇未保存。请精简写作要求或更换模型后重试。";
  return "模型输出达到长度上限，未保存不完整内容。请减少篇数或缩短每篇正文。";
}

export type Model = {
  name: string;
  dailyLimit: number;
  checkCurrent?(): void;
  validate?(text: string): void;
  generate(
    system: string,
    input: string,
    taskId?: string,
    pressStep?: PressStep,
  ): Promise<string>;
};

// Only deployment config and the server's provider list supply endpoints.
export function configuredModel(
  env = process.env,
  send = fetch,
  probe = false,
): Model | undefined {
  const { AI_MODEL_URL: url, AI_MODEL_KEY: key, AI_MODEL_NAME: name } = env;
  if (!url && !key && !name) return;
  const dailyLimit = Number(env.AI_DAILY_LIMIT ?? 20);
  const endpoint = url && URL.canParse(url) ? new URL(url) : null;
  if (
    !endpoint ||
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.hash ||
    endpoint.search ||
    !key ||
    !/^[\x21-\x7e]+$/.test(key) ||
    !name ||
    name.length > 100 ||
    !name.trim() ||
    name.includes(key) ||
    !Number.isSafeInteger(dailyLimit) ||
    dailyLimit < 1 ||
    dailyLimit > 1000
  )
    throw new Error(
      "请核对 AI 模型的 HTTPS 地址、名称、服务端密钥和每日上限。",
    );

  const provider = providerOptions.find((p) => p.url === endpoint.href);
  const id = provider?.id;
  const claude = id === "anthropic";
  const completionLimit = [
    "openai",
    "moonshot",
    "xai",
    "groq",
    "minimax",
    "cerebras",
  ].includes(id ?? "");
  const validate = (text: string) => {
    if (text.includes(key) || redactTokens(text) !== text)
      throw new HttpError(400, "请从任务材料中移除凭证。");
  };
  return {
    name,
    dailyLimit,
    validate,
    async generate(system, input, taskId, pressStep) {
      validate(system);
      validate(input);
      const budget = probe
        ? 64
        : id === "opencode-go" && pressStep
          ? goPressTokens[pressStep]
          : 4096;
      const signal = AbortSignal.timeout(probe ? 30_000 : modelGenerationMs);
      try {
        const response = await send(endpoint, {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + key,
            ...(claude && { "anthropic-version": claudeVersion }),
            // Each editorial task is one conversation. Never share account or browser IDs.
            ...(id === "opencode-go" && {
              "User-Agent": "AidaPass-Editorial/1.0",
              "x-opencode-session":
                "ses_" + hash(taskId ?? randomUUID()).slice(0, 32),
            }),
          },
          body: JSON.stringify({
            model: name,
            [completionLimit ? "max_completion_tokens" : "max_tokens"]: budget,
            ...(provider?.suggestedModel === name &&
              modelOptions(provider.id, probe)),
            ...(claude
              ? { system, messages: [{ role: "user", content: input }] }
              : {
                  messages: [
                    { role: "system", content: system },
                    { role: "user", content: input },
                  ],
                }),
          }),
        });
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          if (probe && [401, 403].includes(response.status))
            throw new HttpError(
              502,
              "服务商未接受 API Key，请核对密钥和模型权限。",
            );
          if (probe && [400, 404].includes(response.status))
            throw new HttpError(502, "服务商无法使用该模型，请核对模型 ID。");
          if (probe && [402, 429].includes(response.status))
            throw new HttpError(
              502,
              "服务商暂时拒绝请求，请检查余额和调用限额。",
            );
          throw new Error();
        }
        const data = await readModelJson(response, 256 * 1024);
        if (data.error || data.base_resp?.status_code || data.code > 0)
          throw new Error();
        const choice = claude ? undefined : data.choices?.[0];
        // An incomplete JSON batch must never fall back to a single text draft.
        if (
          !probe &&
          (claude
            ? data.stop_reason === "max_tokens"
            : choice?.finish_reason === "length")
        )
          throw new HttpError(502, truncatedOutput(pressStep));
        const message = choice?.message;
        const text = claude
          ? claudeText(data.content, data.stop_reason)
          : message?.content;
        const tools = message?.tool_calls;
        if (
          (tools != null && (!Array.isArray(tools) || tools.length)) ||
          message?.function_call ||
          message?.refusal
        )
          throw new Error();
        // A reasoning model may exhaust the probe budget before visible text.
        // Accept only a known, truncated probe. Never expose reasoning.
        if (
          provider &&
          probe &&
          choice?.finish_reason === "length" &&
          !text &&
          [message?.reasoning_content, message?.reasoning].some(
            (value) => typeof value === "string" && value.trim(),
          )
        )
          return "";
        if (
          typeof text !== "string" ||
          /<\/?think>/i.test(text) ||
          !text.trim() ||
          text.length > 24000 ||
          text.includes(key) ||
          redactTokens(text) !== text
        )
          throw new Error();
        return text.trim();
      } catch (error) {
        if (signal.aborted)
          throw new HttpError(
            504,
            probe
              ? "模型连接测试超时，请稍后重试。"
              : `模型生成超过 ${modelGenerationMs / 60_000} 分钟，本次调用已计入额度。请减少篇数或缩短要求后重试。`,
          );
        if (error instanceof HttpError) throw error;
        throw new HttpError(
          502,
          "模型未返回有效结果，请核对服务配置或稍后重试。",
        );
      }
    },
  };
}
