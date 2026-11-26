import { createPowerLoomClient, powerloomFailure, type components } from "@powerloom/client";
import type { Outcome } from "@powerloom/core";
import type { AutoCoordinationTarget } from "./models/AutoCoordinationTarget";
import type { ResolveItemInput } from "./models/ResolveItemInput";

type ClaimedItem = components["schemas"]["CoordinatorOpenItem"];
type Resolved = components["schemas"]["CoordinatorResolved"];

// The Coordinator's two writes go through PowerLoom, which decides from stored data whether the run may make them (CoordinatorScope). A
// refusal is returned as one, for the agent to read; a PowerLoom that can't be reached is said so too.

/** What waits in the run's execution now, marked as shown to this run. */
export async function claimOpenItemsVia(target: AutoCoordinationTarget): Promise<Outcome<ClaimedItem[]>> {
  try {
    return await postClaim(target);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function postClaim(target: AutoCoordinationTarget): Promise<Outcome<ClaimedItem[]>> {
  const client = createPowerLoomClient(target.powerloomUrl, target.fetcher);
  const { data, error, response } = await client.POST("/api/runs/{runId}/coordinator/open-items", { params: { path: { runId: target.runId } } });

  return data ? { ok: true, value: data.items } : powerloomFailure(error, response);
}

export async function resolveItemVia(target: AutoCoordinationTarget, input: ResolveItemInput): Promise<Outcome<Resolved>> {
  const client = createPowerLoomClient(target.powerloomUrl, target.fetcher);
  const body = { itemId: input.itemId, action: input.action, why: input.why, answer: input.answer ?? null, answers: input.answers ?? null };
  const { data, error, response } = await client.POST("/api/runs/{runId}/coordinator/resolve", { params: { path: { runId: target.runId } }, body });

  return data ? { ok: true, value: data } : powerloomFailure(error, response);
}
