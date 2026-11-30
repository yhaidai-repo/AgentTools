import { contentHash, pbiOwner, taskOwner, type SnapshotOwner } from "@powerloom/core";
import type { workItem } from "@powerloom/db";
import type { PullRequestSource } from "./models/PullRequestSource";
import type { WorkHold } from "./models/WorkHold";
import type { WorkSubject } from "./models/WorkSubject";
import type { WorkTarget } from "./models/WorkTarget";

type PbiRow = typeof workItem.$inferSelect;

export function workSubject(target: WorkTarget): WorkSubject {
  return target.kind === "pbi" ? "PBI" : "task";
}

export function workOwner(target: WorkTarget): SnapshotOwner {
  return target.kind === "pbi" ? pbiOwner(target.pbi.adoId) : taskOwner(target.root.id);
}

export function workVault(target: WorkTarget): string {
  return target.kind === "pbi" ? target.pbi.vault : target.root.vault;
}

// The branch planning and implementation share (one worktree per repo and branch).
export function workBranch(target: WorkTarget): string {
  return target.kind === "pbi" ? target.branch : `powerloom/task-${target.root.id}`;
}

// Why the work branch can't open for a run in this repo yet (WorkHold); null when it can. The pull request comes first: no base question
// matters on the wrong branch.
export function workHold(target: WorkTarget, repoName: string): WorkHold | null {
  if (target.kind !== "pbi") {
    return null;
  }

  const mismatch = pullRequestMismatch(target.branch, target.pullRequests, repoName);

  if (mismatch) {
    return { kind: "pull-request", reason: mismatch };
  }

  return target.baseQuestion ? { kind: "base-question", reason: target.baseQuestion } : null;
}

// The repo's active pull requests when none comes from the work branch (KI-030): the run would build where they never see it. Repo names
// compare ignoring case (Azure DevOps names them so); branch names exactly, as git does.
function pullRequestMismatch(branch: string, pullRequests: readonly PullRequestSource[], repoName: string): string | null {
  const inRepo = pullRequests.filter((pullRequest) => pullRequest.repoName.toLowerCase() === repoName.toLowerCase());

  if (inRepo.length === 0 || inRepo.some((pullRequest) => pullRequest.branch === branch)) {
    return null;
  }

  const named = inRepo.map((pullRequest) => `PR ${pullRequest.id} from ${pullRequest.branch}`).join(", ");

  return `The work branch ${branch} isn't the source branch of the PBI's active pull request in ${repoName} (${named}). Set the work branch to the pull request's source branch (pbi_saveBranch), then Continue.`;
}

// What the plan was made from: the PBI's own hash, or the task's title and body (a task has no acceptance criteria).
// Implementation compares it with the same now, to tell that the work changed after its plan was reviewed.
export function workContentHash(target: WorkTarget): string {
  if (target.kind === "pbi") {
    return target.pbi.contentHash;
  }

  const { root } = target;

  return contentHash(JSON.stringify([root.title, root.body ?? ""]));
}
