import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Link, PageHeader, SampleNotice, useSite } from "../../App";
import { NotFound } from "./News";
import { AbilityDashboard, hangar } from "./Dashboards";
export default function Courses() {
  const { catalog, me, path, busy, save, notice } = useSite();
  const [filter, setFilter] = useState("全部");
  const id = path.split("/")[2],
    course = catalog.courses.find((c) => c.id === id);
  const labels = {
    selected: "已选项目",
    learning: "正在学习",
    completed: "自行标记完成",
  };
  async function status(
    id: string,
    value: "selected" | "learning" | "completed",
  ) {
    if (await save((s) => ({ ...s, learning: { ...s.learning, [id]: value } })))
      notice("学习状态已保存");
  }
  if (id)
    return course ? (
      <>
        <PageHeader title={course.title} description={course.track} />
        <div className="container section detail-layout">
          <article className="reading">
            <Link to="/literacy">返回基地</Link>
            <SampleNotice />
            <h2>你将完成什么</h2>
            <p className="lead">{course.summary}</p>
            <ul>
              {course.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
            <h2>一步一步做出来</h2>
            <ol className="syllabus">
              {course.syllabus.map((s) => (
                <li key={s.step}>
                  <span>{s.step}</span>
                  <h3>{s.topic}</h3>
                  <p>{s.lab}</p>
                </li>
              ))}
            </ol>
          </article>
          <aside className="detail-aside">
            <h2>准备开始</h2>
            <dl>
              <dt>适合谁</dt>
              <dd>{course.audience}</dd>
              <dt>预计投入</dt>
              <dd>{course.duration}</dd>
              <dt>建议工具能力</dt>
              <dd>{course.capabilityTier} · 可按任务选择替代工具</dd>
              <dt>课程开放</dt>
              <dd>当前为项目示例与学习规划，未提供完整教学服务。</dd>
            </dl>
            <span className="status-badge">
              {me.learning[id] ? labels[me.learning[id]] : "还未选择"}
            </span>
            <div className="stack-actions">
              <button
                className="button"
                disabled={busy}
                onClick={() => status(id, "learning")}
              >
                {busy
                  ? "正在保存…"
                  : me.learning[id] === "learning"
                    ? "继续学习 · 记录状态"
                    : "开始学习 · 记录状态"}
                <ArrowRight size={16} />
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => status(id, "completed")}
              >
                <Check size={16} />
                标记自己已完成
              </button>
            </div>
            <p className="small muted">
              选择或完成状态仅作个人记录，不代表已掌握能力或获得认证。
            </p>
            <Link to="/compute">需要资源？看看能量仓</Link>
          </aside>
        </div>
      </>
    ) : (
      <NotFound />
    );
  const recommended = new Set(me.recommendation?.recommendedCourseIds || []),
    rows = catalog.courses.filter(
      (c) => filter === "全部" || c.track === filter,
    );
  return (
    <>
      <PageHeader
        title="基地"
        description="学一个方法，做一个项目，让想法有自己的形状。"
      />
      <div className="container section">
        <img
          className="restored-banner"
          src={hangar}
          alt="基地的机甲驾驶舱概念图"
          width="1200"
          height="500"
        />
        <SampleNotice />
        <div className="learning-intro">
          <div>
            <h2>
              {me.recommendation ? "你的推荐学习路径" : "先找到适合自己的起点"}
            </h2>
            <p>
              {me.recommendation
                ? me.recommendation.nextStep
                : "先用四个场景问题发现自己的实践偏好，也可以直接浏览全部项目。"}
            </p>
            <Link to="/">
              {me.recommendation ? "重新看看测评建议" : "回首页进行测评"}
              <ArrowRight size={16} />
            </Link>
          </div>
          <aside>
            <strong>{Object.keys(me.learning).length}</strong>
            <span>个项目已加入个人记录</span>
            <p className="small muted">状态由你自行记录，不换算为能力分数。</p>
          </aside>
        </div>
        <div className="filter-row" role="group" aria-label="项目分类">
          {["全部", ...new Set(catalog.courses.map((c) => c.track))].map(
            (c) => (
              <button
                className="filter"
                aria-pressed={filter === c}
                key={c}
                onClick={() => setFilter(c)}
              >
                {c}
              </button>
            ),
          )}
        </div>
        <div className="course-list">
          {rows.map((c) => (
            <article key={c.id}>
              <div>
                <div className="meta-row">
                  <span className="status-badge">{c.track}</span>
                  {recommended.has(c.id) && (
                    <span className="small blue-text">依据本次测评推荐</span>
                  )}
                </div>
                <h2>
                  <Link to={`/literacy/${c.id}`} className="title-link">
                    {c.title}
                  </Link>
                </h2>
                <p>{c.summary}</p>
                <p className="small muted">
                  {c.duration} · {c.audience}
                </p>
                {me.learning[c.id] && (
                  <span className="small blue-text">
                    {labels[me.learning[c.id]]}
                  </span>
                )}
              </div>
              <div className="stack-actions">
                <Link to={`/literacy/${c.id}`} className="button secondary">
                  查看项目
                  <ArrowRight size={16} />
                </Link>
                <button
                  className="text-link"
                  disabled={busy}
                  onClick={() => status(c.id, "selected")}
                >
                  加入学习记录
                </button>
              </div>
            </article>
          ))}
        </div>
        {!rows.length && <p className="empty">这个分类暂时没有项目。</p>}
      </div>
    </>
  );
}
