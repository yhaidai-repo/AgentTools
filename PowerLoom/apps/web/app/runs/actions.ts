"use server";

import { rerunTaskAction } from "@powerloom/core";
import { rerunSelectedRuns } from "@powerloom/ui/server";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import type { ActionResult } from "@/models/ActionResult";

export async function rerunSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await currentVault();

  if (!vault) {
    return { ok: false, message: "Choose a vault first." };
  }

  const result = await rerunSelectedRuns(getDb(), form, vault, (adoId, itemId) => runWebAction(rerunTaskAction, { adoId, itemId }));

  revalidatePath("/", "layout");

  return result;
}
