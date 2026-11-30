import { loadDevHubState, readDevHubView } from "@powerloom/core";
import type { VaultDevHub } from "@/models/VaultDevHub";
import { getDb } from "./db";

// Asks the DevHub the vault would use, whether the vault switched it on or not: an old "read" of it must not show green
// while it doesn't answer (the Configuration page asks the same way).
export async function loadVaultDevHubState(vault: string): Promise<VaultDevHub> {
  const view = await readDevHubView(getDb(), vault);

  return { state: await loadDevHubState(view), isUsed: view.enabled };
}
