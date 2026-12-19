import { readOperation, type Operator } from "../../shared/api/operations";
import { observeProfile } from "../profile/observeProfile";

export function observeOperator(
  userId: string,
  receive: (operator: Operator) => void,
  fail: (error: Error) => void,
) {
  const check = () =>
    readOperation(userId, "/operations/session", receive, fail);
  let cancel = check();
  // Use the same focus, visibility and polling schedule as the profile page.
  // Recheck access only. Do not refresh the list or retarget an open decision.
  const stop = observeProfile(() => {
    cancel();
    cancel = check();
  }, true);
  return () => {
    stop();
    cancel();
  };
}
