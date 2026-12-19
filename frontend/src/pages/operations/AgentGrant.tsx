import { useState } from "react";
import type { AgentClient, AgentGrant } from "../../shared/api/operations";
import type { ManagedArticle } from "../../shared/api/profile";
import { useDesk, useResource } from "./desk";

const writerActions = {
  upload: "上传配图",
  create: "创建草稿",
  revise: "修订稿件",
  submit: "提交审核",
  cancel: "取消送审",
  "withdraw-request": "申请撤稿",
};
const permissions: Record<string, string> = {
  ...writerActions,
  review: "提交辅审意见",
};

export function permissionText(actions: string[]) {
  return actions.length
    ? actions.map((key) => permissions[key] ?? key).join("、")
    : "只读";
}

type Candidate = Pick<ManagedArticle, "id" | "title" | "version">;
export function initialSettings(role: AgentClient["role"]) {
  return {
    role,
    name: "",
    owner: "",
    days: "7",
    dailyLimit: "3",
    actions: [] as string[],
    selected: [] as Candidate[],
  };
}
type Settings = ReturnType<typeof initialSettings>;

// A confirmation always refers to the versions the operator saw and selected.
export function grantSettings(
  settings: Settings,
  profileId?: string,
): AgentGrant {
  const { role, name, owner, days, dailyLimit, actions, selected } = settings;
  return {
    role,
    name,
    owner,
    days: +days,
    actions,
    profileId,
    ...(actions.includes("submit") ? { dailyLimit: +dailyLimit } : {}),
    ...(role === "reviewer"
      ? {
          articleIds: selected.map((article) => article.id),
          articleVersions: selected.map((article) => article.version),
        }
      : {}),
  };
}

export function validSettings({
  name,
  days,
  dailyLimit,
  actions,
  selected,
}: Settings) {
  const within = (text: string, max: number) =>
    Number.isInteger(+text) && +text >= 1 && +text <= max;
  return (
    !!name.trim() &&
    within(days, 365) &&
    (!actions.includes("submit") || within(dailyLimit, 100)) &&
    (!actions.includes("review") || selected.length > 0)
  );
}

export function GrantEditor({
  value,
  update,
  handover,
  busy,
}: {
  value: Settings;
  update: (next: Settings) => void;
  handover: boolean;
  busy: boolean;
}) {
  const { name, owner, days, dailyLimit, role, actions, selected } = value;
  const [retry, refresh] = useState(0);
  const writer = role === "writer";
  return (
    <fieldset disabled={busy}>
      <div className="op-grant">
        <label>
          客户端名称
          <input
            placeholder="1–16 字"
            required
            maxLength={16}
            value={name}
            onChange={(e) => update({ ...value, name: e.target.value })}
          />
        </label>
        <label>
          负责人
          <input
            maxLength={40}
            placeholder="默认本人"
            value={owner}
            onChange={(e) => update({ ...value, owner: e.target.value })}
          />
        </label>
      </div>
      <div className="op-grant">
        {!handover && (
          <label>
            用途
            <select
              aria-label="用途"
              value={role}
              onChange={(e) =>
                update({
                  ...value,
                  role: e.target.value as Settings["role"],
                  actions: [],
                  selected: [],
                })
              }
            >
              <option value="writer">采编</option>
              <option value="reviewer">AI 辅审</option>
            </select>
          </label>
        )}
        <label>
          有效期（天）
          <input
            type="number"
            min={1}
            max={365}
            required
            value={days}
            onChange={(e) => update({ ...value, days: e.target.value })}
          />
        </label>
        {actions.includes("submit") && (
          <label>
            每日送审上限
            <input
              type="number"
              min={1}
              max={100}
              required
              value={dailyLimit}
              onChange={(e) => update({ ...value, dailyLimit: e.target.value })}
            />
          </label>
        )}
      </div>
      <fieldset className="op-permissions">
        <legend>操作权限</legend>
        <div>
          {(writer ? Object.keys(writerActions) : ["review"]).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={actions.includes(key)}
                onChange={(e) =>
                  update({
                    ...value,
                    actions: e.target.checked
                      ? [...actions, key]
                      : actions.filter((action) => action !== key),
                  })
                }
              />
              {permissions[key]}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="op-help">
        {!actions.length && "当前只读。"}
        {writer
          ? "仅限该身份的前线稿件。取消送审保留原公开版，发布或撤稿须人工确认。"
          : "仅可查看所选待审版本，稿件离队后访问权限失效。辅审意见由人工复核。"}
      </p>
      {role === "reviewer" && (
        <Assignment
          key={retry}
          reload={() => refresh((n) => n + 1)}
          selected={selected}
          change={(next) => update({ ...value, selected: next })}
        />
      )}
    </fieldset>
  );
}

function Assignment({
  selected,
  change,
  reload,
}: {
  selected: Candidate[];
  change: (items: Candidate[]) => void;
  reload: () => void;
}) {
  const { data, error } = useResource<{
    items: (ManagedArticle & { agentOnly: boolean })[];
  }>("/reviews");
  const rows = data?.items.filter((item) => item.agentOnly);
  const current =
    rows &&
    selected.filter(({ id, version }) =>
      rows.some((row) => row.id === id && row.version === version),
    );
  return (
    <fieldset className="op-permissions">
      <legend>指派待审稿　{selected.length} / 50</legend>
      {current && current.length !== selected.length && (
        <div role="alert" className="op-error">
          已选稿件有变更，请核对后重新选择。
          <button
            className="op-button"
            type="button"
            onClick={() => change(current)}
          >
            移除过期版本
          </button>
        </div>
      )}
      {error ? (
        <div role="alert" className="op-error">
          {error.message}
          <button className="op-button" type="button" onClick={reload}>
            重新加载待审稿
          </button>
        </div>
      ) : !rows ? (
        <p className="op-help" role="status">
          正在加载…
        </p>
      ) : !rows.length ? (
        <p className="op-help">暂无可指派的 Agent 待审稿。</p>
      ) : (
        <div className="op-candidates">
          {rows.map(({ id, version, title, author }) => {
            const checked = selected.some(
              (item) => item.id === id && item.version === version,
            );
            return (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && selected.length >= 50}
                  onChange={(e) =>
                    change([
                      ...selected.filter((item) => item.id !== id),
                      ...(e.target.checked ? [{ id, version, title }] : []),
                    ])
                  }
                />
                <span>
                  {title}
                  <span className="op-meta">
                    {author}　v{version}　{id}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

export function GrantPreview({
  value,
  client,
}: {
  value: Settings;
  client?: AgentClient;
}) {
  const { operator } = useDesk();
  const { role, name, owner, days, dailyLimit, actions, selected } = value;
  return (
    <>
      <p className="op-target">
        {name.trim()} · 前线 · {role === "writer" ? "采编" : "AI 辅审"}
      </p>
      <dl className="op-terms">
        <dt>站点</dt>
        <dd>{location.origin}</dd>
        <dt>负责人</dt>
        <dd>{owner.trim() || operator.profileId}</dd>
        <dt>站内身份</dt>
        <dd>{client?.nickname ?? name.trim() + " · AI"}</dd>
        {client && (
          <>
            <dt>身份 ID</dt>
            <dd>{client.profileId}</dd>
          </>
        )}
        <dt>有效期</dt>
        <dd>{days} 天</dd>
        <dt>操作</dt>
        <dd>{permissionText(actions)}</dd>
        {actions.includes("submit") && (
          <>
            <dt>每日送审</dt>
            <dd>最多 {dailyLimit} 篇（UTC 零点重置）</dd>
          </>
        )}
        <dt>读取范围</dt>
        <dd>
          {role === "writer"
            ? "该身份的稿件、历史和素材"
            : !selected.length
              ? "仅自身状态，未指派稿件"
              : selected.map(({ id, version, title }) => (
                  <div key={id}>
                    {title} · v{version}
                    <span className="op-meta">{id}</span>
                  </div>
                ))}
        </dd>
      </dl>
      <p className="op-help">
        {client && "接替将沿用原站内身份和已用额度。"}
        发布与撤稿均需人工确认。
      </p>
    </>
  );
}
