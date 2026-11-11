"use server";

import { clearProviderLimitCommand, pauseAgentsCommand, runAgentCommand } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebCommand } from "@/lib/commandContext";
import type { ActionResult } from "@/models/ActionResult";
import { messageResult } from "@/lib/messageResult";

// Kill switch through agent.pause (the command a chat uses too); resuming also clears a pause until a set time and the provider usage-limit holds.
export async function setAgentsPaused(paused: boolean): Promise<ActionResult> {
  const changed = await runWebCommand(pauseAgentsCommand, { paused });

  if (!changed.ok) {
    return { ok: false, message: changed.error };
  }

  revalidatePath("/agents");

  return { ok: true, message: paused ? "All agents paused." : "Agents resumed." };
}

// Clear on a provider's usage-limit banner (agent.clearLimit): only that provider's hold ends, a pause of all agents stays.
export async function clearProviderLimit(provider: string): Promise<ActionResult> {
  const cleared = await runWebCommand(clearProviderLimitCommand, { provider });

  if (!cleared.ok) {
    return { ok: false, message: cleared.error };
  }

  revalidatePath("/agents");

  return { ok: true, message: "Cleared." };
}

// Same as the agent's schedule: PowerLoom validates the agent's open tasks and starts the valid ones.
export async function runAgentNow(agentId: string): Promise<ActionResult> {
  const dispatched = await runWebCommand(runAgentCommand, { id: agentId });

  return messageResult(dispatched);
}
