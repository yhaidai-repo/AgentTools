import type { ApprovalMode } from "./ApprovalMode";
import type { Flow } from "./Flow";
import type { FlowExecution } from "./FlowExecution";
import type { FlowPosition } from "./FlowPosition";
import type { FlowSaveInput } from "./FlowSaveInput";
import type { FlowTarget } from "./FlowTarget";
import type { Outcome } from "./Outcome";

// The flow changes (PowerLoom Flow phase 1): PowerLoom validates the definition (also against the agents' handles),
// keeps the version and records executions; its engine creates their tasks (phase 2) and the answers carry the steps.
export interface FlowWorkPort {
  // Creates or changes a flow (a change bumps its version); the flow as saved.
  saveFlow(input: FlowSaveInput): Promise<Outcome<Flow>>;
  // Deletes a flow and its finished executions; refused while one runs. The deleted flow's name.
  deleteFlow(id: string): Promise<Outcome<string>>;
  // Places the flow's group on the workspace canvas; the version stays. The flow's id, version and position.
  moveFlow(id: string, position: FlowPosition): Promise<Outcome<{ id: string; version: number; position: FlowPosition }>>;
  // Starts an execution of the flow for a PBI or a task of its vault, with the run's approval mode (ask when left out); the
  // execution with its first tasks created.
  runFlow(id: string, vault: string, target: FlowTarget, approval?: ApprovalMode): Promise<Outcome<FlowExecution>>;
  // Cancels a running execution; the execution as it is now.
  cancelFlowExecution(id: string): Promise<Outcome<FlowExecution>>;
}
