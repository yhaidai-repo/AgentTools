import type { FlowExecutionStatus, FlowTargetKind } from "@powerloom/db";
import type { TaskBlockTask } from "./TaskBlockTask";

// One execution as the Tasks page's query returns it, with every task it created.
export interface TaskBlockRow {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  targetKind: FlowTargetKind;
  pbiId: number | null;
  itemId: string | null;
  /** The PBI's or the task's title; null when the target is gone. */
  targetTitle: string | null;
  /** The target task was deleted: its title is not read, and the row does not link to it. */
  targetDeleted: boolean;
  /** The execution that started it over; null while none did. */
  startedOverAs: string | null;
  startedAt: Date;
  /** The latest of its start, its end and its tasks' changes (a timestamp the driver may hand back as text). */
  lastChangeAt: Date | string;
  /** A human task of the execution is still open. */
  waitsOnYou: boolean;
  /** The definition the execution started from (core's flowDefinitionSchema parses it). */
  definition: unknown;
  tasks: TaskBlockTask[];
}
