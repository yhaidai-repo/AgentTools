import type { CodeRuleLine } from "../models/CodeRuleLine";

const LINE = /[^\n]*\n|[^\n]+$/g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const CLOSING_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

// The note's lines with their offsets and whether each is inside a fenced block (a `### RV-1` in a code sample is no
// record). Offsets point into the note as it is, so a record can be cut out or replaced with its line endings intact.
export function scanLines(noteText: string): CodeRuleLine[] {
  let open: string | null = null;

  return [...noteText.matchAll(LINE)].map((match) => {
    const text = match[0].replace(/\r?\n$/, "");
    const fenced = open !== null || FENCE.test(text);

    open = fenceAfter(open, text);

    return { text, start: match.index, end: match.index + match[0].length, fenced };
  });
}

// The fence that is open after this line: the one it opens, or none once it closes the open one.
function fenceAfter(open: string | null, text: string): string | null {
  if (open === null) {
    return FENCE.exec(text)?.[1] ?? null;
  }

  return closes(open, text) ? null : open;
}

function closes(open: string, text: string): boolean {
  const fence = CLOSING_FENCE.exec(text)?.[1];

  return fence !== undefined && fence[0] === open[0] && fence.length >= open.length;
}
