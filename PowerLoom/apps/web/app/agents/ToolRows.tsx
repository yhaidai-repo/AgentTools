import type { AgentColorSource } from "@powerloom/ui";
import { Fragment } from "react";
import type { ToolConnectionCount } from "@powerloom/core";
import { AgentDots } from "@/components/AgentDots";
import { StackedBar } from "@/components/StackedBar";
import { outcomeParts } from "@/lib/callOutcomes";
import { toolBadgeOf } from "@/lib/toolBadge";
import { isOfferedToChats, type ToolCatalogRow } from "@/lib/toolUsage";
import { ToolDetail } from "./ToolDetail";

interface ToolRowsProps {
  tools: ToolCatalogRow[];
  /** The tools belong to every agent run, so the Agents column says so instead of listing holders. */
  everyAgent: boolean;
  /** The owning agent's name of each owned tool (the Actions group). */
  owners: Map<string, string>;
  connections: Map<string, ToolConnectionCount[]>;
  palette: AgentColorSource[];
}

// The chosen group's tools: name, what it does, MCP when chats get it, calls in the period by outcome, and the agents
// whose Config grants it; a row opens its parameters and the connections it reached.
export function ToolRows({ tools, everyAgent, owners, connections, palette }: ToolRowsProps) {
  if (tools.length === 0) {
    return <p className="hint">No tool of this group for the agent chosen.</p>;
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
      {tools.map((tool) => <ToolRow key={tool.name} tool={tool} everyAgent={everyAgent} owner={owners.get(tool.name)} connections={connections.get(tool.name) ?? []} palette={palette} />)}
    </div>
  );
}

function ToolRow({ tool, everyAgent, owner, connections, palette }: { tool: ToolCatalogRow; everyAgent: boolean; owner: string | undefined; connections: ToolConnectionCount[]; palette: AgentColorSource[] }) {
  return (
    <details className="tool-row">
      <summary>
        <span className="tool-name" title={owner ? `${tool.name} · ${owner}` : tool.name}><NameWithBreaks name={tool.name} /><EffectTag tool={tool} />{owner && <span className="tool-owner"> · {owner}</span>}</span>
        <span className="tool-summary" title={tool.summary}>{tool.summary}</span>
        <span>{isOfferedToChats(tool) && <span className="mcp-tag">MCP</span>}</span>
        <span className="tool-calls">{tool.calls > 0 ? <StackedBar parts={outcomeParts(tool)} /> : <span className="num muted">0</span>}</span>
        <span className="tool-agents">{everyAgent ? <span className="muted">every agent</span> : <AgentDots agents={tool.holders} palette={palette} />}</span>
      </summary>
      <ToolDetail source={tool.source} parameters={tool.parameters} connections={connections} />
    </details>
  );
}

// A long name (the Azure MCP server's) wraps after an underscore instead of being cut, so two names that start the same
// stay apart.
function NameWithBreaks({ name }: { name: string }) {
  const parts = name.split("_");

  return parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 && <>_<wbr /></>}</Fragment>);
}

function EffectTag({ tool }: { tool: ToolCatalogRow }) {
  const badge = toolBadgeOf(tool.annotations);

  return badge && <span className={`effect-tag ${badge}`}>{badge}</span>;
}
