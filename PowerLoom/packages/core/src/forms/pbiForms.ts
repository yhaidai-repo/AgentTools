import { addConfluenceLinkAction } from "../actions/addConfluenceLinkAction";
import { runAction } from "../actions/runAction";
import { savePbiBranchAction } from "../actions/savePbiBranchAction";
import { savePbiReposAction } from "../actions/savePbiReposAction";
import { savePbiSkillsAction } from "../actions/savePbiSkillsAction";
import { savePbiUserNotesAction } from "../actions/savePbiUserNotesAction";
import type { ActionContext } from "../models/ActionContext";
import type { ActionMessage } from "../models/ActionMessage";
import { formText, readUploads } from "./formFields";

// One or more files, chosen, pasted or dropped (user decision 2026-10-09).
export async function addPbiAttachmentFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const files = await readUploads(form, "file");

  if (files.length === 0) {
    return { ok: false, message: "Choose, paste or drop a file." };
  }

  const stored = await context.powerloom.attachToPbi(pbiIdOf(form), files, { itemId: null, sourceUrl: null });

  return stored.ok ? { ok: true, message: `Uploaded as ${stored.value.join(", ")}.` } : { ok: false, message: stored.error };
}

// The user's repo list (user decision 2026-10-02); answers refinement's open repo question too.
export async function savePbiReposFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const saved = await runAction(savePbiReposAction, context, { adoId: pbiIdOf(form), repos: form.getAll("repo").map(String) });

  return saved.ok ? { ok: true, message: `Saved ${saved.value.saved} repo(s). Research and design clone these.` } : { ok: false, message: saved.error };
}

// The user's list for the PBI's later agents; from now on refinement leaves it. Skills kept from the list keep who added them.
export async function savePbiSkillsFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const skills = form.getAll("skill").map(String).map((name) => ({ name, reason: formText(form, `reason:${name}`) ?? "" }));
  const saved = await runAction(savePbiSkillsAction, context, { adoId: pbiIdOf(form), skills });

  return saved.ok ? { ok: true, message: `Saved ${saved.value.saved} skill(s). The next agent runs on this PBI load them.` } : { ok: false, message: saved.error };
}

// The user's own notes: the PBI note's `## Notes` section, read by the agents with the note (user decision 2026-10-13).
export async function savePbiUserNotesFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const saved = await runAction(savePbiUserNotesAction, context, { adoId: pbiIdOf(form), text: String(form.get("text") ?? ""), loadedText: String(form.get("loaded") ?? "") });

  return saved.ok ? { ok: true, message: "Saved to the PBI note. The next agent runs on this PBI read it." } : { ok: false, message: saved.error };
}

// A Confluence page added to the PBI's attachments as a link (user decision 2026-10-02): listed for the later agents with
// why, opened by agents with the Confluence tools; not fetched. A page already listed keeps its entry.
export async function addConfluenceLinkFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const added = await runAction(addConfluenceLinkAction, context, { adoId: pbiIdOf(form), url: formText(form, "url") ?? "", why: formText(form, "why") });

  return added.ok ? { ok: true, message: "Link added. Later agents on this PBI get it with why." } : { ok: false, message: added.error };
}

// The work branch: a `base` field absent from the form leaves the base as it is, an empty one clears it.
export async function savePbiBranchFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const base = form.get("base");
  const saved = await runAction(savePbiBranchAction, context, { adoId: pbiIdOf(form), branch: String(form.get("branch") ?? ""), ...(base === null ? {} : { base: String(base) }) });

  return saved.ok ? { ok: true, message: `Saved: planning and implementation use ${saved.value.branch} from the next run on.` } : { ok: false, message: saved.error };
}

function pbiIdOf(form: FormData): number {
  return Number(form.get("adoId"));
}
