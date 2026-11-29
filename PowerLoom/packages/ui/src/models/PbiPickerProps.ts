import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";

export interface PbiPickerProps {
  /** The vault's PBIs whose title or id holds the text, newest first; blank text asks for the latest ones. */
  search: (text: string) => Promise<PbiChoice[]>;
  /** The field's name in the form: the chosen PBI's id posts under it. */
  name: string;
  label: string;
  hint: string;
  /** The id the form starts with (a saved schedule's PBI), shown as chosen. */
  initial?: string;
  /** The title of the initial PBI, shown with its id. */
  initialTitle?: string;
  /** Tells the form which id the field posts now, empty for none. */
  onChange?: (id: string) => void;
}
