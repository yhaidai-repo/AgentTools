"use server";

import { saveOperationsSettingsAction } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigAction } from "@/lib/actionContext";

const NUMBER_FIELDS = ["maxParallelRuns", "toolCallRetentionDays", "dataAccessRetentionDays", "unattributedRunEventDays", "sqlLocalMemoryMb", "mcpIdleMinutes", "providerLimitFallbackMinutes"];

// The global operational settings (parallel runs, log retention, Local SQL memory, MCP idle minutes): each card
// posts only its own fields, and an empty one puts the .env default back.
export async function saveOperationsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await runConfigAction(saveOperationsSettingsAction, operationsInput(form));

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/settings");

  return { ok: true, message: "Saved. The services use it from their next read, no restart." };
}

// Only the fields the card posted; "" is null (never saved).
function operationsInput(form: FormData): Record<string, number | null> {
  const input: Record<string, number | null> = {};

  for (const name of form.keys()) {
    if (NUMBER_FIELDS.includes(name)) {
      input[name] = numberOf(form, name);
    }
  }

  return input;
}

function numberOf(form: FormData, name: string): number | null {
  const text = textOf(form, name);

  return text === null ? null : Number(text);
}

function textOf(form: FormData, name: string): string | null {
  return String(form.get(name) ?? "").trim() || null;
}
