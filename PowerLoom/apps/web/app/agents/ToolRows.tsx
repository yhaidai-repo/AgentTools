import type { AgentColorSource } from "@powerloom/ui";
import { Fragment } from "react";
import { isLoggedAccess, type ToolConnectionCount } from "@powerloom/core";
import { AgentDots } from "@/components/AgentDots";
import { StackedBar } from "@/components/StackedBar";
import { outcomeParts } from "@/lib/callOutcomes";
import { toolBadgeOf } from "@/lib/toolBadge";
import { agentsOf, ALL_AGENTS, isOfferedToChats, type ToolCatalogRow } from "@/lib/toolUsage";
import type { ToolSection } from "@/models/ToolSection";
import { ToolDetail } from "./ToolDetail";

interface ToolRowsProps {
  /** The chosen group's tools, in the sections it shows. */
  sections: ToolSection[];
  /** The owning agent's name of each owned tool (the Actions group). */
  owners: Map<string, string>;
  connections: Map<string, ToolConnectionCount[]>;
  palette: AgentColorSource[];
  /** The agent the tab is filtered to; all agents when none. */
  agent: string;
}

// The chosen group's tools: name, what it does, MCP when chats get it, calls in the period by outcome, and the agents
// whose Config grants it (or, filtered to one agent, whether that one has it); a row opens its parameters and the connections it reached.
export function ToolRows({ sections, owners, connections, palette, agent }: ToolRowsProps) {
  if (sections.length === 0) {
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
      {sections.map((section) => (
        <Fragment key={section.title ?? ""}>
          {section.title && <h3 className="tool-section-title">{section.title}</h3>}
          {section.tools.map((tool) => <ToolRow key={tool.name} tool={tool} owner={owners.get(tool.name)} connections={connections.get(tool.name) ?? []} palette={palette} agent={agent} />)}
        </Fragment>
      ))}
    </div>
  );
}

function ToolRow({ tool, owner, connections, palette, agent }: { tool: ToolCatalogRow; owner: string | undefined; connections: ToolConnectionCount[]; palette: AgentColorSource[]; agent: string }) {
  return (
    <details className="tool-row">
      <summary>
        <span className="tool-name" title={owner ? `${tool.name} · ${owner}` : tool.name}><NameWithBreaks name={tool.name} /><EffectTag tool={tool} />{isLoggedAccess(tool) && <span className="effect-tag" title="Logged by PowerLoom itself; no agent calls it as a tool">logged access</span>}{owner && <span className="tool-owner"> · {owner}</span>}</span>
        <span className="tool-summary" title={tool.summary}>{tool.summary}</span>
        <span>{isOfferedToChats(tool) && <span className="mcp-tag">MCP</span>}</span>
        <span className="tool-calls">{tool.calls > 0 ? <StackedBar parts={outcomeParts(tool)} /> : <span className="num muted">0</span>}</span>
        <span className="tool-agents">{agent === ALL_AGENTS ? <AgentDots agents={agentsOf(tool)} palette={palette} /> : <HoldingMark holds={tool.holders.includes(agent)} called={tool.callers.includes(agent)} agent={agent} />}</span>
      </summary>
      <ToolDetail source={tool.source} parameters={tool.parameters} connections={connections} />
    </details>
  );
}

// With one agent chosen the column answers for that agent: its Config grants the tool, or it only called it.
function HoldingMark({ holds, called, agent }: { holds: boolean; called: boolean; agent: string }) {
  if (holds) {
    return <span className="tool-held" title={`${agent}'s Config grants this tool`}>✓ has it</span>;
  }

  return called ? <span className="muted" title={`${agent} called this tool in the period; its Config does not grant it`}>called</span> : <span className="muted" title={`${agent}'s Config does not grant this tool`}>–</span>;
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
