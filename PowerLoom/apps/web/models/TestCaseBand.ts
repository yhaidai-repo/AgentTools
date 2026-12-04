import type { TestCaseRow } from "./TestCaseRow";

// One feature's cases of a repo, as a coloured band under the repo's heading.
export interface TestCaseBand {
  repo: string;
  feature: string;
  color: string;
  /** The feature's Active cases, which a regression run replays (all of them, whatever the filter leaves). */
  activeCount: number;
  featureNotes: string[];
  rows: TestCaseRow[];
}
