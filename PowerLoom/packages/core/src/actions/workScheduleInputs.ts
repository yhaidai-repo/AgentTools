import { z } from "zod";
import { ESTIMATE_STAGES } from "../estimates/estimateStages";
import type { ActionContext } from "../models/ActionContext";
import { pbiIdInput, vaultInput } from "./inputs";

const timeInput = z.string().datetime({ offset: true }).describe("A date and time with its offset, e.g. 2026-12-01T09:00:00Z");

const lockInput = z.object({
  pbiId: pbiIdInput.nullable().default(null).describe("The PBI whose slot stays; null for a task"),
  taskId: z.string().trim().min(1).nullable().default(null).describe("The task without a PBI whose slot stays; null for a PBI"),
  stage: z.enum(ESTIMATE_STAGES),
  kind: z.enum(["agent", "user"]).describe("The agents' part of the stage, or the user's"),
  startsAt: timeInput,
  endsAt: timeInput,
});

const locksInput = z.array(lockInput).nullable().default(null).describe("Slots to keep where they are: only those the user asked to fix");

export const workScheduleReadInput = z.object({ vault: vaultInput });

export const workScheduleInput = z.object({ vault: vaultInput, locks: locksInput });

// A run plans the vault of its own task, so it names none.
export const workScheduleRunInput = z.object({ locks: locksInput });

export function scheduleVaultOf(context: ActionContext, input: { vault?: string }): string {
  return input.vault ?? context.callingRun!.task.vault;
}
