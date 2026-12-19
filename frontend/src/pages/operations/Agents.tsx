import { useEffect, useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import {
  type AgentClient,
  type AgentDirectory,
  pageSize,
} from "../../shared/api/operations";
import { AgentEvents } from "./AgentEvents";
import { permissionText } from "./AgentGrant";
import { AgentDialog, type AgentAction } from "./AgentDialog";
import {
  Pager,
  Pending,
  SearchBox,
  Toolbar,
  useDesk,
  useResource,
  When,
} from "./desk";

function status(client: AgentClient, now: number) {
  if (client.profileFrozen || client.clientFrozen) return "已冻结";
  if (client.revokedAt) return "已撤销";
  if (Date.parse(client.expiresAt) <= now) return "已到期";
  return "有效";
}

export function NotificationStatus({
  notifications,
  alerts,
}: {
  notifications: AgentDirectory["notifications"];
  alerts: boolean;
}) {
  if (!notifications || (!alerts && !notifications.failed)) return null;
  const { enabled, pending, failed } = notifications;
  return (
    <p className="op-delivery op-help" role="status">
      <span>站外告警{enabled ? "已启用" : "未启用"}</span>
      {pending > 0 && <span>{pending} 条待发送</span>}
      {failed > 0 && (
        <span className="op-held">{failed} 条发送失败，已停止重试</span>
      )}
    </p>
  );
}

export function Agents({ connectModel }: { connectModel: () => void }) {
  const { reload } = useDesk();
  const { data, error } = useResource<AgentDirectory>("/operations/agents");
  const [view, setView] = useState<"directory" | "audit" | "alerts">(
    "directory",
  );
  const [selected, select] = useState<string>();
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const [action, setAction] = useState<AgentAction>();
  const [now, setNow] = useState(Date.now);
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);
  if (!data) return <Pending error={error} />;

  // The server returns newest first. A replacement keeps the original
  // profile, so only its latest inactive client can offer another handover.
  const latest = new Map<string, string>();
  for (const client of data.items)
    if (!latest.has(client.profileId)) latest.set(client.profileId, client.id);

  const matches = data.items.filter(
    (c) =>
      (!filter || status(c, now) === filter) &&
      [c.name, c.id, c.nickname, c.profileId, c.owner].some((value) =>
        value.toLowerCase().includes(query.toLowerCase()),
      ),
  );
  const start = offset >= matches.length ? 0 : offset;

  function show(next: typeof view, id?: string) {
    setView(next);
    select(id);
    setMessage("");
    reload();
  }
  function open(next: AgentAction) {
    setMessage("");
    setAction(next);
  }
  function close(result?: string) {
    setAction(undefined);
    if (result) {
      setMessage(result);
      setOffset(0);
      search("");
      setFilter("");
      reload();
    }
  }
  return (
    <section className="op-register op-agents">
      <div className="op-tools">
        <Toolbar
          label={
            view === "directory"
              ? "前线客户端"
              : view === "audit"
                ? "审计记录"
                : "告警记录"
          }
          total={view === "directory" ? matches.length : undefined}
        />
        <div className="op-agent-tabs">
          <div className="op-switch">
            <button
              aria-pressed={view === "directory"}
              onClick={() => show("directory")}
            >
              客户端
            </button>
            <button
              aria-pressed={view === "audit"}
              onClick={() => show("audit")}
            >
              审计
            </button>
            <button
              aria-pressed={view === "alerts"}
              onClick={() => show("alerts")}
              className={data.alertCount ? "op-held" : ""}
            >
              告警 {data.alertCount}
            </button>
          </div>
          <button
            className={"op-button" + (data.frozen ? "" : " op-warn")}
            onClick={() =>
              open({ kind: "freeze", scope: "all", frozen: !data.frozen })
            }
          >
            {data.frozen ? "解冻" : "冻结"}全部 Agent
          </button>
        </div>
        <NotificationStatus
          notifications={data.notifications}
          alerts={view === "alerts"}
        />
        {data.frozen && (
          <p role="status" className="op-reason">
            全部 Agent 已冻结，凭证已撤销。解冻后需重新授权。
          </p>
        )}
        {!data.enabled && (
          <p className="op-reason">
            外部 Agent 接入已关闭，仍可查看记录、冻结和撤销现有授权。
          </p>
        )}
        {view === "directory" && (
          <button className="op-link op-column ai-link" onClick={connectModel}>
            <KeyRound size={16} aria-hidden />去 AI 运营中心接入模型 API Key
          </button>
        )}
        {view === "directory" && (
          <div className="op-filters">
            <SearchBox
              label="搜索客户端、负责人、站内昵称或 ID"
              initialQuery={query}
              search={(value) => {
                setOffset(0);
                search(value);
              }}
            />
            <select
              aria-label="授权状态"
              value={filter}
              onChange={(e) => {
                setOffset(0);
                setFilter(e.target.value);
              }}
            >
              <option value="">全部状态</option>
              <option>有效</option>
              <option>已冻结</option>
              <option>已到期</option>
              <option>已撤销</option>
            </select>
            <button
              className="op-button op-primary"
              disabled={!data.enabled || data.frozen}
              onClick={() => open({ kind: "issue" })}
            >
              <Plus size={17} />
              新建授权
            </button>
          </div>
        )}
        {message && (
          <p role="status" className="op-column">
            {message}
          </p>
        )}
      </div>
      {view !== "directory" ? (
        <AgentEvents
          key={view + selected}
          clients={data.items}
          selected={selected}
          alerts={view === "alerts"}
          clear={() => select(undefined)}
        />
      ) : (
        <>
          {!matches.length ? (
            <div className="op-empty" role="status">
              {query || filter
                ? "未找到匹配的客户端，请调整筛选条件。"
                : "暂无客户端授权记录"}
            </div>
          ) : (
            <ul>
              {matches.slice(start, start + pageSize).map((client) => {
                const state = status(client, now);
                return (
                  <li key={client.id} className="op-agent">
                    <div>
                      <strong>{client.name}</strong>
                      <div className="op-meta">
                        {client.internal
                          ? "站内采编"
                          : client.role === "writer"
                            ? "采编"
                            : "AI 辅审"}{" "}
                        ·{" "}
                        {!client.actions.length
                          ? "只读"
                          : client.actions.length + " 项操作"}
                      </div>
                    </div>
                    <div>
                      <span
                        className={
                          state === "有效"
                            ? "op-status"
                            : state === "已冻结"
                              ? "op-status op-held"
                              : "op-meta"
                        }
                      >
                        {client.profileFrozen ? "身份已冻结" : state}
                      </span>
                      <div className="op-meta">
                        <When value={client.revokedAt || client.expiresAt} />
                        {state === "有效" ? "到期" : client.revokedAt && "撤销"}
                      </div>
                    </div>
                    <div className="op-meta op-agent-used">
                      <span>最近调用</span>
                      {client.lastUsedAt ? (
                        <When value={client.lastUsedAt} />
                      ) : (
                        <span>暂无</span>
                      )}
                    </div>
                    <div className="op-agent-controls">
                      {(state === "有效" || client.clientFrozen) && (
                        <button
                          className="op-button"
                          onClick={() =>
                            open({
                              kind: "freeze",
                              scope: "client",
                              client,
                              frozen: !client.clientFrozen,
                            })
                          }
                        >
                          {client.clientFrozen ? "解冻" : "冻结"}客户端
                        </button>
                      )}
                      {state === "有效" ? (
                        <button
                          className="op-button op-warn"
                          onClick={() => open({ kind: "revoke", client })}
                        >
                          撤销授权
                        </button>
                      ) : latest.get(client.profileId) !== client.id ? (
                        <span className="op-help">已交接</span>
                      ) : client.internal ? (
                        <span className="op-help">在 AI 运营中心重新授权</span>
                      ) : (
                        <button
                          className="op-button"
                          disabled={
                            !data.enabled || data.frozen || state === "已冻结"
                          }
                          onClick={() => open({ kind: "issue", client })}
                        >
                          接替授权
                        </button>
                      )}
                    </div>
                    <details>
                      <summary>授权记录</summary>
                      <dl className="op-terms">
                        <dt>负责人</dt>
                        <dd>{client.owner}</dd>
                        <dt>前线操作</dt>
                        <dd>{permissionText(client.actions)}</dd>
                        {client.actions.includes("submit") && (
                          <>
                            <dt>每日送审</dt>
                            <dd>最多 {client.dailyLimit} 篇</dd>
                          </>
                        )}
                        {client.role === "reviewer" && (
                          <>
                            <dt>指派稿件</dt>
                            <dd>
                              {client.articleIds.length
                                ? client.articleIds.map((id, i) => (
                                    <div key={id}>
                                      {id} · v{client.articleVersions[i]}
                                    </div>
                                  ))
                                : "未指派"}
                            </dd>
                          </>
                        )}
                        <dt>客户端 ID</dt>
                        <dd>{client.id}</dd>
                        <dt>站内昵称</dt>
                        <dd>{client.nickname}</dd>
                        <dt>站内身份 ID</dt>
                        <dd>{client.profileId}</dd>
                        <dt>有效期</dt>
                        <dd>
                          <When value={client.createdAt} /> 至{" "}
                          <When value={client.expiresAt} />
                        </dd>
                        <dt>授权人 ID</dt>
                        <dd>{client.createdBy}</dd>
                        {client.revokedAt && (
                          <>
                            <dt>撤销时间</dt>
                            <dd>
                              <When value={client.revokedAt} />
                            </dd>
                            <dt>撤销人 ID</dt>
                            <dd>{client.revokedBy ?? "系统"}</dd>
                          </>
                        )}
                      </dl>
                      <div className="op-buttons">
                        <button
                          className="op-button"
                          onClick={() => show("audit", client.id)}
                        >
                          查看审计
                        </button>
                        {state !== "有效" && !client.clientFrozen && (
                          <button
                            className="op-button"
                            onClick={() =>
                              open({
                                kind: "freeze",
                                scope: "client",
                                client,
                                frozen: true,
                              })
                            }
                          >
                            冻结客户端
                          </button>
                        )}
                        <button
                          className={
                            "op-button" +
                            (client.profileFrozen ? "" : " op-warn")
                          }
                          onClick={() =>
                            open({
                              kind: "freeze",
                              scope: "profile",
                              client,
                              frozen: !client.profileFrozen,
                            })
                          }
                        >
                          {client.profileFrozen ? "解冻" : "冻结"}站内身份
                        </button>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <Pager total={matches.length} offset={start} change={setOffset} />
        </>
      )}
      {action && <AgentDialog action={action} close={close} />}
    </section>
  );
}
