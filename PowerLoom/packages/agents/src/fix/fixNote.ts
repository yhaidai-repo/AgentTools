import type { FixNote } from "./models/FixNote";

const MARKER = /<!-- review-fix pr=(\d+) comments=([^>]*?) -->/g;

// The review a fix task's note belongs to and the comment and work item ids it lists, from the marker PowerLoom writes on the note's last line;
// null for a note without one (a fix task made by hand).
export function fixNoteOf(body: string | null): FixNote | null {
  const last = [...(body ?? "").matchAll(MARKER)].at(-1);

  return last ? { prId: Number(last[1]), entryIds: last[2].split(",").map((id) => id.trim()).filter(Boolean) } : null;
}
