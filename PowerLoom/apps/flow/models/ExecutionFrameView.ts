import type { ExecutionView } from "@/lib/views";
import type { FlowExecutionList } from "./FlowExecutionList";

/** One card of the Executions page: the flow's executions and the one it shows. */
export interface ExecutionFrameView {
  list: FlowExecutionList;
  view: ExecutionView;
  /** True while the older tab fetches the execution it moves to. */
  busy: boolean;
}
