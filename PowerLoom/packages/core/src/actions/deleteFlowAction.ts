import { z } from "zod";
import type { Action } from "../models/Action";
import { flowIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

export const deleteFlowAction: Action<{ id: string; vault: string }, { id: string; name: string }> = {
  name: "flow.delete",
  effect: "destructive",
  description: "Delete a flow, with its agent nodes and calls, and its finished executions; refused while one of them runs (cancel it first with flow_cancel). The tasks and runs those executions made stay in the vault. Confirm with the user first, naming the flow.",
  input: z.object({ id: flowIdInput, vault: vaultInput }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.deleteFlow(input.id, input.vault), (name) => ({ id: input.id, name }));
  },
};
