import { actionGrantKey, hasActionGrant, type AgentCapabilities } from "@agenttools/config";
import { declarationOf, grantStateOf, type ListedUserAction, type VaultActionListing } from "@powerloom/core";
import type { CustomActionRow } from "@/models/CustomActionRow";
import type { CustomActionVault } from "@/models/CustomActionVault";
import { formatAge } from "./format";

/**
 * The agent's Custom actions by vault: every loaded action with the agent's grant of it, the build errors, and the
 * grants whose action isn't loaded, so a person can take them away. Vaults with none of these are left out.
 */
export function customActionVaults(listings: VaultActionListing[], capabilities: AgentCapabilities, now = new Date()): CustomActionVault[] {
  const grantedVaults = Object.keys(capabilities.actionGrants ?? {}).map(vaultOf);
  const names = [...new Set([...listings.map((listing) => listing.vault), ...grantedVaults])].sort((left, right) => left.localeCompare(right));
  const vaults = names.map((vault) => vaultPart(vault, listings.find((listing) => listing.vault === vault), capabilities, now));

  return vaults.filter((vault) => vault.rows.length > 0 || vault.errors.length > 0);
}

function vaultPart(vault: string, listing: VaultActionListing | undefined, capabilities: AgentCapabilities, now: Date): CustomActionVault {
  const loaded = (listing?.actions ?? []).map((action) => loadedRow(vault, action, capabilities));
  const missing = missingRows(vault, loaded, capabilities);

  return {
    vault,
    loadedAgo: listing ? formatAge(now.getTime() - Date.parse(listing.loadedAt)) : null,
    rows: [...loaded, ...missing],
    errors: listing?.errors ?? [],
  };
}

function loadedRow(vault: string, action: ListedUserAction, capabilities: AgentCapabilities): CustomActionRow {
  const key = actionGrantKey(vault, action.name);
  const declaration = declarationOf(action);

  return { key, name: action.name, declaration, state: grantStateOf(capabilities, key, declaration), listed: action };
}

function missingRows(vault: string, loaded: CustomActionRow[], capabilities: AgentCapabilities): CustomActionRow[] {
  const shown = new Set(loaded.map((row) => row.key));
  const ofVault = actionGrantKey(vault, "");

  return Object.entries(capabilities.actionGrants ?? {})
    .filter(([key]) => key.startsWith(ofVault) && !shown.has(key) && hasActionGrant(capabilities, key))
    .map(([key, declaration]) => ({ key, name: key.slice(ofVault.length), declaration, state: grantStateOf(capabilities, key, declaration), listed: null }));
}

function vaultOf(key: string): string {
  return key.slice(key.indexOf(":") + 1, key.indexOf("/"));
}
