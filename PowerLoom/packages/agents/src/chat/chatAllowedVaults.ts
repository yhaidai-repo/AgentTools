import type { AgentConfigStore } from "@agenttools/config";
import { readVaults } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

/**
 * A chat session's vaults (user decision 2026-12-03): its own, then the active vaults the Other vaults for chats setting
 * allows for it. Read again at each call, so a changed setting applies to the open sessions at once.
 */
export function chatAllowedVaults(config: Pick<AgentConfigStore, "get">, db: PowerLoomDb, agentId: string, session: string): () => Promise<string[]> {
  return async () => [session, ...(await activeGrantedVaults(config, db, agentId, session))];
}

// The vaults are read only when the setting names one: most sessions use their own vault only.
async function activeGrantedVaults(config: Pick<AgentConfigStore, "get">, db: PowerLoomDb, agentId: string, session: string): Promise<string[]> {
  const granted = await grantedVaults(config, agentId, session);

  if (granted.length === 0) {
    return [];
  }

  const active = new Set((await readVaults(db)).map((vault) => vault.name));

  return granted.filter((vault) => active.has(vault));
}

async function grantedVaults(config: Pick<AgentConfigStore, "get">, agentId: string, session: string): Promise<string[]> {
  const stored = await config.get(agentId);

  return (stored?.capabilities.vaultAccess?.[session] ?? []).filter((vault) => vault !== session);
}
