import type { localItem } from "@powerloom/db";

/** The columns of a task a problem report names. */
export type ReportedTaskRow = Pick<typeof localItem.$inferSelect, "id" | "kind" | "title" | "status">;
