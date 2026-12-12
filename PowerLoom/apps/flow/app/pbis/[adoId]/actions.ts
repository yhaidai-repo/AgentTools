"use server";

import {
  addConfluenceLinkFromForm,
  addPbiAttachmentFromForm,
  closePbiMessage,
  deletePbiMessage,
  loadConfluenceMessage,
  planPbiMessage,
  preparePbiMessage,
  removeConfluenceLink as removeConfluenceLinkOf,
  reopenPbiMessage,
  savePbiBranchFromForm,
  savePbiReposFromForm,
  savePbiSkillsFromForm,
  savePbiUserNotesFromForm,
} from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flowActionContext } from "@/lib/actionContext";

// Flow's actions on a PBI: the same changes as the web app's, through Flow's command context. Every page is drawn from
// the database, so a change only needs the pages to render again.

export async function addAttachment(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await addPbiAttachmentFromForm(flowActionContext(), form));
}

export async function saveRepos(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await savePbiReposFromForm(flowActionContext(), form));
}

export async function saveSkills(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await savePbiSkillsFromForm(flowActionContext(), form));
}

export async function saveBranch(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await savePbiBranchFromForm(flowActionContext(), form));
}

export async function saveUserNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await savePbiUserNotesFromForm(flowActionContext(), form));
}

export async function addConfluenceLink(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await addConfluenceLinkFromForm(flowActionContext(), form));
}

export async function removeConfluenceLink(adoId: number, url: string): Promise<ActionResult> {
  return changed(await removeConfluenceLinkOf(flowActionContext(), adoId, url));
}

export async function loadFromConfluence(adoId: number, url: string): Promise<ActionResult> {
  return changed(await loadConfluenceMessage(flowActionContext(), adoId, url));
}

export async function preparePbi(adoId: number): Promise<ActionResult> {
  return changed(await preparePbiMessage(flowActionContext(), adoId));
}

export async function planPbi(adoId: number): Promise<ActionResult> {
  return changed(await planPbiMessage(flowActionContext(), adoId));
}

export async function closePbi(adoId: number): Promise<ActionResult> {
  return changed(await closePbiMessage(flowActionContext(), adoId));
}

export async function reopenPbi(adoId: number): Promise<ActionResult> {
  return changed(await reopenPbiMessage(flowActionContext(), adoId));
}

// Deletes in PowerLoom only; refused while an agent runs on the PBI. The PBI's page is gone, so the person goes to Tasks.
export async function deletePbi(adoId: number): Promise<ActionResult> {
  const deleted = changed(await deletePbiMessage(flowActionContext(), adoId));

  if (!deleted.ok) {
    return deleted;
  }

  redirect("/tasks");
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/", "layout");

  return result;
}
