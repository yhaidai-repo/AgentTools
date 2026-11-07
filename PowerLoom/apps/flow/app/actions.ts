"use server";

import type { Outcome } from "@powerloom/core";
import { cancelFlowExecutionCommand } from "@powerloom/core/src/commands/cancelFlowExecutionCommand";
import { deleteFlowCommand } from "@powerloom/core/src/commands/deleteFlowCommand";
import { deleteScheduleCommand } from "@powerloom/core/src/commands/deleteScheduleCommand";
import { moveFlowCommand } from "@powerloom/core/src/commands/moveFlowCommand";
import { runFlowCommand as runFlow } from "@powerloom/core/src/commands/runFlowCommand";
import { saveFlowCommand } from "@powerloom/core/src/commands/saveFlowCommand";
import { saveScheduleCommand } from "@powerloom/core/src/commands/saveScheduleCommand";
import { tickScheduleCommand } from "@powerloom/core/src/commands/tickScheduleCommand";
import type { FlowPosition } from "@powerloom/core/src/models/FlowPosition";
import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { revalidatePath } from "next/cache";
import { runFlowCommand } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import type { SavedDefinition } from "@/models/FlowDefinition";

// The Flow app's changes, each one a command through PowerLoom's API (lib/commandContext.ts); the pages re-read the
// database afterwards. Expected failures (a definition PowerLoom refuses, a flow that still runs) come back as messages.

export interface SavedFlowResult {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
}

/** `position` is where a new flow's group sits: it is stored right after the first save, so the group stays where it was drawn. */
export async function saveFlowAction(input: { id: string | null; name: string; definition: SavedDefinition; position?: FlowPosition }): Promise<Outcome<SavedFlowResult>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(saveFlowCommand, { id: input.id, vault, name: input.name, definition: input.definition });

  if (!outcome.ok) return outcome;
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

  if (!outcome.ok) return outcome;

  revalidatePath("/", "layout");

  return { ok: true, value: { name: outcome.value.name } };
}

export async function runFlowAction(id: string, target: FlowTarget): Promise<Outcome<{ executionId: string }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(runFlow, { id, vault, target });

  if (!outcome.ok) return outcome;

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id } };
}

export async function cancelExecutionAction(id: string): Promise<Outcome<{ status: string }>> {
  const outcome = await runFlowCommand(cancelFlowExecutionCommand, { id });

  if (!outcome.ok) return outcome;

  revalidatePath("/", "layout");

  return { ok: true, value: { status: outcome.value.status } };
}

/** A schedule of a flow as the trigger panel sends it; each tick runs the saved flow for a new task made from it. */
export interface FlowScheduleDraft {
  id: number | null;
  flowId: string;
  name: string;
  cron: string;
  enabled: boolean;
  description: string;
  acceptanceCriteria: string;
  pbi: string | null;
  repos: string[];
}

export async function saveFlowScheduleAction(draft: FlowScheduleDraft): Promise<Outcome<{ id: number }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(saveScheduleCommand, { ...draft, vault, type: "", demonstration: null });

  if (!outcome.ok) return outcome;

  revalidatePath("/", "layout");

  return { ok: true, value: { id: outcome.value.id } };
}

export async function deleteFlowScheduleAction(id: number): Promise<Outcome<{ id: number }>> {
  return runFlowCommand(deleteScheduleCommand, { id });
}

/** "Create now": the schedule's tick, also for one that is off; answers what happened. */
export async function runFlowScheduleNowAction(id: number): Promise<Outcome<{ result: string }>> {
  const outcome = await runFlowCommand(tickScheduleCommand, { id });

  if (outcome.ok) revalidatePath("/", "layout");

  return outcome;
}
