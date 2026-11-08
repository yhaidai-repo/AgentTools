"use client";

import Link from "next/link";
import type { NodeProps } from "@xyflow/react";
import { LocalTime, StationLine } from "@powerloom/ui";
import { stationsOf } from "@/lib/stations";
import { executionUrl } from "@/lib/webUrl";
import type { PipelineNode } from "@/models/PipelineNode";
import { ExecutionPager } from "./ExecutionPager";
import { useExecutionFrame } from "./ExecutionsCanvasContext";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

// One flow's frame on the Executions canvas, in the Flows canvas' frame: the header row above it (the flow, the shown
// execution, its status, target and start, the pager on the right) and the progress line at its top, above the cards.
export function ExecutionFrame({ id }: NodeProps<PipelineNode>) {
  const { frame, agents, show } = useExecutionFrame(id);

  if (frame === null) {
    return null;
  }

  const { list, view, busy } = frame;
  const isAgentWorking = view.runs.some((run) => run.outcome === "running");

  return (
    <div className="pipeline execution-frame">
      <div className="pipeline-header nodrag nopan">
        <Link href={`/?flow=${encodeURIComponent(list.flowId)}`} className="flow-name">{list.flowName}</Link>
        <Link href={executionUrl(view.id)}><code>{view.id}</code></Link>
        <StatusBadge tone={view.status} />
        <TargetLink target={view.target} />
        <span className="muted"><LocalTime date={view.startedAt} /></span>
        <span className="spacer" />
        <ExecutionPager entries={list.executions} shownId={view.id} busy={busy} onShow={(executionId) => show(list.flowId, executionId)} />
      </div>
      <div className="execution-stations">
        <StationLine stations={stationsOf(view, agents)} running={isAgentWorking} />
      </div>
    </div>
  );
}
