import type { components, PowerLoomClient } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

export type CleanupReport = components["schemas"]["CleanupReport"];

// The vault's last cleanup report, for the line under the cleanup card; null before the first run or while PowerLoom
// isn't reachable (the card still shows its settings).
export async function loadCleanupLastRun(vault: string, client: PowerLoomClient = powerloom): Promise<CleanupReport | null> {
  try {
    const { data } = await client.GET("/api/vaults/{vault}/cleanup", { params: { path: { vault } } });

    return data?.lastReport ?? null;
  } catch {
    return null;
  }
}
