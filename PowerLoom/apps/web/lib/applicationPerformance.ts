import type { components } from "@powerloom/client";
import type { PerformanceService } from "@powerloom/core";
import { powerloom } from "./powerloom";

export type PerformanceHistory = components["schemas"]["PerformanceHistory"];

export async function loadApplicationPerformance(service: PerformanceService): Promise<PerformanceHistory | null> {
  try {
    const { data, response } = await powerloom.GET("/api/status/performance", { params: { query: { service } }, cache: "no-store" });
    return response.ok && data ? data : null;
  } catch {
    return null;
  }
}
