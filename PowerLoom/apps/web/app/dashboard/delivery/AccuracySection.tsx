import { MIN_CALIBRATION_POINTS, type CalibrationFigures, type EstimateCalibration } from "@powerloom/core";
import { agentLabelOf, type AgentColorSource } from "@powerloom/ui";
import { Panel } from "@/components/Panel";
import { formatPercent } from "@/lib/format";

// How far the estimates were off, per stage's agent time and for the user's total time, so the user knows which
// numbers can be planned with.
export function AccuracySection({ calibration, agents }: { calibration: EstimateCalibration; agents: AgentColorSource[] }) {
  const rows = [
    ...calibration.stages.map((figures) => ({ label: `Agent: ${agentLabelOf(agents, figures.stage)}`, figures })),
    { label: "Your time, all stages", figures: calibration.userTotal },
  ];

  if (rows.every((row) => row.figures.count === 0)) {
    return <Panel><p className="empty">No finished work to compare with a per-stage estimate yet.</p></Panel>;
  }

  return (
    <Panel table>
      <table className="data-table">
        <thead>
          <tr>
            <th>Time</th>
            <th className="num" title="Finished work that had both an estimate made ahead of it and actual hours">Compared</th>
            <th className="num" title="Median of actual / estimated hours; under 100% is faster than estimated">Typical</th>
            <th className="num" title="80% of the work stayed within this share of its estimate">80% within</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <AccuracyRow key={row.label} label={row.label} figures={row.figures} />)}
        </tbody>
      </table>
    </Panel>
  );
}

function AccuracyRow({ label, figures }: { label: string; figures: CalibrationFigures }) {
  return (
    <tr>
      <td>{label}</td>
      <td className="num">{figures.count}</td>
      <td className="num">{formatRatio(figures.p50)}</td>
      <td className="num">{formatRatio(figures.p80)}</td>
      <td className="text-faint">{figures.calibrated ? "calibrated" : `uncalibrated (under ${MIN_CALIBRATION_POINTS})`}</td>
    </tr>
  );
}

function formatRatio(ratio: number | null): string {
  return ratio === null ? "–" : formatPercent(ratio);
}
