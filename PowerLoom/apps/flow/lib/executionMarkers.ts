import type { DiagramConnector } from "@/models/DiagramConnector";
import type { GateOnLine } from "@/models/GateOnLine";
import type { StepView } from "./views";

// The dispatcher's holds the connections already show: a person's task ("Waiting for you: HT-1"), and the tasks a step
// depends on ("Waiting for XT-1, Q-1"), its gate among them. Core resolves the open questions and human tasks either hold
// names into the step's waitsOnPeople; the gate shows each such item on the step that asked it (personItemsShown). Other holds (access, a provider limit, a free slot) are the
// held dot's.
const WAITS_ON_A_PERSON = "Waiting for you";
const WAITS_ON_TASKS = /^Waiting for [A-Z]+-\d/;

/** Why the step's task is held, other than waiting for a person or for other tasks; empty while it isn't held otherwise. */
export function heldReasonsOf(step: Pick<StepView, "heldBy"> | undefined): string[] {
  return (step?.heldBy ?? []).filter((reason) => !reason.startsWith(WAITS_ON_A_PERSON) && !WAITS_ON_TASKS.test(reason));
}

/** The steps a step's task waits for, as "Refinement (RT-39657-007)" (the step's agent label and its task id); a task no step stands for is its bare id. */
export function waitsForStepsOf(step: Pick<StepView, "waitsOnTasks"> | undefined, steps: readonly Pick<StepView, "itemId" | "agent">[], labels: ReadonlyMap<string, string>): string[] {
  return (step?.waitsOnTasks ?? []).map((taskId) => {
    const waitedOn = steps.find((other) => other.itemId === taskId);

    return waitedOn === undefined ? taskId : `${labels.get(waitedOn.agent) ?? waitedOn.agent} (${taskId})`;
  });
}

type GateFacts = Pick<StepView, "awaitsApproval" | "waitsOnPeople" | "personItemsShown">;

/** Why a blocked step's task is blocked (every reason it carries); null while it isn't blocked. */
export function blockedReasonsOf(step: Pick<StepView, "status" | "heldBy"> | undefined): string[] | null {
  return step?.status === "blocked" ? (step.heldBy ?? []) : null;
}

/**
 * The person's task a step waits for: the review its task depends on, else the first open question or human task core found it
 * waiting for (waitsOnPeople: its dependsOn and its "Waiting for …" holds, an item closed since left out); undefined while it waits
 * for no one.
 */
export function personTaskOf(step: GateFacts | undefined): string | undefined {
  return step?.awaitsApproval ?? step?.waitsOnPeople?.[0];
}

/**
 * The person's item a step carries the marker of: the review its task waits behind, else the first open item drawn on it (core's
 * personItemsShown: those its task asked, and those it waits for that no step asked), skipping the items `claimed` by another step's review.
 */
export function markerItemOf(step: GateFacts | undefined, claimed: ReadonlySet<string> = new Set()): string | undefined {
  return step?.awaitsApproval ?? step?.personItemsShown?.find((itemId) => !claimed.has(itemId));
}

/**
 * The gates to draw, always on a connection (user decision 2026-11-11): a step that carries a person's item (markerItemOf) gets
 * the marker on each required connection into it, or, when nothing feeds it (the first step), on each required connection
 * out of it, since what comes after it waits too. Each sits at its line's middle and opens that person's item.
 */
export function gatesOnLines(connectors: readonly DiagramConnector[], steps: ReadonlyMap<string, GateFacts>): GateOnLine[] {
  const required = connectors.filter((connector) => connector.kind === "required");
  const fed = new Set(required.map((connector) => connector.to));
  const markers = markersOf(steps);

  return required.flatMap((connector) => gateOn(connector, markers, fed));
}

// An item is marked once: a review that gates a step is drawn on that step's connection, not again on the step that asked it.
function markersOf(steps: Iterable<readonly [string, GateFacts]>): Map<string, string> {
  const entries = [...steps];
  const reviews = new Set(entries.flatMap(([, step]) => (step.awaitsApproval === undefined ? [] : [step.awaitsApproval])));

  return new Map(entries.flatMap(([nodeId, step]) => markerEntry(nodeId, markerItemOf(step, reviews))));
}

function markerEntry(nodeId: string, itemId: string | undefined): [string, string][] {
  return itemId === undefined ? [] : [[nodeId, itemId]];
}

/**
 * The steps that carry a person's item with no connection to carry the marker (a one-step flow, a step joined only by
 * optional calls), by node, with that item: their card shows the marker beside its dots instead.
 */
export function gatesBesideCards(steps: readonly (GateFacts & { nodeId: string })[], gates: readonly GateOnLine[]): Map<string, string> {
  const onLines = new Set(gates.map((gate) => gate.nodeId));
  const markers = markersOf(steps.map((step) => [step.nodeId, step] as const));

  return new Map([...markers].filter(([nodeId]) => !onLines.has(nodeId)));
}

// At most one gate per connection: the gate into a step keeps the line, and a first step's gate out of it that would share
// that line goes beside its card (gatesBesideCards).
function gateOn(connector: DiagramConnector, markers: ReadonlyMap<string, string>, fed: ReadonlySet<string>): GateOnLine[] {
  const into = gateInto(connector, markers);

  return into.length > 0 ? into : gateOutOf(connector, markers, fed);
}

function gateInto(connector: DiagramConnector, markers: ReadonlyMap<string, string>): GateOnLine[] {
  const reviewId = markers.get(connector.to);

  return reviewId === undefined ? [] : [gateAt(connector, connector.to, reviewId)];
}

function gateOutOf(connector: DiagramConnector, markers: ReadonlyMap<string, string>, fed: ReadonlySet<string>): GateOnLine[] {
  const reviewId = markers.get(connector.from);

  return reviewId === undefined || fed.has(connector.from) ? [] : [gateAt(connector, connector.from, reviewId)];
}

function gateAt(connector: DiagramConnector, nodeId: string, reviewId: string): GateOnLine {
  return { id: `${connector.id}:${nodeId}`, nodeId, reviewId, x: connector.midpoint.x, y: connector.midpoint.y };
}
