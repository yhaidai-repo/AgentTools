"use server";

import { revalidatePath } from "next/cache";
import { requireVault } from "@/lib/currentVault";
import { field } from "@/lib/formFields";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import type { ActionResult } from "@powerloom/ui";
import { savedFolderMessage } from "./savedFolderMessage";

// The name a repo's test cases are kept under (`test-cases/<folder>/`); empty clears it, so the repo's own name is used.
export async function saveTestCasesFolderServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const folder = field(form, "folder");
  const saved = await powerloom.PUT("/api/vaults/{vault}/repos/{id}/test-cases-folder", {
    params: { path: { vault: await requireVault(), id: field(form, "id") } },
    body: { folder: folder === "" ? null : folder },
  });
  const result = powerloomResult(saved, savedFolderMessage(saved.data?.folder ?? null, saved.data?.name ?? ""));

  revalidatePath("/", "layout");

  return result;
}
