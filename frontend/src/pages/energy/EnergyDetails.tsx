import { useState } from "react";
import { ArrowRight, Check, FolderClosed, Pencil, Plus } from "lucide-react";
import { Link, useSite } from "../../App";
import {
  amount,
  daily,
  dateAt,
  number,
  totals,
  newId,
  type ConsoleState,
  type Project,
} from "./energyData";
import { Dialog, ProjectSelect, Title } from "./ConsoleUI";

const metrics = [
  ["tokens", "Token 用量"],
  ["cents", "消费金额"],
  ["requests", "请求次数"],
] as const;
type Metric = (typeof metrics)[number][0];
const format = (key: Metric, value: number) =>
  key === "cents" ? "¥" + amount(value) : number(value);

export function UsageDetail({
  store,
  initialProject,
}: {
  store: ConsoleState;
  initialProject: string;
}) {
  const [range, setRange] = useState(7);
  const [project, setProject] = useState(initialProject);
  const [metric, setMetric] = useState<Metric>("tokens");
  const [hover, setHover] = useState<number | null>(null);
  const rows = daily(
    store.history.filter((r) => !project || project === r.project),
    range,
    Date.now(),
  );
  const summary = totals(rows);
  const peak = Math.max(1, ...rows.map((d) => d[metric]));
  const current = rows[hover ?? rows.length - 1] || rows.at(-1)!;
  const label = metrics.find(([v]) => v === metric)![1];
  return (
    <>
      <Title>用量信息</Title>
      <div className="ec-toolbar">
        <div className="ec-segment" role="group" aria-label="时间范围">
          {[7, 14, 30].map((n) => (
            <button
              key={n}
              aria-pressed={range === n}
              onClick={() => {
                setRange(n);
                setHover(null);
              }}
            >
              近 {n} 天
            </button>
          ))}
        </div>
        <ProjectSelect
          all
          projects={store.state.projects}
          project={project}
          setProject={setProject}
        />
      </div>
      <section className="ec-detail" aria-label="用量趋势">
        <div className="ec-metric-tabs" role="group" aria-label="图表指标">
          {metrics.map(([key, title]) => (
            <button
              key={key}
              aria-pressed={metric === key}
              onClick={() => setMetric(key)}
            >
              <span>{title}</span>
              <b>{format(key, summary[key])}</b>
            </button>
          ))}
        </div>
        <div className="ec-plot-key">
          <span>{dateAt(current.at)}</span>
          <b>
            {format(metric, current[metric])}
            {metric === "tokens" ? " Tokens" : metric === "requests" ? " 次" : ""}
          </b>
        </div>
        <div className="ec-plot" onMouseLeave={() => setHover(null)}>
          {rows.map((d, i) => {
            const desc =
              dateAt(d.at) + " " + label + " " + format(metric, d[metric]);
            return (
              <button
                key={d.at}
                aria-label={desc}
                aria-pressed={d === current}
                onClick={() => setHover(i)}
                onFocus={() => setHover(i)}
                onMouseEnter={() => setHover(i)}
              >
                <span
                  style={{
                    height:
                      Math.max(d[metric] ? 1.5 : 0, (100 * d[metric]) / peak) +
                      "%",
                  }}
                />
              </button>
            );
          })}
        </div>
        <div className="ec-plot-labels">
          <span>{dateAt(rows[0].at)}</span>
          <span>{dateAt(rows.at(-1)!.at)}</span>
        </div>
      </section>
      <div className="ec-section-line">
        <h2>每日用量</h2>
        <Link className="ec-link" to="/compute/bills">
          查看账单 <ArrowRight size={15} />
        </Link>
      </div>
      <div className="ec-table-shell">
        <table className="ec-table numbers" aria-label="每日用量">
          <thead>
            <tr>
              <th>日期</th>
              <th>Tokens</th>
              <th>请求次数</th>
              <th>消费金额</th>
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((d) => (
              <tr key={d.at}>
                <td>{dateAt(d.at)}</td>
                <td>{number(d.tokens)}</td>
                <td>{number(d.requests)}</td>
                <td>¥{amount(d.cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Projects({ store }: { store: ConsoleState }) {
  const [editor, setEditor] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const { state, change, tell } = store;
  function edit(project: Project) {
    setEditor(project);
    setError("");
  }
  return (
    <>
      <Title
        actions={
          <button
            className="ec-button primary"
            onClick={() => edit({ id: "", name: "" })}
          >
            <Plus size={17} />
            新建项目
          </button>
        }
      >
        项目
      </Title>
      <div className="ec-projects">
        {state.projects.map((p) => {
          const count = state.keys.filter((k) => k.project === p.id).length;
          const usage = totals(
            daily(
              store.history.filter((row) => row.project === p.id),
              7,
              Date.now(),
            ),
          );
          return (
            <section key={p.id}>
              <div className="ec-section-line">
                <FolderClosed size={21} />
                <h2>{p.name}</h2>
                <button
                  className="ec-icon"
                  title="重命名"
                  aria-label={"重命名 " + p.name}
                  onClick={() => edit(p)}
                >
                  <Pencil />
                </button>
              </div>
              <div>
                <span>近 7 天消费</span>
                <strong>¥{amount(usage.cents)}</strong>
              </div>
              <div>
                <span>近 7 天用量</span>
                <strong>{number(usage.tokens)} Tokens</strong>
              </div>
              <div>
                <Link className="ec-link" to={"/compute/keys/" + p.id}>
                  {count} 个 API Key <ArrowRight size={15} />
                </Link>
                <Link className="ec-link" to={"/compute/usage/" + p.id}>
                  用量明细 <ArrowRight size={15} />
                </Link>
              </div>
            </section>
          );
        })}
      </div>
      {editor && (
        <Dialog
          title={editor.id ? "重命名项目" : "新建项目"}
          close={() => setEditor(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = editor.name.trim();
              if (!name) {
                setError("请填写项目名称。");
                return;
              }
              if (
                state.projects.some(
                  (p) => p.name === name && p.id !== editor.id,
                )
              ) {
                setError("此名称已被使用。");
                return;
              }
              change({
                projects: editor.id
                  ? state.projects.map((p) =>
                      p.id === editor.id ? { ...editor, name } : p,
                    )
                  : [...state.projects, { id: newId(), name }],
              });
              tell(editor.id ? "项目名称已更新" : "已创建演示项目");
              setEditor(null);
            }}
          >
            <label className="ec-label">
              项目名称
              <input
                className="ec-input"
                autoFocus
                required
                value={editor.name}
                placeholder="例如，个人开发"
                maxLength={24}
                onChange={(e) => {
                  setEditor({ ...editor, name: e.target.value });
                  setError("");
                }}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <footer>
              <button
                className="ec-button"
                type="button"
                onClick={() => setEditor(null)}
              >
                取消
              </button>
              <button className="ec-button primary" type="submit">
                {editor.id ? "保存" : "创建项目"}
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </>
  );
}

export function Recharge({ store }: { store: ConsoleState }) {
  const { go } = useSite();
  const [value, setValue] = useState("100");
  const [error, setError] = useState(false);
  const cents = Math.round(Number(value) * 100);
  const valid = /^\d{1,6}(\.\d{1,2})?$/.test(value) && cents > 0;
  const { state, balance, change, tell } = store;
  return (
    <>
      <Title
        actions={
          <Link className="ec-link" to="/compute/bills">
            查看账单 <ArrowRight size={16} />
          </Link>
        }
      >
        充值
      </Title>
      <form
        className="ec-recharge"
        id="recharge"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) {
            setError(true);
            return;
          }
          change({
            credits: [{ at: Date.now(), amount: cents }, ...state.credits],
          });
          tell("模拟充值 ¥" + amount(cents) + "，未发生真实扣款");
          go("/compute");
        }}
      >
        <div className="ec-balance">
          <span>当前可用余额</span>
          <strong>¥{amount(balance)}</strong>
        </div>
        <h2>选择充值金额</h2>
        <div className="ec-presets">
          {[30, 50, 100, 200, 500, 1000].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={Number(value) === n}
              onClick={() => {
                setValue(String(n));
                setError(false);
              }}
            >
              ¥ {n}
              {Number(value) === n && <Check size={16} />}
            </button>
          ))}
        </div>
        <label className="ec-label">
          自定义金额（元）
          <input
            value={value}
            inputMode="decimal"
            className="ec-input"
            maxLength={9}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
          />
        </label>
        {error && (
          <p role="alert">请输入大于零的金额，整数部分至多六位，保留到分。</p>
        )}
        <div id="coupons" className="ec-recap">
          <div>
            充值后余额
            <strong>{valid ? "¥" + amount(balance + cents) : "—"}</strong>
          </div>
        </div>
        <p className="ec-note">
          仅更新本机的演示余额和账单，不会扣款。
        </p>
        <button className="ec-button primary" type="submit">
          模拟充值{valid ? " ¥" + amount(cents) : ""}
        </button>
      </form>
    </>
  );
}

export function Bills({ store }: { store: ConsoleState }) {
  const [filter, setFilter] = useState("全部");
  const { balance, state, history } = store;
  const rows = [
    ...state.credits.map((p) => ({
      at: p.at,
      cents: p.amount,
      type: "充值",
      desc: "演示充值",
    })),
    ...daily(history, 30, state.started).map((d) => ({
      at: d.at,
      cents: -d.cents,
      type: "消费",
      desc: number(d.tokens) + " Tokens",
    })),
  ].sort((a, b) => b.at - a.at);
  let cursor = balance;
  const data = rows
    .map((row) => {
      const result = { ...row, balance: cursor };
      cursor -= row.cents;
      return result;
    })
    .filter((row) => filter === "全部" || row.type === filter);
  return (
    <>
      <Title
        actions={
          <Link className="ec-button primary" to="/compute/recharge">
            充值
          </Link>
        }
      >
        账单
      </Title>
      <div className="ec-toolbar">
        <div className="ec-segment" role="group" aria-label="账单类型">
          {["全部", "充值", "消费"].map((t) => (
            <button
              aria-pressed={t === filter}
              key={t}
              onClick={() => setFilter(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <span>
          可用余额　<strong>¥{amount(balance)}</strong>
        </span>
      </div>
      <div className="ec-table-shell">
        <table className="ec-table numbers ec-ledger" aria-label="账单明细">
          <thead>
            <tr>
              <th>日期</th>
              <th>类型</th>
              <th>说明</th>
              <th>收支金额</th>
              <th>账户余额</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={d.at + "-" + i}>
                <td title={dateAt(d.at, true)}>{dateAt(d.at)}</td>
                <td>{d.type}</td>
                <td>{d.desc}</td>
                <td className={d.cents > 0 ? "in" : ""}>
                  {d.cents > 0 ? "+" : "−"}¥{amount(Math.abs(d.cents))}
                </td>
                <td>¥{amount(d.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
