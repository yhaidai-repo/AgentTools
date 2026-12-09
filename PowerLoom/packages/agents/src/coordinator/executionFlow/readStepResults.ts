import { agentRun, flow, runResult, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { StepResult } from "./models/StepResult";

const LINE_MAX = 300;

export const FIRST_LINE = String.raw`\S[^\n]*`;

// The first line that holds something, cut in the query: the result's whole body is never loaded for a line.
export const firstLine = sql<string | null>`left((regexp_match(${runResult.body}, ${FIRST_LINE}))[1], ${LINE_MAX})`;

/** The latest top-level run of each task (a worker's agent session is no run of the task) with the first line of its result, in one query. */
export async function readStepResults(db: PowerLoomDb, taskIds: readonly string[]): Promise<Map<string, StepResult>> {
  if (taskIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .selectDistinctOn([agentRun.itemId], { taskId: agentRun.itemId, runId: agentRun.id, resultStatus: runResult.status, firstLine })
    .from(agentRun)
    .leftJoin(runResult, eq(runResult.runId, agentRun.id))
    .where(and(inArray(agentRun.itemId, [...taskIds]), isNull(agentRun.parentRunId)))
    .orderBy(agentRun.itemId, desc(agentRun.startedAt), desc(agentRun.id));

  return new Map(rows.map((row) => [row.taskId!, { runId: Number(row.runId), resultStatus: row.resultStatus, firstLine: row.firstLine }]));
}

/** The flow's name, and nothing else of it. */
export async function readFlowName(db: PowerLoomDb, flowId: string, vault: string): Promise<string | null> {
  const [row] = await db.select({ name: flow.name }).from(flow).where(and(eq(flow.id, flowId), eq(flow.vault, vault)));

  return row?.name ?? null;
}
