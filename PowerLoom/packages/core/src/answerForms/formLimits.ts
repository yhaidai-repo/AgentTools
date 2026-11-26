import { ITEM_TEXT_LIMITS } from "../itemText/itemTextLimits";
import type { FieldKind } from "../models/FieldKind";

// What an answer form may hold; the same numbers as PowerLoom's FormLimits. A form stays a quick decision and a note stays short.
export const FORM_LIMITS = {
  fields: 20,
  label: 120,
  minOptions: 2,
  options: 20,
  buttons: 6,
  /** A question's options become its form's controls (KI-027), so a control takes any option the question may have. */
  option: ITEM_TEXT_LIMITS.option,
  comment: 4000,
  /** Pasted query results and logs are text answers (a human task's steps), so a text answer may be long. */
  text: 50000,
  id: /^[A-Za-z][A-Za-z0-9_-]{0,39}$/,
};

export function isChoiceKind(kind: FieldKind): boolean {
  return kind === "select" || kind === "multiselect" || kind === "buttons";
}
