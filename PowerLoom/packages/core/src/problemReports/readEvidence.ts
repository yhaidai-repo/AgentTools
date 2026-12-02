import { readLogEntriesAbout } from "../logs/logEntries";
import type { ActionContext } from "../models/ActionContext";
import type { FoundRun } from "../models/FoundRun";
import type { FoundTask } from "../models/FoundTask";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { ReportedTaskRow } from "../models/ReportedTaskRow";
import { loadToolCalls, loadToolFailureCounts } from "../toolCalls/toolCallRecord";
import { DIAGNOSTIC_LIMITS } from "./problemReportLimits";

// The error log keeps 14 days; a task's whole history in it is what a report about the task can carry.
const LOG_KEPT_MS = 14 * 24 * 60 * 60 * 1000;

/** What `run_events`, `tool_calls` and `logs_read` give about a reported run. */
export async function readRunEvidence(context: ActionContext, vault: string, run: ReportedRunRow): Promise<FoundRun> {
  const filter = { vault, since: run.startedAt, runId: run.id };

  const [trace, toolCounts, toolCalls, logs] = await Promise.all([
    context.usage ? context.usage.trace(String(run.id)) : Promise.resolve(null),
    loadToolFailureCounts(context.db, filter, DIAGNOSTIC_LIMITS.toolsPerRun),
    loadToolCalls(context.db, filter, DIAGNOSTIC_LIMITS.toolCalls),
    readLogEntriesAbout(context.db, { taskId: run.itemId, runId: run.id }, run.startedAt),
  ]);

  return { run, trace, toolCounts, toolCalls, logs };
}

/** What the services logged about a reported task. */
export async function readTaskEvidence(context: ActionContext, task: ReportedTaskRow, now: Date): Promise<FoundTask> {
  const logs = await readLogEntriesAbout(context.db, { taskId: task.id }, new Date(now.getTime() - LOG_KEPT_MS));

  return { task, logs };
}
