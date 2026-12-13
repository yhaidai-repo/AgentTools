import { workItem, type PowerLoomDb, type localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import { agentRepos, pbiRepoSources, type CatalogRepoRef } from "../repos/agentRepos";
import { pbiBaseBranch } from "../work/pbiBaseBranch";
import { repoBaseBranch } from "../work/repoBaseBranch";
import { firstNamed, repoNamesOf } from "../work/workRepo";
import type { BranchReviewPlaceResult } from "./models/BranchReviewPlaceResult";

type ItemRow = typeof localItem.$inferSelect;

export const NO_WORK_BRANCH = "The review can't start: this task names no pull request, no PC checkout, and its PBI has no work branch yet. Build the PBI first, give the task a PC checkout, or queue the review from a pull request, then Continue.";

// The work branch of the task's PBI as the PBI stores it (read only: a review never names a branch), else `fallbackBranch` (the branch of the PC checkout
// the task names), in the repo the task carries or else the PBI's first enabled one. The base is the PBI's (pbiBaseBranch), the repo's own for a task
// without a PBI. Fails closed with the reason.
export async function branchReviewPlaceOf(deps: Pick<AgentDeps, "db" | "docsRoot" | "repoCache">, task: ItemRow, fallbackBranch: string | null = null): Promise<BranchReviewPlaceResult> {
  const branch = (await storedBranchOf(deps.db, task)) ?? fallbackBranch;
  const repo = branch === null ? null : await reviewedRepo(deps.db, task);

  if (branch === null || repo === null) {
    return { place: null, problem: NO_WORK_BRANCH };
  }

  return { place: { vault: task.vault, pbiId: task.pbiId, repo, branch, base: await baseBranchOf(deps, task.pbiId, repo) }, problem: null };
}

function storedBranchOf(db: PowerLoomDb, task: ItemRow): Promise<string | null> {
  return task.pbiId === null ? Promise.resolve(null) : storedWorkBranch(db, task.pbiId);
}

function baseBranchOf(deps: Pick<AgentDeps, "db" | "docsRoot" | "repoCache">, pbiId: number | null, repo: CatalogRepoRef): Promise<string> {
  return pbiId === null ? repoBaseBranch(deps, repo) : pbiBaseBranch(deps, pbiId, repo);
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

  if (task.pbiId === null) {
    return null;
  }

  return (await agentRepos(db, await pbiRepoSources(db, task.pbiId)))[0] ?? null;
}
