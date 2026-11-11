import { FLOW_TRIGGERS } from "@powerloom/db/src/models/FlowTrigger";
import { z } from "zod";
import { APPROVAL_MODES } from "../models/ApprovalMode";
import type { Command } from "../models/Command";
import type { Flow } from "../models/Flow";
import { flowDefinitionProblems, flowDefinitionSchema } from "../models/FlowDefinition";
import { flowIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

const input = z.object({
  id: flowIdInput.nullable().default(null).describe("The flow to change (flow_list); null for a new one"),
  vault: vaultInput,
  name: z.string().trim().min(1).max(120).describe("The flow's name, unique in the vault"),
  definition: flowDefinitionSchema,
  approval: z.enum(APPROVAL_MODES).nullable().default(null).describe("Whether a person approves before the next step, in every execution of the flow: ask (a new flow's default) or auto. Left out, the flow keeps its own. Ask the user which one"),
  trigger: z.enum([...FLOW_TRIGGERS, "none"]).nullable().default(null).describe("The sync event that starts the flow, one execution per event; `none` takes it away (a flow started by hand only), left out the flow keeps its own: ado.newBug (new or reopened bugs, one event per parent PBI, run on the parent with the bugs listed in the start nodes' task body), ado.newPbi (a new PBI from the mail import or the sync, assigned or not, run on it), ado.newTask (a new ADO Task in the sync's scope, run on its parent PBI; its title and description go to the start nodes), pr.assigned (a PR newly listed for the user) or pr.newComment (other reviewers commented on a PR the user reviewed). The PR events run on a new review task given to the flow's first agent, so a review agent should start the flow. Needs a start node. Fires only in a vault whose ADO or pull request sync Flow handles (sync_saveHandlers); every flow with the same trigger runs on each event"),
}).superRefine((value, context) => {
  for (const message of flowDefinitionProblems(value.definition, value.trigger === "none" ? null : value.trigger)) {
    context.addIssue({ code: "custom", message, path: ["trigger"] });
  }
});

type SaveFlowInput = z.infer<typeof input>;

// The Flow app's Save: PowerLoom checks the definition (also that each node's kind is one its agent handles) and bumps
// the version of a changed flow; executions already running keep the definition they started with.
export const saveFlowCommand: Command<SaveFlowInput, Flow> = {
  name: "flow.save",
  description: "Create or change a flow: its agent nodes (agent, task kind, title) and the calls between them (no trigger node on the canvas: the sync event is the `trigger` setting). A required edge means the source's agent must hand off to the target node; an optional edge means it may create the target's task. Calls that form a closed circle are a loop (e.g. develop → review → develop): it needs one way in and its call back must be optional (that agent decides to go another round or stop); overlapping loops are refused. `definition.loops` sets the maximum rounds of a loop (`closingEdge` = that optional call's id, `max` 1 to 20, default 3). `max` counts passes through the loop in total: 3 means the loop runs at most 3 times, so at most 2 hand-backs; in the last round the deciding agent can only hand on to the step after the loop, or stop. `approval` is the flow's own mode for every execution, run by hand or by a trigger: ask (a person approves before the next step, the default) or auto. A flow may name the sync event that starts it (`trigger`, `none` to clear it; left out, the flow keeps its trigger and its approval). A change bumps the flow's version; running executions keep their snapshot. Read it first with flow_get when changing one. Ask the user for whatever they didn't say (name, agents and kinds, what follows what) and show them the flow before saving.",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.saveFlow({ id: input.id, vault: input.vault, name: input.name, definition: input.definition, trigger: input.trigger, approval: input.approval }), (flow) => flow);
  },
};
