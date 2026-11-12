"use client";

import type { AgentColorSource } from "@powerloom/ui";
import { useMemo } from "react";
import type { ExecutionView } from "@/lib/views";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionCard } from "./ExecutionCard";
import { useShownExecutions } from "./useShownExecutions";

interface ExecutionCardsProps {
  /** Every flow that has run, the latest start first, with its executions newest first. */
  lists: FlowExecutionList[];
  /** Each flow's newest execution in full. */
  latest: ExecutionView[];
  agents: FlowAgent[];
  /** Every stored agent in the config's order with its chosen colour: a step card's colour is its agent's. */
  agentColors: AgentColorSource[];
  /** The flow `?flow=` named: its card is scrolled to and highlighted. */
  focusFlowId: string | null;
}

// The Executions page: one card per flow on its newest execution, the latest activity first, in a responsive grid; the
// card's footer steps to the newer or older execution.
export function ExecutionCards({ lists, latest, agents, agentColors, focusFlowId }: ExecutionCardsProps) {
  const { frames, show, reload, follow } = useShownExecutions(lists, latest);
  const stepAgents = useMemo<StepAgents>(() => ({ labels: new Map(agents.map((agent) => [agent.id, agent.label])), colors: agentColors }), [agents, agentColors]);

  if (lists.length === 0) {
    return <p className="empty-note">No executions yet</p>;
  }

  return (
    <div className="execution-cards">
      {frames.map((frame) => <ExecutionCard key={frame.list.flowId} frame={frame} agents={stepAgents} focused={frame.list.flowId === focusFlowId} onShow={(executionId) => show(frame.list.flowId, executionId)} onChanged={reload} onStartedOver={() => follow(frame.list.flowId)} />)}
    </div>
  );
}
