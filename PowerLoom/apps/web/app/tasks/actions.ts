"use server";

import { actOnSelectedTasksFromForm } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { webCommandContext } from "@/lib/commandContext";
import type { ActionResult } from "@/models/ActionResult";

// The Tasks list's selection bar (user requests 2026-10-22, 2026-10-25): Cancel closes each selected task that still
// waits, so no agent takes it again; Re-run and Start over reopen each finished or failed agent task, as its own page's
// buttons do. A task that started or ended meanwhile is reported, not changed.
export async function actOnSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await actOnSelectedTasksFromForm(webCommandContext(), form);

  revalidatePath("/", "layout");

  return result;
}
