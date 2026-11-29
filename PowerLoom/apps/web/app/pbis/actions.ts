"use server";

import { adoIntegrationProblem, closePbiAction, createPbiFromForm, createdPbiHref, planPbisAction, preparePbisAction, reopenPbiAction, readSyncSettings, saveSyncSettings, searchPbis, syncPbisAction, PBI_CHOICE_LIMIT, type Outcome, type PbiChoice } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runWebAction, webActionContext } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import { formText } from "@/lib/formFields";
import type { ActionResult } from "@/models/ActionResult";
import { messageResult } from "@/lib/messageResult";

// The picked sprint becomes the sync setting (user decision 2026-10-02): Sync now, the scheduled sync and the Backlog
// list all follow it.
export async function syncNow(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const problem = await adoIntegrationProblem(getDb(), vault);

  if (problem) {
    return { ok: false, message: problem };
  }

  await saveSyncSprint(vault, formText(form, "sprint") ?? "current");
  revalidatePath("/pbis");

  // PowerLoom runs one vault's syncs one after the other.
  return messageResult(await runWebAction(syncPbisAction, { vault, pbi: null }));
}

async function saveSyncSprint(vault: string, sprint: string): Promise<void> {
  const settings = await readSyncSettings(getDb(), vault);

  if (settings.sprint !== sprint) {
    await saveSyncSettings(getDb(), vault, { ...settings, sprint });
  }
}

// The web never writes the Vault; PowerLoom renders the notes.
export async function prepareSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const adoIds = selectedIds(form);

  return adoIds.length === 0 ? { ok: false, message: "Select at least one PBI." } : startPbis(preparePbisAction, adoIds);
}

// Start's menu (user request 2026-10-29): the selected PBIs go to the planning agent instead of refinement.
export async function planSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const adoIds = selectedIds(form);

  return adoIds.length === 0 ? { ok: false, message: "Select at least one PBI." } : startPbis(planPbisAction, adoIds);
}

// The PBI page's Prepare (user decision 2026-10-06: the Backlog's actions on the PBI too).
export async function preparePbiAction(adoId: number): Promise<ActionResult> {
  return startPbi(preparePbisAction, adoId);
}

export async function planPbiAction(adoId: number): Promise<ActionResult> {
  return startPbi(planPbisAction, adoId);
}

async function startPbi(command: typeof preparePbisAction, adoId: number): Promise<ActionResult> {
  const result = await startPbis(command, [adoId]);

  revalidatePath(`/pbis/${adoId}`);

  return result;
}

async function startPbis(command: typeof preparePbisAction, adoIds: number[]): Promise<ActionResult> {
  const started = await runWebAction(command, { adoIds });

  if (!started.ok) {
    return { ok: false, message: started.error };
  }

  return { ok: true, message: [started.value.message, ...started.value.skipped].join(" ") };
}

// The Backlog's Close and Reopen (user decision 2026-10-16): the selected PBIs in one request; a refused one is reported.
export async function closeSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changeSelected(form, "/api/pbis/close");
}

export async function reopenSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changeSelected(form, "/api/pbis/reopen");
}

async function changeSelected(form: FormData, path: "/api/pbis/close" | "/api/pbis/reopen"): Promise<ActionResult> {
  const adoIds = selectedIds(form);

  if (adoIds.length === 0) {
    return { ok: false, message: "Select at least one PBI." };
  }

  const changed = await powerloom.POST(path, { body: { adoIds, actor: null } });

  if (!changed.response.ok || !changed.data) {
    return powerloomResult(changed, "");
  }

  revalidatePath("/pbis");

  return { ok: changed.data.refused.length === 0, message: [...changed.data.done, ...changed.data.refused].join(" ") };
}

// The PBI page's Close and Reopen.
export async function closePbiServerAction(adoId: number): Promise<ActionResult> {
  return pageResult(adoId, await runWebAction(closePbiAction, { adoId }));
}

export async function reopenPbiServerAction(adoId: number): Promise<ActionResult> {
  return pageResult(adoId, await runWebAction(reopenPbiAction, { adoId }));
}

function pageResult(adoId: number, outcome: Outcome<{ message: string }>): ActionResult {
  if (!outcome.ok) {
    return { ok: false, message: outcome.error };
  }

  revalidatePath(`/pbis/${adoId}`);
  revalidatePath("/pbis");

  return { ok: true, message: outcome.value.message };
}

// The Backlog's Delete (user decision 2026-10-06): the selected PBIs in one request; a refused one is reported.
export async function deleteSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const adoIds = selectedIds(form);

  if (adoIds.length === 0) {
    return { ok: false, message: "Select at least one PBI." };
  }

  const deleted = await powerloom.DELETE("/api/pbis", { body: { adoIds } });

  if (!deleted.response.ok || !deleted.data) {
    return powerloomResult(deleted, "");
  }

  revalidatePath("/pbis");

  const refused = deleted.data.refused;

  return { ok: refused.length === 0, message: `${deleted.data.deleted.length} PBI(s) deleted.${refused.length > 0 ? ` ${refused.join(" ")}` : ""}` };
}

// A PBI created in PowerLoom (user decision 2026-10-06); the page opens on it, saying what was refused when something was.
export async function createPbiServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const created = await createPbiFromForm(webActionContext(), await requireVault(), form);

  if (!created.ok) {
    return { ok: false, message: created.error };
  }

  revalidatePath("/pbis");
  redirect(createdPbiHref(`/pbis/${created.value.adoId}`, created.value.problem));
}

// The parent picker of New item and the PBI picker of its task form: the selected vault's PBIs matching what was typed.
export async function searchParentPbisAction(text: string): Promise<PbiChoice[]> {
  return searchPbis(getDb(), await requireVault(), text, PBI_CHOICE_LIMIT);
}

function selectedIds(form: FormData): number[] {
  return form.getAll("adoId").map(Number).filter(Number.isInteger);
}

// One PBI by id or ADO link (user decision 2026-10-02); PowerLoom holds the ADO token, so it fetches it.
export async function syncOnePbi(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const pbi = formText(form, "pbi");

  if (pbi === null) {
    return { ok: false, message: "Enter a PBI or Task id, or its Azure DevOps link." };
  }

  return messageResult(await runWebAction(syncPbisAction, { vault: await requireVault(), pbi }));
}

// Deletes in PowerLoom only, through PowerLoom (it removes the PBI's notes too). Refused while an agent runs on it.
export async function deletePbiAction(adoId: number): Promise<ActionResult> {
  const deleted = await powerloom.DELETE("/api/pbis", { body: { adoIds: [adoId] } });

  if (!deleted.response.ok || !deleted.data) {
    return powerloomResult(deleted, "");
  }

  if (deleted.data.refused.length > 0) {
    return { ok: false, message: deleted.data.refused[0] };
  }

  revalidatePath("/pbis");
  redirect("/pbis");
}
