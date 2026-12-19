import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Link2,
  CodeXml,
  SquareCode,
  List,
  ListOrdered,
  Quote,
  ImagePlus,
  Minus,
  Maximize2,
  Minimize2,
  ChevronDown,
  Heading2,
  Ellipsis,
  RemoveFormatting,
  FileDown,
  FileUp,
  X,
  Type,
  Keyboard,
  Unlink2,
} from "lucide-react";
import { safeArticleHref } from "@aidapass/shared/articleBlocks";

export type Command =
  | "undo"
  | "redo"
  | "bold"
  | "italic"
  | "link"
  | "code"
  | "pre"
  | "insertUnorderedList"
  | "insertOrderedList"
  | "quote"
  | "photo"
  | "insertHorizontalRule"
  | "removeFormat"
  | "h2"
  | "h3"
  | "p"
  | "focus"
  | "shortcuts"
  | "import"
  | "export";
type Tool = [Command, string, typeof Bold];
const tools: Tool[] = [
  ["undo", "撤销", Undo2],
  ["redo", "重做", Redo2],
  ["bold", "加粗", Bold],
  ["italic", "斜体", Italic],
  ["link", "链接", Link2],
  ["code", "行内代码", CodeXml],
  ["pre", "代码块", SquareCode],
  ["insertUnorderedList", "无序列表", List],
  ["insertOrderedList", "有序列表", ListOrdered],
  ["quote", "引用", Quote],
  ["photo", "图片", ImagePlus],
  ["insertHorizontalRule", "分隔线", Minus],
  ["removeFormat", "清除格式", RemoveFormatting],
];
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="wc-modal"
      onCancel={close}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
    >
      <div>
        <div className="wc-row wc-modal-head">
          <h2>{title}</h2>
          <button onClick={close} aria-label="关闭">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function LinkDialog({
  text,
  url,
  done,
  close,
}: {
  text: string;
  url: string;
  done: (text: string, url: string) => void;
  close: () => void;
}) {
  const [name, setName] = useState(text),
    [href, setHref] = useState(url),
    [msg, error] = useState("");
  return (
    <Modal title={url ? "修改链接" : "插入链接"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const safe = safeArticleHref(href.trim());
          if (!safe) {
            error("请输入完整的网页地址，例如 https://example.com");
            return;
          }
          done(name.trim() || safe, safe);
        }}
      >
        <label>
          显示文字
          <input
            value={name}
            placeholder="默认显示网址"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          链接地址
          <input
            autoFocus
            placeholder="https://"
            required
            value={href}
            onChange={(e) => setHref(e.target.value)}
          />
        </label>
        {msg && <p role="alert">{msg}</p>}
        <div className="wc-row wc-actions">
          {url && (
            <button
              type="button"
              className="wc-btn"
              onClick={() => done(name || text, "")}
            >
              <Unlink2 size={16} />
              取消链接
            </button>
          )}
          <button type="submit" className="wc-btn prime">
            确定
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function CodeDialog({
  done,
  close,
  text,
  language,
}: {
  done: (code: string, lang: string) => void;
  close: () => void;
  text: string;
  language: string;
}) {
  const [lang, set] = useState(language || "text"),
    [code, edit] = useState(text);
  return (
    <Modal title="代码块" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) done(code, lang);
        }}
      >
        <label>
          语言
          <select value={lang} onChange={(e) => set(e.target.value)}>
            {Array.from(
              new Set([
                "text",
                "js",
                "ts",
                "python",
                "json",
                "css",
                "html",
                "sql",
                "bash",
                lang,
              ]),
            ).map((k) => (
              <option key={k} value={k}>
                {k === "text" ? "纯文本" : k}
              </option>
            ))}
          </select>
        </label>
        <label>
          代码
          <textarea
            className="wc-code"
            autoFocus
            required
            spellCheck={false}
            rows={9}
            value={code}
            onChange={(e) => edit(e.target.value)}
            placeholder="粘贴或输入代码"
          />
        </label>
        <div className="wc-actions wc-row">
          <button disabled={!code.trim()} className="wc-btn prime">
            确定
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function ShortcutDialog({ close }: { close: () => void }) {
  return (
    <Modal title="写作快捷键" close={close}>
      {Object.entries({
        保存到本机: "Ctrl + S",
        "撤销 / 重做": "Ctrl + Z / Ctrl + Shift + Z",
        "加粗 / 斜体": "Ctrl + B / Ctrl + I",
        插入链接: "Ctrl + K",
        段内换行: "Shift + Enter",
        插入截图: "Ctrl + V",
        删除选中的图片: "Delete",
        退出专注写作: "Esc",
      }).map(([a, b]) => (
        <div className="wc-shortcut wc-row" key={a}>
          {a}
          <kbd>{b}</kbd>
        </div>
      ))}
      <p className="wc-hint">
        在 Mac 上使用 ⌘ 代替 Ctrl。自动暂存的内容仅保留在此浏览器，可导出
        Markdown 备份。
      </p>
    </Modal>
  );
}

export function ComposerTools({
  canImport,
  textOnly,
  run,
  active,
  canUndo,
  canRedo,
  focus,
  bubble,
}: {
  canImport: boolean;
  textOnly?: boolean;
  run: (cmd: Command) => void;
  active: string[];
  canUndo: boolean;
  canRedo: boolean;
  focus: boolean;
  bubble: { x: number; y: number } | null;
}) {
  const [menu, setMenu] = useState<"style" | "extra" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const out = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const invoke = (cmd: Command) => {
    setMenu(null);
    run(cmd);
  };
  const button = ([id, name, Icon]: Tool, show = false) => (
    <button
      key={id}
      type="button"
      className={"tool tool-" + id}
      aria-label={name}
      title={id === "photo" && textOnly ? "文字草稿不支持上传图片" : name}
      disabled={
        id === "undo"
          ? !canUndo
          : id === "redo"
            ? !canRedo
            : id === "photo" && textOnly
      }
      aria-pressed={active.includes(id) || undefined}
      onClick={() => invoke(id)}
    >
      <Icon size={18} />
      {(show || id === "photo") && <span>{name}</span>}
    </button>
  );
  const extra: Tool[] = [
    ["export", "导出 Markdown", FileDown],
    ["shortcuts", "快捷键", Keyboard],
  ];
  if (canImport) extra.unshift(["import", "导入 Markdown", FileUp]);
  const block: Tool[] = [
    ["p", "正文", Type],
    ["h2", "小标题", Heading2],
    ["h3", "三级标题", Type],
  ];
  return (
    <>
      <div
        ref={ref}
        className="write-toolbar"
        role="toolbar"
        aria-label="正文格式"
        onMouseDown={(e) => e.preventDefault()}
      >
        {tools.slice(0, 2).map((t) => button(t))}
        <i />
        <button
          className="wc-style"
          aria-label="段落格式"
          aria-expanded={menu === "style"}
          onClick={() => setMenu(menu === "style" ? null : "style")}
        >
          <span>
            {active.includes("h2")
              ? "小标题"
              : active.includes("h3")
                ? "三级标题"
                : "正文"}
          </span>
          <Heading2 size={18} />
          <ChevronDown size={14} />
        </button>
        <i />
        {tools.slice(2, 7).map((t) => button(t))}
        <i />
        {tools.slice(7, 10).map((t) => button(t))}
        <i />
        {tools.slice(10).map((t) => button(t))}
        <button
          className="wc-more"
          aria-label="更多工具"
          aria-expanded={menu === "extra"}
          onClick={() => setMenu(menu === "extra" ? null : "extra")}
        >
          <Ellipsis size={18} />
        </button>
        <button
          className="wc-focus"
          aria-label={focus ? "退出专注" : "专注写作"}
          title={focus ? "退出专注" : "专注写作"}
          onClick={() => invoke("focus")}
        >
          {focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        {menu && (
          <div className={"wc-menu wc-menu-" + menu}>
            {menu === "style" ? (
              block.map((t) => button(t, true))
            ) : (
              <>
                {tools
                  .filter((t) =>
                    [
                      "redo",
                      "italic",
                      "code",
                      "pre",
                      "insertOrderedList",
                      "insertHorizontalRule",
                      "removeFormat",
                      "quote",
                    ].includes(t[0]),
                  )
                  .map((t) => button(t, true))}
                {extra.map((t) => button(t, true))}
              </>
            )}
          </div>
        )}
      </div>
      {bubble && !menu && (
        <div
          className="wc-selection"
          role="toolbar"
          aria-label="选区格式"
          onMouseDown={(e) => e.preventDefault()}
          style={{ left: bubble.x, top: bubble.y }}
        >
          {tools
            .filter((t) =>
              ["bold", "italic", "link", "code", "removeFormat"].includes(t[0]),
            )
            .map((t) => button(t))}
        </div>
      )}
    </>
  );
}
