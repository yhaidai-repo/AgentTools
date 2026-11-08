"use server";

import { addVaultCommand, removeVaultCommand } from "@powerloom/core";
import { addVaultResultOf, messageResult } from "@powerloom/ui";
import type { ActionResult, AddVaultResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runConfigCommand } from "@/lib/commandContext";

// PowerLoom adds the vault and prepares its folder and files (PowerLoom's templates); the page waits for it.
export async function addVaultAction(_previous: AddVaultResult | null, form: FormData): Promise<AddVaultResult> {
  const added = await runConfigCommand(addVaultCommand, { folder: String(form.get("folder") ?? "") });

  revalidatePath("/", "layout");

  return addVaultResultOf(added);
}

// PowerLoom forgets the vault (its folder and history stay) and stops its schedules.
export async function removeVaultAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const removed = await runConfigCommand(removeVaultCommand, { vault: String(form.get("vault") ?? "") });

  revalidatePath("/", "layout");

  return messageResult(removed);
}
