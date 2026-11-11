"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { formatDuration } from "@powerloom/ui";
import { diagramLayoutOf } from "@/lib/executionDiagram";
import { executionStatusBadge } from "@/lib/executionStatus";
import type { ExecutionView } from "@/lib/views";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionCardFooter } from "./ExecutionCardFooter";
import { ExecutionDiagram } from "./ExecutionDiagram";
import { StartedAgo } from "./StartedAgo";
import { LinkedExecutions } from "./LinkedExecutions";
import { StartedBy } from "./StartedBy";
import { StartedOverAs } from "./StartedOverAs";
import { StatusBadge } from "./StatusBadge";
import { StopwatchIcon } from "./StopwatchIcon";
import { TargetLink } from "./TargetLink";
import { useExecutionActions } from "./useExecutionActions";
import { CardMenu } from "./CardMenu";

interface ExecutionCardProps {
  frame: ExecutionFrameView;
  agents: StepAgents;
  /** The card `?flow=` named: scrolled to and highlighted. */
  focused: boolean;
  onShow(executionId: string): void;
  /** An action changed this execution (a re-run): read it again. */
  onChanged(executionId: string): Promise<void>;
  /** A start over made a new execution: the card shows its flow's newest again. */
  onStartedOver(): void;
}

// One flow on the Executions page, on the execution it shows: the header line, the steps left to right, and the footer to
// step to the newer or older execution.
export function ExecutionCard({ frame, agents, focused, onShow, onChanged, onStartedOver }: ExecutionCardProps) {
  const ref = useRef<HTMLElement>(null);
  const { list, view, busy } = frame;
  const layout = useMemo(() => diagramLayoutOf(view.definition), [view.definition]);
  const actions = useExecutionActions(view, agents.labels, { onRerun: () => onChanged(view.id), onStartedOver: async () => onStartedOver() });

  useScrolledTo(ref, focused);

  return (
    <article ref={ref} className={`panel execution-card${focused ? " focused" : ""}`}>
      <div className="execution-card-body">
        <CardHeader list={list} view={view} actions={actions} />
        {actions.problem && <p className="problems"><LinkedExecutions text={actions.problem} /></p>}
        <ExecutionDiagram view={view} layout={layout} agents={agents} />
      </div>
      <ExecutionCardFooter entries={list.executions} shownId={view.id} busy={busy} onShow={onShow} />
    </article>
  );
}

function CardHeader({ list, view, actions }: { list: FlowExecutionList; view: ExecutionView; actions: ExecutionActions }) {
  return (
    <div className="execution-card-head">
      <Link href={`/?flow=${encodeURIComponent(list.flowId)}`} className="execution-card-flow">{list.flowName}</Link>
      <Link href={executionUrl(view.id)} className="execution-card-id">{view.id}</Link>
      <span className="execution-card-facts">→ <TargetLink target={view.target} /> · <Timing view={view} /> · <StartedBy view={view} />{view.startedOverAs !== null && <> · <StartedOverAs view={view} /></>}</span>
      <span className="execution-card-status"><StatusBadge {...executionStatusBadge(view)} /></span>
      <CardMenu view={view} actions={actions} />
    </div>
  );
}

/** "<clock> 5h ago" (the exact time on hover), and "· <stopwatch> 19h 23m" once it finished (its tooltip reads "Took 19h 23m"). */
function Timing({ view }: { view: ExecutionView }) {
  const started = <StartedAgo date={view.startedAt} />;

  if (view.finishedAt === null) {
    return started;
  }

  const duration = formatDuration(Date.parse(view.finishedAt) - Date.parse(view.startedAt));

  return <>{started} · <span className="execution-card-took" title={`Took ${duration}`}><StopwatchIcon /> {duration}</span></>;
}

function useScrolledTo(ref: RefObject<HTMLElement | null>, focused: boolean) {
  useEffect(() => {
    if (focused) {
      ref.current?.scrollIntoView({ block: "center" });
    }
  }, [ref, focused]);
}
