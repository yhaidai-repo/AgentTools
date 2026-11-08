"use client";

import { createContext, useContext } from "react";
import { agentColor } from "@powerloom/ui";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineContextValue } from "@/models/PipelineContextValue";
import type { PipelineView } from "@/models/PipelineView";

export const PipelineContext = createContext<PipelineContextValue | null>(null);

/** One pipeline's view and the header actions; null view when the pipeline is gone (a group still drawn for one frame). */
export function usePipeline(id: string): { view: PipelineView | null; actions: PipelineActions } {
  const context = useWorkspaceContext();

  return { view: context.views.get(id) ?? null, actions: context.actions };
}

/** An agent's colour: its slot in the config's order, as AgentTag and the Dashboard colour it; past the end when unknown. */
export function useAgentColor(agentId: string): string {
  return agentColorIn(useWorkspaceContext().agentOrder, agentId);
}

/** Whether the agent is turned off, so its card shows it paused. */
export function useIsAgentPaused(agentId: string): boolean {
  return useWorkspaceContext().pausedAgents.has(agentId);
}

export function agentColorIn(agentOrder: readonly string[], agentId: string): string {
  const slot = agentOrder.indexOf(agentId);

  return agentColor(slot < 0 ? agentOrder.length : slot);
}

function useWorkspaceContext(): PipelineContextValue {
  const context = useContext(PipelineContext);

  if (context === null) {
    throw new Error("A pipeline group is drawn outside the workspace.");
  }

  return context;
}
