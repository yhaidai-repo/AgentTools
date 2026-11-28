import type { CodeRuleRow } from "./CodeRuleRow";

// The Code rules tab's rules of one note and category, as one coloured band under its note's heading.
export interface CodeRuleBand {
  /** "Global" or the repo name: the section the band sits in. */
  noteLabel: string;
  category: string;
  color: string;
  rows: CodeRuleRow[];
}
