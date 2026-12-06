/** What an execution's label is made of: the PBI it runs for, and what names its task when there is no PBI. */
export interface ExecutionLabelSource {
  pbiId: number | null;
  /** The PBI's title; null when the PBI is not in PowerLoom. */
  pbiTitle: string | null;
  /** The task's title, or what a page shows in its place when the task is gone or deleted. */
  taskLabel: string;
}
