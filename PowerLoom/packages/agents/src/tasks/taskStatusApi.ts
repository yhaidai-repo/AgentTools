import { createPowerLoomClient, problemDetail } from "@powerloom/client";
import type { EndTaskInput } from "./models/EndTaskInput";
import type { SettleTaskInput } from "./models/SettleTaskInput";
import type { TaskEndResult } from "./models/TaskEndResult";
import type { AccessRequestInput } from "../models/AccessRequestInput";
import type { AccessRequest } from "@powerloom/core";

// The one way a task's status, hold, attempts and dependencies change from the runner (single write API, stage 2): PowerLoom's
// endpoints write them with their status_history row (the runner as the actor, with the run), and a repeated call writes nothing
// twice. A refusal throws: a change that can't be written fails the run, as the database error it replaces did.
export async function endTaskVia(powerloomUrl: string, taskId: string, input: EndTaskInput, fetcher?: typeof fetch): Promise<TaskEndResult> {
  const client = createPowerLoomClient(powerloomUrl, fetcher);
  const { data, error, response } = await client.POST("/api/tasks/{id}/end", {
    params: { path: { id: taskId } },
    body: { outcome: input.outcome, runId: input.runId ?? null, reason: input.reason ?? null, maxFailures: input.maxFailures ?? null },
  });

  if (!data) {
    throw new Error(`PowerLoom refused to end ${taskId} (${input.outcome}): ${problemDetail(error, response)}`);
  }

  return { applied: data.applied, status: data.status, releasedDependents: data.releasedDependents };
}

export async function settleTaskVia(powerloomUrl: string, taskId: string, input: SettleTaskInput, fetcher?: typeof fetch): Promise<boolean> {
  const client = createPowerLoomClient(powerloomUrl, fetcher);
  const { data, error, response } = await client.POST("/api/tasks/{id}/settle", {
    params: { path: { id: taskId } },
    body: { kind: input.kind, runId: input.runId ?? null, ids: input.ids, reason: input.reason ?? null, partialResults: input.partialResults },
  });

  if (!data) {
    throw new Error(`PowerLoom refused to settle ${taskId} (${input.kind}): ${problemDetail(error, response)}`);
  }

  return data.applied;
}

// At the runner's start: the runs it left running fail and their tasks go back to open; the ids of those tasks.
export async function recoverInterruptedVia(powerloomUrl: string, liveTaskIds: readonly string[], fetcher?: typeof fetch): Promise<string[]> {
  const client = createPowerLoomClient(powerloomUrl, fetcher);
  const { data, error, response } = await client.POST("/api/tasks/recover-interrupted", { body: { liveTaskIds: [...new Set(liveTaskIds)] } });

  if (!data) {
    throw new Error(`PowerLoom refused to recover the interrupted runs: ${problemDetail(error, response)}`);
  }

  return data.taskIds;
}

export async function requestAccessVia(powerloomUrl: string, input: AccessRequestInput, fetcher?: typeof fetch): Promise<AccessRequest> {
  const client = createPowerLoomClient(powerloomUrl, fetcher);
  const { data, error, response } = await client.POST("/api/access-requests", { body: { ...input, runId: input.runId ?? null, body: input.body ?? null } });

  if (!data) {
    throw new Error(`PowerLoom refused the access request for ${input.resource}: ${problemDetail(error, response)}`);
  }

  return { id: data.id, created: data.created };
}
