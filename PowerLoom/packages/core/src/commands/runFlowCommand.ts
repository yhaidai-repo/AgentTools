import { z } from "zod";
import { APPROVAL_MODES } from "../models/ApprovalMode";
import type { Command } from "../models/Command";
import type { FlowExecution } from "../models/FlowExecution";
import type { FlowTarget } from "../models/FlowTarget";
import { flowIdInput } from "./flowInputs";
import { pbiIdInput, vaultInput } from "./inputs";
import { taskFields } from "./taskFields";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowIdInput,
  vault: vaultInput,
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("pbi"), pbiId: pbiIdInput }),
    z.object({ kind: z.literal("task"), itemId: z.string().trim().min(1).describe("The open agent task's id, e.g. GT-001 (task_list); it becomes the task of the flow's first agent") }),
    z.object({ kind: z.literal("new-task"), title: taskFields.title, description: taskFields.description, acceptanceCriteria: taskFields.acceptanceCriteria, repos: taskFields.repos }),
  ]).describe("What the flow runs for: a PBI (the vault needs Azure DevOps), an open agent task of the vault, or a new task made for the run (title, description, acceptance criteria, and the repos its agents work in: planning and implementation need one)"),
  approval: z.enum(APPROVAL_MODES).optional().describe("The run's approval mode, chosen per run for every step: ask (a person approves the plan before what follows starts) or auto (nothing waits for approval). Ask the user which one; ask when left out"),
});

type RunFlowInput = z.infer<typeof input>;

// Records the execution with the flow's current definition; the engine creates the nodes' tasks from it. A task target is
// the first agent's task.
export const runFlowCommand: Command<RunFlowInput, FlowExecution> = {
  name: "flow.run",
  description: "Run a flow for a PBI (only in a vault with Azure DevOps), an open agent task of its vault (it becomes the task of the flow's first agent) or a new task made for the run: records an execution with the flow as it is now and the approval mode chosen for this run. The engine creates only the first nodes' tasks; each agent hands off to the nodes it calls, so no successor task is created for it. Ask the user which approval mode to use (ask by default) and confirm with them first, naming the flow, the target and the mode.",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.runFlow(input.id, input.vault, input.target as FlowTarget, input.approval), (execution) => execution);
  },
};
