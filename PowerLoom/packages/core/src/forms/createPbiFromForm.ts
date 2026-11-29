import { createPbiAction } from "../actions/createPbiAction";
import { runAction } from "../actions/runAction";
import { savePbiReposAction } from "../actions/savePbiReposAction";
import type { ActionContext } from "../models/ActionContext";
import type { AttachmentFile } from "../models/AttachmentFile";
import type { CreatedPbiFromForm } from "../models/CreatedPbiFromForm";
import type { Outcome } from "../models/Outcome";
import { readUploads } from "./formFields";
import { newPbiFromForm } from "./newPbiForm";
import { uploadsProblem } from "./uploadsProblem";

// Create on the New PBI form, in Management and in Flow: a PBI of PowerLoom's own in the vault, with its repos and files.
// A file the backend would refuse creates nothing (checked first); a repo or file it refuses afterwards does not undo
// the PBI, whose page says so, so the form never offers a Create that would make a second one (user decision 2026-10-18).
export async function createPbiFromForm(context: ActionContext, vault: string, form: FormData): Promise<Outcome<CreatedPbiFromForm>> {
  const parsed = newPbiFromForm(form);

  if (!parsed.ok) {
    return parsed;
  }

  const files = await readUploads(form, "files");
  const refused = await uploadsProblem(context, files);

  if (refused !== null) {
    return { ok: false, error: refused };
  }

  const created = await runAction(createPbiAction, context, { ...parsed.value, vault });

  if (!created.ok) {
    return created;
  }

  const { adoId } = created.value;
  const problems = [...await saveRepos(context, adoId, form), ...await attachFiles(context, adoId, files)];

  return { ok: true, value: { adoId, problem: problems.length > 0 ? problems.join(" ") : null } };
}

/** The new PBI's page, told what was refused when something was. */
export function createdPbiHref(pageHref: string, problem: string | null): string {
  return problem === null ? pageHref : `${pageHref}?problem=${encodeURIComponent(problem)}`;
}

// No chosen repo leaves the PBI's repos alone: a child keeps the ones it got from its parent.
async function saveRepos(context: ActionContext, adoId: number, form: FormData): Promise<string[]> {
  const repos = form.getAll("repo").map(String).filter(Boolean);

  if (repos.length === 0) {
    return [];
  }

  const saved = await runAction(savePbiReposAction, context, { adoId, repos });

  return saved.ok ? [] : [saved.error];
}

// One file per request, so a refused one doesn't keep the others off the PBI; one after the other, as each takes the
// next attachment number.
async function attachFiles(context: ActionContext, adoId: number, files: AttachmentFile[]): Promise<string[]> {
  const problems: string[] = [];

  for (const file of files) {
    problems.push(...await attachFile(context, adoId, file));
  }

  return problems;
}

async function attachFile(context: ActionContext, adoId: number, file: AttachmentFile): Promise<string[]> {
  const stored = await context.powerloom.attachToPbi(adoId, [file], { itemId: null, sourceUrl: null });

  return stored.ok ? [] : [`${file.fileName}: ${stored.error}`];
}
