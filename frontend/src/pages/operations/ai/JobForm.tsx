import { useEffect, useState } from "react";
import type { Skill } from "../../../shared/api/ai";
import {
  saveJob,
  type Job,
  type JobArea,
  type JobInput,
} from "../../../shared/api/aiJobs";
import { useVerificationCode, VerificationCode } from "../VerificationCode";
import { SkillPicker } from "./Composer";
import {
  defaultPress,
  pressBudget,
  PressFields,
  PressUsage,
  type PressContext,
} from "./PressSettings";
import { useAction } from "./useAction";

const pressInstruction =
  "按选题分别写成完整资讯，向年轻极客解释新变化、应用场景和实际影响，区分已核实的事实与推测。";

export const templates = {
  news: {
    number: "01",
    label: "前线",
    name: "前线选题",
    instruction:
      "梳理近期资讯，推荐三个值得追踪的科技选题，列出每个选题需要核实的事实。",
    catalog: "近期公开资讯",
    metrics: "资讯和分类数量",
  },
  community: {
    number: "02",
    label: "基地",
    name: "社区运营",
    instruction:
      "归纳近期帖子里的玩家兴趣，设计一个适合社区参与的话题，附上开场提问。",
    catalog: "近期公开帖子",
    metrics: "帖子和分类数量",
  },
  gear: {
    number: "03",
    label: "装备",
    name: "装备导购",
    instruction:
      "对比现有装备的使用场景，给出一份选购建议，标出资料里没有提到的参数。",
    catalog: "公开装备目录",
    metrics: "装备和分类数量",
  },
  energy: {
    number: "04",
    label: "能量仓",
    name: "套餐说明",
    instruction:
      "基于演示档位，给新用户写一份选择指南，标明演示性质，不推断真实用量或账单。",
    catalog: "公开演示档位",
    metrics: "演示档位数量",
  },
};
export const areas = Object.keys(templates) as JobArea[];

export type Edit = { area: JobArea; job?: Job; resume?: boolean };
export function JobForm({
  edit: { area, job, resume },
  items,
  shown,
  status,
  tools,
  configure,
  authorize,
  active,
  close,
}: PressContext & {
  edit: Edit;
  items: Job[];
  shown: boolean;
  active: Skill[];
  close: (saved?: Job) => void;
}) {
  const { busy, error, perform } = useAction();
  const control = useVerificationCode();
  // Keep an unfinished draft when visiting the Skill library, never the code.
  useEffect(() => {
    if (!shown) control.takeCode();
  }, [shown]);
  const [name, setName] = useState(job?.name ?? templates[area].name);
  const duplicate = items.some(
    (other) =>
      other.id !== job?.id &&
      other.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const [instruction, setInstruction] = useState(
    job?.instruction ?? templates[area].instruction,
  );
  const [section, setSection] = useState(area);
  const [online, setOnline] = useState(!!job?.press);
  const [options, setOptions] = useState(job?.press ?? defaultPress);
  const press = section === "news" && online;
  const budget = press && pressBudget(options, status, tools);
  const unavailable = budget && budget.unavailable;
  const [skills, setSkills] = useState(job?.skills ?? []);
  const [daily, setDaily] = useState(!!job?.dailyAt);
  const [activate, setEnabled] = useState(
    !!status.model && (resume || (job?.enabled ?? true)),
  );
  const enabled = !!status.model && activate && !unavailable;
  const verify = enabled && !window.__AIDAPASS_DEMO__;
  const missing = skills.filter((n) => !active.some((s) => s.name === n));
  const template = templates[section];
  function choose(next: JobArea) {
    if (!job) {
      if (name === template.name) setName(templates[next].name);
      if (
        instruction === template.instruction ||
        instruction === pressInstruction
      )
        setInstruction(
          next === "news" && online
            ? pressInstruction
            : templates[next].instruction,
        );
    }
    control.takeCode();
    setSection(next);
  }
  return (
    <form
      method="post"
      autoComplete="off"
      className="ai-columns ai-job-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const input: JobInput = {
          name,
          area: section,
          instruction,
          permissions: form.getAll("permission") as JobInput["permissions"],
          skills,
          dailyLimit: Number(form.get("limit")),
          dailyAt: daily ? String(form.get("time")) : null,
          enabled,
          press: press
            ? { ...options, query: options.query.trim() }
            : job?.press
              ? null
              : undefined,
        };
        const code = control.takeCode();
        void perform((user) => saveJob(user, input, job, code), close);
      }}
    >
      <fieldset className="ai-stack" disabled={busy}>
        <h3>{job ? "编辑岗位" : "新建岗位"}</h3>
        <div className="op-grant">
          <label>
            所属栏目
            <select
              value={section}
              onChange={(e) => choose(e.target.value as JobArea)}
            >
              {areas.map((key) => (
                <option key={key} value={key}>
                  {templates[key].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            岗位名称
            <input
              required
              value={name}
              maxLength={32}
              aria-invalid={duplicate}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        </div>
        {job && job.area !== section && (
          <p className="op-help" role="status">
            更改栏目只影响后续运行，历史稿件保留原栏目。请核对岗位职责和读取范围。
            {job.press && "保存后会移除本岗位的联网成稿设置。"}
          </p>
        )}
        {duplicate && (
          <p role="alert" className="op-error">
            已有同名岗位，请更换名称。
          </p>
        )}
        {section === "news" && (
          <label>
            生产方式
            <select
              value={online ? "press" : "topics"}
              onChange={(e) => {
                const next = e.target.value === "press";
                if (
                  instruction === template.instruction ||
                  instruction === pressInstruction
                )
                  setInstruction(
                    next ? pressInstruction : template.instruction,
                  );
                setOnline(next);
                control.takeCode();
              }}
            >
              <option value="topics">站内选题</option>
              <option value="press" disabled={!!window.__AIDAPASS_DEMO__}>
                联网成稿
              </option>
            </select>
          </label>
        )}
        <label>
          岗位职责
          <textarea
            required
            rows={4}
            maxLength={2000}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
          />
        </label>
        {press && <PressFields options={options} change={setOptions} />}
        <fieldset className="ai-pick">
          <legend>允许读取</legend>
          <div className="op-grant">
            {(["catalog", "metrics"] as const).map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  name="permission"
                  value={key}
                  defaultChecked={job?.permissions.includes(key) ?? true}
                />
                {template[key]}
              </label>
            ))}
          </div>
        </fieldset>
        <SkillPicker
          items={active}
          selected={skills}
          set={setSkills}
          busy={busy}
        />
        {missing.length > 0 && (
          <div className="op-error" role="alert">
            未启用的 Skill　{missing.join("、")}
            <button
              type="button"
              className="op-link op-column"
              onClick={() =>
                setSkills(skills.filter((s) => !missing.includes(s)))
              }
            >
              移除失效技能
            </button>
          </div>
        )}
      </fieldset>
      <fieldset className="ai-stack" disabled={busy}>
        <h3>执行计划</h3>
        <div className="op-grant">
          <label>
            运行方式
            <select
              value={daily ? "daily" : "manual"}
              onChange={(e) => setDaily(e.target.value === "daily")}
            >
              <option value="manual">仅手动</option>
              <option value="daily">每天定时</option>
            </select>
          </label>
          {daily && (
            <label>
              北京时间
              <input
                required
                name="time"
                type="time"
                defaultValue={job?.dailyAt ?? "09:00"}
              />
            </label>
          )}
          <label>
            每日上限（次）
            <input
              required
              type="number"
              min={1}
              max={100}
              name="limit"
              defaultValue={
                job?.dailyLimit ?? Math.min(5, status.dailyLimit || 5)
              }
            />
          </label>
        </div>
        {daily && (
          <p className="op-help">
            启用后每天自动运行一次，需要服务器在线。到点后 15
            分钟内尝试执行，逾期不补跑。
          </p>
        )}
        <p className="op-help">
          {status.model
            ? "与其他岗位及前线采编共用 " +
              status.model +
              "，全站每天最多 " +
              status.dailyLimit +
              " 次，北京时间 08:00 重置。"
            : "接入模型前，可先保存暂停的岗位。"}
        </p>
        {press && (
          <PressUsage
            options={options}
            status={status}
            tools={tools}
            configure={configure}
            authorize={authorize}
          />
        )}
        {unavailable && (
          <p className="op-help">可以先保存为暂停，补齐配置和授权后再启用。</p>
        )}
        <div className="ai-pick">
          <label>
            <input
              type="checkbox"
              checked={enabled}
              disabled={!status.model || unavailable}
              onChange={(e) => {
                control.takeCode();
                setEnabled(e.target.checked);
              }}
            />
            保存后启用
          </label>
        </div>
        {verify && <VerificationCode control={control} busy={busy} />}
        <p className="op-help">
          {window.__AIDAPASS_DEMO__
            ? "本机演示只使用模拟模型。"
            : "岗位职责、所选数据和 Skill 会发送给外部模型，可能产生费用。请勿填写个人信息或密钥。"}
          手动和定时运行的结果都会逐篇保存到本岗位的「稿件预览」，不会自动发布。
          {press
            ? "请先人工复核事实、来源和图片许可，再送审。"
            : section === "news" &&
              "开通采编授权后，前线草稿还可配图、补充来源并送审。"}
        </p>
        {error && (
          <p className="op-error" role="alert">
            {error}
          </p>
        )}
        <div className="op-buttons">
          <button type="button" className="op-button" onClick={() => close()}>
            取消
          </button>
          <button
            className="op-button op-primary"
            disabled={
              !name.trim() ||
              duplicate ||
              !instruction.trim() ||
              (press && options.query.trim().length < 2) ||
              !!missing.length ||
              (verify && !control.validCode) ||
              (enabled && !status.model)
            }
          >
            {busy ? "正在保存…" : enabled ? "保存并启用" : "保存为暂停"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
