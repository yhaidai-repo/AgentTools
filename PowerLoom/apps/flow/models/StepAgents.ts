// What a step row needs of the configured agents: their names and the config's order (an agent's colour slot).
export interface StepAgents {
  labels: ReadonlyMap<string, string>;
  order: readonly string[];
}
