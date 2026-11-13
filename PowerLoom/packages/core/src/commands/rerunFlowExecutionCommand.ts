import { z } from "zod";
import type { Command } from "../models/Command";
import type { FlowExecution } from "../models/FlowExecution";
import { flowExecutionIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowExecutionIdInput,
  vault: vaultInput,
  nodeIds: z.array(z.string().trim().min(1)).optional().describe("Only for a done execution: the ids of the steps to run again (the nodeId of its steps, flow_execution). A failed or cancelled execution reopens its cancelled, failed and blocked steps and takes none"),
  startOver: z.boolean().optional().describe("true: the reopened steps begin fresh; false or left out: each continues its last conversation when that run didn't succeed. Ask the user which"),
});

type RerunFlowExecutionInput = z.infer<typeof input>;

export const rerunFlowExecutionCommand: Command<RerunFlowExecutionInput, FlowExecution> = {
  name: "flow.rerun",
  description: "Run a failed, cancelled or done flow execution again: a failed or cancelled one reopens its cancelled, failed and blocked steps (its done steps stay done), a done one reopens exactly the steps named in nodeIds (refused when none). An execution that was started over is refused (use its successor), and so is one whose PBI or task has another active execution (named in the answer). The execution goes back to running and the engine carries on from there. This starts paid agent runs at once for the reopened steps. Ask the user first: show which steps will run again and that it costs agent runs, and whether the reopened steps continue their last conversation or start over (startOver).",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.rerunFlowExecution(input.id, input.vault, input.nodeIds ?? [], input.startOver ?? false), (execution) => execution);
  },
};
