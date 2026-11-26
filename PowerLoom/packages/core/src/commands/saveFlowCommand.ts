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
  definition: flowDefinitionSchema.describe("The flow's agent nodes and the calls between them, with the loops' limits; for an orchestrated flow, its kind, its entry node and each edge's limits"),
  approval: z.enum(APPROVAL_MODES).nullable().default(null).describe("Whether a person approves before the next step, in every execution of the flow: ask (a new flow's default) or auto. Left out, the flow keeps its own. Ask the user which one"),
  description: z.string().trim().max(200).nullable().default(null).describe("The flow's one-line purpose, shown on the Flows list (at most 200 characters). Left out, the flow keeps its own; an empty text takes it away"),
  trigger: z.enum([...FLOW_TRIGGERS, "none"]).nullable().default(null).describe("The sync event that starts the flow, one execution per event; `none` takes it away (a flow started by hand only), left out the flow keeps its own: ado.newBug (new or reopened bugs, one event per parent PBI, run on the parent with the bugs listed in the start nodes' task body; also a bug reported in PowerLoom with bug_report, unless a flow execution's task found it), ado.newPbi (the one trigger for new work: fires once per PBI as it comes into PowerLoom's scope, through a new ADO Task assigned to the user, a mail import or a new PBI; run on the PBI; a PBI that fired does not fire again for its next Task; a PBI created in PowerLoom never fires it), mail.new (a mail in a connected mailbox that matches this flow's `triggerFilter`; one event per mail and flow; each runs on a new task whose instruction is the mail's subject, with the mail attached as .eml plus its attachments, so the first agent must handle a task kind that needs no PBI), vault.newDraft (a draft the draft scan, every 10 minutes, has not seen before: one event per vault, draft name and capture id (an append to a draft raises none), never repeated; a vault whose folder is missing fails the scan and is not seeded; the first scan of a vault counts the drafts already there as seen, and a draft that already has an unfinished docs task is skipped; each run makes a new docs task naming the draft (a flow that finds one already is left out, so a draft has one docs task at a time), the shape the tech-writer handles, with no PBI, so a tech-writer should start the flow), pr.assigned (a PR newly listed for the user) or pr.newComment (other reviewers commented on a PR the user reviewed: one event per PR and sync, carrying all that sync's new comments with thread, author, file, line and text). The PR events run on a new review task given to the flow's first agent, so a review agent should start the flow. Needs a start node. The syncs always publish these events (an event no flow listens to is only recorded); every flow with the same trigger runs on each event, one paid execution each"),
  triggerFilter: z.object({
    mailbox: z.string().trim().max(40).nullable().optional().describe("The id of the one connected mailbox to read from (Configuration lists them); left out or empty, any mailbox of the vault"),
    sender: z.string().trim().max(254).nullable().optional().describe("An address (name@example.com) or a domain (example.com, also its subdomains); the mail's sender must match"),
    subject: z.string().trim().max(300).nullable().optional().describe("Text the mail's subject must contain, any case"),
    requireDmarcPass: z.boolean().nullable().optional().describe("Also require the receiving server's DMARC verdict `pass` (the From address of a mail can be forged; every mail task shows the verdict). Off by default"),
  }).nullable().default(null).describe("Only for the mail.new trigger, which needs a sender or a subject (a flow starts a paid run per matching mail): when both are set, both must match. Left out the flow keeps its own filter; any other trigger has none"),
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
  description: "Create or change a flow: its agent nodes (agent, task kind, title) and the calls between them (no trigger node on the canvas: the sync event is the `trigger` setting). A required edge means the source's agent must hand off to the target node; an optional edge means it may create the target's task. Calls that form a closed circle are a loop (e.g. develop → review → develop): it needs one way in and its call back must be optional (that agent decides to go another round or stop); overlapping loops are refused. `definition.loops` sets the maximum rounds of a loop (`closingEdge` = that optional call's id, `max` 1 to 20, default 3). `max` counts passes through the loop in total: 3 means the loop runs at most 3 times, so at most 2 hand-backs; in the last round the deciding agent can only hand on to the step after the loop, or stop. That is a fixed flow (`definition.kind` fixed, or left out as in every flow saved before kinds). An orchestrated flow (`definition.kind` orchestrated) is a set of permissions, not an order: only its one entry node (`entry: true`, the Coordinator; no edge may lead into it) starts, and each edge out of it is a worker the Coordinator may call, with `maxCalls` (messages to that worker per Coordinator run in live mode, the start and follow-ups included; tasks for it per flow execution in task mode; 5 when left out) and `mode` (live: a live agent session, the default; task: a task the worker runs while the Coordinator goes on). A node no entry edge reaches never runs, and an orchestrated flow has no loops. `approval` is the flow's own mode for every execution, run by hand or by a trigger: ask (the default: a person approves before the next step, answers questions and, in an orchestrated flow, approves calls to a worker) or auto (nothing needs approval, calls to workers included; a question with a suggested default goes on with it, and one without waits for a person). A flow may name the sync event that starts it (`trigger`, `none` to clear it; left out, the flow keeps its trigger and its approval). A change bumps the flow's version; running executions keep their snapshot. Read it first with flow_get when changing one. Ask the user for whatever they didn't say (name, agents and kinds, what follows what, or for an orchestrated flow its entry and the workers it may call with their limits) and show them the flow before saving.",
  input,
  async run(context, input) {
    return mapOutcome(await context.powerloom.saveFlow({ id: input.id, vault: input.vault, name: input.name, definition: input.definition, trigger: input.trigger, approval: input.approval, description: input.description, triggerFilter: input.triggerFilter }), (flow) => flow);
  },
};
