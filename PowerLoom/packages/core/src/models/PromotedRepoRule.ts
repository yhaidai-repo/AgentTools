// A repo rule that moves to the global note: its repo copy is retired as replaced by the new global rule, or, with `repoPart`, trimmed to that instruction.
export interface PromotedRepoRule {
  repo: string;
  id: string;
  repoPart?: string;
}
