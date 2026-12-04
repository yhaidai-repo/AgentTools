import { flowMarkersOf, handoffsOfRun, type RunHandoff } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import { eq } from "drizzle-orm";
import type { AgentRunResult } from "../models/AgentRunResult";
import type { ResultDraft } from "../result/models/ResultDraft";
import { blockTask } from "../tasks/endTask";
import { settleTaskVia } from "../tasks/taskStatusApi";
import { earlierPartialResults } from "./earlierPartialResults";
import { closedItemsOf, openItemsOf } from "../tasks/waiting";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import { executionIsCancelled } from "../taskCreation/flowCalls";
import { askAboutMissingFacts, missingFactsOf, summaryOfResult, type MissingFactsQuestion } from "./missingFacts";
import type { AskedQuestion } from "./models/AskedQuestion";
import type { PartialResultQuestion } from "./models/PartialResultQuestion";
import { askAboutPartialResult, partialQuestionOf } from "./partialResult";
import { askUserAboutMissingHandoffs, owedHandoffOutput, owedHandoffsOf } from "./requiredHandoffs";

type ItemRow = typeof localItem.$inferSelect;

export interface SettlementInput {
  outcome: AgentRunResult["outcome"];
  result: ResultDraft | null;
  /** What the run handed off (its hand_off calls and its writers' hand-offs), in order. */
  handoffs: RunHandoff[];
  /** The result's waiting_for that exist and aren't closed. */
  openWaitingFor: string[];
  /** What the result's waiting_for and the writers' waits name that is closed already: it holds nothing. */
  closedWaitingFor?: string[];
  writers: WriterSettlement[];
  /** The task types the task's run config requires it to hand off to that it hasn't (a flow node's required calls). */
  owedHandoffs?: string[];
  /** The questions that ask the user to approve a flow's worker, which the task waits for. */
  approvalWaits?: string[];
  /** The questions that ask the user to approve a call of a user action, which the task waits for. */
  actionApprovalWaits?: string[];
  /** The tasks the run called an orchestrated flow's workers with, which the task waits for. */
  workerTasks?: string[];
  /** The worker tasks that were open when the run began and closed while it ran: named like a closed waiting_for, so with nothing else
   *  to wait for the task runs again and reads them instead of ending blocked. */
  closedWorkerTasks?: string[];
  /** The run met a choice only the user makes, so what it lacks is never taken as an assumption. */
  leftUserChoice?: boolean;
  /** How many runs in a row before this one ended partial with nothing to wait for. */
  earlierPartials?: number;
}

/** done and budget leave the task to endTask (done; blocked with the budget's reason). */
export type Settlement =
  | { kind: "done" }
  | { kind: "budget"; dependsOn: string[] }
  | { kind: "wait"; ids: string[]; reason: string | null }
  | { kind: "release"; closed: string[] }
  | { kind: "ask"; missing: MissingFactsQuestion }
  | { kind: "rerun"; partialResults: number }
  | { kind: "ask-partial"; partial: PartialResultQuestion; partialResults: number }
  | { kind: "block"; reason: string; dependsOn?: string[]; partialResults?: number };

type AskingSettlement = Extract<Settlement, { kind: "ask" | "ask-partial" }>;

// The one decision how a committed run ends its task (user decisions 2026-10-25, 2026-10-28). A budget stop stays
// blocked whatever it handed off (what it asked is kept for the Re-run). A writer that names a reason only a person
// settles blocks the task with it. A writer's own blockers (a test's blocking
// items) hold the task whatever write_result says. A hand-off settles the task by its intent: one that hands the work on
// (continue, review, return) ends it done when no writer misses its output, even when it also asked something (the
// receiving agent task waits for that: joinAskedToReceivers); one that only asks makes it wait for the answers, then run
// again. Complete is done only with every output the task promised. Anything else waits for what it named, or is blocked
// for a person: nothing would run it again. A required hand-off the run never made (a flow node's required call, user
// 2026-11-08) is an output the task promised: it is never done without it. An item named to wait for that is closed
// already never holds or blocks the task: with nothing else to wait for, it is released to run again. A task that asked the
// user to approve a worker or an action's call waits for the answer whatever else it did, closed meanwhile or not: only its
// next run may use it.
// So does a task that called a flow's worker with a task: its next run reads and checks what the worker answered.
// A writer that did a part of work its next run continues (a regression batch with cases left) runs the task again at once, after the blocks and waits above.
// A partial run that handed nothing on and waits for nothing is not left blocked at once (user decision 2026-11-29, settlePartial).
export function decideSettlement(input: SettlementInput): Settlement {
  const waits = input.writers.flatMap((writer) => (writer.kind === "waits" ? [writer] : []));
  const blocked = input.writers.flatMap((writer) => (writer.kind === "blocked" ? [writer.reason] : []));
  const again = input.writers.some((writer) => writer.kind === "again");
  const missing = missingOutputs(input);
  const asked = input.handoffs.filter((handoff) => handoff.intent === "ask").map((handoff) => handoff.toItemId);
  const handedOn = input.handoffs.some((handoff) => handoff.intent !== "ask");
  const ownWaits = waits.flatMap((writer) => writer.ids);
  const approvals = input.approvalWaits ?? [];
  const actionApprovals = input.actionApprovalWaits ?? [];
  const workerTasks = input.workerTasks ?? [];
  const waitFor = unique([...(waits.length > 0 ? ownWaits : asked), ...approvals, ...actionApprovals, ...workerTasks, ...input.openWaitingFor]);
  const closed = input.closedWaitingFor ?? [];

  if (input.outcome === "budget-exceeded") {
    return { kind: "budget", dependsOn: waitFor };
  }

  if (blocked.length > 0) {
    return blockedByWriters(blocked.join("; "), workerTasks);
  }

  if (waits.length > 0) {
    return { kind: "wait", ids: waitFor, reason: waits.map((writer) => writer.reason).join("; ") };
  }

  if (again) {
    return { kind: "rerun", partialResults: 0 };
  }

  if (approvals.length > 0) {
    return { kind: "wait", ids: waitFor, reason: "Waiting for your approval of an agent it wants to call" };
  }

  if (actionApprovals.length > 0) {
    return { kind: "wait", ids: waitFor, reason: "Waiting for your approval of an action it wants to run" };
  }

  if (workerTasks.length > 0) {
    return { kind: "wait", ids: waitFor, reason: "Waiting for the agents it called" };
  }

  if (handedOn && missing.length === 0) {
    return { kind: "done" };
  }

  if (asked.length > 0) {
    return { kind: "wait", ids: waitFor, reason: "Waiting for what it asked" };
  }

  if (input.result?.status === "complete") {
    return missing.length > 0 ? { kind: "block", reason: `The run reported complete without ${missing.join(" and ")}. Check its result, then Continue.` } : { kind: "done" };
  }

  if (waitFor.length > 0) {
    return { kind: "wait", ids: waitFor, reason: null };
  }

  if (closed.length > 0) {
    return { kind: "release", closed };
  }

  if (input.result?.status === "blocked") {
    return { kind: "ask", missing: missingFactsOf(input.result) };
  }

  if (input.result?.status === "partial" && !handedOn) {
    return settlePartial(input.result, missing, input.earlierPartials ?? 0);
  }

  return { kind: "block", reason: unfinishedReason(input.result) };
}

// The first partial result in a row runs the task once more, the second asks the user, and any later one blocks, so nothing loops.
function settlePartial(result: ResultDraft, missingOutputNames: string[], earlier: number): Settlement {
  const partialResults = earlier + 1;

  if (earlier === 0) {
    return { kind: "rerun", partialResults };
  }

  if (earlier === 1) {
    return { kind: "ask-partial", partial: partialQuestionOf(result, missingOutputNames, unfinishedReason(result)), partialResults };
  }

  return { kind: "block", reason: unfinishedReason(result), partialResults };
}

// The Re-run of a blocked task still waits for the workers' tasks and reads their results.
function blockedByWriters(reason: string, workerTasks: string[]): Settlement {
  return workerTasks.length > 0 ? { kind: "block", reason, dependsOn: workerTasks } : { kind: "block", reason };
}

// What the writers say is missing, and each owed hand-off no writer names already (the planning writer names its own).
function missingOutputs(input: SettlementInput): string[] {
  const named = input.writers.flatMap((writer) => (writer.kind === "missing" ? [writer.output] : []));
  const owed = (input.owedHandoffs ?? []).filter((kind) => !named.some((output) => output.includes(`hand_off to ${kind}`)));

  return [...named, ...owed.map(owedHandoffOutput)];
}

export function unfinishedReason(result: ResultDraft | null): string {
  if (!result) {
    return "The run ended without a result. Continue it.";
  }

  return `The run ended ${result.status} with nothing to wait for: ${summaryOfResult(result).slice(0, 300)}. Settle what it names, then Continue.`;
}

// Applies the decision to a task still in progress (writers never change its status). Done and budget leave it to
// endTask; a budget stop keeps what it waits for in data.dependsOn, so the Re-run waits for them too.
export async function settleTask(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, input: Omit<SettlementInput, "openWaitingFor" | "closedWaitingFor" | "handoffs" | "owedHandoffs" | "earlierPartials">): Promise<Settlement> {
  const { db } = deps;
  const [current] = await db.select().from(localItem).where(eq(localItem.id, task.id));
  const handoffs = await handoffsOfRun(db, runId);
  const owedHandoffs = await owedHandoffsOfLiveTask(db, task);
  const named = [...(input.result?.waitingFor ?? []), ...writerWaitsOf(input.writers), ...(input.closedWorkerTasks ?? [])];
  const closedWaitingFor = (await closedItemsOf(db, named)).map((item) => item.id);
  const writers = await withOpenWaits(db, input.writers, task.id);
  const openWaitingFor = await openItemsOf(db, input.result?.waitingFor ?? [], task.id);
  const earlierPartials = await earlierPartialResults(db, current ?? task, runId);
  const settlement = decideSettlement({ ...input, writers, handoffs, owedHandoffs, closedWaitingFor, openWaitingFor, earlierPartials });

  if (current?.status !== "in-progress") {
    return settlement;
  }

  await applySettlement(deps, task, runId, settlement);

  if (settlement.kind === "ask" || settlement.kind === "ask-partial") {
    return settleByAsking(deps, task, runId, settlement, input);
  }

  if (settlement.kind === "block") {
    await blockTask(deps.powerloomUrl, task, settlement.reason, runId);
    await askUserAboutOwedHandoffs(deps, task, runId, input.result?.status === "complete" ? owedHandoffs : []);
  }

  return settlement;
}

// The decisions PowerLoom writes: a stop that blocks the task keeps what it waits for in data.dependsOn (so the Re-run waits for them
// too), a wait, a release or a partial result's re-run puts the task back to open. The count of partial results is written before
// the question about them or the block, so the next run finds it whatever fails after.
async function applySettlement(deps: Pick<AgentDeps, "powerloomUrl">, task: ItemRow, runId: number, settlement: Settlement): Promise<void> {
  await keepPartialResults(deps, task, runId, settlement);

  const kept = keptDependenciesOf(settlement);

  if (kept.length > 0) {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "budget", ids: kept, runId });
  }

  if (settlement.kind === "wait") {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "wait", ids: settlement.ids, runId, reason: settlement.reason });
  }

  if (settlement.kind === "release") {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "release", ids: settlement.closed, runId });
  }

  if (isAgainRerun(settlement)) {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "release", ids: [task.id], runId });
  }
}

// A writer's `again` (a regression batch with cases left) reopens the task without counting a partial result. The API's rerun needs a count of at
// least 1, which would make the next partial result ask at once, so it goes through the release, which reopens and counts nothing.
function isAgainRerun(settlement: Settlement): boolean {
  return settlement.kind === "rerun" && settlement.partialResults === 0;
}

async function keepPartialResults(deps: Pick<AgentDeps, "powerloomUrl">, task: ItemRow, runId: number, settlement: Settlement): Promise<void> {
  if (!("partialResults" in settlement) || !settlement.partialResults) {
    return;
  }

  const kind = settlement.kind === "rerun" ? "rerun" : "partial";

  await settleTaskVia(deps.powerloomUrl, task.id, { kind, ids: [], runId, partialResults: settlement.partialResults });
}

function keptDependenciesOf(settlement: Settlement): string[] {
  return settlement.kind === "budget" || settlement.kind === "block" ? settlement.dependsOn ?? [] : [];
}

// KI-016: a run that names nothing to wait for becomes a question (what a blocked run lacks; what a second partial result has
// and misses). A person's question holds the task; on Auto it is answered with its default at once and the task goes on (released).
async function settleByAsking(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, settlement: AskingSettlement, input: Pick<SettlementInput, "result" | "leftUserChoice">): Promise<Settlement> {
  const asked = await askQuestionOf(deps, task, runId, settlement, input.leftUserChoice);

  if (asked === null) {
    const block = { kind: "block" as const, reason: unfinishedReason(input.result) };

    await blockTask(deps.powerloomUrl, task, block.reason, runId);

    return block;
  }

  if (asked.isAnswered) {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "release", ids: [asked.id], runId });
  } else {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "wait", ids: [asked.id], runId, reason: waitReasonOf(settlement) });
  }

  return settlement;
}

function askQuestionOf(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, settlement: AskingSettlement, userDecides?: boolean): Promise<AskedQuestion | null> {
  return settlement.kind === "ask" ? askAboutMissingFacts(deps, task, runId, { ...settlement.missing, userDecides }) : askAboutPartialResult(deps, task, runId, settlement.partial);
}

function waitReasonOf(settlement: AskingSettlement): string {
  return settlement.kind === "ask" ? "It lacks facts to go on" : "It ended partial again";
}

// A run that ends in a cancelled execution owes no hand-off and asks nobody: nothing is created in that execution, and the run's
// own result is kept (the line is its trace).
async function owedHandoffsOfLiveTask(db: PowerLoomDb, task: ItemRow): Promise<string[]> {
  const flow = flowMarkersOf(task);

  if (!(await executionIsCancelled(db, flow))) {
    return owedHandoffsOf(db, task);
  }

  console.log(`${task.id}: execution ${flow!.flowExecutionId} cancelled; nothing created`);

  return [];
}

async function askUserAboutOwedHandoffs(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, owedHandoffs: string[]): Promise<void> {
  if (owedHandoffs.length > 0) {
    await askUserAboutMissingHandoffs(deps, task, runId, owedHandoffs);
  }
}

function writerWaitsOf(writers: WriterSettlement[]): string[] {
  return writers.flatMap((writer) => (writer.kind === "waits" ? writer.ids : []));
}

// A writer waits only for its items that are still open (a test's blocking question answered meanwhile holds nothing); one
// with none left waits for nothing.
async function withOpenWaits(db: PowerLoomDb, writers: WriterSettlement[], taskId: string): Promise<WriterSettlement[]> {
  const open = await openItemsOf(db, writerWaitsOf(writers), taskId);

  return writers.flatMap((writer) => (writer.kind === "waits" ? openWaitsOf(writer, open) : [writer]));
}

function openWaitsOf(writer: Extract<WriterSettlement, { kind: "waits" }>, open: string[]): WriterSettlement[] {
  const ids = writer.ids.filter((id) => open.includes(id));

  return ids.length > 0 ? [{ ...writer, ids }] : [];
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}
