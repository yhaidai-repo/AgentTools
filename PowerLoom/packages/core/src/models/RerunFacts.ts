import type { localItem } from "@powerloom/db";

type ItemRow = typeof localItem.$inferSelect;

// What the Re-run rule reads of a task: a listed row carries just these, a full task row carries more.
export type RerunFacts = Pick<ItemRow, "assignee" | "kind" | "status" | "attempts" | "heldBy" | "flowExecutionId" | "data"> & { inFinishedExecution?: boolean };
