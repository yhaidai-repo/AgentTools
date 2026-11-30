import { PERIODS } from "@powerloom/core";
import { LinkPicker, SegLinks, agentLabelOf, type AgentColorSource } from "@powerloom/ui";
import { runsUrl } from "@/lib/runsUrl";
import type { RunScope } from "@/models/RunScope";
import { ScopeChip } from "./ScopeChip";

interface RunsFiltersProps {
  scope: RunScope | null;
  range: string;
  agent: string;
  outcome: string;
  agents: string[];
  /** The agents with their labels: the picker names an agent by its label. */
  labels?: readonly AgentColorSource[];
}

const PERIOD_OPTIONS = PERIODS.map(({ key, label }) => ({ key, label }));

// The Runs page's filters: the scope chip (removable), the period (not for an execution, which lists from its own start)
// and the agent. Each choice lives in the address.
export function RunsFilters({ scope, range, agent, outcome, agents, labels = [] }: RunsFiltersProps) {
  const scoped = scope ? { [scope.kind]: scope.id } : {};
  const keep = { ...scoped, range, agent, outcome };

  return (
    <div className="tab-bar">
      {scope && <ScopeChip kind={scope.kind} label={scope.label} clearHref={runsUrl({ range, agent, outcome })} />}
      <div className="tab-filters">
        {scope?.kind !== "execution" && <SegLinks name="range" value={range} options={PERIOD_OPTIONS} path="/runs" keep={{ ...scoped, agent, outcome }} small />}
        <LinkPicker label="Agent" value={agent} choices={[{ key: "", label: "All agents", href: runsUrl({ ...keep, agent: "" }) }, ...agents.map((id) => ({ key: id, label: agentLabelOf(labels, id), href: runsUrl({ ...keep, agent: id }) }))]} />
      </div>
    </div>
  );
}
