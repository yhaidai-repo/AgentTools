"use client";

import { createContext, useContext } from "react";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { ExecutionsCanvasContextValue } from "@/models/ExecutionsCanvasContextValue";
import { agentColorIn } from "./PipelineContext";

export const ExecutionsCanvasContext = createContext<ExecutionsCanvasContextValue | null>(null);

/** One flow's frame and what its header needs; null frame when the flow is gone (a group still drawn for one render). */
export function useExecutionFrame(flowId: string): { frame: ExecutionFrameView | null; agents: ExecutionsCanvasContextValue["agents"]; show: ExecutionsCanvasContextValue["show"] } {
  const context = useCanvasContext();

  return { frame: context.frames.get(flowId) ?? null, agents: context.agents, show: context.show };
}

/** An agent card's colour: its agent's slot in the config's order, as on the Flows canvas. */
export function useCardColor(agentId: string): string {
  return agentColorIn(useCanvasContext().agentOrder, agentId);
}

function useCanvasContext(): ExecutionsCanvasContextValue {
  const context = useContext(ExecutionsCanvasContext);

  if (context === null) {
    throw new Error("An execution frame is drawn outside the Executions canvas.");
  }

  return context;
}
