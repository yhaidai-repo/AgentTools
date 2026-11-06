// What a flow runs for: a PBI of the vault (it needs Azure DevOps), one of its open agent tasks, or a new task made for the
// run. A task goes directly to the flow's first agent and becomes that node's task.
export type FlowTarget =
  | { kind: "pbi"; pbiId: number }
  | { kind: "task"; itemId: string }
  | { kind: "new-task"; title: string; description: string; acceptanceCriteria: string };
