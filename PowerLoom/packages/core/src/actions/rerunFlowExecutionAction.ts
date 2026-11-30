import { z } from "zod";
import type { Action } from "../models/Action";
import type { FlowExecution } from "../models/FlowExecution";
import { flowExecutionIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowExecutionIdInput,
  vault: vaultInput,
  nodeIds: z.array(z.string().trim().min(1)).optional().describe("Only for a done execution: the ids of the steps to continue (the nodeId of its steps, flow_execution). A running, failed or cancelled execution reopens its stopped steps itself and takes none"),
  startOver: z.boolean().optional().describe("true: the reopened steps are re-run from scratch; false or left out: each continues its last conversation when that run didn't succeed. Ask the user which"),
});

type RerunFlowExecutionInput = z.infer<typeof input>;

export const rerunFlowExecutionAction: Action<RerunFlowExecutionInput, FlowExecution> = {
  name: "flow.rerun",
  description: "Continue a flow execution (the page's Continue button; the tool is still named flow_rerun): a failed or cancelled one reopens its cancelled, failed and blocked steps (its done steps stay done), a done one reopens exactly the steps named in nodeIds (refused when none), and a running one with no run in progress reopens its blocked steps (a stopped, aborted or partial run) and nothing else; it is refused while a run is in progress and when no step is stopped, and a step that waits for a person's open question or task is left to that item. An execution that was re-run (flow_startOver) is refused (use its successor), and so is one whose PBI or task has another active execution (named in the answer). The execution goes back to running and the engine carries on from there. This starts paid agent runs at once for the reopened steps. Ask the user first: show which steps will continue and that it costs agent runs, and whether the reopened steps continue their last conversation or begin fresh (startOver: true).",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.rerunFlowExecution(input.id, input.vault, input.nodeIds ?? [], input.startOver ?? false), (execution) => execution);
  },
};
