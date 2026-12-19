import { useCallback, useState } from "react";
import { LockKeyhole, X } from "lucide-react";
import {
  type Account,
  type Event,
  type Page,
  pageUrl,
} from "../../shared/api/operations";
import {
  actions,
  Pager,
  Pending,
  roles,
  SearchBox,
  Toolbar,
  useDesk,
  useResource,
  When,
} from "./desk";

export function Register({
  users,
  target,
  clear,
}: {
  users: boolean;
  target?: { id: string; title: string };
  clear: () => void;
}) {
  const { operator } = useDesk();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const search = useCallback((q: string) => {
    setQuery(q);
    setOffset(0);
  }, []);
  const path = users
    ? pageUrl("users", offset, { q: query, role: filter })
    : pageUrl("events", offset, {
        q: query,
        kind: filter,
        articleId: target?.id || "",
      });
  const { data, error } = useResource<Page<Event | Account>>(path);
  return (
    <section className="op-register">
      <div className="op-tools">
        <Toolbar
          label={
            users
              ? "账号权限"
              : operator.role === "admin"
                ? "操作日志"
                : "审核日志"
          }
          total={data?.total}
        />
        <div className="op-filters">
          <SearchBox
            label={users ? "搜索昵称或 ID" : "搜索操作人、对象或 ID"}
            search={search}
          />
          {(users || operator.role === "admin") && (
            <select
              aria-label={users ? "角色" : "操作类型"}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setOffset(0);
              }}
            >
              {users ? (
                <>
                  <option value="">全部角色</option>
                  {Object.entries(roles).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="">全部操作</option>
                  <option value="review">投稿审核</option>
                  <option value="moderation">下架与恢复</option>
                  {!target && <option value="role">调整角色</option>}
                  {!target && <option value="samples">排版样稿</option>}
                </>
              )}
            </select>
          )}
        </div>
        {filter.startsWith("agent-") && (
          <p className="op-help">
            机器账号不能直接投稿或审核。请到“Agent 管理”为外部客户端授权。
          </p>
        )}
        {target && (
          <button
            className="op-chip"
            aria-label="清除稿件筛选"
            title="清除稿件筛选"
            onClick={clear}
          >
            {target.title}
            <X size={16} />
          </button>
        )}
      </div>
      {!data ? (
        <Pending error={error} />
      ) : (
        <>
          {!data.items.length ? (
            <div className="op-empty" role="status">
              {query || filter || target
                ? "未找到匹配的记录，请调整筛选条件。"
                : "暂无记录"}
            </div>
          ) : (
            <ul>
              {data.items.map((item) =>
                "nickname" in item ? (
                  <Member key={item.id} account={item} />
                ) : (
                  <Entry key={item.id} event={item} />
                ),
              )}
            </ul>
          )}
          <Pager total={data.total} offset={offset} change={setOffset} />
        </>
      )}
    </section>
  );
}

function Member({ account }: { account: Account }) {
  const { operator, decide } = useDesk();
  return (
    <li className="op-member">
      <div>
        <strong>{account.nickname}</strong>
        <div className="op-meta">{account.id}</div>
      </div>
      <span>{roles[account.role]}</span>
      {account.editable ? (
        <button
          className="op-button"
          onClick={() => decide({ action: "set_role", target: account })}
        >
          调整角色
        </button>
      ) : (
        <span className="op-locked">
          <LockKeyhole size={14} />
          {account.id === operator.profileId
            ? "当前账号"
            : account.role.startsWith("agent-")
              ? "只读"
              : "服务端配置"}
        </span>
      )}
    </li>
  );
}

function Entry({ event }: { event: Event }) {
  const {
    actor,
    actorId,
    actorRole,
    at,
    action,
    target,
    targetId,
    version,
    reason,
    fromRole,
    toRole,
  } = event;
  return (
    <li className="op-event">
      <div>
        <When value={at} />
        <div>
          {actor} <span>{roles[actorRole]}</span>
        </div>
        <details className="op-event-id">
          <summary>操作人 ID</summary>
          {actorId}
        </details>
      </div>
      <strong
        className={
          action === "reject" || action === "take_down" ? "op-held" : ""
        }
      >
        {actions[action]}
      </strong>
      <div>
        <strong>{target}</strong>
        {fromRole && toRole && (
          <div>
            {roles[fromRole]} → {roles[toRole]}
          </div>
        )}
        <div className="op-meta">
          <details className="op-event-id">
            <summary>
              {event.kind === "samples"
                ? "设置"
                : event.kind === "role"
                  ? "账号"
                  : "稿件"}{" "}
              ID
            </summary>
            {targetId}
          </details>
          <span>v{version}</span>
        </div>
        {reason && <p className="op-reason">{reason}</p>}
      </div>
    </li>
  );
}
