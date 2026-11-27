import { effectNameOf, type Action } from "@powerloom/core";

/** Whether an agent run may call this user action: until A6, only a read that needs no person's yes. */
export function runsInAgentRuns(action: Pick<Action<unknown, unknown>, "effect" | "needsPersonYes">): boolean {
  return effectNameOf(action) === "read" && !action.needsPersonYes;
}
