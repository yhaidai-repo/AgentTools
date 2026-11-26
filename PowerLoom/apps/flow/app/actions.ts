"use server";

import type { Outcome } from "@powerloom/core";
import { cancelFlowExecutionCommand } from "@powerloom/core/src/commands/cancelFlowExecutionCommand";
import { cancelFlowWorkerCommand } from "@powerloom/core/src/commands/cancelFlowWorkerCommand";
import { deleteFlowCommand } from "@powerloom/core/src/commands/deleteFlowCommand";
import { rerunFlowExecutionCommand } from "@powerloom/core/src/commands/rerunFlowExecutionCommand";
import { startOverFlowExecutionCommand } from "@powerloom/core/src/commands/startOverFlowExecutionCommand";
import { moveFlowCommand } from "@powerloom/core/src/commands/moveFlowCommand";
import { runFlowCommand as runFlow } from "@powerloom/core/src/commands/runFlowCommand";
import { saveFlowCommand } from "@powerloom/core/src/commands/saveFlowCommand";
import type { FlowPosition } from "@powerloom/core/src/models/FlowPosition";
import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import type { FlowWorkerTarget } from "@powerloom/core/src/models/FlowWorkerTarget";
import { revalidatePath } from "next/cache";
import { runFlowCommand } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { FlowSettings } from "@/models/FlowSettings";

// The Flow app's changes, each one a command through PowerLoom's API (lib/commandContext.ts); the pages re-read the
// database afterwards. Expected failures (a definition PowerLoom refuses, a flow that still runs) come back as messages.

export interface SavedFlowResult {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
}

/** `position` is where a new flow's group sits: it is stored right after the first save, so the group stays where it was drawn. */
export async function saveFlowAction(input: { id: string | null; name: string; definition: SavedDefinition; settings: FlowSettings; position?: FlowPosition }): Promise<Outcome<SavedFlowResult>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(saveFlowCommand, { id: input.id, vault, name: input.name, definition: input.definition, trigger: input.settings.trigger ?? "none", approval: input.settings.approval, triggerFilter: input.settings.triggerFilter, description: input.settings.description });

  if (!outcome.ok) {
    return outcome;
  }

  if (input.id === null && input.position) {
    await runFlowCommand(moveFlowCommand, { id: outcome.value.id, position: input.position });
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { id: outcome.value.id, name: outcome.value.name, version: outcome.value.version, updatedAt: outcome.value.updatedAt.toISOString() } };
}

export async function moveFlowAction(id: string, position: FlowPosition): Promise<Outcome<{ id: string }>> {
  const outcome = await runFlowCommand(moveFlowCommand, { id, position });

  return outcome.ok ? { ok: true, value: { id } } : outcome;
}

export async function deleteFlowAction(id: string): Promise<Outcome<{ name: string }>> {
  const outcome = await runFlowCommand(deleteFlowCommand, { id });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { name: outcome.value.name } };
}

/** The run's approval is the flow's own setting. */
export async function runFlowAction(id: string, target: FlowTarget): Promise<Outcome<{ executionId: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(runFlow, { id, vault, target });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id } };
}

export async function cancelExecutionAction(id: string): Promise<Outcome<{ status: string }>> {
  const outcome = await runFlowCommand(cancelFlowExecutionCommand, { id });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { status: outcome.value.status } };
}

/** Cancels one worker of the execution (stops an agent session's worker run, or closes a worker's task as cancelled), leaving the rest. */
export async function cancelWorkerAction(executionId: string, worker: FlowWorkerTarget): Promise<Outcome<FlowWorkerTarget>> {
  const outcome = await runFlowCommand(cancelFlowWorkerCommand, { executionId, worker });

  if (outcome.ok) {
    revalidatePath("/", "layout");
  }

  return outcome;
}

/** Runs a failed, cancelled or done execution again: its stopped steps, or the `nodeIds` of a done one. Paid agent runs start at once. */
export async function rerunExecutionAction(id: string, nodeIds: string[], startOver: boolean): Promise<Outcome<{ status: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(rerunFlowExecutionCommand, { id, vault, nodeIds, startOver });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { status: outcome.value.status } };
}

/** A new execution on the same target; a running one is cancelled first when `cancelRunning`. `warnings` say what the start over could not do afterwards. */
export async function startOverExecutionAction(id: string, cancelRunning: boolean): Promise<Outcome<{ executionId: string; warnings: string[] }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(startOverFlowExecutionCommand, { id, vault, cancelRunning });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id, warnings: outcome.value.warnings } };
}
