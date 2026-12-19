import { useEffect, useState, useRef } from "react";
import { Link } from "../../../App";
import { api as request, ApiError } from "../../../shared/api/api";
import { accountChanged, rejectedSession } from "../../../shared/auth/session";
import { AbilityPortrait, type Dimension } from "./AbilityPortrait";
import {
  AbilityChoices,
  SubmissionReview,
  answered,
  canStart,
  siteLogin,
  type AbilityAccess,
  type Mode,
} from "./AbilityChoices";
import "./ability.css";
type Question = {
  id: string;
  dimension: number;
  type: string;
  text: string;
  options: string[];
};
type Attempt = {
  id: string;
  mode: Mode;
  status: string;
  revision: number;
  answers: Record<string, any>;
  prediction: number | null;
  questions: Question[];
  report: any;
  locked: boolean;
  bound: boolean;
  reportLimited: boolean;
};
type AbilityIndex = AbilityAccess & {
  scope: string;
  sessionExpiresInMs: number | null;
  attempts: (Pick<Attempt, "id" | "mode" | "status"> & { updatedAt: string })[];
  status: string;
};
const sessionEvent = "aidapass:ability-session-change";
const download = (name: string, content: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
export default function AbilityEngine() {
  // A new principal must not inherit answers, exports, login fields or a
  // pending autosave from the old page, including late responses.
  const [revision, restart] = useState(0);
  const changed = () => restart((version) => version + 1);
  useEffect(() => {
    // Also cover a login or logout while the first index request is in flight.
    const storage = (event: StorageEvent) => {
      if (event.key === accountChanged) changed();
    };
    window.addEventListener("storage", storage);
    window.addEventListener(rejectedSession, changed);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener(rejectedSession, changed);
    };
  }, []);
  return <Assessment key={revision} changed={changed} notice={revision > 0} />;
}

function Assessment({
  changed,
  notice,
}: {
  changed: () => void;
  notice: boolean;
}) {
  const [index, setIndex] = useState<AbilityIndex | null>(null),
    [attempt, setAttempt] = useState<Attempt | null>(null),
    [answers, setAnswers] = useState<Record<string, any>>({}),
    [prediction, setPrediction] = useState<number | null>(null),
    [step, setStep] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(""),
    [consent, setConsent] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(
      notice ? "测评身份或记录已变化，请重新选择记录。" : "",
    ),
    [checking, setChecking] = useState<"pending" | "failed" | null>(null);
  const saveLock = useRef(false);
  const revisiting = useRef(false);
  const retry = useRef<() => void>(null);
  const mounted = useRef(true);
  const token = new URLSearchParams(location.search);
  const reset = token.get("reset");
  async function api<T>(path: string, options: RequestInit = {}) {
    const result = await request<T>(path, {
      ...options,
      cache: "no-store",
      headers: index ? { "X-Ability-Scope": index.scope } : undefined,
    });
    if (!mounted.current) throw new Error("测评页面已关闭。");
    return result;
  }
  async function refresh(afterAuth = false) {
    if (afterAuth) {
      try {
        localStorage.setItem(sessionEvent, String(Date.now()));
      } catch {
        // Other tabs still recheck on focus and before requests.
      }
      setIndex(null);
      setEmail("");
      setPassword("");
      setConsent(false);
      setAttempt(null);
      setAnswers({});
      setPrediction(null);
    }
    const next = await request<AbilityIndex>("/ability", { cache: "no-store" });
    if (!mounted.current) return;
    if (!afterAuth && index && next.scope !== index.scope) {
      changed();
      return;
    }
    setChecking(null);
    setIndex(next);
    return next;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      if (!mounted.current) return;
      if (
        e instanceof ApiError &&
        (e.status === 412 ||
          (index && (e.status === 404 || (e.status === 401 && attempt))))
      ) {
        changed();
        return;
      }
      setError((e as Error).message);
      try {
        await refresh();
      } catch {
        /* Preserve the original failure. */
      }
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void run(async () => {
      await refresh();
      if (token.get("verify")) {
        await api("/ability/auth/verify", {
          method: "POST",
          body: JSON.stringify({ token: token.get("verify") }),
        });
        setMessage("测评邮箱验证完成。登录后可选择完整测试。");
        history.replaceState(null, "", "/ability");
        await refresh();
      }
    });
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!index) return;
    let serial = 0;
    async function recheck() {
      const id = ++serial;
      setChecking("pending");
      try {
        const next = await api<AbilityIndex>("/ability");
        if (id !== serial) return;
        if (next.scope !== index?.scope) return changed();
        setIndex(next);
        setChecking(null);
      } catch (error) {
        if (id !== serial) return;
        if (error instanceof ApiError && error.status === 412) changed();
        else setChecking("failed");
      }
    }
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === sessionEvent) void recheck();
    };
    const visible = () => {
      if (!document.hidden) void recheck();
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) void recheck();
    };
    retry.current = recheck;
    const timeout =
      index.sessionExpiresInMs == null
        ? undefined
        : window.setTimeout(
            recheck,
            Math.min(index.sessionExpiresInMs + 1, 2_147_483_647),
          );
    window.addEventListener("focus", visible);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", visible);
    return () => {
      serial++;
      retry.current = null;
      window.clearTimeout(timeout);
      window.removeEventListener("focus", visible);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [index]);
  function adopt(a: Attempt) {
    revisiting.current = false;
    setAttempt(a);
    setAnswers(a.answers || {});
    setPrediction(a.prediction ?? null);
    const firstMissing = a.questions.findIndex(
      (q) => !answered(a.answers[q.id]),
    );
    setStep(firstMissing < 0 ? a.questions.length : firstMissing);
    setSaved("");
  }
  async function open(id: string) {
    adopt(await api<Attempt>("/ability/attempts/" + id));
  }
  function start(mode: Mode) {
    if (!index || busy || !consent || !canStart(index, mode)) return;
    void run(async () => {
      adopt(
        await api<Attempt>("/ability/attempts", {
          method: "POST",
          body: JSON.stringify({ mode }),
        }),
      );
      await refresh();
    });
  }
  function exportAttempt(action: () => void) {
    if (!attempt || busy) return;
    void run(async () => {
      await api<Attempt>("/ability/attempts/" + attempt.id);
      action();
    });
  }
  async function save() {
    if (!attempt) return;
    if (saveLock.current) throw new Error("正在保存，请稍后重试。");
    saveLock.current = true;
    try {
      const a = await api<Attempt>("/ability/attempts/" + attempt.id, {
        method: "PUT",
        body: JSON.stringify({
          revision: attempt.revision,
          answers,
          prediction,
        }),
      });
      setAttempt(a);
      setSaved("已保存 · " + new Date().toLocaleTimeString());
      return a;
    } finally {
      saveLock.current = false;
    }
  }
  const q = attempt?.questions[step];
  const report = attempt?.report;
  const submitted = attempt?.status === "submitted" || !!report;
  const missing =
    attempt?.questions.filter((q) => !answered(answers[q.id])) ?? [];
  const objectiveCount =
    attempt?.questions.filter((q) => q.type === "objective").length ?? 0;
  const invalidPrediction =
    attempt?.mode === "full" &&
    prediction !== null &&
    (!Number.isInteger(prediction) ||
      prediction < 0 ||
      prediction > objectiveCount);
  const incompletePair =
    q?.type === "sjt" &&
    answers[q.id] !== undefined &&
    !answered(answers[q.id]);
  const invalid = invalidPrediction || incompletePair;
  const dirty =
    attempt?.status === "draft" &&
    !attempt.locked &&
    (JSON.stringify(answers) !== JSON.stringify(attempt.answers) ||
      (attempt.mode === "full" && prediction !== attempt.prediction));
  useEffect(() => {
    if (!dirty || busy || checking || error || invalid) return;
    const timer = setTimeout(() => {
      void run(async () => {
        await save();
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [answers, prediction, attempt?.id, busy, checking, dirty, invalid]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!attempt) return;
    const panel = document.querySelector<HTMLElement>(
      ".acf-quiz, .acf-report, .acf-locked",
    );
    if (!panel) return;
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ behavior: "instant", block: "start" });
  }, [attempt?.id, attempt?.locked, step, submitted]);
  const auth = () => (
    <form
      className="acf-auth"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api("/ability/auth/" + (reset ? "reset" : "login"), {
            method: "POST",
            body: JSON.stringify({ email, password, token: reset }),
          });
          setMessage(reset ? "密码已更新，请登录。" : "已登录旧测评账号。");
          if (reset) history.replaceState(null, "", "/ability");
          await refresh(true);
        });
      }}
    >
      {reset && <h3>重置旧测评账号密码</h3>}
      {!reset && (
        <label>
          邮箱
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      )}
      <label>
        密码（至少 12 位）
        <input
          type="password"
          minLength={12}
          required
          autoComplete={reset ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <div className="acf-actions">
        <button disabled={busy}>{reset ? "更新密码" : "登录"}</button>
        {!reset && (
          <button
            type="button"
            className="acf-secondary"
            disabled={busy || !email}
            onClick={() =>
              void run(async () => {
                await api("/ability/auth/forgot", {
                  method: "POST",
                  body: JSON.stringify({ email }),
                });
                setMessage("若该邮箱可用，重置邮件将发送。");
              })
            }
          >
            忘记密码
          </button>
        )}
      </div>
    </form>
  );
  if (checking)
    return (
      <section className="acf">
        {checking === "pending" ? (
          <p role="status">正在核对测评身份…</p>
        ) : (
          <p role="alert">
            暂时无法核对测评身份。
            <button onClick={() => retry.current?.()}>重试</button>
          </p>
        )}
      </section>
    );
  return (
    <section className="acf">
      <div className="acf-nav">
        <Link to="/">返回首页</Link>
        {index?.account && (
          <div className="acf-account">
            {index.account.source === "site" ? (
              <span>{index.account.email} · 主站账号</span>
            ) : (
              <>
                <span>
                  {index.account.email} · 旧测评账号 ·{" "}
                  {index.account.verified ? "已验证" : "待验证"}
                </span>
                {!index.account.verified && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api("/ability/auth/resend", {
                          method: "POST",
                          body: JSON.stringify({ email: index.account?.email }),
                        });
                        setMessage("验证邮件已发送。");
                      })
                    }
                  >
                    重发验证邮件
                  </button>
                )}
                <button
                  className="acf-secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api("/ability/auth/logout", {
                        method: "POST",
                        body: "{}",
                      });
                      await refresh(true);
                    })
                  }
                >
                  退出测评账号
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <header>
        <h1 tabIndex={-1}>五维 AI 能力测试</h1>
        <p>
          ACF-2.0 ·{" "}
          {index?.status === "internal"
            ? "内部开发版 · 待独立审阅"
            : "探索版 · 未完成统计验证"}
        </p>
      </header>
      {error && (
        <div className="acf-error" role="alert">
          {error}
          {attempt?.status === "draft" && (
            <div className="acf-actions">
              <p>
                当前输入保留在页面中。版本冲突时，请先导出本页草稿再重新载入。
              </p>
              <button
                onClick={() =>
                  exportAttempt(() =>
                    download(
                      "acf-draft.json",
                      JSON.stringify({ answers, prediction }, null, 2),
                      "application/json",
                    ),
                  )
                }
              >
                导出本页草稿
              </button>
              <button onClick={() => void run(() => open(attempt.id))}>
                重新载入服务端记录
              </button>
            </div>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {!index && !error && <p role="status">正在准备测评…</p>}
      {index && (
        <>
          {reset &&
            (index.account?.source === "site" ? (
              <p>要重置旧测评账号密码，请退出主站后重新打开邮件中的链接。</p>
            ) : (
              auth()
            ))}
          {!attempt && (
            <>
              <AbilityChoices
                access={index}
                busy={busy}
                consent={consent}
                onConsent={setConsent}
                onStart={start}
              />
              {!!index.attempts?.length && (
                <>
                  <h2>测评记录</h2>
                  <p>重复作答可能影响结果，不同版本的分数不宜直接比较。</p>
                  <ul className="acf-history">
                    {index.attempts.map((a) => (
                      <li key={a.id}>
                        <span>
                          {a.mode === "quick" ? "10 题快测" : "46 题完整测试"} ·{" "}
                          {a.status === "submitted" ? "已完成" : "作答中"} ·{" "}
                          <time dateTime={a.updatedAt}>
                            {new Date(a.updatedAt).toLocaleString("zh-CN")}
                          </time>
                        </span>
                        <button
                          disabled={busy}
                          onClick={() => void run(() => open(a.id))}
                        >
                          {a.status === "submitted" ? "查看画像" : "继续作答"}
                        </button>
                        <button
                          className="acf-secondary"
                          disabled={busy}
                          onClick={() => {
                            if (confirm("永久删除这份测评记录？"))
                              void run(async () => {
                                await api("/ability/attempts/" + a.id, {
                                  method: "DELETE",
                                  body: "{}",
                                });
                                await refresh();
                              });
                          }}
                        >
                          删除
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          {attempt && !submitted && !attempt.locked && (
            <div className="acf-quiz">
              <p>
                {attempt.mode === "full" ? "完整测试" : "快速测试"} ·{" "}
                {q
                  ? `第 ${step + 1} 题 / 共 ${attempt.questions.length} 题`
                  : "提交前检查"}
              </p>
              <progress
                aria-label="已作答进度"
                value={attempt.questions.length - missing.length}
                max={attempt.questions.length}
              />
              {q ? (
                <fieldset key={q.id}>
                  <legend>{q.text}</legend>
                  <p>
                    {q.type === "sjt"
                      ? "按最佳实践，分别选择最佳与最差应对。"
                      : q.type === "behavior" || q.type === "growth"
                        ? "根据近期真实经历作答，也可选择不愿回答。此题不计入核心能力。"
                        : "请选择最准确的判断。"}
                  </p>
                  {q.type === "sjt" ? (
                    <>
                      <div className="acf-sjt">
                        {["best", "worst"].map((part) => (
                          <label key={part}>
                            {part === "best" ? "最佳应对" : "最差应对"}
                            <select
                              value={
                                typeof answers[q.id] === "object"
                                  ? (answers[q.id][part] ?? "")
                                  : ""
                              }
                              onChange={(e) =>
                                setAnswers({
                                  ...answers,
                                  [q.id]: {
                                    ...(typeof answers[q.id] === "object"
                                      ? answers[q.id]
                                      : {}),
                                    [part]: Number(e.target.value),
                                  },
                                })
                              }
                            >
                              <option value="" disabled>
                                请选择
                              </option>
                              {q.options.map((o, i) => (
                                <option
                                  key={o}
                                  value={i}
                                  disabled={
                                    answers[q.id]?.[
                                      part === "best" ? "worst" : "best"
                                    ] === i
                                  }
                                >
                                  {o}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                      <label className="acf-option">
                        <input
                          type="radio"
                          checked={answers[q.id] === -1}
                          onChange={() =>
                            setAnswers({ ...answers, [q.id]: -1 })
                          }
                        />
                        不确定
                      </label>
                    </>
                  ) : (
                    <>
                      {[
                        ...q.options,
                        q.type === "behavior" || q.type === "growth"
                          ? "没有相关经历 / 不愿回答"
                          : "不确定",
                      ].map((o, i) => {
                        const value = i === q.options.length ? -1 : i;
                        return (
                          <label key={o} className="acf-option">
                            <input
                              type="radio"
                              name={q.id}
                              checked={answers[q.id] === value}
                              onChange={() =>
                                setAnswers({ ...answers, [q.id]: value })
                              }
                            />
                            {o}
                          </label>
                        );
                      })}
                    </>
                  )}
                </fieldset>
              ) : (
                <div>
                  <SubmissionReview
                    mode={attempt.mode}
                    count={attempt.questions.length - missing.length}
                    total={attempt.questions.length}
                    objectiveCount={objectiveCount}
                    prediction={prediction}
                    invalidPrediction={invalidPrediction}
                    onPredict={setPrediction}
                  />
                  {missing.length > 0 && (
                    <p>
                      还有 {missing.length} 道题未作选择。
                      <button
                        className="acf-secondary"
                        disabled={busy || invalid}
                        onClick={() => {
                          revisiting.current = true;
                          setStep(attempt.questions.indexOf(missing[0]));
                        }}
                      >
                        前往未答题
                      </button>
                    </p>
                  )}
                </div>
              )}
              {incompletePair && (
                <p role="status">请选好最佳和最差应对，或选择“不确定”。</p>
              )}
              <div className="acf-actions">
                <button
                  disabled={busy || invalid || step === 0}
                  onClick={() => {
                    revisiting.current = false;
                    setStep(step - 1);
                  }}
                >
                  上一题
                </button>
                {q ? (
                  <button
                    disabled={busy || invalid}
                    onClick={() =>
                      void run(async () => {
                        await save();
                        setStep(
                          revisiting.current
                            ? attempt.questions.length
                            : step + 1,
                        );
                        revisiting.current = false;
                      })
                    }
                  >
                    保存并继续
                  </button>
                ) : (
                  <button
                    disabled={
                      busy ||
                      missing.length > 0 ||
                      (attempt.mode === "full" && prediction === null) ||
                      invalid
                    }
                    onClick={() =>
                      void run(async () => {
                        const a = await save();
                        adopt(
                          await api<Attempt>(
                            "/ability/attempts/" + attempt.id + "/submit",
                            {
                              method: "POST",
                              body: JSON.stringify({ revision: a!.revision }),
                            },
                          ),
                        );
                        await refresh();
                      })
                    }
                  >
                    提交并生成报告
                  </button>
                )}
                <button
                  className="acf-secondary"
                  disabled={busy || invalid}
                  onClick={() =>
                    void run(async () => {
                      await save();
                      setAttempt(null);
                      await refresh();
                    })
                  }
                >
                  保存并暂停
                </button>
              </div>
              <p role="status">
                {busy
                  ? "正在保存…"
                  : saved || "修改后自动保存；仅服务端确认后才算保存成功。"}
              </p>
            </div>
          )}
          {report && attempt && (
            <Report
              report={report}
              mode={attempt.mode}
              limited={attempt.reportLimited}
              exportAttempt={exportAttempt}
            />
          )}
          {attempt &&
            !attempt.bound &&
            index.account?.verified &&
            (submitted || attempt.locked) && (
              <div className="acf-locked acf-no-print">
                <h2>这份答卷还没有关联账号</h2>
                <p>
                  确认是你的答卷后，可将它保存到 {index.account.email}。
                  {attempt.locked &&
                    (submitted
                      ? "关联后即可查看完整画像。"
                      : "关联后可继续作答。")}
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      adopt(
                        await api<Attempt>(
                          "/ability/attempts/" + attempt.id + "/claim",
                          { method: "POST", body: "{}" },
                        ),
                      );
                      await refresh();
                      setMessage("答卷已关联到当前账号。");
                    })
                  }
                >
                  关联到当前账号
                </button>
              </div>
            )}
          {report &&
            attempt?.mode === "quick" &&
            index.fullEnabled &&
            !index.account && (
              <p className="acf-no-print">
                想了解自己的能力定位？
                <a href={siteLogin}>登录或注册，做 46 题完整测试</a>
              </p>
            )}
          {attempt && (submitted || attempt.locked) && (
            <button
              className="acf-secondary acf-back"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setAttempt(null);
                  await refresh();
                })
              }
            >
              返回测评中心
            </button>
          )}
          {!attempt && !index.account && !reset && (
            <details id="acf-account">
              <summary>旧测评账号登录</summary>
              {auth()}
            </details>
          )}
          <details className="acf-method">
            <summary>方法论、数据与使用边界</summary>
            <p>
              ACF-2.0 参考原理认知与 4D 人机协作框架，题库和评分由 AidaPass
              自主编制。当前未完成统计验证，不用于资格认证或招聘筛选。
            </p>
            <p>
              客观题答对计 1；情境题最佳与最差判断各计
              0.5。每维等权汇总为百分制，核心五维等权。自述和成长诊断独立展示，不参与能力评分。原型阈值是产品解释规则，不代表人格或专业资质。
            </p>
            <a
              href="https://www-cdn.anthropic.com/4286688a2f9d88c74d98f740778a9fc81fb18ba7.pdf"
              target="_blank"
              rel="noreferrer"
            >
              阅读 4D 框架来源
            </a>
            <p>
              匿名记录保留 30
              天；账号记录保留至删除。没有跨版本直接比较或人群排名。
            </p>
            <button
              className="acf-secondary"
              onClick={() => {
                try {
                  const old = localStorage.getItem("aidapass-acf-v1");
                  if (old)
                    download("ACF-1.0-legacy.json", old, "application/json");
                  else setMessage("本机没有旧版测评记录。");
                } catch {
                  setMessage("无法读取本机记录。");
                }
              }}
            >
              导出本机旧版记录（不转换分数）
            </button>
            {index.account?.source === "ability" && (
              <button
                className="acf-secondary"
                onClick={() => {
                  const p = prompt(
                    "请输入密码以永久删除旧测评账号与对应的测评记录",
                  );
                  if (p)
                    void run(async () => {
                      await api("/ability/auth/account", {
                        method: "DELETE",
                        body: JSON.stringify({ password: p }),
                      });
                      await refresh(true);
                    });
                }}
              >
                删除旧测评账号与对应记录
              </button>
            )}
          </details>
        </>
      )}
    </section>
  );
}
const exercises: Record<
  string,
  { axis: string; tip: string; path: string; label: string }
> = {
  D1: {
    axis: "认知",
    tip: "列出客户端、模型和设备各自承担的工作，找出必须由自己核实的信息。",
    path: "/news/agent-on-your-desk",
    label: "认识桌面 Agent",
  },
  D2: {
    axis: "委派",
    tip: "试着把清单整理交给 AI，自己负责核实接口和设备是否兼容。",
    path: "/literacy/ai-desk-list",
    label: "练习拆分任务",
  },
  D3: {
    axis: "设计",
    tip: "用同一段设备笔记试两次。第二次指定表头和缺失信息的处理方式，比较输出。",
    path: "/literacy/ai-desk-list",
    label: "试试清单提示词",
  },
  D4: {
    axis: "校验",
    tip: "把 AI 对键盘适配的建议逐条对照型号说明，标出缺少依据的部分。",
    path: "/gear/mechanical-keyboard",
    label: "核对键盘选购要点",
  },
  D5: {
    axis: "责任",
    tip: "先用虚构的设备笔记练习。换成自己的笔记前，删掉账号、序列号和联系方式。",
    path: "/literacy/ai-desk-list",
    label: "用示例笔记练习",
  },
};

function Report({
  report: r,
  mode,
  limited,
  exportAttempt,
}: {
  report: any;
  mode: Mode;
  limited: boolean;
  exportAttempt: (action: () => void) => void;
}) {
  const ds: Dimension[] = r.dimensions || [];
  const detailed = mode === "full" && !limited;
  const showSubscores =
    detailed &&
    ds.some(
      (d) => typeof d.objective === "number" || typeof d.sjt === "number",
    );
  const focus =
    ds.find((d) => d.id === "D5" && d.score < 100) ??
    ds.reduce((low, d) => (d.score < low.score ? d : low), ds[0]);
  const practice = focus && exercises[focus.id];
  const label =
    typeof r.archetype === "string"
      ? r.archetype
      : r.archetype?.name || "能力探索者";
  const points = (scores: number[]) =>
    scores
      .map((s, i) => {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        return `${150 + Math.cos(a) * s},${150 + Math.sin(a) * s}`;
      })
      .join(" ");
  return (
    <article className="acf-report">
      <AbilityPortrait
        mode={mode}
        dimensions={ds}
        label={label}
        total={r.total}
      />
      <div className="acf-evidence">
        <svg
          viewBox="0 0 300 300"
          role="img"
          aria-label="五维能力图，具体分数见旁边表格"
        >
          {[25, 50, 75, 100].map((v) => (
            <polygon
              key={v}
              points={points(ds.map(() => v))}
              fill="none"
              stroke="var(--acf-grid-line, #cbd5e1)"
            />
          ))}
          {ds.map((dimension, i) => {
            const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
            return (
              <text
                key={dimension.id}
                x={150 + Math.cos(angle) * 126}
                y={155 + Math.sin(angle) * 126}
                fontSize="15"
                textAnchor="middle"
                fill="var(--body-text)"
              >
                {exercises[dimension.id]?.axis ?? dimension.id}
              </text>
            );
          })}
          <polygon
            points={points(ds.map((d) => d.score))}
            fill="var(--blue)"
            fillOpacity={34 / 255}
            stroke="var(--blue)"
            strokeWidth="2"
          />
        </svg>
        <table>
          <caption>五维概览</caption>
          <thead>
            <tr>
              <th>维度</th>
              <th>分数 / 题量</th>
              {showSubscores && (
                <>
                  <th>客观题</th>
                  <th>情境题</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {ds.map((d) => (
              <tr key={d.name}>
                <th>{d.name}</th>
                <td>
                  {Math.round(d.score)} / {d.count} 题
                </td>
                {showSubscores && (
                  <>
                    <td>
                      {typeof d.objective === "number"
                        ? Math.round(d.objective)
                        : "—"}
                    </td>
                    <td>
                      {typeof d.sjt === "number" ? Math.round(d.sjt) : "—"}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {practice && (
        <section className="acf-practice">
          <h3>练习建议 · {focus.name}</h3>
          <p>{practice.tip}</p>
          <Link to={practice.path} className="ap-action">
            {practice.label} →
          </Link>
        </section>
      )}
      {detailed && (
        <>
          <h3>信心校准</h3>
          <p>
            预计答对 {r.calibration.predicted} / {r.calibration.count}{" "}
            道，实际答对 {r.calibration.correct} 道。本次预估
            {r.calibration.gap > 0
              ? "偏高"
              : r.calibration.gap < 0
                ? "偏低"
                : "与实际一致"}
            ，差值 {Math.abs(Math.round(r.calibration.gap))}{" "}
            个百分点。这不是心理诊断。
          </p>
          <h3>下一步实践</h3>
          <Data value={r.practices} />
          <details>
            <summary>自述行为与学习准备</summary>
            <Data value={r.self} />
            <Data value={r.growth} />
          </details>
          <details>
            <summary>题目证据与参考解析</summary>
            <Data value={r.evidence} />
          </details>
          <div className="acf-actions acf-no-print">
            <button onClick={() => exportAttempt(() => window.print())}>
              打印 / 保存 PDF
            </button>
            <button
              onClick={() =>
                exportAttempt(() =>
                  download(
                    "AidaPass-ACF-2.0.json",
                    JSON.stringify(r, null, 2),
                    "application/json",
                  ),
                )
              }
            >
              导出 JSON
            </button>
            <button
              onClick={() =>
                exportAttempt(() =>
                  download(
                    "AidaPass-portrait.svg",
                    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#f8fafc"/><text x="60" y="100" font-size="28" fill="#1d4ed8">AidaPass · ACF-2.0</text><text x="60" y="220" font-size="48" fill="#0f172a">${label.replace(/[<>&"]/g, "")}</text><text x="60" y="340" font-size="22" fill="#475569">本次测评画像 · 个人成长参考 · 未完成统计验证</text></svg>`,
                    "image/svg+xml",
                  ),
                )
              }
            >
              下载画像卡
            </button>
          </div>
        </>
      )}
      <p>
        框架 {r.versions?.framework} · 题库 {r.versions?.bank} · 计分{" "}
        {r.versions?.scoring}
      </p>
      {detailed && (
        <p>
          画像不代表人格或资格。相同试卷重测可能受练习影响，不同版本不可直接比较。
        </p>
      )}
    </article>
  );
}
function Data({ value }: { value: any }) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object") return <p>{String(value)}</p>;
  if (Array.isArray(value))
    return (
      <ul className="acf-data">
        {value.map((v, i) => (
          <li key={i}>
            <Data value={v} />
          </li>
        ))}
      </ul>
    );
  return (
    <dl className="acf-data">
      {Object.entries(value)
        .filter(([k]) => !["id", "dimension"].includes(k))
        .map(([k, v]) => (
          <div key={k}>
            <dt>
              {(
                {
                  theme: "主题",
                  predicted: "预计答对",
                  count: "题数",
                  expected: "预估",
                  actual: "实际",
                  gap: "差值",
                  name: "名称",
                  text: "说明",
                  score: "分数",
                  explanation: "解析",
                  practice: "练习",
                  output: "产出",
                  acceptance: "验收",
                  dimension: "维度",
                  question: "题目",
                  answer: "作答",
                  correct: "参考答案",
                  title: "练习",
                  reason: "依据",
                } as any
              )[k] || k}
            </dt>
            <dd>
              <Data value={v} />
            </dd>
          </div>
        ))}
    </dl>
  );
}
