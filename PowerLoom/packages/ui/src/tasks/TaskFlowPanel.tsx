import Link from "next/link";
import type { TaskFlowChoice } from "../models/TaskFlowChoice";

const APPROVAL_NAMES = { ask: "Ask", auto: "Auto" };

// What the flow decides for a task made in it, said once and quietly: its approval mode as the flow has it, and where its schedule is set.
export function TaskFlowPanel({ flow }: { flow: TaskFlowChoice }) {
  return (
    <div className="panel new-pbi-side">
      <Link href={flow.scheduleHref}>Approval: {APPROVAL_NAMES[flow.approval]}, set on the flow.</Link>
      <Link href={flow.scheduleHref}>To run this flow on a timetable, set its Schedule trigger.</Link>
    </div>
  );
}
