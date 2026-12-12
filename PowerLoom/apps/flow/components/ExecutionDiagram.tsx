"use client";

import { agentColorOf } from "@powerloom/ui";
import { useId } from "react";
import { gatesBesideCards, gatesOnLines, waitsForStepsOf } from "@/lib/executionMarkers";
import { isUncalledWorker } from "@/lib/orchestratedSteps";
import type { ExecutionView } from "@/lib/views";
import type { DiagramLayout } from "@/models/DiagramLayout";
import type { StepAgents } from "@/models/StepAgents";
import { GateMarker } from "./GateMarker";
import { resultHrefOf } from "@/lib/resultLinks";
import { StepCard } from "./StepCard";

// An execution's steps on its card, left to right in the order the flow runs them, or an orchestrated flow's entry and then the agents
// it may call (its layout from lib/executionDiagram), the
// connectors drawn behind the cards in one inline SVG of the same size: routed as on the canvas (lib/diagramRoutes): solid
// when required, dashed when optional, a loop's closing call as its arc with the loop's chip. While it runs, the gates a step waits behind sit on its connections (lib/executionMarkers gatesOnLines), or beside
// its dots when no connection can carry them.
export function ExecutionDiagram({ view, layout, agents }: { view: ExecutionView; layout: DiagramLayout; agents: StepAgents }) {
  const steps = new Map(view.steps.map((step) => [step.nodeId, step]));
  const runsOf = (nodeId: string) => view.runs.filter((run) => run.nodeId === nodeId);
  const gates = view.status === "running" ? gatesOnLines(layout.connectors, steps) : [];
  const besideCards = view.status === "running" ? gatesBesideCards(view.steps, gates) : new Map<string, string>();

  return (
    <div className="execution-diagram">
      <div className="execution-diagram-area" style={{ width: layout.width, height: layout.height }}>
        <Connectors layout={layout} />
        {layout.loops.map((chip) => <span key={chip.edgeId} className="exec-loop-chip" style={{ left: chip.x, top: chip.y }} title={`Loop: at most ${chip.max} passes`}>↻ {chip.max}</span>)}
        {gates.map((gate) => <GateMarker key={gate.id} reviewId={gate.reviewId} style={{ left: gate.x, top: gate.y }} />)}
        {layout.cards.map((card) => (
          <StepCard
            key={card.nodeId}
            card={card}
            step={steps.get(card.nodeId)}
            runs={runsOf(card.nodeId)}
            executionStatus={view.status}
            label={agents.labels.get(card.agentId) ?? card.agentId}
            color={agentColorOf(agents.colors, card.agentId)}
            gateBeside={besideCards.get(card.nodeId)}
            waitsFor={waitsForStepsOf(steps.get(card.nodeId), view.steps, agents.labels)}
            resultHref={resultHrefOf(view, card.nodeId)}
            isUncalled={isUncalledWorker(view.definition, { nodeId: card.nodeId, itemId: steps.get(card.nodeId)?.itemId ?? null }, runsOf(card.nodeId))}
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
      {layout.connectors.map((connector) => <path key={connector.id} className={connector.kind} d={connector.path} fill="none" markerEnd={`url(#${markerId})`} />)}
    </svg>
  );
}
