import type { FormField } from "@powerloom/core/src/models/FormField";

/** What a required field says next to its label. */
export function hintOf(field: FormField): string | undefined {
  return field.required ? "required" : undefined;
}
