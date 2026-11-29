/** The flow a new task runs in (Flow's New item with a flow chosen). */
export interface TaskFlowChoice {
  name: string;
  /** Where the flow's own Schedule trigger is set: a task for a flow has no schedule of its own. */
  scheduleHref: string;
}
