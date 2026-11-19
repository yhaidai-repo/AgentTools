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
    z.object({ kind: z.literal("task"), itemId: z.string().trim().min(1).describe("The agent task's id, e.g. GT-001 (task_list); it becomes the task of the flow's first agent, and a done, blocked or cancelled one is reopened for the run") }),
    z.object({ kind: z.literal("new-task"), title: taskFields.title, description: taskFields.description, pbiId: pbiIdInput.optional().describe("The PBI the new task works on, when there is one; its acceptance criteria are the run's"), repos: taskFields.repos, approval: z.enum(APPROVAL_MODES).default("ask").describe("The new task's approval, stored on its run config: ask (a person approves the plan before implementation) or auto. Ask the user which one; ask by default") }),
  ]).describe("What the flow runs for, always a task: an agent task of the vault that no agent is working on and no active execution holds, or a new task made for the run (title, one short instruction as description, an optional PBI, and the repos its agents work in: planning and implementation need one when there is no PBI)"),
});

type RunFlowInput = z.infer<typeof input>;

// Records the execution with the flow's current definition; the engine creates the nodes' tasks from it. A task target is
// the first agent's task.
export const runFlowCommand: Command<RunFlowInput, FlowExecution> = {
  name: "flow.run",
  description: "Run a flow for a task: an agent task of its vault that no agent is working on and no active execution holds: open, blocked, done or cancelled (it is reopened and becomes the task of the flow's first agent) or a new task made for the run (to run a flow for a PBI, make a new task with that PBI): records an execution with the flow as it is now. Approval comes from the flow (its `approval` setting, ask by default; flow_save changes it), for a run by hand or by a trigger alike; a new task's own approval field is stored on the task but does not decide the run. The engine creates only the first nodes' tasks; each agent hands off to the nodes it calls, so no successor task is created for it. A PBI or task has one active execution at a time, across all flows (a task on a PBI counts for the PBI): while one is active the run is refused with its FX id. Confirm with the user first, naming the flow and the target.",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.runFlow(input.id, input.vault, input.target as FlowTarget), (execution) => execution);
  },
};
