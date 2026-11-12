import { agentColorOf } from "../lib/agentColors";
import type { AgentColorSource } from "../models/AgentColorSource";

// An agent's id in its colour (the chosen one, else its slot in the config's order, as on the Dashboard).
export function AgentTag({ agent, palette }: { agent: string; palette: AgentColorSource[] }) {
  return <span className="agent-tag" style={{ "--c": agentColorOf(palette, agent) } as React.CSSProperties}>{agent}</span>;
}
