import type { DiagramConnector } from "@/models/DiagramConnector";
import type { GateOnLine } from "@/models/GateOnLine";
import type { StepView } from "./views";

// The dispatcher's holds the connections already show: a person's task ("Waiting for you: HT-1"), and the tasks a step
// depends on ("Waiting for XT-1, Q-1"), its gate among them. An open question or human task a plain "Waiting for" hold names
// is a person's task too: core resolves it into the step's waitsOnPeople, which the gate shows. Other holds (access, a
// provider limit, a free slot) are the held dot's.
const WAITS_ON_A_PERSON = "Waiting for you";
const WAITS_ON_TASKS = /^Waiting for [A-Z]+-\d/;

/** Why the step's task is held, other than waiting for a person or for other tasks; empty while it isn't held otherwise. */
export function heldReasonsOf(step: Pick<StepView, "heldBy"> | undefined): string[] {
  return (step?.heldBy ?? []).filter((reason) => !reason.startsWith(WAITS_ON_A_PERSON) && !WAITS_ON_TASKS.test(reason));
}

type GateFacts = Pick<StepView, "awaitsApproval" | "heldBy" | "waitsOnPeople">;

/** Why a blocked step's task is blocked (every reason it carries); null while it isn't blocked. */
export function blockedReasonsOf(step: Pick<StepView, "status" | "heldBy"> | undefined): string[] | null {
  return step?.status === "blocked" ? (step.heldBy ?? []) : null;
}

/**
 * The person's task a step waits for: the review its task depends on, else the first task the dispatcher names in its
 * "Waiting for you: Q-1, HT-2" hold (a question or a human task its run asked, which is no dependency), else the first open
 * person's task a plain "Waiting for …" hold names (waitsOnPeople); undefined while it waits for no one.
 */
export function personTaskOf(step: GateFacts | undefined): string | undefined {
  return step?.awaitsApproval ?? waitingForYouIds(step?.heldBy)[0] ?? step?.waitsOnPeople?.[0];
}

function waitingForYouIds(heldBy: readonly string[] | undefined): string[] {
  const reason = (heldBy ?? []).find((held) => held.startsWith(`${WAITS_ON_A_PERSON}:`));

  return reason ? reason.slice(WAITS_ON_A_PERSON.length + 1).split(",").map((id) => id.trim()).filter(Boolean) : [];
}

/**
 * The gates to draw, always on a connection (user decision 2026-11-11): a step whose task waits for a person's task (personTaskOf) gets
 * the marker on each required connection into it, or, when nothing feeds it (the first step), on each required connection
 * out of it, since what comes after it waits too. Each sits at its line's middle and opens that person's task.
 */
export function gatesOnLines(connectors: readonly DiagramConnector[], steps: ReadonlyMap<string, GateFacts>): GateOnLine[] {
  const required = connectors.filter((connector) => connector.kind === "required");
  const fed = new Set(required.map((connector) => connector.to));

  return required.flatMap((connector) => gateOn(connector, steps, fed));
}

/**
 * The steps that wait for a person's task with no connection to carry the marker (a one-step flow, a step joined only by
 * optional calls), by node, with that task: their card shows the marker beside its dots instead.
 */
export function gatesBesideCards(steps: readonly (GateFacts & { nodeId: string })[], gates: readonly GateOnLine[]): Map<string, string> {
  const onLines = new Set(gates.map((gate) => gate.nodeId));


  return new Map(steps.filter((step) => !onLines.has(step.nodeId)).flatMap(personTaskEntry));
}

function personTaskEntry(step: GateFacts & { nodeId: string }): [string, string][] {
  const personTask = personTaskOf(step);

  return personTask === undefined ? [] : [[step.nodeId, personTask]];
}

// At most one gate per connection: the gate into a step keeps the line, and a first step's gate out of it that would share
// that line goes beside its card (gatesBesideCards).
function gateOn(connector: DiagramConnector, steps: ReadonlyMap<string, GateFacts>, fed: ReadonlySet<string>): GateOnLine[] {
  const into = gateInto(connector, steps);

  return into.length > 0 ? into : gateOutOf(connector, steps, fed);
}

function gateInto(connector: DiagramConnector, steps: ReadonlyMap<string, GateFacts>): GateOnLine[] {
  const reviewId = personTaskOf(steps.get(connector.to));

  return reviewId === undefined ? [] : [gateAt(connector, connector.to, reviewId)];
}

function gateOutOf(connector: DiagramConnector, steps: ReadonlyMap<string, GateFacts>, fed: ReadonlySet<string>): GateOnLine[] {
  const reviewId = personTaskOf(steps.get(connector.from));

  return reviewId === undefined || fed.has(connector.from) ? [] : [gateAt(connector, connector.from, reviewId)];
}

function gateAt(connector: DiagramConnector, nodeId: string, reviewId: string): GateOnLine {
  return { id: `${connector.id}:${nodeId}`, nodeId, reviewId, x: connector.midpoint.x, y: connector.midpoint.y };
}
