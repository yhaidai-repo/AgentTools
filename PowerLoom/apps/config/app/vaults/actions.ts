"use server";

import { addVaultCommand, removeVaultCommand } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runConfigCommand } from "@/lib/commandContext";
import { messageResult } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { AddVaultResult } from "@/models/AddVaultResult";

// PowerLoom adds the vault and prepares its folder and files (PowerLoom's templates); the page waits for it.
export async function addVaultAction(_previous: AddVaultResult | null, form: FormData): Promise<AddVaultResult> {
  const added = await runConfigCommand(addVaultCommand, { folder: String(form.get("folder") ?? "") });

  if (!added.ok) {
    return { ok: false, message: added.error, vault: null };
  }

  revalidatePath("/", "layout");

  return { ok: true, vault: added.value.vault, message: `${added.value.vault} added, its folder and files prepared (${added.value.created.length} created). Configure it for your agent app from the Vault menu; its features are off.` };
}

// PowerLoom forgets the vault (its folder and history stay) and stops its schedules.
export async function removeVaultAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const removed = await runConfigCommand(removeVaultCommand, { vault: String(form.get("vault") ?? "") });

  revalidatePath("/", "layout");

  return messageResult(removed);
}
