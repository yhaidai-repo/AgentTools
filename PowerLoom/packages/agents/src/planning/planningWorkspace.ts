import type { AgentWorkspace, GsdSeed, RepoRef } from "@agenttools/runtime";
import { WORKTREE_SHELL_CONTRACT } from "../implementation/worktreeShellContract";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkHold } from "../work/models/WorkHold";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workBranch } from "../work/workTarget";

// The work branch's worktree in a repo that planning and implementation share, prepared for GSD with the run's seed. A
// branch new to the runner starts from the remote's branch of that name when there is one, else from `base` (workBaseBranch:
// the PBI's base, else the repo's). A work branch that is on the remote (a person set it
// to a pull request's) is brought up to its tip before each run, so the plan and the build read the code the pull request
// has now; commits of an earlier run stay, and a branch pushed to on both sides is refused, never reset.
export function workWorkspace(first: CatalogRepoRef, target: WorkTarget, seed: GsdSeed, base: string): AgentWorkspace {
  const repo: RepoRef = { name: first.name, remoteUrl: first.remoteUrl, defaultBranch: first.defaultBranch };

  return { repo, branch: workBranch(target), baseBranch: base, gsd: true, gsdSeed: seed, followsPushedBranch: true };
}

// What the first message says about the worktree, so the agent knows where GSD runs, or why it can't.
export function workspaceBlock(workspace: AgentWorkspace | null, subject: WorkSubject = "PBI", hold: WorkHold | null = null, questionId: string | null = null): string {
  if (hold) {
    return hold.kind === "base-question" ? baseQuestionBlock(hold.reason, questionId) : pullRequestBlock(hold.reason);
  }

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

function pullRequestBlock(reason: string): string {
  return [
    "<planning-workspace>",
    `none: ${reason}`,
    "Plan nothing: end the run with write_result, status blocked, giving this reason, so the flow pauses until a person sets the branch.",
    "</planning-workspace>",
  ].join("\n");
}

function baseQuestionBlock(baseQuestion: string, questionId: string | null): string {
  const asked = questionId ? `PowerLoom asked a person in ${questionId}, and the task waits for that answer.` : "PowerLoom could not ask (the execution was cancelled).";

  return [
    "<planning-workspace>",
    `none: the work branch has no base yet. ${baseQuestion}`,
    `${asked} Plan nothing and hand off no other question about the base: end the run with write_result, status blocked. Never record a base as an assumption, also on Auto approval.`,
    "</planning-workspace>",
  ].join("\n");
}
