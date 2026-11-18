"use client";

import { useMemo, useState } from "react";
import { TimeAgo, type AgentColorSource } from "@powerloom/ui";
import type { ExecutionRow } from "@/models/ExecutionRow";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionRowPanel } from "./ExecutionRowPanel";
import { StatusBadge } from "./StatusBadge";

interface ExecutionRowViewProps {
  row: ExecutionRow;
  /** The configured agents' names, as pairs (they cross from the server page to this client row), for the scheme's cards. */
  agentLabels: readonly (readonly [string, string])[];
  agentColors: readonly AgentColorSource[];
}

// One execution on the Executions page, on a line: the flow, what it ran for (the title first, the id small), how it stands in words and when it started.
// A click unfolds the execution's scheme under the line (it is read when first opened); the scheme's own link opens the execution page.
export function ExecutionRowView({ row, agentLabels, agentColors }: ExecutionRowViewProps) {
  const [isOpen, setIsOpen] = useState(false);
  const agents = useMemo<StepAgents>(() => ({ labels: new Map(agentLabels), colors: agentColors }), [agentLabels, agentColors]);
  const { badge } = row;

  return (
    <div className={isOpen ? "execution-item open" : "execution-item"}>
      <button type="button" className="execution-row" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <span className="execution-row-chevron" aria-hidden="true">›</span>
        <span className="execution-row-flow">{row.flowName}</span>
        <span className="execution-row-target">{targetTitleOf(row)} <small className="execution-row-id">{row.id}</small></span>
        <StatusBadge tone={badge.tone} label={badge.label} title={badge.title} />
        <span className="execution-row-time"><TimeAgo date={row.startedAt} /></span>
      </button>
      {isOpen && <ExecutionRowPanel executionId={row.id} isRunning={row.status === "running"} agents={agents} />}
    </div>
  );
}

function targetTitleOf(row: ExecutionRow): string {
  if (row.targetDeleted) {
    return `${row.target.label} (deleted)`;
  }

  return row.targetTitle ?? row.target.label;
}
