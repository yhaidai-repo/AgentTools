import type { AgentDefinition } from "@agenttools/config";
import Link from "next/link";
import { Panel } from "@/components/Panel";
import { agentColorOf } from "@/lib/agentColors";
import { budgetLevel } from "@/lib/budget";
import { ESTIMATED_COST_NOTE, average, formatDuration, formatTokens, formatUsd, formatUsdCell } from "@/lib/format";
import type { SystemStatus } from "@/lib/systemStatus";
import type { AgentActivity } from "@/models/AgentActivity";
import type { DayActivity } from "@/models/DayActivity";

const METER_CLASSES = { good: "meter", warning: "meter near", critical: "meter over" } as const;

interface AgentTableProps {
  agents: AgentDefinition[];
  byAgent: Map<string, AgentActivity>;
  /** The vault's budget day running now. */
  today: DayActivity | null;
  /** The daily limits, from PowerLoom. */
  budget: SystemStatus["budget"] | null;
  range: string;
}

// The period per agent, and the vault's spend today against the agent's daily limit (user, 2026-10-18: the progress
// bar stays). Also the readable form of the charts.
export function AgentTable({ agents, byAgent, today, budget, range }: AgentTableProps) {
  return (
    <Panel table>
      <table className="data-table">
        <thead>
          <tr>
            <th>Agent</th>
            <th className="num">Runs</th>
            <th className="num">Failed</th>
            <th className="num">Cost</th>
            <th className="num">Per run</th>
            <th className="num">Tokens / run</th>
            <th className="num">Time / run</th>
            <th>Today / daily limit</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <AgentRow key={agent.id} agent={agent} color={agentColorOf(agents, agent.id)} activity={byAgent.get(agent.id)} spentToday={today?.budgetCostByAgent[agent.id] ?? 0} estimatedRuns={today?.estimatedRunsByAgent[agent.id] ?? 0} limit={limitOf(budget, agent.id)} range={range} />
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

interface AgentRowProps {
  agent: AgentDefinition;
  color: string;
  activity?: AgentActivity;
  /** What the daily budget counts for the agent in this vault today (budgetCost). */
  spentToday: number;
  /** How many of today's runs that counts at an estimate. */
  estimatedRuns: number;
  limit: number | null;
  range: string;
}

// Averages are over finished runs: a running run has no usage yet.
function AgentRow({ agent, color, activity, spentToday, estimatedRuns, limit, range }: AgentRowProps) {
  const finished = activity?.finishedRuns ?? 0;
  const failures = activity?.failures ?? 0;

  return (
    <tr className={agent.enabled ? undefined : "off"}>
      <td><span className="swatch" style={{ background: color }} />{agent.label}{!agent.enabled && <span className="off-tag">off</span>}</td>
      <td className="num"><Link href={`/agents?tab=runs&agent=${agent.id}&range=${range}`} title="Show runs">{activity?.runs ?? 0}</Link></td>
      <td className={`num${failures > 0 ? " text-error" : ""}`}>{failures}</td>
      <td className="num" title={activity?.accountingComplete === false ? ESTIMATED_COST_NOTE : undefined}>{formatUsdCell(activity?.costUsd ?? 0, activity?.accountingComplete)}</td>
      <td className="num" title={activity?.accountingComplete === false ? ESTIMATED_COST_NOTE : undefined}>{formatUsdCell(average(activity?.costUsd ?? 0, finished), activity?.accountingComplete)}</td>
      <td className="num">{formatTokens(Math.round(average(activity?.tokens ?? 0, finished)))}</td>
      <td className="num">{formatDuration(average(activity?.durationMs ?? 0, finished))}</td>
      <td><BudgetMeter spent={spentToday} estimated={estimatedRuns > 0} limit={limit} /></td>
    </tr>
  );
}

// The bar turns amber from 80 % of the limit and rose at the limit (BUDGET_WARN_AT).
function BudgetMeter({ spent, estimated, limit }: { spent: number; estimated: boolean; limit: number | null }) {
  const level = limit === null ? null : budgetLevel(spent, limit);

  if (level === null || limit === null) {
    return <span className="num">{formatUsd(spent, !estimated)}</span>;
  }

  return (
    <span className="budget">
      <span className={METER_CLASSES[level]}><span style={{ width: `${Math.round(Math.min(spent / limit, 1) * 100)}%` }} /></span>
      <span className="amount">{formatUsd(spent, !estimated)} / {formatUsd(limit)}</span>
    </span>
  );
}

function limitOf(budget: SystemStatus["budget"] | null, agentId: string): number | null {
  return budget?.agents.find((entry) => entry.agentId === agentId)?.dailyLimitUsd ?? null;
}
