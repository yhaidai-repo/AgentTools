import type { bug, workItem } from "@powerloom/db";

// A Backlog row: the PBI columns the lists show (not its texts, skills or pages) plus how many of its questions and human tasks wait for the user.
// openForYou: open items of the user that hold the agents back; findingsToReview: open findings, which don't.
// bugSource: set when the row is a bug of its parent.
// flowExecutions: the flow executions that have tasks on the PBI (Management shows them, its pipeline ignores them).
// changedAt: its latest change, in Azure DevOps or in PowerLoom (user decision 2026-10-18: both count).
export type BacklogRow = Pick<typeof workItem.$inferSelect, "adoId" | "parentId" | "title" | "type" | "source" | "adoState" | "pipelineStatus" | "iterationPath" | "assignedTo" | "priority"> & {
  openForYou: number;
  findingsToReview: number;
  flowExecutions: string[];
  bugSource: (typeof bug.$inferSelect)["source"] | null;
  changedAt: Date;
};
