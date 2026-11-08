import type { CallState } from "./CallState";
import type { FlowAgent } from "./FlowAgent";

/** One line of a node's Calls list: an agent the node can call and how it calls it now. */
export interface CallRow {
  agent: FlowAgent;
  state: CallState;
}
