import type { components } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

export type StorageUsage = components["schemas"]["StorageUsage"];

// Sync → Artefact cleanup: what each store of the vault holds now; null when PowerLoom can't say, so the card still
// shows and saves its settings.
export async function readCleanupUsage(vault: string): Promise<StorageUsage | null> {
  try {
    const { data } = await powerloom.GET("/api/vaults/{vault}/cleanup/usage", { params: { path: { vault } } });

    return data ?? null;
  } catch {
    return null;
  }
}
