import { useEffect, useRef, useState } from "react";
import type { AiStatus, ToolConfig } from "../../../shared/api/ai";
import type { Job, PressOptions, RunBrief } from "../../../shared/api/aiJobs";
import {
  ArticleCount,
  ArticleLength,
  generatesImages,
  PictureFields,
  pressBudget,
  SearchKeywords,
} from "./PressSettings";

function pressChanges(defaults: PressOptions, options: PressOptions) {
  const changes: RunBrief["press"] = {};
  const { images, imageCount, art } = options;
  const query = options.query.trim();
  if (query !== defaults.query) changes.query = query;
  if (options.count !== defaults.count) changes.count = options.count;
  if (options.length !== defaults.length) changes.length = options.length;
  if (images !== defaults.images) changes.images = images;
  if (images !== "none" && imageCount !== defaults.imageCount)
    changes.imageCount = imageCount;
  if (generatesImages(options) && art && art !== defaults.art) {
    changes.art = imageCount === 1 ? { ...art, inline: undefined } : art;
  }
  return Object.keys(changes).length ? changes : undefined;
}

export function RunBriefDialog({
  job,
  status,
  tools,
  previous,
  limit = 2000,
  cancel,
  submit,
}: {
  job?: Job;
  status: AiStatus;
  tools?: ToolConfig;
  previous?: RunBrief;
  limit?: number;
  cancel: () => void;
  submit: (brief: RunBrief) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(previous?.prompt ?? "");
  const [notes, setNotes] = useState(previous?.articlePrompts ?? []);
  const defaults = job?.press;
  const [press, setPress] = useState(() =>
    defaults ? { ...defaults, ...previous?.press } : undefined,
  );
  const changes = press && defaults && pressChanges(defaults, press);
  const budget = press && pressBudget(press, status, tools);
  const badQuery =
    press &&
    (press.query.trim().length < 2 || /[@\t]|https?:\/\//i.test(press.query));
  const writing = !!press || !job;
  const count = press?.count ?? 1;
  const tooLong = text.trim().length > limit;
  const blocked = tooLong || badQuery || budget?.blocked;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={"op-dialog ai-brief" + (press ? " ai-brief-press" : "")}
      aria-labelledby="ai-brief-title"
      aria-describedby="ai-brief-scope"
      onCancel={cancel}
    >
      <form
        autoComplete="off"
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement &&
            !e.nativeEvent.isComposing
          )
            e.preventDefault();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (blocked) return;
          const articles =
            count > 1
              ? Array.from({ length: count }, (_, i) => notes[i]?.trim() ?? "")
              : [];
          submit({
            prompt: text.trim(),
            ...(articles.some(Boolean) && { articlePrompts: articles }),
            ...(changes && { press: changes }),
          });
        }}
      >
        <div className="ai-brief-main">
          <div>
            <div className="ai-brief-label">
              <h2 id="ai-brief-title">
                {writing ? "本次写稿要求" : "本次任务要求"}
              </h2>
              {defaults && (
                <button
                  className="op-link op-column"
                  type="button"
                  disabled={!changes}
                  onClick={() => setPress(defaults)}
                >
                  恢复岗位默认
                </button>
              )}
            </div>
            <p className="op-help" id="ai-brief-scope">
              {press
                ? job?.name +
                  " · 计划生成 " +
                  count +
                  " 篇草稿。修改仅本次生效，岗位设置不变。"
                : job
                  ? job.name + "。留空按岗位设置执行，不影响后续任务。"
                  : "仅用于这篇草稿。留空按已填材料写稿。"}
            </p>
          </div>
          {press && (
            <div>
              <SearchKeywords options={press} change={setPress} />
              {badQuery && (
                <p className="op-error" role="alert">
                  请填写 2–160 字的公开搜索词，勿粘贴链接或邮箱。
                </p>
              )}
            </div>
          )}
          {press && (
            <div className="ai-brief-size">
              <ArticleCount options={press} change={setPress} />
              <ArticleLength options={press} change={setPress} />
            </div>
          )}
          <label>
            <span className="ai-brief-label">
              {count > 1 ? "全部稿件的共同要求" : "补充要求"}（选填）
              <span aria-hidden="true" className="op-help">
                {text.length} / {limit}
              </span>
            </span>
            <textarea
              rows={press ? 3 : 4}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                writing
                  ? "例如，写给第一次用 AI 的读者。先讲一个真实使用场景，再说明成本和限制，少用术语。"
                  : "例如，重点关注个人开发者的使用场景，列出需要核实的事实。"
              }
            />
          </label>
          {count > 1 && (
            <details open={!!previous?.articlePrompts}>
              <summary className="op-column">
                逐篇补充要求（{count} 篇）
              </summary>
              {Array.from({ length: count }, (_, i) => (
                <label key={i}>
                  第 {i + 1} 篇
                  <textarea
                    rows={2}
                    name="article"
                    maxLength={2000}
                    value={notes[i] ?? ""}
                    onChange={(e) => {
                      const next = [...notes];
                      next[i] = e.target.value;
                      setNotes(next);
                    }}
                    placeholder="只对这一篇生效，可指定主题、角度或读者。"
                  />
                </label>
              ))}
            </details>
          )}
          {press && (
            <div className="ai-brief-pictures">
              <PictureFields options={press} change={setPress} />
            </div>
          )}
          {tooLong ? (
            <p className="op-error" role="alert">
              任务和补充要求合计超过 6000 字，请精简后再生成。
            </p>
          ) : (
            <p className="op-help">
              {press
                ? "关键词会用于联网检索，写作与生图要求会发送给相应模型。"
                : "要求会发送给模型，"}
              请勿填写密钥或个人信息。
            </p>
          )}
        </div>
        <div className="op-buttons">
          {budget && (
            <p role="status" className={budget.blocked ? "op-held" : "op-help"}>
              {budget.lowText
                ? "文本模型额度不足，请减少篇数。"
                : `文本模型最多调用 ${budget.calls} 次，今日剩余 ${status.dailyLimit - status.used} 次`}
              {budget.generated > 0 && (
                <>
                  <br />
                  {!tools?.images
                    ? "请先配置生图服务，也可以选择图库或不配图。"
                    : budget.lowImages
                      ? "生图额度不足，请减少篇数、图片数或改用图库。"
                      : `最多生图 ${budget.generated} 张，今日剩余 ${tools.imageLimit - tools.imageUsed} 张`}
                </>
              )}
            </p>
          )}
          <button type="button" className="op-button" onClick={cancel}>
            取消
          </button>
          <button
            type="submit"
            className="op-button op-primary"
            disabled={blocked}
          >
            {writing ? "生成草稿" : "开始运行"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
