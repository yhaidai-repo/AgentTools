import type { PostgresAgentConfigStore } from "@agenttools/config";
import { CHAT_HOLDER, type Outcome } from "@powerloom/core";
import { withVaultAccess } from "./chatVaultAccess";

const MAX_ATTEMPTS = 8;

/**
 * Saves the other vaults of one vault on the Chat agent, and nothing else of it. Another writer's change in between
 * (a save of the agent's own form) makes the write fail, so it is read and applied again.
 */
export async function saveChatVaultAccess(store: Pick<PostgresAgentConfigStore, "get" | "saveIfUnchanged">, vault: string, allowed: string[]): Promise<Outcome<null>> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const saved = await saveOnce(store, vault, allowed);

    if (saved !== "conflict") {
      return saved;
    }
  }

  return { ok: false, error: "The Chat agent changed repeatedly while saving. Switch it again." };
}

async function saveOnce(store: Pick<PostgresAgentConfigStore, "get" | "saveIfUnchanged">, vault: string, allowed: string[]): Promise<Outcome<null> | "conflict"> {
  const current = await store.get(CHAT_HOLDER);

  if (!current) {
    return { ok: false, error: "The Chat agent doesn't exist." };
  }

  const isSaved = await store.saveIfUnchanged(current, withVaultAccess(current, vault, allowed));

  return isSaved ? { ok: true, value: null } : "conflict";
}
