import type { FormField } from "./FormField";

// What a human task, question or finding asks the person to fill in: a short list of preset controls.
export interface AnswerForm {
  fields: FormField[];
}
