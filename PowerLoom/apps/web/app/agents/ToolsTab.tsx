import { agentLabelOf } from "@powerloom/ui";
import type { ReactNode } from "react";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { LinkPicker } from "@/components/LinkPicker";
import { PeriodPicker } from "@/components/PeriodPicker";
import { SegLinks } from "@/components/SegLinks";
import { agentsUrl } from "@/lib/agentsUrl";
import { toolSortOf } from "@/lib/capabilityView";
import { getAgentConfig } from "@/lib/agentConfig";
import { getDb } from "@/lib/db";
import { periodStart } from "@/lib/periodStart";
import { periodOf } from "@/lib/ranges";
import { ALL_AGENTS, agentChoices, agentSelection } from "@/lib/toolUsage";
import { CallsView } from "./CallsView";
import { CapabilitiesView } from "./CapabilitiesView";

const CALLS_VIEW = "calls";

const VIEWS = [
  { key: "capabilities", label: "Capabilities" },
  { key: CALLS_VIEW, label: "Calls" },
];

type ToolsParams = { range?: string; agent?: string; page?: string; size?: string; view?: string; sort?: string; group?: string };

// What agents and chats can reach outside (user decision 2026-11-11): the capabilities as two panes, or the calls with
// the reported problems as a view of their own, so neither crowds the other.
export async function ToolsTab({ vault, params, tabs }: { vault: string; params: ToolsParams; tabs: ReactNode }) {
  const range = periodOf(params.range);
  const configured = (await getAgentConfig().list()).map((definition) => definition.id);
  const agents = await agentChoices(getDb(), vault, configured);
  const { agent, unknown } = agentSelection(agents, params.agent);
  const since = await periodStart(range, vault);
  const view = params.view === CALLS_VIEW ? CALLS_VIEW : VIEWS[0].key;
  const palette = await loadAgentColors();
  const keep = keptChoices({ range, agent, view, sort: params.sort, group: params.group });

  return (
    <>
      <div className="tab-bar">
        {tabs}
        <SegLinks name="view" value={view} options={VIEWS} path="/agents" keep={withoutChoice(keep, "view")} small />
        <div className="tab-filters">
          <PeriodPicker value={range} path="/agents" keep={withoutChoice(keep, "range")} />
          <LinkPicker label="Agent" value={agent} choices={agents.map((choice) => ({ key: choice, label: choice === ALL_AGENTS ? "All agents" : agentLabelOf(palette, choice), href: agentsUrl({ ...keep, agent: choice }) }))} />
        </div>
      </div>
      {unknown && <p className="hint">No agent {unknown}. Showing all agents.</p>}
      {view === CALLS_VIEW
        ? <CallsView vault={vault} since={since} agent={agent} palette={palette} page={params.page} size={params.size} keep={keep} />
        : <CapabilitiesView vault={vault} since={since} agent={agent} palette={palette} sort={toolSortOf(params.sort)} group={params.group} keep={keep} />}
    </>
  );
}

// The tab's choices a link keeps when it changes another one; the ones not made stay out of the URL.
function keptChoices(choices: Record<string, string | undefined>): Record<string, string> {
  const made = Object.entries(choices).filter((entry): entry is [string, string] => entry[1] !== undefined);

  return { tab: "tools", ...Object.fromEntries(made) };
}

function withoutChoice(choices: Record<string, string>, name: string): Record<string, string> {
  return Object.fromEntries(Object.entries(choices).filter(([key]) => key !== name));
}
