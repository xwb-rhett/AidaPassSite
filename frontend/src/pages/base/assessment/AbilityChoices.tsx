export type Mode = "quick" | "full";
export type AbilityAccess = {
  account: {
    source: "site" | "ability";
    email: string;
    verified: boolean;
  } | null;
  enabled: boolean;
  fullEnabled: boolean;
  canStartFull: boolean;
};

export const siteLogin = "/login.html?next=ability";

export function canStart(access: AbilityAccess, mode: Mode) {
  if (mode === "quick") return access.enabled;
  return !!(
    access.fullEnabled &&
    access.account?.verified &&
    access.canStartFull
  );
}

export function answered(
  value: number | { best?: number; worst?: number } | undefined,
) {
  if (typeof value === "number") return true; // -1 is an explicit opt-out.
  return (
    value?.best !== undefined &&
    value.worst !== undefined &&
    value.best !== value.worst
  );
}

export function AbilityChoices({
  access,
  busy,
  consent,
  onConsent,
  onStart,
}: {
  access: AbilityAccess;
  busy: boolean;
  consent: boolean;
  onConsent: (value: boolean) => void;
  onStart: (mode: Mode) => void;
}) {
  const quick = canStart(access, "quick");
  const full = canStart(access, "full");
  return (
    <>
      {(quick || full) && (
        <label className="acf-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => onConsent(event.target.checked)}
          />
          <span>
            我了解结果仅供个人成长参考，同意将答卷保存在服务器。
            {access.account
              ? "账号记录保留至主动删除。"
              : "匿名记录保留 30 天。"}
          </span>
        </label>
      )}
      <div className="acf-intro">
        <section className="acf-choice">
          <h2>10 题 · 快速测试</h2>
          <p>
            {!access.account && "免注册，"}约 2
            分钟。看五维简版画像，选一项适合自己的练习。
          </p>
          {quick ? (
            <button
              disabled={busy || !consent}
              onClick={() => onStart("quick")}
            >
              开始 10 题
            </button>
          ) : (
            <p>快速测试暂未开放。</p>
          )}
        </section>
        <section className="acf-choice">
          <h2>46 题 · 完整测试</h2>
          <p>
            约 20–30 分钟。完成 30 道能力题和 16
            道自述题，了解能力定位、完整画像和练习计划。
          </p>
          {full ? (
            <button disabled={busy || !consent} onClick={() => onStart("full")}>
              开始 46 题
            </button>
          ) : !access.fullEnabled ? (
            <p>完整测试暂未开放。</p>
          ) : !access.account ? (
            <a className="acf-login" href={siteLogin}>
              登录或注册，做 46 题
            </a>
          ) : (
            <p>
              {access.account.verified
                ? "当前账号暂时无法开始完整测试。"
                : "请先验证邮箱，再开始完整测试。"}
            </p>
          )}
        </section>
      </div>
    </>
  );
}

export function SubmissionReview({
  mode,
  count,
  total,
  objectiveCount,
  prediction,
  invalidPrediction,
  onPredict,
}: {
  mode: Mode;
  count: number;
  total: number;
  objectiveCount: number;
  prediction: number | null;
  invalidPrediction: boolean;
  onPredict: (value: number | null) => void;
}) {
  if (mode === "quick")
    return (
      <h2>
        已答 {count} / {total} 题
      </h2>
    );
  return (
    <>
      <h2>提交前自评</h2>
      <label>
        预计客观题答对几道？（共 {objectiveCount} 道）
        <input
          type="number"
          required
          min={0}
          max={objectiveCount}
          value={prediction ?? ""}
          onChange={(e) =>
            onPredict(e.target.value === "" ? null : Number(e.target.value))
          }
        />
      </label>
      <p>这项预估仅用于与你本次客观题的答对率比较。</p>
      {invalidPrediction && (
        <p role="alert">请输入 0 到 {objectiveCount} 之间的整数。</p>
      )}
    </>
  );
}
