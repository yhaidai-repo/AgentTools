import { z } from "zod";
import type { Command } from "../models/Command";

// The Agents page's Clear on a provider's usage-limit banner: that provider's agents may start again now.
export const clearProviderLimitCommand: Command<{ provider: string }, { provider: string }> = {
  name: "agent.clearLimit",
  description: "End the hold a provider's usage limit put on its agents (agent_global shows the holds in providerLimits): its agents start again at their next dispatch, and if the limit is still on, the next run that hits it holds the provider again. Only that provider is touched; a pause of all agents and the other providers' holds stay. Confirm with the user first.",
  input: z.object({ provider: z.string().min(1).describe("The provider id of the hold, as agent_global lists it, e.g. openai-codex or anthropic") }),
  async run(context, input) {
    if (!context.agents) {
      return { ok: false, error: "Agents can't be changed from here (no agent store)." };
    }

    await context.agents.clearProviderLimits(input.provider);

    return { ok: true, value: { provider: input.provider } };
  },
};
