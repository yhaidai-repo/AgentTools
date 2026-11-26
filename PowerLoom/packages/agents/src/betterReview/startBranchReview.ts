import type { localItem } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import type { TaskContext } from "../models/TaskContext";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { pcBranchReaderOf, pcCheckoutBranchOf } from "../pcCheckouts/pcBranchReader";
import { branchReviewPlaceOf } from "./branchReviewPlace";
import type { BranchHeads } from "./models/BranchHeads";
import type { BranchReviewPlace } from "./models/BranchReviewPlace";
import { readBranchHeads } from "./readBranchHeads";

type ItemRow = typeof localItem.$inferSelect;

// A review with no pull request reviews its PBI's work branch as a branch review of origin runner: the branch is read in the runner's clone,
// PowerLoom finds or adds the review row for it (branch-review output) and records the review's id and the commit read on the task, so that a
// Re-run reviews the same row. Returns why the review can't start, or null once the task names its review (PowerLoom wrote it on the task).
export async function startBranchReview(context: TaskContext, task: ItemRow, fetcher?: typeof fetch): Promise<string | null> {
  const { deps } = context;
  const found = await branchReviewPlaceOf(deps.db, task, await pcCheckoutBranchOf(context, task));

  if (found.place === null) {
    return found.problem;
  }

  const readerOf = pcBranchReaderOf(context, task, found.place.repo, `start:${task.id}`);
  const read = await readBranchHeads(deps.repoCache, found.place, readerOf?.(found.place.branch) ?? null);

  if (read.heads === null) {
    return read.problem;
  }

  return findOrAddBranchReview(deps, task, found.place, read.heads, fetcher);
}

// PowerLoom may refuse (the repo isn't enabled, the PBI is of another vault, the branch is its own base): that is the reason to block the task with.
async function findOrAddBranchReview(deps: AgentDeps, task: ItemRow, place: BranchReviewPlace, heads: BranchHeads, fetcher?: typeof fetch): Promise<string | null> {
  const payload = { taskId: task.id, vault: place.vault, repo: place.repo.catalogName ?? place.repo.name, branch: place.branch, branchHead: heads.branch.commit, base: place.base, baseHead: heads.base.commit, pbiId: place.pbiId };

  try {
    await commitRunOutputs(deps.powerloomUrl, 0, null, [{ kind: "branch-review", payload }], fetcher);

    return null;
  } catch (error) {
    return `The review can't start: ${error instanceof Error ? error.message : String(error)}`;
  }
}
