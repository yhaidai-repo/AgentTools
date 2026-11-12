// What an agent's colour is worked out from: its id, in the config's order, and the colour chosen for it (`#rrggbb`).
// An AgentDefinition fits it as it is.
export interface AgentColorSource {
  id: string;
  color?: string;
}
