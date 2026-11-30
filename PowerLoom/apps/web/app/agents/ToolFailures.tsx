import type { ToolFailureCount } from "@powerloom/core";
import { Panel } from "@/components/Panel";
import { TimeAgo } from "@/components/TimeAgo";
import { failureShare } from "@/lib/failureShare";

// The tools whose calls failed in the period, the most failed first (each run's tool call record: outcome only, no inputs). Read-only counts.
export function ToolFailures({ rows }: { rows: ToolFailureCount[] }) {
  return (
    <Panel title="Failed calls per tool" aside={<small>{rows.length}</small>} table>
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
            <td className="num" title={`${row.failed} of ${row.calls} calls failed`}>{failureShare(row.failed, row.calls)}</td>
            <td className="col-when num">{row.lastFailedAt && <TimeAgo date={row.lastFailedAt} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
