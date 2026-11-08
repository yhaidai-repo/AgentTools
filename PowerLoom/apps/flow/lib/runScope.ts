import { readFlow } from "@powerloom/core";
import { flowExecution } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import type { RunsParams } from "@/models/RunsParams";
import { getDb } from "./db";
import { unlessFlowTablesMissing } from "./flowTables";

// The scope the address of a list asks for (Runs, Tasks): an execution, else a flow (a flow the vault doesn't have is no scope). What a scope
// needs is read only when it is set.
export async function resolveRunScope(params: Pick<RunsParams, "flow" | "execution">, vault: string): Promise<RunScope | null> {
  const execution = params.execution?.trim();
  const flowId = params.flow?.trim();

  if (execution) {
    return executionScope(execution, vault);
  }

  return flowId ? flowScope(flowId, vault) : null;
}

// An execution's runs all happened after it started, so it starts the list: no period can hide an old execution's runs.
// An execution the vault doesn't have lists nothing.
async function executionScope(id: string, vault: string): Promise<RunScope> {
  const rows = await unlessFlowTablesMissing(() => getDb().select({ startedAt: flowExecution.startedAt }).from(flowExecution).where(and(eq(flowExecution.id, id), eq(flowExecution.vault, vault))));

  return { kind: "execution", id, label: id, startedAt: rows?.[0]?.startedAt ?? new Date(0) };
}

async function flowScope(id: string, vault: string): Promise<RunScope | null> {
  const flow = await unlessFlowTablesMissing(() => readFlow(getDb(), id, vault));

  return flow ? { kind: "flow", id: flow.id, label: flow.name } : null;
}
