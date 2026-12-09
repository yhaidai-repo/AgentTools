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
  // Deletes a flow of the vault and its finished executions; refused while one runs. The deleted flow's name.
  deleteFlow(id: string, vault: string): Promise<Outcome<string>>;
  // Places the group of a flow of the vault on the workspace canvas; the version stays. The flow's id, version and position.
  moveFlow(id: string, vault: string, position: FlowPosition): Promise<Outcome<{ id: string; version: number; position: FlowPosition }>>;
  // Starts an execution of the flow for a PBI or a task of its vault; the execution with its first tasks created.
  runFlow(id: string, vault: string, target: FlowTarget): Promise<Outcome<FlowExecution>>;
  // Cancels a running execution of the vault; the execution as it is now.
  cancelFlowExecution(id: string, vault: string): Promise<Outcome<FlowExecution>>;
  // Runs a failed, cancelled or done execution of the vault again (a done one needs `nodeIds`, the steps to reopen); the execution as it is now.
  rerunFlowExecution(id: string, vault: string, nodeIds: string[], startOver: boolean): Promise<Outcome<FlowExecution>>;
  // Starts an execution over: a new one on the same target and the flow as it is now (a running one is cancelled first when `cancelRunning`); the new execution.
  startOverFlowExecution(id: string, vault: string, cancelRunning: boolean): Promise<Outcome<FlowExecution>>;
}
