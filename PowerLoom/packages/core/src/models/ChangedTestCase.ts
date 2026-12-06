// The note and case a change touched: `change` is added, merged, merged-draft (merged into a case that stays Draft until a person activates it),
// updated, unchanged or retired.
export interface ChangedTestCase {
  path: string;
  id: string;
  change: string;
}
