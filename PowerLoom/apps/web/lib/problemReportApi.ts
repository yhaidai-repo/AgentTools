import { powerloom, powerloomResult } from "@/lib/powerloom";
import { buildApproveRequest, buildReplyRequest } from "@/lib/approveRequest";
import type { ActionResult } from "@/models/ActionResult";

// A decision on a report is a person's: the API takes it only with this actor.
const PERSON = { "X-PowerLoom-Actor": "human" };

export async function approveReport(id: string, form: FormData, withReply: boolean): Promise<ActionResult> {
  const approved = await powerloom.POST("/api/problem-reports/received/{id}/approve", { params: { path: { id }, header: PERSON }, body: buildApproveRequest(form, withReply) });

  if (!approved.data) {
    return powerloomResult(approved, "");
  }

  return approvedResult(approved.data);
}

export async function dismissReport(id: string): Promise<ActionResult> {
  const dismissed = await powerloom.POST("/api/problem-reports/received/{id}/dismiss", { params: { path: { id }, header: PERSON } });

  return powerloomResult(dismissed, "Dismissed.");
}

export async function sendReportReply(id: string, form: FormData): Promise<ActionResult> {
  const sent = await powerloom.POST("/api/problem-reports/received/{id}/reply", { params: { path: { id }, header: PERSON }, body: buildReplyRequest(form) });

  if (!sent.data) {
    return powerloomResult(sent, "");
  }

  return sentReplyResult(sent.data);
}

export function sentReplyResult(sent: { replied: boolean; replyError: string | null }): ActionResult {
  if (sent.replyError) {
    return { ok: false, message: `The reply was not sent: ${sent.replyError}` };
  }

  return { ok: true, message: "Reply sent." };
}

// The record is made even when the reply fails: the reply error is then the message, the record reference stays in it.
export function approvedResult(approved: { recordRef: string | null; replied: boolean; replyError: string | null }): ActionResult {
  const record = approved.recordRef ? `Approved, record ${approved.recordRef}.` : "Approved.";

  if (approved.replyError) {
    return { ok: false, message: `${record} The reply was not sent: ${approved.replyError}` };
  }

  return { ok: true, message: approved.replied ? `${record} Reply sent.` : record };
}
