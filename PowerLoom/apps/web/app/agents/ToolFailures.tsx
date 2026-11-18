import type { ToolFailureCount } from "@powerloom/core";
import { Panel } from "@/components/Panel";
import { TimeAgo } from "@/components/TimeAgo";

// The tools whose calls failed in the period, the most failed first (each run's tool call record: outcome only, no inputs). Read-only counts.
export function ToolFailures({ rows }: { rows: ToolFailureCount[] }) {
  return (
    <Panel title={<span>Failed calls per tool <small>how many calls of each tool failed in the period, most failed first</small></span>} aside={<small>{rows.length}</small>} table>
      {rows.length === 0 ? <p className="panel-body hint">No failed tool calls recorded in the period.</p> : <FailureTable rows={rows} />}
    </Panel>
  );
}

function FailureTable({ rows }: { rows: ToolFailureCount[] }) {
  return (
    <table className="data-table vault-table problems-table">
      <thead>
        <tr><th>Tool</th><th className="num col-count">Calls</th><th className="num col-count">Failed</th><th className="col-when num">Last failed</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.tool}>
            <td className="mono">{row.tool}</td>
            <td className="num">{row.calls}</td>
            <td className="num">{row.failed}</td>
            <td className="col-when num">{row.lastFailedAt && <TimeAgo date={row.lastFailedAt} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
