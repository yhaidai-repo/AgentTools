import { pullRequest, type PowerLoomDb, type localItem } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import type { RepoCache } from "@agenttools/runtime";
import { agentRepos } from "../repos/agentRepos";
import { firstNamed } from "../work/workRepo";
import type { FixPlaceProblem } from "./models/FixPlaceProblem";
import type { RepoPlace } from "./models/RepoPlace";
import { fixNoteOf } from "./fixNote";

type ItemRow = typeof localItem.$inferSelect;

// A fix task works on the pull request's source branch, in a worktree of that branch (the branch is never made from another one): the
// place is the PR's repo in the vault's catalogue and the branch its synced pull request names. It fails closed, with the reason, when the
// task isn't a review's fix task, the pull request or its repo is gone, or the branch can't be fetched from the remote.
export async function fixPlaceOf(db: PowerLoomDb, repoCache: RepoCache, task: ItemRow): Promise<FixPlaceProblem> {
  const note = fixNoteOf(task.body);

  if (!note) {
    return refused("This task isn't a review's fix task: its note names no pull request. Create it from the review (review_createFixTask), then Continue.");
  }

  const [pr] = await db.select({ id: pullRequest.id, title: pullRequest.title, repoName: pullRequest.repoName, sourceRef: pullRequest.sourceRef }).from(pullRequest).where(and(eq(pullRequest.id, note.prId), eq(pullRequest.vault, task.vault)));

  if (!pr) {
    return refused(`Pull request ${note.prId} is not in PowerLoom any more, so there is no branch to fix.`);
  }

  const catalogued = firstNamed(await agentRepos(db, [{ vault: task.vault, names: [pr.repoName] }]), [pr.repoName]);

  if (!catalogued) {
    return refused(`${pr.repoName}, the repo of pull request ${pr.id}, is disabled in Settings or not in the vault's catalogue: enable it, then Continue.`);
  }

  const repo: RepoPlace = { name: catalogued.name, remoteUrl: catalogued.remoteUrl, defaultBranch: catalogued.defaultBranch };
  const branch = pr.sourceRef.replace(/^refs\/heads\//, "");
  const problem = await branchProblem(repoCache, repo, branch);

  return problem ? refused(problem) : { place: { prId: pr.id, prTitle: pr.title, entryIds: note.entryIds, workspace: { repo, branch, baseBranch: branch, gsd: false, followsRemote: true } }, problem: null };
}

function refused(problem: string): FixPlaceProblem {
  return { place: null, problem };
}

// The branch is fetched into the repo's cache: one that is gone (merged and deleted) or that the remote refuses stops the task. A failed
// acquire releases what it took itself, so only a successful one is released here.
async function branchProblem(repoCache: RepoCache, repo: RepoPlace, branch: string): Promise<string | null> {
  try {
    await repoCache.acquire([repo]);
  } catch (error) {
    return fetchProblem(branch, repo, error);
  }

  try {
    await repoCache.refs.resolve(repo.name, branch);

    return null;
  } catch (error) {
    return fetchProblem(branch, repo, error);
  } finally {
    repoCache.release([repo]);
  }
}

function fetchProblem(branch: string, repo: RepoPlace, error: unknown): string {
  return `The pull request's source branch ${branch} can't be fetched from ${repo.name}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}. Nothing was changed.`;
}
