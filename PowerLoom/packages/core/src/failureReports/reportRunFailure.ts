import type { PowerLoomDb } from "@powerloom/db";
import type { ActionAgentRun } from "../models/ActionAgentRun";
import type { NewFailureReport } from "../models/NewFailureReport";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { RunFailureInput } from "../models/RunFailureInput";
import { MAX_REPORTS_PER_RUN, type FailureReportRun } from "./FailureReportRun";
import { insertFailureReport } from "./insertFailureReport";

// The agent's side of a failure the data access log already shows (what it did about it and what it costs the result).
// Written at once, not on the run's success: a run that dies later must still leave its reports.
export async function reportRunFailure(db: PowerLoomDb, run: ActionAgentRun, input: RunFailureInput): Promise<{ text: string }> {
  const report = reportOf(run.access, input);
  const known = run.failureReports.idOf(report);

  if (known !== undefined) {
    return { text: `Already reported as FR-${known}.` };
  }

  if (run.failureReports.isFull) {
    return { text: `Report limit reached (${MAX_REPORTS_PER_RUN}). Put the rest in your result.` };
  }

  return { text: await saveReport(db, run.failureReports, report) };
}

// A report that can't be written must not fail the run's work: the agent is told to name the failure in its result.
async function saveReport(db: PowerLoomDb, reports: FailureReportRun, report: NewFailureReport): Promise<string> {
  try {
    const id = await insertFailureReport(db, report);

    reports.remember(report, id);

    return `Recorded as FR-${id}. Go on; name the gap in your result if there is one.`;
  } catch (error) {
    console.error(`failure report (run ${report.runId}) not written:`, error);

    return `Could not record the report (${(error as Error).message.slice(0, 100)}). Name the failure in your result.`;
  }
}

function reportOf(access: OutsideAccessContext, input: RunFailureInput): NewFailureReport {
  return {
    vault: access.vault,
    origin: "run",
    agentId: access.agentId,
    actor: null,
    runId: access.runId,
    taskId: access.taskId,
    pbiId: access.pbiId,
    kind: input.kind,
    tool: input.tool ?? null,
    target: input.target,
    saw: input.saw,
    workaround: input.workaround,
    instead: input.instead ?? null,
    impact: input.impact,
  };
}
