import type { AgentWorkspace, GsdSeed, RepoRef } from "@agenttools/runtime";
import { WORKTREE_SHELL_CONTRACT } from "../implementation/worktreeShellContract";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workBranch } from "../work/workTarget";

// The work branch's worktree in a repo that planning and implementation share, prepared for GSD with the run's seed. A
// branch new to the runner starts from the remote's branch of that name when there is one, else from the repo's default
// branch. A work branch that is on the remote (a person set it to a pull request's) is brought up to its tip before each
// run, so the plan and the build read the code the pull request has now; commits of an earlier run stay, and a branch
// pushed to on both sides is refused, never reset.
export function workWorkspace(first: CatalogRepoRef, target: WorkTarget, seed: GsdSeed): AgentWorkspace {
  const repo: RepoRef = { name: first.name, remoteUrl: first.remoteUrl, defaultBranch: first.defaultBranch };

  return { repo, branch: workBranch(target), baseBranch: repo.defaultBranch, gsd: true, gsdSeed: seed, followsPushedBranch: true };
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
