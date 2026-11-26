import { z } from "zod";
import type { Command } from "../models/Command";
import type { ReviewFixTask } from "../models/ReviewFixTask";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// One task for all of a review's open comments (user decision 2026-11-14) and the open work items they link (user decision 2026-11-24): the review page's "Fix all in a task" and review_createFixTask,
// made by the user and never by itself. PowerLoom's API makes it (the note, the PR's source branch, the PBI, and one task per review at a
// time are decided there): a fix task on the PR's PBI whose note names the branch and the comment ids; the run's <fix-task> block lists each comment in full.
export const createReviewFixTaskCommand: Command<{ prId: number; vault: string }, ReviewFixTask> = {
  name: "review.createFixTask",
  description: "Create one fix task for all of a review's open comments (open or answered; withdrawn, fixed and outdated ones are left out) and the open work items (task, bug or PBI) the pull request's comments link (closed and finished ones are left out). Comments and work items an open fix task already has are left out too. The task belongs to the PR's linked PBI and works on the PR's source branch in a worktree: it fixes the listed comments and work items, commits locally and never pushes, and its result says for each one whether it was fixed and why. Its note names the branch and the ids (a work item is WI-<id>); the run's <fix-task> block lists each comment in full (id, file and line, the issue and the person's answer) and each work item (type, title, description and repro steps). Show the user what it will list (review_get: allComments and linkedWorkItems) and ask before creating it; answer the comments first, because the person's answers decide what the task does. A task takes the comments, in file and line order, then the work items, while they fit about 60,000 characters; the rest stay open with no task, the result's leftOut names them, and the next review_createFixTask call takes them.",
  input: z.object({
    prId: z.number().int().positive().describe("The pull request's id, as review_list gives it"),
    vault: vaultInput,
  }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.createReviewFixTask(input.vault, input.prId), (task): ReviewFixTask => task);
  },
};
