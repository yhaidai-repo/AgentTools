// The global rule a promotion made and what became of each repo rule, as "<repo> <id>".
export interface PromotedCodeRules {
  path: string;
  id: string;
  retired: string[];
  trimmed: string[];
}
