import { useEffect, useRef, useState } from "react";
import { KeyRound } from "lucide-react";
import { ApiError } from "../../../shared/api/api";
import { jobsPath, type Job } from "../../../shared/api/aiJobs";
import {
  aiPath,
  grantWriter,
  imageProviders,
  modelPath,
  skillsPath,
  toolsPath,
  type AiStatus,
  type ModelConfig,
  type Skill,
  type ToolConfig,
} from "../../../shared/api/ai";
import { Pending, Toolbar, useResource, When } from "../desk";
import { useVerificationCode, VerificationCode } from "../VerificationCode";
import { Workbench } from "./Workbench";
import { Jobs } from "./Jobs";
import { DraftHost } from "./Drafts";
import { Editor } from "./Skills";
import { ModelConnection } from "./ModelConnection";
import { PressTools } from "./PressTools";
import { useAction } from "./useAction";

const tabs = [
  "模型接入",
  "岗位管理",
  "Skill 库",
  "工作台",
  "采编授权",
] as const;
type Tab = (typeof tabs)[number];

function centerError(error?: Error) {
  if (error instanceof ApiError && error.status === 404)
    return new Error(
      "当前服务器缺少 AI 接口。请更新并重启后端，再到「模型接入」配置 API Key。",
    );
  return error;
}

export function AiCenter() {
  const [tab, select] = useState<Tab>("模型接入");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const panel = useRef<HTMLElement>(null);
  const returnAfterGrant = useRef<Tab | null>(null);
  const { data, error } = useResource<AiStatus>(aiPath, true);
  const settings = useResource<ModelConfig>(modelPath, true);
  const tools = useResource<ToolConfig>(toolsPath, true);
  const library = useResource<{ items: Skill[] }>(skillsPath, true);
  const jobs = useResource<{ items: Job[] }>(jobsPath, true);
  if (!data) return <Pending error={centerError(error)} />;
  const { writer, model, used, dailyLimit } = data;
  const config = settings.data;
  const demo = !!window.__AIDAPASS_DEMO__ || config?.source === "demo";
  const active = library.data?.items.filter((s) => s.active) ?? [];
  function show(next: Tab, message = "") {
    returnAfterGrant.current = null;
    setToolsOpen(false);
    setNotice(message);
    select(next);
    panel.current?.scrollIntoView({ block: "start" });
  }
  function authorize() {
    show("采编授权");
    returnAfterGrant.current = tab;
  }
  return (
    <section ref={panel} className="op-register op-ai">
      <div className="op-tools">
        <Toolbar label="内置 Agent" />
        <div className="op-agent-tabs">
          <div className="op-switch">
            {tabs.map((name) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => show(name)}
              >
                {name === "模型接入" && <KeyRound size={15} aria-hidden />}
                {name === "工作台" ? "采编工作台" : name}
              </button>
            ))}
          </div>
          <p className="op-meta">
            <span>
              {demo ? "本机演示" : model ? "共用模型 " + model : "模型未接入"}
            </span>
            {model && (
              <span>
                全站今日调用 {used} / {dailyLimit}
              </span>
            )}
            {(tab === "工作台" || tab === "采编授权") && (
              <span className={writer?.active ? "op-status" : undefined}>
                {writer?.active ? "采编已授权" : "采编未授权"}
              </span>
            )}
          </p>
        </div>
        {notice && (
          <p className="op-status" role="status">
            {notice}
          </p>
        )}
      </div>
      {tab === "模型接入" && !demo && (
        <div className="op-toolbar ai-connections">
          <div className="ai-results-nav" role="group" aria-label="接入设置">
            <button
              aria-pressed={!toolsOpen}
              onClick={() => setToolsOpen(false)}
            >
              文本模型
            </button>
            <button aria-pressed={toolsOpen} onClick={() => setToolsOpen(true)}>
              采编工具
            </button>
          </div>
          {tools.data && (
            <span className="op-help">
              检索 {tools.data.search ? "已配置" : "未配置"}　生图{" "}
              {tools.data.images
                ? tools.data.imageLimit
                  ? imageProviders[tools.data.imageProvider].model
                  : "已停用"
                : "未配置"}
            </span>
          )}
        </div>
      )}
      {tab === "模型接入" &&
        toolsOpen &&
        !demo &&
        (tools.data ? (
          <PressTools
            key={tools.data.version}
            config={tools.data}
            ready={(saved) =>
              show(
                "岗位管理",
                !saved.images
                  ? "采编工具已保存。请在前线岗位选择「联网成稿」。"
                  : !saved.imageLimit
                    ? "采编工具已保存。每日生图上限为 0，生图已停用。"
                    : "采编工具已保存。需要使用 " +
                      imageProviders[saved.imageProvider].model +
                      " 时，请在前线岗位将配图方式设为「AI 生图」。",
              )
            }
          />
        ) : (
          <Pending error={tools.error} />
        ))}
      {tab === "模型接入" &&
        (!toolsOpen || demo) &&
        (config ? (
          <ModelConnection
            key={config.source + config.version}
            config={config}
            ready={(message) => show("岗位管理", message)}
            disconnected={() => show("模型接入", "已断开模型连接。")}
          />
        ) : (
          <Pending error={centerError(settings.error)} />
        ))}
      {tab === "采编授权" && (
        <Access
          writer={writer}
          ready={() =>
            show(returnAfterGrant.current ?? (model ? "工作台" : "模型接入"))
          }
        />
      )}
      {library.data ? (
        <DraftHost>
          <div hidden={tab !== "岗位管理"}>
            {jobs.data ? (
              <Jobs
                shown={tab === "岗位管理"}
                items={jobs.data.items}
                active={active}
                status={data}
                tools={tools.data}
                configure={() => {
                  show("模型接入");
                  setToolsOpen(true);
                }}
                connect={() => show("模型接入")}
                editorial={() =>
                  writer?.active ? show("工作台") : authorize()
                }
              />
            ) : (
              <Pending error={centerError(jobs.error)} />
            )}
          </div>
          <div hidden={tab !== "Skill 库"}>
            <Editor items={library.data.items} />
          </div>
          <div hidden={tab !== "工作台"}>
            <Workbench
              status={data}
              active={active}
              authorize={authorize}
              connect={() => show("模型接入")}
            />
          </div>
        </DraftHost>
      ) : (
        (tab === "工作台" || tab === "Skill 库" || tab === "岗位管理") && (
          <Pending error={centerError(library.error)} />
        )
      )}
    </section>
  );
}

export function Access({
  writer,
  ready,
}: {
  writer: AiStatus["writer"];
  ready: () => void;
}) {
  const { busy, error, perform } = useAction();
  const control = useVerificationCode();
  const demo = !!window.__AIDAPASS_DEMO__;
  const expired = writer && Date.parse(writer.expiresAt) <= Date.now();
  return (
    <div className="ai-columns">
      <div className="ai-stack">
        <h3>前线采编权限</h3>
        <p>
          授权后，前线岗位的新选题会逐篇存为采编草稿。已有文字草稿可在本岗位的「稿件预览」按批转换。补充来源并确认送审后，稿件才会进入人工审核队列。
        </p>
        {writer && (
          <>
            <dl className="op-terms">
              <dt>授权状态</dt>
              <dd>
                {writer.active
                  ? "有效"
                  : writer.revoked
                    ? "已撤销"
                    : expired
                      ? "已到期"
                      : "已冻结"}
              </dd>
              <dt>到期时间</dt>
              <dd>
                <When value={writer.expiresAt} />
              </dd>
              <dt>客户端 ID</dt>
              <dd>{writer.id}</dd>
            </dl>
            <p className="op-help">
              在「Agent 管理」中查找“内置前线采编”可冻结或撤销授权。
            </p>
          </>
        )}
      </div>
      {writer && !writer.revoked && !expired ? (
        writer.active && (
          <button className="op-button" onClick={ready}>
            返回采编工作台
          </button>
        )
      ) : (
        <form
          className="ai-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const code = control.takeCode();
            void perform((id) => grantWriter(id, form, code), ready);
          }}
        >
          <div className="op-grant">
            <label>
              有效期（天）
              <input
                required
                type="number"
                name="days"
                min={1}
                max={365}
                disabled={busy}
                defaultValue={7}
              />
            </label>
            <label>
              每日送审上限
              <input
                required
                type="number"
                name="dailyLimit"
                min={1}
                max={100}
                disabled={busy}
                defaultValue={3}
              />
            </label>
          </div>
          {!demo && <VerificationCode control={control} busy={busy} />}
          {error && (
            <p role="alert" className="op-error">
              {error}
            </p>
          )}
          <div className="op-buttons">
            <button
              className="op-button op-primary"
              disabled={busy || (!demo && !control.validCode)}
            >
              {busy ? "正在授权…" : writer ? "重新授权" : "授权内置采编"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
