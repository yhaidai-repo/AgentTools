import { loadDevHubState, readDevHubView, type DevHubState } from "@powerloom/core";
import { getDb } from "./db";

// Whether the DevHub the vault uses answers right now; null while the vault has DevHub switched off, since nothing there
// depends on it.
export async function loadVaultDevHubState(vault: string): Promise<DevHubState | null> {
  const view = await readDevHubView(getDb(), vault);

  return view.enabled ? loadDevHubState(view) : null;
}
