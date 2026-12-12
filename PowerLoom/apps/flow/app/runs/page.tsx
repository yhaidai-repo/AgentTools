import { periodStart, type RunListFilter } from "@powerloom/core";
import { RunsList, outcomeKeyOf } from "@powerloom/ui";
import { NoVault } from "@/components/NoVault";
import { RunsFilters } from "@/components/RunsFilters";
import { loadAgentColors } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { runHrefs } from "@/lib/runHrefs";
import { loadRunList, loadRunShares } from "@/lib/runList";
import { resolveRunScope } from "@/lib/runScope";
import { runsPeriodOf } from "@/lib/runsPeriod";
import { runsUrl } from "@/lib/runsUrl";
import type { RunScope } from "@/models/RunScope";
import type { RunsParams } from "@/models/RunsParams";
import { rerunSelected } from "./actions";

export const dynamic = "force-dynamic";

// Flow's runs: the agent runs of flow executions' tasks, newest first, narrowed by `?flow=<id>` or `?execution=<id>`
// (a chip that removes the scope), the period and the agent; then the runs list every app shares (KI-025).
export default async function RunsPage({ searchParams }: { searchParams: Promise<RunsParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Runs" />;
  }

  const params = await searchParams;
  const scope = await resolveRunScope(params, vault);
  const range = runsPeriodOf(params.range, scope);
  const colors = await loadAgentColors();
  const agents = colors.map((choice) => choice.id);
  const agent = agents.find((choice) => choice === params.agent) ?? "";
  const outcome = outcomeKeyOf(params.outcome);
  const list = await loadRunList(filterOf(scope, range, agent), await runsStartOf(scope, range, vault), vault, { outcome, page: params.page, size: params.size });
  const keep = { ...(scope ? { [scope.kind]: scope.id } : {}), range, agent, outcome };

  return (
    <div className="ui-views">
      <h1>Runs</h1>
      <RunsFilters scope={scope} range={range} agent={agent} outcome={outcome} agents={agents} labels={colors} />
      <RunsList list={list} outcome={outcome} shares={await loadRunShares()} palette={colors} hrefs={runHrefs} rerunSelected={rerunSelected} hrefOf={(change) => runsUrl({ ...keep, ...change })} />
    </div>
  );
}

// An execution lists from its own start; everything else from the period's.
function runsStartOf(scope: RunScope | null, range: string, vault: string): Promise<Date> {
  return scope?.startedAt ? Promise.resolve(scope.startedAt) : periodStart(getDb(), range, vault);
}

// Only flow work when no scope is set: the web app's Runs tab lists every agent run.
function filterOf(scope: RunScope | null, range: string, agent: string): RunListFilter {
  return { agent, range, outcome: "", flowId: scope?.kind === "flow" ? scope.id : undefined, executionId: scope?.kind === "execution" ? scope.id : undefined, flowRunsOnly: true };
}
