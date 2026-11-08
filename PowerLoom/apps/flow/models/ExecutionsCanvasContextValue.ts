import type { ExecutionFrameView } from "./ExecutionFrameView";
import type { FlowAgent } from "./FlowAgent";

/** What the Executions canvas hands to its frames and cards. */
export interface ExecutionsCanvasContextValue {
  frames: ReadonlyMap<string, ExecutionFrameView>;
  agents: readonly FlowAgent[];
  /** Every stored agent's id in the config's order: a card's colour is its agent's slot here. */
  agentOrder: readonly string[];
  /** Shows another execution of the flow in its frame. */
  show(flowId: string, executionId: string): void;
}
