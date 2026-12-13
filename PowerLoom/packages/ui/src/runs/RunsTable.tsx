import type { RunSubscriptionShare } from "@agenttools/usage";
import type { RunsListRow } from "@powerloom/core";
import { runWallMs } from "@powerloom/core/src/agentStats/runWallTime";
import { modelLabelOf } from "@powerloom/core/src/modelLabel";
import { USAGE_LIMIT_OUTCOME, isFailedOutcome } from "@powerloom/core/src/outcomeRules";
import Link from "next/link";
import { AgentTag } from "../components/AgentTag";
import { LocalNote } from "../components/LocalNote";
import { SelectAll } from "../components/SelectAll";
import { TimeAgo } from "../components/TimeAgo";
import { ESTIMATED_COST_NOTE, formatDuration, formatSharePercent, formatTokens, formatUsdCell } from "../lib/format";
import { outcomeDot } from "../lib/runOutcomes";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { RunHrefs } from "../models/RunHrefs";
import { RunSelect } from "./RunSelect";
import { HrefLink } from "../components/HrefLink";

interface RunsTableProps {
  rows: RunsListRow[];
  shares: Map<string, RunSubscriptionShare[]>;
  palette: AgentColorSource[];
  hrefs: RunHrefs;
}

// Six columns that fit (user, 2026-10-18: no sideways scroll): the run with its agent's tag, the task with its facts
// (PBI, model, prompt, its share of the subscription limits) under it, the cost with its tokens, the time it took and
// how it ended; a failed run says why in rose.
export function RunsTable({ rows, shares, palette, hrefs }: RunsTableProps) {
  const now = new Date();

  return (
    <div className="panel">
      <table className="data-table vault-table runs-table">
        <thead>
          <tr>
            <th className="col-select"><SelectAll name="taskId" /></th>
            <th className="col-run">Run</th>
            <th>Task</th>
            <th className="col-cost num">Cost</th>
            <th className="col-took num">Took</th>
            <th className="col-outcome">Outcome</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <RunRowView key={row.run.id} row={row} shares={shares.get(String(row.run.id)) ?? []} palette={palette} hrefs={hrefs} now={now} />)}
        </tbody>
      </table>
    </div>
  );
}

function RunRowView({ row, shares, palette, hrefs, now }: { row: RunsListRow; shares: RunSubscriptionShare[]; palette: AgentColorSource[]; hrefs: RunHrefs; now: Date }) {
  const { run, task, usage } = row;
  const tokens = usage ? usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens : 0;

  return (
    <tr>
      <td className="col-select"><RunSelect run={run} task={task} /></td>
      <td className="col-run"><Link href={hrefs.run(run.id)} className="id">RUN-{run.id}</Link>{run.continuesRunId && <span className="muted" title={`Continues RUN-${run.continuesRunId}'s conversation`}> ↻</span>}<div className="row-facts"><AgentTag agent={run.stage} palette={palette} /></div></td>
      <td className="title">
        {task ? <Link href={hrefs.task(task)} className="row-title" title={task.title}>{task.title}</Link> : <span className="muted">No task</span>}
        <div className="row-facts">
          {task && <Link href={hrefs.task(task)}>{task.id}</Link>}
          {run.pbiId && <HrefLink href={hrefs.pbi(run.pbiId)}>PBI-{run.pbiId}</HrefLink>}
          {run.model && <span>{modelLabelOf(run.model)}{run.promptVersion ? ` · ${run.promptVersion}` : ""}</span>}
          {shares.length > 0 && <span>{shares.map((share) => `${share.label} ${formatSharePercent(share.share)}`).join(" · ")}</span>}
          {run.error && isFailedOutcome(run.outcome) && <LocalNote className="text-error run-error" text={run.error} />}
          {run.error && run.outcome === USAGE_LIMIT_OUTCOME && <LocalNote className="run-error" text={run.error} />}
        </div>
      </td>
      <td className="col-cost num" title={usage && !usage.accountingComplete ? ESTIMATED_COST_NOTE : undefined}>{usage ? formatUsdCell(usage.costUsd, usage.accountingComplete) : "–"}{usage && <small className="cost-per-run">{formatTokens(tokens)} tokens</small>}</td>
      <td className="col-took num">{formatDuration(runWallMs(run, now))}</td>
      <td className="col-outcome"><span className="run-outcome"><span className={`dot ${outcomeDot(run.outcome)}`} />{run.outcome}</span><small className="cost-per-run"><TimeAgo date={run.startedAt} /></small></td>
    </tr>
  );
}
