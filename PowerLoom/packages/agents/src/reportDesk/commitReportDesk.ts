import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { ReportProposal } from "./models/ReportProposal";
import type { ReportDeskCommit } from "./models/ReportDeskCommit";

export const REPORT_PROPOSAL_OUTPUT = "report-proposal";
export const REPORT_DESK_STEP = "report-desk";

// The run's proposal and reply go to PowerLoom as one run output (single write API); PowerLoom puts them on the report only
// while it still waits for them, through the report's own task.
export async function commitReportDesk(commit: ReportDeskCommit, proposal: ReportProposal, reply: string, fetcher?: typeof fetch): Promise<void> {
  const output = { kind: REPORT_PROPOSAL_OUTPUT, payload: { reportId: commit.reportId, taskId: commit.taskId, proposal, reply } };

  await commitRunOutputs(commit.powerloomUrl, commit.runId, { rootRunId: commit.rootRunId, stepKey: REPORT_DESK_STEP }, [output], fetcher);
}
