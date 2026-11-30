import type { RepoRef } from "@agenttools/runtime";
import type { localItem } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";
import { readBranchSource } from "./branchSource";
import { locatePcCheckout } from "./locatePcCheckout";
import type { BranchReaderOf } from "./models/BranchReaderOf";
import { readPcCheckoutsGranted } from "./readPcCheckoutsGrant";
import { taskPcCheckout } from "./taskPcCheckout";

type ItemRow = typeof localItem.$inferSelect;

/** With Read PC checkouts ticked, how the task's run reads a branch of the repo: PowerLoom's copy or the PC checkout the task names, uncommitted edits included
 *  (readBranchSource). Null while it is off: the branch is read as before. `owner` names the leases taken meanwhile. */
export function pcBranchReaderOf(context: TaskContext, task: ItemRow, repo: RepoRef, owner: string): BranchReaderOf | null {
  if (!readPcCheckoutsGranted(context.agent)) {
    return null;
  }

  const pcCheckout = taskPcCheckout(task);

  return (branch) => (runner) => readBranchSource(context.deps, { repo, branch, pcCheckout, owner }, runner);
}

/** The branch the PC checkout the task names is on, for a review whose PBI stores no work branch; null without the grant, a checkout, or a branch. */
export async function pcCheckoutBranchOf(context: TaskContext, task: ItemRow): Promise<string | null> {
  const pcCheckout = taskPcCheckout(task);

  if (pcCheckout === null || !readPcCheckoutsGranted(context.agent)) {
    return null;
  }

  return (await locatePcCheckout(pcCheckout, context.deps.pcCheckouts ?? null)).checkout?.branch ?? null;
}

/** Why a run of `what` can't start: the task names a checkout on this PC that the agent may not read. Null when it names none, or the grant is on. */
export function pcCheckoutRefusal(context: Pick<TaskContext, "agent">, task: ItemRow, what: string): string | null {
  const pcCheckout = taskPcCheckout(task);

  if (pcCheckout === null || readPcCheckoutsGranted(context.agent)) {
    return null;
  }

  return `The ${what} can't start: this task names a checkout on this PC (${pcCheckout}), and this agent may not read PC checkouts; tick 'Read PC checkouts' in its Config, then Continue.`;
}
