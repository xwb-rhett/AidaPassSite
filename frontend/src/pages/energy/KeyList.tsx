import { useState } from "react";
import { ArrowRight, Ellipsis, KeyRound, Plus, Search } from "lucide-react";
import { Link } from "../../App";
import { CopyButton, Dialog, ProjectSelect, Title } from "./ConsoleUI";
import {
  dateAt,
  demoKey,
  newId,
  relative,
  shortKey,
  type ConsoleState,
  type DemoKey,
} from "./energyData";

function EditKey({
  store,
  initial,
  project,
  close,
}: {
  store: ConsoleState;
  initial?: DemoKey;
  project: string;
  close: () => void;
}) {
  const { state, change, tell } = store;
  const [name, setName] = useState(initial?.name ?? "");
  const [owner, setOwner] = useState(
    initial?.project || project || state.projects[0].id,
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [remove, setRemove] = useState(false);
  const [created, setCreated] = useState("");
  const [error, setError] = useState("");
  if (remove && initial)
    return (
      <Dialog title="删除 API Key" close={close}>
        <p>
          确认从演示账户删除「{initial.name}」？此操作无法撤销，历史用量会保留。
        </p>
        <footer>
          <button className="ec-button" onClick={() => setRemove(false)}>
            取消
          </button>
          <button
            className="ec-button danger"
            onClick={() => {
              change({ keys: state.keys.filter((k) => k.id !== initial.id) });
              tell("已删除演示密钥");
              close();
            }}
          >
            确认删除
          </button>
        </footer>
      </Dialog>
    );
  if (created)
    return (
      <Dialog title="已创建演示密钥" close={close}>
        <p>
          「{name.trim()}」已加入 {store.projectName(owner)}
          。这串示例值可以复制到客户端预览配置，无法调用真实服务。
        </p>
        <div className="ec-code ec-wrap">
          <code>{demoKey(created)}</code>
          <CopyButton text={demoKey(created)} label="复制新建的演示密钥" />
        </div>
        <footer>
          <button className="ec-button primary" onClick={close}>
            完成
          </button>
        </footer>
      </Dialog>
    );
  return (
    <Dialog title={initial ? "管理 API Key" : "创建 API Key"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const clean = name.trim();
          if (!clean) {
            setError("请填写名称。");
            return;
          }
          if (
            state.keys.some(
              (k) =>
                k.id !== initial?.id && k.project === owner && k.name === clean,
            )
          ) {
            setError("该项目中已有同名密钥。");
            return;
          }
          if (initial) {
            change({
              keys: state.keys.map((k) =>
                k.id === initial.id ? { ...k, name: clean, enabled } : k,
              ),
            });
            tell("已更新演示密钥");
            close();
          } else {
            const id = newId();
            change({
              keys: [
                {
                  id,
                  project: owner,
                  name: clean,
                  created: Date.now(),
                  last: null,
                  enabled,
                },
                ...state.keys,
              ],
            });
            setCreated(id);
          }
        }}
      >
        <label className="ec-label">
          名称
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            className="ec-input"
            placeholder="例如，开发环境"
            maxLength={32}
            autoFocus
            autoComplete="off"
            required
          />
        </label>
        {initial ? (
          <>
            <div className="ec-label">
              所属项目<span>{store.projectName(owner)}</span>
            </div>
            <label className="ec-switch">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              启用密钥
            </label>
            <p className="ec-note">
              创建于 {dateAt(initial.created, true)} · 停用后可重新启用
            </p>
          </>
        ) : (
          <>
            <div className="ec-label">
              所属项目
              <ProjectSelect
                project={owner}
                projects={state.projects}
                setProject={(v) => {
                  setOwner(v);
                  setError("");
                }}
              />
            </div>
            <p className="ec-note">
              仅创建本地演示密钥，不会开通 API 服务或产生费用。
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          {initial && (
            <button
              className="ec-subtle red"
              type="button"
              onClick={() => setRemove(true)}
            >
              删除密钥
            </button>
          )}
          <button className="ec-button" type="button" onClick={close}>
            取消
          </button>
          <button className="ec-button primary" type="submit">
            {initial ? "保存更改" : "创建演示密钥"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

export default function KeyList({
  store,
  overview = false,
  initialProject = "",
}: {
  store: ConsoleState;
  overview?: boolean;
  initialProject?: string;
}) {
  const { state, projectName } = store;
  const [project, setProject] = useState(initialProject);
  const [q, setQ] = useState("");
  const [editor, setEditor] = useState<DemoKey | "new" | null>(null);
  const matching = state.keys.filter(
    (k) =>
      (!project || k.project === project) &&
      (k.name + " " + projectName(k.project) + " " + k.id.slice(-4))
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const [expanded, setExpanded] = useState(false);
  const visible = overview && !expanded ? matching.slice(0, 5) : matching;
  const create = (
    <button className="ec-button primary" onClick={() => setEditor("new")}>
      <Plus size={17} />
      创建 API Key
    </button>
  );
  return (
    <section className="ec-keys">
      {overview ? (
        <div className="ec-section-line">
          <h2>API Keys</h2>
          <span className="ec-count">{state.keys.length}</span>
          {create}
        </div>
      ) : (
        <>
          <Title actions={create}>API Keys</Title>
          <div className="ec-toolbar">
            <label className="ec-search">
              <Search size={17} />
              <input
                type="search"
                aria-label="搜索密钥名称、项目或尾号"
                placeholder="搜索名称或尾号"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <ProjectSelect
              project={project}
              projects={state.projects}
              setProject={setProject}
              all
            />
          </div>
        </>
      )}
      {visible.length ? (
        <div className="ec-table-shell">
          <table className="ec-table ec-key-table" aria-label="API Keys 列表">
            <thead>
              <tr>
                <th>名称</th>
                <th>密钥</th>
                <th>所属项目</th>
                <th>状态</th>
                <th>最近使用</th>
                <th>
                  <span className="sr-only">管理</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((k) => (
                <tr key={k.id}>
                  <td>
                    <strong>{k.name}</strong>
                  </td>
                  <td>
                    <div className="ec-key-mask">
                      <code>{shortKey(k.id)}</code>
                      {k.enabled && (
                        <CopyButton
                          label={"复制 " + k.name + " 的演示密钥"}
                          text={demoKey(k.id)}
                        />
                      )}
                    </div>
                  </td>
                  <td>{projectName(k.project)}</td>
                  <td>
                    <span
                      className={"ec-state" + (k.enabled ? " enabled" : "")}
                    >
                      <i />
                      {k.enabled ? "已启用" : "已停用"}
                    </span>
                  </td>
                  <td>
                    <span
                      className="ec-last"
                      title={k.last ? dateAt(k.last, true) : ""}
                    >
                      {relative(k.last)}
                    </span>
                  </td>
                  <td>
                    <button
                      className="ec-icon"
                      title="管理密钥"
                      aria-label={"管理密钥 " + k.name}
                      onClick={() => setEditor(k)}
                    >
                      <Ellipsis />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ec-empty">
          <KeyRound size={25} />
          {q || project
            ? "没有符合条件的密钥"
            : "还没有 API Key，可以创建第一把演示密钥。"}
          {(q || project) && (
            <button
              className="ec-link"
              onClick={() => {
                setProject("");
                setQ("");
              }}
            >
              清除筛选
            </button>
          )}
        </div>
      )}
      {overview && (
        <div className="ec-all">
          {matching.length > 5 && (
            <button
              className="ec-link"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? "收起列表" : "展开全部 " + matching.length + " 条"}
            </button>
          )}
          <Link className="ec-link" to="/compute/keys">
            管理全部密钥 <ArrowRight size={15} />
          </Link>
        </div>
      )}
      {editor && (
        <EditKey
          store={store}
          initial={editor === "new" ? undefined : editor}
          project={project}
          close={() => {
            if (editor === "new") setQ("");
            setEditor(null);
          }}
        />
      )}
    </section>
  );
}
