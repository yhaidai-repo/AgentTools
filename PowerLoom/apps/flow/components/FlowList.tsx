import Link from "next/link";
import type { FlowSummary } from "@/models/FlowSummary";
import { RunningExecutionChip } from "./RunningExecutionChip";

// The Flows page as a list: a line per flow with its name (it opens on the canvas), the one line about what it is for (nothing
// when empty) and what runs or waits now.
export function FlowList({ flows }: { flows: readonly FlowSummary[] }) {
  if (flows.length === 0) {
    return <p className="empty-note">No flows yet. Open the canvas and drag an agent in to start one.</p>;
  }

  return (
    <div className="flow-rows">
      {flows.map((flow) => <FlowRow key={flow.id} flow={flow} />)}
    </div>
  );
}

function FlowRow({ flow }: { flow: FlowSummary }) {
  return (
    <div className="flow-row">
      <Link href={`/?view=canvas&flow=${encodeURIComponent(flow.id)}`} className="flow-row-name">{flow.name}</Link>
      <span className="flow-row-purpose">{flow.description}</span>
      {flow.running && <RunningExecutionChip running={flow.running} />}
    </div>
  );
}
