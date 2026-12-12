import { LinkPicker, RunsList, agentLabelOf, outcomeKeyOf } from "@powerloom/ui";
import type { ReactNode } from "react";
import { PeriodPicker } from "@/components/PeriodPicker";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { periodStart } from "@/lib/periodStart";
import { periodOf } from "@/lib/ranges";
import { loadRunList } from "@/lib/runList";
import { runHrefs } from "@/lib/runHrefs";
import { loadRunShares } from "@/lib/subscription";
import { rerunSelected } from "../runs/actions";

type RunsParams = { agent?: string; range?: string; outcome?: string; page?: string; size?: string };

// Every agent's runs (user decision 2026-10-18: a tab of Agents, no longer a page): the period and the agent in the tab
// bar, then the runs list every app shares (KI-025).
export async function RunsTab({ vault, params, tabs }: { vault: string; params: RunsParams; tabs: ReactNode }) {
  const range = periodOf(params.range);
  const colors = await loadAgentColors();
  const agents = colors.map((agent) => agent.id);
  const agent = agents.find((choice) => choice === params.agent) ?? "";
  const outcome = outcomeKeyOf(params.outcome);
  const list = await loadRunList({ agent, range, outcome: "" }, await periodStart(range, vault), vault, { outcome, page: params.page, size: params.size });
  const keep = { tab: "runs", range, agent, outcome };

  return (
    <>
      <div className="tab-bar">
        {tabs}
        <div className="tab-filters">
          <PeriodPicker value={range} path="/agents" keep={{ tab: "runs", agent, outcome }} />
          <LinkPicker label="Agent" value={agent} choices={[{ key: "", label: "All agents", href: agentsUrl({ ...keep, agent: "" }) }, ...agents.map((id) => ({ key: id, label: agentLabelOf(colors, id), href: agentsUrl({ ...keep, agent: id }) }))]} />
        </div>
      </div>
      <RunsList list={list} outcome={outcome} shares={await loadRunShares()} palette={colors} hrefs={runHrefs} rerunSelected={rerunSelected} hrefOf={(change) => agentsUrl({ ...keep, ...change })} />
    </>
  );
}
