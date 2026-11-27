import type { components } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";
import type { ReceivedReportSummary } from "@/lib/problemReportStatuses";

export type ReceivedReportDetail = components["schemas"]["ReceivedReportDetail"];

// The reports PowerLoom received, optionally of one status; empty while PowerLoom isn't reachable.
export async function loadReceivedReports(status?: string): Promise<ReceivedReportSummary[]> {
  try {
    const { data } = await powerloom.GET("/api/problem-reports/received", { params: { query: { status } }, cache: "no-store" });

    return data ?? [];
  } catch {
    return [];
  }
}

// One report with its fields, files and proposal; null when it is unknown or PowerLoom isn't reachable.
export async function loadReceivedReport(id: string): Promise<ReceivedReportDetail | null> {
  try {
    const { data } = await powerloom.GET("/api/problem-reports/received/{id}", { params: { path: { id } }, cache: "no-store" });

    return data ?? null;
  } catch {
    return null;
  }
}
