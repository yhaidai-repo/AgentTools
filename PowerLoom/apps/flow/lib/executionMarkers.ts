import type { DiagramConnector } from "@/models/DiagramConnector";
import type { GateOnLine } from "@/models/GateOnLine";
import type { StepView } from "./views";

// The dispatcher holds a task behind a person's task with this reason; that is the gate marker's, not the held dot's.
const WAITING_FOR_YOU = "Waiting for you";

/** Why the step's task is held, other than waiting for a person (the gate marker says that); empty while it isn't held. */
export function heldReasonsOf(step: Pick<StepView, "heldBy"> | undefined): string[] {
  return (step?.heldBy ?? []).filter((reason) => !reason.startsWith(WAITING_FOR_YOU));
}

/**
 * The gates to draw on connections: each required connection into a step whose task waits for a person's review gets a
 * marker at its middle, linking to that review. A step with no such connection (the first one) shows it beside its dots.
 */
export function gatesOnLines(connectors: readonly DiagramConnector[], steps: ReadonlyMap<string, Pick<StepView, "awaitsApproval">>): GateOnLine[] {
  return connectors.flatMap((connector) => gateOnLine(connector, steps.get(connector.to)?.awaitsApproval));
}

/** The steps whose waiting is already drawn on a connection into them. */
export function gatedByLine(gates: readonly GateOnLine[]): Set<string> {
  return new Set(gates.map((gate) => gate.nodeId));
}

function gateOnLine(connector: DiagramConnector, reviewId: string | undefined): GateOnLine[] {
  if (reviewId === undefined || connector.kind !== "required") {
    return [];
  }

  return [{ id: connector.id, nodeId: connector.to, reviewId, x: (connector.x1 + connector.x2) / 2, y: (connector.y1 + connector.y2) / 2 }];
}
