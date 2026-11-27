import { z } from "zod";
import { isExecutionSessionRun, readExecutionWorkerTask } from "./flowWorkerReads";
import type { ActionContext } from "./models/ActionContext";
import type { FlowWorkerTarget } from "./models/FlowWorkerTarget";
import type { Outcome } from "./models/Outcome";
import { cancelWorkerTask } from "./actions/cancelWorkerTask";
import { flowExecutionIdInput } from "./actions/flowInputs";
import { inputProblem } from "./actions/runAction";

const workerInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), runId: z.number().int().positive().describe("The worker's run of an agent session") }),
  z.object({ kind: z.literal("task"), taskId: z.string().min(1).describe("The worker's task") }),
]);

const cancelFlowWorkerInput = z.object({ executionId: flowExecutionIdInput, worker: workerInput });

// Cancels one worker of an execution from the Flow app's Coordination page. A plain function, not an action: no chat tool and no
// registry entry. A chat stops a task with task_stop and cancels it with item_close.
export async function cancelFlowWorker(context: ActionContext, input: unknown): Promise<Outcome<FlowWorkerTarget>> {
  const parsed = cancelFlowWorkerInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: inputProblem(parsed.error) };
  }

  const { executionId, worker } = parsed.data;

  return worker.kind === "session" ? cancelSession(context, executionId, worker.runId) : cancelTask(context, executionId, worker.taskId);
}

async function cancelSession(context: ActionContext, executionId: string, runId: number): Promise<Outcome<FlowWorkerTarget>> {
  if (!(await isExecutionSessionRun(context.db, executionId, runId))) {
    return notAWorker(`RUN-${runId}`, executionId);
  }

  const stopped = await context.powerloom.stopSessionRun(runId);

  return stopped.ok ? { ok: true, value: { kind: "session", runId } } : stopped;
}

async function cancelTask(context: ActionContext, executionId: string, taskId: string): Promise<Outcome<FlowWorkerTarget>> {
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
