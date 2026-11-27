"use server";

import { addVaultAction, removeVaultAction } from "@powerloom/core";
import { addVaultResultOf, messageResult } from "@powerloom/ui";
import type { ActionResult, AddVaultResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigAction } from "@/lib/actionContext";

// PowerLoom adds the vault and prepares its folder and files (PowerLoom's templates); the page waits for it.
export async function addVaultServerAction(_previous: AddVaultResult | null, form: FormData): Promise<AddVaultResult> {
  const added = await runConfigAction(addVaultAction, { folder: String(form.get("folder") ?? "") });

  revalidatePath("/", "layout");

  return addVaultResultOf(added);
}

// PowerLoom forgets the vault (its folder and history stay) and stops its schedules.
export async function removeVaultServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const removed = await runConfigAction(removeVaultAction, { vault: String(form.get("vault") ?? "") });

  revalidatePath("/", "layout");

  return messageResult(removed);
}
