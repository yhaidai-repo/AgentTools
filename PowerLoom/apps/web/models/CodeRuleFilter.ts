// The Code rules tab's choices, all in the URL.
export interface CodeRuleFilter {
  /** A note key, or "all". */
  note: string;
  /** A category, or "all". */
  category: string;
  onlyActive: boolean;
  search: string;
}
