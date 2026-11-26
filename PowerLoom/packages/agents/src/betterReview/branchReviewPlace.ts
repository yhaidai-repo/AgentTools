import { latestBuild } from "@powerloom/core";
import { workItem, type PowerLoomDb, type localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { agentRepos, pbiRepoSources, type CatalogRepoRef } from "../repos/agentRepos";
import { firstNamed, repoNamesOf } from "../work/workRepo";
import type { BranchReviewPlaceResult } from "./models/BranchReviewPlaceResult";

type ItemRow = typeof localItem.$inferSelect;

export const NO_WORK_BRANCH = "The review can't start: this task names no pull request and its PBI has no work branch yet. Build the PBI first, or queue the review from a pull request, then Re-run.";

// The work branch of the task's PBI as the PBI stores it (read only: a review never names a branch), else `fallbackBranch` (the branch of the PC checkout
// the task names), in the repo the task carries or else the PBI's first enabled one. The base is the one the latest build was made from, else the repo's
// default branch. Fails closed with the reason.
export async function branchReviewPlaceOf(db: PowerLoomDb, task: ItemRow, fallbackBranch: string | null = null): Promise<BranchReviewPlaceResult> {
  const branch = task.pbiId === null ? null : (await storedWorkBranch(db, task.pbiId)) ?? fallbackBranch;
  const repo = branch === null ? null : await reviewedRepo(db, task);

  if (task.pbiId === null || branch === null || repo === null) {
    return { place: null, problem: NO_WORK_BRANCH };
  }

  return { place: { vault: task.vault, pbiId: task.pbiId, repo, branch, base: await baseBranchOf(db, task.pbiId, repo) }, problem: null };
}

async function storedWorkBranch(db: PowerLoomDb, adoId: number): Promise<string | null> {
  const [pbi] = await db.select({ workBranch: workItem.workBranch }).from(workItem).where(eq(workItem.adoId, adoId));

  return pbi?.workBranch || null;
}

async function reviewedRepo(db: PowerLoomDb, task: ItemRow): Promise<CatalogRepoRef | null> {
  const own = repoNamesOf(task);

  if (own.length > 0) {
    return firstNamed(await agentRepos(db, [{ vault: task.vault, names: own }]), own);
  }

  return (await agentRepos(db, await pbiRepoSources(db, task.pbiId!)))[0] ?? null;
}

async function baseBranchOf(db: PowerLoomDb, adoId: number, repo: CatalogRepoRef): Promise<string> {
  const build = await latestBuild(db, adoId);

  return build?.build.baseBranch || repo.defaultBranch;
}
