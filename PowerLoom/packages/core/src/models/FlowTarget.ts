import type { ApprovalMode } from "./ApprovalMode";

// What a flow runs for: a PBI of the vault (it needs Azure DevOps), one of its open agent tasks, or a new task made for the
// run (with the repos its agents read when it has no PBI). A task goes directly to the flow's first agent and becomes that
// node's task. A new task's `approval` (ask when left out) goes on its run config, which the run reads like any task's.
export type FlowTarget =
  | { kind: "pbi"; pbiId: number }
  | { kind: "task"; itemId: string }
  | { kind: "new-task"; title: string; description: string; acceptanceCriteria: string; repos: string[]; approval?: ApprovalMode };
