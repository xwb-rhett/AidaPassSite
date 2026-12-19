import { containsModelKey } from "@aidapass/shared/modelProviders";
import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import { permitted } from "../agents/execution";
import { checkActionRate } from "../agents/security";
import { redactTokens } from "../agents/store";
import { illustrate } from "./illustration";
import type { Press } from "./jobStore";
import type { Model } from "./model";
import { pickPlans, planning, writing, verifyCopy } from "./pressCopy";
import { discardFiles, savePressDrafts, type ReadyStory } from "./pressDrafts";
import { imageUsage, pressTools } from "./pressTools";
import { research, validateSearchQuery } from "./research";
import { cutoff, interrupted, usage, writer } from "./store";

export type PressServices = { send: typeof fetch; uploadDir: string };
type Authorize = <T>(apply: (actor: string) => T) => T;

export function preparePress(
  db: DB,
  press: Press,
  model: Model,
  preview = false,
) {
  const client = writer(db);
  permitted(client, "create");
  const imagesNeeded =
    press.images === "generate" || press.images === "auto"
      ? press.count * press.imageCount
      : 0;
  const tools = pressTools(db, imagesNeeded, preview);
  validateSearchQuery(press.query, tools.searchKey);
  const text = [press.query, ...Object.values(press.art ?? {})].join("\n");
  tools.validate(text);
  model.validate?.(text);
  if (!preview) {
    if (usage(db) + press.count + 1 > model.dailyLimit)
      throw new HttpError(
        429,
        "今日模型额度不足，联网成稿需预留一次选题和每篇一次写作调用。",
      );
    checkActionRate(db, client, "create", press.count);
  }
  return { client, tools, press };
}

export async function runPress(
  db: DB,
  services: PressServices,
  runId: string,
  model: Model,
  input: string,
  prepared: ReturnType<typeof preparePress>,
  authorize: Authorize,
) {
  const { press, client, tools } = prepared;
  const { send, uploadDir } = services;
  // Worst case is six 180 s model calls plus 15 Commons + generation attempts.
  // Each individual call is also bounded. A stalled run loses its lease.
  const signal = AbortSignal.timeout(60 * 60_000);
  const alive = db.prepare(
    "UPDATE ai_press_runs SET updated_at=? WHERE run_id=? AND updated_at>=? AND EXISTS(SELECT 1 FROM ai_job_runs WHERE id=? AND status='running')",
  );
  const update = db.prepare(
    "UPDATE ai_job_runs SET output=? WHERE id=? AND status='running'",
  );
  function checkpoint(label?: string, kind?: "model" | "image") {
    if (signal.aborted || !db.open) throw new HttpError(409, interrupted);
    authorize(() => {
      tools.checkCurrent();
      if (writer(db).id !== client.id)
        throw new HttpError(409, "采编授权已变更，任务已停止。");
      const now = new Date().toISOString();
      if (!alive.run(now, runId, cutoff(), runId).changes)
        throw new HttpError(409, interrupted);
      if (label) update.run(label, runId);
      if (!kind) return;
      if (
        kind === "model"
          ? usage(db) >= model.dailyLimit
          : imageUsage(db) >= tools.imageLimit
      )
        throw new HttpError(429, "今日调用额度不足。");
      db.prepare(
        "INSERT INTO ai_press_calls(run_id,kind,at) VALUES(?,?,?)",
      ).run(runId, kind, now);
    });
  }
  const check = () => checkpoint();
  const validate = (value: string) => {
    tools.validate(value);
    model.validate?.(value);
    if (containsModelKey(value) || redactTokens(value) !== value)
      throw new HttpError(400, "采编材料中发现疑似密钥，已停止处理。");
  };
  const { articlePrompts, ...instructions } = JSON.parse(input);
  validate(input);
  async function generate(
    label: string,
    system: string,
    fields: object,
    step: number,
  ) {
    const message = JSON.stringify({
      ...instructions,
      query: press.query,
      ...fields,
    });
    validate(message);
    checkpoint(label, "model");
    const result = await model.generate(
      system,
      message,
      "press:" + runId + ":" + step,
      step === 0 ? "plan" : press.length,
    );
    validate(result);
    return result;
  }
  const sources = await research({
    query: press.query,
    days: press.days,
    sites: press.sites,
    key: tools.searchKey,
    signal,
    send,
    check,
  });
  const materials = sources.map(({ url, title, text, publishedAt }, i) => ({
    id: i + 1,
    site: new URL(url).hostname,
    title,
    publishedAt,
    text,
  }));
  const raw = await generate(
    "已读取 " + sources.length + " 条原文，正在筛选选题",
    planning(press, !!articlePrompts),
    {
      action: "plan",
      articlePrompts,
      sources: materials.map((s) => ({ ...s, text: s.text.slice(0, 520) })),
    },
    0,
  );
  const plans = pickPlans(raw, sources, press, !!articlePrompts);
  const stories: ReadyStory[] = [];
  const excluded = new Set<string>();
  let bytes = 0;
  let issue = "";
  for (const [i, plan] of plans.entries()) {
    const slot = plan.slot ?? i + 1;
    const label = `第 ${slot} / ${articlePrompts ? press.count : plans.length} 篇`;
    let copy: ReturnType<typeof verifyCopy>;
    try {
      const article = await generate(
        "正在撰写与核验" + label,
        writing(press),
        {
          action: "write",
          plan,
          articlePrompt: articlePrompts?.[slot - 1],
          sources: plan.ids.map((id) => materials[id - 1]),
        },
        i + 1,
      );
      copy = verifyCopy(article, plan, sources, press);
      // Validate decoded JSON too, including escaped art keywords.
      validate(JSON.stringify(copy));
      if (stories.some((s) => s.title === copy.title || s.body === copy.body)) {
        issue = "已跳过重复稿件。";
        continue;
      }
    } catch (e) {
      // Do not retry a paid call. Keep other valid articles in the batch.
      if (!(e instanceof HttpError) || (e.status !== 502 && e.status !== 504))
        throw e;
      issue = e.message;
      if (e.status === 504) {
        if (!stories.length) throw e;
        break;
      }
      continue;
    }
    const art: ReadyStory["art"] = [];
    if (press.images !== "none") {
      for (const [index, picture] of copy.pictures.entries()) {
        checkpoint("正在为" + label + "配图");
        try {
          const image = await illustrate({
            ...picture,
            index,
            art: press.art,
            mode: press.images,
            provider: tools.imageProvider,
            key: tools.imageKey,
            signal,
            send,
            check,
            charge: () => checkpoint(undefined, "image"),
            exclude: excluded,
          });
          if (!image || bytes + image.bytes.length > 48 * 1024 * 1024) {
            copy.checks.push("配图不足，请人工补充并核实图片许可。");
            break;
          }
          bytes += image.bytes.length;
          art.push(image);
        } catch (e) {
          if (!(e instanceof HttpError) || ![400, 502, 504].includes(e.status))
            throw e;
          copy.checks.push("配图未完成，请人工补图。" + e.message);
          break;
        }
      }
    }
    stories.push({ ...copy, art });
  }
  if (!stories.length)
    throw new HttpError(502, issue || "没有通过核验的稿件。");
  checkpoint("正在排版并保存稿件");
  const files: string[] = [];
  try {
    authorize((actor) => {
      tools.checkCurrent();
      savePressDrafts(db, uploadDir, actor, runId, client, stories, files);
      const output =
        "已保存 " +
        stories.length +
        " / " +
        press.count +
        " 篇采编草稿，配图 " +
        files.length +
        " 张。" +
        (issue ||
          (stories.length < press.count
            ? articlePrompts
              ? "其余选题未匹配有效篇号或缺少独立且可核验的原文。"
              : "其余选题缺少独立且可核验的原文。"
            : "")) +
        "请在稿件设置核对来源和配图。";
      const saved = db
        .prepare(
          "UPDATE ai_job_runs SET status='done',output=? WHERE id=? AND status='running'",
        )
        .run(output, runId);
      if (saved.changes !== 1) throw new HttpError(409, interrupted);
    });
  } catch (error) {
    discardFiles(uploadDir, files);
    throw error;
  }
}
