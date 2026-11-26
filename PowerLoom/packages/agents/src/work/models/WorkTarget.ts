import type { localItem, workItem } from "@powerloom/db";
import type { PullRequestSource } from "./PullRequestSource";

// What planning and implementation work on: a PBI, or for work without one the root task it started from. Both agents run
// the same steps on either; only the context, the branch, the repo and the stored versions' owner differ. A PBI's `branch`
// is the one stored on it at first use, `base` and `baseQuestion` what its branch starts from, `pullRequests` the PBI's active pull
// requests a run in their repo follows (pbiWorkPlace).
export type WorkTarget =
  | { kind: "pbi"; pbi: typeof workItem.$inferSelect; branch: string; base: string | null; baseQuestion: string | null; pullRequests: PullRequestSource[] }
  | { kind: "task"; root: typeof localItem.$inferSelect };
