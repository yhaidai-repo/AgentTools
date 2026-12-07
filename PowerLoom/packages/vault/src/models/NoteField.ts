// One frontmatter key of a note.
export interface NoteField {
  /** A scalar is one value, a list one per item; empty when the key has no value. */
  values: string[];
  line: number;
}
