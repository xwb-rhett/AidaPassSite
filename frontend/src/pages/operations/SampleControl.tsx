import { useId, useState } from "react";
import { ApiError } from "../../shared/api/api";
import {
  type SampleVisibility,
  sampleVisibilityPath,
  setSampleVisibility,
} from "../../shared/api/operations";
import { useDesk, useResource } from "./desk";

export function SampleControl() {
  const { userId, revision, reload, denied } = useDesk();
  const { data, error } = useResource<SampleVisibility>(sampleVisibilityPath);
  const [saved, setSaved] = useState<SampleVisibility>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{
    revision: number;
    message: string;
  }>();
  const hint = useId();
  // A toolbar refresh can overlap a save. Only show the newer server snapshot.
  const current = data && saved && saved.version > data.version ? saved : data;
  const issue =
    error?.message ||
    (failure && failure.revision === revision && failure.message);

  async function change(enabled: boolean) {
    if (busy || issue || !current) return;
    setBusy(true);
    try {
      setSaved(
        await setSampleVisibility(userId, {
          enabled,
          version: current.version,
        }),
      );
    } catch (err) {
      denied(err as Error);
      setFailure({
        revision,
        message:
          err instanceof ApiError && err.status === 409
            ? "其他管理员已更改设置，请重新加载后核对。"
            : "未能确认保存结果，请重新加载后核对。",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="op-samples">
      <label>
        <input
          type="checkbox"
          aria-describedby={hint}
          checked={current?.enabled ?? false}
          disabled={!current || busy || !!issue}
          onChange={(e) => void change(e.target.checked)}
        />
        含排版样稿
      </label>
      <span id={hint} role="status">
        {busy
          ? "正在保存…"
          : !data && !error
            ? "正在加载…"
            : "首页、前线、基地"}
      </span>
      {issue && (
        <div role="alert" className="op-error">
          {issue}
          <button className="op-link" onClick={reload}>
            重新加载
          </button>
        </div>
      )}
    </div>
  );
}
