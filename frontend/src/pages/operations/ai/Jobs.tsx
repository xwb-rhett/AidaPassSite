import { useEffect, useState } from "react";
import { modelGenerationMs } from "@aidapass/shared/modelProviders";
import {
  CalendarClock,
  ChevronRight,
  Pause,
  Pencil,
  Play,
  Plus,
} from "lucide-react";
import type { Skill } from "../../../shared/api/ai";
import {
  jobRunsPath,
  pauseJob,
  runJob,
  type Job,
  type JobArea,
  type JobRun,
  type RunBrief,
} from "../../../shared/api/aiJobs";
import { Pending, SearchBox, useResource, useDesk } from "../desk";
import { areas, JobForm, templates, type Edit } from "./JobForm";
import { JobDrafts } from "./JobDrafts";
import { RunBriefDialog } from "./RunBriefDialog";
import { pressBudget, PressUsage, type PressContext } from "./PressSettings";
import { useAction, useTaskAction } from "./useAction";

type Context = Omit<PressContext, "authorize"> & { active: Skill[] };
export function Jobs({
  items,
  shown,
  status,
  tools,
  configure,
  active,
  connect,
  editorial,
}: Context & {
  items: Job[];
  shown: boolean;
  connect: () => void;
  editorial: () => void;
}) {
  const [draft, edit] = useState<Edit>();
  const [selected, select] = useState("");
  const [area, filter] = useState<JobArea | "">("");
  const [query, search] = useState("");
  if (draft)
    return (
      <JobForm
        items={items}
        shown={shown}
        edit={draft}
        status={status}
        tools={tools}
        configure={configure}
        authorize={editorial}
        active={active}
        close={(saved) => {
          if (saved) {
            select(saved.id);
            filter("");
            search("");
          }
          edit(undefined);
        }}
      />
    );
  const visible = items.filter(
    (job) =>
      (!area || job.area === area) &&
      job.name.toLowerCase().includes(query.toLowerCase()),
  );
  const job = visible.find((item) => item.id === selected) ?? visible[0];
  return (
    <div className="ai-jobs">
      {!status.model && (
        <div className="op-toolbar">
          <p>可先设置岗位，接入模型后再启用。</p>
          <button className="op-button op-primary" onClick={connect}>
            接入模型
          </button>
        </div>
      )}
      {!items.length ? (
        <>
          <h3>从哪个栏目开始？</h3>
          <p className="op-help">
            选择模板，按需修改岗位职责和权限。各岗位共用一个模型，稿件按岗位分别保存。
          </p>
          <div>
            {areas.map((area) => {
              const { number, label, name, instruction } = templates[area];
              return (
                <button
                  key={area}
                  className="ai-template"
                  onClick={() => edit({ area })}
                >
                  <span>
                    <b>{number}</b>
                    {label}
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <span className="op-help">{instruction}</span>
                  </span>
                  <span>
                    <Plus size={17} aria-hidden />
                    新建岗位
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="op-filters">
            <SearchBox label="搜索岗位" search={search} initialQuery={query} />
            <select
              aria-label="筛选栏目"
              value={area}
              onChange={(e) => filter(e.target.value as JobArea | "")}
            >
              <option value="">全部栏目</option>
              {areas.map((key) => (
                <option key={key} value={key}>
                  {templates[key].label}
                </option>
              ))}
            </select>
            <button
              className="op-button op-primary"
              onClick={() => edit({ area: area || "news" })}
            >
              <Plus size={16} aria-hidden />
              新建岗位
            </button>
          </div>
          {!job ? (
            <p className="op-empty" role="status">
              没有匹配的岗位，请换个名称或栏目。
            </p>
          ) : (
            <div className="ai-job-board">
              <div className="ai-job-list">
                {visible.map((item) => (
                  <button
                    key={item.id}
                    className="op-item"
                    aria-current={item.id === job.id || undefined}
                    onClick={() => select(item.id)}
                  >
                    <strong>{item.name}</strong>
                    <span className="op-meta">
                      <span>{templates[item.area].label}</span>
                      {item.enabled
                        ? item.dailyAt
                          ? "每天 " + item.dailyAt
                          : "仅手动"
                        : "已暂停"}
                    </span>
                    <ChevronRight size={17} aria-hidden />
                  </button>
                ))}
              </div>
              <select
                className="ai-job-picker"
                aria-label="切换岗位"
                value={job.id}
                onChange={(e) => select(e.target.value)}
              >
                {visible.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.enabled ? "" : "（已暂停）"}
                  </option>
                ))}
              </select>
              <JobDesk
                key={job.id + ":" + job.version}
                job={job}
                status={status}
                tools={tools}
                configure={configure}
                active={active}
                authorize={editorial}
                edit={(resume) => edit({ area: job.area, job, resume })}
              />
            </div>
          )}
        </>
      )}
      <button className="op-link ai-link op-column" onClick={editorial}>
        去采编工作台写稿和送审
        <ChevronRight size={15} aria-hidden />
      </button>
    </div>
  );
}

type DeskProps = Context & {
  job: Job;
  edit: (resume?: boolean) => void;
  authorize: () => void;
};
const hasActiveRun = ({ items }: { items: JobRun[] }) =>
  items.some((run) => run.status === "running");
function JobDesk(props: DeskProps) {
  const { job, edit, status } = props;
  const { data, error } = useResource<{ items: JobRun[] }>(
    jobRunsPath(job.id),
    true,
    hasActiveRun,
  );
  const pause = useAction();
  const area = templates[job.area];
  return (
    <section className="ai-stack">
      <div className="op-toolbar">
        <h3>{job.name}</h3>
        <div className="op-buttons">
          <button
            className="op-link"
            disabled={pause.busy}
            onClick={() => edit()}
          >
            <Pencil size={15} aria-hidden />
            编辑岗位
          </button>
          {job.enabled ? (
            <button
              className="op-button"
              disabled={pause.busy}
              onClick={() => void pause.perform((user) => pauseJob(user, job))}
            >
              <Pause size={15} aria-hidden />
              暂停岗位
            </button>
          ) : (
            status.model && (
              <button
                className="op-button op-primary"
                onClick={() => edit(true)}
              >
                启用岗位
              </button>
            )
          )}
        </div>
      </div>
      {pause.error && (
        <p role="alert" className="op-error">
          {pause.error}
        </p>
      )}
      <div className="op-meta" role="status">
        <span className={job.enabled ? "op-status" : undefined}>
          {job.enabled ? "已启用" : "已暂停"}
        </span>
        {area.label}
        <span>
          <CalendarClock size={15} aria-hidden />
          {job.dailyAt ? "每天 " + job.dailyAt + "（北京时间）" : "仅手动"}
        </span>
        <span>
          今日运行 {job.used} / {job.dailyLimit}
        </span>
      </div>
      <p className="ai-job-instruction">{job.instruction}</p>
      <p className="op-help">
        {job.permissions.length
          ? "读取 · " + job.permissions.map((p) => area[p]).join("、")
          : "不读取栏目数据"}
        {job.skills.length > 0 && "　Skill · " + job.skills.join("、")}
        {job.area === "news" &&
          !job.press &&
          "　站内选题。编辑岗位可改为联网成稿。"}
      </p>
      {data ? (
        <JobTask {...props} runs={data.items} />
      ) : (
        <Pending error={error} />
      )}
    </section>
  );
}

function GenerationWait() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p className="op-help">
      <span role="status">
        正在生成稿件，模型最长等待 {modelGenerationMs / 60_000} 分钟。
      </span>
      <span role="timer">已等待 {seconds} 秒</span>
    </p>
  );
}

export function JobTask({
  job,
  status,
  tools,
  configure,
  active,
  runs,
  authorize,
}: Context & { job: Job; runs: JobRun[]; authorize: () => void }) {
  const [brief, setBrief] = useState<RunBrief>();
  const [asking, setAsking] = useState(false);
  const [latest, setLatest] = useState("");
  const { busy, error, start, setError } = useTaskAction(runs);
  const { reload } = useDesk();
  // A queued POST is acknowledged immediately. Follow its id through GETs,
  // including a run already in progress when the desk reopens.
  const [accepted, setAccepted] = useState<JobRun>();
  const running = runs.find((run) => run.status === "running");
  const pending = running ?? accepted;
  useEffect(() => {
    if (running && !accepted) {
      setAccepted(running);
      setError("");
      return;
    }
    const terminal =
      accepted &&
      runs.find((run) => run.id === accepted.id && run.status !== "running");
    if (!terminal) return;
    setAccepted(undefined);
    if (terminal.status === "done") {
      setBrief(undefined);
      setLatest(terminal.id);
    } else setError(terminal.output);
    reload();
  }, [accepted, running, runs, reload, setError]);
  function generate(request: RunBrief) {
    setAsking(false);
    setBrief(request);
    start<JobRun>(
      [job.id, job.version, request],
      (user, id) => runJob(user, job, request, id),
      (run) => {
        setBrief(undefined);
        setLatest(run.id);
      },
      setAccepted,
    );
  }
  const failed =
    job.press && runs[0]?.version === job.version && runs[0].status === "failed"
      ? runs[0].output
      : "";
  const news = job.area === "news";
  const authorized = !!status.writer?.active;
  const missing = job.skills.filter(
    (name) => !active.some((s) => s.name === name),
  );
  const blocked = !status.model
    ? "请先接入模型。"
    : missing.length
      ? "请在 Skill 库启用 " + missing.join("、") + "，或编辑岗位移除失效技能。"
      : status.used >= status.dailyLimit
        ? "今日全站模型调用已达上限。"
        : job.used >= job.dailyLimit
          ? "今日岗位调用已达上限。"
          : "";
  return (
    <>
      {job.press && (
        <PressUsage
          options={job.press}
          status={status}
          tools={tools}
          configure={configure}
          authorize={authorize}
          detail
          running={!!pending}
        />
      )}
      {pending ? (
        <p className="op-status" role="status">
          {pending.output || "任务执行中，请稍候…"}
        </p>
      ) : (
        job.enabled &&
        (blocked ? (
          <p className="op-held" role="status">
            {blocked}
          </p>
        ) : job.press &&
          pressBudget(job.press, status, tools).cannotStart ? null : (
          <>
            <div className="op-toolbar">
              {busy && !job.press ? (
                <GenerationWait />
              ) : (
                <p className="op-help">
                  {job.press
                    ? "生成前可调整关键词、篇数、篇幅和配图。草稿需人工核验后送审。"
                    : news && authorized
                      ? "每个选题单独存为采编草稿，不会自动发布。"
                      : "每项结果单独存为本岗位的文字草稿。"}
                </p>
              )}
              <button
                className="op-button op-primary"
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() => setAsking(true)}
              >
                <Play size={15} aria-hidden />
                {busy ? "正在执行…" : "运行一次"}
              </button>
            </div>
            {asking && (
              <RunBriefDialog
                job={job}
                status={status}
                tools={tools}
                previous={brief}
                cancel={() => setAsking(false)}
                submit={generate}
              />
            )}
          </>
        ))
      )}
      {!pending && !busy && (error || failed) && (
        <p className="op-error" role="alert">
          {error || "上次运行失败，" + failed}
        </p>
      )}
      <JobDrafts
        key={latest}
        latest={latest}
        job={job}
        runs={runs}
        authorized={authorized}
        authorize={authorize}
      />
    </>
  );
}
