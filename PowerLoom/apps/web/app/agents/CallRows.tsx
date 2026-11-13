import type { AgentColorSource } from "@powerloom/ui";
import Link from "next/link";
import { AgentTag } from "@/components/AgentTag";
import { TimeAgo } from "@/components/TimeAgo";
import { formatDuration } from "@/lib/format";
import type { DataAccessRow } from "@/lib/toolUsage";

// Each call as one line under labelled columns (When · Caller · Tool · Target · Result); the request as sent opens
// under it and wraps instead of widening the page (user decision 2026-10-18).
export function CallRows({ rows, palette }: { rows: DataAccessRow[]; palette: AgentColorSource[] }) {
  if (rows.length === 0) {
    return <p className="hint">No calls in the period.</p>;
  }

  return (
    <div className="call-rows">
      <div className="call-head" aria-hidden="true">
        <span>When</span>
        <span>Caller</span>
        <span>Tool</span>
        <span>Target</span>
        <span>Result</span>
      </div>
      {rows.map((row) => (
        <details key={row.id} className="call-row">
          <summary>
            <span className="call-when"><TimeAgo date={row.startedAt} /></span>
            <span className="call-caller"><AgentTag agent={row.agentId} palette={palette} />{row.runId === null ? <span className="muted">chat</span> : <Link href={`/agents/runs/${row.runId}`}>RUN-{row.runId}</Link>}</span>
            <span className="call-tool">{row.tool}</span>
            <span className="call-target" title={row.target}>{targetOf(row)}</span>
            <span className={row.outcome === "ok" ? "call-outcome" : "call-outcome text-error"}><span className={row.outcome === "ok" ? "dot ok" : "dot error"} />{resultOf(row)}</span>
          </summary>
          {row.reason && <p className="call-reason text-error">{row.reason}</p>}
          <pre className="call-request">{row.request}</pre>
        </details>
      ))}
    </div>
  );
}

// The connection a call reached (as Settings names it), else what it read; nothing when that is the tool itself.
function targetOf(row: DataAccessRow): string {
  const target = row.resource && row.resource !== row.tool ? row.resource : row.target;

  return target === row.tool ? "" : target;
}

function resultOf(row: DataAccessRow): string {
  const rows = row.rows === null ? "" : ` · ${row.rows} ${row.rows === 1 ? "row" : "rows"}${row.truncated ? " (cut)" : ""}`;

  return `${row.outcome}${rows} · ${durationOf(row.durationMs)}`;
}

// Under a second in milliseconds, as most calls take; longer as minutes and seconds ("5m 4s", not "304257 ms").
function durationOf(ms: number): string {
  return ms < 1000 ? `${ms} ms` : formatDuration(ms);
}
