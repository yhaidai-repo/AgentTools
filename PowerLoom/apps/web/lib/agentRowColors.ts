import { agentColorOf } from "@/lib/agentColors";
import type { AgentColorSource } from "@powerloom/ui";

// The colours of the agents a page shows, taken from the full configured list so a hidden (retired) agent never shifts the slots.
export function agentRowColors(shown: readonly { id: string }[], palette: readonly AgentColorSource[]): Map<string, string> {
  return new Map(shown.map((agent) => [agent.id, agentColorOf(palette, agent.id)]));
}
