"use server";

import { saveAgentsGlobalCommand, saveFrameworkCommand } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigCommand } from "@/lib/commandContext";

// Settings → Agents: the daily budget of all agents together.
export async function saveGlobalAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await runConfigCommand(saveAgentsGlobalCommand, { dailyBudgetUsd: Number(text(form, "dailyBudgetUsd")) });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Saved." };
}

// Settings → Agents: the shared framework; the code's text again puts the agents back on the file.
export async function saveFrameworkAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await runConfigCommand(saveFrameworkCommand, { text: text(form, "prompt") });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: saved.value.onFile ? "Saved: the agents use the code's framework." : `Saved as version ${saved.value.version}.` };
}

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}
