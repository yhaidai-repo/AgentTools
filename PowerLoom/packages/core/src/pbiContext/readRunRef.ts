import { agentRun, runResult, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { ParsedRef } from "../models/ParsedRef";
import type { RunRefRow } from "../models/RunRefRow";
import { pbiRef, runRef, taskRef } from "./refNames";
import { refJson } from "./refJson";
import { untrustedNoteOf } from "./untrustedResult";

// A run has at most one result (run_result_run_uq), so the join reads the run and its result in one row.
const RUN_COLUMNS = {
  runId: agentRun.id,
  agent: agentRun.stage,
  taskId: agentRun.itemId,
  pbiId: agentRun.pbiId,
  outcome: agentRun.outcome,
  error: agentRun.error,
  startedAt: agentRun.startedAt,
  endedAt: agentRun.endedAt,
  resultStatus: runResult.status,
  resultBody: runResult.body,
  resultData: runResult.data,
  resultEvidence: runResult.evidence,
  resultCreatedAt: runResult.createdAt,
};

// RUN-<n>: the run with its task, agent and outcome, and the result it wrote.
export async function readRunRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const [row] = await db.select(RUN_COLUMNS).from(agentRun).leftJoin(runResult, eq(runResult.runId, agentRun.id)).where(eq(agentRun.id, Number(ref.id)));

  return row ? refJson(runView(row)) : null;
}

export function runView(row: RunRefRow): object {
  const run = {
    ref: runRef(row.runId),
    agent: row.agent,
    task: row.taskId === null ? null : taskRef(row.taskId),
    pbi: row.pbiId === null ? null : pbiRef(row.pbiId),
    outcome: row.outcome,
    error: row.error,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };

  if (row.resultStatus === null) {
    return { ...run, result: null, note: `${run.ref} wrote no result (outcome: ${row.outcome}).` };
  }

  return { ...run, ...untrustedNoteOf(row.resultData, row.resultBody ?? ""), result: { status: row.resultStatus, body: row.resultBody, data: row.resultData, evidence: row.resultEvidence, createdAt: row.resultCreatedAt } };
}

// RESULT-<n>: a result by its own id, for refs stored before RUN-<n> and results whose run was deleted.
export async function readResultRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const [row] = await db.select().from(runResult).where(eq(runResult.id, Number(ref.id)));

  return row ? refJson({ ...untrustedNoteOf(row.data, row.body), ...row, run: row.runId === null ? null : runRef(row.runId) }) : null;
}
