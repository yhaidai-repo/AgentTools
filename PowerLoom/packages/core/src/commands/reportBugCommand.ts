import { z } from "zod";
import type { Command } from "../models/Command";
import type { ReportBugInput } from "../models/ReportBugInput";
import type { ReportedBug } from "../models/ReportedBug";

// The one way a bug is reported (user decisions 2026-10-09, 2026-11-11): Management agents, flow agents, MCP chats and the autotest
// agent all come here. It creates a PowerLoom work item of type Bug under the PBI, linked to the reporting task, its run, the flow
// execution and the pull request when known, and publishes the New bug event for the flows. It queues no Management task.
export const reportBugCommand: Command<ReportBugInput, ReportedBug> = {
  name: "bug.report",
  description: "Report a bug of a PBI found after design: parent (Azure DevOps or PowerLoom link, #id or id), title, description in Markdown (steps, expected, actual). Creates a bug in PowerLoom (a work item of type Bug under that PBI, linked to the PBI, to your task and run, to the flow execution and to the pull request when known) and publishes the New bug event (ado.newBug, one event per parent PBI, the parent's bugs not handed over yet in the same event) for the flows whose trigger is ado.newBug; if no flow listens, nothing else happens and no Management task is queued. Pass taskId when reporting from a task: a bug found by a task of a flow execution is linked to that execution and publishes no event, because the flow handles it through its calls. Ask the user for the steps, the expected and the actual result when they haven't given them; show the title and description before calling.",
  input: z.object({
    parent: z.string().trim().min(1).describe("The PBI the bug belongs to: its Azure DevOps or PowerLoom link, #id or id"),
    title: z.string().trim().min(1).max(240).describe("The bug's title"),
    descriptionMd: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The steps, the expected and the actual result, in Markdown"),
    priority: z.number().int().min(1).max(5).default(2).describe("Priority, 1 to 5 (default 2)"),
    taskId: z.string().trim().min(1).nullable().default(null).describe("The id of the task you are working on, if any: the bug is linked to it, to its run and, for a review task, to the pull request. A bug found by a task of a flow execution is that execution's: the flow handles it through its calls, so no event is published"),
  }),
  async run(context, input) {
    return context.powerloom.reportBug(input, context.actor);
  },
};
