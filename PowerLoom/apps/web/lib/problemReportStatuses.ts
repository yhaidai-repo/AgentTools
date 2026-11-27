import type { components } from "@powerloom/client";

export type ReceivedReportSummary = components["schemas"]["ReceivedReportSummary"];

export const REPORT_STATUSES = ["proposed", "received", "approved", "dismissed", "refused"];

const OPEN_STATUSES = ["proposed", "received"];

export function isOpenReport(status: string): boolean {
  return OPEN_STATUSES.includes(status);
}

export function canApprove(status: string): boolean {
  return isOpenReport(status);
}

// A dismissed report stays dismissed and an approved one already has its record.
export function canDismiss(status: string): boolean {
  return status !== "approved" && status !== "dismissed";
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
