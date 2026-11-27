"use server";

import { deleteTrashAction, restoreTrashAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import type { ActionResult } from "@/models/ActionResult";
import type { TrashAction } from "@/models/TrashAction";

// Restore or delete a trashed note through PowerLoom (the web's vault mount is read-only); the page waits for it.
export async function trashAction(path: string, action: TrashAction): Promise<ActionResult> {
  const input = { vault: await requireVault(), path };
  const done = action === "restore" ? await runWebAction(restoreTrashAction, input) : await runWebAction(deleteTrashAction, input);

  revalidatePath("/vault");

  const verb = action === "restore" ? "restored" : "deleted";

  return done.ok ? { ok: true, message: `${path} ${verb}.` } : { ok: false, message: done.error };
}
