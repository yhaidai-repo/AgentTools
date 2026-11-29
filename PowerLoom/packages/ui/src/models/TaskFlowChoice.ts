import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";

/** The flow a new task runs in (Flow's New item with a flow chosen). */
export interface TaskFlowChoice {
  name: string;
  /** The flow's approval mode: what the task's runs do, whatever the form says. */
  approval: ApprovalMode;
  /** Where the flow's own settings and Schedule trigger are set: a task for a flow has no approval or schedule of its own. */
  scheduleHref: string;
}
