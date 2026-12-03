// One feature of a repo's suite with its case counts, for the lists that show features before cases.
export interface TestSuiteFeature {
  /** The repo's test-case folder key. */
  repo: string;
  feature: string;
  path: string;
  featureNotes: string[];
  active: number;
  draft: number;
  retired: number;
}
