"use server";

import { revalidatePath } from "next/cache";
import { saveRecordsProject } from "@/lib/recordsProject";
import type { ActionResult } from "@powerloom/ui";

// The whole PowerLoom's records project, not the current vault's.
export async function saveRecordsProjectAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await saveRecordsProject(form);

  revalidatePath("/", "layout");

  return result;
}
