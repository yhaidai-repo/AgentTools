// One code rule of a vault note as the Code rules tab lists it.
export interface CodeRuleRow {
  /** Unique across notes: the note and the id (RV ids repeat across repos). */
  key: string;
  id: string;
  /** "global" for the global note, "repo-global" for a repo named global, else the repo name. */
  note: string;
  repo: string | null;
  /** The note's path in the vault. */
  path: string;
  title: string;
  category: string;
  origin: "decision" | "lesson" | "hand";
  appliesTo: string;
  why: string;
  sources: string[];
  quote: string;
  example: { do: string; dont: string | null } | null;
  statusLabel: string;
  isActive: boolean;
  created: string | null;
}
