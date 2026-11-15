"use client";

import { agentColorOf } from "@powerloom/ui";
import { useId } from "react";
import { gatesBesideCards, gatesOnLines } from "@/lib/executionMarkers";
import type { ExecutionView } from "@/lib/views";
import type { DiagramLayout } from "@/models/DiagramLayout";
import type { StepAgents } from "@/models/StepAgents";
import { GateMarker } from "./GateMarker";
import { StepCard } from "./StepCard";

// An execution's steps on its card, left to right in the order the flow runs them (its layout from lib/executionDiagram), the
// connectors drawn behind the cards in one inline SVG of the same size: solid when required, dashed when optional, as on
// the canvas. While it runs, the gates a step waits behind sit on its connections (lib/executionMarkers gatesOnLines), or beside
// its dots when no connection can carry them.
export function ExecutionDiagram({ view, layout, agents }: { view: ExecutionView; layout: DiagramLayout; agents: StepAgents }) {
  const steps = new Map(view.steps.map((step) => [step.nodeId, step]));
  const gates = view.status === "running" ? gatesOnLines(layout.connectors, steps) : [];
  const besideCards = view.status === "running" ? gatesBesideCards(view.steps, gates) : new Map<string, string>();

  return (
    <div className="execution-diagram">
      <div className="execution-diagram-area" style={{ width: layout.width, height: layout.height }}>
        <Connectors layout={layout} />
        {gates.map((gate) => <GateMarker key={gate.id} reviewId={gate.reviewId} style={{ left: gate.x, top: gate.y }} />)}
        {layout.cards.map((card) => (
          <StepCard
            key={card.nodeId}
            card={card}
            step={steps.get(card.nodeId)}
            runs={view.runs.filter((run) => run.nodeId === card.nodeId)}
            executionStatus={view.status}
            label={agents.labels.get(card.agentId) ?? card.agentId}
            color={agentColorOf(agents.colors, card.agentId)}
            gateBeside={besideCards.get(card.nodeId)}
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
