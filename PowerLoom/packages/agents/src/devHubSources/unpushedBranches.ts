import { latestBuild } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { RepoSource } from "../models/RepoSource";
import { agentRepos, pbiRepoSources, type CatalogRepoRef } from "../repos/agentRepos";
import { repoNamesOf } from "../work/workRepo";
import type { UnpushedBranch } from "./models/UnpushedBranch";

// What the repo tools' label says of a branch only the runner's clone has (GitRefReader).
const NOT_PUSHED = "local, not pushed";

/** The repos of the run's PBI and task that have `branch` only in the runner's clone (PowerLoom's own commits, not pushed). Empty outside a PBI or task, and for a repo that has the
 *  branch pushed, diverged from its remote or not at all. */
export async function unpushedBranchesOf(deps: AgentDeps, context: OutsideAccessContext, branch: string): Promise<UnpushedBranch[]> {
  return unpushedAmong(deps, context, await candidateRepos(deps, context), branch);
}

/** Of these repos, the ones that have `branch` only in the runner's clone. */
export async function unpushedAmong(deps: AgentDeps, context: OutsideAccessContext, repos: CatalogRepoRef[], branch: string): Promise<UnpushedBranch[]> {
  const found = await Promise.all(repos.map((repo) => unpushedIn(deps, context, repo, branch)));

  return found.filter((entry): entry is UnpushedBranch => entry !== null);
}

export async function candidateRepos(deps: AgentDeps, context: OutsideAccessContext): Promise<CatalogRepoRef[]> {
  const pbi = context.pbiId === null ? [] : await pbiRepoSources(deps.db, context.pbiId);
  const task = await taskRepoSource(deps, context);

  return agentRepos(deps.db, [...pbi, ...task]);
}

async function taskRepoSource(deps: AgentDeps, context: OutsideAccessContext): Promise<RepoSource[]> {
  if (context.taskId === null) {
    return [];
  }

  const [task] = await deps.db.select().from(localItem).where(eq(localItem.id, context.taskId));
  const names = task ? repoNamesOf(task) : [];

  return names.length > 0 ? [{ vault: context.vault, names }] : [];
}

async function unpushedIn(deps: AgentDeps, context: OutsideAccessContext, repo: CatalogRepoRef, branch: string): Promise<UnpushedBranch | null> {
  const resolved = await deps.repoCache.refs.resolve(repo.name, branch).catch(() => null);

  if (resolved?.note !== NOT_PUSHED) {
    return null;
  }

  return { repo, branch, sha: resolved.commit, base: await baseBranchOf(deps, context, repo) };
}

// The base the latest build of the PBI was made from, else the repo's default branch (as the branch review reads it).
export async function baseBranchOf(deps: AgentDeps, context: OutsideAccessContext, repo: CatalogRepoRef): Promise<string> {
  const build = context.pbiId === null ? null : await latestBuild(deps.db, context.pbiId);

  return build?.build.baseBranch || repo.defaultBranch;
}
