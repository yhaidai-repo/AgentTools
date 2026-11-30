// What an agent's colour and name are worked out from: its id, in the config's order, the colour chosen for it (`#rrggbb`) and its
// label (the name people read: Research, Review). An AgentDefinition fits it as it is.
export interface AgentColorSource {
  id: string;
  color?: string;
  label?: string;
}
