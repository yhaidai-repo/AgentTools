import type { ReleaseNoteSection } from "@powerloom/core";
import type { ReleaseNotesView } from "../models/ReleaseNotesView";

const LEADING_DATE = /^\d{4}-\d{2}-\d{2}/;

// Null when the release has no notes: the popup then only says that a new version is available.
export function releaseNotesView(sections: ReleaseNoteSection[]): ReleaseNotesView | null {
  const [newest, ...earlier] = sections;

  if (!newest) {
    return null;
  }

  return { title: `PowerLoom ${sectionDate(newest.heading)} is available`, items: newest.items, earlier };
}

// A heading is a date, optionally followed by a title; a heading without a date is shown whole.
function sectionDate(heading: string): string {
  return LEADING_DATE.exec(heading)?.[0] ?? heading;
}
