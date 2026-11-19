"use client";

import { useMemo } from "react";
import { diagramLayoutOf } from "@/lib/executionDiagram";
import type { ExecutionView } from "@/lib/views";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionDiagram } from "./ExecutionDiagram";

// The execution's steps left to right, each with its state and runs: the diagram the Executions page used to draw per flow.
export function ExecutionSteps({ view, agents, framed = true }: { view: ExecutionView; agents: StepAgents; /** In its own panel (the execution page); unfolded under a list line it sits plain. */ framed?: boolean }) {
  const layout = useMemo(() => diagramLayoutOf(view.definition), [view.definition]);

  return (
    <section className={framed ? "panel execution-steps" : "execution-steps"} aria-label="Steps">
      <ExecutionDiagram view={view} layout={layout} agents={agents} />
    </section>
  );
}
