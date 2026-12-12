import type { FlowScope } from "./FlowScope";
import type { TaskBucket } from "./TaskBucket";

// The Tasks page filters, read from the URL. pbi: "" any, "none" items without a PBI, or a PBI's id. status: what the
// task waits for (a status pill), "all" for every one.
export interface TaskFilter extends FlowScope {
  kind: string;
  status: TaskBucket | "all";
  pbi: string;
  /** The text the list is searched for by id or title; "" for none. */
  q: string;
  /** A period key (by when the item was created), shared with Agents and Runs. */
  range: string;
  page: number;
  size: number;
}
