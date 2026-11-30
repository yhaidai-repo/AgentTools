import Link from "next/link";
import { Panel } from "@/components/Panel";
import { ESTIMATED_COST_NOTE, formatDuration, formatUsdCell } from "@/lib/format";
import type { PbiCost } from "@/models/PbiCost";

// The vault's PBIs the agents spent the most on in the period, most expensive first; a title takes one line, the full
// one shows on hover.
export function CostliestPbis({ pbis, period }: { pbis: PbiCost[]; period: string | null }) {
  if (pbis.length === 0) {
    return <Panel><p className="empty">{period ? `No agent has run on a PBI of this vault in ${period} yet.` : "No agent runs on a PBI in this period."}</p></Panel>;
  }

  return (
    <Panel table>
      <table className="data-table">
        <thead>
          <tr>
            <th>PBI</th>
            <th>Title</th>
            <th className="num">Runs</th>
            <th className="num">Cost</th>
            <th className="num" title="The finished runs' run time, in all">Run time</th>
          </tr>
        </thead>
        <tbody>
          {pbis.map((pbi) => (
            <tr key={pbi.pbiId}>
              <td><Link href={`/pbis/${pbi.pbiId}`} className="id">PBI-{pbi.pbiId}</Link></td>
              <td className="clip" title={pbi.title}>{pbi.title}</td>
              <td className="num">{pbi.runs}</td>
              <td className="num" title={pbi.accountingComplete === false ? ESTIMATED_COST_NOTE : undefined}>{formatUsdCell(pbi.costUsd, pbi.accountingComplete)}</td>
              <td className="num">{formatDuration(pbi.durationMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
