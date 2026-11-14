// One line of a note with where it sits, so a record can be cut out of the text exactly as written (line endings kept).
export interface CodeRuleLine {
  /** The line without its terminator. */
  text: string;
  /** Offset of the line's first character. */
  start: number;
  /** Offset after the line and its terminator. */
  end: number;
  /** True for a fence line and for every line inside a fenced block: headings in code are not headings. */
  fenced: boolean;
}
