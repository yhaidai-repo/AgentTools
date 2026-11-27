import { runRef } from "../agentRuns/vaultRuns";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { FailureReportView } from "../models/FailureReportView";

export function failureReportView(row: FailureReportRow): FailureReportView {
  return {
    id: `FR-${row.id}`,
    at: row.createdAt,
    origin: row.origin,
    agentId: row.agentId,
    run: row.runId === null ? null : runRef(row.runId),
    kind: row.kind,
    tool: row.tool,
    target: row.target,
    saw: row.saw,
    workaround: row.workaround,
    instead: row.instead,
    impact: row.impact,
  };
}
