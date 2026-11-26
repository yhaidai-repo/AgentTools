import { z } from "zod";
import { isExecutionSessionRun, readExecutionWorkerTask } from "../flowWorkerReads";
import type { CancelFlowWorkerInput } from "../models/CancelFlowWorkerInput";
import type { Command } from "../models/Command";
import type { CommandContext } from "../models/CommandContext";
import type { FlowWorkerTarget } from "../models/FlowWorkerTarget";
import type { Outcome } from "../models/Outcome";
import { cancelWorkerTask } from "./cancelWorkerTask";
import { flowExecutionIdInput } from "./flowInputs";

const workerInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), runId: z.number().int().positive().describe("The worker's run of an agent session") }),
  z.object({ kind: z.literal("task"), taskId: z.string().min(1).describe("The worker's task") }),
]);

// Cancel on the execution page's Coordination. It is the app's command only (not in COMMANDS, so no chat tool): a chat stops a task
// with task_stop and cancels it with item_close.
export const cancelFlowWorkerCommand: Command<CancelFlowWorkerInput, FlowWorkerTarget> = {
  name: "flow.cancelWorker",
  description: "Cancel one worker of a flow execution: an agent session's worker run is stopped (the run that asked carries on and sees the session stopped); a worker's task, open, blocked or running, is closed as cancelled, a run in progress being stopped first. The execution goes on. Only the execution's own workers. Confirm with the user first.",
  input: z.object({ executionId: flowExecutionIdInput, worker: workerInput }),
  run(context, { executionId, worker }) {
    return worker.kind === "session" ? cancelSession(context, executionId, worker.runId) : cancelTask(context, executionId, worker.taskId);
  },
};

async function cancelSession(context: CommandContext, executionId: string, runId: number): Promise<Outcome<FlowWorkerTarget>> {
  if (!(await isExecutionSessionRun(context.db, executionId, runId))) {
    return notAWorker(`RUN-${runId}`, executionId);
  }

  const stopped = await context.powerloom.stopSessionRun(runId);

  return stopped.ok ? { ok: true, value: { kind: "session", runId } } : stopped;
}

async function cancelTask(context: CommandContext, executionId: string, taskId: string): Promise<Outcome<FlowWorkerTarget>> {
  const task = await readExecutionWorkerTask(context.db, executionId, taskId);

  if (!task) {
    return notAWorker(taskId, executionId);
  }

  const cancelled = await cancelWorkerTask(context, task);

  return cancelled.ok ? { ok: true, value: { kind: "task", taskId } } : cancelled;
}

function notAWorker(subject: string, executionId: string): Outcome<FlowWorkerTarget> {
  return { ok: false, error: `${subject} isn't a worker of ${executionId}.` };
}
