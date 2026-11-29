import Link from "next/link";
import type { TaskFlowChoice } from "../models/TaskFlowChoice";

// What the flow decides for a task made in it, said once and quietly: its approval, and where its schedule is set.
export function TaskFlowPanel({ flow }: { flow: TaskFlowChoice }) {
  return (
    <div className="panel new-pbi-side">
      <small className="muted">The flow decides approval.</small>
      <Link href={flow.scheduleHref}>To run this flow on a timetable, set its Schedule trigger.</Link>
    </div>
  );
}
