import type { WorktreeSnapshot } from "@agenttools/runtime";

const SHOWN_FILES = 8;

/** What the reader is told of a snapshot of `place`'s uncommitted edits: that they are in it, and which edited files were left out. Nothing without an edit. */
export function snapshotNotes(place: string, snapshot: WorktreeSnapshot): string[] {
  const included = snapshot.sha === snapshot.base ? [] : [`It includes the uncommitted edits of ${place} (snapshot commit ${snapshot.sha.slice(0, 12)} on ${snapshot.base.slice(0, 12)}; nothing there was changed).`];

  return [...included, ...leftOutNote(snapshot.leftOut)];
}

function leftOutNote(leftOut: string[]): string[] {
  if (leftOut.length === 0) {
    return [];
  }

  const shown = leftOut.slice(0, SHOWN_FILES).join(", ");
  const more = leftOut.length > SHOWN_FILES ? ` and ${leftOut.length - SHOWN_FILES} more` : "";

  return [`Edited files left out because they look like secrets or are over 1 MB (their committed version is read): ${shown}${more}.`];
}
