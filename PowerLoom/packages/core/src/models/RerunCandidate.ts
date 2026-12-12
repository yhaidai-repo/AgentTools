import type { localItem } from "@powerloom/db";

// A task row as the Re-run rule reads it: `inFinishedExecution` comes from the query that loaded the row (inFinishedExecution()),
// left out where the row doesn't carry it; so does `isCoordinatorHandOff` (coordinatorHandOffSql).
export type RerunCandidate = typeof localItem.$inferSelect & { inFinishedExecution?: boolean; isCoordinatorHandOff?: boolean };
