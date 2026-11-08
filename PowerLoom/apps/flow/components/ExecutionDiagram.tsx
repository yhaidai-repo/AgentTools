"use client";

import { useId, useMemo } from "react";
import { diagramLayoutOf } from "@/lib/executionDiagram";
import type { ExecutionView } from "@/lib/views";
import type { DiagramLayout } from "@/models/DiagramLayout";
import type { StepAgents } from "@/models/StepAgents";
import { agentColorIn } from "./PipelineContext";
import { StepCard } from "./StepCard";

// An execution's steps on its card, left to right in the order the flow runs them (lib/executionDiagram), the connectors
// drawn behind the cards in one inline SVG of the same size: solid when required, dashed when optional, as on the canvas.
export function ExecutionDiagram({ view, agents }: { view: ExecutionView; agents: StepAgents }) {
  const layout = useMemo(() => diagramLayoutOf(view.definition), [view.definition]);
  const steps = new Map(view.steps.map((step) => [step.nodeId, step]));

  return (
    <div className="execution-diagram">
      <div className="execution-diagram-area" style={{ width: layout.width, height: layout.height }}>
        <Connectors layout={layout} />
        {layout.cards.map((card) => (
          <StepCard
            key={card.nodeId}
            card={card}
            step={steps.get(card.nodeId)}
            runs={view.runs.filter((run) => run.nodeId === card.nodeId)}
            executionStatus={view.status}
            label={agents.labels.get(card.agentId) ?? card.agentId}
            color={agentColorIn(agents.order, card.agentId)}
          />
        ))}
      </div>
    </div>
  );
}

function Connectors({ layout }: { layout: DiagramLayout }) {
  const markerId = `connector-arrow-${useId().replace(/[^\w-]/g, "")}`;

  return (
    <svg className="execution-diagram-lines" width={layout.width} height={layout.height} aria-hidden="true">
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" />
        </marker>
      </defs>
      {layout.connectors.map((connector) => <line key={connector.id} className={connector.kind} x1={connector.x1} y1={connector.y1} x2={connector.x2} y2={connector.y2} markerEnd={`url(#${markerId})`} />)}
    </svg>
  );
}
