import type { localItem, workItem } from "@powerloom/db";

// What planning and implementation work on: a PBI, or for work without one the root task it started from. Both agents run
// the same steps on either; only the context, the branch, the repo and the stored versions' owner differ.
export type WorkTarget =
  | { kind: "pbi"; pbi: typeof workItem.$inferSelect }
  | { kind: "task"; root: typeof localItem.$inferSelect };
