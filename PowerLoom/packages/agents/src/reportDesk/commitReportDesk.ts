import { receivedProblemReport, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import type { ReportProposal } from "./models/ReportProposal";

// Only a report still waiting for its proposal changes: the author may have approved or dismissed it while the run
// worked. And only through the report's own task: another task naming the report must not replace what is on it.
// Returns whether the report took the proposal.
export async function commitReportDesk(db: PowerLoomDb, reportId: string, taskId: string, proposal: ReportProposal, reply: string): Promise<boolean> {
  const changed = await db
    .update(receivedProblemReport)
    .set({ proposal, replyText: reply, status: "proposed" })
    .where(and(eq(receivedProblemReport.id, reportId), eq(receivedProblemReport.taskId, taskId), eq(receivedProblemReport.status, "received")))
    .returning({ id: receivedProblemReport.id });

  return changed.length > 0;
}
