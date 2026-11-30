import type { VaultIntegrations } from "@powerloom/core";

export type SyncCard = "pbiSync" | "mailSync" | "linkJob" | "pullRequests";

// The Sync tab's cards of a vault, in order. The mail sync (New mail flows, trusted addresses) needs no integration; the
// PBI sync and the meeting-mail link job need Azure DevOps; pull requests need Azure DevOps or GitHub.
export function syncCardsOf(integrations: VaultIntegrations): SyncCard[] {
  const adoCards: SyncCard[] = integrations.ado ? ["pbiSync"] : [];
  const linkJob: SyncCard[] = integrations.ado ? ["linkJob"] : [];
  const pullRequests: SyncCard[] = integrations.ado || integrations.github ? ["pullRequests"] : [];

  return [...adoCards, "mailSync", ...linkJob, ...pullRequests];
}
