import type { AgentColorSource } from "@powerloom/ui";
import { readVaultIntegrations, type CapabilityKey } from "@powerloom/core";
import { Panel } from "@/components/Panel";
import { BarLegend } from "@/components/StackedBar";
import { agentsUrl } from "@/lib/agentsUrl";
import { CALL_OUTCOMES } from "@/lib/callOutcomes";
import { getAgentConfig } from "@/lib/agentConfig";
import { capabilityTools, connectionsByTool, groupsOfVault, inOrderOf, selectedGroup, toolOwners } from "@/lib/capabilityView";
import { getDb } from "@/lib/db";
import { ALL_AGENTS, loadToolCallCounts, loadToolConnectionCounts, ownedActions, readKnownTools, readToolOffers, readVaultActionListings, toolCatalog, toolsOfAgent } from "@/lib/toolUsage";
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
// tools on the right. Every tool PowerLoom has is listed, used or not (user decision 2026-11-30); the agents are
// the ones whose Config grants it; the vault's own actions come from its loaded manifests. Azure DevOps and GitHub are
// groups only of a vault that has the integration (or called their tools in the period).
export async function CapabilitiesView({ vault, since, agent, palette, sort, group, keep }: CapabilitiesViewProps) {
  const db = getDb();
  const agents = await getAgentConfig().list();
  const actions = ownedActions(agents);
  const listing = (await readVaultActionListings(db)).find((vaultListing) => vaultListing.vault === vault) ?? null;
  const offers = await readToolOffers(db, vault);
  const known = await readKnownTools(db, vault);
  const integrations = await readVaultIntegrations(db, vault);
  const groupsFor = async (forAgent: string) => groupsOfVault(capabilityTools(toolsOfAgent(toolCatalog(offers, await loadToolCallCounts(db, vault, since, forAgent), known, agents, undefined, listing), forAgent), sort, actions), integrations);
  const groups = agent === ALL_AGENTS ? await groupsFor(agent) : inOrderOf(await groupsFor(agent), (await groupsFor(ALL_AGENTS)).map((group) => group.key));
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
        <ToolRows sections={selected.sections} owners={toolOwners(selected.tools, actions)} connections={connections} palette={palette} agent={agent} />
        <p className="capability-legend"><span className="mcp-tag">MCP</span> offered to chats over PowerLoom&apos;s MCP server · no tag: agent runs only · <span className="effect-tag writes">writes</span> changes something · <span className="effect-tag deletes">deletes</span> hard to undo</p>
      </Panel>
    </div>
  );
}
