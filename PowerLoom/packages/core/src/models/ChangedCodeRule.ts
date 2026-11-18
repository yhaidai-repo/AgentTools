// The note and rule a change touched: `change` is added, merged (the same rule was there, its source was added), updated or retired.
export interface ChangedCodeRule {
  path: string;
  id: string;
  change: string;
}
