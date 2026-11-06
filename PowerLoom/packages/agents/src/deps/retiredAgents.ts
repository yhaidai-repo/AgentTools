import type { AgentConfigStore } from "@agenttools/config";

// A retired agent's stored definition stays for the runs that name it, but switched off, so it never takes the task types
// its successor took over (RETIRED_AGENT_IDS in @powerloom/core).
export async function disableRetiredAgents(store: Pick<AgentConfigStore, "get" | "save">, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    await disableRetired(store, id);
  }
}

async function disableRetired(store: Pick<AgentConfigStore, "get" | "save">, id: string): Promise<void> {
  const stored = await store.get(id);

  if (!stored?.enabled) {
    return;
  }

  await store.save({ ...stored, enabled: false, handles: [] });
}
