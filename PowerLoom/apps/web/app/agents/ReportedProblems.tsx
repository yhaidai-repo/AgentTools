import type { AgentColorSource } from "@powerloom/ui";
import type { FailureReportGroup } from "@powerloom/core";
import { AgentDots } from "@/components/AgentDots";
import { Panel } from "@/components/Panel";
import { TimeAgo } from "@/components/TimeAgo";

// What agents and chats reported about failures (report_failure, failure_report): the same cause in many runs is the
// top row, under labelled columns (cause, tool, target, counts). Their claims; the calls themselves are in the list above.
export function ReportedProblems({ groups, palette }: { groups: FailureReportGroup[]; palette: AgentColorSource[] }) {
  return (
    <Panel title={<span>Failures agents reported <small>what went wrong in their own words, most reported first · the calls themselves are above</small></span>} aside={<small>{groups.length}</small>} table>
      {groups.length === 0 ? <p className="panel-body hint">No problems reported in the period.</p> : <GroupTable groups={groups} palette={palette} />}
    </Panel>
  );
}

function GroupTable({ groups, palette }: { groups: FailureReportGroup[]; palette: AgentColorSource[] }) {
  return (
    <table className="data-table vault-table problems-table">
      <thead>
        <tr><th>Cause</th><th>Tool</th><th>Target</th><th className="num col-count">Reports</th><th className="num col-count">Runs</th><th className="col-agents">Agents</th><th className="col-when num">Last reported</th></tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={`${group.kind}:${group.tool}:${group.target}`}>
            <td>{group.kind}</td>
            <td className="mono">{group.tool}</td>
            <td title={group.target}>{group.target}</td>
            <td className="num">{group.reports}</td>
            <td className="num">{group.runs}</td>
            <td className="col-agents"><AgentDots agents={group.agents} palette={palette} /></td>
            <td className="col-when num"><TimeAgo date={group.lastReportedAt} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
