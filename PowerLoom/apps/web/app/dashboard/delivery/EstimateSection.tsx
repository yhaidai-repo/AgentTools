import Link from "next/link";
import { GroupedColumns } from "@/components/charts/GroupedColumns";
import { Panel } from "@/components/Panel";
import { StatTile } from "@/components/StatTile";
import { formatEffortHours, formatPercent } from "@/lib/format";
import type { ChartSeries } from "@/models/ChartSeries";
import type { PbiEstimate } from "@/models/PbiEstimate";

const CHART_PBIS = 12;

// The PBIs' Original Estimate and the latest agent estimate against the effort the user reported (user
// requests 2026-10-16 and 2026-10-18): the totals over the PBIs that had an estimate, the latest ones as a chart (the
// agents' estimate for a developer only, user request 2026-10-18), and both agent values per PBI in the table.
export function EstimateSection({ estimates, hasAdo }: { estimates: PbiEstimate[]; hasAdo: boolean }) {
  if (estimates.length === 0) {
    return <Panel><p className="empty">No PBIs with your effort recorded yet.</p></Panel>;
  }

  const estimated = estimates.filter(hasOriginal);
  const originalTotal = estimated.reduce((sum, pbi) => sum + (pbi.originalHours ?? 0), 0);
  const actualTotal = estimated.reduce((sum, pbi) => sum + pbi.actualHours, 0);
  const ratio = originalTotal > 0 ? actualTotal / originalTotal : null;
  const shown = estimates.slice(0, CHART_PBIS).reverse();
  const series: ChartSeries[] = [
    { key: "original", label: "Original", color: "var(--accent)", values: shown.map((pbi) => pbi.originalHours ?? 0) },
    { key: "human", label: "Agents", color: "var(--accent-2)", values: shown.map((pbi) => pbi.humanHours ?? 0) },
    { key: "actual", label: "Your effort", color: "var(--text)", values: shown.map((pbi) => pbi.actualHours) },
  ];

  return (
    <>
      <div className="band">
        <StatTile label="PBIs with effort" value={String(estimates.length)} note={`${estimated.length} with an Original Estimate`} />
        <StatTile label="Estimated" value={`${formatEffortHours(originalTotal)} h`} note={`for those ${estimated.length} PBIs`} />
        <StatTile label="Your effort" value={`${formatEffortHours(actualTotal)} h`} note="the hours you reported" />
        <StatTile label="Effort / estimate" value={ratio === null ? "–" : formatPercent(ratio)} note="under 100% is faster than estimated" tone={ratio !== null && ratio <= 1 ? "good" : "plain"} />
      </div>
      <div className="grid two gap-top">
        <GroupedColumns title="Estimates and effort, hours" labels={shown.map((pbi) => `PBI-${pbi.pbiId}`)} series={series} format={formatEffortHours} axisLabel={(label) => label.replace("PBI-", "")} />
        <EstimateTable estimates={estimates} hasAdo={hasAdo} />
      </div>
    </>
  );
}

function EstimateTable({ estimates, hasAdo }: { estimates: PbiEstimate[]; hasAdo: boolean }) {
  return (
    <Panel table>
      <table className="data-table">
        <thead>
          <tr>
            <th>PBI</th>
            <th className="num" title={hasAdo ? "Your Tasks' Original Estimate in ADO" : "Your Tasks' Original Estimate"}>Original</th>
            <th className="num" title="The latest agent estimate for a developer without an agent">Human</th>
            <th className="num" title="The latest agent estimate for an agent implementing it">Agent</th>
            <th className="num" title="The hours you reported on the PBI">Effort</th>
          </tr>
        </thead>
        <tbody>
          {estimates.map((pbi) => (
            <tr key={pbi.pbiId}>
              <td><Link href={`/pbis/${pbi.pbiId}`} className="id" title={pbi.title}>PBI-{pbi.pbiId}</Link></td>
              <td className="num">{formatOptional(pbi.originalHours)}</td>
              <td className="num" title={pbi.estimatedBy ?? undefined}>{formatOptional(pbi.humanHours)}</td>
              <td className="num" title={pbi.estimatedBy ?? undefined}>{formatOptional(pbi.agentHours)}</td>
              <td className="num">{formatOptional(pbi.actualHours)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

// A zero Original Estimate is a placeholder, not an estimate: it would make any effort look infinitely off.
function hasOriginal(pbi: PbiEstimate): boolean {
  return pbi.originalHours !== null && pbi.originalHours > 0;
}

function formatOptional(hours: number | null): string {
  return hours === null ? "–" : `${formatEffortHours(hours)} h`;
}
