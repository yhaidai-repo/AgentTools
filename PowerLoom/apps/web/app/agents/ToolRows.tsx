import type { ToolConnectionCount } from "@powerloom/core";
import { AgentDots } from "@/components/AgentDots";
import { StackedBar } from "@/components/StackedBar";
import { outcomeParts } from "@/lib/callOutcomes";
import { isOfferedToChats, type ToolCatalogRow } from "@/lib/toolUsage";
import { ToolDetail } from "./ToolDetail";

interface ToolRowsProps {
  tools: ToolCatalogRow[];
  connections: Map<string, ToolConnectionCount[]>;
  palette: string[];
}

// The chosen group's tools: name, what it does, MCP when chats get it, calls in the period by outcome, and the agents
// that called it; a row opens its parameters and the connections it reached.
export function ToolRows({ tools, connections, palette }: ToolRowsProps) {
  if (tools.length === 0) {
    return <p className="hint">No run or chat has been given a tool of this group yet.</p>;
  }

  return (
    <div className="tool-rows">
      <div className="tool-row-head" aria-hidden="true">
        <span>Tool</span>
        <span>What it does</span>
        <span />
        <span className="num">Calls</span>
        <span>Agents</span>
      </div>
      {tools.map((tool) => <ToolRow key={tool.name} tool={tool} connections={connections.get(tool.name) ?? []} palette={palette} />)}
    </div>
  );
}

function ToolRow({ tool, connections, palette }: { tool: ToolCatalogRow; connections: ToolConnectionCount[]; palette: string[] }) {
  return (
    <details className="tool-row">
      <summary>
        <span className="tool-name">{tool.name}</span>
        <span className="tool-summary" title={tool.summary}>{tool.summary}</span>
        <span>{isOfferedToChats(tool) && <span className="mcp-tag">MCP</span>}</span>
        <span className="tool-calls">{tool.calls > 0 ? <StackedBar parts={outcomeParts(tool)} /> : <span className="num muted">0</span>}</span>
        <span className="tool-agents"><AgentDots agents={tool.callers} palette={palette} /></span>
      </summary>
      <ToolDetail parameters={tool.parameters} connections={connections} />
    </details>
  );
}
