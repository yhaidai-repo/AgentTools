import type { ApprovalMode } from "./ApprovalMode";

// What a flow runs for: always a task (plan AB): one of the vault's agent tasks no agent works on (the start reopens it), or a new task made for the run (with
// its optional PBI, and the repos its agents read when it has no PBI). A task goes directly to the flow's first agent and
// becomes that node's task. A new task's `approval` (ask when left out) goes on its run config, which the run reads like
// any task's.
export type FlowTarget =
  | { kind: "task"; itemId: string }
  | { kind: "new-task"; title: string; description: string; pbiId?: number; repos: string[]; approval?: ApprovalMode };
