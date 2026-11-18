import Link from "next/link";
import { TimeAgo } from "@powerloom/ui";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionRow } from "@/models/ExecutionRow";
import { StatusBadge } from "./StatusBadge";

// One execution on the Executions page, on a line: the flow, what it ran for (the title first, the id small), how it stands in words and when it started. The line opens the execution.
export function ExecutionRowView({ row }: { row: ExecutionRow }) {
  const { badge } = row;

  return (
    <Link href={executionUrl(row.id)} className="execution-row">
      <span className="execution-row-flow">{row.flowName}</span>
      <span className="execution-row-target">{targetTitleOf(row)} <small className="execution-row-id">{row.id}</small></span>
      <StatusBadge tone={badge.tone} label={badge.label} title={badge.title} />
      <span className="execution-row-time"><TimeAgo date={row.startedAt} /></span>
    </Link>
  );
}

function targetTitleOf(row: ExecutionRow): string {
  if (row.targetDeleted) {
    return `${row.target.label} (deleted)`;
  }

  return row.targetTitle ?? row.target.label;
}
