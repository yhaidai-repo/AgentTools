"use server";

import { createSkillAction, type UploadedSkills } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runWebAction, uploadSkills } from "@/lib/actionContext";
import { formText, readUploads } from "@/lib/formFields";
import { skillFolderOf } from "@/lib/skills";
import type { ActionResult } from "@/models/ActionResult";
import { decodeUploadPath } from "./uploadPaths";

export async function createSkill(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const created = await runWebAction(createSkillAction, {
    name: formText(form, "name") ?? "",
    description: formText(form, "description") ?? "",
    body: formText(form, "body") ?? "",
    category: formText(form, "category") ?? undefined,
    inUserFolder: true,
  });

  if (!created.ok) {
    return { ok: false, message: created.error };
  }

  revalidatePath("/agents");
  redirect(`/skills/${created.value.name}`);
}

export async function uploadSkillFiles(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const files = (await readUploads(form, "files")).map((file) => ({ ...file, fileName: decodeUploadPath(file.fileName) }));
  const uploaded = await uploadSkills(files, form.get("replace") === "on");

  if (!uploaded.ok) {
    return { ok: false, message: uploaded.error };
  }

  revalidatePath("/agents");

  return { ok: true, message: uploadedMessage(uploaded.value) };
}

function uploadedMessage({ names, folder }: UploadedSkills): string {
  return `Uploaded ${names.join(", ")} to ${skillFolderOf(folder).label}.`;
}
