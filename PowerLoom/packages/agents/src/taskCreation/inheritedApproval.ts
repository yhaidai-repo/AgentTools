import type { TaskCommitContext } from "./models/TaskCommitContext";

// What an Auto run creates runs on Auto too, or it would wait where its creator would not. A flow node's own run config replaces this
// one when PowerLoom places the task.
export function inheritedApproval(context: Pick<TaskCommitContext, "approval">): { runConfig?: { approval: "auto" } } {
  return context.approval === "auto" ? { runConfig: { approval: "auto" } } : {};
}
