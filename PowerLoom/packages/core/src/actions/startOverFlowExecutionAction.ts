import { z } from "zod";
import type { Action } from "../models/Action";
import type { FlowExecution } from "../models/FlowExecution";
import { flowExecutionIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowExecutionIdInput,
  vault: vaultInput,
  cancelRunning: z.boolean().optional().describe("true to confirm that a running execution is cancelled first (refused without it); the user must have agreed"),
});

type StartOverFlowExecutionInput = z.infer<typeof input>;

export const startOverFlowExecutionAction: Action<StartOverFlowExecutionInput, FlowExecution> = {
  name: "flow.startOver",
  description: "Re-run a flow execution from the start, in any state (the page's Re-run button; the tool is still named flow_startOver): a new execution on the same target and the flow as it is now (its current version and approval), the answer. The target task is copied (title, description, PBI, repos), the copy linked as re-run from the old execution (startedOverFrom) and given to the flow's first agent; an older execution that ran for a PBI gets a new first task on that PBI. A running execution is cancelled first, which needs cancelRunning true; an execution already re-run is refused (use its successor, startedOverFrom of the new one names it), and so is one whose PBI or task has another active execution (named in the answer). The answer lists warnings when the runner did not stop a running step. This starts paid agent runs at once. Ask the user first: name the execution, say that the whole flow runs again and costs agent runs, and, for a running one, that it is cancelled. To pick up where the stopped steps left off instead, use flow_rerun (Continue).",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.startOverFlowExecution(input.id, input.vault, input.cancelRunning ?? false), (execution) => execution);
  },
};
