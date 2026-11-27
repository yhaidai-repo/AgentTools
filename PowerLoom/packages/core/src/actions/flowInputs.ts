import { z } from "zod";

// The inputs the flow commands share (PowerLoom Flow phase 1).
export const flowIdInput = z.string().trim().min(1).describe("The flow's id, e.g. FL-001 (flow_list)");
export const flowExecutionIdInput = z.string().trim().min(1).describe("The execution's id, e.g. FX-001 (flow_executions)");

// The scopes task_list and run_list take to show the work of the Flow app: what a flow's executions, or one execution, created and ran.
export const scopeFlowIdInput = flowIdInput.optional().describe("Only the work of this flow's executions: the tasks they created or claimed, and their runs (the id from flow_list, e.g. FL-001)");
export const scopeExecutionIdInput = flowExecutionIdInput.optional().describe("Only the work of this one execution (the id from flow_executions or flow_run, e.g. FX-001), however long ago it started: all its tasks, or all its runs");
