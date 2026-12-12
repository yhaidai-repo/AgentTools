"use server";

import {
  addConfluenceLinkFromForm,
  addPbiAttachmentFromForm,
  loadConfluenceMessage,
  removeConfluenceLink as removeConfluenceLinkOf,
  savePbiBranchFromForm,
  savePbiReposFromForm,
  savePbiSkillsFromForm,
  savePbiUserNotesFromForm,
} from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { webActionContext } from "@/lib/actionContext";
import { afterItemChange } from "@/lib/afterItemChange";
import type { ActionResult } from "@/models/ActionResult";

export async function addAttachment(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await addPbiAttachmentFromForm(webActionContext(), form);

  if (result.ok) {
    await afterItemChange(Number(form.get("adoId")));
  }

  return result;
}

export async function saveRepos(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await savePbiReposFromForm(webActionContext(), form);

  revalidatePath(`/pbis/${Number(form.get("adoId"))}`, "layout");

  return result;
}

export async function loadFromConfluence(adoId: number, url: string): Promise<ActionResult> {
  return loadConfluenceMessage(webActionContext(), adoId, url);
}

export async function addConfluenceLink(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await addConfluenceLinkFromForm(webActionContext(), form);

  revalidatePath(`/pbis/${Number(form.get("adoId"))}`);

  return result;
}

export async function removeConfluenceLink(adoId: number, url: string): Promise<ActionResult> {
  const result = await removeConfluenceLinkOf(webActionContext(), adoId, url);

  revalidatePath(`/pbis/${adoId}`);

  return result;
}

export async function saveSkills(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await savePbiSkillsFromForm(webActionContext(), form);

  revalidatePath(`/pbis/${Number(form.get("adoId"))}`);

  return result;
}

export async function saveUserNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await savePbiUserNotesFromForm(webActionContext(), form);

  revalidatePath(`/pbis/${Number(form.get("adoId"))}`);

  return result;
}

export async function saveBranch(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await savePbiBranchFromForm(webActionContext(), form);

  revalidatePath(`/pbis/${Number(form.get("adoId"))}`);

  return result;
}
