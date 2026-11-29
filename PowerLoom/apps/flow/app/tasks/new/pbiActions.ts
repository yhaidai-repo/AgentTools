"use server";

import { PBI_CHOICE_LIMIT, createPbiFromForm, createdPbiHref, searchPbis, type PbiChoice } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { flowActionContext } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { pbiUrl } from "@/lib/webUrl";

// Flow's New item for a PBI (plan AB): PowerLoom's own work item, as Management creates it; its Flow page opens, saying
// what was refused when something was.
export async function createPbiServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const created = await createPbiFromForm(flowActionContext(), await requireVault(), form);

  if (!created.ok) {
    return { ok: false, message: created.error };
  }

  redirect(createdPbiHref(pbiUrl(created.value.adoId), created.value.problem));
}

// The parent picker: the selected vault's PBIs matching what was typed, as Management's.
export async function searchParentPbisAction(text: string): Promise<PbiChoice[]> {
  return searchPbis(getDb(), await requireVault(), text, PBI_CHOICE_LIMIT);
}
