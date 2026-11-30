import type { AgentDefinition } from "@agenttools/config";
import { NextRuns, WorkEffortStats, WorkFact, WorkHeader, WorkStat, agentHexOf, agentWorkStatus, colorsOfOthers, type WorkTotals } from "@powerloom/ui";
import Link from "next/link";
import { AgentScheduleText } from "@/components/AgentScheduleText";
import { RunWatch } from "@/components/RunWatch";
import { RunningStrip } from "@/components/RunningStrip";
import { TimeAgo } from "@/components/TimeAgo";
import { agentColorOf } from "@/lib/agentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { budgetFill, isNearBudget } from "@/lib/budget";
import { itemPath } from "@/lib/items";
import { formatEstimatedRuns, formatUsd } from "@/lib/format";
import { outcomeDot } from "@/lib/runOutcomes";
import type { AgentTotals } from "@/models/AgentTotals";
import type { RunCounts } from "@/models/RunCounts";
import { RunNowButton } from "../../AgentControls";
import { AgentColorPicker } from "./AgentColorPicker";

const ESTIMATED_RUNS_COST_HINT = "Includes estimated runs: an interrupted run counted at its token cost, or a run stopped at its budget with the sub-agents still running.";

const NO_TOTALS: AgentTotals = { runs: 0, tokens: 0, costUsd: 0, durationMs: 0 };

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
  /** The time zone its cron is read in (its own, the vaults' for the vault review); null = UTC. */
  scheduleZone: string | null;
}

// An agent's header, on the shared work header (headers standard, user decision 2026-11-28): the last 30 days' numbers
// with today's spend against its daily budget, and while it works, one running strip per run in progress (user,
// 2026-10-21). No track: an agent has no lifecycle.
export function AgentHeader(props: AgentHeaderProps) {
  const { agent, agents, counts, paused, running, scheduleZone } = props;

  return (
    <WorkHeader
      crumbs={[{ label: "Agents", href: agentsUrl({ tab: "overview" }) }, { label: agent.label }]}
      watch={<RunWatch />}
      id={agent.id}
      kind={<span className="agent-tag">Agent</span>}
      status={agentWorkStatus(agent.enabled, paused)}
      titleLead={<AgentColorPicker agentId={agent.id} chosen={agent.color} shown={agentHexOf(agents, agent.id)} taken={colorsOfOthers(agents, agent.id)} />}
      title={agent.label}
      description={agent.description}
      actions={<RunNowButton agentId={agent.id} disabled={paused || !agent.enabled} isPrimary />}
      facts={{ own: <OwnFacts agent={agent} scheduleZone={scheduleZone} />, time: <TimeFacts agentId={agent.id} counts={counts} /> }}
      stats={<Stats {...props} />}
      live={running.map((run) => <RunningStrip key={run.id} run={run} itemHref={run.itemId ? itemPath({ id: run.itemId, pbiId: run.pbiId }) : null} />)}
      style={{ "--c": agentColorOf(agents, agent.id) } as React.CSSProperties}
    />
  );
}

function OwnFacts({ agent, scheduleZone }: { agent: AgentDefinition; scheduleZone: string | null }) {
  return (
    <>
      <WorkFact label="Model"><span className="mono">{agent.model.model} · {agent.model.effort ?? "default"} effort</span></WorkFact>
      <WorkFact label="Schedule">{agent.schedule ? <><AgentScheduleText cron={agent.schedule} timeZone={scheduleZone} /> <NextRuns cron={agent.schedule} timeZone={scheduleZone} /></> : "on demand"}</WorkFact>
    </>
  );
}

function TimeFacts({ agentId, counts }: { agentId: string; counts?: RunCounts }) {
  return (
    <>
      {counts?.lastStartedAt && <WorkFact label="Last run"><span className={`dot ${outcomeDot(counts.lastOutcome)}`} /> <span className="mono"><TimeAgo date={counts.lastStartedAt} /></span></WorkFact>}
      <span className="fact-link"><Link href={agentsUrl({ tab: "runs", agent: agentId })}>All its runs</Link></span>
    </>
  );
}

function Stats({ agent, totals = NO_TOTALS, counts, spentTodayUsd, estimatedRuns = 0, budgetReservedUsd = 0 }: AgentHeaderProps) {
  const failures = counts?.failures ?? 0;
  // The run table's count includes runs still going; usage is recorded only when a run ends.
  const periodTotals: WorkTotals = { ...totals, runs: counts?.runs ?? 0 };

  return (
    <>
      <WorkStat label="Failed · 30 days" value={String(failures)} tone={failures > 0 ? "error" : undefined} />
      <WorkStat label="Budget · today" value={formatUsd(spentTodayUsd)} note={`of ${formatUsd(agent.budgets.dailyUsd)}`} hint={budgetHint(estimatedRuns, budgetReservedUsd)} tone={isNearBudget(spentTodayUsd, agent.budgets.dailyUsd) ? "warn" : undefined}>
        <div className="budget-meter"><b style={{ width: `${budgetFill(spentTodayUsd, agent.budgets.dailyUsd) * 100}%` }} /></div>
      </WorkStat>
      <WorkEffortStats totals={periodTotals} period="30 days" costHint={totals.accountingComplete === false ? ESTIMATED_RUNS_COST_HINT : undefined} />
    </>
  );
}

// What the Budget tile's "of $X" leaves out: today's estimated runs and the amount reserved for incomplete ones.
function budgetHint(estimatedRuns: number, reservedUsd: number): string | undefined {
  const estimated = estimatedRuns > 0 ? formatEstimatedRuns(estimatedRuns) : null;
  const reserved = reservedUsd > 0 ? `Includes ${formatUsd(reservedUsd)} reserved on top of the token cost of incomplete runs.` : null;

  return [estimated, reserved].filter(Boolean).join(" · ") || undefined;
}
