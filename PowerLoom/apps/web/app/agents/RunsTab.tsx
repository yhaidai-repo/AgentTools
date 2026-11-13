import { LinkPicker, OutcomePills, Pager, RerunForm, RunsTable, pagingOf } from "@powerloom/ui";
import type { ReactNode } from "react";
import { PeriodPicker } from "@/components/PeriodPicker";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { periodStart } from "@/lib/periodStart";
import { periodOf } from "@/lib/ranges";
import { RUN_OUTCOME_GROUPS, outcomeGroupOf } from "@/lib/runOutcomes";
import { loadRunList } from "@/lib/runList";
import { runHrefs } from "@/lib/runHrefs";
import { loadRunShares } from "@/lib/subscription";
import { rerunSelected } from "../runs/actions";

const PAGE_SIZES = [25, 50, 100];

type RunsParams = { agent?: string; range?: string; outcome?: string; page?: string; size?: string };

// Every agent's runs (user decision 2026-10-18: a tab of Agents, no longer a page): the period, the agent and the
// outcome as pills with counts, the runs in six columns, and Re-run for the selected ones' tasks.
export async function RunsTab({ vault, params, tabs }: { vault: string; params: RunsParams; tabs: ReactNode }) {
  const range = periodOf(params.range);
  const colors = await loadAgentColors();
  const agents = colors.map((agent) => agent.id);
  const agent = agents.find((choice) => choice === params.agent) ?? "";
  const outcome = RUN_OUTCOME_GROUPS.find((group) => group.key === params.outcome)?.key ?? "";
  const rows = await loadRunList({ agent, range, outcome: "" }, await periodStart(range, vault), vault);
  const shown = rows.filter((row) => outcome === "" || outcomeGroupOf(row.run.outcome) === outcome);
  const { page, size, pages } = pagingOf(shown.length, params, PAGE_SIZES);
  const keep = { tab: "runs", range, agent, outcome };

  return (
    <>
      <div className="tab-bar">
        {tabs}
        <div className="tab-filters">
          <PeriodPicker value={range} path="/agents" keep={{ tab: "runs", agent, outcome }} />
          <LinkPicker label="Agent" value={agent} choices={[{ key: "", label: "All agents", href: agentsUrl({ ...keep, agent: "" }) }, ...agents.map((id) => ({ key: id, label: id, href: agentsUrl({ ...keep, agent: id }) }))]} />
        </div>
      </div>
      <OutcomePills rows={rows} outcome={outcome} hrefOf={(next) => agentsUrl({ ...keep, outcome: next })} />
      {shown.length === 0 ? <p className="quiet-line">No runs match in this period.</p> : <RerunForm action={rerunSelected}><RunsTable rows={shown.slice((page - 1) * size, page * size)} shares={await loadRunShares()} palette={colors} hrefs={runHrefs} /></RerunForm>}
      {shown.length > size && <Pager page={page} size={size} sizes={PAGE_SIZES} pages={pages} total={shown.length} noun="runs" hrefOf={(change) => agentsUrl({ ...keep, page: change.page, size: change.size ?? size })} />}
    </>
  );
}
