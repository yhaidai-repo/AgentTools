import type { AgentRunJob } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import { failAfterError } from "./endTask";
import { maxFailuresFor } from "./maxFailuresFor";

type TaskEndingDeps = Pick<AgentDeps, "db" | "powerloomUrl" | "config">;

// A step the job takes outside runAgentTask (which ends the task itself): when it fails, the claimed task is ended as a
// failed attempt and the error goes on to the job.
export async function endingTaskOnError<T>(deps: TaskEndingDeps, job: AgentRunJob, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    await endTaskOfFailedJob(deps, job, error);
    throw error;
  }
}

// A task that can't be ended here is logged, so the step's own error is the one that goes on; PowerLoom ends such a task
// when it gets the job's failed callback.
async function endTaskOfFailedJob(deps: TaskEndingDeps, job: AgentRunJob, error: unknown): Promise<void> {
  try {
    const [task] = await deps.db.select().from(localItem).where(eq(localItem.id, job.taskId));

    if (task?.status !== "in-progress") {
      return;
    }

    await failAfterError(deps, task, await maxFailuresFor(deps, job.agentId), error, task.status);
  } catch (endingError) {
    console.error(`${job.taskId}: ending the task after a failed job failed:`, endingError);
  }
}
