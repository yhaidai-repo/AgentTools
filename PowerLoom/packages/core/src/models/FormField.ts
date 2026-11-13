import type { AnswerValue } from "./AnswerValue";
import type { FieldKind } from "./FieldKind";

// One control of an answer form. `options` are the choices of select, multiselect and buttons (none for the other kinds);
// `default` is used when the field is left out of an answer.
export interface FormField {
  id: string;
  label: string;
  kind: FieldKind;
  options: string[];
  required: boolean;
  default: AnswerValue | null;
}
