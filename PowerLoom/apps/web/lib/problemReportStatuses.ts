import type { components } from "@powerloom/client";

export type ReceivedReportSummary = components["schemas"]["ReceivedReportSummary"];

type ReplyState = Pick<components["schemas"]["ReceivedReportDetail"], "status" | "repliedAt" | "replySkippedAt">;

export const REPORT_STATUSES = ["proposed", "received", "approving", "approved", "dismissed", "refused"];

const OPEN_STATUSES = ["proposed", "received"];

export function isOpenReport(status: string): boolean {
  return OPEN_STATUSES.includes(status);
}

export function canApprove(status: string): boolean {
  return isOpenReport(status);
}

// A dismissed report stays dismissed. One being approved, or approved and answered (or approved without a reply), was acted
// on; an approved one whose reply never went out can still be set aside.
export function canDismiss(report: ReplyState): boolean {
  return canSendReply(report) || !["approving", "approved", "dismissed"].includes(report.status);
}

// An approved report whose reply was meant but never went out. One approved without a reply is settled.
export function canSendReply(report: ReplyState): boolean {
  return report.status === "approved" && !report.repliedAt && !report.replySkippedAt;
}

// The status the list asks the backend for; an unknown or missing one shows every report.
export function statusOf(raw: string | undefined): string | undefined {
  return REPORT_STATUSES.find((status) => status === raw);
}

// What waits for the author first (proposed, received), the newest report first within each group.
export function orderReports(reports: ReceivedReportSummary[]): ReceivedReportSummary[] {
  return [...reports].sort((a, b) => openRank(a) - openRank(b) || Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
}

function openRank(report: ReceivedReportSummary): number {
  return isOpenReport(report.status) ? 0 : 1;
}
