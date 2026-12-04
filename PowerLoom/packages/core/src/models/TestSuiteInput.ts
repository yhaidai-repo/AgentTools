// A test task's suite input, the ` ```test-suite ` block of its description. A build run plans and saves cases; a regression run replays the Active ones.
export interface TestSuiteInput {
  mode: "build" | "regression";
  /** The catalogue repo (list_repos). */
  repo: string;
  /** Feature slugs; empty names none (a build run names its features itself). */
  features: string[];
  /** Vault paths of feature notes used as criteria, at most 5. */
  notes: string[];
  /** What is under test when no branch is named. */
  build: string;
}
