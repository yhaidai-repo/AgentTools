import type { UsageRecord } from "@agenttools/usage";
import { z } from "zod";
import { conversationChain, conversationCost } from "../agentRuns/conversationChain";
import { loadRun, loadRunUsage, tokensOf } from "../agentRuns/runDetail";
import { runRef } from "../agentRuns/vaultRuns";
import { readLogEntriesAbout } from "../logs/logEntries";
import { logEntryView } from "../logs/logEntryView";
import type { AgentRunRow } from "../models/AgentRunRow";
import type { LogEntryView } from "../models/LogEntryView";
import type { Command } from "../models/Command";
import type { RunListRow } from "../models/RunListRow";
import { vaultInput } from "./inputs";

const input = z.object({
  id: z.number().int().positive().describe("The run's number, e.g. 2716 for RUN-2716"),
  vault: vaultInput,
});

type RunInput = z.infer<typeof input>;

interface RunDetail {
  id: string;
  runId: number;
  stage: string;
  pbiId: number | null;
  model: string | null;
  promptVersion: string | null;
  startedAt: Date;
  endedAt: Date | null;
  outcome: string;
  error: string | null;
  /** The first message, or the continuation note when the run continued an earlier one; cut to INPUT_CHARS. */
  input: string | null;
  inputChars: number;
  continuesRunId: string | null;
  continuedByRunId: string | null;
  /** The whole conversation this run is part of; null when it stands alone. */
  conversation: { runs: number; costUsd: number; isCostEstimated: boolean } | null;
  task: { id: string; kind: string; title: string; status: string } | null;
  /** bookedCostUsd: set when costUsd includes running sub-agents a budget abort left unbooked (an estimate); the booked part. */
  usage: { costUsd: number | null; bookedCostUsd: number | null; accountingComplete: boolean; tokens: number; turns: number; durationMs: number } | null;
  outputs: string[];
  /** What the services logged about the run or its task since it started. */
  errors: LogEntryView[];
}

// A first message carries the whole PBI context (tens of thousands of characters); a chat reads its head here and the
// PBI itself with ref.read.
const INPUT_CHARS = 4000;

// One run as its page shows it: the header's facts, its task, its usage once ended, its outputs and its conversation.
export const getRunCommand: Command<RunInput, RunDetail> = {
  name: "run.get",
  effect: "read",
  description: "Read one agent run of a vault: agent, PBI, task, outcome and error, first message, tokens and cost once ended, the outputs it made (item ids, notes), the runs it continued or was continued by, and the errors logged about it or its task since it started. run_events gives its trace.",
  input,
  async run(context, input) {
    if (!context.usage) {
      return { ok: false, error: "Usage records aren't available here." };
    }

    const found = await loadRun(context.db, input.id, input.vault);

    if (!found) {
      return { ok: false, error: `${runRef(input.id)} isn't in vault ${input.vault}.` };
    }

    const chain = await conversationChain(context.db, found.run);
    const cost = chain.length > 1 ? await conversationCost(context.usage, chain) : null;
    const conversation = cost ? { runs: chain.length, costUsd: cost.totalCostUsd, isCostEstimated: cost.isCostEstimated } : null;
    const usage = await loadRunUsage(context.usage, found.run.id);
    const errors = await readLogEntriesAbout(context.db, { taskId: found.task?.id ?? null, runId: found.run.id }, found.run.startedAt);

    return { ok: true, value: { ...detailOf(found, chain, conversation, usage), errors: errors.map(logEntryView) } };
  },
};

function detailOf({ run, task }: Pick<RunListRow, "run" | "task">, chain: AgentRunRow[], conversation: RunDetail["conversation"], usage: UsageRecord | null): Omit<RunDetail, "errors"> {
  const next = chain[chain.indexOf(run) + 1];

  return {
    id: runRef(run.id),
    runId: run.id,
    stage: run.stage,
    pbiId: run.pbiId,
    model: run.model,
    promptVersion: run.promptVersion,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    outcome: run.outcome,
    error: run.error,
    input: run.input === null ? null : run.input.slice(0, INPUT_CHARS),
    inputChars: run.input?.length ?? 0,
    continuesRunId: run.continuesRunId === null ? null : runRef(run.continuesRunId),
    continuedByRunId: next ? runRef(next.id) : null,
    conversation,
    task: task ? { id: task.id, kind: task.kind, title: task.title, status: task.status } : null,
    usage: usage ? { costUsd: usage.costUsd, bookedCostUsd: usage.bookedCostUsd ?? null, accountingComplete: usage.accountingComplete !== false, tokens: tokensOf(usage), turns: usage.turns, durationMs: usage.durationMs } : null,
    outputs: run.outputs ?? [],
  };
}
