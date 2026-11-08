"use server";

import { readUploads, uploadTaskFiles, type Outcome } from "@powerloom/core";
import { cancelFlowExecutionCommand } from "@powerloom/core/src/commands/cancelFlowExecutionCommand";
import { deleteFlowCommand } from "@powerloom/core/src/commands/deleteFlowCommand";
import { moveFlowCommand } from "@powerloom/core/src/commands/moveFlowCommand";
import { runFlowCommand as runFlow } from "@powerloom/core/src/commands/runFlowCommand";
import { saveFlowCommand } from "@powerloom/core/src/commands/saveFlowCommand";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { FlowPosition } from "@powerloom/core/src/models/FlowPosition";
import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { revalidatePath } from "next/cache";
import { flowCommandContext, runFlowCommand } from "@/lib/commandContext";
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

/** `approval` is the run's mode, for every step; `files` holds the files a new task was given (input "file"); they are stored on the task once the run has started, `filesError` says why not. */
export async function runFlowAction(id: string, target: FlowTarget, approval: ApprovalMode, files: FormData): Promise<Outcome<{ executionId: string; filesError: string | null }>> {
  const vault = await requireVault();
  const outcome = await runFlowCommand(runFlow, { id, vault, target, approval });

  if (!outcome.ok) return outcome;

  const filesError = await attachRunFiles(outcome.value.itemId, files);

  revalidatePath("/", "layout");

  return { ok: true, value: { executionId: outcome.value.id, filesError } };
}

async function attachRunFiles(itemId: string | null, form: FormData): Promise<string | null> {
  const files = await readUploads(form, "file");

  if (files.length === 0) {
    return null;
  }

  const stored = await uploadTaskFiles(flowCommandContext(), itemId ?? "", files);

  return stored.ok ? null : stored.error;
}

export async function cancelExecutionAction(id: string): Promise<Outcome<{ status: string }>> {
  const outcome = await runFlowCommand(cancelFlowExecutionCommand, { id });

  if (!outcome.ok) return outcome;

  revalidatePath("/", "layout");

  return { ok: true, value: { status: outcome.value.status } };
}
