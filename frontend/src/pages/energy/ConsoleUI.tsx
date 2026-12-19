import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Menu,
  Pencil,
  X,
} from "lucide-react";
import { Link } from "../../App";
import {
  defaults,
  protocols,
  validateProfile,
  type ConsoleState,
  type Project,
} from "./energyData";

export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const modal = el.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      ref={el}
      className="ec-modal"
      aria-labelledby={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close();
      }}
    >
      <div className="ec-modal-content">
        <header>
          <h2 id={label}>{title}</h2>
          <button className="ec-icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function CopyButton({
  text,
  label,
  word = false,
}: {
  text: string;
  label: string;
  word?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (copied) {
      const t = setTimeout(() => setCopied(false), 1800);
      return () => clearTimeout(t);
    }
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setManual(true);
    }
  };
  return (
    <>
      <button
        type="button"
        className={"ec-icon ec-copy" + (copied ? " copied" : "")}
        title={copied ? "已复制" : label}
        aria-label={copied ? "已复制" : label}
        onClick={copy}
      >
        {copied ? <Check /> : <Copy />}
        {word && (copied ? "已复制" : "复制")}
        {copied && (
          <span role="status" className="ec-tip">
            已复制
          </span>
        )}
      </button>
      {manual && (
        <Dialog title="手动复制" close={() => setManual(false)}>
          <label className="ec-label">
            浏览器未允许自动复制，请选中下方内容复制
            <textarea
              className="ec-input"
              rows={3}
              readOnly
              value={text}
              onFocus={(e) => e.currentTarget.select()}
              autoFocus
            />
          </label>
        </Dialog>
      )}
    </>
  );
}
export const EnergyMenu = createContext<(() => void) | undefined>(undefined);

export function Title({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const openMenu = useContext(EnergyMenu);
  return (
    <div className="ec-title">
      <div>
        <button
          type="button"
          className="ec-mobile"
          onClick={openMenu}
          aria-label="打开能量仓栏目"
          aria-haspopup="dialog"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <h1 tabIndex={-1}>{children}</h1>
        <span className="ec-demo" title="仅用于体验，未连接真实账户或付费服务">
          演示数据
        </span>
      </div>
      {actions}
    </div>
  );
}
export function ProjectSelect({
  projects,
  project,
  setProject,
  all = false,
}: {
  projects: Project[];
  project: string;
  setProject: (value: string) => void;
  all?: boolean;
}) {
  return (
    <div className="ec-select">
      <select
        aria-label={all ? "按项目筛选" : "所属项目"}
        value={project}
        onChange={(e) => setProject(e.target.value)}
      >
        {all && <option value="">全部项目</option>}
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </div>
  );
}

export function Config({
  store,
  docs = false,
}: {
  store: ConsoleState;
  docs?: boolean;
}) {
  const { state, change, tell } = store;
  const { profile, profiles } = state;
  const selected = profiles[profile];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(selected);
  const [error, setError] = useState("");
  const toggle = () => {
    setDraft(selected);
    setError("");
    setEditing(true);
  };
  return (
    <section className="ec-config" id="api-connect">
      <div className="ec-section-line">
        <h2>接入配置</h2>
        <div className="ec-segment" role="group" aria-label="接口格式">
          {protocols.map((p) => (
            <button
              key={p}
              aria-pressed={profile === p}
              onClick={() => change({ profile: p })}
            >
              {p}
            </button>
          ))}
        </div>
        {!docs && (
          <Link className="ec-link" to="/compute/docs">
            接口文档 <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      <div className="ec-fields">
        <div>
          <div className="ec-field-label">
            Base URL
            <button type="button" aria-label="自定义接入配置" onClick={toggle}>
              <Pencil size={14} />
              自定义
            </button>
          </div>
          <div className="ec-code">
            <code title={selected.url}>{selected.url}</code>
            <CopyButton text={selected.url} label="复制 Base URL" />
          </div>
        </div>
        <div>
          <div className="ec-field-label">模型 ID</div>
          <div className="ec-code">
            <code title={selected.model}>{selected.model}</code>
            <button
              className="ec-icon"
              onClick={toggle}
              aria-label="修改模型 ID"
              title="修改模型 ID"
            >
              <Pencil />
            </button>
            <CopyButton text={selected.model} label="复制模型 ID" />
          </div>
        </div>
      </div>
      {editing && (
        <Dialog
          title={"自定义 " + profile + " 配置"}
          close={() => setEditing(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const url = draft.url.trim(),
                model = draft.model.trim();
              const hint = validateProfile(url, model);
              if (hint) {
                setError(hint);
                return;
              }
              change({ profiles: { ...profiles, [profile]: { url, model } } });
              setEditing(false);
              tell("已保存 " + profile + " 配置");
            }}
          >
            <label className="ec-label">
              Base URL
              <input
                autoFocus
                className="ec-input"
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder={defaults[profile].url}
                maxLength={360}
                required
                value={draft.url}
                onChange={(e) => {
                  setDraft({ ...draft, url: e.target.value });
                  setError("");
                }}
              />
            </label>
            <label className="ec-label">
              模型 ID
              <input
                className="ec-input"
                placeholder={defaults[profile].model}
                required
                maxLength={96}
                autoComplete="off"
                spellCheck={false}
                value={draft.model}
                onChange={(e) => {
                  setDraft({ ...draft, model: e.target.value });
                  setError("");
                }}
              />
            </label>
            <p className="ec-note">
              配置仅保存在当前浏览器。请勿填写密钥或其他敏感信息，预览不会向该地址发起请求。
            </p>
            {error && <p role="alert">{error}</p>}
            <footer>
              <button
                className="ec-subtle"
                type="button"
                onClick={() => {
                  setDraft(defaults[profile]);
                  setError("");
                }}
              >
                恢复默认
              </button>
              <button
                type="button"
                className="ec-button"
                onClick={() => setEditing(false)}
              >
                取消
              </button>
              <button type="submit" className="ec-button primary">
                保存配置
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </section>
  );
}
