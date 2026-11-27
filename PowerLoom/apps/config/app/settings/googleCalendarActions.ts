"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { isEnabled } from "@/lib/formFields";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import type { ActionResult } from "@powerloom/ui";

// Google Calendar (user decision 2026-11-28), kept by PowerLoom: the vault's switch, and the "PowerLoom" calendar.
export async function saveGoogleCalendarAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const body = { enabled: isEnabled(form) };
  const saved = await powerloom.PUT("/api/vaults/{vault}/google-calendar", { params: { path: { vault: await requireVault() } }, body });

  revalidatePath("/", "layout");

  return powerloomResult(saved, "Saved.");
}

export async function createGoogleCalendarAction(): Promise<ActionResult> {
  const created = await powerloom.POST("/api/vaults/{vault}/google-calendar/calendar", { params: { path: { vault: await requireVault() } } });

  revalidatePath("/", "layout");

  return powerloomResult(created, "The PowerLoom calendar is in your Google Calendar.");
}
