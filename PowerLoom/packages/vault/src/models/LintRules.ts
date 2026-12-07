import type { FieldRule } from "./FieldRule";
import type { LintedFile } from "./LintedFile";

// What one vault's own files say its notes need.
export interface LintRules {
  /** The frontmatter schema; null when AGENTS.md has none that parses, which turns its checks off. */
  fields: FieldRule[] | null;
  /** The keys every draft needs; null when POWERLOOM.md has no draft template that parses. */
  draftKeys: string[] | null;
  /** One `rules` warning per check that is off, under the file that should have defined it. */
  problems: LintedFile[];
}
