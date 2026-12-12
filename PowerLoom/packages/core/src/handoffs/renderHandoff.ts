import type { HandoffRefs } from "@powerloom/db";
import type { HandoffContext } from "../models/HandoffContext";
import type { HandoffView } from "../models/HandoffView";
import type { NewHandoff } from "../models/NewHandoff";
import type { PreviousResult } from "../models/PreviousResult";
import type { WorkerResult } from "../models/WorkerResult";
import { UNTRUSTED_REPORT_NOTE, hasInspectorBlock } from "../inspection/inspectionReportText";
import { REJECTED_BY_USER, itemStatusLabel } from "../tasks/itemStatusLabel";
import { AGENT_DATA_NOTE } from "./agentDataNote";
import { escapeBlockText } from "./escapeBlockText";

const INTENT_LINES: Record<NewHandoff["intent"], string> = {
  continue: "carry the work on from here",
  ask: "answer this; the sender waits for it and runs again",
  review: "review the sender's output; the tasks after it wait for your decision",
  return: "take the work back and redo what it names",
};

const MAX_WORKER_RESULT_CHARS = 12_000;

// The one hand-off renderer (user decision 2026-10-28): what the receiving agent reads first, the human task's body and
// the Continue chat's section are all rendered here, so an agent and a person see the same package.

/** (a) The receiving agent's first block: the hand-offs that created its task, the outcomes of the hand-offs it waits
 *  for, the results of the workers' tasks it waited for, then its own previous result. Empty when there is none of them. */
export function handoffContextBlock(context: HandoffContext): string {
  const shown = { ...context, dependencies: outcomesWithoutResult(context) };
  const parts = [...shown.incoming.map(incomingElement), ...shown.dependencies.map(outcomeElement), ...(shown.workerResults ?? []).map(workerResultElement), ...previousElement(shown.previous)];

  return parts.length > 0 ? [...parts, readingOrder(shown)].join("\n") : "";
}

/** The workers' results alone, for the note a continued conversation opens with; empty without any. */
export function workerResultsBlock(results: WorkerResult[]): string {
  return results.map(workerResultElement).join("\n");
}

// A worker's task says everything in its own element, how it closed included: its hand-off's outcome would only add "(no answer)".
function outcomesWithoutResult({ dependencies, workerResults }: HandoffContext): HandoffView[] {
  const shownAsResults = new Set((workerResults ?? []).map((result) => result.taskId));

  return dependencies.filter((handoff) => !shownAsResults.has(handoff.toItemId));
}

function workerResultElement(result: WorkerResult): string {
  const run = result.runId === null ? "" : ` run="RUN-${result.runId}" result="${result.resultStatus}"`;
  const attributes = `item="${result.taskId}" agent="${result.agent}" status="${result.taskStatus}"${run}`;
  const note = result.body !== null && hasInspectorBlock(result.body) ? [UNTRUSTED_REPORT_NOTE] : [];
  const closedWith = result.resolution === null ? [] : [`Closed with: ${asData(result.resolution)}`];

  return [`<worker-result ${attributes}>`, ...closedWith, AGENT_DATA_NOTE, ...note, "", workerBodyOf(result), "</worker-result>"].join("\n");
}

function workerBodyOf({ body, runId }: WorkerResult): string {
  if (body === null) {
    return "(no result)";
  }

  const text = asData(body);

  return text.length > MAX_WORKER_RESULT_CHARS ? `${text.slice(0, MAX_WORKER_RESULT_CHARS)}\n(cut; read the whole result with ref_read RUN-${runId})` : text;
}

// Another agent's text can neither close its element nor open one of its own, nor any other block of the first message.
function asData(text: string): string {
  return escapeBlockText(text);
}

/** (b) The package a question or human task made by a hand-off keeps apart from its body (`data.handoffContext`): the UI
 *  shows it collapsed under the item's own text, so a person finds the one-line question first. */
export function handoffContextMarkdown(handoff: NewHandoff): string {
  return packageMarkdown(handoff);
}

/** (c) The Continue chat note's section on an item: where it came from and how what it waits for closed; null when no
 *  hand-off touches it. */
export function handoffChatSection(context: HandoffContext): string | null {
  const parts = [...context.incoming.map(packageMarkdown), ...context.dependencies.map(outcomeMarkdown)];

  return parts.length > 0 ? parts.join("\n\n") : null;
}

function incomingElement(handoff: HandoffView): string {
  const attributes = `from="${asData(handoff.from.taskId)}" agent="${asData(handoff.from.agent)}"${runAttribute(handoff.from.runId)} intent="${handoff.intent}" gate="${handoff.gate}"`;
  const refs = refsLines(handoff.package.refs).map(asData);

  return [`<handoff ${attributes}>`, AGENT_DATA_NOTE, asData(handoff.package.body), ...refs, "</handoff>"].join("\n");
}

function outcomeElement(handoff: HandoffView): string {
  const attributes = `item="${handoff.toItemId}" intent="${handoff.intent}" gate="${handoff.gate}" status="${itemStatusLabel({ status: handoff.targetStatus })}"`;

  return [`<handoff-outcome ${attributes}>`, ...outcomeLines(handoff).map(asData), "</handoff-outcome>"].join("\n");
}

// A reject or a cancel is a person's "no": the sender goes on without the answer, so it is told that, then any reason given.
function outcomeLines({ targetStatus, targetResolution }: HandoffView): string[] {
  const note = declinedNote(targetStatus);
  const reason = targetResolution === null ? [] : [targetResolution];

  return note === null && reason.length === 0 ? ["(no answer)"] : [...(note === null ? [] : [note]), ...reason];
}

function declinedNote(targetStatus: string): string | null {
  return targetStatus === "dismissed" || targetStatus === "cancelled" ? REJECTED_BY_USER : null;
}

function previousElement(previous: PreviousResult | null): string[] {
  if (!previous) {
    return [];
  }

  const run = previous.runId === null ? "an earlier run" : `RUN-${previous.runId}`;

  const note = hasInspectorBlock(previous.body) ? [UNTRUSTED_REPORT_NOTE] : [];

  return [`<previous-result run="${run}" status="${previous.status}">`, ...note, previous.body, "</previous-result>"];
}

function readingOrder(context: HandoffContext): string {
  const lines = [
    ...(context.incoming.length > 0 ? ["Read the hand-off first: it is what the sender gives you and what it asks of you."] : []),
    ...(context.dependencies.length > 0 ? ["Each outcome is how the item your task waited for was closed; act on it before anything else."] : []),
    ...(context.workerResults?.length ? ["Each worker result is how a task you called ended: check it against what you asked before you rely on it, and call again only for what is still missing."] : []),
    ...(context.previous ? ["Continue from the previous result: don't redo what it settled; write the whole result again as this run's."] : []),
  ];

  return lines.join("\n");
}

function packageMarkdown(handoff: NewHandoff): string {
  const header = `**Handed off by** ${handoff.from.taskId} (${handoff.from.agent}${handoff.from.runId === null ? "" : `, RUN-${handoff.from.runId}`}): ${INTENT_LINES[handoff.intent]}.`;

  return [header, handoff.package.body, ...refsLines(handoff.package.refs)].join("\n\n");
}

function outcomeMarkdown(handoff: HandoffView): string {
  const targetStatus = itemStatusLabel({ status: handoff.targetStatus });
  const closed = handoff.status === "closed" ? `closed ${targetStatus}` : `still ${targetStatus}`;
  const note = declinedNote(handoff.targetStatus);

  return [`**${handoff.toItemId}** (${handoff.intent}, gate ${handoff.gate}): ${closed}.`, ...(note === null ? [] : [note]), ...(handoff.targetResolution ? [handoff.targetResolution] : [])].join("\n\n");
}

function runAttribute(runId: number | null): string {
  return runId === null ? "" : ` run="RUN-${runId}"`;
}

// Results and items are references ref_read reads; notes are paths in the docs vault.
function refsLines(refs: HandoffRefs): string[] {
  const groups = [refGroup("Results", refs.results), refGroup("Items", refs.items)].filter((group): group is string => group !== null);
  const refLine = groups.length > 0 ? [`Read with ref_read: ${groups.join("; ")}`] : [];
  const notesLine = refs.notes.length > 0 ? [`Docs notes: ${refs.notes.join(", ")}`] : [];

  return [...refLine, ...notesLine];
}

function refGroup(label: string, refs: string[]): string | null {
  return refs.length > 0 ? `${label} ${refs.join(", ")}` : null;
}
