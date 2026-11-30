import type { AgentColorSource } from "@powerloom/ui";
import { agentColorOf } from "@/lib/agentColors";
import { agentDotsTitle } from "./agentDotsTitle";

interface AgentDotsProps {
  agents: string[];
  palette: AgentColorSource[];
  /** Agents that used it without having it: drawn as hollow dots. */
  unlisted?: string[];
}

// Who used something, as small dots in each agent's colour and their count (user decision 2026-10-18: a list of nine
// names doesn't fit a row); the names are in the tooltip. `palette` gives each agent its colour.
export function AgentDots({ agents, palette, unlisted = [] }: AgentDotsProps) {
  const total = agents.length + unlisted.length;

  if (total === 0) {
    return <span className="muted">–</span>;
  }

  return (
    <span className="agent-dots" title={agentDotsTitle(agents, unlisted)}>
      {agents.map((agent) => <i key={agent} style={{ background: agentColorOf(palette, agent) }} />)}
      {unlisted.map((agent) => <i key={agent} className="unlisted" style={{ borderColor: agentColorOf(palette, agent) }} />)}
      <span>{total} agent{total === 1 ? "" : "s"}</span>
    </span>
  );
}
