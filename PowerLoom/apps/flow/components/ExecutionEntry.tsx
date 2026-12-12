import type { AgentColorSource } from "@powerloom/ui";
import { groupHeading } from "@/lib/executionGroups";
import type { ExecutionRow } from "@/models/ExecutionRow";
import { ExecutionRowView } from "./ExecutionRowView";

interface ExecutionEntryProps {
  row: ExecutionRow;
  /** The row above it in the list; none for the first. */
  previous: ExecutionRow | undefined;
  agentLabels: readonly (readonly [string, string])[];
  agentColors: readonly AgentColorSource[];
  webUrl: string;
}

// A line of the Executions list, with the group's small heading over the first line of each group.
export function ExecutionEntry({ row, previous, agentLabels, agentColors, webUrl }: ExecutionEntryProps) {
  return (
    <>
      {row.group !== previous?.group && <h2 className="task-group-head">{groupHeading(row.group)}</h2>}
      <ExecutionRowView row={row} agentLabels={agentLabels} agentColors={agentColors} webUrl={webUrl} />
    </>
  );
}
