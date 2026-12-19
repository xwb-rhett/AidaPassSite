import { useRef, useState } from "react";
import type { Run } from "../../../shared/api/ai";
import { useDesk } from "../desk";

export function useAction() {
  const { userId, reload } = useDesk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function perform<T>(
    send: (userId: string) => Promise<T>,
    success?: (value: T) => void,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await send(userId);
      success?.(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  }
  return { busy, error, setError, perform };
}

// Keep a lost response from turning a retry into another billable request.
type Result = Pick<Run, "id" | "status" | "output">;
export function useTaskAction(runs: Result[]) {
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const { perform, setError, busy, error } = useAction();
  function start<T extends Result>(
    task: unknown,
    send: (user: string, id: string) => Promise<T>,
    done: (run: T) => void,
    queued?: (run: T) => void,
  ) {
    const payload = JSON.stringify(task);
    const id =
      retry.current?.payload === payload &&
      !runs.some(
        (run) => run.id === retry.current?.id && run.status === "failed",
      )
        ? retry.current.id
        : crypto.randomUUID();
    retry.current = { payload, id };
    void perform(
      (user) => send(user, id),
      (run) => {
        if (run.status !== "running" || queued) retry.current = null;
        if (run.status === "running") queued?.(run);
        if (run.status === "failed") setError(run.output);
        if (run.status === "done") done(run);
      },
    );
  }
  return { start, setError, busy, error };
}
