import { useRef, useState } from "react";
import { saveSkill, switchSkill, type Skill } from "../../../shared/api/ai";
import { When } from "../desk";
import { useAction } from "./useAction";

export async function readMarkdown(file: File) {
  if (file.size <= 48_000) {
    const text = (await file.text())
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n");
    if (text.length <= 12_000 && !text.includes("\0")) return text;
  }
  throw new Error("请使用不超过 12000 字的 UTF-8 Markdown 文本。");
}

const skillName = (text: string) => text.match(/^---\nname:(.+)\n/)?.[1].trim();

function download(text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "text/markdown;charset=utf-8" }),
  );
  a.download = "SKILL.md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Editor({ items }: { items: Skill[] }) {
  const file = useRef<HTMLInputElement>(null);
  const { busy, error, setError, perform } = useAction();
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<{
    source?: Skill;
    base: number;
    markdown: string;
  }>({ base: 0, markdown: "" });
  const { source, base, markdown } = draft;
  const dirty = markdown !== (source?.markdown ?? "");
  const active = items.find((s) => s.name === source?.name && s.active);
  const current = active?.version ?? 0;
  const enabled = !!source && source.version === current;
  function edit(skill?: Skill, text?: string) {
    if (dirty && !window.confirm("放弃当前未保存的修改？")) return;
    const latest = items.find((s) => s.name === skill?.name);
    setDraft({
      source: skill,
      base: latest?.version ?? 0,
      markdown: text ?? skill?.markdown ?? "",
    });
    setError("");
    setNotice("");
  }

  async function read(file: File) {
    try {
      const text = await readMarkdown(file);
      const name = skillName(text);
      edit(
        items.find((s) => s.name === name),
        text,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="ai-columns">
      <div className="ai-stack">
        <div className="op-toolbar">
          <h3>{source ? source.name + " v" + source.version : "新建 Skill"}</h3>
          <div className="op-buttons">
            <input
              hidden
              ref={file}
              type="file"
              accept=".md,text/markdown"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) void read(picked);
                e.target.value = "";
              }}
            />
            <button
              className="op-link"
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              导入
            </button>
            <button
              className="op-link"
              disabled={!markdown.trim()}
              onClick={() => download(markdown)}
            >
              导出
            </button>
          </div>
        </div>
        <label>
          SKILL.md
          <textarea
            spellCheck={false}
            rows={14}
            placeholder={
              "---\nname: \ndescription: \n---\n填写工作要求或导入 SKILL.md"
            }
            disabled={busy}
            maxLength={12000}
            value={markdown}
            onChange={(e) => {
              setDraft({ ...draft, markdown: e.target.value });
              setNotice("");
            }}
          />
        </label>
        <p className="op-help">
          名称使用小写英文和连字符。保存只新增版本，启用后可在新任务中选用。正文仅作模型指引，不能授予权限。
        </p>
        {error ? (
          <p className="op-error" role="alert">
            {error}
          </p>
        ) : (
          notice && (
            <p role="status" className="op-column">
              {notice}
            </p>
          )
        )}
        <div className="op-buttons">
          {source && !dirty && (
            <button
              className="op-button"
              disabled={busy}
              onClick={() =>
                perform(
                  (id) =>
                    switchSkill(id, { ...source, active: enabled }, current),
                  (s) => {
                    setNotice(
                      s.name +
                        " v" +
                        s.version +
                        (s.active ? " 已启用" : " 已停用"),
                    );
                  },
                )
              }
            >
              {enabled ? "停用" : current > source.version ? "回退至" : "启用"}{" "}
              v{source.version}
            </button>
          )}
          <button
            className="op-button op-primary"
            disabled={busy || !markdown.trim() || (!!source && !dirty)}
            onClick={() =>
              perform(
                (id) =>
                  saveSkill(
                    id,
                    markdown,
                    skillName(markdown) === source?.name ? base : 0,
                  ),
                (s) => {
                  setDraft({
                    source: s,
                    base: s.version,
                    markdown: s.markdown,
                  });
                  setNotice("已保存 v" + s.version + "，尚未启用。");
                },
              )
            }
          >
            保存为新版本
          </button>
        </div>
      </div>
      <section>
        <div className="op-toolbar">
          <h3>版本记录</h3>
          <button disabled={busy} className="op-button" onClick={() => edit()}>
            新建 Skill
          </button>
        </div>
        {!items.length && (
          <p className="op-help">填写或导入第一份规则，保存后在此切换版本。</p>
        )}
        {items.map((s) => (
          <button
            key={s.name + s.version}
            className="op-item"
            disabled={busy}
            aria-current={
              (s.name === source?.name && s.version === source?.version) ||
              undefined
            }
            onClick={() => edit(s)}
          >
            <strong>
              {s.name} v{s.version}
            </strong>
            <span>{s.description}</span>
            <span className="op-meta">
              {s.active ? <span className="op-status">已启用</span> : "未启用"}
              <When value={s.createdAt} />
            </span>
          </button>
        ))}
      </section>
    </div>
  );
}
