import { useEffect, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Link, navigation, useSite } from "../../App";
import { AbilityDashboard } from "./Dashboards";
export default function Home() {
  const { catalog, me, busy, save } = useSite();
  const reduced = useReducedMotion();
  const [draft, setDraft] = useState(me.assessment),
    [cat, setCat] = useState(false);
  useEffect(() => setDraft(me.assessment), [me.assessment]);
  const questions = catalog.assessment.questions,
    q = questions[draft.step];
  const descriptions = [
    "发现新技术，找到你的下一份灵感。",
    "从小项目开始，学会真正用得上的方法。",
    "给创造力配一套趁手的工具。",
    "为你的项目，申请合适的算力支持。",
  ];
  async function next() {
    const value = {
      ...draft,
      completed: draft.step === questions.length - 1,
      step: Math.min(questions.length - 1, draft.step + 1),
    };
    if (await save((s) => ({ ...s, assessment: value }))) {
      setDraft(value);
      requestAnimationFrame(() =>
        document
          .getElementById(
            value.completed ? "assessment-result" : "assessment-question",
          )
          ?.focus({ preventScroll: true }),
      );
    }
  }
  async function reset() {
    const value = { answers: {}, step: 0, completed: false };
    if (await save((s) => ({ ...s, assessment: value }))) setDraft(value);
  }
  return (
    <>
      <section className="container hero">
        <motion.div
          className="hero-copy"
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
        >
          <h1 tabIndex={-1}>
            你的下一次创造，
            <br />
            <span>从 AI 开始。</span>
          </h1>
          <p className="hero-description">
            发现前线新知，练习真正的本领。
            <br />
            带上灵感和工具，把好奇变成作品。
          </p>
          <div className="actions">
            <a className="button" href="#assessment">
              开始 AI 能力测评
              <ArrowRight size={17} />
            </a>
            <Link to="/news" className="button secondary">
              探索 前线
            </Link>
          </div>
          <p className="hero-caption">
            为思考者、创造者与智能组织者准备的探索基地
          </p>
        </motion.div>
        <div className="hero-art">
          <img
            src="/assets/aistudio/hero1_58b99b1e.png"
            width="1400"
            height="900"
            alt="四位年轻极客带着电脑和工具，与算力猫一起探索 AI"
            fetchPriority="high"
          />
          <button
            className="cat-note"
            onClick={() => setCat(!cat)}
            aria-expanded={cat}
          >
            {cat ? "算力猫：先做一个小作品吧。" : "和算力猫打个招呼"}
            <ArrowRight size={15} />
          </button>
        </div>
      </section>
      <nav className="portal-strip" aria-label="四大栏目导览">
        <div className="container portal-grid">
          {navigation.map((n, i) => (
            <Link key={n.path} to={n.path} className="portal-item">
              <span className="portal-number">0{i + 1}</span>
              <div>
                <h2>{n.name}</h2>
                <p>{descriptions[i]}</p>
              </div>
              <ArrowRight size={18} />
            </Link>
          ))}
        </div>
      </nav>
      <section id="assessment" className="container section assessment-layout">
        <div>
          <h2>找到你的 AI 实践起点</h2>
          <p className="lead">四个问题，看看你习惯怎样思考、创造与协作。</p>
          <p className="muted">
            进度保存在本浏览器。结果用于探索建议，不是能力认证。
          </p>
        </div>
        <div className="assessment-panel">
          {me.assessment.completed && me.recommendation ? (
            <>
              <span className="status-badge">本次探索建议</span>
              <h3 id="assessment-result" tabIndex={-1}>
                {me.recommendation.headline}
              </h3>
              <p>{me.recommendation.summary}</p>
              <p className="muted">
                依据你在四个场景中选择的实践方式统计；同分时按思考、创造、组织的固定顺序推荐。你也可以选择其他路径。
              </p>
              <ul className="plain-list">
                {catalog.courses
                  .filter((c) =>
                    me.recommendation!.recommendedCourseIds.includes(c.id),
                  )
                  .map((c) => (
                    <li key={c.id}>
                      <Link to={`/literacy/${c.id}`}>
                        {c.title}
                        <ArrowRight size={16} />
                      </Link>
                    </li>
                  ))}
              </ul>
              <div className="actions">
                <Link to="/literacy" className="button">
                  查看学习路径
                </Link>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={reset}
                >
                  <RotateCcw size={16} />
                  重新测评
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="step-heading">
                <span>
                  问题 {draft.step + 1} / {questions.length}
                </span>
                <span className="muted">{q.scenario}</span>
              </div>
              <progress
                max={questions.length}
                value={Object.keys(draft.answers).length}
                aria-label="已回答题目"
              />
              <fieldset disabled={busy}>
                <legend id="assessment-question" tabIndex={-1}>
                  {q.question}
                </legend>
                <div className="quiz-options">
                  {q.options.map((o) => (
                    <label
                      key={o.id}
                      className={
                        draft.answers[q.id] === o.id
                          ? "quiz-option selected"
                          : "quiz-option"
                      }
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={draft.answers[q.id] === o.id}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            answers: { ...draft.answers, [q.id]: o.id },
                          })
                        }
                      />
                      <span>
                        {o.label}
                        <small>{o.hint}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="actions">
                <button
                  className="button secondary"
                  disabled={busy || draft.step === 0}
                  onClick={async () => {
                    const value = { ...draft, step: draft.step - 1 };
                    setDraft(value);
                    await save((s) => ({ ...s, assessment: value }));
                  }}
                >
                  上一步
                </button>
                <button
                  className="button"
                  disabled={busy || !draft.answers[q.id]}
                  onClick={next}
                >
                  {busy
                    ? "正在保存…"
                    : draft.step === questions.length - 1
                      ? "查看探索建议"
                      : "保存并继续"}
                  <ArrowRight size={16} />
                </button>
              </div>
              <p className="small muted">
                选择答案后点击继续保存；未提交的选择在连接失败时仍保留于当前页面。
              </p>
            </>
          )}
        </div>
      </section>
      <div className="container section">
        <AbilityDashboard />
      </div>
      <section className="soft-section">
        <div className="container section">
          <div className="section-heading">
            <h2>先从一个项目试起来</h2>
            <Link to="/literacy">
              全部学习项目
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="course-preview">
            {catalog.courses.slice(0, 2).map((c) => (
              <article key={c.id}>
                <span className="status-badge">{c.track}</span>
                <h3>
                  <Link to={`/literacy/${c.id}`} className="title-link">
                    {c.title}
                  </Link>
                </h3>
                <p>{c.summary}</p>
                <Link to={`/literacy/${c.id}`}>
                  看看能做出什么
                  <ArrowRight size={16} />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
