import { Link, PageHeader, useSite } from "../../App";
import { NotFound } from "../../legacy/service/News";
import { useEffect, useState } from "react";
import { api } from "../../shared/api/api";
import type { ServiceRequest } from "@aidapass/shared/types";
export default function Records() {
  const { requests, path, me, catalog } = useSite();
  const id = path.split("/")[2];
  const answered = Object.keys(me.assessment.answers).length;
  const [remote, setRemote] = useState<ServiceRequest | null>(null);
  const [failed, setFailed] = useState(false);
  const record =
    requests.find((r) => r.id === id) || (remote?.id === id ? remote : null);
  useEffect(() => {
    let active = true;
    setFailed(false);
    if (id && !requests.some((r) => r.id === id))
      api<ServiceRequest>(`/requests/${encodeURIComponent(id)}`)
        .then((r) => {
          if (active) setRemote(r);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    return () => {
      active = false;
    };
  }, [id, requests]);
  if (id && !record)
    return failed ? (
      <NotFound />
    ) : (
      <div className="container loading" role="status">
        正在读取申请记录…
      </div>
    );
  return (
    <>
      <PageHeader
        title={id ? "申请记录" : "我的记录"}
        description="清单和申请记录跟随当前浏览器，退出或换号后仍可查看联系邮箱。清除浏览器数据或换设备前，请另存申请编号。"
      />
      <div className="container section">
        {record ? (
          <article className="record-detail reading">
            <Link to="/requests">返回全部记录</Link>
            <h2>{record.kind === "compute" ? "算力需求申请" : "装备咨询"}</h2>
            <span className="status-badge yellow-badge">已记录 · 待处理</span>
            <dl>
              <dt>记录编号</dt>
              <dd className="record-id">{record.id}</dd>
              <dt>提交时间</dt>
              <dd>{new Date(record.createdAt).toLocaleString("zh-CN")}</dd>
              <dt>联系邮箱</dt>
              <dd>{record.details.email}</dd>
              <dt>工作台或团队</dt>
              <dd>{record.details.name || "未填写"}</dd>
              {record.kind === "compute" ? (
                <>
                  <dt>档位与场景</dt>
                  <dd>
                    {record.details.tier} · {record.details.scenario}
                  </dd>
                </>
              ) : (
                <>
                  <dt>咨询装备</dt>
                  <dd>
                    <ul>
                      {record.details.items.map((i: any) => (
                        <li key={i.productId}>
                          {i.name} × {i.quantity} · 参考单价 ¥{i.unitPrice}
                        </li>
                      ))}
                    </ul>
                  </dd>
                  <dt>提交时参考合计</dt>
                  <dd>¥{record.details.total} · 非支付订单</dd>
                </>
              )}
            </dl>
            <p>
              申请已记录，待处理；没有发送邮件、扣款或开通算力。当前不提供处理时效承诺。
            </p>
          </article>
        ) : (
          <>
            <div className="records-summary">
              <section>
                <h2>测评与学习</h2>
                {(me.assessment.completed || answered > 0) && (
                  <p>
                    {me.assessment.completed
                      ? "已完成旧版测评"
                      : `旧版测评已回答 ${answered} 道题`}
                  </p>
                )}
                <Link to="/ability">五维 AI 能力测试</Link>
                <ul className="plain-list">
                  {Object.entries(me.learning).map(([key, status]) => (
                    <li key={key}>
                      <Link to={`/literacy/${key}`}>
                        {catalog.courses.find((c) => c.id === key)?.title ||
                          "已调整的项目"}
                      </Link>
                      <span className="small muted">
                        {" "}
                        ·{" "}
                        {status === "completed"
                          ? "自行标记完成"
                          : status === "learning"
                            ? "正在学习"
                            : "已选项目"}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h2>装备配置</h2>
                {me.bag.length ? (
                  <Link to="/gear/bag">
                    查看清单（{me.bag.reduce((n, i) => n + i.quantity, 0)} 件）
                  </Link>
                ) : (
                  <Link to="/gear">浏览装备</Link>
                )}
              </section>
            </div>
            <h2>申请与咨询</h2>
            {requests.length >= 100 && (
              <p className="small muted">仅显示最近 100 条记录。</p>
            )}
            {requests.length ? (
              <ul className="request-list">
                {requests.map((r) => (
                  <li key={r.id}>
                    <div>
                      <span className="status-badge yellow-badge">待处理</span>
                      <h3>
                        <Link to={`/requests/${r.id}`}>
                          {r.kind === "compute"
                            ? `算力需求 · ${r.details.tier}`
                            : "装备咨询"}
                        </Link>
                      </h3>
                      <span className="record-id small">{r.id}</span>
                    </div>
                    <time dateTime={r.createdAt}>
                      {new Date(r.createdAt).toLocaleString("zh-CN")}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty">
                <h3>还没有提交过申请</h3>
                <Link to="/compute" className="button secondary">
                  看看能量仓
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
