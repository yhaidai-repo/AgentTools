import type { TestCase } from "./TestCase";

// One feature's test cases note of a repo.
export interface TestCaseFile {
  path: string;
  /** The repo's test-case folder key. */
  repo: string;
  feature: string;
  title: string;
  /** The vault paths of the feature's criteria notes (frontmatter `feature_notes`). */
  featureNotes: string[];
  cases: TestCase[];
}
