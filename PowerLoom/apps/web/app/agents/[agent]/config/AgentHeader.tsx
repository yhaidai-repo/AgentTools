import type { AgentDefinition } from "@agenttools/config";
import { agentHexOf, colorsOfOthers } from "@powerloom/ui";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { HeroStat } from "@/components/HeroStat";
import { RunWatch } from "@/components/RunWatch";
import { RunningStrip } from "@/components/RunningStrip";
import { TimeAgo } from "@/components/TimeAgo";
import { agentColorOf } from "@/lib/agentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { budgetFill, isNearBudget } from "@/lib/budget";
import { cronText } from "@/lib/cronText";
import { itemPath } from "@/lib/items";
import { average, formatEstimatedRuns, formatUsd } from "@/lib/format";
import { outcomeDot } from "@/lib/runOutcomes";
import type { AgentTotals } from "@/models/AgentTotals";
import type { RunCounts } from "@/models/RunCounts";
import { RunNowButton } from "../../AgentControls";
import { AgentColorPicker } from "./AgentColorPicker";

interface AgentHeaderProps {
  agent: AgentDefinition;
  /** Every stored agent, in the config's order: where this one sits gives its colour while none is chosen. */
  agents: AgentDefinition[];
  totals?: AgentTotals;
  counts?: RunCounts;
  spentTodayUsd: number;
  estimatedRuns?: number;
  budgetReservedUsd?: number;
  paused: boolean;
  /** Its runs in progress, oldest first. */
  running: { id: number; stage: string; itemId: string | null; pbiId: number | null; startedAt: Date }[];
}

// An agent's header, like the PBI page's (user decision 2026-10-18): where it sits, its colour, name and state, what it
// does, Run now, its facts, and four numbers of the last 30 days with today's spend against its daily budget. While it
// works, the PBI and task pages' running strip, one per run in progress (user, 2026-10-21).
export function AgentHeader({ agent, agents, totals, counts, spentTodayUsd, estimatedRuns = 0, budgetReservedUsd = 0, paused, running }: AgentHeaderProps) {
  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Agents", href: agentsUrl({ tab: "overview" }) }, { label: agent.label }]} />
      <section className="pbi-hero" style={{ "--c": agentColorOf(agents, agent.id) } as React.CSSProperties}>
        <RunWatch />
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id"><span className="agent-tag">{agent.id}</span><span className={agent.enabled ? "task-pill task-done" : "task-pill task-off"}>{agent.enabled ? "on" : "off"}</span></div>
            <h1 className="item-title-head"><AgentColorPicker agentId={agent.id} chosen={agent.color} shown={agentHexOf(agents, agent.id)} taken={colorsOfOthers(agents, agent.id)} />{agent.label}</h1>
            <p className="hero-description">{agent.description}</p>
          </div>
          <div className="hero-actions"><RunNowButton agentId={agent.id} disabled={paused || !agent.enabled} /></div>
        </div>
        <Facts agent={agent} counts={counts} />
        <Stats agent={agent} totals={totals} counts={counts} spentTodayUsd={spentTodayUsd} estimatedRuns={estimatedRuns} budgetReservedUsd={budgetReservedUsd} />
        {running.map((run) => <RunningStrip key={run.id} run={run} itemHref={run.itemId ? itemPath({ id: run.itemId, pbiId: run.pbiId }) : null} />)}
      </section>
    </>
  );
}

function Facts({ agent, counts }: { agent: AgentDefinition; counts?: RunCounts }) {
  return (
    <div className="hero-facts">
      <span className="fact"><b>Model</b><span className="mono">{agent.model.model} · {agent.model.effort ?? "default"} effort</span></span>
      <span className="fact"><b>Schedule</b>{agent.schedule ? cronText(agent.schedule) : "on demand"}</span>
      {counts?.lastStartedAt && <span className="fact"><b>Last run</b><span className={`dot ${outcomeDot(counts.lastOutcome)}`} /> <span className="mono"><TimeAgo date={counts.lastStartedAt} /></span></span>}
      <span className="fact-link"><Link href={agentsUrl({ tab: "runs", agent: agent.id })}>All its runs</Link></span>
    </div>
  );
}

function Stats({ agent, totals, counts, spentTodayUsd, estimatedRuns, budgetReservedUsd }: { agent: AgentDefinition; totals?: AgentTotals; counts?: RunCounts; spentTodayUsd: number; estimatedRuns: number; budgetReservedUsd: number }) {
  const cost = totals?.costUsd ?? 0;
  const failures = counts?.failures ?? 0;

  return (
    <div className="hero-stats item-stats">
      <HeroStat label="Runs · 30 days" value={String(counts?.runs ?? 0)} />
      <HeroStat label="Failed" value={String(failures)} tone={failures > 0 ? "error" : undefined} />
      <HeroStat label="Cost · 30 days" value={formatUsd(cost, totals?.accountingComplete)} note={totals?.accountingComplete === false ? "Includes estimated runs: an interrupted run counted at its token cost, or a run stopped at its budget with the sub-agents still running." : totals?.runs ? `${formatUsd(average(cost, totals.runs))} a run` : undefined} />
      <HeroStat label="Budget · today" value={formatUsd(spentTodayUsd)} note={`of ${formatUsd(agent.budgets.dailyUsd)}${estimatedRuns > 0 ? ` (${formatEstimatedRuns(estimatedRuns)})` : ""}${budgetReservedUsd > 0 ? ` · Includes ${formatUsd(budgetReservedUsd)} reserved on top of the token cost of incomplete runs.` : ""}`} tone={isNearBudget(spentTodayUsd, agent.budgets.dailyUsd) ? "warn" : undefined}>
        <div className="budget-meter"><b style={{ width: `${budgetFill(spentTodayUsd, agent.budgets.dailyUsd) * 100}%` }} /></div>
      </HeroStat>
    </div>
  );
}
