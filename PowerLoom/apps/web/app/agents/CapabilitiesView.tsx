import type { AgentColorSource } from "@powerloom/ui";
import type { CapabilityKey } from "@powerloom/core";
import { Panel } from "@/components/Panel";
import { BarLegend } from "@/components/StackedBar";
import { agentsUrl } from "@/lib/agentsUrl";
import { CALL_OUTCOMES } from "@/lib/callOutcomes";
import { getAgentConfig } from "@/lib/agentConfig";
import { capabilityTools, connectionsByTool, selectedGroup, toolOwners } from "@/lib/capabilityView";
import { getDb } from "@/lib/db";
import { loadToolCallCounts, loadToolConnectionCounts, ownedActions, readKnownTools, readToolOffers, toolCatalog, toolsOfAgent } from "@/lib/toolUsage";
import type { ToolSort } from "@/models/ToolSort";
import { CapabilityList } from "./CapabilityList";
import { ToolRows } from "./ToolRows";
import { ToolSortMenu } from "./ToolSortMenu";

interface CapabilitiesViewProps {
  vault: string;
  since: Date;
  agent: string;
  palette: AgentColorSource[];
  sort: ToolSort;
  /** The group the URL names; the first in the chosen order when none. */
  group: string | undefined;
  keep: Record<string, string>;
}

// PowerLoom's tools as bounded capabilities (user decision 2026-11-11): the groups on the left, the chosen group's
// tools on the right.
export async function CapabilitiesView({ vault, since, agent, palette, sort, group, keep }: CapabilitiesViewProps) {
  const db = getDb();
  const counts = await loadToolCallCounts(db, vault, since, agent);
  const actions = ownedActions(await getAgentConfig().list());
  const groups = capabilityTools(toolsOfAgent(toolCatalog(await readToolOffers(db, vault), counts, await readKnownTools(db, vault)), agent), sort, actions);
  const selected = selectedGroup(groups, group);
  const connections = connectionsByTool(await loadToolConnectionCounts(db, vault, since, agent));
  const groupHref = (key: CapabilityKey) => agentsUrl({ ...keep, sort, group: key });
  const sortHref = (choice: ToolSort) => agentsUrl({ ...keep, sort: choice, group });

  return (
    <div className="capability-view">
      <Panel>
        <CapabilityList groups={groups} selected={selected.key} hrefOf={groupHref} />
      </Panel>
      <Panel title={<span>{selected.name} <small>{selected.purpose}</small></span>} aside={<span className="capability-aside"><BarLegend parts={CALL_OUTCOMES} /><ToolSortMenu sort={sort} hrefOf={sortHref} /></span>}>
        <ToolRows tools={selected.tools} owners={toolOwners(selected.tools, actions)} connections={connections} palette={palette} />
        <p className="capability-legend"><span className="mcp-tag">MCP</span> offered to chats over PowerLoom&apos;s MCP server · no tag: agent runs only · <span className="effect-tag writes">writes</span> changes something · <span className="effect-tag deletes">deletes</span> hard to undo</p>
      </Panel>
    </div>
  );
}
