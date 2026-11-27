"use server";

import { saveAgentsGlobalAction, saveFrameworkAction } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigAction } from "@/lib/actionContext";

// Settings → Agents: the daily budget of all agents together.
export async function saveGlobalAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await runConfigAction(saveAgentsGlobalAction, { dailyBudgetUsd: Number(text(form, "dailyBudgetUsd")) });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Saved." };
}

// Settings → Agents: the shared framework; the code's text again puts the agents back on the file.
export async function saveFrameworkServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await runConfigAction(saveFrameworkAction, { text: text(form, "prompt") });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: saved.value.onFile ? "Saved: the agents use the code's framework." : `Saved as version ${saved.value.version}.` };
}

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}
