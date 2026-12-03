// The note and case a change touched: `change` is added, merged, updated, unchanged or retired.
export interface ChangedTestCase {
  path: string;
  id: string;
  change: string;
}
