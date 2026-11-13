import type { AgentColorSource } from "@powerloom/ui";

// What a step row needs of the configured agents: their names, and their colours in the config's order.
export interface StepAgents {
  labels: ReadonlyMap<string, string>;
  colors: readonly AgentColorSource[];
}
