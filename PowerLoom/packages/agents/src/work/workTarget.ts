import { contentHash, pbiOwner, taskOwner, type SnapshotOwner } from "@powerloom/core";
import type { workItem } from "@powerloom/db";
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
  return target.kind === "pbi" ? pbiBranch(target.rootId) : `powerloom/task-${target.root.id}`;
}

// A child item (a bug of the PBI, at any depth) is planned and fixed on the branch of the top of its parents.
export function pbiBranch(rootId: number): string {
  return `powerloom/pbi-${rootId}`;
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
