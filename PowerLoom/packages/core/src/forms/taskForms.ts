import { editTaskAction } from "../actions/editTaskAction";
import { runAction } from "../actions/runAction";
import { saveTaskNotesAction } from "../actions/saveTaskNotesAction";
import { setTaskPriorityAction } from "../actions/setTaskPriorityAction";
import type { ActionMessage } from "../models/ActionMessage";
import type { ActionContext } from "../models/ActionContext";
import { formAdoId, formText, readUploads } from "./formFields";
import { uploadTaskFiles } from "./uploadTaskFiles";

// "Attach" on a task's page: the files go on the task (and its PBI); a running agent reads them on its next run.
export async function attachTaskFilesFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const files = await readUploads(form, "file");

  if (files.length === 0) {
    return { ok: false, message: "Choose, paste or drop a file." };
  }

  const stored = await uploadTaskFiles(context, String(form.get("itemId") ?? ""), files);

  return stored.ok ? { ok: true, message: `Attached ${stored.value.join(", ")}.` } : { ok: false, message: stored.error };
}

// Edit on an agent task's page: its title and description, while it isn't running.
export async function editTaskFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const edited = await runAction(editTaskAction, context, {
    adoId: formAdoId(form),
    itemId: String(form.get("itemId") ?? ""),
    title: formText(form, "title") ?? "",
    description: formText(form, "description") ?? "",
  });

  return edited.ok ? { ok: true, message: "Saved. Continue the task for an agent to work on the new text." } : { ok: false, message: edited.error };
}

// The priority select on an agent task's page; "None" clears it.
export async function setTaskPriorityFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const chosen = formText(form, "priority");
  const saved = await runAction(setTaskPriorityAction, context, { itemId: String(form.get("itemId") ?? ""), priority: chosen ? Number(chosen) : null });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  return { ok: true, message: saved.value.priority === null ? "Priority cleared." : `Priority ${saved.value.priority} saved.` };
}

// A test task's own notes (user decision 2026-10-21): the Autotest agent reads them on every run. `loaded` is what the
// page showed, so a save never overwrites notes changed meanwhile.
export async function saveTaskNotesFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const saved = await runAction(saveTaskNotesAction, context, { itemId: String(form.get("itemId") ?? ""), text: String(form.get("text") ?? ""), loadedText: String(form.get("loaded") ?? "") });

  return saved.ok ? { ok: true, message: "Notes saved; the next run reads them." } : { ok: false, message: saved.error };
}
