import { z } from "zod";
import type { Action } from "../models/Action";
import type { FlowExecution } from "../models/FlowExecution";
import { readFlowExecutions } from "../flows";
import { flowIdInput } from "./flowInputs";
import { limitInput, vaultInput } from "./inputs";

const input = z.object({
  vault: vaultInput,
  flowId: flowIdInput.nullable().default(null).describe("Only this flow's executions; null for the vault's"),
  limit: limitInput(200, 50),
});

type ListFlowExecutionsInput = z.infer<typeof input>;

export const listFlowExecutionsAction: Action<ListFlowExecutionsInput, FlowExecution[]> = {
  name: "flow.executions",
  effect: "read",
  description: "List a vault's flow executions, newest first: the flow and its version, the target (the task, or the new task made for the run; an older execution may name a PBI), status (running, done, failed, cancelled), when it started and finished, the definition it runs (agent nodes and their calls, with the approval chosen for that run), its steps and its loops (per loop: the round reached, the maximum passes and why it ended). An execution starts when it is run (flow_run) for a task (for a PBI, a new task on that PBI), or by the flow's trigger (a sync event, or its Schedule: a new task named after the flow and the date). Pass an id to flow_execution for its runs and results, or as executionId to task_list or run_list.",
  input,
  async run(context, input) {
    return { ok: true, value: await readFlowExecutions(context.db, input.vault, { flowId: input.flowId, limit: input.limit }) };
  },
};
