// The short sample a rule may carry: what to do and, when it helps, what not to do.
export interface CodeRuleExample {
  /** The fence's language tag, "" when the block has none. */
  language: string;
  do: string;
  dont: string | null;
}
