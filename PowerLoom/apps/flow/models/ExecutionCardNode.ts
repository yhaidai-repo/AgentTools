import type { Node } from "@xyflow/react";
import type { CardTone } from "./CardTone";
import type { AgentNodeData } from "./FlowDefinition";

/** What an agent card on the Executions canvas carries besides the editor's node data: its step's state. */
export type ExecutionCardData = AgentNodeData & {
  tone: CardTone;
  /** How many runs the step has taken so far. */
  runCount: number;
  /** The step's task page; null while the step has no task. */
  taskUrl: string | null;
};

export type ExecutionCardNode = Node<ExecutionCardData, "agent">;
