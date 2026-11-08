import type { OperationsSettings } from "@powerloom/core";

// One field of a card that edits a global operational setting. Empty = never saved: the .env default applies, shown as
// the placeholder.
export interface OperationField {
  name: keyof OperationsSettings;
  label: string;
  hint: string;
  kind: "number" | "text" | "email" | "url";
  /** The saved value; null when none is. */
  value: string | number | null;
  /** What applies while none is saved (the .env default), for the placeholder. */
  fallback: string | number | null;
  min?: number;
  max?: number;
  placeholder?: string;
}
