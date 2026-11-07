import { contentHash, pbiOwner, taskOwner, type SnapshotOwner } from "@powerloom/core";
import type { workItem } from "@powerloom/db";
import type { UserTaskData } from "../tasks/models/UserTaskData";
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
  return target.kind === "pbi" ? pbiBranch(target.pbi) : `powerloom/task-${target.root.id}`;
}

// A child item (a bug of the PBI) is planned and fixed on its parent's branch.
export function pbiBranch(pbi: Pick<PbiRow, "adoId" | "parentId">): string {
  return `powerloom/pbi-${pbi.parentId ?? pbi.adoId}`;
}

// What the plan was made from: the PBI's own hash, or the task's title, body and acceptance criteria. Implementation
// compares it with the same now, to tell that the work changed after its plan was reviewed.
export function workContentHash(target: WorkTarget): string {
  if (target.kind === "pbi") {
    return target.pbi.contentHash;
  }

  const { root } = target;

  return contentHash(JSON.stringify([root.title, root.body ?? "", (root.data as UserTaskData | null)?.doneWhen ?? ""]));
}
