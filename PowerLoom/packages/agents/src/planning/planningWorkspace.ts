import type { AgentWorkspace, GsdSeed, RepoRef } from "@agenttools/runtime";
import type { PowerLoomDb, localItem } from "@powerloom/db";
import { WORKTREE_SHELL_CONTRACT } from "../implementation/worktreeShellContract";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workRepo } from "../work/workRepo";
import { workBranch } from "../work/workTarget";

type ItemRow = typeof localItem.$inferSelect;

// The worktree a planning run works in: the work's repo, on the work's branch from that repo's default branch, prepared
// for GSD with the run's seed. Null when the work has no enabled repo: there is nothing to plan in.
export async function planningWorkspace(db: PowerLoomDb, target: WorkTarget, task: ItemRow, seed: GsdSeed): Promise<AgentWorkspace | null> {
  const first = await workRepo(db, target, task);

  return first ? workWorkspace(first, target, seed) : null;
}

// The work branch's worktree in a repo, from the repo's default branch, prepared for GSD with the run's seed.
export function workWorkspace(first: CatalogRepoRef, target: WorkTarget, seed: GsdSeed): AgentWorkspace {
  const repo: RepoRef = { name: first.name, remoteUrl: first.remoteUrl, defaultBranch: first.defaultBranch };

  return { repo, branch: workBranch(target), baseBranch: repo.defaultBranch, gsd: true, gsdSeed: seed };
}

// What the first message says about the worktree, so the agent knows where GSD runs, or that it can't.
export function workspaceBlock(workspace: AgentWorkspace | null, subject: WorkSubject = "PBI"): string {
  if (!workspace) {
    return `<planning-workspace>none: the ${subject} has no enabled repo, so GSD can't run. Hand off a question to a person naming the repo to plan in.</planning-workspace>`;
  }

  return [
    "<planning-workspace>",
    `Repo: ${workspace.repo.name}`,
    `Branch: ${workspace.branch} (from ${workspace.baseBranch})`,
    "Your working folder is this branch's worktree. GSD is installed there; .planning/config.json and .planning/PBI.md are written for this run.",
    WORKTREE_SHELL_CONTRACT,
    "</planning-workspace>",
  ].join("\n");
}
