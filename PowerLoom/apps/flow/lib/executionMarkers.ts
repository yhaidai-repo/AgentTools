import type { DiagramConnector } from "@/models/DiagramConnector";
import type { GateOnLine } from "@/models/GateOnLine";
import type { StepView } from "./views";

// The dispatcher's holds the connections already show: a person's task ("Waiting for you: HT-1"), and the tasks a step
// depends on ("Waiting for XT-1, HT-1"), its gate among them. Other holds (access, a provider limit, a free slot) are the
// held dot's.
const WAITS_ON_A_PERSON = "Waiting for you";
const WAITS_ON_TASKS = /^Waiting for [A-Z]+-\d/;

/** Why the step's task is held, other than waiting for a person or for other tasks; empty while it isn't held otherwise. */
export function heldReasonsOf(step: Pick<StepView, "heldBy"> | undefined): string[] {
  return (step?.heldBy ?? []).filter((reason) => !reason.startsWith(WAITS_ON_A_PERSON) && !WAITS_ON_TASKS.test(reason));
}

/**
 * The gates to draw, always on a connection (user decision 2026-11-11): a step whose task waits for a person's task gets
 * the marker on each required connection into it, or, when nothing feeds it (the first step), on each required connection
 * out of it, since what comes after it waits too. Each sits at its line's middle and opens that person's task.
 */
export function gatesOnLines(connectors: readonly DiagramConnector[], steps: ReadonlyMap<string, Pick<StepView, "awaitsApproval">>): GateOnLine[] {
  const required = connectors.filter((connector) => connector.kind === "required");
  const fed = new Set(required.map((connector) => connector.to));

  return required.flatMap((connector) => [...gateInto(connector, steps), ...gateOutOf(connector, steps, fed)]);
}

function gateInto(connector: DiagramConnector, steps: ReadonlyMap<string, Pick<StepView, "awaitsApproval">>): GateOnLine[] {
  const reviewId = steps.get(connector.to)?.awaitsApproval;

  return reviewId === undefined ? [] : [gateAt(connector, connector.to, reviewId)];
}

function gateOutOf(connector: DiagramConnector, steps: ReadonlyMap<string, Pick<StepView, "awaitsApproval">>, fed: ReadonlySet<string>): GateOnLine[] {
  const reviewId = steps.get(connector.from)?.awaitsApproval;

  return reviewId === undefined || fed.has(connector.from) ? [] : [gateAt(connector, connector.from, reviewId)];
}

function gateAt(connector: DiagramConnector, nodeId: string, reviewId: string): GateOnLine {
  return { id: `${connector.id}:${nodeId}`, nodeId, reviewId, x: (connector.x1 + connector.x2) / 2, y: (connector.y1 + connector.y2) / 2 };
}
