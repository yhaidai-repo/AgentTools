"use client";

import { createContext, useContext } from "react";
import type { VaultIntegrations } from "@powerloom/core/src/models/VaultIntegrations";
import { agentColorOf } from "@powerloom/ui";
import type { MailboxChoice } from "@/models/MailboxChoice";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineContextValue } from "@/models/PipelineContextValue";
import type { PipelineView } from "@/models/PipelineView";

export const PipelineContext = createContext<PipelineContextValue | null>(null);

/** One pipeline's view and the header actions; null view when the pipeline is gone (a group still drawn for one frame). */
export function usePipeline(id: string): { view: PipelineView | null; actions: PipelineActions } {
  const context = useWorkspaceContext();

  return { view: context.views.get(id) ?? null, actions: context.actions };
}

/** An agent's colour, as AgentTag and the Dashboard colour it: the chosen one, else its slot in the config's order. */
export function useAgentColor(agentId: string): string {
  return agentColorOf(useWorkspaceContext().agentColors, agentId);
}

/** Whether the agent is turned off, so its card shows it paused. */
export function useIsAgentPaused(agentId: string): boolean {
  return useWorkspaceContext().pausedAgents.has(agentId);
}

/** The vault's connected mailboxes, for a New mail trigger's filter; null when they could not be read (or outside the workspace). */
export function useMailboxes(): readonly MailboxChoice[] | null {
  return useContext(PipelineContext)?.mailboxes ?? null;
}

const NO_INTEGRATIONS: VaultIntegrations = { ado: false, github: false };

/** Which outside systems the vault has; none outside the workspace. */
export function useIntegrations(): VaultIntegrations {
  return useContext(PipelineContext)?.integrations ?? NO_INTEGRATIONS;
}

const NO_ZONE = "UTC";

/** The zone the vault's schedules are read in; UTC outside the workspace. */
export function useScheduleZone(): string {
  return useContext(PipelineContext)?.scheduleZone ?? NO_ZONE;
}

function useWorkspaceContext(): PipelineContextValue {
  const context = useContext(PipelineContext);

  if (context === null) {
    throw new Error("A pipeline group is drawn outside the workspace.");
  }

  return context;
}
