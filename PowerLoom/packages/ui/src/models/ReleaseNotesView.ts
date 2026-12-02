import type { ReleaseNoteSection } from "@powerloom/core";

// The newest release notes section as the popup shows it (its date as title, and points); the older ones stay folded under "Earlier".
export interface ReleaseNotesView {
  title: string;
  items: string[];
  earlier: ReleaseNoteSection[];
}
