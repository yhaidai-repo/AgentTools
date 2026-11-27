import { powerloom, powerloomResult } from "@/lib/powerloom";
import { buildApproveRequest } from "@/lib/approveRequest";
import type { ActionResult } from "@/models/ActionResult";

export async function approveReport(id: string, form: FormData, withReply: boolean): Promise<ActionResult> {
  const approved = await powerloom.POST("/api/problem-reports/received/{id}/approve", { params: { path: { id } }, body: buildApproveRequest(form, withReply) });

  if (!approved.data) {
    return powerloomResult(approved, "");
  }

  return approvedResult(approved.data);
}

export async function dismissReport(id: string): Promise<ActionResult> {
  const dismissed = await powerloom.POST("/api/problem-reports/received/{id}/dismiss", { params: { path: { id } } });

  return powerloomResult(dismissed, "Dismissed.");
}

// The record is made even when the reply fails: the reply error is then the message, the record reference stays in it.
export function approvedResult(approved: { recordRef: string | null; replied: boolean; replyError: string | null }): ActionResult {
  const record = approved.recordRef ? `Approved, record ${approved.recordRef}.` : "Approved.";

  if (approved.replyError) {
    return { ok: false, message: `${record} The reply was not sent: ${approved.replyError}` };
  }

  return { ok: true, message: approved.replied ? `${record} Reply sent.` : record };
}
