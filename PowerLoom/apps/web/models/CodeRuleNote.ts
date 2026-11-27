// A code rules note with the number of rules in use, for the note filter.
export interface CodeRuleNote {
  note: string;
  repo: string | null;
  path: string;
  activeCount: number;
}
