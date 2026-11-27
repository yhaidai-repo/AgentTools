import { z } from "zod";
import { reportRunBug } from "../bugs/reportRunBug";
import { evidenceInput } from "../evidence/evidenceInput";
import type { Action } from "../models/Action";
import type { ReportBugInput } from "../models/ReportBugInput";
import type { ReportedBug } from "../models/ReportedBug";
import type { RunBugInput } from "../models/RunBugInput";

const titleInput = z.string().trim().min(1).max(240);

const runInput = z.object({
  title: titleInput.describe("What is wrong, in one line, as a bug title"),
  descriptionMd: z.string().trim().min(1).describe("The repro in Markdown: steps as run, expected vs actual, where it was seen, the evidence and the recording when there are any"),
  evidence: evidenceInput,
  priority: z.number().int().min(1).max(4).optional().describe("1 = blocks the feature … 4 = cosmetic"),
  parent: z.string().optional().describe("The PBI the bug was found on (id or link); left out, the PBI of your task"),
});

// The one way a bug is reported (user decisions 2026-10-09, 2026-11-11): Management agents, flow agents, MCP chats and the autotest
// agent all come here. It creates a PowerLoom work item of type Bug under the PBI, linked to the reporting task, its run, the flow
// execution and the pull request when known, and publishes the New bug event for the flows. It queues no Management task.
// A report a run's agent makes is also held to the run's rules (reportRunBug).
export const reportBugAction: Action<ReportBugInput | RunBugInput, ReportedBug | { text: string }> = {
  name: "bug.report",
  description: "Report a bug of a PBI found after design: parent (Azure DevOps or PowerLoom link, #id or id), title, description in Markdown (steps, expected, actual). Creates a bug in PowerLoom (a work item of type Bug under that PBI, linked to the PBI, to your task and run, to the flow execution and to the pull request when known) and publishes the New bug event (ado.newBug, one event per parent PBI, the parent's bugs not handed over yet in the same event) for the flows whose trigger is ado.newBug; if no flow listens, nothing else happens and no Management task is queued. Pass taskId when reporting from a task: a bug found by a task of a flow execution is linked to that execution and publishes no event, because the flow handles it through its calls. Ask the user for the steps, the expected and the actual result when they haven't given them; show the title and description before calling.",
  input: z.object({
    parent: z.string().trim().min(1).describe("The PBI the bug belongs to: its Azure DevOps or PowerLoom link, #id or id"),
    title: titleInput.describe("The bug's title"),
    descriptionMd: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The steps, the expected and the actual result, in Markdown"),
    priority: z.number().int().min(1).max(5).default(2).describe("Priority, 1 to 5 (default 2)"),
    taskId: z.string().trim().min(1).nullable().default(null).describe("The id of the task you are working on, if any: the bug is linked to it, to its run and, for a review task, to the pull request. A bug found by a task of a flow execution is that execution's: the flow handles it through its calls, so no event is published"),
  }),
  inRun: {
    description: "Report a bug you found: a failure you proved (steps as run, expected vs actual, with evidence from what this run read), not a problem of the plan, the data or the environment (that is a finding or a question). It becomes a PowerLoom bug under the PBI, linked to your task and run, and publishes the New bug event for the flows; no Management task is made. One call per distinct failure. Answers with the bug's id to cite in your result or report.",
    input: runInput,
  },
  // A continued run counts its earlier reports again; the same report answers with the bug it made.
  replayOnResume: true,
  async run(context, input) {
    return context.callingRun ? reportRunBug(context, context.callingRun, input as RunBugInput) : context.powerloom.reportBug(input as ReportBugInput, context.actor);
  },
};
