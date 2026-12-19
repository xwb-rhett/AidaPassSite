import { useState } from "react";
import type { AiStatus, Draft, Skill, Task } from "../../../shared/api/ai";
import { reviewSources } from "../../../shared/api/operations";
import { RunBriefDialog } from "./RunBriefDialog";

const briefLabel = "\n\n本次写作要求\n";

export function parseSources(text: string) {
  const urls = text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return urls.length > 0 &&
    urls.length <= 10 &&
    urls.every((url) => url.length <= 2048) &&
    reviewSources(urls).length === urls.length
    ? urls
    : null;
}

export function Composer({
  busy,
  start,
  active,
  status,
  draft,
}: {
  busy: boolean;
  start: (task: Task) => void;
  active: Skill[];
  status: AiStatus;
  draft?: Draft;
}) {
  const [prompt, setPrompt] = useState("");
  const [asking, setAsking] = useState(false);
  const [brief, setBrief] = useState("");
  const [links, setLinks] = useState(draft?.sources.join("\n") ?? "");
  const [selected, setSkills] = useState<string[]>([]);
  const skills = selected.filter((name) => active.some((s) => s.name === name));
  const sources = parseSources(links);
  const instructions = { prompt: prompt.trim(), skills };
  const unavailable = !status.model
    ? "在「模型接入」配置 API Key 后即可试写和编辑。"
    : status.used >= status.dailyLimit
      ? "已达到今日模型调用上限。"
      : "";
  const disabled = busy || !!unavailable || !instructions.prompt;
  return (
    <>
      <label>
        {draft ? "修订要求与材料" : "任务与原文材料"}
        <textarea
          rows={draft ? 4 : 5}
          value={prompt}
          disabled={busy}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={6000}
          placeholder="粘贴公开材料，说明需要核实的内容或写作要求。"
        />
      </label>
      <label>
        参考链接
        <textarea
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          disabled={busy}
          rows={2}
          placeholder="写稿需 1–10 个 HTTPS 链接，每行一条。网站不会抓取网页。"
        />
      </label>
      {links.trim() && !sources && (
        <p className="op-error" role="alert">
          请填写 1–10 个不同的 HTTPS 链接，每行一条，请勿包含账号或密码。
        </p>
      )}
      <SkillPicker
        items={active}
        busy={busy}
        selected={skills}
        set={setSkills}
      />
      <details className="op-help">
        <summary>任务材料会发给外部模型，请勿填写个人信息和密钥。</summary>
        <p>
          试写发送任务、所选 Skill
          和近期公开标题，仅保存运行记录。写稿还会发送参考链接，修订时会附上原稿。不需要读者登录信息。
        </p>
      </details>
      {unavailable && <p className="op-help">{unavailable}</p>}
      <div className="op-buttons">
        {!draft && (
          <button
            className="op-button"
            disabled={disabled}
            onClick={() => start({ action: "ask", ...instructions })}
          >
            试写
          </button>
        )}
        <button
          className="op-button op-primary"
          disabled={disabled || !sources}
          aria-haspopup={draft ? undefined : "dialog"}
          onClick={() => {
            if (!draft) return setAsking(true);
            start({
              action: "revise",
              articleId: draft.id,
              version: draft.version,
              sources,
              ...instructions,
            });
          }}
        >
          {busy ? "正在执行…" : draft ? "保存修订" : "创建草稿"}
        </button>
      </div>
      {asking && sources && !disabled && (
        <RunBriefDialog
          status={status}
          previous={{ prompt: brief }}
          limit={Math.max(
            0,
            Math.min(
              2000,
              6000 - instructions.prompt.length - briefLabel.length,
            ),
          )}
          cancel={() => setAsking(false)}
          submit={({ prompt: extra }) => {
            setAsking(false);
            setBrief(extra);
            start({
              action: "create",
              sources,
              skills,
              prompt: instructions.prompt + (extra ? briefLabel + extra : ""),
            });
          }}
        />
      )}
    </>
  );
}

export function SkillPicker({
  items,
  busy,
  selected,
  set,
}: {
  items: Skill[];
  busy: boolean;
  selected: string[];
  set: (names: string[]) => void;
}) {
  if (!items.length)
    return <p className="op-help">可在「Skill 库」启用技能。</p>;
  return (
    <fieldset disabled={busy} className="ai-pick">
      <legend>选择 Skill（最多 3 个）</legend>
      {items.map(({ name, version, description }) => {
        const checked = selected.includes(name);
        return (
          <label key={name}>
            <input
              type="checkbox"
              checked={checked}
              disabled={!checked && selected.length >= 3}
              onChange={() =>
                set(
                  checked
                    ? selected.filter((other) => other !== name)
                    : [...selected, name],
                )
              }
            />
            <span>
              {name} v{version}
              <span className="op-meta">{description}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
