// What bug.report takes: the parent PBI as a link or id, and the bug in the reporter's words.
export interface ReportBugInput {
  parent: string;
  title: string;
  descriptionMd: string | null;
  /** Null: PowerLoom's default. */
  priority: number | null;
  /** The task of the run that found the bug; a task of a flow execution means the flow handles the bug. */
  taskId?: string | null;
}
