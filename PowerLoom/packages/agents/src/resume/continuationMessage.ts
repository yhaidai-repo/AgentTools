import type { RunLimits } from "@agenttools/runtime";
import type { UsageStore } from "@agenttools/usage";
import type { PreviousRun } from "./models/PreviousRun";
import type { PreviousRunFacts } from "./models/PreviousRunFacts";
import type { ReplayReport } from "./models/ReplayReport";

const CLOCK_SLACK_MS = 60_000;
// Runs that started before the commit journal (migration 20261027082000_AgentCommitJournal) kept outputs without its columns.
const JOURNAL_SINCE = new Date("2026-10-27T08:20:00Z");

export class PreviousCommitStateError extends Error {}

const STOPS: Record<string, string> = {
  "budget-exceeded": "it reached its budget",
  "max-turns": "it used all its turns",
  timeout: "it ran out of time",
  aborted: "it was stopped from outside",
  "rate-limited": "the provider's rate limit stopped it (the limit has reset since)",
  failed: "it failed",
};

function isLegacyRun(previous: PreviousRun): boolean {
  const hasOutputs = (previous.outputs?.length ?? 0) > 0;
  const hasCommitColumns = Boolean(previous.commitStartedAt || previous.commitCompletedAt);

  return hasOutputs && !hasCommitColumns && previous.startedAt.getTime() < JOURNAL_SINCE.getTime();
}

// The limits the continued run had (its `agent` phase), what it spent (its usage record), and whether it reached its
// durable commit completion (a trace start phase never proves output persistence).
export async function loadPreviousRunFacts(usageStore: UsageStore, previous: PreviousRun): Promise<PreviousRunFacts> {
  if (isLegacyRun(previous)) {
    throw new PreviousCommitStateError(`RUN-${previous.id} started before the commit journal existed and has legacy persisted outputs; reconcile them before resuming its drafts`);
  }
  const { events } = await usageStore.traceQuery({ runIds: [String(previous.id)], types: ["phase"], payloadName: "agent", limit: 1 });
  const agentPhase = events[0]?.payload ?? {};
  const from = new Date(previous.startedAt.getTime() - CLOCK_SLACK_MS);
  const [record] = await usageStore.records({ from, match: { run: String(previous.id) } }, 1);

  return {
    maxTurns: numberOrNull(agentPhase.turnsLimit),
    timeoutMs: numberOrNull(agentPhase.timeoutMs),
    budgetUsd: numberOrNull(agentPhase.budgetUsd),
    spentUsd: record?.costUsd ?? null,
    committed: previous.commitCompletedAt != null,
  };
}

// The first message of a continued run, in place of the task's: why the last run stopped, this run's limits, what was
// restored or already saved, and to carry on rather than start over.
export function continuationMessage(previous: PreviousRun, before: PreviousRunFacts, limits: RunLimits, budgetUsd: number, replay: ReplayReport): string {
  return [
    "<continuation>",
    `Your previous run (RUN-${previous.id}) stopped before it finished: ${stopReason(previous, before)}.`,
    "If your last tool call has no result, it did not finish.",
    `This run continues the same conversation with fresh limits: ${limitsText(limits, budgetUsd, before)}.`,
    before.committed ? savedText(previous) : restoredText(replay),
    !before.committed && previous.outputs?.length ? `Already persisted outputs: ${previous.outputs.join(", ")}. The restored draft reconciles identical writes using their durable receipts.` : "",
    failedReplaysText(replay),
    "Continue where you stopped: don't redo finished work or re-read what you already have, and end with your required output.",
    "</continuation>",
  ].filter(Boolean).join("\n");
}

function stopReason(previous: PreviousRun, before: PreviousRunFacts): string {
  const stop = STOPS[previous.outcome] ?? `it ended ${previous.outcome}`;
  const spent = previous.outcome === "budget-exceeded" && before.spentUsd !== null ? ` (${usd(before.spentUsd)} spent)` : "";
  const error = previous.error && previous.error !== previous.outcome ? `: ${previous.error}` : "";

  return `${stop}${spent}${error}`;
}

function limitsText(limits: RunLimits, budgetUsd: number, before: PreviousRunFacts): string {
  const minutes = Math.round(limits.timeoutMs / 60_000);
  const raised = before.budgetUsd !== null && before.budgetUsd !== budgetUsd ? ` (the last run had ${usd(before.budgetUsd)})` : "";

  return `up to ${limits.maxTurns} turns, ${minutes} minutes and ${usd(budgetUsd)}${raised}`;
}

// The earlier run already saved its output (a partial result at its budget stop, or part of it before a commit
// failed), so its draft calls are not made again: they would save it twice.
function savedText(previous: PreviousRun): string {
  const outputs = previous.outputs?.length ? ` (${previous.outputs.join(", ")})` : "";

  return [
    `Your output so far was saved when that run stopped${outputs}; use those ids rather than creating the items again.`,
    "This run starts with an empty draft: call your result tool again with the complete result, including what you keep from before. Tasks, comments, findings and drafts you create now are added to the saved ones.",
  ].join("\n");
}

function restoredText(replay: ReplayReport): string {
  const counts = Object.entries(replay.replayed).map(([tool, count]) => `${tool} ×${count}`);

  return counts.length > 0 ? `Your saved output was restored by making your earlier calls again: ${counts.join(", ")}.` : "";
}

function failedReplaysText(replay: ReplayReport): string {
  if (replay.failed.length === 0) {
    return "";
  }

  return `These earlier calls could not be restored; make them again if they still apply:\n${replay.failed.map((failure) => `- ${failure}`).join("\n")}`;
}

function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}
