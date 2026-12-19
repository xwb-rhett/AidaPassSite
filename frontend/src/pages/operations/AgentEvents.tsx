import { useState } from "react";
import { X } from "lucide-react";
import {
  type AgentClient,
  type AgentEvent,
  type Page,
  pageUrl,
} from "../../shared/api/operations";
import { Pager, Pending, useResource, When } from "./desk";
import { permissionText } from "./AgentGrant";

const outcomes = { allow: "允许", deny: "拒绝", alert: "告警" };
const operations: Record<string, string> = {
  "ai:job-create": "新建运营岗位",
  "ai:job-edit": "编辑运营岗位",
  "ai:job-pause": "暂停运营岗位",
  "ai:tools-save": "配置采编工具",
  "ai:job-draft-edit": "编辑岗位文字草稿",
  "ai:job-draft-trash": "岗位稿件移入回收站",
  "ai:job-draft-restore": "还原岗位稿件",
  "ai:job-draft-purge": "彻底删除岗位稿件",
  "ai:topic-draft": "选题存稿",
  "ai:draft-edit": "编辑草稿",
  "ai:draft-image": "草稿配图",
  grant: "签发授权",
  approve: "人工通过",
  reject: "人工退回",
  handover: "接替授权",
  revoke: "撤销授权",
  token: "换取令牌",
  "freeze:client": "冻结客户端",
  "unfreeze:client": "解冻客户端",
  "freeze:profile": "冻结站内身份",
  "unfreeze:profile": "解冻站内身份",
  "freeze:all": "冻结全部 Agent",
  "unfreeze:all": "解冻全部 Agent",
  "alert:auth": "凭证异常",
  "alert:failures": "连续失败",
  "alert:burst": "集中送审",
  "alert:traffic": "高频调用",
  "alert:verification": "管理员验证异常",
  status: "查询状态",
  capabilities: "查询权限",
  list: "查询稿件列表",
  detail: "读取稿件",
  asset: "读取配图",
};

export function AgentEvents({
  clients,
  selected,
  alerts,
  clear,
}: {
  clients: AgentClient[];
  selected?: string;
  alerts: boolean;
  clear: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const path = pageUrl("agents/events", offset, {
    clientId: selected || "",
    alerts: alerts ? "1" : "",
  });
  const { data, error } = useResource<Page<AgentEvent>>(path);
  const names = new Map(clients.map((client) => [client.id, client.name]));
  return (
    <>
      {selected && (
        <button className="op-chip" aria-label="清除客户端筛选" onClick={clear}>
          {names.get(selected)} · {selected} <X size={16} />
        </button>
      )}
      {!data ? (
        <Pending error={error} />
      ) : (
        <>
          {!data.items.length ? (
            <div className="op-empty" role="status">
              {alerts ? "暂无告警记录" : "暂无审计记录"}
            </div>
          ) : (
            <ul>
              {data.items.map((event) => (
                <li key={event.id} className="op-event">
                  <div>
                    <When value={event.at} />
                    <div>
                      {event.clientId
                        ? (names.get(event.clientId) ?? event.clientId)
                        : event.actorId
                          ? "管理员"
                          : "系统"}
                    </div>
                  </div>
                  <strong
                    className={event.outcome === "allow" ? "" : "op-held"}
                  >
                    {outcomes[event.outcome]}
                  </strong>
                  <div>
                    <strong>
                      {operations[event.action] ??
                        permissionText([event.action])}
                    </strong>
                    {event.articleId && (
                      <div className="op-meta">
                        稿件 {event.articleId}{" "}
                        {event.version != null && "v" + event.version}
                      </div>
                    )}
                    <details className="op-event-id">
                      <summary>请求详情</summary>
                      请求 ID　{event.id}
                      {event.clientId && <div>客户端 ID　{event.clientId}</div>}
                      {event.profileId && <div>身份 ID　{event.profileId}</div>}
                      {event.actorId && <div>操作人 ID　{event.actorId}</div>}
                    </details>
                    {event.outcome === "allow" &&
                    (event.action === "grant" ||
                      event.action === "handover") ? (
                      <p className="op-reason">
                        {permissionText(
                          event.reason ? event.reason.split(",") : [],
                        )}
                      </p>
                    ) : (
                      event.reason && (
                        <p className="op-reason">
                          {event.action.startsWith("ai:job-") &&
                          !event.articleId &&
                          event.version != null
                            ? (event.action.startsWith("ai:job-draft-")
                                ? "文字草稿 v"
                                : "岗位 v") +
                              event.version +
                              "　"
                            : ""}
                          {event.reason}
                        </p>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager total={data.total} offset={offset} change={setOffset} />
        </>
      )}
    </>
  );
}
