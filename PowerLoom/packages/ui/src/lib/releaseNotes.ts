import type { ReleaseNoteSection } from "@powerloom/core";
import type { ReleaseNotesView } from "../models/ReleaseNotesView";

// A heading is "[<version> - ]<date>[ - <title>]"; the version (CalVer, e.g. 2026.12.3) is stamped by Publish-Release.ps1.
const HEADING_DATE = /^(?:\d{4}\.\d{1,2}\.\d+\s+-\s+)?(\d{4}-\d{2}-\d{2})/;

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

// A heading without a date is shown whole.
function sectionDate(heading: string): string {
  return HEADING_DATE.exec(heading)?.[1] ?? heading;
}

// What the popup's title says about the offered update: its version when the release has one; else the newest notes' date,
// then the short release commit, either alone when the other is missing, null when neither is known.
export function offeredUpdateTitle(sections: ReleaseNoteSection[], latestCommit: string | null, latestVersion: string | null = null): string | null {
  if (latestVersion) {
    return latestVersion;
  }

  const parts = [releaseNotesView(sections)?.title, latestCommit?.slice(0, SHORT_COMMIT_LENGTH)].filter(Boolean);

  return parts.length > 0 ? parts.join(TITLE_SEPARATOR) : null;
}
