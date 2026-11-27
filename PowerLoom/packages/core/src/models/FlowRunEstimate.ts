// The estimate shown with a run's task: its own (task_estimate, a task without a PBI) or its PBI's (pbi_estimate), the latest.
export interface FlowRunEstimate {
  of: "task" | "pbi";
  humanHours: number;
  /** Null when the agent gave no agent estimate (a human-only one). */
  agentHours: number | null;
  /** The user's own time; null for an estimate without stages. */
  userHours: number | null;
}
