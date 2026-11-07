"use client";

import { createContext, useContext } from "react";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineContextValue } from "@/models/PipelineContextValue";
import type { PipelineView } from "@/models/PipelineView";

export const PipelineContext = createContext<PipelineContextValue | null>(null);

/** One pipeline's view and the header actions; null view when the pipeline is gone (a group still drawn for one frame). */
export function usePipeline(id: string): { view: PipelineView | null; actions: PipelineActions } {
  const context = useContext(PipelineContext);

  if (context === null) {
    throw new Error("A pipeline group is drawn outside the workspace.");
  }

  return { view: context.views.get(id) ?? null, actions: context.actions };
}
