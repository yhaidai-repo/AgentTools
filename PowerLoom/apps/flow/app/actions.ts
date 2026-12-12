"use server";

import type { Outcome } from "@powerloom/core";
import { cancelFlowExecutionAction } from "@powerloom/core/src/actions/cancelFlowExecutionAction";
import { cancelFlowWorker } from "@powerloom/core/src/cancelFlowWorker";
import { deleteFlowAction } from "@powerloom/core/src/actions/deleteFlowAction";
import { rerunFlowExecutionAction } from "@powerloom/core/src/actions/rerunFlowExecutionAction";
import { startOverFlowExecutionAction } from "@powerloom/core/src/actions/startOverFlowExecutionAction";
import { moveFlowAction } from "@powerloom/core/src/actions/moveFlowAction";
import { runFlowAction as runFlow } from "@powerloom/core/src/actions/runFlowAction";
import { saveFlowAction } from "@powerloom/core/src/actions/saveFlowAction";
import type { FlowPosition } from "@powerloom/core/src/models/FlowPosition";
import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import type { FlowWorkerTarget } from "@powerloom/core/src/models/FlowWorkerTarget";
import { revalidatePath } from "next/cache";
import { flowActionContext, runFlowAction } from "@/lib/actionContext";
import { isAlreadyCancelled } from "@/lib/alreadyCancelled";
import { requireVault } from "@/lib/currentVault";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { FlowSettings } from "@/models/FlowSettings";

// The Flow app's changes, each one an action through PowerLoom's API (lib/actionContext.ts); the pages re-read the
// database afterwards. Expected failures (a definition PowerLoom refuses, a flow that still runs) come back as messages.

export interface SavedFlowResult {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
}

/** `position` is where a new flow's group sits: it is stored right after the first save, so the group stays where it was drawn. */
export async function saveFlowServerAction(input: { id: string | null; name: string; definition: SavedDefinition; settings: FlowSettings; position?: FlowPosition }): Promise<Outcome<SavedFlowResult>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(saveFlowAction, { id: input.id, vault, name: input.name, definition: input.definition, trigger: input.settings.trigger ?? "none", approval: input.settings.approval, triggerFilter: input.settings.triggerFilter, schedule: input.settings.schedule });

  if (!outcome.ok) {
    return outcome;
  }

  if (input.id === null && input.position) {
    await runFlowAction(moveFlowAction, { id: outcome.value.id, vault, position: input.position });
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { id: outcome.value.id, name: outcome.value.name, version: outcome.value.version, updatedAt: outcome.value.updatedAt.toISOString() } };
}

export async function moveFlowServerAction(id: string, position: FlowPosition): Promise<Outcome<{ id: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(moveFlowAction, { id, vault, position });

  return outcome.ok ? { ok: true, value: { id } } : outcome;
}

export async function deleteFlowServerAction(id: string): Promise<Outcome<{ name: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(deleteFlowAction, { id, vault });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { name: outcome.value.name } };
}

/** The run's approval is the flow's own setting. */
export async function runFlowServerAction(id: string, target: FlowTarget): Promise<Outcome<{ executionId: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(runFlow, { id, vault, target });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id } };
}

/** `warnings` say what the cancel could not do afterwards (a run that did not stop); a second Cancel of a cancelled execution is done, not a refusal. */
export async function cancelExecutionAction(id: string): Promise<Outcome<{ status: string; warnings: string[] }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(cancelFlowExecutionAction, { id, vault });

  if (!outcome.ok && !isAlreadyCancelled(outcome.error)) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: outcome.ok ? { status: outcome.value.status, warnings: outcome.value.warnings } : { status: "cancelled", warnings: [] } };
}

/** Cancels one worker of the execution (stops an agent session's worker run, or closes a worker's task as cancelled), leaving the rest. */
export async function cancelWorkerAction(executionId: string, worker: FlowWorkerTarget): Promise<Outcome<FlowWorkerTarget>> {
  const outcome = await cancelFlowWorker(flowActionContext(), { executionId, worker });

  if (outcome.ok) {
    revalidatePath("/", "layout");
  }

  return outcome;
}

/** Continues an execution: its stopped steps (a running one only between runs), or the `nodeIds` of a done one; `startOver` re-runs them from scratch. Paid agent runs start at once. */
export async function rerunExecutionAction(id: string, nodeIds: string[], startOver: boolean): Promise<Outcome<{ status: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(rerunFlowExecutionAction, { id, vault, nodeIds, startOver });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { status: outcome.value.status } };
}

/** A new execution on the same target; a running one is cancelled first when `cancelRunning`. `warnings` say what the re-run could not do afterwards. */
export async function startOverExecutionAction(id: string, cancelRunning: boolean): Promise<Outcome<{ executionId: string; warnings: string[] }>> {
  const vault = await requireVault();
  const outcome = await runFlowAction(startOverFlowExecutionAction, { id, vault, cancelRunning });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id, warnings: outcome.value.warnings } };
}
