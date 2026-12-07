import type { LintInput } from "./LintInput";
import type { NoteField } from "./NoteField";

// A note as the checks read it: LF line ends, no byte order mark, and the index holding this very content.
export interface CheckedNote extends LintInput {
  /** Null when the note has no frontmatter. */
  fields: Map<string, NoteField> | null;
}
