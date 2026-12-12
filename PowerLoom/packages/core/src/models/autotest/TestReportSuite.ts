// What the commit knows of the suite the run used, written by the writer, never by the agent.
export interface TestReportSuite {
  /** The catalogue repos whose suite the run saved to or replayed. */
  repos: string[];
  /** The features the cases belong to. */
  features: string[];
  /** What was under test (the block's build, the branch, or the commit). */
  build: string;
  /** Regression: the Active cases still to replay after this report's batch. */
  remaining: number;
  /** Regression: the Draft cases left out. */
  skippedDrafts: number;
}
