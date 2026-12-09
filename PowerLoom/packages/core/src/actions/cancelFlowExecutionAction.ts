import { z } from "zod";
import type { Action } from "../models/Action";
import type { FlowExecution } from "../models/FlowExecution";
import { flowExecutionIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

export const cancelFlowExecutionAction: Action<{ id: string; vault: string }, FlowExecution> = {
  name: "flow.cancel",
  description: "Cancel a running flow execution (flow_executions lists them): it is marked cancelled and finished now; the execution's agent tasks still waiting (open or blocked) are cancelled, and every run still working for it (the first agent's, a Coordinator's and its workers', with their live agent sessions) is stopped as task_stop stops it, so its step ends cancelled once the run has kept what it has (a run that does not stop in time is named in the answer's warnings). Confirm with the user first, naming the execution.",
  input: z.object({ id: flowExecutionIdInput, vault: vaultInput }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.cancelFlowExecution(input.id, input.vault), (execution) => execution);
  },
};
