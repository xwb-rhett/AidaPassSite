export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  timeout = 15000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...options.headers },
      signal: options.signal
        ? AbortSignal.any([controller.signal, options.signal])
        : controller.signal,
    });
    const body = await response.json().catch(() => null);
    options.signal?.throwIfAborted();
    if (!response.ok)
      throw new ApiError(
        response.status,
        body?.error || "服务暂时不可用，请稍后重试。",
      );
    if (body === null) throw new Error("服务响应异常，请重新加载。");
    return body as T;
  } catch (e) {
    if (options.signal?.aborted) throw e;
    if ((e as Error).name === "AbortError")
      throw new Error("等待超时，填写内容仍在页面中，请重试。");
    if (e instanceof TypeError)
      throw new Error("连接暂时中断，请检查网络后重试。");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const uploadTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** 上传文章插图；服务端会按文件头重新识别格式。 */
export async function uploadArticleImage(
  file: File,
  headers: Record<string, string>,
  path = "/uploads",
) {
  if (!uploadTypes.includes(file.type))
    throw new Error("只支持 JPG、PNG、WebP 或 GIF 图片。");
  if (file.size > 8 * 1024 * 1024) throw new Error("图片不能超过 8MB。");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`/api${path}`, {
      method: "POST",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: {
        "Content-Type": file.type,
        ...headers,
      },
      body: file,
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiError(response.status, body?.error || "图片上传失败，请重试。");
    return body as { url: string; mime: string; bytes: number };
  } catch (e) {
    if ((e as Error).name === "AbortError")
      throw new Error("图片上传超时，请重试。");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
