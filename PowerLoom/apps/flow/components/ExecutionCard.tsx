"use client";

import Link from "next/link";
import { useEffect, useRef, type RefObject } from "react";
import { formatDuration, LocalTime } from "@powerloom/ui";
import { progressBarOf } from "@/lib/executionCards";
import type { ExecutionView } from "@/lib/views";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionDiagram } from "./ExecutionDiagram";
import { OlderTab } from "./OlderTab";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

interface ExecutionCardProps {
  frame: ExecutionFrameView;
  agents: StepAgents;
  /** The card `?flow=` named: scrolled to and highlighted. */
  focused: boolean;
  onShow(executionId: string): void;
}

// One flow on the Executions page, on the execution it shows: the header line, the progress bar, the steps left to right,
// and the tab on the right edge to older executions.
export function ExecutionCard({ frame, agents, focused, onShow }: ExecutionCardProps) {
  const ref = useRef<HTMLElement>(null);
  const { list, view, busy } = frame;

  useScrolledTo(ref, focused);

  return (
    <article ref={ref} className={`panel execution-card${focused ? " focused" : ""}`}>
      <div className="execution-card-body">
        <CardHeader list={list} view={view} />
        <ProgressBar view={view} />
        <ExecutionDiagram view={view} agents={agents} />
      </div>
      <OlderTab entries={list.executions} shownId={view.id} busy={busy} onShow={onShow} />
    </article>
  );
}

function CardHeader({ list, view }: { list: FlowExecutionList; view: ExecutionView }) {
  return (
    <div className="execution-card-head">
      <Link href={`/?flow=${encodeURIComponent(list.flowId)}`} className="execution-card-flow">{list.flowName}</Link>
      <Link href={executionUrl(view.id)} className="execution-card-id">{view.id}</Link>
      <StatusBadge tone={view.status} />
      <span className="execution-card-facts">→ <TargetLink target={view.target} /> · <Timing view={view} /></span>
    </div>
  );
}

/** "started <time>" while it runs, "took <duration>" once it finished. */
function Timing({ view }: { view: ExecutionView }) {
  if (view.finishedAt === null) {
    return <>started <LocalTime date={view.startedAt} /></>;
  }

  return <>took {formatDuration(Date.parse(view.finishedAt) - Date.parse(view.startedAt))}</>;
}

function ProgressBar({ view }: { view: ExecutionView }) {
  const bar = progressBarOf(view);

  return (
    <div className={`execution-progress ${bar.tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={bar.percent}>
      <span style={{ width: `${bar.percent}%` }} />
    </div>
  );
}

function useScrolledTo(ref: RefObject<HTMLElement | null>, focused: boolean) {
  useEffect(() => {
    if (focused) {
      ref.current?.scrollIntoView({ block: "center" });
    }
  }, [ref, focused]);
}
