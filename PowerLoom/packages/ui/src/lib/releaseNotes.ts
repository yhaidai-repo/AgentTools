import type { ReleaseNoteSection } from "@powerloom/core";
import type { ReleaseNotesView } from "../models/ReleaseNotesView";

const LEADING_DATE = /^\d{4}-\d{2}-\d{2}/;

const SHORT_COMMIT_LENGTH = 7;
const TITLE_SEPARATOR = " · ";

// Null when the release has no notes.
export function releaseNotesView(sections: ReleaseNoteSection[]): ReleaseNotesView | null {
  const [newest, ...earlier] = sections;

  if (!newest) {
    return null;
  }

  return { title: sectionDate(newest.heading), items: newest.items, earlier };
}

// A heading is a date, optionally followed by a title; a heading without a date is shown whole.
function sectionDate(heading: string): string {
  return LEADING_DATE.exec(heading)?.[0] ?? heading;
}

// What the popup's title says about the offered update: the newest notes' date, then the short release commit; either alone
// when the other is missing, null when neither is known.
export function offeredUpdateTitle(sections: ReleaseNoteSection[], latestCommit: string | null): string | null {
  const parts = [releaseNotesView(sections)?.title, latestCommit?.slice(0, SHORT_COMMIT_LENGTH)].filter(Boolean);

  return parts.length > 0 ? parts.join(TITLE_SEPARATOR) : null;
}
