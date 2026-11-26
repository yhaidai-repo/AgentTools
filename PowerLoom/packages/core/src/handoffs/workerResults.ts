import { flowExecution, localItem, runResult, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray, like, sql } from "drizzle-orm";
import type { WorkerResult } from "../models/WorkerResult";
import { dependsOnOf } from "./handoffContext";

const AGENT_PREFIX = "agent:";

/**
 * What the workers answered that a task of an orchestrated flow waited for: of the items it depends on, the agent tasks it made itself
 * in its execution, each with its latest run's result, in one query. None for any other task.
 */
export async function loadWorkerResults(db: PowerLoomDb, task: { id: string; flowExecutionId?: string | null; data: unknown }): Promise<WorkerResult[]> {
  const dependsOn = dependsOnOf(task.data);

  if (!task.flowExecutionId || dependsOn.length === 0) {
    return [];
  }

  const rows = await db
    .selectDistinctOn([localItem.id], { taskId: localItem.id, assignee: localItem.assignee, taskStatus: localItem.status, resolution: localItem.resolution, runId: runResult.runId, resultStatus: runResult.status, body: runResult.body })
    .from(localItem)
    .innerJoin(flowExecution, eq(flowExecution.id, localItem.flowExecutionId))
    .leftJoin(runResult, eq(runResult.taskId, localItem.id))
    .where(and(
      inArray(localItem.id, dependsOn),
      eq(localItem.parentId, task.id),
      eq(localItem.flowExecutionId, task.flowExecutionId),
      like(localItem.assignee, `${AGENT_PREFIX}%`),
      sql`${flowExecution.definition}->>'kind' = 'orchestrated'`,
    ))
    .orderBy(localItem.id, desc(runResult.createdAt), desc(runResult.id));

  return rows.map(({ assignee, ...row }) => ({ ...row, agent: assignee.slice(AGENT_PREFIX.length) }));
}
