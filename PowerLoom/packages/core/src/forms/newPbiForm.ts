import { bugDescription } from "../bugDescription";
import type { CreatePbiInput } from "../models/CreatePbiInput";
import type { Outcome } from "../models/Outcome";
import { parsePbiReference } from "../pbiAdmin";
import { BACKLOG_ITEM_TYPE, BUG_TYPE } from "../pbiTypes";
import { formText } from "./formFields";

const DEFAULT_PRIORITY = 2;

// The New PBI form's fields as pbi.create takes them (the vault is the app's), shared by Management's and Flow's actions.
export function newPbiFromForm(form: FormData): Outcome<Omit<CreatePbiInput, "vault">> {
  const parent = parentFromForm(form);

  if (!parent.ok) {
    return parent;
  }

  const type = formText(form, "type") ?? BACKLOG_ITEM_TYPE;
  const isBug = type === BUG_TYPE;

  return {
    ok: true,
    value: {
      title: formText(form, "title") ?? "",
      type,
      priority: Number(formText(form, "priority") ?? DEFAULT_PRIORITY),
      descriptionMd: isBug ? bugDescriptionFromForm(form) : formText(form, "descriptionMd"),
      acceptanceCriteriaMd: isBug ? null : formText(form, "acceptanceCriteriaMd"),
      parentId: parent.value,
    },
  };
}

function parentFromForm(form: FormData): Outcome<number | null> {
  const text = formText(form, "parent");

  if (text === null) {
    return { ok: true, value: null };
  }

  const id = parsePbiReference(text);

  return id === null ? { ok: false, error: "Parent: give the id of a PBI, e.g. 12." } : { ok: true, value: id };
}

function bugDescriptionFromForm(form: FormData): string | null {
  return bugDescription({
    reproSteps: formText(form, "reproStepsMd") ?? "",
    expectedResult: formText(form, "expectedResultMd") ?? "",
    actualResult: formText(form, "actualResultMd") ?? "",
  });
}
