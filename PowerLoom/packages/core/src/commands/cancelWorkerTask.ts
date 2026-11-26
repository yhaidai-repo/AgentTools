import { setTimeout as pause } from "node:timers/promises";
import type { PowerLoomDb } from "@powerloom/db";
import { isTaskInProgress } from "../flowWorkerReads";
import type { CommandContext } from "../models/CommandContext";
import type { ExecutionWorkerTask } from "../models/ExecutionWorkerTask";
import type { ItemStatus } from "../models/ItemStatus";
import type { Outcome } from "../models/Outcome";
import type { RunEndWait } from "../models/RunEndWait";
import { closeItemCommand } from "./closeItemCommand";
import { stopTaskCommand } from "./stopTaskCommand";

const CANCEL_REASON = "Cancelled by the user on the execution page.";

// A stopped run still stops its own agent sessions (up to 30 seconds) and commits what it has before it ends its task.
const RUN_END_WAIT: RunEndWait = { reads: 90, intervalMs: 500 };

const NO_RUN: Outcome<null> = { ok: true, value: null };

/**
 * Cancels a flow worker's task. A run in progress is stopped first, and the task is closed only once that run has ended it: PowerLoom
 * closes only an open or blocked task, and a run's end changes only a task still in progress, so neither can undo the other.
 */
export async function cancelWorkerTask(context: CommandContext, task: ExecutionWorkerTask, wait: RunEndWait = RUN_END_WAIT): Promise<Outcome<{ status: ItemStatus }>> {
  const ended = task.status === "in-progress" ? await stopRun(context, task.taskId, wait) : NO_RUN;

  if (!ended.ok) {
    return ended;
  }

  return closeItemCommand.run(context, { itemId: task.taskId, adoId: task.pbiId, decision: "cancel", resolution: CANCEL_REASON, comment: null, answers: {}, hasAttachment: false });
}

// A refused stop may only mean the run is ending just now: the task is read once, and the refusal stands while it is still in progress.
async function stopRun(context: CommandContext, taskId: string, wait: RunEndWait): Promise<Outcome<null>> {
  const stopped = await stopTaskCommand.run(context, { itemId: taskId });
  const reads = stopped.ok ? wait.reads : 1;

  if (await hasRunEnded(context.db, taskId, { ...wait, reads })) {
    return NO_RUN;
  }

  return stopped.ok ? { ok: false, error: `${taskId}'s run is still stopping: press Cancel again in a moment.` } : stopped;
}

async function hasRunEnded(db: PowerLoomDb, taskId: string, wait: RunEndWait): Promise<boolean> {
  let isRunning = await isTaskInProgress(db, taskId);

  for (let read = 1; isRunning && read < wait.reads; read++) {
    await pause(wait.intervalMs);
    isRunning = await isTaskInProgress(db, taskId);
  }

  return !isRunning;
}
