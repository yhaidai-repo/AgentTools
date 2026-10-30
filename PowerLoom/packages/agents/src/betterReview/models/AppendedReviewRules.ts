// A repo's review rules note with what a run's drafts add, and how to write it.
export interface AppendedReviewRules {
  /** The whole note afterwards. */
  text: string;
  /** Each draft's rule id: a new one, or the existing rule its source was added to. */
  ids: string[];
  /** What to append to the note as read; "" when nothing is new or when the note must be rewritten. */
  suffix: string;
  /** True when a source was added to a rule the note already had: the whole text must be written. */
  rewrite: boolean;
}
