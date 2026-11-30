import type { VaultIntegrations } from "@powerloom/core";

export type SyncCard = "pbiSync" | "mailSync" | "pullRequests";

// The Sync tab's cards of a vault, in order. The mail sync (New mail flows, trusted addresses) needs no integration, and with
// Azure DevOps it also holds the PBI link job; the PBI sync needs Azure DevOps; pull requests need Azure DevOps or GitHub.
export function syncCardsOf(integrations: VaultIntegrations): SyncCard[] {
  const adoCards: SyncCard[] = integrations.ado ? ["pbiSync"] : [];
  const pullRequests: SyncCard[] = integrations.ado || integrations.github ? ["pullRequests"] : [];

  return [...adoCards, "mailSync", ...pullRequests];
}
