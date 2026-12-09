import { powerloom } from "./powerloom";
import type { Attention } from "./systemStatus";

// Empty when PowerLoom doesn't answer: the reviews are still listed.
export async function loadPullRequestSyncFailures(vault: string): Promise<Attention[]> {
  try {
    const { data } = await powerloom.GET("/api/status/pull-request-sync-failures", { params: { query: { vault } } });

    return data ?? [];
  } catch {
    return [];
  }
}
