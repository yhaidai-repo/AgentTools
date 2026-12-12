import type { localItem } from "@powerloom/db";

// What the Re-run rule reads of a task row: a Tasks list row and a full item both carry it. `data` is read for `forFlow` only;
// `inFinishedExecution` comes from the query that loaded the row (inFinishedExecution()), left out where the row doesn't carry it.
export type RerunnableItem = Pick<typeof localItem.$inferSelect, "kind" | "status" | "assignee" | "flowExecutionId" | "attempts" | "heldBy"> & { data: unknown; inFinishedExecution?: boolean };
