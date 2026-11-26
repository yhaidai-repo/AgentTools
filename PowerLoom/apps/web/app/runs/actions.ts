"use server";

import { rerunTaskCommand } from "@powerloom/core";
import { rerunSelectedRuns } from "@powerloom/ui/server";
import { revalidatePath } from "next/cache";
import { runWebCommand } from "@/lib/commandContext";
import { getDb } from "@/lib/db";
import type { ActionResult } from "@/models/ActionResult";

export async function rerunSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await rerunSelectedRuns(getDb(), form, (adoId, itemId) => runWebCommand(rerunTaskCommand, { adoId, itemId }));

  revalidatePath("/", "layout");

  return result;
}
