"use server";

import { createPbiFromForm, createdPbiHref } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { flowActionContext } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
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
