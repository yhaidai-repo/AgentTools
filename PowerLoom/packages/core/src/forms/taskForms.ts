import { editTaskCommand } from "../commands/editTaskCommand";
import { runCommand } from "../commands/runCommand";
import { saveTaskNotesCommand } from "../commands/saveTaskNotesCommand";
import type { ActionMessage } from "../models/ActionMessage";
import type { CommandContext } from "../models/CommandContext";
import { formAdoId, formText, readUploads } from "./formFields";
import { uploadTaskFiles } from "./uploadTaskFiles";

// "Attach" on a task's page: the files go on the task (and its PBI); a running agent reads them on its next run.
export async function attachTaskFilesFromForm(context: CommandContext, form: FormData): Promise<ActionMessage> {
  const files = await readUploads(form, "file");

  if (files.length === 0) {
    return { ok: false, message: "Choose, paste or drop a file." };
  }

  const stored = await uploadTaskFiles(context, String(form.get("itemId") ?? ""), files);

  return stored.ok ? { ok: true, message: `Attached ${stored.value.join(", ")}.` } : { ok: false, message: stored.error };
}

// Edit on an agent task's page: its title, description and acceptance criteria, while it isn't running.
export async function editTaskFromForm(context: CommandContext, form: FormData): Promise<ActionMessage> {
  const edited = await runCommand(editTaskCommand, context, {
    adoId: formAdoId(form),
    itemId: String(form.get("itemId") ?? ""),
    title: formText(form, "title") ?? "",
    description: formText(form, "description") ?? "",
    acceptanceCriteria: formText(form, "acceptanceCriteria") ?? "",
  });

  return edited.ok ? { ok: true, message: "Saved. Re-run the task for an agent to work on the new text." } : { ok: false, message: edited.error };
}

// A test task's own notes (user decision 2026-10-21): the Autotest agent reads them on every run. `loaded` is what the
// page showed, so a save never overwrites notes changed meanwhile.
export async function saveTaskNotesFromForm(context: CommandContext, form: FormData): Promise<ActionMessage> {
  const saved = await runCommand(saveTaskNotesCommand, context, { itemId: String(form.get("itemId") ?? ""), text: String(form.get("text") ?? ""), loadedText: String(form.get("loaded") ?? "") });

  return saved.ok ? { ok: true, message: "Notes saved; the next run reads them." } : { ok: false, message: saved.error };
}
