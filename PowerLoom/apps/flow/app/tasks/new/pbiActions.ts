"use server";

import { createPbiAction, formText, parsePbiReference, readUploads, uploadsProblem } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { flowActionContext, runFlowAction } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import { pbiUrl } from "@/lib/webUrl";

// Flow's New item for a PBI (plan AB): PowerLoom's own work item, filed under a parent of any depth when one is given, with its
// files; its Flow page opens. A file the backend would refuse creates nothing (checked first); one it refuses anyway does not undo
// the PBI: the page opens and says what was refused.
export async function createPbiServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parent = parentOf(form);

  if (!parent.ok) {
    return { ok: false, message: parent.error };
  }

  const refused = await uploadsProblem(flowActionContext(), await readUploads(form, "files"));

  if (refused !== null) {
    return { ok: false, message: refused };
  }

  const created = await runFlowAction(createPbiAction, {
    vault: await requireVault(),
    title: formText(form, "title") ?? "",
    descriptionMd: formText(form, "descriptionMd"),
    acceptanceCriteriaMd: formText(form, "acceptanceCriteriaMd"),
    parentId: parent.value,
  });

  if (!created.ok) {
    return { ok: false, message: created.error };
  }

  const problem = await attachFiles(created.value.adoId, form);

  redirect(problem === null ? pbiUrl(created.value.adoId) : `${pbiUrl(created.value.adoId)}?problem=${encodeURIComponent(problem)}`);
}

function parentOf(form: FormData): { ok: true; value: number | null } | { ok: false; error: string } {
  const text = formText(form, "parent");

  if (text === null) {
    return { ok: true, value: null };
  }

  const id = parsePbiReference(text);

  return id === null ? { ok: false, error: "Parent: give the id of a PBI, e.g. 12." } : { ok: true, value: id };
}

async function attachFiles(adoId: number, form: FormData): Promise<string | null> {
  const files = await readUploads(form, "files");

  if (files.length === 0) {
    return null;
  }

  const stored = await flowActionContext().powerloom.attachToPbi(adoId, files, { itemId: null, sourceUrl: null });

  return stored.ok ? null : stored.error;
}
