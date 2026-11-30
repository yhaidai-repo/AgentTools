import type { ExecutionFlowStep } from "./ExecutionFlowStep";

/** One node of the flow connected to its entry, with its agent's purpose, where its edges lead and how far its task has got. */
export interface ExecutionFlowNode {
  id: string;
  title: string;
  agent: string;
  /** The task kind of the node. */
  kind: string;
  /** The agent's description; empty when the agent no longer exists. */
  description: string;
  isEntry: boolean;
  /** The ids of the nodes this node's edges lead to: the order the work is meant to go in. */
  leadsTo: string[];
  /** The node's step; null for the entry, which is the run reading this. */
  step: ExecutionFlowStep | null;
}
