import type { ExecutionView } from "@/lib/views";
import type { FlowExecutionList } from "./FlowExecutionList";

/** One frame of the Executions canvas: the flow's executions and the one it shows. */
export interface ExecutionFrameView {
  list: FlowExecutionList;
  view: ExecutionView;
  /** True while the pager fetches the execution it moves to. */
  busy: boolean;
}
