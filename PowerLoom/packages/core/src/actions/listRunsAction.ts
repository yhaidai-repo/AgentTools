import type { PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import { loadRunOutcomeCounts, loadRunRows } from "../agentRuns/runList";
import { outcomesOfGroup } from "../agentRuns/runOutcomeCounts";
import { tokensOf } from "../agentRuns/runDetail";
import { RUN_OUTCOME_GROUP_KEYS } from "../agentRuns/runOutcomes";
import { runRef } from "../agentRuns/vaultRuns";
import type { Action } from "../models/Action";
import type { RunListFilter } from "../models/RunListFilter";
import type { RunsListRow } from "../models/RunsListRow";
import { periodStart } from "../periods";
import { scopeExecutionIdInput, scopeFlowIdInput } from "./flowInputs";
import { limitInput, periodUnlessExecutionInput, vaultInput } from "./inputs";

const input = z.object({
  vault: vaultInput,
  period: periodUnlessExecutionInput,
  agent: z.string().trim().min(1).optional().describe("Only this agent's runs (its id, e.g. refinement)"),
  outcome: z.enum(RUN_OUTCOME_GROUP_KEYS).optional().describe("Only runs of this outcome group, as the Runs tab's pills: running, failed, stopped (by its budget or by the user, not a failure) or succeeded (success, no-op)"),
  flowId: scopeFlowIdInput,
  executionId: scopeExecutionIdInput,
  limit: limitInput(200, 50),
});

type RunListInput = z.infer<typeof input>;

interface RunListEntry {
  id: string;
  runId: number;
  stage: string;
  pbiId: number | null;
  taskId: string | null;
  taskTitle: string | null;
  startedAt: Date;
  endedAt: Date | null;
  outcome: string;
  error: string | null;
  costUsd: number | null;
  accountingComplete?: boolean;
  tokens: number | null;
  continuesRunId: string | null;
}

// The Runs tab as a list: the vault's agent runs in the period, newest first, filtered like the page.
export const listRunsAction: Action<RunListInput, RunListEntry[]> = {
  name: "run.list",
  effect: "read",
  description: "List a vault's agent runs in a period, newest first: id (RUN-<n>), agent (stage), PBI, task, outcome, error, cost and tokens once ended. Filter by agent id and outcome group. Pass an id to run_get or run_events. For the work of a flow, pass flowId (flow_list) to list the runs of the tasks its executions created or claimed, or executionId (flow_executions, flow_run) for one execution: all its runs, whenever they started, with no period cut. A flow or execution the vault doesn't have lists nothing.",
  input,
  async run(context, input) {
    if (!context.usage) {
      return { ok: false, error: "Usage records aren't available here." };
    }

    const from = await listStart(context.db, input);
    const filter = { agent: input.agent ?? "", range: input.period, outcome: "", flowId: input.flowId, executionId: input.executionId };
    const outcomes = await outcomesOf(context.db, filter, from, input);
    const rows = await loadRunRows(context.db, context.usage, filter, from, input.vault, { outcomes, limit: input.limit, offset: 0 });

    return { ok: true, value: rows.map(entryOf) };
  },
};

// An execution lists all its runs: the execution scope already narrows them, and no period may hide an old one.
function listStart(db: PowerLoomDb, input: RunListInput): Promise<Date> {
  return input.executionId ? Promise.resolve(new Date(0)) : periodStart(db, input.period, input.vault);
}

// The outcomes of the asked group that the runs have, so the query filters by them; every outcome when none is asked.
async function outcomesOf(db: PowerLoomDb, filter: RunListFilter, from: Date, input: RunListInput): Promise<string[] | null> {
  if (!input.outcome) {
    return null;
  }

  return outcomesOfGroup(await loadRunOutcomeCounts(db, filter, from, input.vault), input.outcome);
}

function entryOf({ run, task, usage }: RunsListRow): RunListEntry {
  return {
    id: runRef(run.id),
    runId: run.id,
    stage: run.stage,
    pbiId: run.pbiId,
    taskId: task?.id ?? run.itemId,
    taskTitle: task?.title ?? null,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    outcome: run.outcome,
    error: run.error,
    costUsd: usage?.costUsd ?? null,
    accountingComplete: usage?.accountingComplete,
    tokens: usage ? tokensOf(usage) : null,
    continuesRunId: run.continuesRunId === null ? null : runRef(run.continuesRunId),
  };
}
