import { flowMarkersOf, handoffsOfRun, type RunHandoff } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import { eq } from "drizzle-orm";
import type { AgentRunResult } from "../models/AgentRunResult";
import type { ResultDraft } from "../result/models/ResultDraft";
import { blockTask } from "../tasks/endTask";
import { settleTaskVia } from "../tasks/taskStatusApi";
import { closedItemsOf, openItemsOf } from "../tasks/waiting";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import { executionIsCancelled } from "../taskCreation/flowCalls";
import { askAboutMissingFacts, missingFactsOf, summaryOfResult, type MissingFactsQuestion } from "./missingFacts";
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
}

/** done and budget leave the task to endTask (done; blocked with the budget's reason). */
export type Settlement =
  | { kind: "done" }
  | { kind: "budget"; dependsOn: string[] }
  | { kind: "wait"; ids: string[]; reason: string | null }
  | { kind: "release"; closed: string[] }
  | { kind: "ask"; missing: MissingFactsQuestion }
  | { kind: "block"; reason: string };

// The one decision how a committed run ends its task (user decisions 2026-10-25, 2026-10-28). A budget stop stays
// blocked whatever it handed off (what it asked is kept for the Re-run). A writer that names a reason only a person
// settles blocks the task with it. A writer's own blockers (a test's blocking
// items) hold the task whatever write_result says. A hand-off settles the task by its intent: one that hands the work on
// (continue, review, return) ends it done when no writer misses its output, even when it also asked something (the
// receiving agent task waits for that: joinAskedToReceivers); one that only asks makes it wait for the answers, then run
// again. Complete is done only with every output the task promised. Anything else waits for what it named, or is blocked
// for a person: nothing would run it again. A required hand-off the run never made (a flow node's required call, user
// 2026-11-08) is an output the task promised: it is never done without it. An item named to wait for that is closed
// already never holds or blocks the task: with nothing else to wait for, it is released to run again.
export function decideSettlement(input: SettlementInput): Settlement {
  const waits = input.writers.flatMap((writer) => (writer.kind === "waits" ? [writer] : []));
  const blocked = input.writers.flatMap((writer) => (writer.kind === "blocked" ? [writer.reason] : []));
  const missing = missingOutputs(input);
  const asked = input.handoffs.filter((handoff) => handoff.intent === "ask").map((handoff) => handoff.toItemId);
  const handedOn = input.handoffs.some((handoff) => handoff.intent !== "ask");
  const ownWaits = waits.flatMap((writer) => writer.ids);
  const waitFor = unique([...(waits.length > 0 ? ownWaits : asked), ...input.openWaitingFor]);
  const closed = input.closedWaitingFor ?? [];

  if (input.outcome === "budget-exceeded") {
    return { kind: "budget", dependsOn: waitFor };
  }

  if (blocked.length > 0) {
    return { kind: "block", reason: blocked.join("; ") };
  }

  if (waits.length > 0) {
    return { kind: "wait", ids: waitFor, reason: waits.map((writer) => writer.reason).join("; ") };
  }

  if (handedOn && missing.length === 0) {
    return { kind: "done" };
  }

  if (asked.length > 0) {
    return { kind: "wait", ids: waitFor, reason: "Waiting for what it asked" };
  }

  if (input.result?.status === "complete") {
    return missing.length > 0 ? { kind: "block", reason: `The run reported complete without ${missing.join(" and ")}. Check its result, then Re-run.` } : { kind: "done" };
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

  return { kind: "block", reason: unfinishedReason(input.result) };
}

// What the writers say is missing, and each owed hand-off no writer names already (the planning writer names its own).
function missingOutputs(input: SettlementInput): string[] {
  const named = input.writers.flatMap((writer) => (writer.kind === "missing" ? [writer.output] : []));
  const owed = (input.owedHandoffs ?? []).filter((kind) => !named.some((output) => output.includes(`hand_off to ${kind}`)));

  return [...named, ...owed.map(owedHandoffOutput)];
}

export function unfinishedReason(result: ResultDraft | null): string {
  if (!result) {
    return "The run ended without a result. Re-run it.";
  }

  return `The run ended ${result.status} with nothing to wait for: ${summaryOfResult(result).slice(0, 300)}. Settle what it names, then Re-run.`;
}

// Applies the decision to a task still in progress (writers never change its status). Done and budget leave it to
// endTask; a budget stop keeps what it waits for in data.dependsOn, so the Re-run waits for them too.
export async function settleTask(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, input: Omit<SettlementInput, "openWaitingFor" | "closedWaitingFor" | "handoffs" | "owedHandoffs">): Promise<Settlement> {
  const { db } = deps;
  const [current] = await db.select().from(localItem).where(eq(localItem.id, task.id));
  const handoffs = await handoffsOfRun(db, runId);
  const owedHandoffs = await owedHandoffsOfLiveTask(db, task);
  const named = [...(input.result?.waitingFor ?? []), ...writerWaitsOf(input.writers)];
  const closedWaitingFor = (await closedItemsOf(db, named)).map((item) => item.id);
  const writers = await withOpenWaits(db, input.writers, task.id);
  const settlement = decideSettlement({ ...input, writers, handoffs, owedHandoffs, closedWaitingFor, openWaitingFor: await openItemsOf(db, input.result?.waitingFor ?? [], task.id) });

  if (current?.status !== "in-progress") {
    return settlement;
  }

  await applySettlement(deps, task, runId, settlement);

  if (settlement.kind === "ask") {
    return settleByAsking(deps, task, runId, settlement, input);
  }

  if (settlement.kind === "block") {
    await blockTask(deps.powerloomUrl, task, settlement.reason, runId);
    await askUserAboutOwedHandoffs(deps, task, runId, input.result?.status === "complete" ? owedHandoffs : []);
  }

  return settlement;
}

// The decisions PowerLoom writes: a budget stop keeps what it waits for in data.dependsOn (so the Re-run waits for them too), a
// wait or a release puts the task back to open with its hold and the run's line.
async function applySettlement(deps: Pick<AgentDeps, "powerloomUrl">, task: ItemRow, runId: number, settlement: Settlement): Promise<void> {
  if (settlement.kind === "budget" && settlement.dependsOn.length > 0) {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "budget", ids: settlement.dependsOn, runId });
  }

  if (settlement.kind === "wait") {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "wait", ids: settlement.ids, runId, reason: settlement.reason });
  }

  if (settlement.kind === "release") {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "release", ids: settlement.closed, runId });
  }
}

// KI-016: a blocked run that names nothing to wait for becomes the question that lists what it lacks. A person's question
// holds the task; on Auto the question is answered with the assumption at once and the task goes on (released).
async function settleByAsking(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, settlement: Extract<Settlement, { kind: "ask" }>, input: Pick<SettlementInput, "result">): Promise<Settlement> {
  const asked = await askAboutMissingFacts(deps, task, runId, settlement.missing);

  if (asked === null) {
    const block = { kind: "block" as const, reason: unfinishedReason(input.result) };

    await blockTask(deps.powerloomUrl, task, block.reason, runId);

    return block;
  }

  if (asked.isAnswered) {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "release", ids: [asked.id], runId });
  } else {
    await settleTaskVia(deps.powerloomUrl, task.id, { kind: "wait", ids: [asked.id], runId, reason: "It lacks facts to go on" });
  }

  return settlement;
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
