import Link from "next/link";
import { executionUrl } from "@/lib/webUrl";
import type { RunningExecution } from "@/models/RunningExecution";

// The running execution's id and pill words (waits for you, blocked or running), its reason on hover; links to the execution.
export function RunningExecutionChip({ running, className = "" }: { running: RunningExecution; className?: string }) {
  return (
    <Link href={executionUrl(running.id)} className={`badge ${running.badge.tone} ${className}`.trim()} title={running.badge.title ?? "The execution that runs now"}>
      {running.id} {running.badge.label}
    </Link>
  );
}
