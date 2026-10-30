// Two statements about the same topic where one forbids or relaxes what the other asks for: a candidate for a person or
// the agent to confirm, never a verdict.
export interface ReviewRuleConflict {
  first: string;
  firstText: string;
  second: string;
  secondText: string;
  /** The topic words both use. */
  sharedWords: string[];
}
