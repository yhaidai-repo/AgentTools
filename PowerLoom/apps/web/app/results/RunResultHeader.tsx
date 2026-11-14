import type { UsageRecord } from "@agenttools/usage";
import { tokensOf } from "@powerloom/core";
import type { runResult } from "@powerloom/db";
import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { formatTokens, formatUsd } from "@/lib/format";
import { itemPath } from "@/lib/items";

type RunResultRow = typeof runResult.$inferSelect;

// Where a run result comes from, on its full page: its task and PBI, the agent that wrote it, how far it got, when,
// the run it ends, and that run's tokens and cost as the run page shows them (none until its usage record is written).
export function RunResultHeader({ row, usage }: { row: RunResultRow; usage: UsageRecord | null }) {
  return (
    <dl className="run-result-head">
      <dt>Task</dt>
      <dd>{row.taskId === null ? "–" : <Link href={itemPath({ id: row.taskId, pbiId: row.pbiId })}>{row.taskId}</Link>}</dd>
      <dt>PBI</dt>
      <dd>{row.pbiId === null ? "–" : <Link href={`/pbis/${row.pbiId}`}>PBI-{row.pbiId}</Link>}</dd>
      <dt>Agent</dt>
      <dd>{row.agent}</dd>
      <dt>Status</dt>
      <dd><span className={`run-result-status status-${row.status}`}>{row.status}</span></dd>
      <dt>Created</dt>
      <dd><LocalTime date={row.createdAt} /></dd>
      <dt>Run</dt>
      <dd>{row.runId === null ? "–" : <Link href={`/agents/runs/${row.runId}`}>RUN-{row.runId}</Link>}</dd>
      <dt>Tokens</dt>
      <dd>{usage ? formatTokens(tokensOf(usage)) : "–"}</dd>
      <dt>Cost</dt>
      <dd>{usage ? formatUsd(usage.costUsd, usage.accountingComplete) : "–"}</dd>
    </dl>
  );
}
