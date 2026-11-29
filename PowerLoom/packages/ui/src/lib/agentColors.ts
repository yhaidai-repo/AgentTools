import type { AgentColorSource } from "../models/AgentColorSource";
import { extraAgentHex } from "./extraAgentColors";

// The categorical palette has twelve hues (--series-1 … --series-12 in globals.css). Unless a colour is chosen for it, an
// agent's color is its slot in the config's order, so it keeps its color whatever the period shows; an agent past the
// palette gets a hue of its own (lib/extraAgentColors.ts), and the usage charts still fold those agents into "Other".
export const AGENT_COLOR_SLOTS = 12;

export const OTHER_AGENTS_COLOR = "var(--muted)";

export function agentColor(slot: number): string {
  return slot < AGENT_COLOR_SLOTS ? `var(--series-${slot + 1})` : extraAgentHex(slot - AGENT_COLOR_SLOTS);
}

// The one place an agent's colour is decided: the colour chosen for it, else the one of its slot in `agents` (the config's
// order); an agent that is not in the list gets the slot past the end.
export function agentColorOf(agents: readonly AgentColorSource[], agentId: string): string {
  return chosenColorOf(agents, agentId) ?? agentColor(agentSlotOf(agents, agentId));
}

export function chosenColorOf(agents: readonly AgentColorSource[], agentId: string): string | undefined {
  return agents.find((agent) => agent.id === agentId)?.color;
}

export function agentSlotOf(agents: readonly AgentColorSource[], agentId: string): number {
  const slot = agents.findIndex((agent) => agent.id === agentId);

  return slot < 0 ? agents.length : slot;
}
