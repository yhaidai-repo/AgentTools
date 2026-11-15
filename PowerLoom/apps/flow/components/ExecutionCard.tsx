"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { formatDuration, TimeAgo } from "@powerloom/ui";
import { diagramLayoutOf } from "@/lib/executionDiagram";
import { loopAgentOf, loopFactsOf } from "@/lib/loopFacts";
import type { ExecutionView } from "@/lib/views";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionCardFooter } from "./ExecutionCardFooter";
import { ExecutionDiagram } from "./ExecutionDiagram";
import { LinkedExecutions } from "./LinkedExecutions";
import { LoopFacts } from "./LoopFacts";
import { StartedOverAs } from "./StartedOverAs";
import { StopwatchIcon } from "./StopwatchIcon";
import { TargetLink } from "./TargetLink";
import { useExecutionActions } from "./useExecutionActions";
import { WaitingFor } from "./WaitingFor";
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
  const actions = useExecutionActions(view, agents.labels, { onRerun: () => onChanged(view.id), onStartedOver: async () => onStartedOver(), onCancelled: () => onChanged(view.id) });

  useScrolledTo(ref, focused);

  return (
    <article ref={ref} className={`panel execution-card${focused ? " focused" : ""}`}>
      <div className="execution-card-body">
        <CardHeader list={list} view={view} actions={actions} agents={agents} />
        {actions.problem && <p className="problems"><LinkedExecutions text={actions.problem} /></p>}
        <ExecutionDiagram view={view} layout={layout} agents={agents} />
      </div>
      <ExecutionCardFooter entries={list.executions} shownId={view.id} busy={busy} onShow={onShow} />
    </article>
  );
}

export function CardHeader({ list, view, actions, agents }: { list: FlowExecutionList; view: ExecutionView; actions: ExecutionActions; agents: StepAgents }) {
  const loopFacts = loopFactsOf(view.loops, loopAgentOf(view.definition, agents.labels));

  return (
    <div className="execution-card-head">
      <Link href={`/?flow=${encodeURIComponent(list.flowId)}`} className="execution-card-flow">{list.flowName}</Link>
      <Link href={executionUrl(view.id)} className="execution-card-id">{view.id}</Link>
      <span className="execution-card-facts">→ <TargetLink target={view.target} /> · <Timing view={view} />{view.startedBy !== null && <> · <span title={`Started by ${view.startedBy}`}><LinkedExecutions text={view.startedBy} /></span></>}{view.startedOverAs !== null && <> · <StartedOverAs view={view} /></>}{loopFacts.length > 0 && <> · <LoopFacts facts={loopFacts} /></>}</span>
      <WaitingFor view={view} />
      <CardMenu view={view} actions={actions} />
    </div>
  );
}

/** "5h ago" (the exact time on hover), and "· <stopwatch> 19h 23m" once it finished (its tooltip reads "Took 19h 23m"). */
function Timing({ view }: { view: ExecutionView }) {
  const started = <TimeAgo date={view.startedAt} />;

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
