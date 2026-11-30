import type { PowerLoomDb } from "@powerloom/db";
import type { AdoSettings } from "./models/AdoSettings";
import type { VaultIntegrations } from "./models/VaultIntegrations";
import { isAdoActive, isGitHubActive, readAdoSettings, readGitHubSettings } from "./settings";

// The one place that says whether a vault has Azure DevOps or GitHub: the web, flow and config apps, the agents' tool
// offers and the chat's commands all ask it, so a vault without the integration shows and offers nothing of it.
export async function readVaultIntegrations(db: PowerLoomDb, vault: string): Promise<VaultIntegrations> {
  return {
    ado: (await readActiveAdoSettings(db, vault)) !== null,
    github: isGitHubActive(await readGitHubSettings(db, vault)),
  };
}

// The vault's Azure DevOps settings for a link or a call, null unless the integration is on and complete.
export async function readActiveAdoSettings(db: PowerLoomDb, vault: string): Promise<AdoSettings | null> {
  const settings = await readAdoSettings(db, vault);

  return isAdoActive(settings) ? settings : null;
}
