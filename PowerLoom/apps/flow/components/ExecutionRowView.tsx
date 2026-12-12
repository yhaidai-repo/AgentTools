"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { TimeAgo, type AgentColorSource } from "@powerloom/ui";
import { executionLabelOf } from "@/lib/executionLabel";
import { executionTimeOf } from "@/lib/executionTime";
import { mentionHrefs } from "@/lib/mentionHrefs";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionRow } from "@/models/ExecutionRow";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionGridActions } from "./ExecutionGridActions";
import { ExecutionRowPanel } from "./ExecutionRowPanel";
import { StatusBadge } from "./StatusBadge";

interface ExecutionRowViewProps {
  row: ExecutionRow;
  /** The configured agents' names, as pairs (they cross from the server page to this client row), for the scheme's cards. */
  agentLabels: readonly (readonly [string, string])[];
  agentColors: readonly AgentColorSource[];
  /** The web app's address, read on the server: the replies' links into it are built here, in the browser, from it. */
  webUrl: string;
}

// One execution on the Executions page, on a line: what it ran for (the title leads, the id small and grey), the flow it belongs to, how it stands
// in words and when it last changed (the finish for a finished one, the last run activity for a running one). A click unfolds the execution's scheme under the line (read when
// first opened); the small arrow at the right end opens the execution page. Stop and Resume sit beside the line, not in it, so they neither unfold it nor open the page.
export function ExecutionRowView({ row, agentLabels, agentColors, webUrl }: ExecutionRowViewProps) {
  const [isOpen, setIsOpen] = useState(false);
  const agents = useMemo<StepAgents>(() => ({ labels: new Map(agentLabels), colors: agentColors }), [agentLabels, agentColors]);
  const hrefs = useMemo(() => mentionHrefs(webUrl), [webUrl]);
  const { badge } = row;

  return (
    <div className={`execution-item${isOpen ? " open" : ""}${row.group === "finished" ? " finished" : ""}`}>
      <button type="button" className="execution-row" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <span className="execution-row-chevron" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
        <span className="execution-row-title">{titleOf(row)} <small className="execution-row-id">{row.id}</small></span>
        <span className="execution-row-flow">{row.flowName}</span>
        <StatusBadge tone={badge.tone} label={badge.label} title={badge.title} />
        <span className="execution-row-time"><TimeAgo date={executionTimeOf(row)} /></span>
      </button>
      <span className="execution-row-actions">
        <ExecutionGridActions id={row.id} status={row.status} startedOverAs={row.startedOverAs} agentLabels={agentLabels} />
      </span>
      <Link href={executionUrl(row.id)} className="execution-row-open" title="Open the execution and its results" aria-label={`Open ${row.id}`}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5 4 12" /></svg>
      </Link>
      {isOpen && <ExecutionRowPanel executionId={row.id} isRunning={row.status === "running"} agents={agents} hrefs={hrefs} />}
    </div>
  );
}

function titleOf(row: ExecutionRow): string {
  return executionLabelOf({ pbiId: row.pbiId, pbiTitle: row.pbiTitle, taskLabel: taskLabelOf(row) });
}

function taskLabelOf(row: ExecutionRow): string {
  if (row.targetDeleted) {
    return `${row.target.label} (deleted)`;
  }

  return row.targetTitle ?? `${row.target.label} (not found)`;
}
