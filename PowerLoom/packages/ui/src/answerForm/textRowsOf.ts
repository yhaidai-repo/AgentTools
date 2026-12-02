// A text field shows the whole of the text it is prefilled with (a reply draft to read and edit, user request 2026-12-02): a row per
// line, and more for a line that wraps at about the field's width. An empty field keeps two rows; a very long text stops at a height
// that still leaves the form's buttons in view and scrolls.
const MIN_ROWS = 2;
const MAX_ROWS = 24;
const CHARS_PER_ROW = 72;

export function textRowsOf(prefilled: unknown): number {
  const text = typeof prefilled === "string" ? prefilled : "";
  const rows = text.split("\n").reduce((total, line) => total + Math.max(1, Math.ceil(line.length / CHARS_PER_ROW)), 0);

  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows));
}
